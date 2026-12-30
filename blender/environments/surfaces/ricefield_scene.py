"""
Blender: a terrace of ripe rice on a 6 m square, seen from above: hills planted every 18 cm in rows 25 cm apart (rows run
along u), yellowing leaves, and heavy ears that bow and hang over the row beside them.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from growth import *

SIZE = 6.0
g = Ground(SIZE, 9100, relief=0.02)
rng = g.rng
ROWS, HILLS = 24, 33
sway, ripe = g.field(0.7, 3.0, 2), g.field(0.5, 2.6, 3)
jj, ii = np.meshgrid(np.arange(ROWS), np.arange(HILLS), indexing='ij')
hill = np.stack([(ii + 0.5 * (jj % 2) + 0.5) / HILLS, (jj + 0.5) / ROWS], -1).reshape(-1, 2) * SIZE
hill = hill + rng.normal(0, 0.014, hill.shape) + np.stack([np.zeros(len(hill)), 0.02 * g.at(sway, hill)], 1)
n = len(hill)
wind = np.stack([np.cos(1.15 + 0.55 * g.at(sway, hill)), np.sin(1.15 + 0.55 * g.at(sway, hill))], 1)
vigour = np.clip(1 + 0.12 * rng.normal(0, 1, n), 0.7, 1.3)
gold = np.clip(0.62 + 0.16 * g.at(ripe, hill) + 0.10 * rng.normal(0, 1, n), 0, 1)
LEAF = [('#b79a3e', .30), ('#a08f3a', .26), ('#c6aa52', .20), ('#87873a', .16), ('#d0ba70', .08)]
GREEN = [('#7f8a38', .6), ('#94963f', .4)]


def fan(per, length, width, up, z0, tones, spread, lean, droop, rough=0.55, rows=7):
    i = np.repeat(np.arange(n), per)
    m = n * per
    ang = rng.random(m) * TAU
    d = np.stack([np.cos(ang), np.sin(ang)], 1) + lean * wind[i]
    root = hill[i] + np.stack([np.cos(ang), np.sin(ang)], 1) * (spread * np.sqrt(rng.random(m)))[:, None]
    L = (length[0] + (length[1] - length[0]) * rng.random(m)) * vigour[i]
    c = g.tones(tones, m, 0.16)
    if tones is LEAF:
        pick = rng.random(m) > gold[i] + 0.25
        c[pick] = g.tones(GREEN, int(pick.sum()), 0.16)
    return g.blades(root, np.full(m, z0) + 0.05 * rng.random(m), np.arctan2(d[:, 1], d[:, 0]), L, width[0] + (width[1] - width[0]) * rng.random(m), up[0] + (up[1] - up[0]) * rng.random(m), c, c * 0.42, rough, droop=droop, rows=rows)


fan(16, (0.10, 0.22), (0.005, 0.008), (0.9, 1.4), 0.02, [('#8a7440', .6), ('#6f6034', .4)], 0.030, 0.2, 1.2)       # stems, in the dark below
fan(26, (0.18, 0.34), (0.006, 0.0105), (0.8, 1.35), 0.30, LEAF, 0.030, 0.45, 1.55)

# ---- ears: a bowed stalk with grains on both sides, thicker towards the hanging end
per, P = 14, 12
i = np.repeat(np.arange(n), per)
m = n * per
ang = rng.random(m) * TAU
d = np.stack([np.cos(ang), np.sin(ang)], 1) * 0.9 + 0.70 * wind[i]
head = np.arctan2(d[:, 1], d[:, 0])
L = (0.13 + 0.13 * rng.random(m)) * vigour[i]
t = np.linspace(0, 1, P)[None]
a0 = (0.85 + 0.35 * rng.random(m))[:, None] - (2.0 + 0.7 * rng.random(m))[:, None] * t ** 1.1
ds = L[:, None] / (P - 1)
along, up = np.cumsum(np.cos(a0) * ds, 1), np.cumsum(np.sin(a0) * ds, 1)
h = head[:, None] + rng.normal(0, 0.25, m)[:, None] * t
root = hill[i] + np.stack([np.cos(ang), np.sin(ang)], 1) * 0.03
axis = np.stack([root[:, :1] + along * np.cos(h), root[:, 1:2] + along * np.sin(h), 0.47 + 0.05 * rng.random((m, 1)) + up], -1)
EAR = [('#c4963c', .34), ('#d4aa54', .28), ('#b2822f', .22), ('#dfbf74', .10), ('#a08a3c', .06)]
ear = g.tones(EAR, m, 0.14)
g.tubes(axis, np.full((m, P), 0.0011), ear * 0.8, 0.6, sides=5)
G = 32                                                            # grains per ear
u = 0.16 + 0.84 * (np.arange(G) + 0.5) / G
f = u * (P - 1)
k = np.minimum(f.astype(int), P - 2)
w = (f - k)[None, :, None]
c = axis[:, k] * (1 - w) + axis[:, k + 1] * w
dirs = axis[:, k + 1] - axis[:, k]
dirs /= np.linalg.norm(dirs, axis=-1, keepdims=True) + 1e-9
side = np.stack([-np.sin(h[:, k]), np.cos(h[:, k]), np.zeros((m, G))], -1)
sgn = (np.arange(G) % 3 - 1)[None, :, None]
grow = dirs * 0.92 + side * sgn * 0.40 + np.array([0, 0, -0.10])
grow /= np.linalg.norm(grow, axis=-1, keepdims=True)
size = 0.0105 * (0.85 + 0.3 * rng.random((m, G, 1)))
a = (c + side * sgn * 0.0040 + np.array([0, 0, 0.0010]) * (sgn == 0)).reshape(-1, 3)
grow, size = grow.reshape(-1, 3), size.reshape(-1, 1)
R, S = np.linspace(0, 1, 4), 5
path = a[:, None] + grow[:, None] * (R[None, :, None] * size[:, None])
rad = np.array([0.35, 1.0, 0.85, 0.12])[None] * 0.0030
tone = np.repeat(ear, G, 0) * (0.85 + 0.35 * rng.random((m * G, 1)))
g.tubes(path, np.broadcast_to(rad, (m * G, 4)), tone, 0.5, sides=S)
fan(5, (0.20, 0.34), (0.006, 0.010), (0.9, 1.35), 0.40, LEAF, 0.030, 0.5, 1.6)                                      # a few flag leaves above
g.render('ricefield')
