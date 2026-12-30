"""Assembles the rendered cells and the painted bark of a set into its leaf atlases and writes them as WebP.

uv run --with numpy --with scipy --with pillow python pack_atlas.py --set NAME --cells DIR [--only NAMES]
NAMES are atlases or cells, comma separated: only the atlases that hold them are packed.

<atlas>_albedo.webp     RGB albedo (sRGB), A coverage
<atlas>_surface.webp    RG tangent normal (+Y up), B roughness, A translucency (0.35 = none, 1 = full)
sets/<set>/atlas.json   where each cell sits, its size in metres and its stem position
"""
import argparse
import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from floraset import FloraSet  # noqa: E402
from leafkit import UNIT, smooth  # noqa: E402

# What the leaf shader of the game multiplies leaves with, on average over a crown (LEAF_AGE in foliage.ts).
LEAF_AGE = np.array([0.86, 1.01, 1.28])


def to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def height_normal(height, px_per_m, depth):
    """Tangent normal of a height map in 0..1 that repeats at its borders. Row 0 is the top of the picture."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5 * px_per_m * depth
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.5 * px_per_m * depth
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def mip_scales(alpha, levels=8):
    """How much alpha must be raised in each mip level so that an alpha test at 0.5 keeps the covered area."""
    want = (alpha > 0.5).mean()
    a = alpha
    out = [1.0]
    for _ in range(1, levels):
        if min(a.shape) < 2:
            break
        a = (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4
        t = np.quantile(a, 1 - want) if want < 1 else 0.5
        out.append(float(np.clip(0.5 / max(t, 0.02), 0.5, 8)))
    return out


def hull_polygon(alpha, corners):
    """Convex outline of the covered texels with few corners, in cell coordinates (u right, v up, 0..1)."""
    h, w = alpha.shape
    solid = ndimage.maximum_filter(alpha, 3) > 0.2
    rows = np.nonzero(solid.any(1))[0]
    pts = []
    for y in rows:
        xs = np.nonzero(solid[y])[0]
        pts += [(float(xs[0]), float(y)), (float(xs[0]), y + 1.0), (xs[-1] + 1.0, float(y)), (xs[-1] + 1.0, y + 1.0)]
    pts = sorted(set(pts))
    cross = lambda p, q: p[0] * q[1] - p[1] * q[0]

    def half(points):
        out = []
        for p in points:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]
    poly = [np.array(p) for p in half(pts) + half(pts[::-1])]
    while len(poly) > corners:
        best = None
        n = len(poly)
        for i in range(n):
            a, b, c, d = poly[i - 1], poly[i], poly[(i + 1) % n], poly[(i + 2) % n]
            # Drop edge b-c by extending its neighbours until they meet.
            r, q = b - a, c - d
            den = cross(r, q)
            if abs(den) < 1e-9:
                continue
            t = cross(d - a, q) / den
            m = a + r * t
            if t < 1 or np.dot(m - c, c - d) < 0:
                continue
            grow = abs(cross(c - b, m - b)) / 2
            if not (-0.5 <= m[0] <= w + 0.5 and -0.5 <= m[1] <= h + 0.5):
                grow += 1e7
                m = np.clip(m, 0, [w, h])
            if best is None or grow < best[0]:
                best = (grow, i, m)
        if best is None or best[0] > 1e6:
            break
        _, i, m = best
        n = len(poly)
        j = (i + 1) % n
        poly[i] = m
        poly.pop(j)
    poly = np.array(poly)
    return [[round(float(np.clip(x / w, 0, 1)), 4), round(float(np.clip(1 - y / h, 0, 1)), 4)] for x, y in poly]


def fill_outside(data, alpha):
    """Colour of the nearest covered texel, softened with distance, so that filtering never picks up a dark edge."""
    solid = alpha > 0.55
    if not solid.any():
        solid = alpha > alpha.max() * 0.5
    dist, idx = ndimage.distance_transform_edt(~solid, return_indices=True)
    near = data[idx[0], idx[1]]
    soft = near.copy()
    for r in (2, 5, 11):
        blur = np.stack([ndimage.uniform_filter(soft[..., c], 2 * r + 1, mode='nearest') for c in range(data.shape[-1])], -1)
        k = smooth(r * 0.7, r * 2.2, dist)[..., None]
        soft = soft * (1 - k) + blur * k
    # Texels that are partly covered keep their own colour as far as it is known.
    own = np.clip((alpha - 0.25) / 0.3, 0, 1)[..., None]
    return data * own + soft * (1 - own)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--set', required=True)
    ap.add_argument('--cells', required=True)
    ap.add_argument('--only')
    a = ap.parse_args()
    cells_dir = a.cells
    s = FloraSet(a.set)
    cells = s.module('cells')
    LAYOUT = cells.LAYOUT
    BARKS = s.module('barks').BARKS if s.has('barks') else {}
    # Sets that paint their leaves in true colours take out here what the shader puts on top.
    aged = LEAF_AGE if getattr(cells, 'TRUE_COLOUR', False) else 1.0
    names = a.only.split(',') if a.only else None
    which = [k for k, places in LAYOUT.items() if names is None or k in names or any(n in places for n in names)]
    os.makedirs(s.textures, exist_ok=True)
    meta_path = s.atlas
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    tmp = os.path.join(cells_dir, 'png')
    os.makedirs(tmp, exist_ok=True)
    for atlas in which:
        # The smallest square power of two that holds the layout.
        SIZE = UNIT
        while SIZE < UNIT * max(max(x + w, y + h) for x, y, w, h in LAYOUT[atlas].values()):
            SIZE *= 2
        colour = np.zeros((SIZE, SIZE, 4))
        surface = np.zeros((SIZE, SIZE, 4))
        surface[..., :2] = 0.5
        surface[..., 2] = 0.7
        surface[..., 3] = 0.35
        used = np.zeros((SIZE // UNIT, SIZE // UNIT), int)
        info, scales, weights = {}, [], []
        for name, (cx, cy, cw, ch) in LAYOUT[atlas].items():
            assert used[cy:cy + ch, cx:cx + cw].sum() == 0, f'{name} overlaps'
            used[cy:cy + ch, cx:cx + cw] = 1
            x0, y0, w, h = cx * UNIT, cy * UNIT, cw * UNIT, ch * UNIT
            if name in BARKS:
                paint, size = BARKS[name]
                col, height, depth, rough = paint((h, w))
                nrm = height_normal(height, w / size[0], depth)
                alpha = np.ones((h, w))
                block = np.concatenate([col, nrm * 0.5 + 0.5, rough[..., None], np.zeros((h, w, 1))], -1)
                anchor = (0.5, 0.0)
            else:
                path = os.path.join(cells_dir, f'{name}.npz')
                if not os.path.exists(path):
                    print('missing cell', name)
                    continue
                d = np.load(path)
                alpha = np.clip(d['alpha'], 0, 1)
                k = 1 / np.maximum(alpha, 1e-3)[..., None]
                nrm = d['normal'] * k * 2 - 1
                nrm = nrm / np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-3)
                block = np.concatenate([d['albedo'] * k / aged, nrm * 0.5 + 0.5, d['mat'][..., :2] * k], -1)
                block = fill_outside(np.clip(block, 0, 1), alpha)
                size = d['size']
                anchor = d['anchor']
                m = mip_scales(alpha)
                scales.append(m + [m[-1]] * (8 - len(m)))
                weights.append(cw * ch)
            colour[y0:y0 + h, x0:x0 + w, :3] = to_srgb(block[..., :3])
            colour[y0:y0 + h, x0:x0 + w, 3] = alpha
            surface[y0:y0 + h, x0:x0 + w, 0:2] = block[..., 3:5]
            surface[y0:y0 + h, x0:x0 + w, 2] = block[..., 6]
            surface[y0:y0 + h, x0:x0 + w, 3] = 0.35 + 0.65 * np.clip(block[..., 7], 0, 1)
            info[name] = {'rect': [x0, y0, w, h], 'size': [round(float(size[0]), 4), round(float(size[1]), 4)],
                          'anchor': [round(float(anchor[0]), 4), round(float(anchor[1]), 4)], 'cover': round(float((alpha > 0.5).mean()), 3)}
            if name not in BARKS:
                info[name]['hull'] = hull_polygon(alpha, 6)
                info[name]['quad'] = hull_polygon(alpha, 4)
        for label, data, quality in (('albedo', colour, 88), ('surface', surface, 90)):
            png = os.path.join(tmp, f'{atlas}_{label}.png')
            Image.fromarray((np.clip(data, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(png, compress_level=1)
            webp = os.path.join(s.textures, f'{atlas}_{label}.webp')
            subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-alpha_q', '100', '-exact', '-sharp_yuv', '-m', '6', png, '-o', webp], check=True)
            print(f'{atlas}_{label}.webp {os.path.getsize(webp) / 1024:.0f} KB')
        mean = np.average(np.array(scales), axis=0, weights=weights)
        meta[atlas] = {'size': SIZE, 'cells': info, 'mipAlpha': [round(float(v), 3) for v in mean]}
        print(atlas, 'free units', int((used == 0).sum()), 'alpha scale per mip', [round(float(v), 2) for v in mean])
    json.dump(meta, open(meta_path, 'w'), indent=1)


if __name__ == '__main__':
    main()
