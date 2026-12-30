"""The dry forest from above in February: bare grey crowns and rust-red ones, thin enough that the litter shows through everywhere."""
import math

import numpy as np

from barkkit import lay, tile_noise
from canopykit import TILE, pack
from leafkit import rng_for, smooth, srgb

# Plant, crown radius at scale 1, how many to try, scale range.
KINDS = [
    ('dry_tree_a', 3.1, 30, (0.8, 1.15)), ('dry_tree_b', 3.0, 44, (0.8, 1.15)), ('dry_tree_a2', 1.9, 34, (0.8, 1.2)), ('dry_tree_b2', 1.9, 46, (0.8, 1.2)),
]


def layout():
    placed, rng = pack('canopy-dryforest', KINDS, lambda r: 0.86)
    for q in placed:
        x, y = q['p'] / TILE * math.tau
        q['top'] = 11 + 0.8 * math.sin(x + 0.8) + 0.7 * math.cos(y * 2 + 0.4) + rng.uniform(-1.6, 1.0) - (1.5 if q['r'] < 2.2 else 0)
        k = math.exp(rng.normal(0, 0.16))
        warm = rng.normal(0.0, 0.1)
        q['tint'] = [k * (1 + warm), k * (1 + 0.2 * warm), k * (1 - 0.8 * warm)]
    return placed


def ground(shape):
    """Linear colour of what shows between the crowns: fallen leaves, straw, and shrubs that are still olive."""
    rng = rng_for('canopy-dryforest-ground')
    n = lambda c, o=4: tile_noise(shape, (c, c), rng, o)
    broad, fine, grain = n(7), n(80, 3), n(200, 2)
    col = np.ones(shape + (3,)) * srgb('#8C6F50') * (0.7 + 0.4 * fine + 0.2 * grain)[..., None]
    col = lay(col, '#A88A56', smooth(0.45, 0.64, broad) * 0.7)
    col = lay(col, '#8E5534', smooth(0.62, 0.78, n(11)) * 0.4)
    shrub = smooth(0.58, 0.66, n(26, 3))
    return lay(col, '#4E5133', shrub * (0.5 + 0.5 * smooth(0.3, 0.6, fine)) * 0.8)


# Brightness and saturation of the finished picture.
GRADE = dict(light=0.85, saturation=0.95)
