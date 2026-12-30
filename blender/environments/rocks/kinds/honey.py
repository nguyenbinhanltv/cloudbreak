"""
Granite of a hot dry coast, cut open by a road: blocks that weathered round in their joints before anybody dug here (woolsack
weathering), whole corestones between them in rotten rock, sheets that peel off, storeys set back from each other.
"""

# See kinds/granite.py. loaf = `round` is a share of the size of each block, so that all of them are worn alike; open = how deep the
# joints gape behind the faces, share of the size; stray = how far joints leave their direction; sheets = (where, thickness) of skins
# that have come off; stones = whole boulders in the wall: x, z of the middle, distance of the front behind the slope line, half width,
# half depth, half height.
WORN = dict(loaf=True, stray=0.24, chips=1.4)
CUTS = {
    # woolsacks on two storeys, a great one in the middle
    'honey_a': dict(WORN, seed=511, width=15.0, joints=((9, 1.0), (72, 0.7), (-66, 0.5)), size=(3.6, 0.55), setback=0.50, depth=0.40, round=(0.26, 0.50), open=0.55, crest=1.25,
                    ledges=((4.5, 0.55),), sheets=((0.9, 0.09),), stones=((-4.6, 5.9, 0.35, 2.5, 2.1, 1.9), (3.1, 6.6, 0.60, 2.0, 1.7, 1.7), (0.4, 1.9, 0.25, 2.2, 1.8, 1.6), (6.2, 2.4, 0.45, 1.3, 1.2, 1.3))),
    # a bald back: few great sheets, one long joint across it, boulders on top
    'honey_b': dict(WORN, seed=527, width=17.0, joints=((-14, 1.0), (62, 0.55), (-74, 0.3)), size=(6.4, 0.40), setback=0.45, depth=0.5, round=(0.16, 0.32), open=0.50, crest=1.2,
                    sheets=((0.55, 0.11), (-0.35, 0.09)), stones=((-5.4, 7.1, 0.55, 2.4, 1.9, 1.75), (4.7, 7.5, 0.75, 2.0, 1.6, 1.6), (7.0, 1.6, 0.35, 1.6, 1.4, 1.4))),
    # leaning columns, their edges long gone
    'honey_c': dict(WORN, seed=536, width=12.0, joints=((78, 1.5), (-86, 0.4), (14, 0.5), (-28, 0.3)), size=(3.0, 0.55), setback=0.55, depth=0.35, round=(0.24, 0.42), open=0.60, crest=1.3,
                    stones=((3.4, 6.9, 0.55, 1.9, 1.6, 1.8), (-3.6, 2.2, 0.30, 1.6, 1.4, 1.9))),
    # three steps, small loaves below, whole boulders above
    'honey_d': dict(WORN, seed=549, width=14.0, joints=((-11, 1.3), (70, 0.7), (-62, 0.4)), size=(2.9, 0.6), setback=0.45, depth=0.34, round=(0.28, 0.50), open=0.55, crest=1.1,
                    ledges=((3.1, 0.40), (6.1, 0.55)), stones=((-3.9, 6.8, 0.80, 2.7, 2.0, 1.7), (1.9, 7.2, 0.95, 1.9, 1.6, 1.5), (4.6, 4.2, 0.55, 2.1, 1.7, 1.6), (-0.9, 3.9, 0.50, 1.4, 1.2, 1.1))),
    # one house-sized corestone in rotten rock
    'honey_e': dict(WORN, seed=558, width=12.5, joints=((12, 1.0), (-76, 0.8), (46, 0.4)), size=(2.3, 0.5), setback=0.45, depth=0.25, round=(0.30, 0.50), open=0.60, crest=1.2,
                    stones=((0.7, 4.3, 0.20, 3.7, 3.0, 3.3), (-4.2, 6.9, 0.60, 1.7, 1.5, 1.35), (-3.9, 1.5, 0.35, 1.5, 1.3, 1.2))),
    # split: two halves of a great boulder with a gap between them
    'honey_f': dict(WORN, seed=563, width=13.5, joints=((66, 1.1), (-18, 0.9), (-74, 0.4)), size=(4.4, 0.45), setback=0.60, depth=0.45, round=(0.20, 0.40), open=0.60, crest=1.35,
                    sheets=((0.3, 0.10),), stones=((3.7, 6.5, 0.50, 2.5, 2.0, 2.0), (-4.7, 3.0, 0.25, 1.9, 1.6, 2.2), (0.0, 7.6, 0.8, 1.4, 1.2, 1.1))),
}

# Lower left corner of every module in the pictures, metres; the same numbers stand in src/world/rocks/models.ts.
CELLS = dict(honey_b=(0.0, 0.0), honey_a=(17.5, 0.0), honey_c=(0.0, 11.0), honey_d=(12.5, 11.0), honey_e=(0.0, 22.0), honey_f=(13.0, 22.0))
