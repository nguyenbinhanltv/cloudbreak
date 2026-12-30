"""
Modelling kit for the landmarks (runs inside Blender: bmesh, mathutils, BVH ray casts).

A Part is a bag of polygons. Every polygon knows its surface ("brick", or "brick+plaster" where plaster still clings to
the bricks), its corners carry position, uv (metres until export), tint, how much of the second surface shows, and moss.
Axes are Blender's (Z up, +Y = north = away from the arriving driver). export() turns that into glTF (Y up, -Z = +Y).

Vertex data in the GLB: COLOR_0 = square root of the tint, alpha = baked occlusion; _SURF = (surface, second surface, mix, moss),
or for the "print" material (metres of wind sway, phase, cloth 0..1, glow at night).

The first files number their surfaces as in SURFACES and carry positions on the common print sheet. New files are named:
Book(name, named=True) or Book(name, place='<track id>'). They list the surfaces and pictures they use, and the game looks
these up when it loads them, so sheets and sets of layers may change without rebuilding a model. A picture is called
'goods', or 'face=w201a' for a slot `face` that shows w201a until a plan puts something else there.
"""
import json
import math
import re
import struct
import sys
import time
from pathlib import Path
import numpy as np
import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

ROOT = Path(__file__).resolve().parents[3]
RAW = ROOT / 'blender/exports/landmarks'
Z = np.array([0.0, 0.0, 1.0])


def surface_list(path, name):
    """[(name, tile in metres)] of one list of layers in a TypeScript file."""
    text = path.read_text()
    block = re.split(r'^ *\],?;?$', text[text.index(f'const {name}'):], maxsplit=1, flags=re.M)[0]
    return [(n, float(t)) for n, t in re.findall(r"^\s*\{ name: '(\w+)', tile: ([\d.]+)", block, re.M)]


_TS = ROOT / 'src/world/landmarks/surfaces.ts'
SURF, TILE = {}, {}


def add_surfaces(path, name):
    for n, t in surface_list(path, name):
        SURF[n], TILE[n] = len(SURF), t


add_surfaces(_TS, 'SURFACES')
#: Number of layers that every place has; named files may use the others too.
COMMON = len(SURF)
add_surfaces(_TS, 'COUNTRY')


def srgb(h, k=1.0):
    """'#rrggbb' to a linear tint."""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4) * k


def fbm(p, size=2.0, seed=0, octaves=3):
    """Smooth value noise, 0..1, at points (n, 3) in metres."""
    p = np.asarray(p, float) / size + seed * 17.31
    out, amp, tot = 0.0, 1.0, 0.0
    for o in range(octaves):
        i = np.floor(p).astype(np.int64)
        f = p - i
        f = f * f * (3 - 2 * f)
        v = 0.0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    h = ((i[:, 0] + dx) * 73856093 ^ (i[:, 1] + dy) * 19349663 ^ (i[:, 2] + dz) * 83492791 ^ (seed + o) * 2654435) & 0xffffff
                    h = (h * 1103515245 + 12345) >> 8 & 0xffff
                    v = v + (h / 65535.0) * (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
        out, tot, amp, p = out + v * amp, tot + amp, amp * 0.5, p * 2.03
    return out / tot


def ramp(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class St:
    """Style of a polygon: surface, tint (linear), second surface amount, moss, smoothing angle in degrees."""

    def __init__(self, surf, tint=(1, 1, 1), mix=0.0, moss=0.0, smooth=0.0, off=(0, 0), rot=False, scale=1.0):
        self.surf, self.mix, self.moss, self.smooth, self.off, self.rot, self.scale = surf, mix, moss, smooth, off, rot, scale
        self.tint = srgb(tint) if isinstance(tint, str) else np.asarray(tint, float)

    def but(self, **k):
        o = St.__new__(St)
        o.__dict__.update(self.__dict__)
        for a, b in k.items():
            setattr(o, a, srgb(b) if a == 'tint' and isinstance(b, str) else np.asarray(b, float) if a == 'tint' else b)
        return o


class Face:
    __slots__ = ('p', 'uv', 'surf', 'tint', 'mix', 'moss', 'smooth', 'wind', 'n')

    def __init__(self, p, uv, surf, tint, mix, moss, smooth, wind=None):
        self.p, self.uv, self.surf, self.tint, self.mix, self.moss, self.smooth, self.wind = p, uv, surf, tint, mix, moss, smooth, wind
        self.n = None


def newell(p):
    q = np.roll(p, -1, 0)
    n = np.array([((p[:, 1] - q[:, 1]) * (p[:, 2] + q[:, 2])).sum(), ((p[:, 2] - q[:, 2]) * (p[:, 0] + q[:, 0])).sum(), ((p[:, 0] - q[:, 0]) * (p[:, 1] + q[:, 1])).sum()])
    return n


def planar_uv(p, n, st):
    l = np.linalg.norm(n)
    n = n / l if l > 1e-12 else Z
    if abs(n[2]) > 0.96:
        t, b = np.array([1.0, 0, 0]), np.array([0, 1.0, 0])
    else:
        t = np.cross(Z, n)
        t /= np.linalg.norm(t)
        b = np.cross(n, t)
    uv = np.stack([p @ t, p @ b], 1)
    if st.rot:
        uv = uv[:, ::-1].copy()
    return uv * st.scale + np.asarray(st.off, float)


class Part:
    def __init__(self):
        self.f = []

    # ---------------------------------------------------------------- polygons

    def add(self, p, st, uv=None, tint=None, mix=None, moss=None, wind=None):
        p = np.asarray(p, float)
        k = len(p)
        if uv is None:
            uv = planar_uv(p, newell(p), st)
        full = lambda v, d: np.broadcast_to(np.asarray(d if v is None else v, float), (k,)).copy()
        t = np.broadcast_to(np.asarray(st.tint if tint is None else tint, float), (k, 3)).copy()
        self.f.append(Face(p, np.asarray(uv, float).copy(), st.surf, t, full(mix, st.mix), full(moss, st.moss), st.smooth, None if wind is None else np.asarray(wind, float).reshape(k, 4)))
        return self

    def poly(self, pts, st, holes=(), **k):
        """Planar polygon, may be concave or have holes; corners run counter-clockwise seen from outside."""
        loops = [np.asarray(pts, float)] + [np.asarray(h, float) for h in holes]
        n = newell(loops[0])
        allp = np.concatenate(loops)
        uv = planar_uv(allp, n, st)
        for tri in tessellate_polygon([[Vector(q) for q in l] for l in loops]):
            t = list(tri)
            if np.dot(newell(allp[t]), n) < 0:
                t = t[::-1]
            if np.linalg.norm(newell(allp[t])) < 1e-9:
                continue
            self.add(allp[t], st, uv=uv[t], **k)
        return self

    def grid(self, pts, st, uv=None, closed_u=False, tint=None, mix=None, moss=None, wind=None, flip=False):
        """pts[i][j]: i along v (rows), j along u. Counter-clockwise when u runs right and v runs up seen from outside."""
        pts = np.asarray(pts, float)
        nv, nu = pts.shape[:2]
        for i in range(nv - 1):
            for j in range(nu - 1 + (1 if closed_u else 0)):
                j1 = (j + 1) % nu
                ids = [(i, j), (i, j1), (i + 1, j1), (i + 1, j)]
                if flip:
                    ids = ids[::-1]
                q = np.array([pts[a] for a in ids])
                w = lambda v: None if v is None else np.array([v[a] for a in ids])
                uvq = None if uv is None else (uv(ids, j) if callable(uv) else np.array([uv[a] for a in ids]))
                if np.linalg.norm(newell(q)) < 1e-10:
                    continue
                self.add(q, st, uv=uvq, tint=w(tint), mix=w(mix), moss=w(moss), wind=w(wind))
        return self

    # ---------------------------------------------------------------- solids

    def box(self, c, size, st, skip='', top=None, side=None):
        """c = centre of the bottom face, size = (x, y, z). skip: any of N S E W T B (north = +Y)."""
        (x, y, z), (w, d, h) = c, size
        x0, x1, y0, y1, z1 = x - w / 2, x + w / 2, y - d / 2, y + d / 2, z + h
        side = side or st
        q = {
            'S': [(x0, y0, z), (x1, y0, z), (x1, y0, z1), (x0, y0, z1)], 'N': [(x1, y1, z), (x0, y1, z), (x0, y1, z1), (x1, y1, z1)],
            'E': [(x1, y0, z), (x1, y1, z), (x1, y1, z1), (x1, y0, z1)], 'W': [(x0, y1, z), (x0, y0, z), (x0, y0, z1), (x0, y1, z1)],
            'T': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], 'B': [(x0, y1, z), (x1, y1, z), (x1, y0, z), (x0, y0, z)],
        }
        for k, p in q.items():
            if k not in skip:
                self.add(p, (top or st) if k == 'T' else side if k in 'NSEW' else st)
        return self

    def rbox(self, c, size, st, r=0.02, skip=''):
        """Box with one chamfer, for things seen from close by. The chamfer is smooth-shaded into the faces."""
        (x, y, z), (w, d, h) = c, size
        s = st.but(smooth=50)

        def octo(zz, inset):
            e, q = r if inset else 0, r
            a, b = w / 2 - e, d / 2 - e
            return np.array([(x - a + q, y - b, zz), (x + a - q, y - b, zz), (x + a, y - b + q, zz), (x + a, y + b - q, zz),
                             (x + a - q, y + b, zz), (x - a + q, y + b, zz), (x - a, y + b - q, zz), (x - a, y - b + q, zz)])
        lo = z if 'B' in skip else z + r
        rings = ([octo(z, True)] if 'B' not in skip else []) + [octo(lo, False), octo(z + h - r, False), octo(z + h, True)]
        for a, b in zip(rings[:-1], rings[1:]):
            for j in range(8):
                k = (j + 1) % 8
                self.add([a[j], a[k], b[k], b[j]], s)
        if 'T' not in skip:
            self.poly(rings[-1], s)
        if 'B' not in skip:
            self.poly(rings[0][::-1], s)
        return self

    def frustum(self, c, lower, upper, h, st, skip='', top=None, shift=(0, 0)):
        """Tapered block: lower and upper = (x, y) sizes."""
        x, y, z = c
        a = [(x + sx * lower[0] / 2, y + sy * lower[1] / 2, z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        b = [(x + shift[0] + sx * upper[0] / 2, y + shift[1] + sy * upper[1] / 2, z + h) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i, k in enumerate('SENW'):
            j = (i + 1) % 4
            if k not in skip:
                self.add([a[i], a[j], b[j], b[i]], st)
        if 'T' not in skip:
            self.add(b, top or st)
        if 'B' not in skip:
            self.add(a[::-1], st)
        return self

    def cyl(self, p0, p1, r0, r1=None, n=10, st=None, caps='', turn=0.0, uv=None):
        """Tapered tube between two points. caps: '0', '1' or '01'."""
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        r1 = r0 if r1 is None else r1
        ax = p1 - p0
        l = np.linalg.norm(ax)
        ax = ax / l
        a = np.cross(ax, Z)
        a = np.array([1.0, 0, 0]) if np.linalg.norm(a) < 1e-3 else a / np.linalg.norm(a)
        b = np.cross(ax, a)
        an = turn + np.arange(n + 1) * 2 * np.pi / n
        d = np.cos(an)[:, None] * a + np.sin(an)[:, None] * b
        s = st if st.smooth else st.but(smooth=60)
        lo, hi = p0 + d * r0, p1 + d * r1
        rm = (r0 + r1) / 2
        for j in range(n):
            u0, u1 = an[j] * rm, an[j + 1] * rm
            q = np.array([(u0, 0), (u1, 0), (u1, l), (u0, l)])
            if st.rot:
                q = q[:, ::-1]
            self.add([lo[j], lo[j + 1], hi[j + 1], hi[j]], s, uv=q * st.scale + np.asarray(st.off) if uv is None else uv(j, n))
        if '0' in caps:
            self.poly(lo[:-1][::-1], st)
        if '1' in caps:
            self.poly(hi[:-1], st)
        return self

    def lathe(self, prof, n, st, c=(0, 0, 0), a0=0.0, a1=2 * np.pi, uvscale=(1, 1)):
        """Turns a profile [(radius, z), ...] (bottom to top) round the vertical axis."""
        prof = np.asarray(prof, float)
        c = np.asarray(c, float)
        an = np.linspace(a0, a1, n + 1)
        run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))])
        rm = max(prof[:, 0].max(), 1e-3)
        s = st if st.smooth else st.but(smooth=45)
        for i in range(len(prof) - 1):
            for j in range(n):
                q = []
                uv = []
                for k, m in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)):
                    r, z = prof[k]
                    q.append(c + (r * math.cos(an[m]), r * math.sin(an[m]), z))
                    uv.append((an[m] * rm * uvscale[0], run[k] * uvscale[1]))
                q = np.array(q)
                keep = [0]
                for m in range(1, 4):
                    if np.linalg.norm(q[m] - q[keep[-1]]) > 1e-6 and np.linalg.norm(q[m] - q[0]) > 1e-6:
                        keep.append(m)
                if len(keep) > 2:
                    self.add(q[keep], s, uv=np.array(uv)[keep])
        return self

    def sweep(self, path, section, st, closed=True, caps=False, up=Z, uvs=None):
        """
        Drags a 2D section [(sideways to the right, up), ...] along a path. A closed section runs counter-clockwise seen from behind
        (looking along the path); of an open one the outside lies to the right hand of its direction (right to left = faces up).
        """
        path = np.asarray(path, float)
        sec = np.asarray(section, float)
        n = len(path)
        tan = np.zeros_like(path)
        tan[1:-1] = path[2:] - path[:-2]
        tan[0], tan[-1] = path[1] - path[0], path[-1] - path[-2]
        rows = []
        for i in range(n):
            t = tan[i] / np.linalg.norm(tan[i])
            r = np.cross(t, up)
            r /= np.linalg.norm(r)
            v = np.cross(r, t)
            rows.append(path[i] + sec[:, :1] * r + sec[:, 1:] * v)
        rows = np.array(rows)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        ring = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([sec, sec[:1]]), axis=0), axis=1))])
        m = len(sec)
        for i in range(n - 1):
            for j in range(m if closed else m - 1):
                k = (j + 1) % m
                q = [rows[i][k], rows[i][j], rows[i + 1][j], rows[i + 1][k]]
                uv = np.array([(run[i], ring[j + 1]), (run[i], ring[j]), (run[i + 1], ring[j]), (run[i + 1], ring[j + 1])]) * st.scale
                if uvs is not None:
                    uv = uvs(uv)
                self.add(q, st, uv=uv + np.asarray(st.off))
        if caps:
            self.poly(rows[0], st)
            self.poly(rows[-1][::-1], st)
        return self

    # ---------------------------------------------------------------- whole-part operations

    def __iadd__(self, o):
        self.f += o.f
        return self

    def copy(self):
        o = Part()
        o.f = [Face(f.p.copy(), f.uv.copy(), f.surf, f.tint.copy(), f.mix.copy(), f.moss.copy(), f.smooth, None if f.wind is None else f.wind.copy()) for f in self.f]
        return o

    def map(self, fn):
        for f in self.f:
            f.p = fn(f.p)
        return self

    def move(self, x=0, y=0, z=0):
        return self.map(lambda p: p + (x, y, z))

    def turn(self, deg, about=(0, 0)):
        a = math.radians(deg)
        c, s = math.cos(a), math.sin(a)
        m = np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
        o = np.array([about[0], about[1], 0.0])
        return self.map(lambda p: (p - o) @ m + o)

    def tilt(self, axis, deg, about=(0, 0, 0)):
        a = math.radians(deg)
        c, s = math.cos(a), math.sin(a)
        m = np.array([[1, 0, 0], [0, c, s], [0, -s, c]]) if axis == 'x' else np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
        o = np.asarray(about, float)
        return self.map(lambda p: (p - o) @ m + o)

    def size(self, sx, sy=None, sz=None):
        k = np.array([sx, sx if sy is None else sy, sx if sz is None else sz], float)
        self.map(lambda p: p * k)
        if np.prod(k) < 0:
            for f in self.f:
                f.p, f.uv, f.tint, f.mix, f.moss = f.p[::-1], f.uv[::-1], f.tint[::-1], f.mix[::-1], f.moss[::-1]
                if f.wind is not None: f.wind = f.wind[::-1]
        return self

    def mirror(self, axis=0):
        k = [1, 1, 1]
        k[axis] = -1
        return self.size(*k)

    def shade(self, fn):
        """fn(points) -> multiplier of the tint per corner (or rgb)."""
        for f in self.f:
            m = np.asarray(fn(f.p), float)
            f.tint = f.tint * (m[:, None] if m.ndim == 1 else m)
        return self

    def wear(self, fn, what='moss', add=True):
        for f in self.f:
            v = np.asarray(fn(f.p, f), float)
            setattr(f, what, np.clip(getattr(f, what) + v if add else np.broadcast_to(v, (len(f.p),)), 0, 1))
        return self

    def cut(self, axis, at, keep=None):
        """Splits every polygon along planes (axis 0, 1, 2 at the given positions), so that occlusion and moss get corners to live on. Before baking."""
        for c in at:
            out = []
            for f in self.f:
                if keep and not keep(f):
                    out.append(f)
                    continue
                d = f.p[:, axis] - c
                if d.min() > -1e-4 or d.max() < 1e-4:
                    out.append(f)
                    continue
                for sgn in (1, -1):
                    rows = []
                    k = len(d)
                    att = np.concatenate([f.p, f.uv, f.tint, f.mix[:, None], f.moss[:, None]] + ([f.wind] if f.wind is not None else []), 1)
                    for i in range(k):
                        j = (i + 1) % k
                        a, b = d[i] * sgn, d[j] * sgn
                        if a >= -1e-6:
                            rows.append(att[i])
                        if (a > 1e-6 and b < -1e-6) or (a < -1e-6 and b > 1e-6):
                            rows.append(att[i] + (att[j] - att[i]) * (a / (a - b)))
                    if len(rows) > 2:
                        r = np.array(rows)
                        out.append(Face(r[:, :3], r[:, 3:5], f.surf, r[:, 5:8], r[:, 8], r[:, 9], f.smooth, r[:, 10:14] if f.wind is not None else None))
            self.f = out
        return self

    def refine(self, step, keep=None):
        """Cuts at regular steps in x, y and z."""
        if not self.f:
            return self
        p = np.concatenate([f.p for f in self.f])
        for a in range(3):
            lo, hi = p[:, a].min(), p[:, a].max()
            n = int((hi - lo) / step)
            if n > 0:
                self.cut(a, [lo + (hi - lo) * (i + 1) / (n + 1) for i in range(n)], keep)
        return self

    def bevel(self, width, angle=30, segments=1):
        """Blender's own bevel, keeping uv, tint and masks."""
        bm, layers = to_bmesh(self)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle)]
        bmesh.ops.bevel(bm, geom=edges, offset=width, offset_type='OFFSET', segments=segments, profile=0.5, affect='EDGES', clamp_overlap=True)
        self.f = from_bmesh(bm, layers)
        for f in self.f:
            f.smooth = max(f.smooth, 45)
        return self

    def tris(self):
        return sum(len(f.p) - 2 for f in self.f)

    def bounds(self):
        p = np.concatenate([f.p for f in self.f])
        return p.min(0), p.max(0)

    # ---------------------------------------------------------------- baking

    def occlude(self, rays=48, reach=2.5, ground=None, floor=0.12, extra=None, power=1.0):
        """Ambient occlusion per corner. ground = height of a big plane below, extra = Part that only casts."""
        verts, polys = [], []
        for f in self.f + (extra.f if extra else []):
            if f.wind is not None:
                continue
            b = len(verts)
            verts += [Vector(q) for q in f.p]
            polys.append(tuple(range(b, b + len(f.p))))
        if ground is not None:
            b = len(verts)
            r = 400.0
            verts += [Vector((-r, -r, ground)), Vector((r, -r, ground)), Vector((r, r, ground)), Vector((-r, r, ground))]
            polys.append((b, b + 1, b + 2, b + 3))
        tree = BVHTree.FromPolygons(verts, polys, epsilon=0.0)
        k = np.arange(rays) + 0.5
        z = np.sqrt(1 - k / rays)
        ph = k * 2.399963
        dirs = np.stack([np.sqrt(1 - z * z) * np.cos(ph), np.sqrt(1 - z * z) * np.sin(ph), z], 1)
        memo, cast = {}, tree.ray_cast
        smooth_normals(self)
        for f in self.f:
            if f.wind is not None:                      # cloth and signs: lit from both sides, no baked shade
                continue
            vals = np.empty(len(f.p))
            mid = f.p.mean(0)
            flat = newell(f.p)
            flat /= np.linalg.norm(flat) + 1e-12
            for i, p in enumerate(f.p):
                n = f.n[i]
                key = (round(p[0], 3), round(p[1], 3), round(p[2], 3), round(n[0], 2), round(n[1], 2), round(n[2], 2))
                v = memo.get(key)
                if v is None:
                    t = np.cross(n, (0.0, 0.0, 1.0) if abs(n[2]) < 0.9 else (1.0, 0.0, 0.0))
                    t /= np.linalg.norm(t)
                    b = np.cross(n, t)
                    o = Vector(p + flat * 0.012 + (mid - p) * 0.02)
                    hit = 0.0
                    for q in (dirs @ np.stack([t, b, n])).tolist():
                        h = cast(o, q, reach)
                        if h[0] is not None:
                            hit += 1 - (h[3] / reach) ** 1.5
                    v = max(floor, (1 - hit / rays)) ** power
                    memo[key] = v
                vals[i] = v
            f.tint = np.concatenate([f.tint[:, :3], vals[:, None]], 1)
        return self


def smooth_normals(part):
    """Fills f.n: face normals, averaged with neighbours whose normal lies within the smoothing angle."""
    table = {}
    for f in part.f:
        n = newell(f.p)
        l = np.linalg.norm(n)
        f.n = np.tile(n / l if l > 1e-12 else Z, (len(f.p), 1))
        if f.smooth:
            for p in f.p:
                table.setdefault((round(p[0], 3), round(p[1], 3), round(p[2], 3)), []).append((f.n[0], l))
    for f in part.f:
        if not f.smooth:
            continue
        base = f.n[0].copy()
        lim = math.cos(math.radians(f.smooth))
        for i, p in enumerate(f.p):
            s = np.zeros(3)
            for n, w in table[(round(p[0], 3), round(p[1], 3), round(p[2], 3))]:
                if n @ base > lim:
                    s += n * w
            l = np.linalg.norm(s)
            f.n[i] = s / l if l > 1e-12 else base


def to_bmesh(part):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('uv')
    col = bm.loops.layers.float_color.new('tint')
    msk = bm.loops.layers.uv.new('mask')
    names = sorted({f.surf for f in part.f})
    for f in part.f:
        vs = [bm.verts.new(q) for q in f.p]
        try:
            g = bm.faces.new(vs)
        except ValueError:
            continue
        g.material_index = names.index(f.surf)
        for i, l in enumerate(g.loops):
            l[uv].uv = f.uv[i]
            l[col] = (*f.tint[i][:3], 1)
            l[msk].uv = (f.mix[i], f.moss[i])
    return bm, (names, 'uv', 'tint', 'mask')


def from_bmesh(bm, layers):
    names = layers[0]
    uv, col, msk = bm.loops.layers.uv['uv'], bm.loops.layers.float_color['tint'], bm.loops.layers.uv['mask']
    out = []
    for g in bm.faces:
        ls = list(g.loops)
        f = Face(np.array([l.vert.co[:] for l in ls], float), np.array([l[uv].uv[:] for l in ls], float), names[g.material_index],
                 np.array([l[col][:3] for l in ls], float), np.array([l[msk].uv[0] for l in ls], float), np.array([l[msk].uv[1] for l in ls], float), 0)
        if np.linalg.norm(newell(f.p)) > 1e-10:
            out.append(f)
    bm.free()
    return out


# -------------------------------------------------------------------------------------------------------- pictures

def cell(sheet, name, x0=0.0, y0=0.0, x1=1.0, y1=1.0, pad=0.004):
    """uv corners (lower left, lower right, upper right, upper left) of a picture in the facade or train sheet. x0..y1 crop it, y up."""
    import importlib
    sys.path.insert(0, str(Path(__file__).parent))
    p = importlib.import_module('cells')
    c, r, w = (p.FACADE if sheet == 'facade' else p.TRAIN)[name]
    u0, u1 = c / 4 + pad, (c + w) / 4 - pad
    v0, v1 = 1 - (r + 1) / 4 + pad, 1 - r / 4 - pad
    a, b = u0 + (u1 - u0) * x0, u0 + (u1 - u0) * x1
    q, t = v0 + (v1 - v0) * y0, v0 + (v1 - v0) * y1
    return np.array([(a, q), (b, q), (b, t), (a, t)])


def picture(part, sheet, name, quad, tint=(1, 1, 1), crop=(0, 0, 1, 1)):
    """Puts a picture on a quad given as lower left, lower right, upper right, upper left."""
    part.add(quad, St(sheet, tint), uv=cell(sheet, name, *crop))
    return part


PRINTS = json.loads((Path(__file__).parent / 'prints.json').read_text())
#: Pictures of a named file in the order of their first use; None while an old one is built.
SLOTS = None


def print_uv(name, crop=(0, 0, 1, 1), inset=1.5):
    """uv corners (lower left, lower right, upper right, upper left) of a picture on the print sheet; crop with y up. v runs downwards there."""
    if SLOTS is not None:
        if name not in SLOTS:
            SLOTS.append(name)
        k = SLOTS.index(name) * 2
        return np.array([(k + crop[0], 1 - crop[1]), (k + crop[2], 1 - crop[1]), (k + crop[2], 1 - crop[3]), (k + crop[0], 1 - crop[3])], float)
    x, y, w, h = PRINTS[name]
    x, y, w, h = x + inset, y + inset, w - 2 * inset, h - 2 * inset
    x0, x1, y0, y1 = x + w * crop[0], x + w * crop[2], y + h * (1 - crop[1]), y + h * (1 - crop[3])
    return np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)]) / 2048


def printed(part, name, quad, tint=(1, 1, 1), crop=(0, 0, 1, 1), wind=(0, 0, 0, 0)):
    """A printed picture on a quad: lower left, lower right, upper right, upper left as the reader sees it."""
    w = np.asarray(wind, float)
    part.add(quad, St('paint', tint), uv=print_uv(name, crop), wind=np.tile(w, (4, 1)) if w.ndim == 1 else w)
    return part


def printed_poly(part, name, pts, frame, tint=(1, 1, 1), wind=(0, 0, 0, 0)):
    """A polygon cut out of a picture. frame = (origin, right vector, up vector) spanning the whole picture."""
    o, r, u = (np.asarray(v, float) for v in frame)
    c = print_uv(name)
    p = np.asarray(pts, float)
    a = ((p - o) @ r) / (r @ r)
    b = ((p - o) @ u) / (u @ u)
    uv = c[0] + a[:, None] * (c[1] - c[0]) + b[:, None] * (c[3] - c[0])
    part.add(p, St('paint', tint), uv=uv, wind=np.tile(np.asarray(wind, float), (len(p), 1)))
    return part


def cloth(part, name, corner, right, up, nx, ny, sway, tint=(1, 1, 1), pinned='left', crop=(0, 0, 1, 1), glow=0.0, bulge=None, thick=1.0):
    """
    A flag or banner as a grid. corner = lower left. sway = metres at the free end.
    pinned: 'left' (flag on a pole), 'topbottom' (banner on two ropes), 'top' (hanging).
    """
    o, r, u = (np.asarray(v, float) for v in (corner, right, up))
    c = print_uv(name, crop)
    n = np.cross(r, u)
    n /= np.linalg.norm(n)
    P, U, W = [], [], []
    for i in range(ny + 1):
        b = i / ny
        rp, ru, rw = [], [], []
        for j in range(nx + 1):
            a = j / nx
            off = 0 if bulge is None else bulge(a, b)
            rp.append(o + r * a + u * b + n * off)
            ru.append(c[0] + a * (c[1] - c[0]) + b * (c[3] - c[0]))
            free = a if pinned == 'left' else 4 * b * (1 - b) if pinned == 'topbottom' else (1 - b)
            phase = a * np.linalg.norm(r) / 2.2 + (0.25 * b if pinned == 'left' else b * 0.6)
            rw.append((sway * free ** 1.2, phase, thick, glow))
        P.append(rp); U.append(ru); W.append(rw)
    part.grid(P, St('paint', tint, smooth=80), uv=np.array(U), wind=np.array(W))
    return part


def sprig(part, name, at, size, turn=0.0, tilt=0.0, cards=2, sway=0.02, tint=(.62, .60, .56), hang=False):
    """A plant from the print sheet as crossed cards. hang: grows downwards from `at` (creepers)."""
    x, y, z = at
    for k in range(cards):
        a = math.radians(turn + k * 180 / cards)
        c, s = math.cos(a) * size / 2, math.sin(a) * size / 2
        h = size * (0.92 if name != 'banana' else 1.6)
        if name == 'banana':
            c, s = c * 0.6, s * 0.6
        lean = math.radians(tilt)
        ox, oy = -math.sin(a) * math.sin(lean) * h, math.cos(a) * math.sin(lean) * h
        h2 = h * math.cos(lean)
        lo, hi = (z - h2, z) if hang else (z - 0.03 * size, z + h2)
        o0, o1 = ((ox, oy), (0, 0)) if hang else ((0, 0), (ox, oy))
        q = [(x - c + o0[0], y - s + o0[1], lo), (x + c + o0[0], y + s + o0[1], lo), (x + c + o1[0], y + s + o1[1], hi), (x - c + o1[0], y - s + o1[1], hi)]
        free, fixed = (sway, turn * 0.01, 0.8, 0), (0.0, turn * 0.01, 0.8, 0)
        w = [free, free, fixed, fixed] if hang else [fixed, fixed, free, free]
        part.add(q, St('paint', tint), uv=print_uv(name), wind=np.array(w))
    return part


# -------------------------------------------------------------------------------------------------------- export

def arrays(part, printed):
    """Unique vertices and triangles of the solid or the printed polygons."""
    rows, tri, b0 = [], [], 0
    for f in part.f:
        if (f.wind is not None) != printed:
            continue
        k = len(f.p)
        tint = f.tint if f.tint.shape[1] == 4 else np.concatenate([f.tint, np.ones((k, 1))], 1)
        col = np.concatenate([np.sqrt(np.clip(tint[:, :3], 0, 1)), np.clip(tint[:, 3:], 0, 1)], 1)
        if printed:
            uv, surf = f.uv, f.wind
        else:
            a, _, b = f.surf.partition('+')
            assert SLOTS is not None or max(SURF[a], SURF[b or a]) < COMMON, f'{f.surf}: only named files may use this surface'
            uv = f.uv / TILE[a] if TILE[a] else f.uv
            surf = np.stack([np.full(k, SURF[a]), np.full(k, SURF[b or a]), f.mix if b else np.zeros(k), f.moss], 1)
        p = np.stack([f.p[:, 0], f.p[:, 2], -f.p[:, 1]], 1)
        n = np.stack([f.n[:, 0], f.n[:, 2], -f.n[:, 1]], 1)
        rows.append(np.concatenate([p, n, uv, col, surf], 1))
        tri += [(b0, b0 + i, b0 + i + 1) for i in range(1, k - 1)]
        b0 += k
    if not rows:
        return None
    v = np.concatenate(rows)
    q = np.round(v * np.array([2000] * 3 + [200] * 3 + [4000] * 2 + [255] * 4 + [250] * 4)).astype(np.int64)
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    t = inv.reshape(-1)[np.array(tri)]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return v[first], t


def write_glb(path, nodes):
    """nodes: list of (name, Part, extras)."""
    blob = bytearray()
    views, acc, meshes, gn = [], [], [], []

    def put(a, target, ctype, typ, norm=False, minmax=False):
        while len(blob) % 4: blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': target})
        blob.extend(a.tobytes())
        d = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(a), 'type': typ}
        if typ == 'SCALAR': d['count'] = a.size
        if norm: d['normalized'] = True
        if minmax: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(d)
        return len(acc) - 1

    for name, part, extras in nodes:
        prims = []
        extras = dict(extras or {})
        for m, printed in enumerate((False, True)):
            r = arrays(part, printed)
            if r is None:
                continue
            v, t = r
            if SLOTS is not None and printed:
                slot = np.clip(((v[:, 6] + .5) // 2).astype(int), 0, len(SLOTS) - 1)
                used, local = np.unique(slot, return_inverse=True)
                v[:, 6] += (local.reshape(-1) - slot) * 2
                extras['pictures'] = [SLOTS[i] for i in used]
            elif SLOTS is not None:
                used, local = np.unique(v[:, 12:14].astype(int), return_inverse=True)
                v[:, 12:14] = local.reshape(-1, 2)
                extras['surfaces'] = [list(SURF)[i] for i in used]
            f32 = lambda a: a.astype('<f4')
            at = {
                'POSITION': put(f32(v[:, :3]), 34962, 5126, 'VEC3', minmax=True), 'NORMAL': put(f32(v[:, 3:6]), 34962, 5126, 'VEC3'),
                'TEXCOORD_0': put(f32(v[:, 6:8]), 34962, 5126, 'VEC2'), 'COLOR_0': put((v[:, 8:12] * 255 + 0.5).astype('u1'), 34962, 5121, 'VEC4', norm=True),
                '_SURF': put(f32(v[:, 12:16]), 34962, 5126, 'VEC4'),
            }
            idx = t.reshape(-1)
            i = put(idx.astype('<u2' if len(v) < 65536 else '<u4'), 34963, 5123 if len(v) < 65536 else 5125, 'SCALAR')
            prims.append({'attributes': at, 'indices': i, 'material': m})
        meshes.append({'name': name, 'primitives': prims})
        g = {'name': name, 'mesh': len(meshes) - 1}
        if extras: g['extras'] = extras
        gn.append(g)
    while len(blob) % 4: blob.append(0)
    doc = {
        'asset': {'version': '2.0', 'generator': 'CLOUDBREAK landmarks kit'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(gn)))}], 'nodes': gn, 'meshes': meshes,
        'materials': [{'name': n, 'pbrMetallicRoughness': {'baseColorFactor': c, 'roughnessFactor': 0.8, 'metallicFactor': 0}} for n, c in (('solid', [.6, .58, .54, 1]), ('print', [.8, .78, .72, 1]))],
        'buffers': [{'byteLength': len(blob)}], 'bufferViews': views, 'accessors': acc,
    }
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))


def lamp(x, y, z, color='warm', size=.8):
    """A lamp for `extras={'lamps': [...]}` of a named model: place in Blender axes, warm | tube | red | sodium, radius of the halo in metres."""
    return [x, z, -y, color, size]


class Book:
    """Collects the finished assets of one GLB. Create it before anything is modelled."""

    def __init__(self, name, named=False, place=None):
        global SLOTS
        self.name, self.nodes, self.t0, self.place = name, [], time.time(), place
        SLOTS = [] if named or place else None
        own = ROOT / f'src/tracks/{place}/surfaces.ts'
        if place and own.exists():
            for n in re.findall(r'export const (\w+): SurfaceSet', own.read_text()):
                add_surfaces(own, n)

    def put(self, name, *lods, bake=True, ground=0.0, rays=40, reach=1.6, extras=None, **k):
        for i, part in enumerate(lods):
            if bake:
                part.occlude(rays=rays if i == 0 else rays // 2, reach=reach, ground=ground, **k)
            smooth_normals(part)
            self.nodes.append((name if i == 0 else f'{name}_lod{i}', part, extras if i == 0 else None))
        print(f'  {name:18s} tris {" / ".join(str(p.tris()) for p in lods)}', flush=True)

    def save(self):
        path = RAW / (self.place or '') / f'{self.name}.glb'
        write_glb(path, self.nodes)
        print(f'{self.name}: {len(self.nodes)} nodes, {path.stat().st_size / 1024:.0f} KB raw, {time.time() - self.t0:.1f} s', flush=True)
        # build.sh packs what stands in these lines.
        print(f'PACK {path} {ROOT}/public/models/{self.place or "landmarks"}/{self.name}.glb', flush=True)
