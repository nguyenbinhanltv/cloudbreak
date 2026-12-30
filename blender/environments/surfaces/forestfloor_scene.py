"""Blender: wet leaf litter, twigs, roots, ferns and seedlings on a 4 m square, rendered from above by tile_scene."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from tile_scene import *

SIZE = 4.0
rng = np.random.default_rng(1207)
batch = Batch(SIZE)

# ---------------------------------------------------------------- the pile: leaves settle on what already lies there
CELL = 0.01
M = int(SIZE / CELL)
pile = np.zeros((M, M))
gx, gy = np.meshgrid(np.arange(M), np.arange(M))
for k, a in ((1, .010), (2, .008), (3, .007), (5, .005), (9, .003)):       # the ground itself is not flat
    for _ in range(3):
        p = rng.random(2) * 6.28
        kx, ky = rng.integers(-k, k + 1), rng.integers(-k, k + 1)
        pile += a * np.sin(2 * np.pi * (kx * gx + ky * gy) / M + p[0]) * 0.7
ground0 = pile.copy()


def settle(x, y, reach, lift, weight=0.7):
    """Height and slope for something of radius `reach`, then raise the pile a little."""
    r = max(1, int(reach / CELL))
    ix, iy = int(x / CELL), int(y / CELL)
    o = np.arange(-r, r + 1)
    jx, jy = np.mod(ix + o, M), np.mod(iy + o, M)
    patch = pile[np.ix_(jy, jx)]
    disc = (o[None] ** 2 + o[:, None] ** 2) <= r * r
    w = disc / disc.sum()
    z = np.quantile(patch[disc], 0.62)
    sx = (patch * o[None] * w).sum() / ((o[None] ** 2 * w).sum() * CELL + 1e-9)
    sy = (patch * o[:, None] * w).sum() / ((o[:, None] ** 2 * w).sum() * CELL + 1e-9)
    pile[np.ix_(jy, jx)] = np.where(disc, np.maximum(patch, z + lift * weight), patch)
    return z + lift * 0.5, np.clip(sx, -0.5, 0.5), np.clip(sy, -0.5, 0.5)


# ---------------------------------------------------------------- leaf shapes
R, C = 13, 7
QUADS = grid_quads(R, C)
t = np.linspace(0, 1, R)[:, None]
s = np.linspace(-1, 1, C)[None]


def outline(kind):
    x = t[:, 0]
    if kind == 'ellipse':        # evergreen broadleaf with a drip tip
        w = np.sin(np.pi * np.clip(x / 0.90, 0, 1) ** 0.92) ** 0.75
        w = np.where(x > 0.78, np.minimum(w, 0.50 * (1 - x) / 0.22 + 0.03), w)
        return 0.30 * w, 0
    if kind == 'lance':          # litsea, bamboo-like
        return 0.17 * np.sin(np.pi * x ** 0.8) ** 0.8, 0
    if kind == 'sickle':         # acacia phyllode
        return 0.12 * np.sin(np.pi * x) ** 0.7, 0.16
    if kind == 'round':          # sea hibiscus, macaranga
        return 0.46 * np.sin(np.pi * x ** 0.62) ** 0.62, 0
    return 0.26 * np.sin(np.pi * x ** 1.25) ** 0.8, 0          # obovate, terminalia


KINDS = [('ellipse', .44), ('lance', .22), ('sickle', .19), ('round', .035), ('obovate', .115)]
DEAD = [('#35261a', .19), ('#443022', .22), ('#553c28', .20), ('#694b2f', .14), ('#7d5d3a', .09), ('#8d7446', .045), ('#4d4a2a', .045), ('#55301f', .025), ('#2a2019', .035)]
LIVE = [('#44592a', .5), ('#55672f', .3), ('#74723a', .2)]


def pick(table, n):
    p = np.array([w for _, w in table])
    return np.stack([lin(c) for c, _ in table])[rng.choice(len(table), n, p=p / p.sum())]


def leaves(n, lo, hi, live=0.0, lift=0.004, flat=1.0):
    kinds = rng.choice(len(KINDS), n, p=np.array([w for _, w in KINDS]) / sum(w for _, w in KINDS))
    for k, (kind, _) in enumerate(KINDS):
        m = int((kinds == k).sum())
        if not m:
            continue
        w, bow = outline(kind)
        length = (lo + (hi - lo) * rng.random(m) ** 1.3) * {'round': 0.85, 'lance': 1.05, 'sickle': 1.1}.get(kind, 1)
        L = length[:, None, None]
        width = (0.85 + 0.35 * rng.random(m))[:, None, None]
        torn = 1 - 0.35 * (rng.random((m, R, 2)) < 0.02)                       # nibbled margins
        torn = np.repeat(torn, [C // 2 + 1, C // 2], axis=2) if C % 2 else np.repeat(torn, C // 2, axis=2)
        torn = np.where(np.abs(s) > 0.5, torn, 1)
        x = (t - 0.5)[None] * L
        y = s[None] * w[:, None][None] * L * width * torn + bow * (4 * (t - 0.5) ** 2)[None] * L
        roll = rng.normal(0.05, 0.34, m)[:, None, None] * flat
        arch = rng.normal(0.08, 0.38, m)[:, None, None] * flat
        wave = 0.034 * flat * rng.random(m)[:, None, None]
        z = -roll * y * y / (0.35 * L) - arch * x * x / L + np.abs(y) * rng.normal(0.10, 0.16, m)[:, None, None]
        z = z + wave * L * np.sin(t[None] * (9 + 5 * rng.random(m))[:, None, None] + rng.random(m)[:, None, None] * 6.28) * (s[None] ** 2)
        x, y, z = (np.broadcast_to(a, (m, R, C)) for a in (x, y, z))
        turn = rng.random(m) * 2 * np.pi
        px, py = rng.random(m) * SIZE, rng.random(m) * SIZE
        pose = np.array([settle(px[i], py[i], length[i] * 0.33, lift) for i in range(m)])
        wx = np.cos(turn)[:, None, None] * x - np.sin(turn)[:, None, None] * y
        wy = np.sin(turn)[:, None, None] * x + np.cos(turn)[:, None, None] * y
        tilt = rng.normal(0, 0.10, (m, 2))
        wz = z + pose[:, 0][:, None, None] + (pose[:, 1] + tilt[:, 0])[:, None, None] * wx + (pose[:, 2] + tilt[:, 1])[:, None, None] * wy
        verts = np.stack([wx + px[:, None, None], wy + py[:, None, None], wz], -1).reshape(m, -1, 3)
        normal = frames(verts, R, C)
        base = pick(DEAD, m)
        fresh = rng.random(m) < live
        base[fresh] = pick(LIVE, int(fresh.sum()))
        base = base * (0.78 + 0.44 * rng.random((m, 1)))
        # midrib, side veins and rotten margins as vertex tones
        vein = 1 + 0.32 * np.exp(-(s / 0.10) ** 2) * (rng.random(m) < 0.6)[:, None, None]
        veins = 1 + 0.07 * np.sin((t[None] * 8 - np.abs(s)[None] * 2.4) * 2 * np.pi)
        rot = 1 - 0.38 * rng.random(m)[:, None, None] * np.clip(np.abs(s)[None] * 1.2 - 0.35 + 0.45 * np.sin(t[None] * 7 + turn[:, None, None] * 3), 0, 1)
        col = base[:, None, None, :] * (vein * veins * rot)[..., None]
        rough = np.where(fresh, 0.42, 0.40 + 0.30 * rng.random(m))[:, None]
        batch.add(verts, QUADS, col.reshape(m, -1, 3), normal, rough)


def tubes(paths, radii, color, rough, sides=7, flatten=1.0, bark=0.0):
    """paths (k, p, 3); only the upper half of each tube is built."""
    k, p, _ = paths.shape
    d = np.gradient(paths, axis=1)
    d /= np.linalg.norm(d, axis=-1, keepdims=True) + 1e-9
    side = np.stack([-d[..., 1], d[..., 0], np.zeros_like(d[..., 0])], -1)
    side /= np.linalg.norm(side, axis=-1, keepdims=True) + 1e-9
    up = np.cross(d, side)
    up *= np.where(up[..., 2:] < 0, -1, 1)
    a = np.linspace(-0.15, np.pi + 0.15, sides)
    rr = radii[:, :, None] * (1 + bark * rng.normal(0, 1, (k, p, sides)))
    v = paths[:, :, None] + side[:, :, None] * (np.cos(a)[None, None, :, None] * rr[..., None]) + up[:, :, None] * (np.sin(a)[None, None, :, None] * rr[..., None] * flatten)
    n = side[:, :, None] * np.cos(a)[None, None, :, None] + up[:, :, None] * np.sin(a)[None, None, :, None]
    n = n * np.where(n[..., 2:] < 0, [[1, 1, 0]], [[1, 1, 1]])
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
    batch.add(v.reshape(k, -1, 3), grid_quads(p, sides), color.reshape(k, -1, 3) if color.ndim > 2 else np.broadcast_to(color[:, None], (k, p * sides, 3)), n.reshape(k, -1, 3), rough)


# ---------------------------------------------------------------- roots first, then layers of litter, twigs in between
def wander(k, p, step, bendy, home=None):
    a = (rng.random(k) * 2 * np.pi if home is None else home)[:, None] + np.cumsum(rng.normal(0, bendy, (k, p)), 1)
    return np.stack([np.cumsum(np.cos(a) * step, 1), np.cumsum(np.sin(a) * step, 1)], -1) + rng.random((k, 1, 2)) * SIZE


def ground_at(xy, field):
    i = np.mod((xy / CELL).astype(int), M)
    return field[i[..., 1], i[..., 0]]


for k, p, r0, r1 in ((5, 90, 0.016, 0.027), (13, 70, 0.006, 0.013)):
    xy = wander(k, p, 0.030, 0.085)
    rad = (r0 + (r1 - r0) * rng.random(k))[:, None] * np.linspace(1.15, 0.45, p)[None]
    bury = 0.35 + 0.55 * np.sin(np.linspace(0, 9, p)[None] + rng.random((k, 1)) * 6.28)
    z = ground_at(xy, ground0) - rad * bury + 0.004
    tone = np.stack([lin('#5a4a38'), lin('#4a3c2e'), lin('#66553f')])[rng.integers(0, 3, k)]
    tubes(np.concatenate([xy, z[..., None]], -1), rad, tone * (0.85 + 0.3 * rng.random((k, 1))), 0.62, sides=9, bark=0.06)
    for i in range(k):
        for j in range(0, p, 1):
            c = np.mod((xy[i, j] / CELL).astype(int), M)
            pile[c[1], c[0]] = max(pile[c[1], c[0]], z[i, j] + rad[i, j] * 0.6)


def twigs(n, lo, hi, r0, r1):
    p = 9
    L = lo + (hi - lo) * rng.random(n) ** 1.8
    xy = wander(n, p, 1.0, 0.16)
    xy = xy[:, :1] + (xy - xy[:, :1]) * (L / p)[:, None, None]
    z = np.array([settle(xy[i, p // 2, 0] % SIZE, xy[i, p // 2, 1] % SIZE, 0.03, 0.004)[0] for i in range(n)])
    zz = z[:, None] + rng.normal(0, 0.04, (n, 1)) * np.linspace(-1, 1, p)[None] * L[:, None] + 0.004
    rad = (r0 + (r1 - r0) * rng.random(n) ** 2)[:, None] * np.linspace(1.1, 0.55, p)[None]
    tone = np.stack([lin(c) for c in ['#6a5c4a', '#544636', '#7c705c', '#3f342a', '#6e6a58']])[rng.integers(0, 5, n)]
    tubes(np.concatenate([xy, zz[..., None]], -1), rad, tone * (0.8 + 0.4 * rng.random((n, 1))), 0.6, sides=6, bark=0.05)


leaves(5200, 0.045, 0.11, live=0.0, lift=0.003, flat=0.8)
twigs(260, 0.10, 0.45, 0.0016, 0.0045)
leaves(4200, 0.055, 0.13, live=0.015, lift=0.004)
twigs(150, 0.15, 0.70, 0.0022, 0.0075)
leaves(2600, 0.06, 0.15, live=0.045, lift=0.004, flat=1.1)
leaves(5200, 0.018, 0.045, live=0.02, lift=0.002, flat=1.0)
twigs(120, 0.05, 0.22, 0.0014, 0.003)

# ---------------------------------------------------------------- small ferns and seedlings
def fronds(plants):
    P, K = 15, 5
    q = grid_quads(K, 3)
    for _ in range(plants):
        cx, cy = rng.random(2) * SIZE
        z0 = settle(cx, cy, 0.05, 0.0)[0]
        count = rng.integers(3, 7)
        size = 0.075 + 0.10 * rng.random()
        tone = pick([('#3f5729', .45), ('#344a24', .4), ('#566b32', .15)], 1)[0]
        for f in range(count):
            a = 2 * np.pi * (f + rng.random() * 0.6) / count
            L = size * (0.75 + 0.4 * rng.random())
            u = np.linspace(0.12, 1, P)
            along = u * L
            rise = (0.55 * u - 0.62 * u * u) * L * (0.7 + 0.5 * rng.random())
            width = 0.30 * L * np.sin(np.pi * np.clip(u, 0, 1) ** 0.75) ** 0.8 + 0.004
            for sgn in (-1, 1):
                m = np.linspace(0, 1, K)[None, :, None]
                w = np.linspace(-1, 1, 3)[None, None]
                out = m * width[:, None, None] * sgn
                half = (0.38 * L / P) * np.sin(np.pi * np.clip(m * 0.92 + 0.08, 0, 1)) ** 0.6 * w
                lx = along[:, None, None] + half + 0.28 * np.abs(out)
                ly = np.broadcast_to(out, lx.shape)
                lz = rise[:, None, None] - 0.35 * np.abs(out) + np.abs(half) * 0.35 + z0 + 0.012
                wx = cx + np.cos(a) * lx - np.sin(a) * ly
                wy = cy + np.sin(a) * lx + np.cos(a) * ly
                v = np.stack([wx, wy, np.broadcast_to(lz, lx.shape)], -1).reshape(P, -1, 3)
                c = tone * (0.80 + 0.35 * rng.random((P, 1)))
                c = np.repeat(c[:, None], K * 3, 1) * (1 + 0.25 * np.repeat(m, 3, 2).reshape(1, -1, 1))
                batch.add(v, q, c, frames(v, K, 3), 0.42)


def seedlings(plants):
    for _ in range(plants):
        cx, cy = rng.random(2) * SIZE
        z0 = settle(cx, cy, 0.03, 0.0)[0]
        count = rng.integers(3, 8)
        L = 0.022 + 0.038 * rng.random() ** 1.4
        tone = pick([('#445c2a', .45), ('#3a4f26', .40), ('#5d6e34', .15)], 1)[0]
        a = 2 * np.pi * (np.arange(count) + 0.5 * rng.random(count)) / count * 1.0
        w, _ = outline('ellipse')
        l = L * (0.7 + 0.6 * rng.random(count))[:, None, None]
        x = (0.12 + t)[None] * l
        y = s[None] * (w * 1.15)[:, None][None] * l
        z = (0.45 * t - 0.60 * t * t)[None] * l + np.abs(y) * 0.22 + z0 + 0.018 + 0.02 * rng.random((count, 1, 1))
        wx = cx + np.cos(a)[:, None, None] * x - np.sin(a)[:, None, None] * y
        wy = cy + np.sin(a)[:, None, None] * x + np.cos(a)[:, None, None] * y
        v = np.stack([wx, wy, np.broadcast_to(z, wx.shape)], -1).reshape(count, -1, 3)
        vein = (1 + 0.30 * np.exp(-(s / 0.12) ** 2) + 0.05 * np.sin((t * 7 - np.abs(s) * 2) * 6.28)).reshape(1, -1, 1)
        c = np.broadcast_to((tone * (0.85 + 0.3 * rng.random((count, 1))))[:, None], v.shape) * vein
        batch.add(v, QUADS, c, frames(v, R, C), 0.36)


fronds(52)
seedlings(150)
np.save(os.path.join(SCRATCH, 'forestfloor_ground.npy'), ground0.astype(np.float32))
render(batch, SIZE, 2048, 'forestfloor')
