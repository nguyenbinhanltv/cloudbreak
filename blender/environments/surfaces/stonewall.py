"""Mortared rubble retaining wall, 4 m tile. Granite stones of 20-45 cm fitted by relaxation, smaller ones wedged between."""
import time

import numpy as np

from lib import *

SIZE = 4.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(77)
SIDES = 8

# ---- lay the stones: each one is a polygon with its own proportions; they push each other into place
big, r_big = scatter(rng, SIZE, [(64, 0.17, 0.215), (60, 0.115, 0.155), (120, 0.048, 0.078)], spacing=0.86, rounds=40)
count = len(big)
wide = np.where(r_big > 0.1, 1.05 + 0.55 * rng.random(count), 0.8 + 0.8 * rng.random(count))
a = r_big * np.sqrt(wide)
b = r_big / np.sqrt(wide)
lean = rng.normal(0, 0.16, count)
theta = 2 * np.pi * (np.arange(SIDES) + 0.5 + (rng.random((count, SIDES)) - 0.5) * 0.9) / SIDES
wob = 0.86 + 0.24 * rng.random((count, SIDES))
pos = big.copy()


def gauge(n, du=0.0, dv=0.0, k=9):
    """Smallest and second smallest polygon norm at each texel, and who owns the smallest."""
    u, v = grid(n, SIZE)
    u, v = u + du, v + dv
    _, near = nearest(pos, SIZE, n, k, du if np.ndim(du) else None, dv if np.ndim(dv) else None)
    p = 4.0
    ca, sa = np.cos(lean), np.sin(lean)
    ct, st = np.cos(theta), np.sin(theta)
    support = 1 / ((np.abs(ct) / a[:, None]) ** p + (np.abs(st) / b[:, None]) ** p) ** (1 / p) * wob
    nx, ny = (ct / support).astype(F), (st / support).astype(F)
    g1 = np.full((n, n), 1e9, F)
    g2 = np.full((n, n), 1e9, F)
    who = np.zeros((n, n), np.int32)
    for j in range(k):
        c = near[..., j]
        x = wrapped(u - pos[c, 0].astype(F), SIZE)
        y = wrapped(v - pos[c, 1].astype(F), SIZE)
        lx = x * ca[c].astype(F) + y * sa[c].astype(F)
        ly = -x * sa[c].astype(F) + y * ca[c].astype(F)
        g = np.full((n, n), -1e9, F)
        for s in range(SIDES):
            np.maximum(g, lx * nx[c, s] + ly * ny[c, s], out=g)
        closer = g < g1
        g2 = np.where(closer, g1, np.minimum(g2, g))
        who = np.where(closer, c, who)
        g1 = np.where(closer, g, g1)
    return g1, g2, who


m = 320
for it in range(26):
    g1, g2, who = gauge(m)
    u, v = grid(m, SIZE)
    x = wrapped(u - pos[who, 0], SIZE)
    y = wrapped(v - pos[who, 1], SIZE)
    area = np.bincount(who.ravel(), minlength=count) + 1e-6
    mx = np.bincount(who.ravel(), x.ravel(), count) / area
    my = np.bincount(who.ravel(), y.ravel(), count) / area
    pos = np.mod(pos + np.stack([mx, my], 1) * 0.75, SIZE)
    ca, sa = np.cos(lean)[who], np.sin(lean)[who]
    lx, ly = x * ca + y * sa, -x * sa + y * ca
    sx = np.sqrt(np.bincount(who.ravel(), (lx * lx).ravel(), count) / area) * 1.72
    sy = np.sqrt(np.bincount(who.ravel(), (ly * ly).ravel(), count) / area) * 1.72
    f = 0.32
    a, b = np.clip(a + (sx - a) * f, 0.03, 0.27), np.clip(b + (sy - b) * f, 0.028, 0.2)
print('laid %d stones %.0fs' % (count, time.time() - t0))

w1, w2 = noise(N, SIZE, rng, 0.02, 0.16, 1.3), noise(N, SIZE, rng, 0.02, 0.16, 1.3)
g1, g2, who = gauge(N, 0.0045 * w1, 0.0045 * w2)
joint = 0.011 + 0.008 * smooth(-0.6, 1.6, noise(N, SIZE, rng, 0.15, 0.8, 1.2))
mask = g1 < 1.10 + 0.04 * w1
border = np.zeros((N, N), bool)
for ax in (0, 1):
    border |= who != np.roll(who, 1, ax)
mask &= ~border
d_in = region_distance(mask, SIZE, 0.3)
mask = d_in > joint
sd = rounded(mask, SIZE, 0.022, 0.3)
sd = blur(sd, 0.0016, SIZE)
print('joints %.0fs' % (time.time() - t0))

# ---- stone faces: broken along a few planes, rounded by handling and rain
u, v = grid(N, SIZE)
x = wrapped(u - pos[who, 0].astype(F), SIZE)
y = wrapped(v - pos[who, 1].astype(F), SIZE)
size_of = np.sqrt(a * b).astype(F)
tilt = rng.normal(0, 0.055, (count, 2)).astype(F)
proud = rng.normal(0, 0.009, count).astype(F) - 0.012 * (size_of < 0.09)
shift = rng.random((count, 2)).astype(F) * SIZE
R = np.clip(0.30 * size_of, 0.018, 0.055)[who] * (1 + 0.25 * w1)
swell = np.clip(sd / R, 0, 1)
body = proud[who] + tilt[who, 0] * x + tilt[who, 1] * y - 0.040 * (1 - swell) ** 2.1 * (size_of[who] / 0.16) ** 0.5
planes = facets(N, SIZE, 0.15, rng, 0.17, 5, du=0.008 * w2, dv=0.008 * w1)
chips = facets(N, SIZE, 0.05, rng, 0.22, 5, du=0.004 * w1, dv=0.004 * w2)
rough_face = noise(N, SIZE, rng, 0.008, 0.09, 1.7)
grain = noise(N, SIZE, rng, 0.004, 0.009, 0.3)
stone_h = body + 0.9 * planes + 0.5 * chips * (0.25 + 0.75 * (1 - swell)) + 0.0011 * rough_face + 0.00016 * grain

# ---- mortar, partly washed out
deep = smooth(-0.3, 1.5, noise(N, SIZE, rng, 0.12, 0.7, 1.3))
lumps = noise(N, SIZE, rng, 0.02, 0.12, 1.7)
sandy = noise(N, SIZE, rng, 0.004, 0.010, 0.3)
mortar = -0.032 - 0.020 * deep + 0.0034 * lumps + 0.00028 * sandy + 0.010 * np.exp(-np.clip(-sd, 0, 1) / 0.012)
is_stone = smooth(-0.0018, 0.0022, sd)
height = np.where(is_stone > 0, np.maximum(stone_h, mortar), mortar)
height = mortar + (height - mortar) * is_stone

# ---- water: from the joints, down over the stones
src = (1 - is_stone) * smooth(0.0, 1.2, noise(N, SIZE, rng, 0.3, 1.2, 1.2)) + 0.002
wet = trickle(height, SIZE, rng, 2600, 1.4, src, pull=1.6)
wet = np.clip(np.sqrt(np.clip(wet, 0, 4)) * 0.6, 0, 1)

# ---- moss likes joints, ledges that face the sky, and the wet
_, gv = slopes(blur(height, 0.006, SIZE), px)
ledge = smooth(0.15, 0.9, -gv)
hollow = smooth(0.2, 2.2, -cavity(height, 0.035, SIZE))
taste = noise(N, SIZE, rng, 0.05, 0.5, 1.4)
tuft = noise(N, SIZE, rng, 0.006, 0.03, 1.2)
moss = smooth(0.46, 0.80, 0.42 * hollow + 0.40 * ledge + 0.16 * taste + 0.20 * wet + 0.05 * tuft + 0.14 * (1 - is_stone))
height = height + moss * (0.0050 + 0.0010 * tuft)

# ---- colour
PALETTE = ['#7f7b72', '#777268', '#7e7567', '#6f6c65', '#868074', '#746d61', '#837a6e', '#686560']
base = np.stack([lin(c) for c in PALETTE])[rng.integers(0, len(PALETTE), count)] * (0.78 + 0.40 * rng.random((count, 1))).astype(F)
stone_c = base[who]
mineral = noise(N, SIZE, rng, 0.004, 0.008, 0.0)
cloud = noise(N, SIZE, rng, 0.03, 0.35, 1.2)
stone_c = stone_c * (1 + 0.10 * mineral + 0.07 * cloud)[..., None]
rust = smooth(0.5, 1.9, noise(N, SIZE, rng, 0.06, 0.5, 1.3) + 0.6 * (1 - swell))
stone_c = mix(stone_c, lin('#6f5a42'), 0.34 * rust)
fresh = smooth(1.1, 2.2, -planes / (planes.std() + 1e-9) * 0.7 + 0.6 * cloud)
stone_c = mix(stone_c, lin('#a19a8d'), 0.28 * fresh)
mort_c = lin('#77736a') * (1 + 0.10 * sandy + 0.10 * lumps)[..., None]
mort_c = mix(mort_c, lin('#3f3d33'), smooth(-0.4, 1.3, -lumps * 0.4 + 1.6 * deep - 0.5)[..., None] * 0.75)
albedo = mix(mort_c, stone_c, is_stone)
lichen, lt, _ = spots(N, SIZE, rng, 150, 0.010, 0.042)
lichen = lichen * is_stone * smooth(0.0, 0.7, noise(N, SIZE, rng, 0.3, 1.2, 1.2)) * (0.65 + 0.2 * mineral)
albedo = mix(albedo, np.where(lt[..., None] > 0.5, lin('#a3a693'), lin('#8f9678')), np.clip(lichen, 0, 1) * 0.55)
stain = np.clip(0.75 * wet + 0.5 * smooth(0.3, 1.8, noise(N, SIZE, rng, 0.05, 0.5, 1.3, aniso=5, angle=np.pi / 2)), 0, 1)
albedo = mix(albedo, albedo * lin('#6b6a62') * 2.6, 0.62 * stain)
albedo = mix(albedo, lin('#2c2d20'), np.clip(0.60 * hollow * (1 - is_stone), 0, 1) * 0.8)
moss_c = mix(mix(lin('#262c14'), lin('#454d25'), smooth(-1.2, 1.5, tuft)), lin('#626434'), smooth(0.6, 2.2, tuft + 0.5 * taste) * 0.55)
albedo = mix(albedo, moss_c, moss * 0.94)
ao = occlusion(height, px, 0.07, dirs=12, steps=7, strength=1.0)
ao = np.clip(ao / np.percentile(ao, 96), 0, 1)
albedo = albedo * (0.80 + 0.20 * ao)[..., None]
albedo = level(albedo, SIZE, 0.55, 0.55)
albedo = match_mean(albedo, '#686660')
rough = 0.86 - 0.05 * fresh + 0.08 * (1 - is_stone) + 0.09 * moss - 0.26 * np.clip(0.55 * wet, 0, 1) + 0.02 * mineral
rough = np.clip(rough, 0.35, 0.98)
print('shaded %.0fs' % (time.time() - t0))
save_set('stonewall', albedo, height, rough, ao, SIZE, 2048, strength=0.92, height_range=(-0.055, 0.03), q=(82, 80, 74))
print('done %.0fs' % (time.time() - t0))
