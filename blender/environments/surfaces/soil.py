"""Red-brown slip soil after rain, 5 m tile: crumbled clods, little rills, half-buried granite, rootlets."""
import time

import numpy as np

from lib import *

SIZE = 5.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(615)
u, v = grid(N, SIZE)
wa, wb = noise(N, SIZE, rng, 0.3, 2.4, 1.6), noise(N, SIZE, rng, 0.3, 2.4, 1.6)
fa, fb = noise(N, SIZE, rng, 0.02, 0.25, 1.7), noise(N, SIZE, rng, 0.02, 0.25, 1.7)

height = 0.022 * wa + 0.006 * fa
# ---- rills down the slope (towards v = 0)
rill = trickle(height, SIZE, rng, 1500, 4.0, None, pull=2.2, jitter=0.35, smooth_m=0.04)
rill = np.clip(np.sqrt(np.clip(blur_uv(rill, 0.012, 0.02, SIZE), 0, 6)) * 0.6, 0, 1)
height -= 0.012 * rill

# ---- crumbs and clods, dissolved by the rain where water ran
pos, rad = scatter(rng, SIZE, [(500, 0.030, 0.055), (3200, 0.016, 0.030), (12000, 0.008, 0.016), (26000, 0.005, 0.008)], spacing=0.72, rounds=8)
top, own, inner = raster_stones(N, SIZE, pos, rad, rng, sides=7, reach=(0.62, 1.0), aspect=(0.6, 1.0), z0=rng.normal(-0.15, 0.30, len(pos)) * rad,
                                tilt=0.22, shoulder=0.45, drop=0.60, dome=0.20)
mud = noise(N, SIZE, rng, 0.012, 0.10, 1.5)
dissolve = smooth(-0.5, 1.4, noise(N, SIZE, rng, 0.15, 1.2, 1.4)) * 0.75 + 0.5 * rill
base = -0.002 + 0.0024 * mud + 0.008 * dissolve
k = 0.0045
d = np.clip(0.5 + 0.5 * (top - base) / k, 0, 1) * (own >= 0)
clod = np.where(own >= 0, base + (np.maximum(top, -0.05) - base) * d + k * d * (1 - d) * 0.5, base)
height += clod
gritty = noise(N, SIZE, rng, 0.006, 0.02, 0.8)
height += 0.0007 * gritty

# ---- stones: weathered granite, half sunk, washed clean on top
sp, sr = scatter(rng, SIZE, [(26, 0.050, 0.085), (120, 0.026, 0.050), (520, 0.012, 0.026), (1500, 0.006, 0.012)], spacing=1.15, rounds=12)
st, so, si = raster_stones(N, SIZE, sp, sr, rng, sides=7, reach=(0.68, 1.0), aspect=(0.55, 1.0), z0=rng.normal(0.42, 0.22, len(sp)) * sr, tilt=0.16, shoulder=0.34, drop=0.80, dome=0.16)
ground = blur(height, 0.05, SIZE)
rock = np.where(so >= 0, ground + st, -1)
rock = rock + 0.0012 * fb * (so >= 0)
kk = 0.003
d = np.clip(0.5 + 0.5 * (rock - height) / kk, 0, 1) * (so >= 0)
height = np.where(so >= 0, height + (np.maximum(rock, -0.2) - height) * d, height)
stone = smooth(0.35, 0.95, d)
print('relief %.0fs' % (time.time() - t0))

# ---- a few hair roots
d1, p1, _ = cracks(N, SIZE, rng, 60, (0.10, 0.55), [0.3, 1.2, 1.9, 2.6], 0.6, 0.10, 0.02)
root = np.clip(1 - d1 / 0.0045, 0, 1) * smooth(0.02, 0.3, p1) * (1 - stone)
height += 0.0035 * root

hollow = smooth(0.0, 2.2, -cavity(height, 0.03, SIZE))
ridge = smooth(0.3, 2.2, cavity(height, 0.02, SIZE))
tone, mott = noise(N, SIZE, rng, 0.3, 2.2, 1.4), noise(N, SIZE, rng, 0.03, 0.4, 1.3)
albedo = mix(lin('#63503a'), lin('#7c664b'), smooth(-1.5, 1.6, 0.7 * tone + 0.6 * mott))
albedo = mix(albedo, lin('#855d42'), 0.34 * smooth(0.3, 1.8, noise(N, SIZE, rng, 0.2, 1.4, 1.3)))
albedo = mix(albedo, lin('#93765a'), 0.38 * ridge)
albedo = mix(albedo, lin('#45301f'), 0.62 * hollow)
albedo = mix(albedo, lin('#5a4433'), 0.45 * rill)
albedo = albedo * (1 + 0.06 * gritty + 0.10 * (rng.random(len(pos)).astype(F)[np.clip(own, 0, None)] - 0.5) * d)[..., None]
cols = np.stack([lin(c) for c in ['#8a8378', '#776e62', '#978a7a', '#6d655b', '#8f7b68']])[rng.integers(0, 5, len(sp))]
mineral = noise(N, SIZE, rng, 0.006, 0.012, 0.0)
sc = cols[np.clip(so, 0, None)] * (1 + 0.10 * mineral + 0.06 * fb)[..., None]
sc = mix(sc, lin('#7a583f'), 0.62 * smooth(0.75, 0.15, si) + 0.18)                     # clay still clings to the sides
albedo = mix(albedo, sc, stone)
albedo = mix(albedo, lin('#54402e'), root * 0.7)
green = smooth(0.9, 2.0, noise(N, SIZE, rng, 0.08, 0.7, 1.3) + 0.3 * mott) * (1 - stone)
albedo = mix(albedo, lin('#4d5029'), 0.45 * green)
ao = occlusion(height, px, 0.06, dirs=12, steps=7)
ao = np.clip(ao / np.percentile(ao, 95), 0, 1)
albedo = albedo * (0.80 + 0.20 * ao)[..., None]
albedo = level(albedo, SIZE, 0.6, 0.72)
albedo = match_mean(albedo, '#67523c')
rough = np.clip(0.86 - 0.30 * rill - 0.16 * hollow * dissolve - 0.10 * stone + 0.03 * gritty, 0.38, 0.97)
save_set('soil', albedo, height, rough, ao, SIZE, 1024, strength=1.0, q=(86, 90, 84))
print('done %.0fs' % (time.time() - t0))
