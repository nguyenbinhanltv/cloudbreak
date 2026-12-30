"""Red basalt earth of the plateau, 5 m tile: laterite crumbs and hard red clods, ochre and rust in cloudy bands, broken basalt and quartz."""
import time

import numpy as np

from lib import *

SIZE = 5.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(1886)
wa, wb = noise(N, SIZE, rng, 0.3, 2.4, 1.6), noise(N, SIZE, rng, 0.3, 2.4, 1.6)
fa, fb = noise(N, SIZE, rng, 0.02, 0.25, 1.7), noise(N, SIZE, rng, 0.02, 0.25, 1.7)
height = 0.020 * wa + 0.007 * fa

# ---- gullies of the last rain, dry now, with a fan of fine red silt in them
rill = trickle(height, SIZE, rng, 700, 3.2, None, pull=2.4, jitter=0.35, smooth_m=0.05)
rill = np.clip(np.sqrt(np.clip(blur_uv(rill, 0.014, 0.03, SIZE), 0, 6)) * 0.62, 0, 1)
height -= 0.015 * rill

# ---- hard angular clods and crumbs
pos, rad = scatter(rng, SIZE, [(160, 0.045, 0.080), (1100, 0.022, 0.045), (6500, 0.010, 0.022), (26000, 0.005, 0.010)], spacing=0.74, rounds=8)
top, own, inner = raster_stones(N, SIZE, pos, rad, rng, sides=6, reach=(0.62, 1.0), aspect=(0.6, 1.0), z0=rng.normal(-0.20, 0.30, len(pos)) * rad,
                                tilt=0.24, shoulder=0.40, drop=0.62, dome=0.14)
mud = noise(N, SIZE, rng, 0.012, 0.10, 1.5)
silt = smooth(-0.2, 1.4, noise(N, SIZE, rng, 0.15, 1.4, 1.4)) * 0.8 + 0.6 * rill
base = -0.003 + 0.0026 * mud + 0.011 * silt
k = 0.004
d = np.clip(0.5 + 0.5 * (top - base) / k, 0, 1) * (own >= 0)
height += np.where(own >= 0, base + (np.maximum(top, -0.05) - base) * d + k * d * (1 - d) * 0.5, base)
gritty = noise(N, SIZE, rng, 0.006, 0.02, 0.8)
height += 0.0008 * gritty

# ---- drying cracks where the silt lies thick
cell = jittered(SIZE, 0.085, rng)
dd, _ = nearest(cell, SIZE, N, 2, 0.008 * fa + 0.02 * wa, 0.008 * fb + 0.02 * wb)
split = np.clip(1 - (dd[..., 1] - dd[..., 0]) / (0.004 + 0.004 * np.clip(fa + 1, 0, 2)), 0, 1) * smooth(0.55, 0.95, silt + 0.12 * fb) * (1 - d)
height -= 0.007 * split

# ---- stones: dark vesicular basalt, a few of white quartz
sp, sr = scatter(rng, SIZE, [(18, 0.060, 0.105), (90, 0.030, 0.060), (420, 0.013, 0.030), (1500, 0.006, 0.013)], spacing=1.15, rounds=12)
st, so, si = raster_stones(N, SIZE, sp, sr, rng, sides=7, reach=(0.66, 1.0), aspect=(0.55, 1.0), z0=rng.normal(0.40, 0.22, len(sp)) * sr, tilt=0.18, shoulder=0.30, drop=0.80, dome=0.14)
rock = np.where(so >= 0, blur(height, 0.05, SIZE) + st, -1) + 0.0014 * fb * (so >= 0)
d2 = np.clip(0.5 + 0.5 * (rock - height) / 0.003, 0, 1) * (so >= 0)
bubble = smooth(1.2, 2.2, noise(N, SIZE, rng, 0.007, 0.018, 0.4))
height = np.where(so >= 0, height + (np.maximum(rock, -0.2) - 0.0012 * bubble - height) * d2, height)
stone = smooth(0.35, 0.95, d2)
d1, p1, _ = cracks(N, SIZE, rng, 40, (0.10, 0.50), [0.3, 1.2, 1.9, 2.6], 0.6, 0.10, 0.02)
root = np.clip(1 - d1 / 0.0042, 0, 1) * smooth(0.02, 0.3, p1) * (1 - stone)
height += 0.0035 * root
print('relief %.0fs' % (time.time() - t0))

hollow = smooth(0.0, 2.2, -cavity(height, 0.03, SIZE))
ridge = smooth(0.3, 2.2, cavity(height, 0.02, SIZE))
tone, mott = noise(N, SIZE, rng, 0.3, 2.2, 1.4), noise(N, SIZE, rng, 0.03, 0.4, 1.3)
albedo = mix(lin('#8a4527'), lin('#a55e36'), smooth(-1.5, 1.6, 0.7 * tone + 0.6 * mott))
albedo = mix(albedo, lin('#b9834a'), 0.46 * smooth(0.4, 1.7, noise(N, SIZE, rng, 0.2, 1.5, 1.3)))      # ochre
albedo = mix(albedo, lin('#6d3021'), 0.40 * smooth(0.4, 1.8, noise(N, SIZE, rng, 0.2, 1.2, 1.3)))      # deep red
albedo = mix(albedo, lin('#bc7d50'), 0.40 * ridge)
albedo = mix(albedo, lin('#542719'), 0.58 * hollow)
albedo = mix(albedo, lin('#b27650'), 0.40 * silt * (1 - d))
albedo = albedo * (1 + 0.06 * gritty + 0.16 * (rng.random(len(pos)).astype(F)[np.clip(own, 0, None)] - 0.5) * d)[..., None]
albedo = mix(albedo, lin('#3f1c12'), 0.65 * split)
kinds = np.stack([lin(c) for c in ['#4d4743', '#5d534c', '#433d3b', '#6e5a4d', '#c4b7a6']])
pick = rng.choice(5, len(sp), p=[.32, .27, .2, .15, .06])
sc = kinds[pick][np.clip(so, 0, None)] * (1 + 0.10 * noise(N, SIZE, rng, 0.006, 0.012, 0.0) + 0.06 * fb - 0.25 * bubble)[..., None]
sc = mix(sc, lin('#93502f'), 0.60 * smooth(0.8, 0.1, si) + 0.22)                        # red dust clings to them
albedo = mix(albedo, sc, stone)
albedo = mix(albedo, lin('#6a4630'), root * 0.7)
ao = occlusion(height, px, 0.06, dirs=12, steps=7)
ao = np.clip(ao / np.percentile(ao, 95), 0, 1)
albedo = albedo * (0.80 + 0.20 * ao)[..., None]
albedo = level(albedo, SIZE, 0.5, 0.75)
albedo = match_mean(albedo, '#805642')
rough = np.clip(0.90 - 0.10 * stone + 0.02 * gritty - 0.06 * rill, 0.5, 0.98)
save_set('redearth', albedo, height, rough, ao, SIZE, 2048, strength=1.0, q=(78, 76, 66))
print('done %.0fs' % (time.time() - t0))
