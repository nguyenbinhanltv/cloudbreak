"""Blender: floor of the cloud forest on a 4 m square: moss-grown roots, rotting leaves, twigs, many ferns, seedlings."""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from growth import *

SIZE = 4.0
g = Ground(SIZE, 2050, relief=0.024)
rng = g.rng
cushion = np.maximum(g.field(0.22, 1.1, 5), 0)                    # where moss has made pillows
g.base += 0.022 * np.tanh(cushion * 1.3)
g.pile = g.base.copy()
np.save(os.path.join(SCRATCH, 'cloudfloor_cushion.npy'), cushion.astype(np.float32))
bare = -g.field(0.22, 1.1, 5)                                      # leaves lie where no moss is

DEAD = [('#2b2015', .24), ('#3b2b1a', .24), ('#4b3821', .20), ('#5f492c', .13), ('#7a6038', .08), ('#40291b', .05), ('#4a4524', .06)]
TWIG = [('#4a4033', .4), ('#3a3127', .3), ('#5e5342', .2), ('#53583a', .1)]
FERN = [('#3f6a2a', .40), ('#335823', .32), ('#578038', .20), ('#6f8c44', .08)]
g.roots(7, 90, (0.016, 0.030), [('#4d4030', .5), ('#3f3528', .3), ('#5a5a38', .2)])
g.roots(16, 70, (0.006, 0.013), [('#4a3c2d', .6), ('#5c4a36', .4)])
g.leaves(3200, (0.045, 0.12), 0.30, DEAD, rough=0.46, lift=0.003, where=bare, curl=0.30)
g.twigs(200, (0.08, 0.45), (0.0016, 0.0055), TWIG)
g.leaves(2300, (0.05, 0.14), 0.26, DEAD, rough=0.42, where=bare, curl=0.36)
g.leaves(1500, (0.018, 0.045), 0.34, DEAD, rough=0.45, lift=0.002)
g.leaves(110, (0.05, 0.12), 0.26, [('#5d6d31', .5), ('#7d7a3b', .3), ('#8a6d35', .2)], rough=0.38)
g.twigs(70, (0.15, 0.80), (0.0025, 0.0100), TWIG)
g.ferns(74, (0.07, 0.22), FERN, where=g.field(0.4, 1.8, 6))

# ---- the sprouts of haircap moss stand like tiny stars
n = 5200
p = g.places(n, cushion - 0.6, 4)
i = np.repeat(np.arange(n), 7)
tip = g.tones([('#5c7a2e', .5), ('#74903a', .3), ('#47652a', .2)], n)[i]
g.blades(p[i], (g.at(g.base, p) + 0.004 + 0.012 * rng.random(n))[i], np.tile(np.arange(7) * TAU / 7, n) + (rng.random(n) * TAU)[i], (0.007 + 0.006 * rng.random(n))[i], np.full(7 * n, 0.0024),
         np.full(7 * n, 0.55) + 0.25 * rng.random(7 * n), tip, tip * 0.55, 0.6, rows=3)
# ---- a little grass and three-leaved seedlings
n = 1500
p = g.places(n, g.field(0.3, 1.4, 11), 4)
tip = g.tones([('#58772f', .6), ('#74853e', .4)], n)
g.blades(p, g.at(g.pile, p), rng.random(n) * TAU, 0.05 + 0.12 * rng.random(n), 0.003 + 0.003 * rng.random(n), 0.5 + 0.7 * rng.random(n), tip, tip * 0.5, 0.5)
g.render('cloudfloor')
