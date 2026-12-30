"""The rainforest from above: closed crowns of many kinds with a few emergents."""
import math

from canopykit import TILE, pack

# Plant, crown radius at scale 1, how many to try, scale range.
KINDS = [
    ('tree_cho', 5.0, 26, (0.86, 1.22)), ('tree_de', 4.9, 24, (0.86, 1.2)), ('tree_rang', 4.2, 24, (0.9, 1.25)), ('tree_troi', 3.6, 9, (1.0, 1.2)),
    ('tree_deo', 3.9, 46, (0.95, 1.45)), ('tree_soi', 3.7, 24, (0.95, 1.3)), ('vine_domeA', 2.2, 14, (1.3, 2.0)), ('tree_non2', 1.7, 60, (1.0, 1.6)), ('tree_non', 1.8, 60, (1.0, 1.5)), ('vine_domeA', 2.2, 24, (1.0, 1.5)),
]


def layout():
    placed, rng = pack('canopy-2', KINDS, lambda r: 0.76 if r > 3 else 0.7)
    # Crown tops follow gentle swells, a few emergents stand above.
    for q in placed:
        x, y = q['p'] / TILE * math.tau
        swell = 1.6 * math.sin(x + 0.8) + 1.3 * math.cos(y * 2 + 0.4) + 1.0 * math.sin(x * 2 - y)
        q['top'] = 17.5 + swell + rng.uniform(-1.6, 1.6) + (2.6 if q['name'] == 'tree_troi' else 0) - (4.5 if q['r'] < 3 else 0)
        k = math.exp(rng.normal(0, 0.2))
        warm = rng.normal(0.0, 0.08)
        q['tint'] = [k * (1 + warm), k * (1 + 0.25 * warm), k * (1 - 0.8 * warm)]
        if q['name'].startswith('vine'):
            q['tint'] = [0.98 * k, 1.06 * k, 1.0 * k]
    big = [q for q in placed if q['r'] > 3.4]
    rust, gold, pale = (big[int(i)] for i in rng.permutation(len(big))[:3])
    rust['tint'], gold['tint'], pale['tint'] = [1.42, 0.98, 0.72], [1.32, 1.22, 0.78], [1.18, 1.2, 1.15]
    return placed


# Brightness and saturation of the finished picture.
GRADE = dict(light=0.68, saturation=0.88)
