"""Leaf atlases of the terraces between Tú Lệ and Mù Cang Chải at the end of September.

rice    ripe, late and cut rice: hills, ears, rows, the field seen from above, sheaves
verge   what grows beside the road and on the banks: miscanthus, daisies, maize, short grass
grove   giant bamboo, slender bamboo, mountain pine, hawthorn (sơn tra)
Each atlas has its pictures in a file of its own.
"""
from cellkit import COMMON_SKINS
from floraset import current

# The skins are the real colours: pack_atlas.py takes out what the game's leaf shader puts on top.
TRUE_COLOUR = True

PARTS = [current().module(name) for name in ('cells_rice', 'cells_verge', 'cells_grove') if current().has(name)]


def merged(what):
    out = {}
    for p in PARTS:
        out.update(getattr(p, what))
    return out


LAYOUT = merged('LAYOUT')
SKINS = {**COMMON_SKINS, **merged('SKINS')}
REACH = merged('REACH')
CELLS = merged('CELLS')
