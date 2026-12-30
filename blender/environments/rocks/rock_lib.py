"""
Rocks as signed distance volumes (numpy), meshed with OpenVDB, reduced with Blender's decimator.

Blender axes: X along the road, Y into the hill, Z up. For cliffs the volume is sheared by the batter of the cut,
so that its Y axis measures distance behind the sloping design face.
"""
import math

import bpy
import numpy as np
import openvdb

F = np.float32


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smax(a, b, k):
    """Intersection with a fillet of about k metres."""
    if k <= 0:
        return np.maximum(a, b)
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.linalg.norm(v)


class Volume:
    def __init__(self, lo, hi, h, batter=0.0):
        self.h, self.batter = h, batter
        self.lo = np.array(lo, dtype=float)
        n = np.ceil((np.array(hi) - self.lo) / h).astype(int) + 1
        n += n % 2
        self.n = tuple(int(i) for i in n)
        self.x = (self.lo[0] + h * np.arange(n[0])).astype(F)[:, None, None]
        self.y0 = (self.lo[1] + h * np.arange(n[1])).astype(F)[None, :, None]
        self.z = (self.lo[2] + h * np.arange(n[2])).astype(F)[None, None, :]
        self.d = np.full(self.n, 1.0, F)

    # ---- building
    def window(self, lo, hi):
        """Index ranges of an axis-aligned box given in volume coordinates."""
        a = np.clip(np.floor((np.array(lo) - self.lo) / self.h).astype(int), 0, self.n)
        b = np.clip(np.ceil((np.array(hi) - self.lo) / self.h).astype(int) + 1, 0, self.n)
        return tuple(slice(i, max(i, j)) for i, j in zip(a, b))

    def coords(self, w):
        x, z = self.x[w[0]], self.z[:, :, w[2]]
        return x, self.y0[:, w[1]] + self.batter * z, z

    def convex(self, planes, lo, hi, k):
        """Union with an intersection of half spaces n . p < d inside the window."""
        w = self.window(lo, hi)
        if any(s.stop <= s.start for s in w):
            return
        x, y, z = self.coords(w)
        sd = None
        for n, d in planes:
            p = n[0] * x + n[1] * y + n[2] * z - d
            sd = p.astype(F) if sd is None else smax(sd, p, k).astype(F)
        self.d[w] = np.minimum(self.d[w], sd)

    # ---- noise and blur (periodic, which nobody sees)
    def _freq(self):
        kx = np.fft.fftfreq(self.n[0], self.h).astype(F)[:, None, None]
        ky = np.fft.fftfreq(self.n[1], self.h).astype(F)[None, :, None]
        kz = np.fft.rfftfreq(self.n[2], self.h).astype(F)[None, None, :]
        return kx, ky, kz

    def noise(self, rng, lo, hi, beta=1.7, stretch=(1, 1, 1)):
        kx, ky, kz = self._freq()
        f = np.sqrt((kx * stretch[0]) ** 2 + (ky * stretch[1]) ** 2 + (kz * stretch[2]) ** 2)
        f[0, 0, 0] = 1
        amp = f ** (-beta - 0.5) * smooth(0.7 / hi, 1.1 / hi, f) * (1 - smooth(0.8 / lo, 1.25 / lo, f))
        amp[0, 0, 0] = 0
        w = rng.standard_normal(self.n, dtype=F)
        out = np.fft.irfftn(np.fft.rfftn(w) * amp.astype(F), s=self.n, axes=(0, 1, 2)).astype(F)
        return out / (out.std() + 1e-9)

    def blur(self, a, sigma, outside=0.0):
        """Gaussian blur; beyond the front (low Y) and the top (high Z) the field continues as `outside`."""
        pad = int(np.ceil(2.6 * sigma / self.h / 2)) * 2
        m = (self.n[0], self.n[1] + pad, self.n[2] + pad)
        kx = np.fft.fftfreq(m[0], self.h).astype(F)[:, None, None]
        ky = np.fft.fftfreq(m[1], self.h).astype(F)[None, :, None]
        kz = np.fft.rfftfreq(m[2], self.h).astype(F)[None, None, :]
        g = np.exp(-2 * (math.pi * sigma) ** 2 * (kx * kx + ky * ky + kz * kz)).astype(F)
        out = np.fft.irfftn(np.fft.rfftn(a - outside, s=m, axes=(0, 1, 2)) * g, s=m, axes=(0, 1, 2))
        return out[:, :self.n[1], :self.n[2]].astype(F) + outside

    def flutes(self, rng, spacing, depth, share=1.0):
        """Channels that rain has dissolved down the rock, `spacing` metres apart, with sharp crests between them. `share` = 0..1 of their depth, where the rock is thin."""
        run = np.abs(self.noise(rng, 0.5 * spacing, 2.2 * spacing, 1.0, (1, 1, 9)))
        zone = smooth(-1.0, 0.6, self.noise(rng, 3 * spacing, 14 * spacing, 2.0, (1, 1, 2)))
        self.d += (depth * share * (np.minimum(run, 1.6) - 0.8) * (0.25 + 0.75 * zone)).astype(F)

    # ---- sampling
    def sample(self, a, p):
        """Trilinear lookup at points in volume coordinates (y already without the batter)."""
        q = (p - self.lo) / self.h
        i = np.clip(np.floor(q).astype(int), 0, np.array(self.n) - 2)
        t = np.clip(q - i, 0, 1).astype(F)
        out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2])
                    out = out + w * a[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
        return out

    def to_volume(self, p):
        q = np.array(p, dtype=np.float64)
        q[:, 1] -= self.batter * q[:, 2]
        return q

    def bake_fields(self, normal_sigma, scales=(0.10, 0.32, 1.0)):
        """Blurred solid at several radii: gives soft normals, occlusion and convexity for any point."""
        solid = (0.5 - np.clip(self.d / self.h, -0.5, 0.5)).astype(F)
        self.scales = scales
        self.soft = [self.blur(solid, s) for s in scales]
        self.nfield = {s: self.blur(solid, s) for s in normal_sigma}

    def normals(self, p, sigma):
        """Outward unit normals at world points."""
        q, e = self.to_volume(p), self.h
        a = self.nfield[sigma]
        g = []
        for axis in range(3):
            o = np.zeros(3)
            o[axis] = e
            g.append(self.sample(a, q - o) - self.sample(a, q + o))
        n = np.stack([g[0], g[1], g[2] - self.batter * g[1]], -1)
        return (n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)).astype(F)

    def shade(self, p, n):
        """Occlusion 0..1 (1 open), shelter 0..1 (hollows and inner corners), ridge 0..1 (0.5 flat, 1 sharp edge)."""
        ao = np.ones(len(p), F)
        for s, a, w in zip(self.scales, self.soft, (0.75, 0.9, 0.85)):
            occ = self.sample(a, self.to_volume(p + n * 0.6 * s))
            ao *= 1 - w * np.clip((occ - 0.274) / 0.60, 0, 1)
        mid = self.sample(self.soft[1], self.to_volume(p))
        fine = self.sample(self.soft[0], self.to_volume(p))
        shelter = np.clip((mid - 0.5) * 2.6 + 0.35, 0, 1)
        ridge = np.clip(0.5 + (0.5 - fine) * 1.9, 0, 1)
        return ao, shelter, ridge

    # ---- meshing
    def mesh(self, name, step=1):
        """OpenVDB surface of every `step`-th sample as a Blender mesh in world coordinates."""
        d = self.d[::step, ::step, ::step]
        h = self.h * step
        grid = openvdb.FloatGrid(4 * h)
        grid.copyFromArray(np.clip(d, -4 * h, 4 * h).astype(F), tolerance=0.0)
        pts, quads = grid.convertToQuads(0.0)
        p = pts.astype(np.float64) * h + self.lo
        p[:, 1] += self.batter * p[:, 2]
        return p, quads.astype(np.int32)


def jointed(vol, rng, lo, hi, joints, size, keep, chips=2.0, chip=0.12, rounding=(0.03, 0.12), healed=0.35, slip=0.05, gap=0.02):
    """Fills a box with granite broken along joint sets, largest cuts first, and keeps the blocks that `keep` accepts.
    joints: (normal, weight, relative spacing); size: (mean block edge, log deviation); keep(centre, radius) -> bool."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    cloud = lo + (hi - lo) * rng.random((30000, 3))
    normals = [unit(n) for n, _, _ in joints]
    weights = np.array([w for _, w, _ in joints])
    spacing = np.array([k for _, _, k in joints])
    phase = rng.random(3) * 6.28
    count = 0

    def split(ids, planes, move, level):
        nonlocal count
        pts = cloud[ids]
        c = pts.mean(0)
        zone = math.sin(c[0] * 1.7 / size[0] * 0.5 + phase[0]) * math.sin(c[1] * 1.7 / size[0] * 0.5 + phase[1])
        want = size[0] * math.exp(size[1] * (0.8 * zone + rng.normal(0, 0.5)))
        width = np.array([np.ptp(pts @ n) for n in normals]) / spacing
        if len(ids) < 24 or level > 13 or width.max() < 1.45 * want:
            r = 0.5 * np.ptp(pts, axis=0)
            if not keep(c, r):
                return
            out = list(planes)
            for _ in range(rng.poisson(chips)):
                q = pts[rng.integers(len(pts))] - c
                q = unit(q / (r + 1e-3) + rng.normal(0, 0.25, 3))
                out.append((q, float((pts @ q).max()) - chip * min(r) * rng.random()))
            out = [(n, d + float(n @ move)) for n, d in out]
            k = rng.uniform(*rounding) * float(min(r)) * 2
            vol.convex(out, c + move - r - 0.35 * r.max() - 0.1, c + move + r + 0.35 * r.max() + 0.1, k)
            count += 1
            return
        i = rng.choice(len(joints), p=(weights * np.maximum(width / want - 0.7, 0.01) ** 1.6) / (weights * np.maximum(width / want - 0.7, 0.01) ** 1.6).sum())
        n = unit(normals[i] + rng.normal(0, 0.07, 3))
        t = pts @ n
        cut = np.quantile(t, rng.uniform(0.28, 0.72))
        whole = level > 1 and rng.random() < healed
        g = -0.02 if whole else gap * rng.random() ** 1.5
        for sign in (1, -1):
            part = ids[sign * (t - cut) <= 0]
            if len(part) < 8:
                continue
            step = np.zeros(3) if whole else rng.normal(0, slip * 0.8 ** level, 3) * np.array([1, 1, 0.6]) * size[0]
            split(part, planes + [(sign * n, sign * cut - g)], move + step, level + 1)

    split(np.arange(len(cloud)), [], np.zeros(3), 0)
    return count


def to_mesh(name, p, faces):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(p))
    me.vertices.foreach_set('co', p.astype(F).ravel())
    k = faces.shape[1]
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.astype(np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32))
    me.update(calc_edges=True)
    return me


def weld_unused(p, faces):
    used = np.unique(faces)
    remap = np.full(len(p), -1, np.int64)
    remap[used] = np.arange(len(used))
    return p[used], remap[faces]


def largest_parts(p, faces, keep=0.01):
    """Drops loose crumbs: connected parts with less than `keep` of all faces."""
    label = np.arange(len(p))
    while True:
        m = label[faces].min(1)
        new = label.copy()
        for c in range(faces.shape[1]):
            np.minimum.at(new, faces[:, c], m)
        new = new[new]
        if (new == label).all():
            break
        label = new
    f = label[faces[:, 0]]
    ids, count = np.unique(f, return_counts=True)
    good = ids[count >= keep * len(faces)]
    return faces[np.isin(f, good)]


def decimate(p, faces, triangles, name='d'):
    """Quadric edge collapse down to about `triangles`."""
    ob = bpy.data.objects.new(name, to_mesh(name, p, faces))
    bpy.context.scene.collection.objects.link(ob)
    tri = ob.modifiers.new('t', 'TRIANGULATE')
    now = len(faces) * (faces.shape[1] - 2)
    dec = ob.modifiers.new('d', 'DECIMATE')
    dec.ratio = min(1.0, triangles / now)
    dec.use_collapse_triangulate = True
    dep = bpy.context.evaluated_depsgraph_get()
    dep.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dep))
    q = np.zeros(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', q)
    me.calc_loop_triangles()
    t = np.zeros(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', t)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return q.reshape(-1, 3).astype(np.float64), t.reshape(-1, 3)


def make_object(name, p, faces, normals, colors, uv=None, parent=None, extras=None):
    """Mesh object with custom normals, a byte colour layer 'Color' (linear data) and an optional UV map."""
    me = to_mesh(name, p, faces)
    me.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.clip(colors, 0, 1).astype(F).ravel())
    if uv is not None:
        layer = me.uv_layers.new(name='UVMap')
        layer.data.foreach_set('uv', uv[faces.ravel()].astype(F).ravel())
    me.normals_split_custom_set_from_vertices(normals.astype(F))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    for k, v in (extras or {}).items():
        ob[k] = v
    return ob


def export(path, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objects:
        ob.select_set(True)
        for c in ob.children:
            c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                              export_normals=True, export_tangents=False, export_materials='NONE', export_vertex_color='NAME',
                              export_vertex_color_name='Color', export_all_vertex_colors=False, export_extras=True, export_animations=False,
                              export_texcoords=True)
