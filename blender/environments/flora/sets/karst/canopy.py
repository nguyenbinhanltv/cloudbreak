"""What grows on the limestone, seen from above: single grey shrubs and crooked trees with straw, earth and stone between them. No closed wood."""
import math

import numpy as np

from canopykit import TILE, pack
from barkkit import lay, tile_noise
from leafkit import rng_for, smooth, srgb

# Plant, crown radius at scale 1, how many to try, scale range. The shrubs lie far apart at the end so that they fill the gaps in clumps.
KINDS = [
    ('nghien', 4.6, 7, (0.55, 0.85)), ('stone_oak', 5.2, 3, (0.5, 0.75)), ('crag_tree', 2.3, 34, (0.8, 1.25)), ('crag_tree2', 1.9, 42, (0.8, 1.3)),
    ('crag_shrub', 1.05, 300, (1.5, 2.6)), ('crag_shrub', 1.05, 520, (0.8, 1.5)), ('grass_drift', 1.1, 420, (1.1, 2.0)),
]


def layout():
    placed, rng = pack('canopy-karst', KINDS, lambda r: 0.92 if r > 1.5 else 0.8)
    kept = []
    for q in placed:
        x, y = q['p'] / TILE * math.tau
        # Growth keeps together: belts along ledges and hollows, bare ground between.
        belt = math.sin(x + 1.1 * math.sin(y + 0.6)) + 0.8 * math.sin(2 * y - x + 2.1) + 0.6 * math.cos(3 * x + y)
        if q['name'] != 'grass_drift' and q['r'] < 2.6 and belt < rng.uniform(-1.1, 0.6):
            continue
        tall = dict(nghien=12.2, stone_oak=9.3, crag_tree=5.0, crag_tree2=3.8, crag_shrub=1.3, grass_drift=0.5)[q['name']]
        # All stand on level ground here; the big ones a little sunk so that the picture keeps its depth for the shrubs.
        q['top'] = 1.0 + tall * q['s'] * (0.62 if tall > 6 else 1.0) + 0.35 * math.sin(x + 0.8) + 0.3 * math.cos(2 * y + 0.4)
        k = math.exp(rng.normal(0, 0.16))
        warm = rng.normal(0.0, 0.08)
        q['tint'] = [k * (1 + warm), k * (1 + 0.25 * warm), k * (1 - 0.8 * warm)]
        kept.append(q)
    return kept


def ground(shape):
    """Linear colour of what shows between the crowns: trodden straw, red-brown earth, stones that come through."""
    rng = rng_for('canopy-karst-ground')
    n = lambda c, o=4: tile_noise(shape, (c, c), rng, o)
    broad, mid, fine = n(6), n(19), n(110, 3)
    col = np.ones(shape + (3,)) * srgb('#8C8159') * (0.7 + 0.6 * fine)[..., None]
    col = lay(col, '#6D5C3F', smooth(0.5, 0.68, broad) * 0.7)
    col = lay(col, '#6E7350', smooth(0.52, 0.7, mid) * smooth(0.35, 0.6, fine) * 0.6)
    stones = smooth(0.6, 0.68, n(34)) * smooth(0.45, 0.6, n(9))
    return lay(col, '#8E9290', stones * (0.6 + 0.4 * fine))


# Brightness and saturation of the finished picture.
GRADE = dict(light=0.9, saturation=0.92)
