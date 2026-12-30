"""Weathered concrete, 3 m tile: board marks, air holes, washed-out sand and gravel, hairlines, mould and lime runs."""
import time

import numpy as np

from lib import *

SIZE = 3.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(909)
u, v = grid(N, SIZE)
wa = noise(N, SIZE, rng, 0.3, 1.8, 1.6)
fa, fb = noise(N, SIZE, rng, 0.015, 0.15, 1.7), noise(N, SIZE, rng, 0.015, 0.15, 1.7)

# ---- shuttering boards of 15-25 cm, hardly out of line, with fins where the grout leaked
edges = np.sort(np.mod(np.cumsum(0.155 + 0.095 * rng.random(15)), SIZE))
edges = edges[np.concatenate([[True], np.diff(edges) > 0.13])]
board = np.searchsorted(edges, v[:, 0]) % len(edges)
dist = np.abs(wrapped(v[:, 0][:, None] - edges[None], SIZE)).min(1)
off = rng.normal(0, 0.0007, len(edges))
lean = rng.normal(0, 0.004, len(edges))
mid = np.mod(edges + 0.1, SIZE)
height = (off[board] + lean[board] * wrapped(v[:, 0] - mid[board], SIZE))[:, None] * np.ones((1, N))
height = blur(height.astype(F), 0.002, SIZE)
keep = smooth(-0.4, 0.9, noise(N, SIZE, rng, 0.08, 0.8, 1.3))
fin = np.exp(-(dist[:, None] / 0.0022) ** 2) * keep
height += 0.0010 * fin
wood = noise(N, SIZE, rng, 0.003, 0.03, 0.8, aniso=90)
height += 0.00010 * wood + 0.0011 * wa * 0.6 + 0.00035 * fa

# ---- where the skin has washed off, sand and gravel show
worn = smooth(0.15, 1.25, noise(N, SIZE, rng, 0.06, 0.9, 1.35) + 0.25 * fa)
pos, rad = scatter(rng, SIZE, [(2600, 0.0050, 0.0095), (9000, 0.0030, 0.0050), (22000, 0.0018, 0.0030)], spacing=0.95, rounds=6)
top, own, inner = raster_stones(N, SIZE, pos, rad, rng, sides=7, reach=(0.75, 1.0), z0=rng.normal(0.0, 0.0004, len(pos)), tilt=0.10)
sand = noise(N, SIZE, rng, 0.003, 0.007, 0.2)
base = -0.0014 + 0.00028 * sand + 0.0003 * fb
gravel = smooth(-0.0002, 0.0004, top - base) * (own >= 0)
under = np.maximum(base, np.where(own >= 0, top - 0.0004, -1))
height = height * (1 - worn) + (under + 0.6 * height) * worn

# ---- air holes, more of them under the board joints
hp, hr = scatter(rng, SIZE, [(150, 0.0040, 0.0080), (800, 0.0020, 0.0040), (1800, 0.0011, 0.0020)], spacing=1.5, rounds=6,
                 keep=lambda p: rng.random(len(p)) < 0.35 + 0.65 * smooth(-0.3, 1.2, noise(256, SIZE, np.random.default_rng(3), 0.15, 0.9, 1.2))[(p[:, 1] / SIZE * 256).astype(int) % 256, (p[:, 0] / SIZE * 256).astype(int) % 256])
d, i = nearest(hp, SIZE, N, 1)
e = d[..., 0] / hr[i[..., 0]].astype(F) + 0.10 * fa
hole = 1 - smooth(0.72, 1.02, e)
height -= hole * np.clip(hr[i[..., 0]].astype(F) * 0.9, 0.0015, 0.005)

# ---- map cracking and a few longer hairlines
d1, p1, _ = cracks(N, SIZE, rng, 7, (0.15, 0.6), [0.2, 1.3, 1.7, -0.3, 0.9], 0.3, 0.20, 0.04)
hair = np.clip(1 - d1 / 0.0021, 0, 1) * smooth(0.02, 0.4, p1)
height -= 0.0022 * hair
print('relief %.0fs' % (time.time() - t0))

# ---- mould settles in every pore, along the joints and where water runs
seep = smooth(0.2, 1.6, noise(N, SIZE, rng, 0.15, 1.0, 1.2)) * (0.15 + np.exp(-dist[:, None] / 0.012)) + 0.02 * hole
run = trickle(height, SIZE, rng, 2600, 1.5, seep, pull=1.0, jitter=0.12, smooth_m=0.01)
run = np.clip(np.sqrt(np.clip(0.6 * blur_uv(run, 0.004, 0.03, SIZE) + 0.8 * blur_uv(run, 0.03, 0.16, SIZE), 0, 6)) * 0.80, 0, 1)
lime = trickle(height, SIZE, rng, 160, 0.9, np.clip(hair * 1.0 + 0.002 * fin, 0, 1) + 1e-6, pull=1.0, jitter=0.10, smooth_m=0.01)
lime = np.clip(np.sqrt(np.clip(blur_uv(lime, 0.006, 0.03, SIZE), 0, 6)) * 0.42, 0, 1)
hollow = smooth(0.2, 2.4, -cavity(height, 0.010, SIZE))
tone = noise(N, SIZE, rng, 0.12, 1.1, 1.4)
mott = noise(N, SIZE, rng, 0.02, 0.2, 1.2)

albedo = mix(lin('#86837b'), lin('#9a968c'), smooth(-1.6, 1.6, tone + 0.4 * mott))
albedo = albedo * (1 + 0.035 * rng.normal(0, 1, len(edges))[board][:, None] + 0.03 * wood * (1 - worn) + 0.035 * sand)[..., None]
stones = np.stack([lin(c) for c in ['#8d8980', '#77736c', '#9b8f80', '#6b6863', '#857768']])[rng.integers(0, 5, len(pos))]
matrix = lin('#8a8376') * (1 + 0.12 * sand)[..., None]
skin = mix(matrix, stones[np.clip(own, 0, None)], gravel * smooth(0.0, 0.5, inner))
albedo = mix(albedo, skin, worn * 0.85)
mould = np.clip(0.48 * hollow + 0.66 * run + 0.55 * smooth(0.4, 1.9, noise(N, SIZE, rng, 0.05, 0.6, 1.35) + 0.35 * worn) + 0.25 * np.exp(-dist[:, None] / 0.010) * keep, 0, 1)
mould = np.clip(mould * (0.80 + 0.25 * mott), 0, 1)
albedo = mix(albedo, mix(lin('#3b3a35'), lin('#32362a'), smooth(-0.8, 1.2, tone)), 0.74 * mould)
albedo = mix(albedo, lin('#bdb8ac'), 0.42 * lime * (1 - mould))
albedo = mix(albedo, lin('#23221d'), np.clip(hole * 0.72 + hair * 0.35, 0, 0.9))
green = smooth(0.5, 1.7, 0.6 * tone + 0.9 * run + 0.5 * hollow + 0.3 * mott)
albedo = mix(albedo, lin('#565c3c'), 0.36 * green)
ao = occlusion(height, px, 0.012, dirs=10, steps=5, strength=1.1)
ao = np.clip(ao / np.percentile(ao, 90), 0, 1)
albedo = level(albedo, SIZE, 0.35, 0.75)
albedo = match_mean(albedo, '#7d7a72')
rough = np.clip(0.86 + 0.05 * worn + 0.04 * mould - 0.16 * run - 0.05 * lime + 0.02 * sand, 0.45, 0.98)
print('shaded %.0fs' % (time.time() - t0))
save_set('concrete', albedo, height, rough, ao, SIZE, 1024, strength=1.0, q=(86, 90, 84))
print('done %.0fs' % (time.time() - t0))
