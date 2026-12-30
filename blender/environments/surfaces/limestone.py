"""
Karst limestone of the northern plateau, 8 m tile: cold blue-grey faces broken along joints and beds, carved by rain into
runnels with sharp edges between them, pale scars where pieces fell off, black streaks of algae below the ledges.
Every plate has its own runnels, so none of them runs on from tile to tile.
"""
import time

import numpy as np

from lib import *

SIZE = 8.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(1957)
u, v = grid(N, SIZE)

wa, wb = noise(N, SIZE, rng, 1.0, 5.0, 1.6), noise(N, SIZE, rng, 1.0, 5.0, 1.6)
ma, mb = noise(N, SIZE, rng, 0.25, 1.2, 1.8), noise(N, SIZE, rng, 0.25, 1.2, 1.8)
fa, fb = noise(N, SIZE, rng, 0.04, 0.3, 1.9), noise(N, SIZE, rng, 0.04, 0.3, 1.9)

# ---- plates between steep joints and nearly level beds, with crisp edges
JOINTS = np.radians([86, 94, 79, 101, 90, 3, -4])


def plates(count, r0, r1, z_mean, z_dev, tilt, bevel, aspect):
    pos = jittered(SIZE, SIZE / np.sqrt(count), rng)
    rad = r0 + (r1 - r0) * rng.random(len(pos)) ** 1.3
    turn = JOINTS[rng.integers(0, len(JOINTS), len(pos))] + rng.normal(0, 0.06, len(pos))
    b = bevel * (0.4 + rng.random(len(pos)))
    return raster_stones(N, SIZE, pos, rad, rng, sides=6, reach=(0.60, 1.0), aspect=aspect, tilt=tilt,
                         z0=z_mean + rng.normal(0, z_dev, len(pos)), shoulder=b / rad, drop=1.3 * b / rad, power=1.4, turn=turn)


t1, o1, _ = plates(90, 0.60, 1.10, 0.0, 0.016, 0.030, 0.014, (0.45, 0.8))
t2, o2, _ = plates(300, 0.28, 0.62, -0.020, 0.016, 0.050, 0.012, (0.4, 0.8))
t3, o3, _ = plates(1000, 0.09, 0.26, -0.045, 0.014, 0.090, 0.010, (0.4, 0.9))
face = np.maximum(np.maximum(t1, t2), np.maximum(t3, -0.075))
owner = np.where(face == t1, o1, np.where(face == t2, 200 + o2, np.where(face == t3, 700 + o3, 2047)))
du = 0.030 * ma + 0.0060 * fa + 0.05 * wa
dv = 0.030 * mb + 0.0060 * fb + 0.05 * wb
face = warp(face, du, dv, SIZE)
r, c = np.meshgrid(np.arange(N), np.arange(N), indexing='ij')
owner = owner[np.mod(np.round(r + dv / px).astype(int), N), np.mod(np.round(c + du / px).astype(int), N)]
height = face + 0.040 * noise(N, SIZE, rng, 0.9, 3.0, 1.8) + 0.006 * ma
print('plates %.0fs' % (time.time() - t0))


# ---- runnels: rounded troughs side by side with a sharp crest between them
def runnels(width, spread, wander, seed):
    """Depth below the crests, 0..1, and how far down the trough (0 crest, 1 bottom)."""
    r = np.random.default_rng(seed)
    count = int(SIZE / width)
    x = np.sort((np.arange(count) + 0.5 + (r.random(count) - 0.5) * spread) / count * SIZE)
    x = np.concatenate([[x[-1] - SIZE], x, [x[0] + SIZE]])
    shift = r.random(2048).astype(F)[owner] * SIZE
    q = np.mod(u + wander + shift, SIZE)
    i = np.clip(np.searchsorted(x, q.ravel()) - 1, 0, len(x) - 2).reshape(N, N)
    a, b = x[i], x[i + 1]
    m = np.clip((q - a) / (b - a), 0, 1)
    p = 1 - (2 * m - 1) ** 2
    return (p * (b - a) / width).astype(F), p.astype(F)


lean = 0.10 * noise(N, SIZE, rng, 0.8, 4.0, 1.7, aniso=2.5, angle=np.pi / 2) + 0.012 * noise(N, SIZE, rng, 0.12, 0.7, 1.7, aniso=3, angle=np.pi / 2)
g1, p1 = runnels(0.105, 0.95, lean, 3)
g2, p2 = runnels(0.042, 0.95, lean * 0.8 + 0.004 * fa, 4)
own = rng.random(2048).astype(F)
patch = smooth(-0.9, 0.5, noise(N, SIZE, rng, 0.5, 2.6, 1.5, aniso=1.6, angle=np.pi / 2) + 1.8 * (own[owner] - 0.5))
scar = smooth(0.80, 0.92, rng.random(2048).astype(F)[owner] + 0.05 * fb) * smooth(-0.2, 0.5, ma + 0.8)      # broken off lately: no runnels yet
carved = patch * (1 - scar)
fine = smooth(-0.3, 1.0, mb) * carved
height -= 0.026 * g1 * carved * (0.65 + 0.35 * smooth(-1, 1, mb)) + 0.008 * g2 * fine
# what is not carved is chipped
mid = facets(N, SIZE, 0.22, rng, 0.26, stretch=0.7, du=0.012 * ma + 0.003 * fa, dv=0.012 * mb + 0.003 * fb)
small = facets(N, SIZE, 0.07, rng, 0.28, du=0.004 * fb, dv=0.004 * fa)
height += mid * (0.35 + 0.65 * (1 - carved)) + small * (0.10 + 0.45 * (1 - carved))

# ---- open joints, solution pits
d1, w1, _ = cracks(N, SIZE, rng, 9, (0.25, 0.8), [1.45, 1.57, 1.70, 0.05], 0.10, 0.10, 0.03)
d2, w2, _ = cracks(N, SIZE, rng, 60, (0.08, 0.35), [1.4, 1.6, 1.8, 0.1, -0.1, 0.8], 0.25, 0.18, 0.03)
joint = np.clip(1 - np.abs(d1 + 0.003 * fa) / (0.006 + 0.012 * w1), 0, 1) * smooth(0.02, 0.35, w1)
hair = np.clip(1 - d2 / 0.006, 0, 1) * smooth(0.02, 0.4, w2)
height -= 0.040 * joint + 0.007 * hair + 0.008 * np.exp(-d1 / 0.02) * w1
pos, rad = scatter(rng, SIZE, [(60, 0.025, 0.05), (700, 0.008, 0.022)], spacing=1.2, rounds=6)
d, i = nearest(pos, SIZE, N, 1, 0.010 * fa, 0.010 * fb)
e = d[..., 0] / rad[i[..., 0]].astype(F)
hole = np.clip(1 - e * e, 0, 1) * smooth(-0.2, 0.8, noise(N, SIZE, rng, 0.4, 2.0, 1.4))
height -= 0.7 * hole * rad[i[..., 0]].astype(F)
grain = noise(N, SIZE, rng, 0.008, 0.018, 0.3)
pit = noise(N, SIZE, rng, 0.02, 0.16, 1.5)
height = blur(height, 0.6 * px, SIZE) + 0.0006 * grain + 0.0024 * pit      # takes the saw teeth off the plate edges
print('relief %.0fs' % (time.time() - t0))

# ---- black water marks come out below ledges and joints
_, gv = slopes(blur(height, 0.015, SIZE), px)
ledge = smooth(0.15, 0.9, -gv)
under = smooth(0.15, 0.9, gv)
seep = (under + joint * 2) * smooth(0.1, 1.4, noise(N, SIZE, rng, 0.5, 2.2, 1.3)) + 0.0002
black = trickle(height, SIZE, rng, 13000, 2.6, seep, pull=0.30, jitter=0.07, smooth_m=0.05)
ochre = trickle(height, SIZE, rng, 1800, 2.2, seep * smooth(0.4, 1.5, noise(N, SIZE, rng, 0.4, 2.0, 1.2)), pull=0.40, jitter=0.10, smooth_m=0.05)
black = np.clip(np.sqrt(np.clip(0.6 * blur_uv(black, 0.008, 0.10, SIZE) + 1.1 * blur_uv(black, 0.045, 0.45, SIZE), 0, 6)) * 1.25 - 0.10, 0, 1)
ochre = np.clip(np.sqrt(np.clip(blur_uv(ochre, 0.026, 0.14, SIZE), 0, 6)) * 0.65, 0, 1)
print('water %.0fs' % (time.time() - t0))

hollow = smooth(0.2, 2.2, -cavity(height, 0.05, SIZE))
ridge = smooth(0.5, 2.2, cavity(height, 0.03, SIZE))
tone = noise(N, SIZE, rng, 0.35, 2.2, 1.4)
mott = noise(N, SIZE, rng, 0.05, 0.5, 1.4)
plate = (rng.random(2048).astype(F) - 0.5)[owner]
albedo = mix(lin('#6b7276'), lin('#92989a'), smooth(-1.7, 1.7, tone + 1.3 * plate))
albedo = albedo * (1 + 0.08 * mott + 0.05 * pit)[..., None]
film = smooth(-0.6, 1.5, noise(N, SIZE, rng, 0.2, 1.6, 1.5) + 0.6 * hollow)
albedo = mix(albedo, lin('#50565a'), 0.45 * film)                                     # grey skin of algae
albedo = mix(albedo, lin('#b9bdba'), np.clip(0.55 * ridge * (0.35 + 0.65 * carved), 0, 1))   # crests are washed clean
fresh = mix(mix(lin('#b3aea2'), lin('#9f9b92'), smooth(-1, 1, mott)), lin('#b0977a'), 0.35 * smooth(0.2, 1.6, tone - 0.5 * mott))
albedo = mix(albedo, fresh * (1 + 0.05 * grain)[..., None], 0.74 * scar * (1 - 0.6 * black))
vein = np.clip(1 - np.abs(d2 - 0.012) / 0.005, 0, 1) * smooth(0.3, 0.7, w2)
albedo = mix(albedo, lin('#cdd0cc'), 0.5 * vein)                                        # calcite
albedo = mix(albedo, lin('#8a6f4f'), 0.42 * np.clip(ochre + 0.25 * under * smooth(0.3, 1.4, tone), 0, 1))
lichen, lt, le = spots(N, SIZE, rng, 480, 0.014, 0.080)
bio = noise(N, SIZE, rng, 0.008, 0.016, 0.0)
place = smooth(0.0, 1.2, noise(N, SIZE, rng, 0.4, 2.2, 1.3)) * (1 - 0.8 * black)
lc = np.where((lt > 0.55)[..., None], lin('#b4b7ad'), np.where((lt > 0.2)[..., None], lin('#55595a'), lin('#9a8f6a')))
albedo = mix(albedo, lc * (0.92 + 0.08 * bio)[..., None], np.clip(lichen * place * (0.5 + 0.4 * smooth(0.4, 0.95, le)), 0, 1) * 0.5)
ink = np.clip(0.86 * black * (0.8 + 0.2 * mott) + 0.20 * hollow * film, 0, 1)
albedo = mix(albedo, lin('#212427'), 0.90 * ink)
green = np.clip(0.8 * ledge * smooth(0.0, 1.4, mott) + 0.4 * hollow * smooth(0.6, 1.8, tone + mott), 0, 1)
albedo = mix(albedo, lin('#4a5136'), 0.45 * green)
albedo = mix(albedo, lin('#14161a'), np.clip(joint * 0.6 + hair * 0.25 + 0.5 * hole, 0, 0.7))
ao = occlusion(height, px, 0.18, dirs=12, steps=8, strength=1.0)
ao = np.clip(ao / np.percentile(ao, 95), 0, 1)
albedo = albedo * (0.78 + 0.22 * ao)[..., None]
albedo = level(albedo, SIZE, 0.30, 0.85)
albedo = match_mean(albedo, '#75797b')
rough = np.clip(0.84 - 0.05 * ridge - 0.22 * ink + 0.08 * green + 0.04 * scar + 0.02 * bio, 0.42, 0.98)
print('shaded %.0fs' % (time.time() - t0))
save_set('limestone', albedo, height, rough, ao, SIZE, 2048, strength=1.0, q=(74, 74, 62))
print('done %.0fs' % (time.time() - t0))
