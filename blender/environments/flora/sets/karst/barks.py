"""Bark of the trees on limestone. Painters return linear colour, height, depth in metres and roughness."""
import numpy as np

from barkkit import lay, plates, tile_noise, warp
from leafkit import rng_for, smooth, srgb


def _noise(shape, name):
    rng = rng_for(name)
    return rng, lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)


def _fir(shape):
    """China fir: long fibrous strips, red-brown where they lift, grey where they have hung for years."""
    rng, n = _noise(shape, 'karst_fir')
    h, w = shape
    f, g, b = n(40, 40, 3), n(10, 8, 4), n(4, 4, 3)
    x = (np.arange(w) / w)[None, :] + (n(3, 3, 3) - 0.5) * 0.12 + (g - 0.5) * 0.04
    strip = np.abs(np.sin(x * 11 * np.pi + (n(2, 4, 3) - 0.5) * 2.5))
    fibre = n(5, 60, 3)
    ends = smooth(0.62, 0.72, n(9, 13, 3))
    height = np.clip(strip ** 0.6, 0, 1) * (0.75 + 0.25 * fibre) - 0.35 * ends * strip
    col = np.ones(shape + (3,)) * srgb('#695248') * (0.55 + 0.4 * strip + 0.3 * (fibre - 0.5))[..., None]
    col = lay(col, '#7F604E', smooth(0.5, 0.75, n(7, 12) + 0.2 * (fibre - 0.5)) * strip * 0.6)
    col = lay(col, '#8B837A', smooth(0.5, 0.7, b + 0.25 * (fibre - 0.5)) * strip * 0.65)
    col = lay(col, '#33251F', (1 - smooth(0.05, 0.35, strip)) * 0.75)
    return col, height, 0.014, np.clip(0.84 + 0.1 * f, 0, 1)


def _grey(shape):
    """Old broad-leaved trees on rock: hard grey-brown bark in small scales, pale lichen on one side, dark runs of water."""
    rng, n = _noise(shape, 'karst_grey')
    f, g = n(54, 34, 3), n(12, 9, 4)
    crack, tone = plates(shape, (26, 13), rng, ((g - 0.5) * 60, (n(9, 9, 3) - 0.5) * 34))
    body = smooth(0.0, 0.22, crack + 0.12 * (f - 0.5))
    col = np.ones(shape + (3,)) * srgb('#756B5E') * (0.62 + 0.26 * tone + 0.36 * f)[..., None]
    col = lay(col, '#A7A598', smooth(0.5, 0.64, n(5, 4) + 0.24 * (f - 0.5)) * body * 0.75)
    col = lay(col, '#6E7355', smooth(0.56, 0.72, n(6, 5) + 0.2 * (g - 0.5)) * 0.5)
    col = lay(col, '#3B352E', smooth(0.56, 0.8, n(2, 15)) * 0.5)
    col = lay(col, '#2F2924', (1 - body) * 0.6)
    return col, 0.62 * body + 0.2 * tone + 0.2 * f, 0.009, np.clip(0.82 + 0.1 * f, 0, 1)


def _crag(shape):
    """Trees that grew slowly in a crack: twisted grain, deep furrows, silver where the bark has gone."""
    rng, n = _noise(shape, 'karst_crag')
    h, w = shape
    f, g = n(48, 30, 3), n(12, 8, 4)
    y = (np.arange(h) / h)[:, None]
    x = (np.arange(w) / w)[None, :] + y + (n(4, 3, 4) - 0.5) * 0.16 + (g - 0.5) * 0.05
    fur = np.abs(np.sin(x * 8 * np.pi))
    fine = np.abs(np.sin(x * 21 * np.pi + (f - 0.5) * 2))
    ridge = np.clip(fur ** 0.7 * 0.75 + fine * 0.25, 0, 1)
    breaks = smooth(0.6, 0.76, n(20, 10, 3))
    height = ridge * (1 - 0.4 * breaks) + 0.2 * f
    col = np.ones(shape + (3,)) * srgb('#6B6056') * (0.45 + 0.62 * np.clip(height, 0, 1.2))[..., None]
    col = lay(col, '#A39D90', smooth(0.52, 0.68, n(4, 4) + 0.2 * (fine - 0.5)) * (0.35 + 0.65 * ridge) * 0.8)
    col = lay(col, '#8C7A4E', smooth(0.66, 0.78, n(9, 8)) * 0.35)
    col = lay(col, '#2A2420', (1 - smooth(0.05, 0.4, ridge)) * 0.7)
    return col, height, 0.014, np.clip(0.8 + 0.12 * f, 0, 1)


def _plum(shape):
    """Fruit trees: dark, tight, with level rows of lenticels, crusts of grey lichen."""
    rng, n = _noise(shape, 'karst_plum')
    f, g = n(50, 12, 3), n(14, 5, 3)
    rows = smooth(0.6, 0.74, n(44, 4, 2)) * smooth(0.4, 0.6, n(12, 6, 2))
    split = smooth(0.66, 0.8, n(6, 7, 3))
    col = np.ones(shape + (3,)) * srgb('#544A45') * (0.6 + 0.4 * f + 0.3 * g)[..., None]
    col = lay(col, '#8D7B6A', rows * 0.6)
    col = lay(col, '#9C9F90', smooth(0.54, 0.64, n(9, 4) + 0.25 * (f - 0.5)) * 0.7)
    col = lay(col, '#241E1C', split * 0.6)
    return col, 0.4 * f + 0.25 * rows + 0.3 * g - 0.5 * split, 0.006, np.clip(0.72 + 0.12 * f, 0, 1)


def _twig(shape):
    """Limbs of the conifers."""
    rng, n = _noise(shape, 'karst_twig')
    f, g = n(56, 10, 3), n(14, 5, 3)
    crack, tone = plates(shape, (40, 5), rng, ((f - 0.5) * 20, (g - 0.5) * 24))
    body = smooth(0.0, 0.22, crack)
    col = np.ones(shape + (3,)) * srgb('#685448') * (0.55 + 0.45 * tone + 0.3 * f)[..., None]
    col = lay(col, '#9B9488', smooth(0.54, 0.7, g) * 0.5)
    col = lay(col, '#2C221C', (1 - body) * 0.65)
    return col, 0.7 * body + 0.3 * f, 0.007, np.clip(0.82 + 0.1 * f, 0, 1)


def _cane(shape):
    """Dead maize stalk: straw with purple stains, a dark ring at every knot."""
    rng, n = _noise(shape, 'karst_cane')
    h, w = shape
    y = (np.arange(h) / h)[:, None] * np.ones(shape)
    knot = np.abs((y * 6) % 1 - 0.5) * 2
    ring = smooth(0.93, 0.985, knot)
    fibre, g = n(3, 26, 3), n(8, 4, 3)
    col = np.ones(shape + (3,)) * srgb('#B29A6C') * (0.72 + 0.36 * fibre + 0.2 * (g - 0.5))[..., None]
    col = lay(col, '#7D5A48', smooth(0.52, 0.75, g + 0.2 * smooth(0.5, 1, knot)) * 0.6)
    col = lay(col, '#4F3A28', ring * 0.8)
    return col, 0.3 * fibre + 0.7 * smooth(0.86, 0.97, knot), 0.0025, np.clip(0.62 + 0.15 * fibre, 0, 1)


# Painter and real size in metres, width and height.
BARKS = {'bark_fir': (_fir, (0.9, 1.8)), 'bark_grey': (_grey, (1.2, 2.4)), 'bark_crag': (_crag, (0.8, 1.6)), 'bark_plum': (_plum, (0.4, 1.6)), 'bark_twig': (_twig, (0.35, 1.4)), 'corn_cane': (_cane, (0.12, 1.0))}
