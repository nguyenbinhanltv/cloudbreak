"""
Blender: a harvested rice terrace on a 6 m square: cut stalks in rows (along u, 25 cm apart), straw thrown down in swathes,
some fresh green shooting from the stumps.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from growth import *

SIZE = 6.0
g = Ground(SIZE, 6200, relief=0.012)
rng = g.rng
ROWS, HILLS = 24, 33
jj, ii = np.meshgrid(np.arange(ROWS), np.arange(HILLS), indexing='ij')
hill = np.stack([(ii + 0.5 * (jj % 2) + 0.5) / HILLS, (jj + 0.5) / ROWS], -1).reshape(-1, 2) * SIZE + rng.normal(0, 0.014, (ROWS * HILLS, 2))
swathe, damp = g.field(0.5, 2.4, 3), g.field(0.4, 2.2, 4)
yy = (np.arange(g.m) + 0.5) / g.m * SIZE
g.base += (0.010 * np.cos(yy * TAU * ROWS / SIZE))[:, None] * -1       # the rows stand on low ridges
g.pile = g.base.copy()
np.save(os.path.join(SCRATCH, 'stubble_damp.npy'), damp.astype(np.float32))
STRAW = [('#c3a866', .30), ('#b0955a', .26), ('#d3bd84', .20), ('#998050', .14), ('#8a7a5c', .10)]
n = len(hill)

# ---- cut stalks: short tubes with a dark hollow end
per = 17
i = np.repeat(np.arange(n), per)
m = n * per
ang, off = rng.random(m) * TAU, 0.038 * np.sqrt(rng.random(m))
root = hill[i] + np.stack([np.cos(ang), np.sin(ang)], 1) * off[:, None]
H = (0.05 + 0.07 * rng.random(n))[i] * (0.8 + 0.4 * rng.random(m))
lean = np.stack([np.cos(ang), np.sin(ang)], 1) * (0.25 + 0.8 * off / 0.038 * rng.random(m))[:, None] + np.repeat(rng.normal(0, 0.18, (n, 2)), per, 0)
z0 = g.at(g.base, root)
s = np.linspace(0, 1, 4)
path = np.stack([root[:, None, 0] + lean[:, None, 0] * s[None] * H[:, None], root[:, None, 1] + lean[:, None, 1] * s[None] * H[:, None], z0[:, None] + s[None] * H[:, None]], -1)
c = g.tones(STRAW, m, 0.18)
rad = 0.0026 + 0.0012 * rng.random(m)
shade = np.interp(s, [0, .5, 1], [0.35, 0.75, 1.1])
g.tubes(path, np.broadcast_to(rad[:, None], (m, 4)), c[:, None] * shade[None, :, None], 0.62, sides=6)
A = 7                                                              # the cut: pale rim, dark hole
a = np.linspace(0, TAU, A)
ring = np.stack([np.cos(a), np.sin(a)], -1)
r = np.array([0.02, 0.5, 0.55, 1.0])
v = path[:, None, None, -1] + np.concatenate([ring[None, None] * (r[None, :, None, None] * rad[:, None, None, None]), np.zeros((m, 4, A, 1)) + 0.0006], -1)
col = c[:, None, None] * np.array([0.18, 0.18, 1.35, 1.25])[None, :, None, None]
g.batch.add(v.reshape(m, -1, 3), grid_quads(4, A), np.broadcast_to(col, (m, 4, A, 3)).reshape(m, -1, 3), np.broadcast_to(np.array([0, 0, 1.0]), (m, 4 * A, 3)), 0.7)
np.maximum.at(g.pile, (np.mod((root[:, 1] / g.cell).astype(int), g.m), np.mod((root[:, 0] / g.cell).astype(int), g.m)), z0 + H * 0.7)


def straw(count, length, width, lift, where, sharp):
    p = g.places(count, where, sharp)
    head = 0.35 * rng.normal(0, 1, count) + np.pi * (rng.random(count) < 0.5) + 0.8 * g.at(swathe, p) * (rng.random(count) < 0.8) + TAU * rng.random(count) * (rng.random(count) < 0.25)
    L = length[0] + (length[1] - length[0]) * rng.random(count)
    mid = p + np.stack([np.cos(head), np.sin(head)], 1) * (L * 0.5)[:, None]
    z = np.maximum(g.at(g.pile, p), g.at(g.pile, mid)) * 0.6 + 0.4 * g.at(g.base, mid) + lift * rng.random(count) + 0.003
    c = g.tones(STRAW, count)
    q = g.blades(p, z, head, L, width[0] + (width[1] - width[0]) * rng.random(count), rng.normal(0.02, 0.05, count), c, c * 0.9, 0.55, droop=1.5, curl=0.20, rows=6)
    np.maximum.at(g.pile, (np.mod((q[..., 1] / g.cell).astype(int), g.m), np.mod((q[..., 0] / g.cell).astype(int), g.m)), q[..., 2])


straw(9000, (0.08, 0.30), (0.0032, 0.0060), 0.004, swathe, 1.6)
straw(8000, (0.15, 0.48), (0.0032, 0.0065), 0.008, swathe, 2.6)
straw(3000, (0.03, 0.10), (0.0030, 0.0055), 0.003, None, 1)
n2 = 1300
p = hill[rng.integers(0, n, n2)] + rng.normal(0, 0.03, (n2, 2))
c = g.tones([('#7d9440', .6), ('#93a34c', .4)], n2)
g.blades(p, g.at(g.base, p) + 0.02, rng.random(n2) * TAU, 0.05 + 0.10 * rng.random(n2), 0.0032 + 0.0025 * rng.random(n2), 0.8 + 0.5 * rng.random(n2), c, c * 0.5, 0.5)
g.render('stubble')
