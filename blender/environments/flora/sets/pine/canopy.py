"""The pine forest from above: open flat crowns of nearly one kind, and dry grass and needles between them."""
import math

import numpy as np

from canopykit import TILE, pack
from barkkit import lay, tile_noise
from leafkit import rng_for, smooth, srgb

# Plant, crown radius at scale 1, how many to try, scale range.
KINDS = [
    ('pine_old', 4.6, 44, (0.85, 1.2)), ('pine_tall', 3.5, 80, (0.85, 1.2)), ('pine_mid', 3.6, 80, (0.75, 1.15)), ('pine_young', 1.5, 40, (0.8, 1.3)),
]


def layout():
    placed, rng = pack('canopy-pine', KINDS, lambda r: 0.8 if r > 2 else 1.0)
    for q in placed:
        x, y = q['p'] / TILE * math.tau
        swell = 1.2 * math.sin(x + 0.8) + 1.0 * math.cos(y * 2 + 0.4)
        # Young trees stand in the gaps, well below the others.
        q['top'] = 24 + swell + rng.uniform(-3.0, 2.0) - (13 if q['r'] < 2.4 else 0)
        k = math.exp(rng.normal(0, 0.16))
        warm = rng.normal(0.0, 0.07)
        q['tint'] = [k * (1 + warm), k * (1 + 0.25 * warm), k * (1 - 0.8 * warm)]
    return placed


def ground(shape):
    """Linear colour of what shows between the crowns."""
    rng = rng_for('canopy-pine-ground')
    n = lambda c, o=4: tile_noise(shape, (c, c), rng, o)
    broad, fine = n(7), n(90, 3)
    col = np.ones(shape + (3,)) * srgb('#7F6F47') * (0.75 + 0.5 * fine)[..., None]
    col = lay(col, '#7A5A3C', smooth(0.42, 0.62, broad) * 0.8)
    return lay(col, '#5E6A3A', smooth(0.55, 0.75, n(16)) * smooth(0.4, 0.6, fine) * 0.7)


# Brightness and saturation of the finished picture.
GRADE = dict(light=0.78, saturation=0.95)
