"""The hill forest from above: round broad-leaved crowns, dark flat pines in loose groups, and here and there the pale fountain of a bamboo."""
import math

import numpy as np

from barkkit import lay, tile_noise
from canopykit import TILE, pack
from leafkit import rng_for, smooth, srgb

# Plant, crown radius at scale 1, how many to try, scale range. The hawthorn stands for the broad-leaved trees: the same kind of crown, twice as big.
KINDS = [
    ('son_tra', 2.1, 58, (1.75, 2.5)), ('thong_A', 3.3, 26, (0.85, 1.15)), ('tre_A', 3.4, 7, (0.75, 0.95)), ('son_tra', 2.1, 90, (1.15, 1.7)), ('thong_B', 1.9, 34, (0.8, 1.2)), ('son_tra', 2.1, 90, (0.7, 1.0)),
]


def layout():
    placed, rng = pack('canopy-terraces', KINDS, lambda r: 0.8 if r > 2 else 0.86)
    for q in placed:
        x, y = q['p'] / TILE * math.tau
        swell = 1.3 * math.sin(x + 2.1) + 1.1 * math.cos(y * 2 + 1.4) + 0.8 * math.sin(x * 2 - y)
        q['top'] = 15 + swell + rng.uniform(-1.6, 1.6) + (2.5 if q['name'] == 'thong_A' else 0) - (4 if q['r'] < 2.6 else 0)
        k = math.exp(rng.normal(0, 0.2))
        warm = rng.normal(0.0, 0.09)
        q['tint'] = [k * (1 + warm), k * (1 + 0.25 * warm), k * (1 - 0.8 * warm)]
        if q['name'] == 'son_tra':
            # Greener and fuller than the grey leaves of the garden tree.
            q['tint'] = [q['tint'][0] * 0.86, q['tint'][1] * 0.98, q['tint'][2] * 0.72]
    crowns = [q for q in placed if q['name'] == 'son_tra' and q['r'] > 3.6]
    for q, t in zip((crowns[int(i)] for i in rng.permutation(len(crowns))), ([1.3, 1.0, 0.5], [1.22, 1.14, 0.55], [0.62, 0.74, 0.6])):
        q['tint'] = t
    return placed


def ground(shape):
    """Linear colour of what shows between the crowns: shrubs and grass in half shade."""
    rng = rng_for('canopy-terraces-ground')
    n = lambda c, o=4: tile_noise(shape, (c, c), rng, o)
    broad, fine = n(7), n(90, 3)
    col = np.ones(shape + (3,)) * srgb('#4E5A2A') * (0.6 + 0.6 * fine)[..., None]
    col = lay(col, '#7D7440', smooth(0.5, 0.72, broad) * smooth(0.35, 0.6, fine) * 0.7)
    return lay(col, '#38431F', smooth(0.5, 0.75, n(18)) * 0.7)


# Brightness and saturation of the finished picture.
GRADE = dict(light=0.8, saturation=0.95)
