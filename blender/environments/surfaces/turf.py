"""
Cut-out picture for the top of earth banks, 2 m wide (u, tiles) and 2 m high: grass that stands on an edge at 1.45 m and
hangs over it, above; roots and thatch that hang from 0.95 m, below. Colour with alpha only: `turf_albedo.webp`.
"""
import os
import subprocess
import time

import numpy as np
from PIL import Image, ImageDraw

from lib import *

SIZE, N, OVER = 2.0, 1024, 3
M = N * OVER
rng = np.random.default_rng(808)
t0 = time.time()
CREST, ROOTS = 1.45, 0.95
layers = []


def tone(table, n):
    p = np.array([w for _, w in table])
    return np.stack([lin(c) for c, _ in table])[rng.choice(len(table), n, p=p / p.sum())] * (0.78 + 0.44 * rng.random((n, 1)))


GRASS = [('#66772f', .30), ('#7a8540', .28), ('#55682a', .22), ('#8f8d4c', .12), ('#a4935c', .08)]
STRAW = [('#a3915f', .5), ('#8a764a', .3), ('#b9a878', .2)]
ROOT = [('#6a4c34', .35), ('#7d6046', .3), ('#533a28', .2), ('#93785a', .15)]


def ribbon(draw, x, y, w, colour):
    """A tapering band along a polyline (metres), drawn at every place where it wraps."""
    dx, dy = np.gradient(x), np.gradient(y)
    l = np.hypot(dx, dy) + 1e-9
    ox, oy = -dy / l * w / 2, dx / l * w / 2
    for shift in (-SIZE, 0, SIZE):
        if x.max() + shift < -0.05 or x.min() + shift > SIZE + 0.05:
            continue
        # light on one half of the blade, shade on the other
        for s, k in ((1, 1.12), (-1, 0.82)):
            px_ = np.concatenate([x + s * ox, x[::-1]]) + shift
            py_ = np.concatenate([y + s * oy, y[::-1]])
            for part, (a, b) in enumerate(((0, 0.35), (0.35, 0.7), (0.7, 1.0))):
                n = len(x)
                i, j = int(a * (n - 1)), int(np.ceil(b * (n - 1))) + 1
                poly = [((x[q] + s * ox[q] + shift) / SIZE * M, (1 - (y[q] + s * oy[q]) / SIZE) * M) for q in range(i, j)]
                poly += [((x[q] + shift) / SIZE * M, (1 - y[q] / SIZE) * M) for q in range(j - 1, i - 1, -1)]
                c = srgb(np.clip(colour * k * (0.62, 0.95, 1.18)[part], 0, 1)) * 255
                draw.polygon(poly, fill=tuple(int(q) for q in c) + (255,))


def grass(draw, count, length, width, hang, table, base):
    c = tone(table, count)
    for i in range(count):
        L = length[0] + (length[1] - length[0]) * rng.random() ** 1.3
        n = 12
        t = np.linspace(0, 1, n)
        side = rng.normal(0, 0.55)
        if rng.random() < hang:                                       # springs up a little, then falls over the edge
            a = np.pi / 2 - np.sign(side) * (0.4 + t * (2.1 + 0.8 * rng.random()))
        else:
            a = np.pi / 2 - side * (0.35 + 1.1 * t)
        ds = L / n
        x = rng.random() * SIZE + np.cumsum(np.cos(a)) * ds * 0.8
        y = base + rng.normal(0, 0.012) + np.cumsum(np.sin(a)) * ds
        w = (width[0] + (width[1] - width[0]) * rng.random()) * np.clip(1.15 - t, 0.06, 1) ** 0.6
        ribbon(draw, x, y, w, c[i])


def roots(draw, count, length, width, base):
    c = tone(ROOT, count)
    for i in range(count):
        L = length[0] + (length[1] - length[0]) * rng.random() ** 1.6
        n = 16
        t = np.linspace(0, 1, n)
        a = -np.pi / 2 + np.cumsum(rng.normal(0, 0.16, n)) + rng.normal(0, 0.25)
        x = rng.random() * SIZE + np.cumsum(np.cos(a)) * L / n
        y = base + 0.01 + np.cumsum(np.sin(a)) * L / n
        w = (width[0] + (width[1] - width[0]) * rng.random() ** 2) * (1 - 0.75 * t)
        ribbon(draw, x, y, w, c[i])


image = Image.new('RGBA', (M, M), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)
roots(draw, 520, (0.08, 0.80), (0.003, 0.010), ROOTS)
roots(draw, 34, (0.35, 0.85), (0.010, 0.022), ROOTS)
grass(draw, 700, (0.06, 0.20), (0.004, 0.008), 0.9, STRAW, ROOTS - 0.02)
grass(draw, 500, (0.05, 0.14), (0.004, 0.007), 0.95, GRASS, ROOTS - 0.01)
grass(draw, 900, (0.10, 0.38), (0.005, 0.011), 0.85, STRAW, CREST - 0.02)
grass(draw, 420, (0.22, 0.62), (0.004, 0.009), 0.97, GRASS, CREST - 0.01)
grass(draw, 1900, (0.14, 0.42), (0.005, 0.012), 0.62, GRASS, CREST)
grass(draw, 1300, (0.10, 0.34), (0.005, 0.011), 0.55, GRASS, CREST - 0.01)
a = np.asarray(image, dtype=F) / 255
alpha = down(a[..., 3], N)
colour = down(lin(np.where(a[..., 3:] > 0, a[..., :3], 0).astype(F)) * a[..., 3:], N) / np.maximum(alpha, 1e-4)[..., None]
# the colour runs on under the transparent parts, so that no dark rim appears in the mipmaps
filled, weight = colour * (alpha > 0.02)[..., None], (alpha > 0.02).astype(F)
for r in (0.004, 0.012, 0.04, 0.12, 0.4):
    fc, fw = blur(filled * weight[..., None], r, SIZE), blur(weight, r, SIZE)
    hole = weight < 0.5
    ok = hole & (fw > 1e-3)
    filled[ok] = fc[ok] / fw[ok][..., None]
    weight = np.where(ok, 1.0, weight)
# deep between the blades it is dark
thick = blur(alpha, 0.03, SIZE)
filled = filled * (1 - 0.35 * smooth(0.5, 1.0, thick))[..., None]
# thin blades would vanish in the distance: alpha is a little fuller than the true cover
alpha = np.clip(alpha * 1.35, 0, 1)
out = np.dstack([to8(srgb(filled), rng), to8(alpha)])
out = np.flipud(out)                                                  # rows grow with v
tmp = os.path.join(SCRATCH, 'turf.png')
Image.fromarray(out).save(tmp)
path = os.path.join(OUT, 'turf_albedo.webp')
subprocess.run(['cwebp', '-quiet', '-m', '6', '-mt', '-exact', '-q', '80', '-alpha_q', '90', tmp, '-o', path], check=True)
grey = Image.new('RGBA', (N, N), (122, 84, 58, 255))
grey.alpha_composite(Image.fromarray(np.flipud(out).copy()))
grey.convert('RGB').save(os.path.join(SCRATCH, 'turf_crop.png'))
print('turf %d px  file %d kB' % (N, os.path.getsize(path) // 1024))
print('done %.0fs' % (time.time() - t0))
