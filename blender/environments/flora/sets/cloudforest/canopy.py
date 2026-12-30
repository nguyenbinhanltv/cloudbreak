"""The cloud forest from above: a closed, bumpy roof of small-leaved crowns, dark spires of conifers through it, moss below."""
import math

import numpy as np

from canopykit import TILE, pack
from barkkit import lay, tile_noise
from leafkit import rng_for, smooth, srgb

# Plant, crown radius at scale 1, how many to try, scale range.
KINDS = [
    ('oak_moss_A', 4.9, 40, (0.82, 1.16)), ('tsuga', 3.3, 9, (0.8, 1.1)), ('pomu', 2.1, 13, (0.8, 1.15)),
    ('oak_moss_A', 4.6, 40, (0.6, 0.85)), ('oak_moss_B', 3.4, 60, (0.75, 1.15)), ('do_quyen_tree', 2.1, 90, (0.8, 1.35)),
]


def layout():
    placed, rng = pack('canopy-cloudforest', KINDS, lambda r: 0.78 if r > 3 else 0.72)
    for q in placed:
        x, y = q['p'] / TILE * math.tau
        swell = 1.3 * math.sin(x + 0.5) + 1.1 * math.cos(y * 2 + 1.1) + 0.8 * math.sin(x * 2 + y)
        spire = q['name'] in ('tsuga', 'pomu')
        # The conifers stand well above the oaks, tree rhododendrons fill the holes below them.
        q['top'] = 15.0 + swell + rng.uniform(-1.4, 1.4) + (rng.uniform(2.5, 5.0) if spire else 0) - (4.2 if q['name'] == 'do_quyen_tree' else 0)
        k = math.exp(rng.normal(0, 0.2))
        warm = rng.normal(0.0, 0.07)
        q['tint'] = [k * (1 + warm), k * (1 + 0.25 * warm), k * (1 - 0.8 * warm)]
    # Two crowns in young red-brown leaf, one pale one.
    big = [q for q in placed if q['name'] == 'oak_moss_A']
    young, late, pale = (big[int(i)] for i in rng.permutation(len(big))[:3])
    young['tint'], late['tint'], pale['tint'] = [1.55, 0.95, 0.72], [1.3, 1.05, 0.8], [1.2, 1.24, 1.12]
    return placed


def ground(shape):
    """Linear colour of what shows between the crowns: wet litter and moss."""
    rng = rng_for('canopy-cloudforest-ground')
    n = lambda c, o=4: tile_noise(shape, (c, c), rng, o)
    col = np.ones(shape + (3,)) * srgb('#2A2119') * (0.7 + 0.6 * n(90, 3))[..., None]
    return lay(col, '#4A5224', smooth(0.42, 0.64, n(11)) * 0.85)


# Brightness and saturation of the finished picture.
GRADE = dict(light=0.72, saturation=0.92)
