"""Old mountain-road asphalt, 4 m tile: crushed stones of 3-14 mm rolled into dark binder, polished by traffic."""
import sys
import time

import numpy as np

from lib import *

SIZE = 4.0
N = 4096
n = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(4021)

# ---- where the stones lie: bigger ones first, smaller ones into the gaps
CLASSES = [(42000, 0.0060, 0.0086), (60000, 0.0046, 0.0060), (60000, 0.0034, 0.0046), (50000, 0.0025, 0.0034), (40000, 0.0018, 0.0025)]
pos, rad = scatter(rng, SIZE, CLASSES, spacing=0.70, rounds=9)
count = len(pos)
print('stones', count, 'cover %.2f' % (np.pi * (rad ** 2).sum() / SIZE ** 2), '%.0fs' % (time.time() - t0))

# ---- slow fields. All of them stay weak: the tile must not show from above.
patchy = noise(N, SIZE, rng, 0.12, 0.7, 1.4)          # rich and lean binder
fine = noise(N, SIZE, rng, 0.0022, 0.012, 0.5)        # sand in the binder
rake = noise(N, SIZE, rng, 0.012, 0.05, 0.6, aniso=60, angle=np.pi / 2)   # drag marks of the paver along the road
ravel = noise(N, SIZE, rng, 0.05, 0.35, 1.2)
MM = 0.001
binder = -0.72 * MM + 0.10 * MM * patchy + 0.12 * MM * fine + 0.08 * MM * rake


def sample(field, p):
    c = (np.mod(p[:, 0], SIZE) / px).astype(int) % N
    r = (np.mod(p[:, 1], SIZE) / px).astype(int) % N
    return field[r, c]


# ---- per-stone properties
z0 = rng.normal(0, 0.30, count) * MM + 0.02 * MM
tilt = rng.normal(0, 0.075, (count, 2))
phase = rng.random(count) * 2 * np.pi
aspect = 0.66 + 0.34 * rng.random(count)
lost = (rad > 0.0026) & (rng.random(count) < 0.055 * smooth(0.35, 1.9, sample(ravel, pos)) + 0.004)
SIDES = 6
theta = 2 * np.pi * (np.arange(SIDES) + rng.random((count, SIDES)) * 0.85) / SIDES
reach = 0.68 + 0.36 * rng.random((count, SIDES))

top = np.full(N * N, -1.0, F)          # stone surface height, -1 = none
owner = np.full(N * N, -1, np.int32)
edge = np.zeros(N * N, F)              # 0 at the rim of a stone, 1 in the middle
hole = np.zeros(N * N, F)

order = np.argsort(rad)
for chunk in np.array_split(order, 60):
    r = rad[chunk]
    w = int(np.ceil(1.12 * r.max() / px)) * 2 + 1
    o = (np.arange(w) - w // 2)
    cx, cy = pos[chunk, 0] / px, pos[chunk, 1] / px
    ix, iy = np.floor(cx).astype(int), np.floor(cy).astype(int)
    dx = (ix[:, None, None] + o[None, None, :] + 0.5 - cx[:, None, None]) * px
    dy = (iy[:, None, None] + o[None, :, None] + 0.5 - cy[:, None, None]) * px
    ca, sa = np.cos(phase[chunk])[:, None, None], np.sin(phase[chunk])[:, None, None]
    lx = (dx * ca + dy * sa) / r[:, None, None]
    ly = (-dx * sa + dy * ca) / (r * aspect[chunk])[:, None, None]
    sd = np.full(lx.shape, -9.0)
    for k in range(SIDES):
        a = theta[chunk, k][:, None, None]
        np.maximum(sd, lx * np.cos(a) + ly * np.sin(a) - reach[chunk, k][:, None, None], out=sd)
    inner = np.clip(-sd / 0.42, 0, 1)                       # 0 rim .. 1 plateau
    bevel = (1 - inner) ** 2.2 * 0.42 * r[:, None, None]
    z = z0[chunk][:, None, None] + tilt[chunk, 0][:, None, None] * dx + tilt[chunk, 1][:, None, None] * dy - bevel
    inside = sd < 0
    flat = ((iy[:, None, None] + o[None, :, None]) % N) * N + ((ix[:, None, None] + o[None, None, :]) % N)
    flat = np.broadcast_to(flat, sd.shape)
    gone = np.broadcast_to(lost[chunk][:, None, None], sd.shape)
    m = inside & ~gone
    f, zz = flat[m], z[m].astype(F)
    better = zz > top[f]
    f = f[better]
    top[f] = zz[better]
    owner[f] = np.broadcast_to(chunk[:, None, None], sd.shape)[m][better]
    edge[f] = inner[m][better]
    m = inside & gone
    hole[flat[m]] = np.maximum(hole[flat[m]], inner[m])
top, owner, edge, hole = (a.reshape(N, N) for a in (top, owner, edge, hole))
print('raster %.0fs' % (time.time() - t0))

# ---- traffic planes the tallest stones down to one level
wear = 0.24 * MM + 0.05 * MM * patchy
top = np.where(owner >= 0, np.minimum(top, wear + (top - wear) * 0.18), -1)
grain = noise(N, SIZE, rng, 0.002, 0.006, 0.2)
k = 0.10 * MM
height = binder - (1.7 * MM) * smooth(0.0, 0.7, hole) * (0.8 + 0.2 * fine)
d = np.clip(0.5 + 0.5 * (top - height) / k, 0, 1)            # binder creeps up the stones
height = height + (top - height) * d + k * d * (1 - d) * 0.5
bare = smooth(0.02 * MM, 0.42 * MM, top - binder)             # how clean the top of each stone is
stone = d * (owner >= 0)
height += 0.030 * MM * grain * stone

# ---- colour
PALETTE = [('#878580', .22), ('#787671', .28), ('#6c6b69', .22), ('#5a5a5b', .14), ('#7d7264', .08), ('#83756c', .04), ('#9a968c', .02)]
kinds = rng.choice(len(PALETTE), count, p=np.array([p for _, p in PALETTE]) / sum(p for _, p in PALETTE))
tint = np.stack([lin(c) for c, _ in PALETTE])[kinds] * (0.82 + 0.36 * rng.random((count, 1))).astype(F)
film = np.clip(rng.normal(0.22, 0.22, count) + 0.55 * smooth(0.0042, 0.0018, rad), 0, 0.9).astype(F)     # binder still stuck on the stone
body = tint[np.clip(owner, 0, None)]
tar = lin('#474543') * (1 + 0.14 * fine + 0.03 * patchy)[..., None]
dust = lin('#7c766a')
low = smooth(-0.2 * MM, -1.1 * MM, height)
tar = mix(tar, dust, np.clip(0.16 + 0.05 * noise(N, SIZE, rng, 0.03, 0.2, 1.0), 0, 0.5) * (1 - low))
tar = tar * (1 - 0.5 * smooth(0.1, 0.7, hole))[..., None]
cover = stone * np.clip(bare * (1 - film[np.clip(owner, 0, None)]) + 0.18 * edge, 0, 1) * smooth(0.0, 0.35, edge)
speck = noise(N, SIZE, rng, 0.002, 0.004, 0.0)
albedo = mix(tar, body * (1 + 0.15 * speck)[..., None], cover)
# sand grains in the binder
sand = smooth(1.5, 2.6, noise(N, SIZE, rng, 0.0025, 0.0045, 0.0)) * (1 - cover)
albedo = mix(albedo, lin('#918a7c'), sand * 0.35)
albedo = albedo * (1 + 0.035 * noise(N, SIZE, rng, 0.04, 0.3, 1.0) + 0.03 * rake)[..., None]
albedo = level(albedo, SIZE, 0.10, 0.75)
albedo = match_mean(albedo, '#6b6a67')

rough = 0.90 - 0.24 * cover * smooth(0.3, 0.9, edge) - 0.05 * film[np.clip(owner, 0, None)] * stone + 0.05 * hole
rough = np.clip(rough + 0.02 * fine, 0.45, 0.98)
ao = np.clip(occlusion(height, px, 0.008, dirs=8, steps=5, strength=1.15), 0, 1)
ao = np.clip(ao / np.percentile(ao, 97), 0, 1) ** 1.25
print('shaded %.0fs' % (time.time() - t0))
save_set('asphalt', albedo, height, rough, ao, SIZE, n, strength=0.85, height_range=(-1.25 * MM, 0.42 * MM), q=(80, 80, 62))
print('done %.0fs' % (time.time() - t0))
