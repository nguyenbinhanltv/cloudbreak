"""
Limestone scree, 6 m tile: angular rubble of 3 to 60 cm as it lies under a rock wall, pale where it broke lately, dark in the
gaps, with earth, moss and straw settled between the smaller pieces. No direction, no pattern that repeats.
"""
import time

import numpy as np

from lib import *

SIZE = 6.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(670)
broad = noise(N, SIZE, rng, 1.2, 4.0, 1.4)
ma, mb = noise(N, SIZE, rng, 0.15, 0.9, 1.7), noise(N, SIZE, rng, 0.15, 0.9, 1.7)
fa, fb = noise(N, SIZE, rng, 0.03, 0.2, 1.7), noise(N, SIZE, rng, 0.03, 0.2, 1.7)
fine = noise(N, SIZE, rng, 0.006, 0.03, 0.8)


def heap(count, r0, r1, low, spread, tilt, sides, aspect):
    pos = jittered(SIZE, SIZE / np.sqrt(count), rng)
    rad = r0 + (r1 - r0) * rng.random(len(pos)) ** 2.0
    bevel = 0.10 + 0.16 * rng.random(len(pos))
    return raster_stones(N, SIZE, pos, rad, rng, sides=sides, reach=(0.55, 1.0), aspect=aspect, tilt=tilt,
                         z0=low + 0.55 * rad + rng.normal(0, spread, len(pos)), shoulder=bevel, drop=0.55, power=1.6)


# Big blocks lie in the crowd of small ones; most of them are half buried.
big, o1, _ = heap(70, 0.17, 0.42, -0.10, 0.05, 0.16, 6, (0.5, 0.95))
middle, o2, _ = heap(620, 0.08, 0.19, -0.045, 0.03, 0.24, 6, (0.5, 0.95))
small, o3, _ = heap(4200, 0.030, 0.085, -0.020, 0.018, 0.32, 5, (0.55, 1.0))
crumbs, o4, _ = heap(26000, 0.011, 0.032, -0.012, 0.008, 0.36, 5, (0.6, 1.0))
stones = np.maximum(np.maximum(big, middle), np.maximum(small, crumbs))
who = np.where(stones == big, o1, np.where(stones == middle, 100 + o2, np.where(stones == small, 900 + o3, 6000 + o4)))
who = np.clip(who, 0, 39999)
print('stones %.0fs' % (time.time() - t0))
earth = 0.018 * broad + 0.014 * ma + 0.004 * fa - 0.004
is_stone = smooth(-0.004, 0.006, stones - earth)
facet = facets(N, SIZE, 0.10, rng, 0.22, stretch=0.8, du=0.006 * fa, dv=0.006 * fb)
height = np.maximum(stones + 0.35 * facet + 0.0016 * fa, earth + 0.0012 * fine)
height = blur(height, 0.7 * px, SIZE)

own = rng.random(40000).astype(F)[who]
own2 = rng.random(40000).astype(F)[who]
stone_c = mix(lin('#777d80'), lin('#a4a5a0'), smooth(0.0, 1.0, 0.7 * own + 0.18 * mb + 0.15))
stone_c = mix(stone_c, lin('#c3beb2'), 0.75 * smooth(0.86, 0.95, own2))                       # fresh breaks
stone_c = mix(stone_c, lin('#a08a68'), 0.45 * smooth(0.80, 0.84, own2) * (1 - smooth(0.85, 0.87, own2)))   # a few stained by iron
stone_c = stone_c * (1 + 0.07 * fa + 0.05 * fine)[..., None]
lichen, lt, _ = spots(N, SIZE, rng, 900, 0.008, 0.045)
stone_c = mix(stone_c, np.where(lt[..., None] > 0.5, lin('#565b5b'), lin('#bcbdb2')), 0.42 * lichen * smooth(-0.3, 0.8, broad))
soil_c = mix(lin('#5d4d3a'), lin('#85735a'), smooth(-1.2, 1.4, fine + ma))
straw = smooth(0.5, 1.5, noise(N, SIZE, rng, 0.02, 0.12, 1.0) + 0.8 * broad)
soil_c = mix(soil_c, mix(lin('#8f8258'), lin('#5c6237'), smooth(-0.8, 0.8, mb)), 0.7 * straw)
albedo = mix(soil_c, stone_c, is_stone)
hollow = smooth(0.2, 2.0, -cavity(height, 0.05, SIZE))
albedo = mix(albedo, lin('#3f3a31'), 0.55 * hollow)
ao = occlusion(height, px, 0.16, dirs=12, steps=8, strength=1.0)
ao = np.clip(ao / np.percentile(ao, 96), 0, 1)
albedo = albedo * (0.70 + 0.30 * ao)[..., None]
albedo = level(albedo, SIZE, 0.5, 0.75)
albedo = match_mean(albedo, '#8a887f')
rough = np.clip(0.90 - 0.05 * is_stone + 0.03 * fine, 0.5, 0.98)
print('shaded %.0fs' % (time.time() - t0))
save_set('scree', albedo, height, rough, ao, SIZE, 2048, strength=0.8, q=(72, 72, 60))
print('done %.0fs' % (time.time() - t0))
