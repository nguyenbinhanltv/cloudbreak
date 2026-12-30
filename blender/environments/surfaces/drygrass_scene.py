"""Blender: dry grass of the south coast on a 6 m square: straw-coloured tufts with sand between them, fallen stalks, a few thorny weeds."""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from growth import *

SIZE = 6.0
g = Ground(SIZE, 380, relief=0.016)
rng = g.rng
tufty, lie, thin = g.field(0.30, 1.2, 2), g.field(0.5, 2.6, 3), g.field(0.3, 1.5, 4)
np.save(os.path.join(SCRATCH, 'drygrass_tufty.npy'), tufty.astype(np.float32))
STRAW = [('#b79a62', .30), ('#a68852', .25), ('#c9b07a', .20), ('#947848', .13), ('#d6c394', .07), ('#8a8650', .05)]
OLD = [('#a39478', .4), ('#8b7a5e', .35), ('#b8ab8e', .25)]


def tufts(n, per, length, width, up, where, sharp, tones, spread):
    p = g.places(n, where, sharp)
    i = np.repeat(np.arange(n), per)
    m = n * per
    vigour = (0.6 + 0.7 * rng.random(n))[i]
    ang = rng.random(m) * TAU
    wind = np.stack([np.cos(0.7 + 0.5 * g.at(lie, p)), np.sin(0.7 + 0.5 * g.at(lie, p))], 1)[i]
    d = np.stack([np.cos(ang), np.sin(ang)], 1) + 0.50 * wind
    root = p[i] + np.stack([np.cos(ang), np.sin(ang)], 1) * (spread * np.sqrt(rng.random(m)) * vigour)[:, None]
    L = (length[0] + (length[1] - length[0]) * rng.random(m) ** 0.8) * vigour
    tip = g.tones(tones, n)[i] * (0.78 + 0.44 * rng.random((m, 1)))
    g.blades(root, g.at(g.base, root) + 0.004, np.arctan2(d[:, 1], d[:, 0]), L, width[0] + (width[1] - width[0]) * rng.random(m), up[0] + (up[1] - up[0]) * rng.random(m), tip, tip * 0.50, 0.66)


n = 15000                                                          # thatch lying flat
p = g.places(n, tufty, 1.6)
c = g.tones(OLD, n)
g.blades(p, g.at(g.base, p) + 0.004 * rng.random(n), rng.random(n) * TAU, 0.06 + 0.16 * rng.random(n), 0.0028 + 0.003 * rng.random(n), 0.05 + 0.15 * rng.random(n), c, c * 0.85, 0.8)
tufts(1900, 26, (0.07, 0.19), (0.0030, 0.0055), (0.5, 1.25), tufty, 1.5, STRAW, 0.030)
tufts(420, 60, (0.16, 0.36), (0.0032, 0.0062), (0.7, 1.35), tufty, 3.0, STRAW, 0.050)
tufts(1400, 10, (0.03, 0.10), (0.0028, 0.0045), (0.4, 1.0), thin, 1.5, STRAW + [('#7d8248', .10)], 0.016)
g.twigs(110, (0.08, 0.35), (0.0014, 0.0040), [('#8b7a62', .5), ('#6d5d49', .3), ('#a1917a', .2)])
n = 420                                                            # long stalks with an ear, bent by the wind
p = g.places(n, tufty, 2.5)
c = g.tones([('#c4a96f', .6), ('#ab8f5a', .4)], n)
g.blades(p, g.at(g.base, p) + 0.05, 0.7 + 0.5 * g.at(lie, p) + rng.normal(0, 0.5, n), 0.30 + 0.25 * rng.random(n), 0.0024 + 0.001 * rng.random(n), 0.5 + 0.5 * rng.random(n), c, c * 0.7, 0.6, droop=1.3, rows=8)
n = 260                                                            # small grey-green weeds
p = g.places(n, -tufty, 1.0)
i = np.repeat(np.arange(n), 9)
c = g.tones([('#8a8a4c', .6), ('#9a9258', .4)], n)[i]
g.blades(p[i], g.at(g.base, p)[i] + 0.006, np.tile(np.arange(9) * 2.4, n) + (rng.random(n) * TAU)[i], (0.02 + 0.035 * rng.random(n))[i] * (0.7 + 0.5 * rng.random(9 * n)), np.full(9 * n, 0.008), np.full(9 * n, 0.5), c, c * 0.7, 0.6)
g.render('drygrass')
