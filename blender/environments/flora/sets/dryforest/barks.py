"""Bark of the dry forest below the pines. Painters return linear colour, height, depth in metres, roughness."""
import importlib.util
import os

import numpy as np

import floraset
from barkkit import lay, plates, tile_noise, warp
from leafkit import rng_for, smooth, srgb


def _block(shape):
    """Dipterocarps of dry places wear thick, fire-proof bark: dark, cut into long blocks by deep furrows, scorched near the ground."""
    rng = rng_for('forest_block')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, b = n(90, 44, 3), n(18, 12, 4), n(5, 4, 3)
    crack, tone = plates(shape, (9, 11), rng, ((g - 0.5) * 80, (n(8, 8, 3) - 0.5) * 44 + (f - 0.5) * 9))
    body = smooth(0.02, 0.34, crack + 0.1 * (f - 0.5))
    col = np.ones(shape + (3,)) * srgb('#6E5E50') * (0.6 + 0.3 * tone + 0.36 * f)[..., None]
    col = lay(col, '#8E8172', smooth(0.5, 0.7, b + 0.3 * (tone - 0.5)) * body * 0.65)
    col = lay(col, '#7A5A42', smooth(0.58, 0.78, g) * body * 0.5)
    col = lay(col, '#2A221C', (1 - body) * 0.88)
    return col, body * (0.75 + 0.2 * tone) + 0.14 * f, 0.026, np.clip(0.88 + 0.08 * f, 0, 1)


def _ash(shape):
    """Smooth ash-grey bark with fine cracks and pale patches where flakes came off; what stands bare in the lower forest."""
    rng = rng_for('forest_ash')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, b, c = n(70, 40, 3), n(16, 11, 4), n(6, 4, 4), n(5, 5, 4)
    b = warp(b, (g - 0.5) * 60, (c - 0.5) * 50)
    crack = smooth(0.66, 0.78, n(9, 34, 3)) * smooth(0.4, 0.6, g)
    col = np.ones(shape + (3,)) * srgb('#948D82') * (0.7 + 0.3 * f + 0.24 * g)[..., None]
    col = lay(col, '#B3ADA0', smooth(0.52, 0.66, b) * 0.7)
    col = lay(col, '#7C6C5C', smooth(0.58, 0.72, c) * 0.5)
    col = lay(col, '#4C443B', crack * 0.7)
    return col, 0.4 * f + 0.3 * smooth(0.52, 0.6, b) - 0.5 * crack, 0.007, np.clip(0.78 + 0.12 * f, 0, 1)


def _twig(shape):
    rng = rng_for('forest_twig')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    grain, f, g = n(5, 14, 3), n(60, 14, 3), n(12, 4, 3)
    knot = smooth(0.68, 0.8, n(22, 3, 2))
    col = np.ones(shape + (3,)) * srgb('#8A8176') * (0.62 + 0.4 * grain + 0.3 * (f - 0.5))[..., None]
    col = lay(col, '#A8A194', smooth(0.52, 0.72, g) * 0.5)
    col = lay(col, '#4A4138', np.maximum(smooth(0.6, 0.72, n(9, 12, 3)) * 0.6, knot * 0.5))
    return col, 0.5 * grain + 0.25 * f + 0.3 * knot, 0.006, np.clip(0.82 + 0.1 * f, 0, 1)


def _culm(shape):
    """Bamboo cane: four joints per picture, yellow-green with dry streaks, a pale ring under each joint and a dark one on it."""
    rng = rng_for('forest_culm')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    v = 1 - (np.arange(shape[0]) + 0.5)[:, None] / shape[0]
    q = (v * 4) % 1.0
    joint = np.exp(-((q - 0.5) / 0.018) ** 2)
    below = np.exp(-((q - 0.44) / 0.04) ** 2)
    fibre, g, b = n(3, 26, 3), n(10, 3, 3), n(5, 4, 4)
    col = np.ones(shape + (3,)) * srgb('#8A8C4A') * (0.78 + 0.26 * fibre + 0.2 * g)[..., None]
    col = lay(col, '#A79A5C', smooth(0.45, 0.7, b) * 0.6)
    col = lay(col, '#6B6A40', smooth(0.6, 0.8, n(6, 6, 3)) * 0.35)
    col = lay(col, '#BDB692', below * 0.55)
    col = lay(col, '#4E4A2C', joint * 0.8)
    return col, 0.1 * fibre + 0.9 * joint, 0.006, np.clip(0.42 + 0.16 * fibre + 0.2 * joint, 0, 1)


def _pine(shape):
    """The lower bark of the highland pine, for the trunk that the storm threw down."""
    spec = importlib.util.spec_from_file_location('pine_barks', os.path.join(floraset.HERE, 'sets', 'pine', 'barks.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.BARKS['bark_low'][0](shape)


# Painter and real size in metres, width and height.
BARKS = {'bark_block': (_block, (1.0, 2.0)), 'bark_ash': (_ash, (0.9, 1.8)), 'bark_twig': (_twig, (0.28, 1.12)), 'bark_culm': (_culm, (0.36, 1.44)), 'bark_pine': (_pine, (1.4, 2.8))}
