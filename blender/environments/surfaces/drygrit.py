"""Dry ground of a granite coast, 5 m tile: coarse yellow sand and gravel of rotted granite, a few honey-coloured stones, twigs and bits of straw,
washed bare in shallow runs. Nothing green."""
import time

import numpy as np

from lib import *

SIZE = 5.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(3104)
wa, wb = noise(N, SIZE, rng, 0.4, 2.4, 1.6), noise(N, SIZE, rng, 0.3, 2.4, 1.6)
fa, fb = noise(N, SIZE, rng, 0.02, 0.25, 1.6), noise(N, SIZE, rng, 0.02, 0.25, 1.6)
height = 0.016 * wa + 0.004 * fa

# ---- runs of the last rain, months ago: fine sand in them, the gravel stands beside them
rill = trickle(height, SIZE, rng, 420, 3.0, None, pull=2.0, jitter=0.4, smooth_m=0.06)
rill = np.clip(np.sqrt(np.clip(blur_uv(rill, 0.03, 0.05, SIZE), 0, 6)) * 0.55, 0, 1)
height -= 0.008 * rill
fine = np.clip(smooth(0.1, 1.5, noise(N, SIZE, rng, 0.25, 1.8, 1.4)) * 0.85 + 0.7 * rill, 0, 1)

# ---- gravel: crystals and chips, thick where the wind has blown the sand out
pos, rad = scatter(rng, SIZE, [(260, 0.020, 0.040), (3200, 0.010, 0.020), (15000, 0.0055, 0.010), (30000, 0.0036, 0.0055)], spacing=0.86, rounds=8)
top, own, inner = raster_stones(N, SIZE, pos, rad, rng, sides=7, reach=(0.66, 1.0), aspect=(0.6, 1.0), z0=rng.normal(-0.15, 0.30, len(pos)) * rad,
                                tilt=0.22, shoulder=0.36, drop=0.70, dome=0.16)
grain = noise(N, SIZE, rng, 0.006, 0.018, 0.5)
bed = -0.002 + 0.0011 * grain + 0.009 * fine
k = 0.0025
d = np.clip(0.5 + 0.5 * (top - bed) / k, 0, 1) * (own >= 0)
height += np.where(own >= 0, bed + (np.maximum(top, -0.04) - bed) * d + k * d * (1 - d) * 0.5, bed)

# ---- stones of honey granite, half sunk
sp, sr = scatter(rng, SIZE, [(9, 0.075, 0.13), (46, 0.035, 0.075), (260, 0.016, 0.035)], spacing=1.25, rounds=12)
st, so, si = raster_stones(N, SIZE, sp, sr, rng, sides=8, reach=(0.72, 1.0), aspect=(0.62, 1.0), z0=rng.normal(0.24, 0.20, len(sp)) * sr, tilt=0.16, shoulder=0.44, drop=0.72, dome=0.22)
rock = np.where(so >= 0, blur(height, 0.05, SIZE) + st, -1) + 0.0010 * grain * (so >= 0)
d2 = np.clip(0.5 + 0.5 * (rock - height) / 0.003, 0, 1) * (so >= 0)
height = np.where(so >= 0, height + (np.maximum(rock, -0.2) - height) * d2, height)
stone = smooth(0.35, 0.95, d2)

# ---- twigs, thorns and blades of straw
def strewn(count, long, wide, high, seed):
    """Short sticks lying about: distance fields of random segments on the torus."""
    r = np.random.default_rng(seed)
    out, tone = np.zeros((N, N), F), np.zeros((N, N), F)
    for _ in range(count):
        x, y, a, l = r.random() * SIZE, r.random() * SIZE, r.random() * np.pi, r.uniform(*long)
        w, bend, t = r.uniform(*wide), r.normal(0, 0.12) * l, r.random()
        m = int(np.ceil((l / 2 + 0.01) / px))
        i, j = int(x / px), int(y / px)
        v, u = np.mgrid[-m:m + 1, -m:m + 1].astype(F) * px
        p, q = u * np.cos(a) + v * np.sin(a), -u * np.sin(a) + v * np.cos(a)
        q = q - bend * ((2 * p / l) ** 2 - 1)
        s = np.clip(1 - np.abs(q) / w, 0, 1) * (np.abs(p) < l / 2)
        rows, cols = np.ix_((np.arange(j - m, j + m + 1)) % N, (np.arange(i - m, i + m + 1)) % N)
        better = s > out[rows, cols]
        out[rows, cols] = np.where(better, s, out[rows, cols])
        tone[rows, cols] = np.where(better, t, tone[rows, cols])
    return np.sqrt(out) * high, smooth(0.05, 0.4, out), tone

twig, twig_is, twig_tone = strewn(230, (0.05, 0.26), (0.0022, 0.0042), 0.004, 5)
straw, straw_is, straw_tone = strewn(1500, (0.04, 0.16), (0.0016, 0.0026), 0.0018, 6)
keep = 1 - stone
height += (twig + straw * (1 - twig_is)) * keep
print('relief %.0fs' % (time.time() - t0))

hollow = smooth(0.2, 2.2, -cavity(height, 0.03, SIZE))
ridge = smooth(0.4, 2.2, cavity(height, 0.02, SIZE))
tone, mott = noise(N, SIZE, rng, 0.4, 2.2, 1.4), noise(N, SIZE, rng, 0.03, 0.4, 1.3)
albedo = mix(lin('#a8976f'), lin('#c3b48e'), smooth(-1.5, 1.6, 0.6 * tone + 0.6 * mott))
albedo = mix(albedo, lin('#b48f5f'), 0.42 * smooth(0.5, 1.8, noise(N, SIZE, rng, 0.25, 1.6, 1.3)))      # rust that bleeds out of the rock
albedo = mix(albedo, lin('#8f8266'), 0.36 * smooth(0.6, 1.8, noise(N, SIZE, rng, 0.2, 1.4, 1.3)))      # dead lichen, dust
albedo = mix(albedo, lin('#cbbd99'), 0.50 * fine * (1 - d))
kinds = np.stack([lin(c) for c in ['#c9bda2', '#b08f66', '#8f7f69', '#d8cfbb', '#6f675c', '#a5784f']])
pick = rng.choice(6, len(pos), p=[.30, .23, .17, .13, .08, .09])
gc = kinds[pick][np.clip(own, 0, None)] * (1 + 0.18 * (rng.random(len(pos)).astype(F)[np.clip(own, 0, None)] - 0.5))[..., None]
albedo = mix(albedo, gc, 0.72 * d)
albedo = albedo * (1 + 0.07 * grain)[..., None]
albedo = mix(albedo, lin('#6b5a41'), 0.42 * hollow)
albedo = mix(albedo, lin('#d3c7a8'), 0.22 * ridge)
sc = np.stack([lin(c) for c in ['#c2a27a', '#a98862', '#b9ab93', '#94836c']])[rng.choice(4, len(sp), p=[.36, .28, .22, .14])][np.clip(so, 0, None)]
speck = smooth(1.1, 2.0, noise(N, SIZE, rng, 0.005, 0.014, 0.2))
sc = sc * (1 + 0.10 * grain + 0.07 * fb - 0.34 * speck)[..., None]
sc = mix(sc, albedo, 0.55 * smooth(0.7, 0.05, si))
albedo = mix(albedo, sc, stone)
albedo = mix(albedo, mix(lin('#5e4c39'), lin('#9a8a72'), twig_tone), twig_is * keep * 0.9)
albedo = mix(albedo, mix(lin('#b79c5c'), lin('#e0cf98'), straw_tone), straw_is * keep * (1 - twig_is) * 0.75)
ao = occlusion(height, px, 0.05, dirs=12, steps=7)
ao = np.clip(ao / np.percentile(ao, 95), 0, 1)
albedo = albedo * (0.78 + 0.22 * ao)[..., None]
albedo = level(albedo, SIZE, 0.5, 0.75)
albedo = match_mean(albedo, '#b0a07a')
rough = np.clip(0.93 - 0.08 * stone + 0.02 * grain, 0.6, 0.98)
save_set('drygrit', albedo, height, rough, ao, SIZE, 2048, strength=1.0, q=(78, 76, 66))
print('done %.0fs' % (time.time() - t0))
