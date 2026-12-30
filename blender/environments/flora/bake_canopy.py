"""Turns the four rendered quarters into public/textures/surfaces/canopy_<set>_{albedo,normal,orm}.webp.

uv run -q --with numpy --with scipy --with pillow python bake_canopy.py --set NAME --parts DIR
"""
import argparse
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from canopykit import TILE  # noqa: E402
from floraset import FloraSet  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--set', required=True)
ap.add_argument('--parts', required=True)
a = ap.parse_args()
flora = FloraSet(a.set)
forest = flora.module('canopy')
parts = [np.load(os.path.join(a.parts, f'canopy_{i}.npz')) for i in range(4)]


def join(key):
    """Part 0 is the lower left quarter; image rows run downwards."""
    a, b, c, d = (p[key] for p in parts)
    return np.concatenate([np.concatenate([c, d], 1), np.concatenate([a, b], 1)], 0).astype(np.float64)


colour, normal, mat, height = join('colour'), join('normal'), join('mat'), join('height')
solid = np.clip(mat[..., 1] * 4, 0, 1)
weight = np.clip((normal ** 2).sum(-1) * 4, 0, 1)
size = height.shape[0]
metre = size / TILE
blur = lambda x, s: ndimage.gaussian_filter(x, s * metre, mode='wrap')

# Ground between the crowns: deep shade, unless the set paints one that shows.
floor = np.percentile(height[height > 1], 2)
height = np.where(height < floor * 0.6, floor * 0.6, height)
n = normal * 2 - 1
n = np.where(weight[..., None] > 0.3, n, [0, 0, 1.0])
n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)

# Openness from the height field at the scale of leaves, boughs and whole crowns.
ao = np.ones_like(height)
for s, k, w in ((0.35, 1.1, 0.35), (1.1, 0.42, 0.55), (3.2, 0.2, 0.8)):
    ao *= 1 - w * np.clip((blur(height, s) - height) * k, 0, 1)
occ = np.clip(ao * (0.45 + 0.55 * mat[..., 0]), 0.03, 1)

# The crown shapes also belong in the normal map: far away nothing else is left of them.
relief = blur(height, 0.55)
gx = (np.roll(relief, -1, 1) - np.roll(relief, 1, 1)) * metre / 2
gy = (np.roll(relief, 1, 0) - np.roll(relief, -1, 0)) * metre / 2
g = np.stack([-gx, -gy, np.ones_like(gx)], -1) * [0.55, 0.55, 1]
g /= np.linalg.norm(g, axis=-1, keepdims=True)
n = n * 0.6 + g * 0.6
n[..., 2] = np.maximum(n[..., 2], 0.12)
n /= np.linalg.norm(n, axis=-1, keepdims=True)

# The same shift from yellow to green that the game's leaves get (LEAF_AGE in foliage.ts).
painted = hasattr(forest, 'ground')
leafy = weight > 0.05
ground = forest.ground((size, size)) if painted else np.array([0.010, 0.014, 0.010])
albedo = np.where(leafy[..., None], colour * [0.86, 1.03, 1.26], ground)
# Grade: crowns differ, but no single one may shout, because the tile repeats every 64 m.
if painted:
    # The colour of the ground must not get into the crowns, and light falls on it between them.
    cover = np.maximum(blur(leafy.astype(float), 1.4), 1e-3)
    crowns = np.where(leafy[..., None], np.stack([blur(albedo[..., c] * leafy, 1.4) for c in range(3)], -1) / cover[..., None], albedo)
    mean = np.where(leafy[..., None], albedo[leafy].mean(0), albedo)
    occ = np.where(leafy, occ, np.maximum(occ, 0.35))
else:
    crowns = np.stack([blur(albedo[..., c], 1.4) for c in range(3)], -1)
    mean = albedo.reshape(-1, 3).mean(0)
calm = mean * (crowns / mean) ** 0.5
albedo = albedo * (calm / np.maximum(crowns, 1e-4)) * forest.GRADE['light']
grey = (albedo * [0.25, 0.65, 0.1]).sum(-1, keepdims=True)
albedo = grey + (albedo - grey) * forest.GRADE['saturation']
rough = np.clip(np.where(solid > 0.2, mat[..., 1], 0.9) + 0.12, 0.35, 1)
hn = np.clip((height - np.percentile(height, 0.5)) / (np.percentile(height, 99.9) - np.percentile(height, 0.5)), 0, 1)
to_srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055)


def save(name, data, q):
    path = f'{flora.canopy}{name}.webp'
    with tempfile.TemporaryDirectory() as tmp:
        png = os.path.join(tmp, 'x.png')
        Image.fromarray((np.clip(data, 0, 1) * 255 + 0.5).astype(np.uint8)).save(png)
        subprocess.run(['cwebp', '-quiet', '-m', '6', '-sharp_yuv', '-q', str(q), png, '-o', path], check=True)
    print(os.path.basename(path), os.path.getsize(path) // 1024, 'KB')


save('albedo', to_srgb(albedo), 84)
save('normal', n * 0.5 + 0.5, 86)
save('orm', np.stack([occ, rough, hn], -1), 84)
m = albedo.reshape(-1, 3).mean(0)
print('mean albedo (linear)', m.round(4), 'occlusion', occ.mean().round(3), 'height range', (np.percentile(height, 99.9) - np.percentile(height, 0.5)).round(1), 'm')
# Seams: the step across the border must look like any other step.
for label, x in (('albedo', to_srgb(albedo).mean(-1)), ('height', hn)):
    inside = np.abs(np.diff(x, axis=1)).mean()
    print(label, 'step inside', inside.round(4), 'across x', np.abs(x[:, 0] - x[:, -1]).mean().round(4), 'across y', np.abs(x[0] - x[-1]).mean().round(4))
