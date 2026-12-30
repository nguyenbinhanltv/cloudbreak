"""Finishes the turf rendered by grass_scene.py: wet soil and thatch between the blades (6 m tile)."""
import time

import numpy as np

from lib import *

SIZE = 6.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(12)
z = np.load(os.path.join(SCRATCH, 'grass_layers.npz'))
cov, blade_c, blade_n, blade_r, blade_h = z['cov'], z['alb'], z['nrm'], z['rgh'], z['hgt']
g = np.load(os.path.join(SCRATCH, 'grass_relief.npy'))
ground = ndimage.zoom(np.pad(g, 2, mode='wrap'), N / g.shape[0], order=1)
off = (ground.shape[0] - N) // 2
ground = blur(ground[off:off + N, off:off + N].astype(F), 0.02, SIZE)
crumb = noise(N, SIZE, rng, 0.008, 0.06, 1.1)
under_h = ground - 0.004 + 0.0025 * crumb
under_c = mix(lin('#3a3022'), lin('#5a4a32'), smooth(-1.2, 1.8, crumb))
moss = smooth(0.4, 1.4, noise(N, SIZE, rng, 0.05, 0.6, 1.3))
under_c = mix(under_c, lin('#3d4a20'), moss * 0.6)
a = smooth(0.15, 0.7, cov)
height = under_h + (np.maximum(blade_h, under_h) - under_h) * a
albedo = mix(under_c, blade_c, a)
nm = np.dstack([np.zeros_like(a), np.zeros_like(a), np.ones_like(a)]) * (1 - a)[..., None] + blade_n * a[..., None]
nm = nm / (np.linalg.norm(nm, axis=-1, keepdims=True) + 1e-6)
ao = occlusion(height, px, 0.10, dirs=14, steps=8, strength=0.55)
ao = np.clip(ao / np.percentile(ao, 92), 0, 1)
albedo = albedo * (0.40 + 0.60 * ao)[..., None]
albedo = level(albedo, SIZE, 0.6, 0.6)
rough = np.clip(0.9 + (blade_r - 0.9) * a + 0.05 * crumb * (1 - a), 0.3, 0.98)
hu, hv = slopes(height, px)
gu, gv = -nm[..., 0] / np.maximum(nm[..., 2], 0.35), -nm[..., 1] / np.maximum(nm[..., 2], 0.35)
save_set('grass', albedo, height, rough, ao, SIZE, 2048, strength=1.0, detail=(gu * 0.6 - hu, gv * 0.6 - hv), q=(80, 78, 60))
print('done %.0fs' % (time.time() - t0))
