"""Lays what growth.py has rendered over a ground made with numpy, and writes the finished set."""
import numpy as np

from lib import *


class Layers:
    def __init__(self, name, size, n=2048):
        z = np.load(os.path.join(SCRATCH, f'{name}_layers.npz'))
        self.name, self.size, self.n, self.px = name, size, n, size / n
        self.cov, self.color, self.normal, self.rough, self.height = z['cov'], z['alb'], z['nrm'], z['rgh'], z['hgt']
        g = np.load(os.path.join(SCRATCH, f'{name}_ground.npy'))
        ground = ndimage.zoom(np.pad(g, 2, mode='wrap'), n / g.shape[0], order=1)
        off = (ground.shape[0] - n) // 2
        self.ground = blur(ground[off:off + n, off:off + n].astype(F), 0.015, size)

    def save(self, under_h, under_c, under_rough, *, reach=0.08, depth=0.9, dark=0.5, relief=0.7, calm=0.6, mean=None, q=(78, 76, 60), creep=None, creep_c=None, quiet=0.45):
        """`reach`, `depth` = radius and strength of the occlusion; `dark` = how much of it goes into the colour;
        `relief` = strength of the normals; `creep` = share of moss or mud that has grown over the pieces."""
        rng = np.random.default_rng(99)
        n, size, px = self.n, self.size, self.px
        a = smooth(0.2, 0.75, self.cov)
        color = self.color if creep is None else mix(self.color, creep_c, creep)
        height = under_h + (np.maximum(self.height, under_h) - under_h) * a
        albedo = mix(under_c, color, a)
        gu, gv = slopes(under_h, px)
        nm = normal_from(gu, gv)
        nm = nm + (self.normal - nm) * a[..., None]
        nm = nm / (np.linalg.norm(nm, axis=-1, keepdims=True) + 1e-6)
        z = np.maximum(nm[..., 2], 0.3)
        gu, gv = np.clip(-nm[..., 0] / z, -1.6, 1.6), np.clip(-nm[..., 1] / z, -1.6, 1.6)
        fine = noise(n, size, rng, 0.004 * size / 4, 0.02, 0.6)
        albedo = albedo * (1 + 0.05 * fine)[..., None]
        ao = occlusion(height, px, reach, dirs=14, steps=8, strength=depth)
        ao = np.clip(ao / np.percentile(ao, 94), 0, 1)
        albedo = albedo * (1 - dark + dark * ao)[..., None]
        albedo = level(albedo, size, quiet, calm)
        if mean:
            albedo = match_mean(albedo, mean)
        rough = under_rough + (self.rough - under_rough) * a
        if creep is not None:
            rough = rough + (0.92 - rough) * creep * a
        # the normals come from the meshes, not from the height map: hand them over as extra slopes
        hu, hv = slopes(height, px)
        save_set(self.name, albedo, height, np.clip(rough, 0.3, 0.98), ao, size, n, strength=1.0, detail=(gu * relief - hu, gv * relief - hv), q=q)
