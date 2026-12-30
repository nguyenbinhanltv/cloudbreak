"""Leaf modelling kit: outlines, folded and drooping leaf meshes, stems, and painted leaf skins.

Everything is plain numpy and deterministic. One `Bag` collects the geometry of one atlas cell.
Cell space: x right, y up, z towards the viewer, metres.
"""
import math
import numpy as np

TAU = math.tau
# Leaf atlases are laid out in squares of this many pixels.
UNIT = 128


def rng_for(name):
    """Stable random generator from a name (Python's own hash changes between runs)."""
    h = 2166136261
    for c in name.encode():
        h = ((h ^ c) * 16777619) & 0xFFFFFFFF
    return np.random.default_rng(h)


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-9)


def rot(axis, angle):
    x, y, z = unit(axis)
    c, s = math.cos(angle), math.sin(angle)
    C = 1 - c
    return np.array([
        [x * x * C + c, x * y * C - z * s, x * z * C + y * s],
        [y * x * C + z * s, y * y * C + c, y * z * C - x * s],
        [z * x * C - y * s, z * y * C + x * s, z * z * C + c],
    ])


def srgb(hexcode):
    h = hexcode.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ outlines: half width / length along the leaf

def curve(points):
    """Smooth interpolation through (v, half width) pairs."""
    px = np.array([p[0] for p in points], float)
    py = np.array([p[1] for p in points], float)
    d = np.diff(py) / np.diff(px)
    m = np.zeros_like(py)
    m[1:-1] = np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / np.where(np.abs(d[:-1] + d[1:]) < 1e-9, 1e-9, d[:-1] + d[1:]), 0)
    m[0], m[-1] = d[0], d[-1]

    def f(v):
        v = np.clip(np.asarray(v, float), px[0], px[-1])
        i = np.clip(np.searchsorted(px, v, side='right') - 1, 0, len(px) - 2)
        h = px[i + 1] - px[i]
        t = (v - px[i]) / h
        t2, t3 = t * t, t * t * t
        return np.maximum(0, (2 * t3 - 3 * t2 + 1) * py[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * py[i + 1] + (t3 - t2) * h * m[i + 1])
    return f


OUTLINE = {
    # Leathery, broadest in the middle, with a drip tip.
    'elliptic': curve([(0, 0.012), (0.07, 0.07), (0.25, 0.178), (0.47, 0.215), (0.68, 0.17), (0.84, 0.075), (0.93, 0.024), (1, 0.0)]),
    'obovate': curve([(0, 0.01), (0.1, 0.05), (0.35, 0.15), (0.62, 0.235), (0.8, 0.2), (0.92, 0.09), (1, 0.0)]),
    'lance': curve([(0, 0.008), (0.08, 0.045), (0.28, 0.112), (0.45, 0.122), (0.68, 0.088), (0.86, 0.036), (1, 0.0)]),
    'leaflet': curve([(0, 0.02), (0.12, 0.13), (0.35, 0.21), (0.6, 0.2), (0.82, 0.12), (0.95, 0.04), (1, 0.0)]),
    'heart': curve([(0, 0.30), (0.1, 0.385), (0.25, 0.42), (0.42, 0.385), (0.6, 0.285), (0.78, 0.155), (0.9, 0.06), (1, 0.0)]),
    'peltate': curve([(0, 0.33), (0.12, 0.44), (0.3, 0.5), (0.5, 0.46), (0.7, 0.30), (0.86, 0.12), (1, 0.0)]),
    'arrow': curve([(0, 0.25), (0.08, 0.31), (0.22, 0.35), (0.42, 0.33), (0.62, 0.25), (0.8, 0.14), (0.93, 0.045), (1, 0.0)]),
    'banana': curve([(0, 0.02), (0.03, 0.075), (0.1, 0.118), (0.3, 0.135), (0.6, 0.132), (0.82, 0.108), (0.94, 0.06), (1, 0.004)]),
    'pinna': curve([(0, 0.055), (0.06, 0.09), (0.3, 0.082), (0.7, 0.055), (0.92, 0.025), (1, 0.0)]),
    'blade': curve([(0, 0.010), (0.12, 0.0135), (0.45, 0.013), (0.75, 0.0085), (1, 0.0)]),
    'strap': curve([(0, 0.02), (0.15, 0.05), (0.45, 0.07), (0.75, 0.06), (0.92, 0.03), (1, 0.0)]),
}


class Bag:
    """Vertices, faces, UVs and per-vertex tint of many leaves, grouped by skin."""

    def __init__(self):
        self.v, self.f, self.uv, self.tint, self.mat = [], [], [], [], []
        self.stem, self.start = [], []
        self.count = 0
        self.skins = []

    def add(self, verts, faces, uv, tint, skin, stem=False):
        n = len(verts)
        self.stem.append(stem)
        self.start.append(self.count)
        if skin not in self.skins:
            self.skins.append(skin)
        self.v.append(np.asarray(verts, float))
        self.f.append(np.asarray(faces, int) + self.count)
        self.uv.append(np.asarray(uv, float))
        t = np.asarray(tint, float)
        self.tint.append(np.broadcast_to(t, (n, 4)) if t.ndim == 1 else t)
        self.mat.append(np.full(len(faces), self.skins.index(skin)))
        self.count += n

    def window(self, x0, x1, y0, y1):
        """Keeps what lies inside the cell: leaves that stick out are dropped whole, stems are cut."""
        keep = []
        for i, v in enumerate(self.v):
            out = (v[:, 0] < x0) | (v[:, 0] > x1) | (v[:, 1] < y0) | (v[:, 1] > y1)
            if out.any():
                if self.stem[i]:
                    f = self.f[i] - self.f[i].min()
                    ok = ~out[f].any(1)
                    self.f[i] = self.f[i][ok]
                    self.mat[i] = self.mat[i][ok]
                elif out.mean() > 0.06:
                    keep.append(False)
                    continue
                v[:, 0] = np.clip(v[:, 0], x0, x1)
                v[:, 1] = np.clip(v[:, 1], y0, y1)
            keep.append(True)
        base = 0
        rows = ([], [], [], [], [], [])
        for i, k in enumerate(keep):
            n = len(self.v[i])
            if k:
                first = self.start[i]
                rows[0].append(self.v[i])
                rows[1].append(self.f[i] - first + base)
                rows[2].append(self.uv[i])
                rows[3].append(self.tint[i])
                rows[4].append(self.mat[i])
                rows[5].append(self.stem[i])
                base += n
        self.v, self.f, self.uv, self.tint, self.mat, self.stem = rows
        self.count = base

    def merged(self):
        return (np.concatenate(self.v), np.concatenate(self.f), np.concatenate(self.uv), np.concatenate(self.tint), np.concatenate(self.mat))

    def bounds(self):
        v = np.concatenate(self.v)
        return v.min(0), v.max(0)

    def transform(self, matrix=None, offset=(0, 0, 0), scale=1.0):
        for i, v in enumerate(self.v):
            w = v * scale
            if matrix is not None:
                w = w @ np.asarray(matrix).T
            self.v[i] = w + np.asarray(offset, float)


def frame(direction, normal):
    d = unit(direction)
    n = np.asarray(normal, float)
    n = n - d * np.dot(n, d)
    if np.linalg.norm(n) < 1e-4:
        n = np.cross(d, [0.3, 0.1, 0.9])
    n = unit(n)
    return np.cross(d, n), d, n


def leaf(bag, skin, base, direction, normal, length, outline='elliptic', width=1.0, fold=0.3, droop=0.5, twist=0.0,
         wave=0.0, waves=3.0, notch=0.0, crenate=0.0, teeth=0, nu=2, nv=8, tint=(1, 1, 1, 0), phase=0.0, sag=None):
    """One leaf blade. `direction` runs along the midrib from the stalk, `normal` is the upper side.

    fold: V angle of the two halves (radians), droop: total downward bend along the blade, notch: heart-shaped base,
    wave: ripple of the margin (fraction of the length), sag: world direction that droop bends towards.
    """
    side, d, n = frame(direction, normal)
    v = np.linspace(0, 1, nv + 1)
    u = np.linspace(-1, 1, 2 * nu + 1)
    # Centre line in the plane of d and n, integrated from a bend angle that grows along the leaf.
    vm = (v[1:] + v[:-1]) / 2
    ang = -droop * vm ** 1.25
    cy = np.concatenate([[0], np.cumsum(np.cos(ang))]) / nv
    cz = np.concatenate([[0], np.cumsum(np.sin(ang))]) / nv
    bend = -droop * v ** 1.25
    w = OUTLINE[outline](v) * width
    if teeth:
        w = w * (1 + crenate * np.abs(np.sin(v * teeth * math.pi)) - crenate * 0.5)
    U, V = np.meshgrid(u, v)
    W = w[:, None]
    A = np.abs(U)
    x = U * W * math.cos(fold)
    up = A * W * math.sin(fold) + wave * A ** 2 * np.sin(V * waves * TAU + phase + np.sign(U) * 1.3) * (0.25 + W / max(w.max(), 1e-6))
    y = cy[:, None] - np.sin(bend)[:, None] * up - notch * A ** 1.6 * (1 - V) ** 3.2
    z = cz[:, None] + np.cos(bend)[:, None] * up
    if twist:
        t = twist * V
        x, z2 = x * np.cos(t), z + x * np.sin(t)
        z = z2
    p = (x[..., None] * side + y[..., None] * d + z[..., None] * n) * length + np.asarray(base, float)
    verts = p.reshape(-1, 3)
    cols = 2 * nu + 1
    i = np.arange(nv)[:, None] * cols + np.arange(2 * nu)[None, :]
    faces = np.stack([i, i + 1, i + cols + 1, i + cols], -1).reshape(-1, 4)
    uv = np.stack([(U * 0.5 + 0.5), V], -1).reshape(-1, 2)
    bag.add(verts, faces, uv, tint, skin)
    return p[-1, nu], (cy, cz)


def tube(bag, skin, points, r0, r1, sides=5, tint=(1, 1, 1, 0), v_scale=1.0, power=1.0):
    """Round stem through `points`, tapering from r0 to r1."""
    pts = np.asarray(points, float)
    n = len(pts)
    t = np.gradient(pts, axis=0)
    t = unit(t)
    ref = np.array([0.0, 0.0, 1.0]) if abs(t[0][2]) < 0.9 else np.array([1.0, 0, 0])
    a = unit(np.cross(t, ref))
    b = np.cross(t, a)
    k = np.arange(sides + 1) / sides * TAU
    s = np.linspace(0, 1, n) ** power
    r = (r0 + (r1 - r0) * s)[:, None, None]
    ring = pts[:, None, :] + r * (np.cos(k)[None, :, None] * a[:, None, :] + np.sin(k)[None, :, None] * b[:, None, :])
    seg = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]) * v_scale
    uv = np.stack(np.broadcast_arrays((np.arange(sides + 1) / sides)[None, :], seg[:, None]), -1)
    i = np.arange(n - 1)[:, None] * (sides + 1) + np.arange(sides)[None, :]
    faces = np.stack([i, i + 1, i + sides + 2, i + sides + 1], -1).reshape(-1, 4)
    bag.add(ring.reshape(-1, 3), faces, uv.reshape(-1, 2), tint, skin, True)


def arc(start, direction, length, bend, n=8, wobble=0.0, rng=None):
    """Polyline that starts along `direction` and leans steadily towards the vector `bend`."""
    p = [np.asarray(start, float)]
    d = unit(direction)
    b = np.asarray(bend, float)
    for i in range(n):
        step = b / n
        if rng is not None and wobble:
            step = step + rng.normal(0, wobble, 3)
        d = unit(d + step)
        p.append(p[-1] + d * length / n)
    return np.array(p)


# ------------------------------------------------------------------ leaf skins (numpy images)

def value_noise(shape, cells, rng, octaves=3):
    """Smooth noise in 0..1, `cells` = (cells down, cells across)."""
    h, w = shape
    out = np.zeros(shape)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        cy, cx = max(1, int(cells[0] * 2 ** o)), max(1, int(cells[1] * 2 ** o))
        g = rng.random((cy + 2, cx + 2))
        y = np.linspace(0, cy, h, endpoint=False)
        x = np.linspace(0, cx, w, endpoint=False)
        iy, ix = y.astype(int), x.astype(int)
        fy, fx = y - iy, x - ix
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[iy][:, ix]
        b = g[iy][:, ix + 1]
        c = g[iy + 1][:, ix]
        d = g[iy + 1][:, ix + 1]
        fy = fy[:, None]
        out += amp * ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy)
        total += amp
        amp *= 0.5
    return out / total


class Skin:
    """Painted leaf surface: linear albedo (upper side), under-side colour, height, translucency, roughness."""

    def __init__(self, albedo, height, trans, rough, under, bump):
        shape = albedo.shape[:2]
        self.albedo = albedo
        self.height, self.trans, self.rough = (np.broadcast_to(np.asarray(m, float), shape) for m in (height, trans, rough))
        self.under, self.bump = under, bump


def pinnate_skin(name, base, vein, under, pairs=9, slope=0.55, shape=(512, 256), gloss=0.42, vein_strength=0.55, quilt=1.0,
                 mottle=0.25, edge='#000000', edge_amount=0.0, bump=0.0022, midrib=0.035, young=None):
    """Leaf with one midrib and curved side veins."""
    rng = rng_for('skin' + name)
    h, w = shape
    v = (np.arange(h) + 0.5)[:, None] / h
    u = (np.arange(w) + 0.5)[None, :] / w * 2 - 1
    a = np.abs(u)
    mid = np.exp(-(a / (midrib * (1.25 - 0.95 * v))) ** 2)
    ph = pairs * (v - slope * 0.55 * a ** 1.35 * (1 - 0.35 * v)) + np.where(u > 0, 0.5, 0.0)
    q = np.abs(ph - np.round(ph))
    side = np.exp(-(q / 0.055) ** 2) * (1 - smooth(0.72, 0.98, a)) * (0.35 + 0.65 * (1 - a))
    ph2 = pairs * 4 * (v + 0.18 * a) + a * 3
    q2 = np.abs(ph2 - np.round(ph2))
    net = np.exp(-(q2 / 0.16) ** 2) * 0.16
    n1 = value_noise(shape, (5, 3), rng)
    n2 = value_noise(shape, (26, 14), rng)
    lines = np.clip(mid + side * vein_strength + net * vein_strength, 0, 1)
    col = srgb(base)[None, None] * (1 - mottle * 0.5 + mottle * n1)[..., None] * (0.9 + 0.2 * n2)[..., None]
    if young is not None:
        col = col + (srgb(young) - srgb(base))[None, None] * (smooth(0.45, 0.8, n1) * 0.35)[..., None]
    col = col + (srgb(vein)[None, None] - col) * (np.clip(mid * 0.85 + side * vein_strength * 0.55 + net * 0.3, 0, 1))[..., None]
    if edge_amount:
        e = smooth(0.72, 1.0, a) * edge_amount + smooth(0.86, 1.0, v) * edge_amount
        col = col + (srgb(edge)[None, None] - col) * np.clip(e * (0.5 + n2), 0, 1)[..., None]
    bulge = (0.5 - 0.5 * np.cos(ph * TAU)) * (1 - a ** 3) * 0.55 * quilt
    height = bulge + 0.12 * n2 - mid * 0.75 - side * 0.35
    trans = np.clip(1 - 0.75 * mid - 0.35 * side - 0.12 * n1, 0.12, 1)
    rough = np.clip(gloss + 0.16 * n2 + 0.08 * lines, 0.12, 1)
    return Skin(np.clip(col, 0, 1), height, trans, rough, srgb(under), bump)


def palmate_skin(name, base, vein, under, shape=(512, 512), gloss=0.42, bump=0.0036, rays=(0.0, 0.46, 0.98, 1.6), mottle=0.3, vein_strength=0.6, young=None,
                 outline='heart', width=0.92, notch=0.2, laterals=5, slope=0.75, lateral_from=0.24, ladder=1.0):
    """Heart-shaped or round leaf: main veins fan out from the stalk, side veins leave the midrib, fine rungs in between."""
    rng = rng_for('skin' + name)
    h, w = shape
    v = (np.arange(h) + 0.5)[:, None] / h
    u = (np.arange(w) + 0.5)[None, :] / w * 2 - 1
    a = np.abs(u)
    half = OUTLINE[outline](v) * width
    x = a * half
    y = v - notch * a ** 1.6 * (1 - v) ** 3.2
    r = np.hypot(x, y)
    th = np.arctan2(x, y)
    edge = 1 - smooth(0.7, 1.0, a) * 0.75
    lines = np.exp(-(x / (0.011 * (1.35 - v))) ** 2)
    for k, q in enumerate(rays[1:]):
        off = (th - q * (1 - 0.42 * np.clip(r, 0, 1) ** 0.8)) * r
        lines = np.maximum(lines, np.exp(-(off / (0.0085 * (1.3 - 0.9 * np.clip(r, 0, 1)))) ** 2) * (0.85 - 0.12 * k) * edge)
    if laterals:
        ph = laterals * (y - slope * x * (1 - 0.35 * v)) / (1 - lateral_from) + np.where(u > 0, 0.35, 0.0)
        q = np.abs(ph - np.round(ph))
        inner = smooth(lateral_from - 0.1, lateral_from + 0.08, y) * (1 - smooth(0.62, 0.95, a) * 0.7)
        if len(rays) > 1:
            inner = inner * smooth(0.0, 0.08, rays[1] * (1 - 0.42 * np.clip(r, 0, 1) ** 0.8) - th + 0.12)
        lines = np.maximum(lines, np.exp(-(q * (1 - lateral_from) / laterals / 0.0075) ** 2) * 0.62 * inner)
    n0 = value_noise(shape, (9, 9), rng)
    rung = (r * 17 + th * 1.3 + n0 * 2.2)
    q = np.abs(rung - np.round(rung))
    rung = np.exp(-(q / 0.12) ** 2) * 0.22 * smooth(0.08, 0.2, r) * ladder
    n1 = value_noise(shape, (4, 4), rng)
    n2 = value_noise(shape, (24, 24), rng)
    col = srgb(base)[None, None] * (1 - mottle * 0.5 + mottle * n1)[..., None] * (0.88 + 0.24 * n2)[..., None]
    if young is not None:
        col = col + (srgb(young) - srgb(base))[None, None] * (smooth(0.4, 0.75, n1) * 0.4)[..., None]
    mask = np.clip(lines + rung * 0.5, 0, 1) * vein_strength
    col = col + (srgb(vein)[None, None] - col) * mask[..., None]
    pillow = 1 - smooth(0.0, 0.35, lines)
    height = pillow * 0.45 + 0.16 * n0 + 0.1 * n2 - lines * 0.6 - rung * 0.3
    trans = np.clip(1 - 0.7 * lines - 0.2 * rung - 0.1 * n1, 0.12, 1)
    rough = np.clip(gloss + 0.18 * n2 + 0.08 * lines, 0.12, 1)
    return Skin(np.clip(col, 0, 1), height, trans, rough, srgb(under), bump)


def banana_skin(name, base, vein, under, shape=(2048, 512), gloss=0.36, bump=0.004, age=0.0, dead='#6B5133'):
    """Wide midrib, hundreds of parallel side veins, browning edges."""
    rng = rng_for('skin' + name)
    h, w = shape
    v = (np.arange(h) + 0.5)[:, None] / h
    u = (np.arange(w) + 0.5)[None, :] / w * 2 - 1
    a = np.abs(u)
    mid = np.exp(-(a / (0.075 * (1.15 - 0.85 * v))) ** 4)
    ph = 120 * (v - 0.045 * a)
    fine = 0.5 - 0.5 * np.cos(ph * TAU)
    ph2 = 19 * (v - 0.045 * a)
    broad = 0.5 - 0.5 * np.cos(ph2 * TAU + 4 * value_noise(shape, (12, 1), rng))
    n1 = value_noise(shape, (9, 2), rng)
    streak = value_noise(shape, (90, 1), rng, 2)
    n2 = value_noise(shape, (60, 14), rng)
    col = srgb(base)[None, None] * (0.78 + 0.3 * n1 + 0.22 * (streak - 0.5) + 0.08 * fine)[..., None]
    col = col + (srgb(vein)[None, None] - col) * (mid * 0.9)[..., None]
    brown = smooth(0.80 - 0.55 * age, 1.02 - 0.5 * age, a + 0.35 * (streak - 0.5) + 0.3 * (n1 - 0.5))
    brown = np.maximum(brown, smooth(0.9 - 0.4 * age, 1.02 - 0.3 * age, v + 0.2 * (n1 - 0.5)))
    d = srgb(dead)[None, None] * (0.7 + 0.6 * n2)[..., None]
    col = col + (d - col) * np.clip(brown * (0.35 + 0.65 * min(1, age * 1.6 + 0.3)), 0, 1)[..., None]
    height = 0.22 * fine + 0.5 * broad + mid * 1.6
    trans = np.clip(1 - 0.8 * mid - 0.35 * brown - 0.1 * n1, 0.1, 1)
    rough = np.clip(gloss + 0.12 * n2 + 0.32 * brown, 0.12, 1)
    return Skin(np.clip(col, 0, 1), height, trans, rough, srgb(under), bump)


def blade_skin(name, base, vein, under, shape=(512, 64), gloss=0.55, bump=0.0008, tip='#A89A5E', tip_amount=0.6, streaks=0.35):
    """Grass and reed blades: lengthwise ribs, pale midrib, dry tip."""
    rng = rng_for('skin' + name)
    h, w = shape
    v = (np.arange(h) + 0.5)[:, None] / h
    u = (np.arange(w) + 0.5)[None, :] / w * 2 - 1
    a = np.abs(u)
    mid = np.exp(-(a / 0.16) ** 2)
    ribs = 0.5 - 0.5 * np.cos(u * 5 * TAU)
    n1 = value_noise(shape, (7, 1), rng)
    n2 = value_noise(shape, (20, 6), rng)
    col = srgb(base)[None, None] * (1 - streaks / 2 + streaks * n1 + 0.12 * (ribs - 0.5))[..., None]
    col = col + (srgb(vein)[None, None] - col) * (mid * 0.55)[..., None]
    t = smooth(0.62, 1.0, v + 0.3 * (n1 - 0.5)) * tip_amount
    col = col + (srgb(tip)[None, None] * (0.8 + 0.4 * n2)[..., None] - col) * np.clip(t, 0, 1)[..., None]
    height = 0.4 * ribs - 0.9 * mid
    trans = np.clip(0.9 - 0.45 * mid - 0.3 * t, 0.1, 1)
    rough = np.clip(gloss + 0.1 * n2, 0.1, 1) * np.ones(shape)
    return Skin(np.clip(col, 0, 1), height, trans, rough, srgb(under), bump)


def stem_skin(name, base, dark, shape=(256, 64), gloss=0.7, bump=0.002, trans=0.05):
    rng = rng_for('skin' + name)
    n1 = value_noise(shape, (18, 2), rng)
    n2 = value_noise(shape, (40, 12), rng)
    m = np.clip(0.6 * n1 + 0.4 * n2, 0, 1)[..., None]
    col = srgb(base)[None, None] * m * 1.5 + srgb(dark)[None, None] * (1 - m)
    return Skin(np.clip(col, 0, 1), n2, np.full(shape, trans), np.full(shape, gloss), srgb(base), bump)
