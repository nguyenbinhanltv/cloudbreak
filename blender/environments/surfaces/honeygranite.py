"""
Honey-coloured granite of the dry coast, 8 m tile. Sun, salt and wind have rounded every edge: thin shells peel off,
the surface crumbles into its coarse crystals, small hollows are blown out, and a dark varnish covers what has stood longest.
"""
import time

import numpy as np

from lib import *

SIZE = 8.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(2611)
u, v = grid(N, SIZE)
wa, wb = noise(N, SIZE, rng, 1.0, 5.0, 1.6), noise(N, SIZE, rng, 1.0, 5.0, 1.6)
ma, mb = noise(N, SIZE, rng, 0.25, 1.2, 1.8), noise(N, SIZE, rng, 0.25, 1.2, 1.8)
fa, fb = noise(N, SIZE, rng, 0.04, 0.3, 1.9), noise(N, SIZE, rng, 0.04, 0.3, 1.9)

# ---- the rounded body, and shells that peeled away in steps of a few centimetres
bulges = []
for cell, seed in ((1.15, 5), (0.42, 6)):                         # rounded backs that meet in worn grooves
    p = jittered(SIZE, cell, np.random.default_rng(seed), amount=0.95)
    d, i = nearest(p, SIZE, N, 2, 0.10 * wa + 0.05 * ma + 0.006 * fa, 0.10 * wb + 0.05 * mb + 0.006 * fb)
    level_of = np.random.default_rng(seed + 9).normal(0, 1, len(p)).astype(F)
    bulges.append((np.clip((d[..., 1] - d[..., 0]) / cell, 0, 1), level_of[i[..., 0]]))
(g1, l1), (g2, l2) = bulges
worn = smooth(-0.6, 0.9, noise(N, SIZE, rng, 0.7, 3.0, 1.5))       # in places the grooves have gone
back1 = 1 - (1 - smooth(0.0, 0.42, g1)) ** 2
back2 = 1 - (1 - smooth(0.0, 0.40, g2)) ** 2
groove = np.maximum((1 - smooth(0.0, 0.10, g1)) * worn, 0.7 * (1 - smooth(0.0, 0.12, g2)) * (1 - worn) * smooth(0.0, 1.0, mb))
body = 0.034 * noise(N, SIZE, rng, 0.9, 3.5, 2.0) + 0.040 * back1 * worn + 0.014 * back2 * (1 - worn) * smooth(-0.4, 1.0, mb) + 0.008 * noise(N, SIZE, rng, 0.3, 1.0, 1.8)
shell = noise(N, SIZE, rng, 0.35, 2.6, 1.9) + 0.10 * fa
layer = np.zeros((N, N), F)
edge = np.zeros((N, N), F)
gone = np.zeros((N, N), F)
for at, deep in ((-1.25, 0.030), (-0.55, 0.020), (0.25, 0.026), (1.05, 0.028)):
    q = shell - at + 0.14 * mb * (1 if deep > 0.016 else -1)
    s = smooth(-0.035, 0.035, q)
    layer += deep * s
    lip = np.exp(-(q / 0.05) ** 2)
    edge = np.maximum(edge, lip * np.where(q > 0, 1, 0.4))
    gone = np.maximum(gone, smooth(-0.55, -0.02, q) * (1 - s))                       # freshly bared strip below each lip
broken = smooth(-0.2, 1.0, noise(N, SIZE, rng, 0.8, 3.0, 1.4))
soft = blur(layer, 0.055, SIZE)
height = body + soft + (layer - soft) * (0.20 + 0.80 * broken)
edge, gone = edge * (0.15 + 0.85 * broken), gone * broken

# ---- wind-blown hollows
pos, rad = scatter(rng, SIZE, [(16, 0.09, 0.17), (90, 0.03, 0.08), (400, 0.012, 0.03)], spacing=1.35, rounds=10)
d, i = nearest(pos, SIZE, N, 1, 0.03 * ma + 0.008 * fa, 0.03 * mb + 0.008 * fb)
rr = rad[i[..., 0]].astype(F)
e = d[..., 0] / rr
here = smooth(0.1, 1.0, noise(N, SIZE, rng, 0.6, 2.4, 1.4))
hole = np.clip(1 - e * e, 0, 1) ** 0.8 * here
height -= 0.42 * rr * hole
rim = np.exp(-((e - 1.0) / 0.14) ** 2) * here

# ---- a few old joints, filled and rounded
d1, w1, _ = cracks(N, SIZE, rng, 5, (0.3, 0.9), [0.05, 0.2, 1.4, 1.65], 0.14, 0.10, 0.02)
d2, w2, _ = cracks(N, SIZE, rng, 26, (0.08, 0.35), [0.1, 1.5, 0.8], 0.3, 0.18, 0.03)
joint = np.clip(1 - np.abs(d1 + 0.003 * fa) / (0.006 + 0.010 * w1), 0, 1) * smooth(0.02, 0.35, w1)
hair = np.clip(1 - d2 / 0.006, 0, 1) * smooth(0.02, 0.4, w2)
height -= 0.022 * joint + 0.004 * hair + 0.016 * np.exp(-(d1 / 0.045) ** 2) * w1

# ---- crystals: feldspars of one to three centimetres stand out between quartz and mica
pos, _ = jittered(SIZE, 0.021, rng), None
d, i = nearest(pos, SIZE, N, 2, 0.003 * fa, 0.003 * fb)
who = i[..., 0]
kind = rng.random(len(pos)).astype(F)
val = rng.random(len(pos)).astype(F)
gap = d[..., 1] - d[..., 0]
crystal = smooth(0.0, 0.006, gap)
crumbly = np.clip(0.35 + 0.35 * noise(N, SIZE, rng, 0.3, 1.8, 1.4) + 0.5 * gone, 0.08, 1.2)
height += crumbly * (0.0048 * (kind[who] - 0.5) + 0.0016 * crystal - 0.0030 * (kind[who] > 0.90))
big, brad = scatter(rng, SIZE, [(2600, 0.014, 0.026)], spacing=1.6, rounds=4)
top, own, inner = raster_stones(N, SIZE, big, brad, rng, sides=4, reach=(0.75, 1.0), aspect=(0.4, 0.75), tilt=0.10, z0=0.004, shoulder=0.3, drop=0.35)
spar = (own >= 0) * smooth(0, 0.4, inner) * smooth(-0.6, 0.6, noise(N, SIZE, rng, 0.3, 1.5, 1.2) + 0.3)
height += 0.0030 * spar * crumbly
grain = noise(N, SIZE, rng, 0.008, 0.018, 0.3)
pit = noise(N, SIZE, rng, 0.02, 0.16, 1.5)
height += 0.0006 * grain + 0.0018 * pit
print('relief %.0fs' % (time.time() - t0))

# ---- varnish: in broad streaks down from the crests, never on fresh rock
seep = smooth(0.0, 1.2, noise(N, SIZE, rng, 0.3, 1.6, 1.2)) + 1.5 * groove + 0.0002
run = trickle(height, SIZE, rng, 12000, 1.7, seep, pull=0.35, jitter=0.10, smooth_m=0.05)
run = np.clip(np.sqrt(np.clip(0.4 * blur_uv(run, 0.012, 0.10, SIZE) + blur_uv(run, 0.05, 0.22, SIZE), 0, 6)) * 0.9 - 0.12, 0, 1)
varnish = smooth(0.20, 0.80, 1.0 * run + 0.16 * noise(N, SIZE, rng, 0.25, 1.4, 1.5) + 0.10 * noise(N, SIZE, rng, 0.03, 0.5, 1.3, aniso=6, angle=np.pi / 2) + 0.35 * groove) * (1 - 0.9 * gone) * (1 - 0.7 * smooth(0.2, 0.7, hole))
print('water %.0fs' % (time.time() - t0))

hollow = smooth(0.3, 2.4, -cavity(height, 0.06, SIZE))
ridge = smooth(0.6, 2.4, cavity(height, 0.035, SIZE))
tone = noise(N, SIZE, rng, 0.35, 2.4, 1.5)
mott = noise(N, SIZE, rng, 0.05, 0.5, 1.4)
albedo = mix(lin('#a38462'), lin('#c4a783'), smooth(-1.6, 1.6, tone + 0.5 * mott))
albedo = mix(albedo, lin('#a06a44'), 0.34 * smooth(0.2, 1.8, noise(N, SIZE, rng, 0.3, 2.0, 1.4)))   # iron
albedo = mix(albedo, lin('#d8bf9b'), 0.62 * gone + 0.35 * edge)
albedo = mix(albedo, albedo * lin('#d9b98c') * 2.2, 0.4 * hole)
min_c = np.stack([lin(c) for c in ['#dcc09b', '#c99f72', '#b88a62', '#968f86', '#ddd0b9', '#4a3b30']])
pick = np.searchsorted([0.30, 0.52, 0.66, 0.80, 0.90], kind)
albedo = mix(albedo, blur(min_c[pick][who] * (0.88 + 0.24 * val[who])[..., None], 0.8 * px, SIZE), 0.34 + 0.14 * gone)
albedo = mix(albedo, lin('#dcc3a0'), 0.45 * spar)
albedo = mix(albedo, lin('#3d2f24'), 0.80 * varnish * (0.82 + 0.18 * mott))
albedo = mix(albedo, lin('#6b5038'), np.clip(0.30 * hollow + 0.45 * groove, 0, 1))
lichen, lt, le = spots(N, SIZE, rng, 260, 0.014, 0.060)
bio = noise(N, SIZE, rng, 0.008, 0.016, 0.0)
place = smooth(0.4, 1.4, noise(N, SIZE, rng, 0.4, 2.2, 1.3))
albedo = mix(albedo, np.where((lt > 0.5)[..., None], lin('#8f8c78'), lin('#c08a3c')) * (0.92 + 0.08 * bio)[..., None], np.clip(lichen * place * (0.5 + 0.4 * smooth(0.4, 0.95, le)), 0, 1) * 0.4)
albedo = mix(albedo, lin('#2c2018'), np.clip(joint * 0.6 + hair * 0.3, 0, 0.6))
albedo = albedo * (1 + 0.05 * mott + 0.05 * grain)[..., None]
ao = occlusion(height, px, 0.22, dirs=12, steps=8, strength=1.0)
ao = np.clip(ao / np.percentile(ao, 95), 0, 1)
albedo = albedo * (0.80 + 0.20 * ao)[..., None]
albedo = level(albedo, SIZE, 0.35, 0.80)
albedo = match_mean(albedo, '#a08567')
rough = np.clip(0.88 - 0.26 * varnish + 0.04 * hollow - 0.10 * (kind[who] > 0.66) * (kind[who] < 0.80) + 0.02 * bio, 0.42, 0.98)
print('shaded %.0fs' % (time.time() - t0))
save_set('honeygranite', albedo, height, rough, ao, SIZE, 2048, strength=1.0, q=(72, 72, 58))
print('done %.0fs' % (time.time() - t0))
