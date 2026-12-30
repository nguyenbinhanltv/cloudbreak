"""Limestone: beds and upright joints, edges sharp as blades, channels that rain has dissolved down every face."""

# See kinds/granite.py. flutes = metres between the channels, and their depth. worn = how far weather has rounded the edges.
CUTS = {
    # bedded: thick level beds broken by upright joints
    'karst_a': dict(seed=111, width=14.0, joints=((3, 1.0), (87, 0.9), (-68, 0.25)), size=(2.1, 0.85), setback=0.56, chips=2.4, depth=0.15, round=(0.008, 0.035), crest=1.0, worn=0.25, flutes=(0.34, 0.075)),
    # massive: one great wall, fluted from top to bottom
    'karst_b': dict(seed=124, width=17.0, joints=((85, 1.3), (-5, 0.45), (-74, 0.3)), size=(3.6, 0.65), setback=0.52, chips=3.0, depth=0.18, round=(0.008, 0.04), crest=1.1, worn=0.3, flutes=(0.46, 0.125)),
    # pillars between open joints
    'karst_c': dict(seed=133, width=12.0, joints=((88, 1.8), (-82, 0.5), (4, 0.4)), size=(1.35, 0.8), setback=0.55, chips=2.0, depth=0.12, round=(0.006, 0.03), crest=1.2, worn=0.2, pillar=True, flutes=(0.30, 0.07)),
    # stepped: beds that spring back, with room for shrubs
    'karst_d': dict(seed=147, width=13.0, joints=((-4, 1.7), (84, 0.7), (70, 0.2)), size=(1.9, 0.8), setback=0.42, chips=2.2, depth=0.13, round=(0.008, 0.035), crest=0.9, worn=0.25, ledges=((3.3, 0.42), (6.0, 0.55)), flutes=(0.32, 0.06)),
}
CELLS = dict(karst_b=(0.0, 0.0), karst_a=(17.5, 0.0), karst_c=(0.0, 11.0), karst_d=(12.5, 11.0))

SHARP = dict(power=6.0, fillet=(0.01, 0.05), steps=0)
LOOSE = {
    # blocks fallen from a cliff
    'rock_a': dict(SHARP, seed=205, size=(1.1, 0.9, 0.8), sink=0.24, joints=10, flutes=(0.22, 0.020), tris=(700, 240, 70)),
    'rock_b': dict(SHARP, seed=214, size=(1.9, 1.4, 1.3), sink=0.22, joints=11, flutes=(0.26, 0.032), tris=(1000, 320, 90)),
    'rock_c': dict(SHARP, seed=223, size=(3.0, 2.2, 2.1), sink=0.20, joints=12, flutes=(0.34, 0.055), tris=(1500, 480, 120)),
    'rock_d': dict(SHARP, seed=236, size=(4.6, 3.3, 3.4), sink=0.18, joints=13, flutes=(0.42, 0.080), split=True, tris=(2200, 700, 180)),
    # blades that grow out of the ground, alone and in ranks
    'spire_a': dict(kind='spire', seed=305, size=(2.0, 1.4, 2.6), sink=0.22, blades=4, joints=2, flutes=(0.26, 0.045), tris=(1400, 440, 110)),
    'spire_b': dict(kind='spire', seed=317, size=(4.2, 2.4, 4.6), sink=0.20, blades=7, joints=2, flutes=(0.36, 0.080), tris=(2400, 760, 190)),
    'spire_c': dict(kind='spire', seed=322, size=(5.5, 4.0, 8.5), sink=0.16, blades=6, joints=3, flutes=(0.50, 0.120), tris=(3000, 950, 230)),
    # a bed coming out of the slope, dissolved into ribs
    'clint_a': dict(kind='spire', seed=341, size=(7.0, 3.6, 2.2), sink=0.42, blades=13, joints=1, flutes=(0.36, 0.070), tris=(2600, 820, 210)),
    'clint_b': dict(kind='spire', seed=356, size=(10.0, 4.5, 3.0), sink=0.40, blades=17, joints=1, flutes=(0.42, 0.085), tris=(3200, 1000, 250)),
}
