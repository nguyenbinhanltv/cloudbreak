"""
Packs the front views written by cliffs.py into two pictures for the rock cut:
  <relief>.webp  full-detail normal in the frame of the cut: R along, G up, B out (0..1)
  <mask>.webp    R occlusion, G ridge (0.5 flat, 1 broken edge), B height of the relief
Rows run upwards (row 0 = foot). The cells of the modules stand in kinds/<ROCK_KIND>.py and in src/world/rocks/models.ts.
    uv run --with numpy --with scipy --with pillow python atlas.py
"""
import os
import subprocess
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kinds import CELLS, CUTS, FILES, OUT, SCRATCH

SIZE = 2048
METRES = 33.0            # side of the atlas; rows of 11 m
ZMIN, ZMAX = -0.75, 10.25


def main():
    px = SIZE / METRES
    normal = np.zeros((SIZE, SIZE, 3), np.float32)
    normal[..., 2] = 1
    mask = np.ones((SIZE, SIZE, 3), np.float32) * np.array([1, 0.5, 0.5], np.float32)
    known = np.zeros((SIZE, SIZE), bool)
    for name, (x0, z0) in CELLS.items():
        z = np.load(os.path.join(SCRATCH, f'{name}_front.npz'))
        half, h, lo = CUTS[name]['width'] / 2, float(z['h']), z['lo']
        w, t = int(round(2 * half * px)), int(round((ZMAX - ZMIN) * px))
        gx = (-half + (np.arange(w) + 0.5) / px - lo[0]) / h
        gz = (ZMIN + (np.arange(t) + 0.5) / px - lo[2]) / h
        zz, xx = np.meshgrid(gz, gx, indexing='ij')
        def at(a):
            return ndimage.map_coordinates(a, [xx, zz], order=3 if a.dtype != bool else 1, mode='nearest')
        hit = ndimage.map_coordinates(z['hit'].astype(np.float32), [xx, zz], order=1, mode='nearest') > 0.5
        n = np.stack([at(z['n'][..., 0]), at(z['n'][..., 2]), -at(z['n'][..., 1])], -1)
        d = z['depth'].astype(np.float32)
        relief = d - ndimage.gaussian_filter(np.where(z['hit'], d, np.median(d)), 0.7 / h)
        cell = np.stack([np.clip(at(z['ao']), 0, 1), np.clip(at(z['ridge']), 0, 1), np.clip(0.5 - at(relief) * 1.6, 0, 1)], -1)
        r, c = int(round(z0 * px)), int(round(x0 * px))
        t = min(t, SIZE - r)
        normal[r:r + t, c:c + w] = n[:t]
        mask[r:r + t, c:c + w] = cell[:t]
        known[r:r + t, c:c + w] = hit[:t]
    # sky and gutters take the nearest rock texel, so that mip levels stay clean
    idx = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    normal, mask = normal[tuple(idx)], mask[tuple(idx)]
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    os.makedirs(OUT, exist_ok=True)
    for name, a, q in ((FILES['relief'], normal * 0.5 + 0.5, 90), (FILES['mask'], mask, 86)):
        tmp = os.path.join(SCRATCH, f'{name}.png')
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(tmp)
        out = os.path.join(OUT, f'{name}.webp')
        subprocess.run(['cwebp', '-quiet', '-m', '6', '-sharp_yuv', '-sns', '0', '-f', '0', '-segments', '1', '-q', str(q), tmp, '-o', out], check=True)
        print(name, os.path.getsize(out) // 1024, 'kB')


main()
