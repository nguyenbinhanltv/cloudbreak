"""
Field stones laid in lime mortar, 3 m tile: for low parapets and kerbs. Rounded stones of 10 to 30 cm in warm and cool
greys, flush joints, sun-bleached. Neutral enough to be tinted towards the rock of any place.
"""
import time

import numpy as np

from laid import lay
from lib import *

SIZE = 3.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(404)
w1, w2 = noise(N, SIZE, rng, 0.02, 0.16, 1.4), noise(N, SIZE, rng, 0.02, 0.16, 1.4)
course = lay(rng, SIZE, [(70, 0.105, 0.150), (90, 0.070, 0.100), (190, 0.030, 0.052)], sides=9, wide=(1.0, 0.75), limits=(0.022, 0.19, 0.020, 0.13))
g1, g2, who = course.gauge(N, 0.005 * w1, 0.005 * w2)
pos, a, b, count = course.pos, course.a, course.b, len(course.pos)
joint = 0.006 + 0.007 * smooth(-0.6, 1.6, noise(N, SIZE, rng, 0.12, 0.6, 1.2))
mask = g1 < 1.34 + 0.05 * w1
border = np.zeros((N, N), bool)
for ax in (0, 1):
    border |= who != np.roll(who, 1, ax)
mask &= ~border
d_in = region_distance(mask, SIZE, 0.25)
sd = blur(rounded(d_in > joint, SIZE, 0.030, 0.25), 0.0014, SIZE)
print('laid %d stones %.0fs' % (count, time.time() - t0))

# ---- stones: worn round, some split flat
u, v = grid(N, SIZE)
x = wrapped(u - pos[who, 0].astype(F), SIZE)
y = wrapped(v - pos[who, 1].astype(F), SIZE)
size_of = np.sqrt(a * b).astype(F)
tilt = rng.normal(0, 0.07, (count, 2)).astype(F)
proud = rng.normal(0, 0.007, count).astype(F) - 0.008 * (size_of < 0.06)
split = (rng.random(count) < 0.35)[who]
R = np.clip(0.62 * size_of, 0.018, 0.080)[who] * np.where(split, 0.5, 1.0)
swell = np.clip(sd / R, 0, 1)
body = proud[who] + tilt[who, 0] * x + tilt[who, 1] * y - 0.036 * (1 - swell) ** 2.0 * (size_of[who] / 0.11) ** 0.5
planes = facets(N, SIZE, 0.12, rng, 0.14, 5, du=0.008 * w2, dv=0.008 * w1)
dents = noise(N, SIZE, rng, 0.012, 0.12, 1.7)
grain = noise(N, SIZE, rng, 0.003, 0.008, 0.3)
stone_h = body + planes * np.where(split, 0.8, 0.22) + 0.0012 * dents + 0.00018 * grain

# ---- mortar: smeared over the edges here, washed out there
deep = smooth(-0.2, 1.6, noise(N, SIZE, rng, 0.10, 0.6, 1.3))
lumps = noise(N, SIZE, rng, 0.015, 0.10, 1.6)
sandy = noise(N, SIZE, rng, 0.003, 0.009, 0.3)
mortar = -0.021 - 0.016 * deep + 0.0018 * lumps + 0.0003 * sandy
is_stone = smooth(-0.0016, 0.0020, sd)
height = mortar + (np.maximum(stone_h, mortar) - mortar) * is_stone
lime = smooth(0.6, 1.8, noise(N, SIZE, rng, 0.08, 0.5, 1.3) - 0.6 * deep) * (1 - swell) * is_stone      # mortar left on the stones

PALETTE = ['#9b958a', '#a59b8a', '#8f8c86', '#ab9f8b', '#86827a', '#b0a797', '#9a8a76', '#918f8b', '#7a756e', '#a88f78']
base = np.stack([lin(c) for c in PALETTE])[rng.integers(0, len(PALETTE), count)] * (0.82 + 0.34 * rng.random((count, 1))).astype(F)
mineral = noise(N, SIZE, rng, 0.003, 0.007, 0.0)
cloud = noise(N, SIZE, rng, 0.02, 0.25, 1.2)
stone_c = base[who] * (1 + 0.11 * mineral + 0.08 * cloud)[..., None]
stone_c = mix(stone_c, lin('#8a6a4a'), 0.26 * smooth(0.6, 1.9, noise(N, SIZE, rng, 0.05, 0.4, 1.3) + 0.5 * (1 - swell)))
stone_c = mix(stone_c, lin('#c4bdb0'), 0.25 * smooth(0.8, 2.2, planes / (planes.std() + 1e-9)) * split)
mort_c = lin('#a59d8e') * (1 + 0.12 * sandy + 0.10 * lumps)[..., None]
mort_c = mix(mort_c, lin('#5e574b'), 0.55 * smooth(0.0, 1.4, 1.5 * deep - 0.3 * lumps - 0.3))
albedo = mix(mort_c, stone_c, is_stone)
albedo = mix(albedo, lin('#b5ad9e'), 0.55 * lime)
lichen, lt, _ = spots(N, SIZE, rng, 130, 0.008, 0.034)
lichen = lichen * is_stone * smooth(0.0, 0.8, noise(N, SIZE, rng, 0.3, 1.2, 1.2))
albedo = mix(albedo, np.where(lt[..., None] > 0.5, lin('#b9bcaa'), lin('#6d6e66')), np.clip(lichen, 0, 1) * 0.5)
_, gv = slopes(blur(height, 0.006, SIZE), px)
hollow = smooth(0.2, 2.2, -cavity(height, 0.03, SIZE))
dirt = np.clip(0.55 * hollow + 0.30 * smooth(0.2, 1.0, gv), 0, 1)
albedo = mix(albedo, lin('#4c463a'), 0.50 * dirt)
ao = occlusion(height, px, 0.06, dirs=12, steps=7, strength=1.0)
ao = np.clip(ao / np.percentile(ao, 96), 0, 1)
albedo = albedo * (0.80 + 0.20 * ao)[..., None]
albedo = level(albedo, SIZE, 0.45, 0.60)
albedo = match_mean(albedo, '#8d867a')
rough = np.clip(0.84 + 0.08 * (1 - is_stone) + 0.02 * mineral - 0.06 * (is_stone * smooth(0.5, 1.0, swell)), 0.4, 0.98)
save_set('fieldstone', albedo, height, rough, ao, SIZE, 2048, strength=0.95, height_range=(-0.045, 0.022), q=(80, 78, 70))
print('done %.0fs' % (time.time() - t0))
