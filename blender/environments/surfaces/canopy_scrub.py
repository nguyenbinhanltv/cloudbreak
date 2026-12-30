"""Dry thorn scrub from above, 40 m tile: low round shrubs of 1 to 5 m, olive, grey-green and leafless brown, each a heap of small tufts, with grit
and straw between them. For the `canopy` of a terrain plan: { surface: 'canopy_scrub', tile: 40, height: 2.8, red: 1.3 }."""
import time

import numpy as np

from lib import *

SIZE = 40.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(705)
# Shrubs stand in thickets with lanes between them.
thick = noise(N, SIZE, rng, 5.0, 16.0, 1.2)
at = lambda p: thick[(p[:, 1] / px).astype(int) % N, (p[:, 0] / px).astype(int) % N]
pos, rad = scatter(rng, SIZE, [(26, 1.7, 2.5), (150, 1.0, 1.7), (520, 0.55, 1.0), (900, 0.28, 0.55)], spacing=0.80, rounds=10, keep=lambda p: at(p) > -0.55 + 0.5 * rng.normal(size=len(p)))
n = len(pos)
squash, turn = rng.uniform(0.72, 1.0, n), rng.uniform(0, np.pi, n)
lift = rng.uniform(0.62, 1.0, n)
wob = [noise(N, SIZE, rng, lo, hi, 1.2) for lo, hi in ((0.7, 3.0), (0.7, 3.0), (0.16, 0.6), (0.16, 0.6))]

height, own, inner = np.zeros((N, N), F), np.full((N, N), -1, np.int32), np.zeros((N, N), F)
for i in np.argsort(rad):
    x, y = pos[i]
    r = rad[i]
    m = int(np.ceil(r * 1.5 / px))
    c, l = int(x / px), int(y / px)
    v, u = np.mgrid[-m:m + 1, -m:m + 1].astype(F) * px
    rows, cols = np.ix_(np.arange(l - m, l + m + 1) % N, np.arange(c - m, c + m + 1) % N)
    # The outline is ragged at the size of the shrub and of its tufts.
    u = u + 0.20 * r * wob[0][rows, cols] + 0.075 * wob[2][rows, cols]
    v = v + 0.20 * r * wob[1][rows, cols] + 0.075 * wob[3][rows, cols]
    a, b = u * np.cos(turn[i]) + v * np.sin(turn[i]), -u * np.sin(turn[i]) + v * np.cos(turn[i])
    q = np.sqrt(a * a + (b / squash[i]) ** 2) / r
    h = np.sqrt(np.clip(1 - q * q, 0, 1)) ** 0.8 * lift[i] * (0.45 + 0.62 * r)
    better = (q < 1) & (h > height[rows, cols])
    height[rows, cols] = np.where(better, h, height[rows, cols])
    own[rows, cols] = np.where(better, i, own[rows, cols])
    inner[rows, cols] = np.where(better, 1 - q, inner[rows, cols])
leafy = own >= 0
print('%d shrubs cover %.0f %%, %.0fs' % (n, 100 * leafy.mean(), time.time() - t0))

# Tufts: every shrub is a heap of small rounded sprays with holes between them.
tuft = jittered(SIZE, 0.34, rng, amount=0.9)
dd, _ = nearest(tuft, SIZE, N, 2, 0.05 * wob[2], 0.05 * wob[3])
spray = np.clip(1 - dd[..., 0] / 0.26, 0, 1)
split = np.clip((dd[..., 1] - dd[..., 0]) / 0.16, 0, 1)
leaf = noise(N, SIZE, rng, 0.04, 0.14, 0.6)
bare_i = rng.random(n) < 0.24                                                 # about one shrub in four has dropped its leaves
bare = np.where(leafy, bare_i[np.clip(own, 0, None)], False)
top = height + leafy * (0.20 * np.sqrt(spray) * (0.5 + 0.5 * split) + 0.030 * leaf) * smooth(0.0, 0.25, inner)
ground = 0.05 * noise(N, SIZE, rng, 1.0, 6.0, 1.4) + 0.016 * noise(N, SIZE, rng, 0.06, 0.4, 1.0)
# Straw in tussocks around the shrubs.
straw = smooth(0.1, 1.1, noise(N, SIZE, rng, 0.25, 1.1, 0.8) + 0.35 * thick)
top = np.where(leafy, np.maximum(top, ground + 0.03), ground + 0.10 * straw)

tone = noise(N, SIZE, rng, 1.0, 7.0, 1.2)
fine = noise(N, SIZE, rng, 0.05, 0.3, 0.9)
earth = mix(lin('#ab9b73'), lin('#bfae86'), smooth(-1.4, 1.4, tone + 0.7 * fine))
earth = mix(earth, lin('#a78757'), 0.45 * smooth(0.5, 1.6, noise(N, SIZE, rng, 0.8, 5.0, 1.3)))
earth = mix(earth, mix(lin('#8d7d4a'), lin('#b5a467'), smooth(-1.2, 1.2, fine)), 0.62 * straw)
greens = np.stack([lin(c) for c in ['#59602f', '#4c5530', '#666a40', '#6f7048', '#454d2b', '#5f6638', '#777650']])
browns = np.stack([lin(c) for c in ['#75664c', '#826f52', '#6b5a45', '#8c7b5c']])
paint = np.where(bare_i[:, None], browns[rng.integers(0, 4, n)], greens[rng.choice(7, n, p=[.22, .17, .16, .12, .12, .14, .07])]) * np.exp(rng.normal(0, 0.15, n))[:, None]
crown = paint[np.clip(own, 0, None)].astype(F)
crown = crown * (0.66 + 0.40 * np.sqrt(spray) + 0.30 * smooth(0.1, 0.8, inner) + 0.10 * leaf)[..., None]
crown = mix(crown, lin('#9a9362'), 0.22 * smooth(0.7, 1.8, leaf))                # tips bleached by the sun
# Through a leafless shrub one sees the ground.
crown = mix(crown, earth * 0.72, np.where(bare, 0.30 + 0.35 * smooth(0.2, 1.2, leaf), 0))
albedo = np.where(leafy[..., None], crown, earth)

ao = occlusion(top, px, 0.55, dirs=12, steps=7)
wide = blur(top, 0.9, SIZE)
ao = np.clip(ao / np.percentile(ao, 97), 0, 1) * (1 - 0.40 * np.clip((wide - top) / 0.9, 0, 1))
albedo = albedo * (0.70 + 0.30 * ao)[..., None]
albedo = level(albedo, SIZE, 4.0, 0.6)
rough = np.clip(np.where(leafy, 0.82, 0.94) + 0.02 * fine, 0.6, 0.98)
save_set('canopy_scrub', albedo, top, rough, ao, SIZE, 2048, strength=0.85, height_range=(-0.1, float(np.percentile(top, 99.8))), q=(80, 78, 80))
print('done %.0fs' % (time.time() - t0))
