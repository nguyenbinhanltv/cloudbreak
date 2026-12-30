"""
Weathers the drawn sheet and packs it for the game.
  uv run --with numpy --with scipy --with pillow python blender/environments/landmarks/prints.py <sheet.png> [--preview out.png] [--out prints.webp]
Without further options it works on the common sheet. The sheets of the places come here from Sheet.save() in sheet.mjs with
--cells <file.json>: {width, height, cells: {name: [x, y, w, h]}, ages: {name: 0..1.3}}.
"""
import argparse
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent))
from paint import spectral, step, streaks  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
ap = argparse.ArgumentParser()
ap.add_argument('sheet')
ap.add_argument('--preview')
ap.add_argument('--out', type=Path, default=ROOT / 'public/textures/landmarks/prints.webp')
ap.add_argument('--cells', type=Path)
args = ap.parse_args()
place = json.loads(args.cells.read_text()) if args.cells else None
CELLS = place['cells'] if place else json.loads((Path(__file__).parent / 'prints.json').read_text())
im = np.asarray(Image.open(args.sheet).convert('RGBA'), np.float32) / 255
rgb, a = im[..., :3].copy(), im[..., 3].copy()

H, W = a.shape
two = lambda f: np.tile(f, (-(-H // f.shape[0]), -(-W // f.shape[1])))[:H, :W]
fine, mid, big = two(spectral(401, 0.8, 40)), two(spectral(402, 1.8, 6, 200)), two(spectral(403, 2.3, 2))
drip, scratch = two(streaks(404, 60, 0.45)), two(spectral(405, 0.6, 90))
# How hard the weather has hit each picture: road furniture is old, race banners are new, leaves are alive.
OLD = {'w': .55, 'chevron': .5, 'km': .95, 'h': .95, 'stall': .6, 'juice': .7, 'altar': .5, 'inscription': 1.3, 'eye': .6, 'boat': .7, 'goods': .25, 'stripes': .4, 'festival': .3, 'ramp': .2, 'flag': .1, 'loco': .2}
CLEAN = ('start', 'finish', 'brand', 'check', 'place', 'feather', 'bunting')
for name, (x, y, w, h) in CELLS.items():
    s = np.s_[y:y + h, x:x + w]
    if not place and name in ('fern', 'grass', 'vine', 'banana', 'shrub'):
        rgb[s] *= (0.9 + 0.2 * fine[s])[..., None]
        continue
    if place:
        k = place['ages'].get(name, 0.3)
    else:
        k = 0.10 if name.startswith(CLEAN) else next((v for p, v in OLD.items() if name.startswith(p)), 0.3)
    c = rgb[s]
    grey = c.mean(-1, keepdims=True)
    c = c + (grey - c) * 0.16 * k                                              # sun-bleached
    c = c * (1 - k * 0.12 + k * 0.24 * mid[s])[..., None] * (0.97 + 0.06 * fine[s])[..., None]
    edge = np.minimum.reduce([np.mgrid[0:h, 0:w][0], h - 1 - np.mgrid[0:h, 0:w][0], np.mgrid[0:h, 0:w][1], w - 1 - np.mgrid[0:h, 0:w][1]]).astype(np.float32)
    dirt = np.clip(drip[s] * 0.7 + step(0.55, 0.9, big[s]) * 0.4 + (1 - step(0, 16, edge)) * 0.35 * mid[s], 0, 1) * k
    c = c + (np.array([0.20, 0.18, 0.14]) - c) * (dirt * 0.62)[..., None]
    chip = step(0.80, 0.83, mid[s] * 0.55 + scratch[s] * 0.35 + (1 - step(0, 10, edge)) * 0.28) * min(1, k * 1.3)
    c = c + (np.array([0.42, 0.33, 0.25]) - c) * (chip * 0.7)[..., None]
    if (k >= .9) if place else name.startswith(("km", "h")):  # moss climbing the foot of the stones
        up = np.linspace(0, 1, h)[:, None]
        moss = step(0.62, 0.95, up * 0.75 + mid[s] * 0.42)
        c = c + (np.array([0.24, 0.27, 0.13]) - c) * (moss * 0.75)[..., None]
    rgb[s] = c

# Colour bleeds under the transparent parts so that mip levels do not darken the outlines.
solid = a > 0.5
idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
rgb = np.where(solid[..., None], rgb, rgb[idx[0], idx[1]])
out = (np.clip(np.dstack([rgb, a]), 0, 1) * 255 + 0.5).astype(np.uint8)
path = args.out
Image.fromarray(out).save(path, quality=88, method=6, exact=True)
print(f'prints {path.stat().st_size / 1024:.0f} KB')
if args.preview:
    bg = Image.new('RGBA', (W, H), (96, 110, 120, 255))
    bg.alpha_composite(Image.fromarray(out))
    bg.convert('RGB').save(args.preview)
