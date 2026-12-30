"""Granite of a dry coast: great round boulders, some split, some still lying as they weathered out of their joints."""

ROUND = dict(fillet=(0.25, 0.5), joints=2, steps=2)
LOOSE = {
    'tor_a': dict(ROUND, seed=405, size=(1.3, 1.1, 0.95), sink=0.20, power=2.5, tris=(600, 220, 70)),
    'tor_b': dict(ROUND, seed=411, size=(2.3, 1.8, 1.6), sink=0.18, power=2.4, tris=(900, 300, 90)),
    'tor_c': dict(ROUND, seed=426, size=(3.6, 2.9, 2.7), sink=0.15, power=2.6, tris=(1300, 420, 120)),
    'tor_d': dict(ROUND, seed=433, size=(5.2, 3.9, 3.6), sink=0.14, power=2.7, split=True, tris=(1900, 600, 160)),
    'tor_e': dict(ROUND, seed=448, size=(7.0, 5.6, 5.4), sink=0.12, power=2.5, tris=(2200, 700, 180)),
    # a flat back of rock that the boulders lie on
    'back_a': dict(ROUND, seed=457, size=(8.0, 5.5, 2.4), sink=0.45, power=2.6, tris=(1500, 480, 120)),
    'back_b': dict(ROUND, seed=462, size=(12.0, 7.5, 3.4), sink=0.45, power=2.5, tris=(2000, 640, 160)),
    # piles of round blocks standing in the sea; the ground line is the still water level
    'coast_a': dict(kind='pile', seed=478, size=(13.0, 9.0, 5.0), block=1.9, blocks=16, sink=0.38, tris=(3400, 1050, 270)),
    'coast_b': dict(kind='pile', seed=489, size=(18.0, 11.0, 4.6), block=2.1, blocks=22, sink=0.42, tris=(3800, 1200, 300)),
    'coast_c': dict(kind='pile', seed=493, size=(9.0, 8.0, 9.0), block=1.75, blocks=20, sink=0.24, tris=(3200, 1000, 260)),
}
