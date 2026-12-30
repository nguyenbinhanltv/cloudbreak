"""
Dark schist of the high ridge, 8 m tile: thin leaves of rock lying on each other at a slant, broken off in steps, with a
silky shine along the leaves, rust running from the seams and moss on the ledges.
"""
import time

import numpy as np

from lib import *

SIZE = 8.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(3143)
u, v = grid(N, SIZE)
wa, wb = noise(N, SIZE, rng, 1.0, 5.0, 1.6), noise(N, SIZE, rng, 1.0, 5.0, 1.6)
ma, mb = noise(N, SIZE, rng, 0.25, 1.2, 1.8), noise(N, SIZE, rng, 0.25, 1.2, 1.8)
fa, fb = noise(N, SIZE, rng, 0.04, 0.3, 1.9), noise(N, SIZE, rng, 0.04, 0.3, 1.9)
DIP = 0.20                                                       # the leaves rise to the right


def slabs(count, r0, r1, z_mean, z_dev, tilt, bevel, aspect):
    pos = jittered(SIZE, SIZE / np.sqrt(count), rng, stretch=4)
    rad = r0 + (r1 - r0) * rng.random(len(pos)) ** 1.3
    b = bevel * (0.4 + rng.random(len(pos)))
    return raster_stones(N, SIZE, pos, rad, rng, sides=6, reach=(0.55, 1.0), aspect=aspect, tilt=tilt,
                         z0=z_mean + rng.normal(0, z_dev, len(pos)), shoulder=b / rad, drop=1.2 * b / rad, power=1.3, turn=DIP + rng.normal(0, 0.05, len(pos)))


t1, o1, _ = slabs(150, 0.75, 1.40, 0.0, 0.026, 0.030, 0.012, (0.14, 0.30))
t2, o2, _ = slabs(420, 0.40, 0.90, -0.028, 0.022, 0.045, 0.010, (0.10, 0.26))
t3, o3, _ = slabs(1300, 0.18, 0.48, -0.055, 0.018, 0.070, 0.008, (0.10, 0.30))
face = np.maximum(np.maximum(t1, t2), np.maximum(t3, -0.095))
owner = np.where(face == t1, o1, np.where(face == t2, 300 + o2, np.where(face == t3, 900 + o3, 4095)))
du = 0.030 * ma + 0.0060 * fa + 0.05 * wa
dv = 0.020 * mb + 0.0050 * fb + 0.07 * wb
face = warp(face, du, dv, SIZE)
r, c = np.meshgrid(np.arange(N), np.arange(N), indexing='ij')
owner = owner[np.mod(np.round(r + dv / px).astype(int), N), np.mod(np.round(c + du / px).astype(int), N)]
height = face + 0.035 * noise(N, SIZE, rng, 0.8, 3.0, 1.8) + 0.004 * ma
print('slabs %.0fs' % (time.time() - t0))

# ---- the leaves themselves: fine steps along the dip, crinkled in places
leafy = noise(N, SIZE, rng, 0.022, 0.30, 1.5, aniso=9, angle=DIP)
leafy = warp(leafy, 0.02 * ma, 0.045 * wb + 0.016 * mb + 0.003 * fb, SIZE)
silky = noise(N, SIZE, rng, 0.008, 0.030, 0.4, aniso=10, angle=DIP)
silky = warp(silky, 0.02 * ma, 0.045 * wb + 0.016 * mb + 0.003 * fb, SIZE)
steps = np.tanh(leafy * 1.7)
edge = smooth(-0.6, 1.0, noise(N, SIZE, rng, 0.4, 2.0, 1.4) + 1.6 * (rng.random(4096).astype(F)[owner] - 0.5))   # seen edge-on or along the leaf
height += 0.0105 * steps * (0.12 + 0.88 * edge) + 0.0009 * silky
small = facets(N, SIZE, 0.10, rng, 0.20, stretch=3, du=0.005 * fb, dv=0.004 * fa)
height += 0.5 * small * (1 - 0.6 * edge)
d1, w1, _ = cracks(N, SIZE, rng, 16, (0.15, 0.6), [DIP, DIP + 0.03, 1.5, 1.75], 0.07, 0.07, 0.03)
d2, w2, _ = cracks(N, SIZE, rng, 80, (0.08, 0.40), [DIP, DIP, DIP, 1.6], 0.06, 0.06, 0.02)
joint = np.clip(1 - np.abs(d1 + 0.003 * fa) / (0.006 + 0.010 * w1), 0, 1) * smooth(0.02, 0.35, w1)
hair = np.clip(1 - d2 / 0.0055, 0, 1) * smooth(0.02, 0.4, w2)
height -= 0.030 * joint + 0.007 * hair
grain = noise(N, SIZE, rng, 0.008, 0.018, 0.3)
pit = noise(N, SIZE, rng, 0.02, 0.16, 1.5)
height = blur(height, 0.6 * px, SIZE) + 0.0005 * grain + 0.0018 * pit
print('relief %.0fs' % (time.time() - t0))

_, gv = slopes(blur(height, 0.012, SIZE), px)
ledge = smooth(0.15, 0.9, -gv)
under = smooth(0.15, 0.9, gv)
seep = (under + joint * 3 + hair) * smooth(0.0, 1.3, noise(N, SIZE, rng, 0.5, 2.2, 1.3)) + 0.0002
black = trickle(height, SIZE, rng, 7000, 4.0, seep, pull=0.40, jitter=0.10, smooth_m=0.05)
iron = trickle(height, SIZE, rng, 4200, 2.0, seep * smooth(0.2, 1.4, noise(N, SIZE, rng, 0.4, 2.0, 1.2)), pull=0.45, jitter=0.12, smooth_m=0.04)
black = np.clip(np.sqrt(np.clip(0.6 * blur_uv(black, 0.008, 0.08, SIZE) + 0.9 * blur_uv(black, 0.04, 0.35, SIZE), 0, 6)) - 0.10, 0, 1)
iron = np.clip(np.sqrt(np.clip(blur_uv(iron, 0.020, 0.09, SIZE), 0, 6)) * 0.75, 0, 1)
print('water %.0fs' % (time.time() - t0))

hollow = smooth(0.2, 2.2, -cavity(height, 0.05, SIZE))
ridge = smooth(0.5, 2.2, cavity(height, 0.025, SIZE))
tone = noise(N, SIZE, rng, 0.35, 2.2, 1.4)
mott = noise(N, SIZE, rng, 0.05, 0.5, 1.4)
plate = (rng.random(4096).astype(F) - 0.5)[owner]
albedo = mix(lin('#45484a'), lin('#686a69'), smooth(-1.5, 1.5, 0.7 * tone + 1.7 * plate))
albedo = mix(albedo, lin('#4c5450'), 0.45 * smooth(0.0, 1.4, noise(N, SIZE, rng, 0.3, 1.6, 1.4) - plate))          # greenish chlorite
albedo = albedo * (1 + 0.09 * leafy * (0.3 + 0.7 * edge) + 0.05 * silky + 0.05 * mott)[..., None]
quartz = smooth(1.9, 2.5, leafy + 0.5 * mott) * smooth(0.3, 1.2, noise(N, SIZE, rng, 0.4, 1.8, 1.3))
albedo = mix(albedo, lin('#a5a196'), 0.60 * quartz)
albedo = mix(albedo, lin('#8b8d89'), 0.36 * ridge)
rust = np.clip(0.95 * iron + 0.45 * smooth(0.5, 1.7, tone - 0.4 * mott) * under + 0.25 * smooth(0.9, 1.9, mott + plate * 2), 0, 1)
albedo = mix(albedo, mix(lin('#8a5a34'), lin('#5d3d28'), smooth(-1, 1.3, mott)), 0.58 * rust)
ink = np.clip(0.42 * black * (0.8 + 0.2 * mott) + 0.22 * hollow, 0, 1)
albedo = mix(albedo, lin('#1c1e1f'), 0.88 * ink)
tuft = noise(N, SIZE, rng, 0.010, 0.05, 1.0)
moss = smooth(0.42, 0.85, 0.55 * ledge + 0.25 * hollow + 0.28 * noise(N, SIZE, rng, 0.15, 1.6, 1.5) + 0.05 * tuft)
height += moss * (0.007 + 0.0016 * tuft)
albedo = mix(albedo, mix(lin('#2f3a19'), lin('#5a6430'), smooth(-1.4, 1.8, tuft)), 0.88 * moss)
lichen, lt, le = spots(N, SIZE, rng, 420, 0.014, 0.070)
place = smooth(0.0, 1.2, noise(N, SIZE, rng, 0.4, 2.2, 1.3)) * (1 - moss)
albedo = mix(albedo, np.where((lt > 0.4)[..., None], lin('#8e9384'), lin('#a09a72')), np.clip(lichen * place * (0.5 + 0.4 * smooth(0.4, 0.95, le)), 0, 1) * 0.42)
albedo = mix(albedo, lin('#101112'), np.clip(joint * 0.6 + hair * 0.4, 0, 0.7) * (1 - moss))
ao = occlusion(height, px, 0.16, dirs=12, steps=8, strength=1.0)
ao = np.clip(ao / np.percentile(ao, 95), 0, 1)
albedo = albedo * (0.78 + 0.22 * ao)[..., None]
albedo = level(albedo, SIZE, 0.35, 0.80)
albedo = match_mean(albedo, '#54544d')
rough = np.clip(0.72 - 0.10 * (1 - edge) - 0.06 * silky * 0.5 - 0.20 * ink + 0.12 * rust + 0.26 * moss, 0.34, 0.98)
print('shaded %.0fs' % (time.time() - t0))
save_set('schist', albedo, height, rough, ao, SIZE, 2048, strength=1.0, q=(74, 72, 60))
print('done %.0fs' % (time.time() - t0))
