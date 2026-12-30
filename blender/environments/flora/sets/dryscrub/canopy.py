"""The scrub from above: round shrubs of every size with their shadow between them, a few small trees, and grit and straw in the gaps."""
import math

import numpy as np

from barkkit import lay, tile_noise
from canopykit import TILE, pack
from leafkit import rng_for, smooth, srgb

# Plant, crown radius at scale 1, how many to try, scale range.
KINDS = [
    ('tree_coc', 2.5, 13, (0.75, 1.1)), ('tree_coc_bare', 2.3, 6, (0.7, 1.0)),
    ('scrub_thorn', 1.4, 95, (1.15, 1.75)), ('scrub_thorn', 1.4, 240, (0.7, 1.15)), ('scrub_bare', 0.95, 85, (0.8, 1.5)), ('scrub_low', 0.62, 620, (0.8, 1.8)),
]
# Metres of a plant at scale 1, so that all of them stand on the same ground.
HEIGHT = dict(tree_coc=5.5, tree_coc_bare=5.5, scrub_thorn=2.6, scrub_bare=1.8, scrub_low=0.7)
# The kit takes the ground between the plants for 0.6 of the lowest leaf.
FOOT = 0.6


def layout():
    # Shrubs grow in clumps, one into the other; the low ones close up to them.
    placed, rng = pack('canopy-dryscrub', KINDS, lambda r: 0.72 if r < 1.6 else 0.95)
    for q in placed:
        q['top'] = FOOT + HEIGHT[q['name']] * q['s'] + rng.uniform(-0.12, 0.02)
        k = math.exp(rng.normal(0, 0.2))
        dry = rng.normal(0.0, 0.1) + (0.12 if rng.random() < 0.12 else 0)
        q['tint'] = [k * (1 + 1.3 * dry), k * (1 + 0.35 * dry), k * (1 - 0.7 * dry)]
    return placed


def ground(shape):
    """Linear colour of what shows between the shrubs: pale grit, straw where it is level, a little red earth."""
    rng = rng_for('canopy-dryscrub-ground')
    n = lambda c, o=4: tile_noise(shape, (c, c), rng, o)
    broad, fine, grain = n(6), n(70, 3), n(220, 2)
    col = np.ones(shape + (3,)) * srgb('#A99A76') * (0.72 + 0.38 * fine + 0.18 * grain)[..., None]
    col = lay(col, '#938552', smooth(0.44, 0.62, broad) * smooth(0.35, 0.6, fine) * 0.85)
    col = lay(col, '#8C6A48', smooth(0.62, 0.78, n(9)) * 0.45)
    return lay(col, '#6C6448', smooth(0.62, 0.72, n(40, 3)) * 0.5)


# Brightness and saturation of the finished picture.
GRADE = dict(light=0.95, saturation=0.95)
