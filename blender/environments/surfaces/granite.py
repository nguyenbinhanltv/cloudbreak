"""
Weathered granite of a tropical mountain, 8 m tile. The face is built from overlapping plates that broke along the joints
of the massif, then flaked, stained by iron and by black water streaks, and grown over with lichen.
Large joints belong to the geometry; the tile only has short, interrupted ones, so that no line repeats every 8 m.
"""
import time

import numpy as np

from lib import *

SIZE = 8.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(5150)
u, v = grid(N, SIZE)

wa, wb = noise(N, SIZE, rng, 1.0, 5.0, 1.6), noise(N, SIZE, rng, 1.0, 5.0, 1.6)
ma, mb = noise(N, SIZE, rng, 0.25, 1.2, 1.8), noise(N, SIZE, rng, 0.25, 1.2, 1.8)
fa, fb = noise(N, SIZE, rng, 0.04, 0.3, 1.9), noise(N, SIZE, rng, 0.04, 0.3, 1.9)

# ---- plates: convex slabs whose sides follow the joint directions, stacked like a depth buffer
JOINTS = np.radians([4, -9, 14, 78, 97, -72])


def plates(count, r0, r1, z_mean, z_dev, tilt, bevel, aspect):
    pos = jittered(SIZE, SIZE / np.sqrt(count), rng)
    rad = r0 + (r1 - r0) * rng.random(len(pos)) ** 1.3
    turn = JOINTS[rng.integers(0, len(JOINTS), len(pos))] + rng.normal(0, 0.07, len(pos))
    b = bevel * (0.5 + rng.random(len(pos)))
    return raster_stones(N, SIZE, pos, rad, rng, sides=5, reach=(0.62, 1.0), aspect=aspect, tilt=tilt,
                         z0=z_mean + rng.normal(0, z_dev, len(pos)), shoulder=b / rad, drop=0.9 * b / rad, power=2.0, turn=turn)


t1, o1, _ = plates(110, 0.60, 1.05, 0.0, 0.008, 0.011, 0.018, (0.6, 1.0))
t2, o2, _ = plates(260, 0.30, 0.62, -0.011, 0.010, 0.020, 0.018, (0.5, 1.0))
t3, o3, _ = plates(900, 0.10, 0.28, -0.026, 0.010, 0.045, 0.012, (0.5, 1.0))
face = np.maximum(np.maximum(t1, t2), np.maximum(t3, -0.045))
owner = np.where(face == t1, o1, np.where(face == t2, 200 + o2, np.where(face == t3, 600 + o3, 2047)))
du = 0.026 * ma + 0.0050 * fa + 0.05 * wa
dv = 0.026 * mb + 0.0050 * fb + 0.05 * wb
face = warp(face, du, dv, SIZE)
r, c = np.meshgrid(np.arange(N), np.arange(N), indexing='ij')
owner = owner[np.mod(np.round(r + dv / px).astype(int), N), np.mod(np.round(c + du / px).astype(int), N)]
# rain rounds what stands proud
soft = blur(face, 0.035, SIZE)
wearing = 0.25 + 0.55 * smooth(-1, 1.2, wa)
height = face - np.clip(face - soft, 0, 1) * wearing
height = height + 0.024 * noise(N, SIZE, rng, 0.8, 3.0, 1.8) + 0.004 * ma
print('plates %.0fs' % (time.time() - t0))

# ---- broken ground in patches, smooth sheets elsewhere
broken = smooth(0.5, 1.7, noise(N, SIZE, rng, 0.5, 2.4, 1.5) + 0.25 * ma)
mid = facets(N, SIZE, 0.20, rng, 0.17, stretch=1.4, du=0.012 * ma + 0.003 * fa, dv=0.012 * mb + 0.003 * fb)
small = facets(N, SIZE, 0.075, rng, 0.20, du=0.004 * fb, dv=0.004 * fa)
height += mid * (0.10 + 0.9 * broken) + small * (0.03 + 0.55 * broken ** 2)

# ---- open joints and hairlines, short and interrupted
d1, p1, _ = cracks(N, SIZE, rng, 3, (0.2, 0.4), [0.05, -0.12, 0.2, 1.45, 1.65, 1.85], 0.12, 0.09, 0.03)
d2, p2, _ = cracks(N, SIZE, rng, 26, (0.08, 0.28), [0.05, -0.2, 0.3, 1.3, 1.6, 1.9, 0.8], 0.22, 0.16, 0.03)
joint = np.clip(1 - np.abs(d1 + 0.002 * fa) / (0.004 + 0.008 * p1), 0, 1) * smooth(0.02, 0.35, p1)
hair = np.clip(1 - d2 / 0.0055, 0, 1) * smooth(0.02, 0.4, p2) * 0.8
height -= 0.018 * joint + 0.006 * hair + 0.005 * np.exp(-d1 / 0.02) * p1

grain = noise(N, SIZE, rng, 0.008, 0.018, 0.3)
pit = noise(N, SIZE, rng, 0.02, 0.16, 1.7)
height += 0.00055 * grain + 0.0016 * pit - 0.0022 * smooth(1.8, 2.9, noise(N, SIZE, rng, 0.014, 0.04, 0.6))
print('relief %.0fs' % (time.time() - t0))

# ---- water runs from ledges and joints
_, gv = slopes(blur(height, 0.015, SIZE), px)
ledge = smooth(0.12, 0.7, -gv)
under = smooth(0.12, 0.7, gv)
seep = (ledge + joint * 2) * smooth(0.2, 1.5, noise(N, SIZE, rng, 0.5, 2.2, 1.3)) + 0.0002
black = trickle(height, SIZE, rng, 9000, 6.0, seep, pull=0.40, jitter=0.09, smooth_m=0.05)
iron = trickle(height, SIZE, rng, 2600, 2.6, seep * smooth(0.5, 1.6, noise(N, SIZE, rng, 0.4, 2.0, 1.2)), pull=0.45, jitter=0.11, smooth_m=0.05)
black = np.clip(np.sqrt(np.clip(0.55 * blur_uv(black, 0.008, 0.10, SIZE) + 0.95 * blur_uv(black, 0.045, 0.40, SIZE), 0, 6)) * 1.0 - 0.10, 0, 1)
iron = np.clip(np.sqrt(np.clip(blur_uv(iron, 0.024, 0.12, SIZE), 0, 6)) * 0.62, 0, 1)
print('water %.0fs' % (time.time() - t0))

hollow = smooth(0.3, 2.4, -cavity(height, 0.06, SIZE))
ridge = smooth(0.6, 2.4, cavity(height, 0.035, SIZE))

# ---- colour
tone = noise(N, SIZE, rng, 0.35, 2.2, 1.4)
mott = noise(N, SIZE, rng, 0.05, 0.5, 1.4)
plate = (rng.random(2048).astype(F) - 0.5)[owner]
warmth = rng.random(2048).astype(F)[owner]
albedo = mix(lin('#6d6c69'), lin('#8b8883'), smooth(-1.7, 1.7, tone + 1.0 * plate))
albedo = mix(albedo, lin('#85786f'), 0.24 * smooth(0.45, 1.0, 0.6 * warmth + 0.25 * tone + 0.12 * mott + 0.2))
albedo = albedo * (1 + 0.07 * mott + 0.05 * pit)[..., None]
bio = noise(N, SIZE, rng, 0.008, 0.016, 0.0)
felds = noise(N, SIZE, rng, 0.009, 0.022, 0.0)
albedo = mix(albedo, lin('#b1a596'), smooth(0.6, 1.9, felds) * 0.62)
albedo = mix(albedo, lin('#4a4743'), smooth(0.7, 1.9, bio) * 0.72)
film = smooth(-0.8, 1.5, noise(N, SIZE, rng, 0.2, 1.6, 1.5) + 0.4 * hollow)
albedo = mix(albedo, albedo * lin('#87857c') * 2.7, 0.55 * film)
albedo = mix(albedo, lin('#aaa396'), 0.34 * ridge * (0.4 + 0.6 * broken))
rust = np.clip(0.8 * iron + 0.5 * np.exp(-d1 / 0.05) * p1 * smooth(-0.6, 1.0, mott + tone) + 0.14 * hollow + 0.25 * under * smooth(0, 1.2, tone), 0, 1)
albedo = mix(albedo, mix(lin('#7b5e43'), lin('#5f4734'), smooth(-1, 1.5, mott)), 0.34 * rust)
lichen, lt, le = spots(N, SIZE, rng, 520, 0.014, 0.075)
patch = smooth(-0.1, 1.2, noise(N, SIZE, rng, 0.4, 2.2, 1.3)) * (1 - 0.8 * black)
lc = np.where((lt > 0.62)[..., None], lin('#a3a593'), np.where((lt > 0.25)[..., None], lin('#868b76'), lin('#5b5d55')))
albedo = mix(albedo, lc * (0.92 + 0.08 * bio)[..., None], np.clip(lichen * patch * (0.55 + 0.35 * smooth(0.4, 0.95, le)), 0, 1) * 0.55)
ink = np.clip(0.40 * black * (0.8 + 0.2 * mott) + 0.16 * hollow * film, 0, 1)
albedo = mix(albedo, lin('#262624'), 0.90 * ink)
green = np.clip(0.9 * ledge * smooth(-0.8, 0.9, mott) + 0.5 * hollow * smooth(0.0, 1.4, tone + mott), 0, 1)
albedo = mix(albedo, mix(lin('#383f22'), lin('#55583a'), smooth(-1, 1.6, bio + mott)), 0.58 * green)
albedo = mix(albedo, lin('#1b1916'), np.clip(joint * 0.4 + hair * 0.2, 0, 0.5))
ao = occlusion(height, px, 0.16, dirs=12, steps=8, strength=1.0)
ao = np.clip(ao / np.percentile(ao, 95), 0, 1)
albedo = albedo * (0.80 + 0.20 * ao)[..., None]
albedo = level(albedo, SIZE, 0.30, 0.90)
albedo = match_mean(albedo, '#696863')
rough = 0.86 - 0.04 * ridge - 0.24 * ink + 0.06 * green + 0.05 * hollow + 0.025 * bio
rough = np.clip(rough, 0.42, 0.98)
print('shaded %.0fs' % (time.time() - t0))
save_set('granite', albedo, height, rough, ao, SIZE, 2048, strength=1.0, q=(74, 72, 60))
print('done %.0fs' % (time.time() - t0))
