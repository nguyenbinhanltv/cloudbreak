"""Bark of the cloud forest. Hardly any of it is bare: moss sits on everything that stays wet. Painters return linear colour, height, depth, roughness."""
import math

import numpy as np

from barkkit import lay, plates, tile_noise
from leafkit import rng_for, smooth, srgb


def _cushions(shape, rng, across):
    """Moss as a surface: cushions of two sizes with dark clefts, each a fur of small shoots. Returns (height, light, cleft), 0..1."""
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    rows = round(across * h / w)
    a, _ = plates(shape, (rows, across), rng, ((n(rows * 2, across * 2, 3) - 0.5) * h / rows * 1.1, (n(rows * 2, across * 2, 3) - 0.5) * w / across * 1.1))
    b, tone = plates(shape, (rows * 3, across * 3), rng, ((n(rows * 4, across * 4, 2) - 0.5) * h / rows * 0.3, (n(rows * 4, across * 4, 2) - 0.5) * w / across * 0.3))
    fur = tile_noise(shape, (h // 7, w // 7), rng, 3, 0.8)
    big, small = smooth(0.0, 0.55, a), smooth(0.0, 0.5, b)
    height = 0.55 * big + 0.27 * small + 0.18 * fur
    light = np.clip(0.42 * big + 0.24 * small + 0.5 * (fur - 0.5) + 0.2 * tone + 0.1, 0, 1)
    return height, light, (1 - big) * 0.7 + (1 - small) * 0.3


def _green(shape, rng, light, cleft):
    """Colours of moss: olive in the shade, yellow-green on the crests, rusty where it died back."""
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    b = n(5, 3, 3)
    col = np.ones(shape + (3,)) * srgb('#565F33') * (0.45 + 1.0 * light)[..., None]
    col = lay(col, '#7E8548', smooth(0.62, 0.95, light) * 0.45)
    col = lay(col, '#6E6A34', smooth(0.52, 0.8, b) * 0.55)
    col = lay(col, '#3F5230', smooth(0.5, 0.25, b) * 0.5)
    col = lay(col, '#232A17', np.clip(cleft - 0.25, 0, 1) * 1.0)
    return col


def _mossy(shape, name, base, cover, across, crust=0.4):
    """Fissured grey bark; `cover` is the share under moss, thin crusts of lichen sit on the rest."""
    rng = rng_for(name)
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g = n(80, 30, 3), n(12, 8, 4)
    crack, tone = plates(shape, (12, 8), rng, ((g - 0.5) * 90, (n(10, 6, 3) - 0.5) * 30))
    body = smooth(0.0, 0.24, crack + 0.12 * (f - 0.5))
    bark = np.ones(shape + (3,)) * srgb(base) * (0.6 + 0.4 * tone + 0.45 * (f - 0.5))[..., None]
    bark = lay(bark, '#241F1A', (1 - body) * 0.85)
    ring = smooth(0.6, 0.68, n(16, 8, 4) + 0.1 * (f - 0.5))
    bark = lay(bark, '#A6A890', ring * crust * (0.6 + 0.8 * f))
    height, light, cleft = _cushions(shape, rng, across)
    moss = _green(shape, rng, light, cleft)
    b = n(6, 3, 5)
    k = np.quantile(b, 1 - cover)
    m = smooth(k - 0.03, k + 0.045, b + 0.05 * (f - 0.5))
    rim = np.clip(m * (1 - m) * 4, 0, 1)
    col = bark * (1 - m)[..., None] + moss * m[..., None]
    col = col * (1 - 0.35 * rim * (1 - m))[..., None]
    h = (0.32 * body + 0.05 * f) * (1 - m) + (0.42 + 0.58 * height) * m
    return col, h, 0.055, np.clip(0.8 + 0.16 * m + 0.05 * f - 0.2 * ring * (1 - m), 0, 1)


def _patches(shape, rng, col, height, cover, across, cells=(5, 3), weight=0.9):
    """Lays moss over a finished bark: real cushions with a ragged edge that thins out into single shoots."""
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    tall, light, cleft = _cushions(shape, rng, across)
    moss = _green(shape, rng, light, cleft)
    b = n(*cells, 5) + 0.16 * (tall - 0.5) + 0.1 * (n(cells[0] * 9, cells[1] * 9, 2) - 0.5)
    k = np.quantile(b, 1 - cover)
    m = smooth(k - 0.012, k + 0.02, b) * weight
    rim = np.clip(m * (1 - m) * 4, 0, 1)
    out = (col * (1 - m)[..., None] + moss * m[..., None]) * (1 - 0.3 * rim)[..., None]
    return out, height * (1 - m) + (0.45 + 0.55 * tall) * m, m


def _trunk(shape):
    return _mossy(shape, 'cf_trunk', '#6A6256', 0.74, 6)


def _limb(shape):
    col, h, _, r = _mossy(shape, 'cf_limb', '#5F574B', 0.72, 4, 0.5)
    return col, h, 0.03, r


def _tsuga(shape):
    """Old hemlock: deep upright furrows, ridges broken into long scales, grey with a purple-brown inside, lichen on the weather side."""
    rng = rng_for('cf_tsuga')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, b = n(90, 40, 3), n(16, 14, 4), n(4, 3, 4)
    crack, tone = plates(shape, (6, 8), rng, ((g - 0.5) * 150, (n(9, 8, 4) - 0.5) * 34))
    crack2, tone2 = plates(shape, (24, 12), rng, ((f - 0.5) * 20, (g - 0.5) * 24))
    body, inner = smooth(0.02, 0.32, crack + 0.1 * (f - 0.5)), smooth(0.0, 0.14, crack2)
    height = body * (0.62 + 0.16 * tone2 + 0.12 * inner) + 0.12 * f
    col = np.ones(shape + (3,)) * srgb('#6A5D53') * (0.7 + 0.14 * tone + 0.16 * tone2 + 0.4 * (f - 0.5))[..., None]
    col = lay(col, '#7F5D4B', smooth(0.55, 0.85, tone2 + 0.3 * (g - 0.5)) * 0.22)
    col = lay(col, '#2E2220', (1 - body) * 0.88)
    crust = smooth(0.54, 0.64, b + 0.25 * (g - 0.5) + 0.16 * (f - 0.5)) * body
    col = lay(col, '#8C927F', crust * 0.36)
    col, height, _ = _patches(shape, rng, col, height, 0.2, 8, (5, 4))
    return col, height, 0.034, np.clip(0.86 + 0.1 * f, 0, 1)


def _pomu(shape):
    """Fokienia: thin grey-red bark that peels in long narrow strips."""
    rng = rng_for('cf_pomu')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    h, w = shape
    f, fibre, g = n(60, 50, 3), tile_noise(shape, (4, 60), rng, 3, 0.7), n(9, 5, 4)
    crack, tone = plates(shape, (4, 13), rng, ((g - 0.5) * 160, (n(6, 5, 4) - 0.5) * 36))
    body = smooth(0.0, 0.3, crack)
    height = body * (0.35 + 0.5 * tone) + 0.2 * fibre
    col = np.ones(shape + (3,)) * srgb('#765749') * (0.62 + 0.24 * tone + 0.5 * (fibre - 0.5) + 0.2 * f)[..., None]
    col = lay(col, '#96877B', smooth(0.46, 0.75, tone + 0.5 * (g - 0.5)) * 0.34)
    col = lay(col, '#33211D', (1 - body) * 0.8)
    col, height, _ = _patches(shape, rng, col, height, 0.16, 8, (5, 3))
    return col, height, 0.016, np.clip(0.8 + 0.12 * f, 0, 1)


def _dq(shape):
    """Rhododendron: thin red-brown skin that comes off in small upright flakes, moss in the crooks."""
    rng = rng_for('cf_dq')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, fibre = n(70, 14, 3), n(12, 4, 4), n(10, 22, 3)
    crack, tone = plates(shape, (18, 9), rng, ((g - 0.5) * 70, (n(9, 4, 3) - 0.5) * 16))
    body = smooth(0.0, 0.3, crack + 0.2 * (f - 0.5))
    peel = smooth(0.6, 0.8, tone + 0.5 * (g - 0.5))
    col = np.ones(shape + (3,)) * srgb('#74493A') * (0.72 + 0.22 * tone + 0.4 * (fibre - 0.5) + 0.3 * (f - 0.5))[..., None]
    col = lay(col, '#9C7660', peel * body * 0.5)
    col = lay(col, '#3A251E', (1 - body) * 0.5)
    height = 0.35 * body * (0.6 + 0.4 * tone) + 0.15 * fibre - 0.12 * peel
    col, height, m = _patches(shape, rng, col, height, 0.3, 4, (6, 2))
    return col, height, 0.012, np.clip(0.6 + 0.14 * f + 0.25 * m, 0, 1)


def _dao(shape):
    """Wild peach: dark ringed bark almost gone under grey lichen in rosettes."""
    rng = rng_for('cf_dao')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g = n(60, 16, 3), n(26, 3, 3)
    col = np.ones(shape + (3,)) * srgb('#594339') * (0.65 + 0.5 * g + 0.3 * (f - 0.5))[..., None]
    crust, tone = plates(shape, (20, 6), rng, ((n(20, 6, 3) - 0.5) * 44, (n(24, 8, 3) - 0.5) * 22))
    m = smooth(0.4, 0.5, n(9, 3, 5) + 0.12 * (f - 0.5)) * (0.55 + 0.45 * smooth(0.0, 0.2, crust)) * smooth(0.1, 0.3, tone + 0.4 * (f - 0.5))
    col = lay(col, '#8E9082', m * (0.6 + 0.25 * tone))
    col = lay(col, '#A8AA94', m * smooth(0.5, 0.9, tone + 0.8 * (f - 0.5)) * 0.55)
    height = 0.4 * g + 0.3 * m * (0.6 + 0.6 * f)
    col, height, k = _patches(shape, rng, col, height, 0.2, 4, (6, 2))
    return col, height, 0.012, np.clip(0.76 + 0.14 * f, 0, 1)


def _dead(shape):
    """Wood that has stood without bark for decades: silver, grain twisting round the trunk, cracks, black where fire or rot sat."""
    rng = rng_for('cf_dead')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    grain, crack, f = n(3, 30, 3), n(2, 12, 3), n(40, 20, 3)
    # The grain winds to and fro, so that the picture still repeats.
    twist = lambda img: np.stack([np.roll(row, int(round((0.16 * math.sin(i / h * math.tau) + 0.05 * math.sin(i / h * math.tau * 3 + 1)) * w))) for i, row in enumerate(img)])
    grain, crack, fine = twist(grain), twist(crack), twist(n(4, 34, 2))
    split = np.maximum(smooth(0.62, 0.68, crack), smooth(0.68, 0.76, fine) * 0.7)
    stain = n(4, 3, 4)
    col = np.ones(shape + (3,)) * srgb('#A39C90') * (0.58 + 0.62 * grain + 0.16 * (f - 0.5))[..., None]
    col = lay(col, '#776453', smooth(0.55, 0.75, stain) * 0.5)
    col = lay(col, '#8E9682', smooth(0.62, 0.74, n(6, 5, 4) + 0.1 * f) * 0.5)
    col = lay(col, '#2A2420', split * 0.85)
    return col, 0.5 * grain + 0.1 * f - 0.65 * split, 0.014, np.clip(0.74 + 0.12 * f, 0, 1)


def _cane(shape):
    """Bamboo cane: smooth, a ring at every node, a pale bloom below it, old sheaths."""
    rng = rng_for('cf_cane')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    knots = 6
    y = (np.arange(h) + 0.5)[:, None] / h * knots
    q = y - np.floor(y)
    node = np.exp(-(np.minimum(q, 1 - q) / 0.03) ** 2) * np.ones(shape)
    bloom = smooth(0.0, 0.03, q) * (1 - smooth(0.04, 0.2, q)) * np.ones(shape)
    f, g, fibre = n(40, 8, 3), n(6, 2, 3), n(2, 20, 2)
    col = np.ones(shape + (3,)) * srgb('#8C8F4C') * (0.78 + 0.3 * g + 0.2 * (fibre - 0.5))[..., None]
    col = lay(col, '#B6A668', smooth(0.45, 0.8, g) * 0.6)
    col = lay(col, '#C9C7A0', bloom * 0.5)
    col = lay(col, '#4E3D26', node * 0.75)
    col = lay(col, '#8E9682', smooth(0.62, 0.74, n(14, 3, 4)) * 0.45)
    return col, 0.8 * node + 0.05 * fibre, 0.004, np.clip(0.42 + 0.25 * f + 0.2 * node, 0, 1)


def _pelt(shape):
    """Moss alone, for cushions on stones, walls and the forest floor."""
    rng = rng_for('cf_pelt')
    height, light, cleft = _cushions(shape, rng, 5)
    f = tile_noise(shape, (30, 20), rng, 3)
    return _green(shape, rng, light, cleft), height, 0.03, np.clip(0.88 + 0.1 * f, 0, 1)


# Painter and real size in metres, width and height.
BARKS = {
    'bark_moss': (_trunk, (1.5, 3.0)), 'bark_limb': (_limb, (0.62, 2.48)), 'bark_dq': (_dq, (0.4, 1.6)), 'bark_dao': (_dao, (0.45, 1.8)),
    'bark_tsuga': (_tsuga, (1.5, 3.0)), 'bark_pomu': (_pomu, (1.2, 2.4)), 'bark_dead': (_dead, (0.8, 3.2)), 'bark_twig': (_limb, (0.62, 2.48)), 'bark_cane': (_cane, (0.12, 1.5)), 'pelt': (_pelt, (0.7, 1.05)),
}
