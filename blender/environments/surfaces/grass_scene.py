"""Blender: roadside turf of the pass on a 6 m square, seen from above: carpet grass, bunch grass, pennywort and small weeds."""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from tile_scene import *

SIZE = 6.0
rng = np.random.default_rng(640)
batch = Batch(SIZE)
G = 256


def soft_field(lo, hi, seed):
    """Periodic noise on a G x G grid, unit deviation."""
    r = np.random.default_rng(seed)
    k = np.fft.fftfreq(G, d=SIZE / G)
    f = np.sqrt(k[None] ** 2 + k[:, None] ** 2) + 1e-9
    a = np.where((f > 1 / hi) & (f < 1 / lo), f ** -1.3, 0)
    z = np.fft.ifft2(np.fft.fft2(r.standard_normal((G, G))) * a).real
    return z / z.std()


carpet, bunchy, weedy, lush, lie = (soft_field(*p) for p in ((0.35, 2.2, 1), (0.3, 1.8, 2), (0.3, 1.6, 3), (0.5, 3.0, 4), (0.4, 2.0, 5)))
relief = 0.012 * soft_field(0.3, 2.0, 6)


def at(field, x, y):
    return field[(np.mod(y, SIZE) / SIZE * G).astype(int) % G, (np.mod(x, SIZE) / SIZE * G).astype(int) % G]


def where(n, field, sharp):
    """n random places, denser where the field is high."""
    out = np.zeros((0, 2))
    while len(out) < n:
        p = rng.random((n * 2, 2)) * SIZE
        out = np.concatenate([out, p[rng.random(len(p)) < 1 / (1 + np.exp(-sharp * at(field, p[:, 0], p[:, 1])))]])
    return out[:n]


R = 5
BQ = grid_quads(R, 2)


def blades(root, heading, length, width, arch, z0, tip, base, rough):
    """Flat arching blades; the fold along the middle is carried by the two rim normals."""
    n = len(root)
    t = np.linspace(0, 1, R)[None]
    # each blade is an arc: starts steep, ends drooping
    a0 = arch[:, None] * (1 - 1.55 * t)
    ds = length[:, None] / (R - 1)
    along = np.concatenate([np.zeros((n, 1)), np.cumsum(np.cos(a0[:, 1:]) * ds, 1)], 1)
    up = np.concatenate([np.zeros((n, 1)), np.cumsum(np.sin(a0[:, 1:]) * ds, 1)], 1)
    up = np.maximum(up, -0.004)
    curl = rng.normal(0, 0.22, n)[:, None] * t
    h = heading[:, None] + curl
    w = width[:, None] * 0.5 * np.array([0.75, 1.0, 0.95, 0.68, 0.06])[None]
    cx, cy = root[:, 0:1] + along * np.cos(h), root[:, 1:2] + along * np.sin(h)
    v = np.zeros((n, R, 2, 3))
    fold = 0.55
    nrm = np.zeros_like(v)
    for k, sg in enumerate((-1, 1)):
        v[:, :, k, 0] = cx - np.sin(h) * w * sg
        v[:, :, k, 1] = cy + np.cos(h) * w * sg
        v[:, :, k, 2] = z0[:, None] + up + w * 0.30
        sl = np.sin(a0)
        nrm[:, :, k, 0] = -np.cos(h) * sl + np.sin(h) * sg * fold
        nrm[:, :, k, 1] = -np.sin(h) * sl - np.cos(h) * sg * fold
        nrm[:, :, k, 2] = np.maximum(np.cos(a0), 0.25)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    f = t[..., None] ** 0.9
    c = base[:, None] * (1 - f) + tip[:, None] * f
    c = np.repeat(c[:, :, None], 2, 2) * np.array([0.93, 1.07])[None, None, :, None]
    batch.add(v.reshape(n, -1, 3), BQ, c.reshape(n, -1, 3), nrm.reshape(n, -1, 3), rough)


def tone(table, n):
    p = np.array([w for _, w in table])
    return np.stack([lin(c) for c, _ in table])[rng.choice(len(table), n, p=p / p.sum())] * (0.80 + 0.40 * rng.random((n, 1)))


CARPET = [('#5f7434', .34), ('#6c7d3a', .28), ('#52692f', .22), ('#7f8745', .12), ('#8f8a52', .04)]
BUNCH = [('#6f7b3c', .34), ('#808447', .28), ('#5c6d33', .22), ('#97905a', .12), ('#a99a68', .04)]
STRAW = [('#9c8a5e', .4), ('#84724a', .35), ('#b0a076', .15), ('#6c5b3c', .10)]

# ---- dead blades and thatch at the bottom
n = 26000
p = rng.random((n, 2)) * SIZE
blades(p, rng.random(n) * 6.28, 0.05 + 0.12 * rng.random(n), 0.003 + 0.004 * rng.random(n), 0.10 + 0.2 * rng.random(n), at(relief, p[:, 0], p[:, 1]) + 0.003 * rng.random(n), tone(STRAW, n), tone(STRAW, n), 0.8)

# ---- carpet grass: runners with short broad blades in two ranks
n = 17500
p = where(n, carpet, 1.2)
head = rng.random(n) * 6.28
per = 6
i = np.repeat(np.arange(n), per)
fan = np.tile(np.array([-1.25, -0.75, -0.3, 0.3, 0.75, 1.25]), n) + rng.normal(0, 0.3, n * per)
root = p[i] + rng.normal(0, 0.010, (n * per, 2))
lushness = 0.5 + 0.5 * np.tanh(at(lush, root[:, 0], root[:, 1]))
length = (0.040 + 0.060 * rng.random(n * per)) * (0.8 + 0.5 * lushness)
tip = tone(CARPET, n)[i] * (0.86 + 0.28 * rng.random((n * per, 1)))
blades(root, head[i] + fan, length, 0.0065 + 0.0055 * rng.random(n * per), 0.25 + 0.65 * rng.random(n * per), at(relief, root[:, 0], root[:, 1]) + 0.004 + 0.014 * rng.random(n * per),
       tip, tip * 0.62, 0.55)

# ---- bunch grass: tufts of long thin blades that lean with the slope and the wind
n = 1700
p = where(n, bunchy, 1.7)
per = 34
i = np.repeat(np.arange(n), per)
vigour = (0.65 + 0.6 * rng.random(n))[i]
ang = rng.random(n * per) * 6.28
wind = np.stack([np.cos(1.2 + 0.5 * at(lie, p[:, 0], p[:, 1])), np.sin(1.2 + 0.5 * at(lie, p[:, 0], p[:, 1]))], 1)[i]
d = np.stack([np.cos(ang), np.sin(ang)], 1) + 0.55 * wind
head = np.arctan2(d[:, 1], d[:, 0])
root = p[i] + np.stack([np.cos(ang), np.sin(ang)], 1) * (0.022 * np.sqrt(rng.random(n * per)))[:, None]
length = (0.10 + 0.20 * rng.random(n * per) ** 0.8) * vigour
tip = tone(BUNCH, n)[i] * (0.80 + 0.4 * rng.random((n * per, 1)))
blades(root, head, length, 0.0034 + 0.0036 * rng.random(n * per), 0.55 + 0.75 * rng.random(n * per), at(relief, root[:, 0], root[:, 1]) + 0.004, tip, tip * 0.48, 0.6)


# ---- broad-leaved weeds: pennywort coins, three-leaved clovers, oval rosettes
def discs(centre, radius, z, tilt, colour, oval=None, heading=None, rough=0.5):
    n = len(centre)
    rings, seg = 3, 9
    a = np.linspace(0, 2 * np.pi, seg)
    r = np.array([0.02, 0.6, 1.0])
    oval = np.ones(n) if oval is None else oval
    heading = rng.random(n) * 6.28 if heading is None else heading
    lx = (r[:, None] * np.cos(a)[None])[None] * radius[:, None, None]
    ly = (r[:, None] * np.sin(a)[None])[None] * (radius * oval)[:, None, None]
    scallop = 1 + 0.05 * np.cos(a * 7)[None, None] * (r[None, :, None] > 0.9)
    lx, ly = lx * scallop, ly * scallop
    x = centre[:, 0, None, None] + np.cos(heading)[:, None, None] * lx - np.sin(heading)[:, None, None] * ly
    y = centre[:, 1, None, None] + np.sin(heading)[:, None, None] * lx + np.cos(heading)[:, None, None] * ly
    zz = z[:, None, None] + tilt[:, 0, None, None] * lx + tilt[:, 1, None, None] * ly + 0.25 * (lx ** 2 + ly ** 2) / radius[:, None, None]
    v = np.stack([x, y, zz], -1).reshape(n, -1, 3)
    nr = frames(v, rings, seg)
    c = colour[:, None, None] * (np.array([1.22, 1.0, 0.86])[None, :, None, None]) * (1 + 0.10 * np.cos(a * 7))[None, None, :, None]
    batch.add(v, grid_quads(rings, seg), np.broadcast_to(c, (n, rings, seg, 3)).reshape(n, -1, 3), nr, rough)


PENNY = [('#4d632d', .5), ('#5a6f35', .3), ('#425727', .2)]
n = 2400
p = where(n, weedy, 3.0)
discs(p, 0.009 + 0.013 * rng.random(n), at(relief, p[:, 0], p[:, 1]) + 0.014 + 0.028 * rng.random(n), rng.normal(0, 0.34, (n, 2)), tone(PENNY, n))
n = 2300
p = where(n, -weedy + 0.6 * carpet, 2.2)
i = np.repeat(np.arange(n), 3)
h = rng.random(n)[i] * 6.28 + np.tile(np.arange(3), n) * 2.094
rad = (0.007 + 0.007 * rng.random(n))[i]
discs(p[i] + np.stack([np.cos(h), np.sin(h)], 1) * rad[:, None] * 0.95, rad, at(relief, p[:, 0], p[:, 1])[i] + 0.026 + 0.02 * rng.random(n)[i], rng.normal(0, 0.18, (3 * n, 2)), tone([('#4a612b', .6), ('#66763a', .4)], n)[i], np.full(3 * n, 0.66), h)
n = 300
p = where(n, weedy, 1.0)
per = 9
i = np.repeat(np.arange(n), per)
h = np.tile(np.arange(per), n) * 2.4 + rng.random(n)[i] * 6.28
size = (0.022 + 0.030 * rng.random(n))[i] * (0.6 + 0.5 * rng.random(n * per))
reach = np.tile(np.linspace(0.35, 1.25, per), n)
discs(p[i] + np.stack([np.cos(h), np.sin(h)], 1) * (size * reach)[:, None], size, at(relief, p[:, 0], p[:, 1])[i] + 0.045 - 0.014 * reach, np.stack([-0.25 * np.ones(n * per), np.zeros(n * per)], 1), tone([('#44592a', .6), ('#566832', .4)], n)[i] * (0.85 + 0.3 * rng.random((n * per, 1))), np.full(n * per, 0.48), h, rough=0.45)
np.save(os.path.join(SCRATCH, 'grass_relief.npy'), relief.astype(np.float32))
render(batch, SIZE, 2048, 'grass')
