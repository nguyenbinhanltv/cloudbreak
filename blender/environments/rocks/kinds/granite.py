"""Jointed tropical granite: blocky cut faces, corestones, sheets coming out of the slope, outcrops worn by the sea."""

# The first kind; its files keep their short names.
FILES = dict(cuts='cliffs', relief='cliff_detail', mask='cliff_mask', loose='loose')

# Joint sets as (angle of the trace on the face in degrees, weight). 0 is level, positive rises along +X.
CUTS = {
    # blocky: the ordinary face of the pass
    'cliff_a': dict(seed=11, width=13.0, joints=((14, 1.0), (-76, 0.8), (62, 0.30)), size=(2.0, 0.95), setback=0.52, chips=3.0, depth=0.16, round=(0.03, 0.12), crest=0.7),
    # massive: a few great sheets, one long diagonal joint
    'cliff_b': dict(seed=29, width=16.0, joints=((-17, 1.0), (68, 0.7), (-52, 0.3)), size=(3.2, 0.75), setback=0.46, chips=5.0, depth=0.22, round=(0.05, 0.18), crest=0.6, flakes=0.8),
    # shattered: steep narrow columns
    'cliff_c': dict(seed=36, width=11.0, joints=((82, 1.6), (-66, 0.35), (9, 0.40)), size=(1.25, 0.95), setback=0.44, chips=1.8, depth=0.10, round=(0.015, 0.06), crest=0.9),
    # stepped: strong sheeting, ledges where ferns can hold
    'cliff_d': dict(seed=44, width=14.0, joints=((-9, 1.8), (73, 0.5), (-68, 0.30)), size=(1.8, 0.85), setback=0.40, chips=2.4, depth=0.13, round=(0.03, 0.13), crest=0.6, ledges=((2.9, 0.36), (5.4, 0.50))),
    # buttress beside a deep niche
    'cliff_e': dict(seed=59, width=10.0, joints=((20, 0.9), (-80, 0.9), (48, 0.35)), size=(1.9, 0.90), setback=0.48, chips=3.2, depth=0.18, round=(0.03, 0.12), crest=0.9, pillar=True),
}

# Lower left corner of every module in the pictures, metres; the same numbers stand in src/world/rocks/models.ts.
CELLS = dict(cliff_b=(0.0, 0.0), cliff_a=(16.5, 0.0), cliff_d=(0.0, 11.0), cliff_c=(14.5, 11.0), cliff_e=(0.0, 22.0))

# size = x, y, z of the block in metres; sink = share of the height below the ground line
LOOSE = {
    # corestones, from fist-to-chest size up to the house-sized ones
    'boulder_a': dict(seed=5, size=(1.05, 0.85, 0.72), sink=0.22, power=4.2, joints=6, steps=1, tris=(700, 240, 70)),
    'boulder_b': dict(seed=10, size=(1.7, 1.25, 1.15), sink=0.20, power=3.6, joints=8, steps=2, tris=(1000, 320, 90)),
    'boulder_c': dict(seed=15, size=(2.5, 2.1, 1.75), sink=0.18, power=4.0, joints=8, steps=3, tris=(1400, 450, 120)),
    'boulder_d': dict(seed=21, size=(3.4, 2.3, 2.5), sink=0.16, power=4.6, joints=9, steps=3, split=True, tris=(1800, 560, 150)),
    'boulder_e': dict(seed=33, size=(4.3, 3.5, 3.0), sink=0.16, power=3.4, joints=9, steps=4, tris=(2000, 620, 170)),
    'boulder_f': dict(seed=41, size=(5.2, 3.7, 4.1), sink=0.15, power=4.0, joints=10, steps=4, split=True, tris=(2400, 750, 190)),
    # slabs and ledges: sheets of granite coming out of a slope (long side along X, falling towards -Y)
    'slab_a': dict(seed=52, kind='sheets', size=(5.5, 4.2, 1.5), thick=0.62, sink=0.35, tris=(1800, 560, 150)),
    'slab_b': dict(seed=63, kind='sheets', size=(8.5, 5.0, 2.4), thick=0.85, sink=0.35, tris=(2400, 760, 190)),
    'ledge_a': dict(seed=75, kind='sheets', size=(11.0, 5.5, 3.6), thick=1.15, sink=0.32, tris=(3000, 950, 230)),
    # shore outcrops: jointed, rounded by the sea; the ground line is the still water level
    'shore_a': dict(seed=83, kind='shore', size=(14.0, 9.0, 4.2), blocks=(2.6, 0.7), sink=0.42, tris=(3600, 1100, 280)),
    'shore_b': dict(seed=95, kind='shore', size=(20.0, 11.0, 3.6), blocks=(5.0, 0.6), gone=0.16, sink=0.45, tris=(3800, 1200, 300)),
    'shore_c': dict(seed=102, kind='shore', size=(9.0, 8.0, 9.5), blocks=(2.8, 0.6), sink=0.26, stack=True, tris=(3400, 1050, 270)),
}
