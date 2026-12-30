"""Finishes the forest floor: humus, moss and fine debris below the leaves rendered by forestfloor_scene.py (4 m tile)."""
import time

import numpy as np

from lib import *

SIZE = 4.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(88)
z = np.load(os.path.join(SCRATCH, 'forestfloor_layers.npz'))
cov, leaf_c, leaf_n, leaf_r, leaf_h = z['cov'], z['alb'], z['nrm'], z['rgh'], z['hgt']
g = np.load(os.path.join(SCRATCH, 'forestfloor_ground.npy'))
ground = ndimage.zoom(np.pad(g, 2, mode='wrap'), N / g.shape[0], order=1)
off = (ground.shape[0] - N) // 2
ground = blur(ground[off:off + N, off:off + N].astype(F), 0.012, SIZE)

# ---- humus: rotten crumbs of leaf and bark, crossed by hair roots
lump = noise(N, SIZE, rng, 0.012, 0.09, 1.4)
crumb = noise(N, SIZE, rng, 0.005, 0.016, 0.5)
pos, rad = scatter(rng, SIZE, [(9000, 0.008, 0.018), (30000, 0.004, 0.008)], spacing=0.7, rounds=7)
top, own, inner = raster_stones(N, SIZE, pos, rad, rng, sides=5, reach=(0.5, 1.0), aspect=(0.3, 0.9), z0=rng.normal(0, 0.0018, len(pos)), tilt=0.25)
humus = 0.0035 * lump + 0.0010 * crumb
bits = np.where(own >= 0, np.clip(top + 0.004, 0, 0.012), 0)
humus = humus + bits
bit_c = np.stack([lin(c) for c in ['#3a2b1e', '#4b3826', '#2a2018', '#5c4730', '#453a24']])[rng.integers(0, 5, len(pos))][np.clip(own, 0, None)]
soil = lin('#2b2219') * (1 + 0.16 * lump + 0.12 * crumb)[..., None]
under_c = mix(soil, bit_c, (own >= 0) * smooth(0.0, 0.3, inner) * 0.85)

# ---- moss in cushions
taste = noise(N, SIZE, rng, 0.10, 0.9, 1.4)
tuft = noise(N, SIZE, rng, 0.006, 0.026, 1.0)
moss = smooth(0.55, 1.25, taste + 0.16 * lump)
pillow = blur(moss, 0.02, SIZE)
under_h = ground + humus * (1 - 0.7 * moss) + pillow * 0.016 + moss * 0.0030 * tuft
moss_c = mix(mix(lin('#2f3818'), lin('#47532a'), smooth(-1.6, 1.6, tuft)), lin('#5f6a37'), smooth(0.7, 2.4, tuft + 0.4 * taste) * 0.5)
under_c = mix(under_c, moss_c, moss * 0.95)
gu, gv = slopes(under_h, px)
under_n = normal_from(gu, gv)

# ---- moss creeps over what has lain longest
low = smooth(0.012, 0.002, leaf_h - under_h)
creep = np.clip(moss * low + 0.45 * smooth(0.9, 1.7, taste) * smooth(0.0, 1.4, tuft), 0, 1) * smooth(0.02, 0.0, leaf_h - ground - 0.02)
leaf_c = mix(leaf_c, moss_c, creep * 0.9)
a = smooth(0.25, 0.75, cov)
height = under_h + (np.maximum(leaf_h, under_h) - under_h) * a
albedo = mix(under_c, leaf_c, a)
nm = under_n + (leaf_n - under_n) * a[..., None]
fine = noise(N, SIZE, rng, 0.004, 0.012, 0.6)
nm = nm / np.linalg.norm(nm, axis=-1, keepdims=True)
gu, gv = -nm[..., 0] / np.maximum(nm[..., 2], 0.25), -nm[..., 1] / np.maximum(nm[..., 2], 0.25)

dead = smooth(0.0, 0.02, leaf_c[..., 0] - leaf_c[..., 1])
speck = noise(N, SIZE, rng, 0.006, 0.05, 1.0)
albedo = albedo * (1 + a * dead * 0.13 * speck + 0.05 * fine)[..., None]
ao = occlusion(height, px, 0.07, dirs=14, steps=8, strength=0.9)
ao = np.clip(ao / np.percentile(ao, 94), 0, 1)
albedo = albedo * (0.55 + 0.45 * ao)[..., None]
albedo = level(albedo, SIZE, 0.45, 0.65)
rough = under = 0.92 - 0.10 * smooth(0.0, 1.2, -lump) * (1 - moss)
rough = rough + (leaf_r + 0.05 * speck - rough) * a
rough = np.clip(rough + 0.25 * creep, 0.30, 0.98)
gmax = 1.6
gu, gv = np.clip(gu, -gmax, gmax), np.clip(gv, -gmax, gmax)

# the normals come from the meshes, not from the height map: hand them over as extra slopes
hu, hv = slopes(height, px)
save_set('forestfloor', albedo, height, rough, ao, SIZE, 2048, strength=1.0, detail=(gu * 0.75 - hu, gv * 0.75 - hv), q=(80, 80, 62))
print('done %.0fs' % (time.time() - t0))
