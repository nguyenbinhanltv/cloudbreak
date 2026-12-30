"""Plant building blocks: foliage cards cut to the outline of their atlas cell, bent leaf strips, bark tubes, occlusion.

Coordinates are glTF's: x right, y up, z towards the viewer, metres; plants stand on y = 0 and may reach below it.
Vertex colour: R ambient occlusion, G how far the wind moves the vertex, B random number per card (0..0.9; 1 marks bark), A light the
leaf grew in (1 = sunlit top of the crown, 0 = deep inside).
"""
import json
import math
import struct

import numpy as np

import floraset
from leafkit import TAU, rng_for, unit

UP = np.array([0.0, 1.0, 0.0])


class Atlas:
    """One leaf atlas of the current set, as pack_atlas.py laid it out."""

    def __init__(self, name):
        meta = json.load(open(floraset.current().atlas))[name]
        self.name, self.size, self.cells = name, meta['size'], meta['cells']

    def uv(self, cell, u, v):
        """Cell coordinates (v up) to glTF texture coordinates (v down)."""
        x, y, w, h = self.cells[cell]['rect']
        inset = 0.75
        return np.stack([(x + np.clip(u * w, inset, w - inset)) / self.size, (y + np.clip((1 - v) * h, inset, h - inset)) / self.size], -1)


class Mesh:
    def __init__(self):
        self.pos, self.nrm, self.uv, self.col, self.tri = [], [], [], [], []
        self.wood = []
        self.count = 0

    def add(self, pos, nrm, uv, col, tri, wood=False):
        n = len(pos)
        self.pos.append(np.asarray(pos, float))
        self.nrm.append(unit(nrm))
        self.uv.append(np.asarray(uv, float))
        c = np.asarray(col, float)
        self.col.append(np.broadcast_to(c, (n, 4)).copy() if c.ndim == 1 else c.copy())
        self.tri.append(np.asarray(tri, int) + self.count)
        self.wood.append(np.full(n, wood))
        self.count += n

    def arrays(self):
        return [np.concatenate(a) for a in (self.pos, self.nrm, self.uv, self.col, self.tri, self.wood)]

    @property
    def triangles(self):
        return sum(len(t) for t in self.tri)


# ------------------------------------------------------------------ foliage cards

def cards(mesh, atlas, names, P, N, U, scale, rng, shape='hull', dome=0.0, flip=True, bend=None, wind=(0.5, 1.0), normals=None):
    """Flat or slightly domed cards.

    names: cell per card, P: anchor position (the twig end or base of the picture), N: direction the card faces, U: where its top points.
    bend(points, card normals) returns shading normals; wind = weight at the anchor and at the far edge.
    """
    P, N, U = np.atleast_2d(P), unit(np.atleast_2d(N)), np.atleast_2d(np.asarray(U, float))
    U = unit(U - N * (U * N).sum(-1, keepdims=True))
    R = np.cross(U, N)
    scale = np.broadcast_to(scale, len(P))
    for i, name in enumerate(names):
        c = atlas.cells[name]
        poly = np.array(c[shape])
        w, h = c['size']
        ax, ay = c['anchor']
        sx = -1.0 if flip and rng.random() < 0.5 else 1.0
        lx, ly = (poly[:, 0] - ax) * w * scale[i], (poly[:, 1] - ay) * h * scale[i]
        reach = max(1e-6, np.hypot(lx, ly).max())
        k = len(poly)
        pts = P[i] + (lx * sx)[:, None] * R[i] + ly[:, None] * U[i]
        uvs = poly
        if dome:
            m = poly.mean(0)
            pts = pts - N[i] * dome * scale[i] * min(w, h) * 0.5
            centre = P[i] + ((m[0] - ax) * w * scale[i] * sx) * R[i] + (m[1] - ay) * h * scale[i] * U[i] + N[i] * dome * scale[i] * min(w, h) * 0.5
            pts = np.vstack([pts, centre])
            uvs = np.vstack([poly, m])
            q = np.arange(k)
            tri = np.stack([np.full(k, k), q, (q + 1) % k], -1)
            far = np.append(np.hypot(lx, ly), np.hypot((m[0] - ax) * w, (m[1] - ay) * h) * scale[i])
        else:
            q = np.arange(1, k - 1)
            tri = np.stack([np.zeros(k - 2, int), q, q + 1], -1)
            far = np.hypot(lx, ly)
        if sx < 0:
            tri = tri[:, ::-1]
        nn = np.broadcast_to(N[i], pts.shape)
        nrm = bend(pts, nn) if bend else nn
        col = np.ones((len(pts), 4))
        col[:, 1] = wind[0] + (wind[1] - wind[0]) * far / reach
        col[:, 2] = rng.random()
        mesh.add(pts, nrm, atlas.uv(name, uvs[:, 0], uvs[:, 1]), col, tri)


def strip(mesh, atlas, cell, path, face, scale=1.0, fold=0.0, width=1.0, rng=None, wind=(0.1, 1.0), roll=0.0, lift=0.25, v0=None, v1=None, mirror=None):
    """A frond or blade picture bent along `path`; `face` is the side that shows, fold > 0 makes a V with a midrib."""
    path = np.asarray(path, float)
    n = len(path)
    c = atlas.cells[cell]
    w = c['size'][0] * scale * width
    lo = c['anchor'][1] if v0 is None else v0
    hi = (1 - (0.035 if c['anchor'][1] < 0.5 else 0)) if v1 is None else v1
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    v = lo + (hi - lo) * s / s[-1]
    t = unit(np.gradient(path, axis=0))
    f = np.asarray(face, float)
    side = unit(np.cross(t, np.broadcast_to(f, t.shape)))
    nrm = np.cross(side, t)
    if roll:
        a = roll * np.linspace(0, 1, n)[:, None]
        side, nrm = side * np.cos(a) + nrm * np.sin(a), nrm * np.cos(a) - side * np.sin(a)
    m = (rng.random() < 0.5) if mirror is None and rng is not None else bool(mirror)
    cols = [-1.0, 0.0, 1.0] if fold else [-1.0, 1.0]
    pts, nn, uv = [], [], []
    for q in cols:
        off = side * q * w * 0.5 * (math.cos(fold) if fold else 1) + nrm * abs(q) * w * 0.5 * (math.sin(fold) if fold else 0)
        pts.append(path + off)
        nn.append(unit(nrm + side * q * lift))
        uu = 0.5 + (q if not m else -q) * 0.5
        uv.append(atlas.uv(cell, np.full(n, uu), v))
    k = len(cols)
    pts, nn, uv = (np.stack(a, 1).reshape(n * k, -1) for a in (pts, nn, uv))
    tri = []
    for i in range(n - 1):
        for j in range(k - 1):
            a, b = i * k + j, i * k + j + 1
            tri += [[a, b, b + k], [a, b + k, a + k]]
    col = np.ones((n * k, 4))
    col[:, 1] = np.repeat(wind[0] + (wind[1] - wind[0]) * (s / s[-1]) ** 1.4, k)
    col[:, 2] = rng.random() if rng is not None else 0.5
    mesh.add(pts, nn, uv, col, tri)


def tube(mesh, atlas, cell, path, radius, sides=6, wind=(0.0, 0.0), tile=None, flare=None, ao=1.0, seed=0.0, span=None):
    """Bark tube. The picture repeats along the stem, so the tube is cut wherever it starts again."""
    path = np.asarray(path, float)
    n = len(path)
    radius = np.broadcast_to(np.asarray(radius, float), n) if np.ndim(radius) else np.full(n, float(radius))
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    length = s[-1]
    size = atlas.cells[cell]['size']
    tile = tile or size[1]
    around = TAU * float(radius.mean())
    # Thin stems use only part of the width, there and back, so that the bark is not squeezed.
    share = span if span is not None else (1.0 if around > size[0] * 0.6 else max(0.12, around / size[0]))
    cuts = [0.0]
    while cuts[-1] + tile < length - 0.15 * tile:
        cuts.append(cuts[-1] + tile)
    cuts.append(length)
    t = unit(np.gradient(path, axis=0))
    ref = np.array([0.0, 0.0, 1.0]) if abs(t[0][2]) < 0.85 else np.array([1.0, 0, 0])
    a0 = unit(np.cross(t, ref))
    b0 = np.cross(t, a0)
    k = np.arange(sides + 1) / sides
    ang = k * TAU + seed
    u = k if share >= 1.0 else (1 - np.abs(2 * k - 1)) * share + (seed * 0.37 % max(1e-6, 1 - share))
    for j in range(len(cuts) - 1):
        lo, hi = cuts[j], cuts[j + 1]
        stations = np.unique(np.concatenate([[lo], s[(s > lo + 1e-4) & (s < hi - 1e-4)], [hi]]))
        interp = lambda arr: np.stack([np.interp(stations, s, arr[:, c]) for c in range(3)], -1)
        c, a, b = interp(path), unit(interp(a0)), unit(interp(b0))
        r = np.interp(stations, s, radius)[:, None] * np.ones((1, sides + 1))
        if flare:
            amount, reach, lobes = flare
            r = r * (1 + amount * np.exp(-np.maximum(c[:, 1], 0) / reach)[:, None] * (0.25 + 0.75 * (0.5 + 0.5 * np.cos(ang * lobes)) ** 1.5))
        out = np.cos(ang)[None, :, None] * a[:, None] + np.sin(ang)[None, :, None] * b[:, None]
        pts = (c[:, None] + r[..., None] * out).reshape(-1, 3)
        v = (stations - lo) / tile
        uv = atlas.uv(cell, np.tile(u, len(stations)), np.repeat(v, sides + 1))
        m = len(stations)
        i = np.arange(m - 1)[:, None] * (sides + 1) + np.arange(sides)[None, :]
        i = i.ravel()
        tri = np.concatenate([np.stack([i, i + 1, i + sides + 2], -1), np.stack([i, i + sides + 2, i + sides + 1], -1)])
        col = np.ones((len(pts), 4))
        col[:, 0] = ao
        f = np.repeat(stations / length, sides + 1)
        col[:, 1] = wind[0] + (wind[1] - wind[0]) * f
        col[:, 2] = 0.5
        col[:, 3] = 0.5
        mesh.add(pts, out.reshape(-1, 3), uv, col, tri[:, ::-1], wood=True)


def bezier(p0, p1, p2, n):
    t = np.linspace(0, 1, n + 1)[:, None]
    return (1 - t) ** 2 * np.asarray(p0, float) + 2 * t * (1 - t) * np.asarray(p1, float) + t * t * np.asarray(p2, float)


def arch(base, direction, length, droop, n, side_bend=0.0):
    """Curve of a leaf that leaves its base along `direction` and is pulled down by its weight."""
    d = unit(np.asarray(direction, float))
    lateral = unit(np.cross(d, UP)) if abs(d[1]) < 0.98 else np.array([1.0, 0, 0])
    p = [np.asarray(base, float)]
    for i in range(n):
        f = (i + 0.5) / n
        q = unit(d - UP * droop * f ** 1.2 + lateral * side_bend * f)
        p.append(p[-1] + q * length / n)
    return np.array(p)


def sphere_dirs(n, low=-1.0):
    """Evenly spread directions with y above `low`."""
    i = np.arange(n) + 0.5
    y = 1 - (1 - low) * i / n
    r = np.sqrt(np.maximum(0, 1 - y * y))
    a = i * 2.399963
    return np.stack([np.cos(a) * r, y, np.sin(a) * r], -1)


# ------------------------------------------------------------------ occlusion and finishing

def openness(points, blobs, radii, density=0.55, rays=26, ground=True):
    """Share of the sky a point sees through a cloud of leafy spheres."""
    dirs = sphere_dirs(rays, -0.25)
    weight = 0.35 + 0.65 * np.clip(dirs[:, 1], 0, 1)
    p = np.asarray(points, np.float32)
    c = np.asarray(blobs, np.float32)
    r2 = np.asarray(radii, np.float32) ** 2
    out = np.zeros(len(p), np.float32)
    for s in range(0, len(p), 1500):
        q = c[None] - p[s:s + 1500, None]
        d2 = (q * q).sum(-1)
        acc = np.zeros(len(q), np.float32)
        for d, w in zip(dirs.astype(np.float32), weight):
            b = q @ d
            h2 = r2 - (d2 - b * b)
            h = np.sqrt(np.maximum(h2, 0))
            path = np.where(h2 > 0, np.maximum(b + h, 0) - np.maximum(b - h, 0), 0)
            acc += w * np.exp(-density * path.sum(-1))
        out[s:s + 1500] = acc
    return out / weight.sum()


def finish(mesh, height, occlusion=None, floor=0.12, gamma=0.8, sway=0.3, flutter=0.4):
    """Merges the parts and bakes occlusion and exposure into the vertex colours."""
    pos, nrm, uv, col, tri, wood = mesh.arrays()
    if occlusion is not None:
        o = np.clip(occlusion(pos), 0, 1)
        lo, hi = np.quantile(o, 0.02), np.quantile(o, 0.985)
        o = np.clip((o - lo * 0.8) / max(hi - lo * 0.8, 1e-3), 0, 1) ** gamma
        col[:, 0] *= floor + (1 - floor) * o
        col[:, 3] = np.where(wood, 0.5, np.clip(o * 0.75 + 0.25 * np.clip(pos[:, 1] / height, 0, 1), 0, 1))
    # The wind bends the whole plant with its height and shakes the leaves on top of that.
    lean = sway * np.clip(pos[:, 1] / height, 0, 1) ** 1.6
    col[:, 1] = lean + np.where(wood, 0, flutter * col[:, 1])
    # Bark is marked by the top of the random channel.
    col[:, 2] = np.where(wood, 1.0, col[:, 2] * 0.9)
    col = np.clip(col, 0, 1)
    return dict(pos=pos.astype(np.float32), nrm=unit(nrm).astype(np.float32), uv=uv.astype(np.float32), col=col.astype(np.float32), tri=tri.astype(np.uint32), wood=wood)


def sort_outside_in(m, centre):
    """Outer cards first: the depth test then rejects most of what lies behind them."""
    c = m['pos'][m['tri']].mean(1) - np.asarray(centre)
    leaf = ~m['wood'][m['tri'][:, 0]]
    m['tri'] = m['tri'][np.argsort(np.where(leaf, -np.linalg.norm(c, axis=1), 1e3), kind='stable')]
    return m


# ------------------------------------------------------------------ GLB output

def write_glb(path, meshes, extras=None):
    """Minimal glTF binary: one node and mesh per name, POSITION NORMAL TEXCOORD_0 COLOR_0 and indices."""
    blob = bytearray()
    views, accessors, nodes, gmeshes = [], [], [], []

    def put(data, target, ctype, kind, count, extra=None, normalized=False):
        while len(blob) % 4:
            blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': data.nbytes, 'target': target})
        blob.extend(data.tobytes())
        a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': count, 'type': kind}
        if normalized:
            a['normalized'] = True
        a.update(extra or {})
        accessors.append(a)
        return len(accessors) - 1
    for name, m in meshes.items():
        n = len(m['pos'])
        at = {
            'POSITION': put(m['pos'], 34962, 5126, 'VEC3', n, {'min': m['pos'].min(0).tolist(), 'max': m['pos'].max(0).tolist()}),
            'NORMAL': put(m['nrm'], 34962, 5126, 'VEC3', n),
            'TEXCOORD_0': put(m['uv'], 34962, 5126, 'VEC2', n),
            'COLOR_0': put((m['col'] * 255 + 0.5).astype(np.uint8), 34962, 5121, 'VEC4', n, normalized=True),
        }
        idx = m['tri'].ravel()
        small = n < 65536
        i = put(idx.astype(np.uint16 if small else np.uint32), 34963, 5123 if small else 5125, 'SCALAR', len(idx))
        gmeshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': i, 'material': 0}]})
        nodes.append({'name': name, 'mesh': len(gmeshes) - 1})
    while len(blob) % 4:
        blob.append(0)
    doc = {
        'asset': {'version': '2.0', 'generator': 'CLOUDBREAK flora'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': gmeshes,
        'materials': [{'name': 'foliage', 'doubleSided': True, 'pbrMetallicRoughness': {'metallicFactor': 0}}],
        'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
    }
    if extras:
        doc['asset']['extras'] = extras
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(text) + 8 + len(blob)))
        f.write(struct.pack('<I4s', len(text), b'JSON') + text)
        f.write(struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))


__all__ = ['Atlas', 'Mesh', 'cards', 'strip', 'tube', 'bezier', 'arch', 'sphere_dirs', 'openness', 'finish', 'sort_outside_in', 'write_glb', 'rng_for', 'unit', 'TAU', 'UP']
