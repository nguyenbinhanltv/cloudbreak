"""Beside the road and on the banks: miscanthus, daisies, maize, and the grass that edges every field."""
import math

import numpy as np

from plantkit import TAU, UP, Atlas, Mesh, arch, cards, finish, rng_for, strip, tube, unit
from treekit import plant, rng_level

VERGE = Atlas('verge')


def dirs(a):
    return np.array([math.cos(a), 0, math.sin(a)])


@plant('lau_bong', 'verge', 'stand')
def lau_bong():
    """Miscanthus in flower: a dense clump of arching blades, silver-pink plumes above it that all lean to the lee side."""
    name, H, radius = 'lau_bong', 1.9, 0.52
    rng = rng_for(name)
    spec = [(i * 2.39996 + rng.normal(0, 0.3), radius * math.sqrt((i + 0.3) / 17), rng.choice(['mis1', 'mis2']), rng.uniform(0.82, 1.12)) for i in range(17)]
    tops = [(i * 2.39996 + rng.normal(0, 0.4), radius * math.sqrt((i + 0.4) / 11), H * rng.uniform(0.82, 1.02), rng.choice(['plume1', 'plume2'])) for i in range(11)]
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        if level < 2:
            for a, r, cell, s in spec[:: (1, 3)[level]]:
                o = dirs(a)
                t = g.uniform(0, TAU)
                cards(m, VERGE, [cell], o * r - UP * 0.1, dirs(t) + UP * 0.1, UP + o * 0.22 * (0.35 + 0.65 * r / radius) + g.normal(0, 0.05, 3), s * (1.14, 1.28)[level], g, ('hull', 'quad')[level], wind=(0.0, 0.9),
                      bend=lambda pts, nn, o=o: unit(UP * 0.75 + o * 0.45 + nn * np.sign((nn * o).sum(-1, keepdims=True) + 1e-6) * 0.35))
        else:
            for i in range(3):
                d = dirs(i / 3 * math.pi + g.uniform(0, 0.4))
                cards(m, VERGE, ['mis_far'], [0, -0.06, 0], np.cross(d, UP) + UP * 0.2, UP, 1.0, g, 'quad', wind=(0.0, 0.9), bend=lambda pts, nn: unit(pts * [1, 0, 1] + UP * 0.8))
        for a, r, y, cell in tops[:: (1, 2, 4)[level]]:
            o = dirs(a)
            # The picture bends towards its own right-hand side: turned so that this is the lee, +x, give or take.
            t = g.normal(0, 0.55)
            u = UP + o * 0.14 + np.array([0.12, 0, 0]) + g.normal(0, 0.04, 3)
            size = (1.05, 1.2, 1.4)[level]
            foot = o * r * 0.7 + UP * (y - 0.72 * size)
            if level < 2:
                # The stalk runs down between the blades.
                tube(m, VERGE, 'ngo_stem', np.array([o * r * 0.5 - UP * 0.05, foot + unit(u) * 0.1]), np.array([0.005, 0.004]) * (1, 1.6)[level], 3, wind=(0.0, 0.8))
            cards(m, VERGE, [cell], foot, [-math.sin(t), 0.1, math.cos(t)], u, size, g, 'quad', flip=False, wind=(0.8, 1.0), bend=lambda pts, nn: nn * 0.45 + UP)
        out.append(finish(m, H, lambda p: np.clip(0.2 + p[:, 1] / H * 1.3, 0, 1), floor=0.2, gamma=0.9, sway=0.12, flutter=0.8))
    return out, dict(height=H, clumps=[])


@plant('cuc_dai', 'verge', 'turf')
def cuc_dai():
    """Wild daisies in the grass, white with some yellow, half a metre high."""
    name, H = 'cuc_dai', 0.5
    rng = rng_for(name)
    spec = [(i * 2.39996 + rng.normal(0, 0.3), 0.36 * math.sqrt((i + 0.3) / 9), 'daisy_y' if i in (2, 5) else 'daisy_w', rng.uniform(0.8, 1.15)) for i in range(9)]
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        for i, (a, r, cell, s) in enumerate(spec):
            if i % (1, 2, 4)[level]:
                continue
            o = dirs(a)
            t = g.uniform(0, TAU) if level else a + math.pi / 2 + g.normal(0, 0.5)
            cards(m, VERGE, [cell], o * r - UP * 0.02, dirs(t) + UP * 0.1, UP + o * 0.25 + g.normal(0, 0.05, 3), s * (1, 1.2, 1.5)[level], g, ('hull', 'quad', 'quad')[level], wind=(0.0, 0.8), bend=lambda pts, nn: unit(UP + nn * 0.3))
        for i in range((3, 1, 1)[level]):
            a = i * 2.1
            cards(m, VERGE, ['daisy_top'], dirs(a) * (0.2 if level == 0 else 0.0) + UP * (0.26 + 0.03 * i), unit(UP + g.normal(0, 0.15, 3)), g.normal(0, 1, 3), (0.95, 1.5, 1.7)[level], g, 'quad', 0.15 if level == 0 else 0.0, wind=(0.5, 0.6), bend=lambda pts, nn: unit(UP + pts * 0.3))
        out.append(finish(m, H, lambda p: np.clip(0.25 + p[:, 1] / H * 1.4, 0, 1), floor=0.25, gamma=0.9, sway=0.0, flutter=0.6))
    return out, dict(height=H, clumps=[])


@plant('ngo', 'verge', 'stand')
def ngo():
    """Five plants of maize, two metres high: broad green blades that hang over, dry ones below, one or two cobs each, tassels on top."""
    name, H = 'ngo', 2.0
    rng = rng_for(name)
    spots = [(-0.42, -0.3), (0.38, -0.36), (0.02, 0.05), (-0.36, 0.42), (0.44, 0.36)]
    plants = []
    for x, z in spots:
        h = H * rng.uniform(0.84, 0.96)
        turn = rng.uniform(0, TAU)
        # Leaves stand in two rows opposite each other, turned a little from one to the next.
        leaves = [(0.16 + 0.76 * i / 10, turn + (i % 2) * math.pi + rng.normal(0, 0.22), rng.uniform(0.72, 0.92) * (0.75 + 0.4 * math.sin(math.pi * (i + 1) / 11)), i < 4 or (i < 6 and rng.random() < 0.4)) for i in range(11)]
        plants.append((np.array([x + rng.normal(0, 0.05), 0, z + rng.normal(0, 0.05)]), h, np.array([rng.normal(0, 0.06), 1, rng.normal(0, 0.06)]), leaves, turn))
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        if level == 2:
            for i in range(3):
                d = dirs(i / 3 * math.pi + 0.2)
                cards(m, VERGE, ['ngo_far'], [0, -0.05, 0], np.cross(d, UP) + UP * 0.2, UP, 1.0, g, 'quad', wind=(0.05, 0.7), bend=lambda pts, nn: unit(pts * [1, 0.2, 1] + UP * 0.6))
                cards(m, VERGE, ['ngo_far'], np.cross(d, UP) * 0.4 - UP * 0.05, np.cross(d, UP) + UP * 0.2, UP, 0.95, g, 'quad', wind=(0.05, 0.7), bend=lambda pts, nn: unit(pts * [1, 0.2, 1] + UP * 0.6))
        else:
            for foot, h, axis, leaves, turn in plants:
                top = foot + unit(axis) * h
                tube(m, VERGE, 'ngo_stem', np.array([foot - UP * 0.1, foot + (top - foot) * 0.5, top]) if level == 0 else np.array([foot - UP * 0.1, top]), np.array([0.016, 0.013, 0.006]) if level == 0 else np.array([0.018, 0.008]), (5, 3)[level])
                for i, (t, a, ln, old) in enumerate(leaves):
                    if level and i % 2 and i > 1:
                        continue
                    p = foot + (top - foot) * t
                    rise = (0.75 + 0.35 * t) if not old else 0.25
                    path = arch(p, dirs(a) * math.cos(rise) + UP * math.sin(rise), ln * (1, 1.05)[level], (2.3 if not old else 2.6) * g.uniform(0.85, 1.15), (4, 2)[level], g.normal(0, 0.25))
                    d = dirs(a)
                    strip(m, VERGE, 'ngo_dry' if old else 'ngo_leaf', path, unit(UP - d * 0.6), ln / 0.86, fold=0.12 if level == 0 else 0.0, width=(1.0, 1.35)[level], rng=g, wind=(0.1, 0.9), roll=g.normal(0, 0.25))
                t = g.uniform(0, TAU)
                for q in range((2, 1)[level]):
                    cards(m, VERGE, ['tassel'], top - UP * 0.06, dirs(t + q * math.pi / 2), axis, 0.95, g, 'quad', wind=(0.7, 0.9), bend=lambda pts, nn: nn * 0.4 + UP)
                if level == 0:
                    for q in range(2):
                        cards(m, VERGE, ['cob'], foot + (top - foot) * (0.46 + 0.05 * q), dirs(turn + q * math.pi / 2 + 0.8), axis, 1.15, g, 'quad', wind=(0.3, 0.3), bend=lambda pts, nn: nn + UP * 0.3)
        out.append(finish(m, H, lambda p: np.clip(0.25 + p[:, 1] / H * 1.15, 0, 1), floor=0.2, gamma=0.9, sway=0.1, flutter=0.4))
    return out, dict(height=H, clumps=[])


@plant('co_bo', 'verge', 'crop')
def co_bo():
    """The green bund: a strip of grass 1.2 m long and a hand wide. Four levels, as the rice beside it."""
    name, H = 'co_bo', 0.32
    out = []
    for level in range(4):
        g = rng_level(name, level)
        m = Mesh()

        def put(cell, x, z, turn, size, shape='quad'):
            cards(m, VERGE, [cell], [x, -0.03, z], [math.sin(turn), 0.18, math.cos(turn)], UP + [0, 0, z * 0.9] + g.normal(0, 0.05, 3), size, g, shape, wind=(0.0, 0.8), bend=lambda pts, nn: unit(UP + nn * 0.25 * np.sign(z + 1e-3)))
        if level == 0:
            for i in range(7):
                put(g.choice(['bo1', 'bo2', 'bo3']), (i / 6 - 0.5) * 0.95 + g.normal(0, 0.03), g.choice([-1, 1]) * g.uniform(0.0, 0.13), g.normal(0, 0.55), g.uniform(0.85, 1.2), 'hull')
        elif level == 1:
            for x, z in ((-0.33, 0.07), (0.3, -0.06), (0.0, 0.02)):
                put(g.choice(['bo1', 'bo2']), x, z, g.normal(0, 0.35), 1.15)
        elif level == 2:
            put('bo_far', -0.3, 0.0, 0.15, 1.12)
            put('bo_far', 0.3, 0.0, -0.15, 1.12)
        else:
            m2 = 1.2 / VERGE.cells['bo_far']['size'][0]
            cards(m, VERGE, ['bo_far'], [0, -0.03, 0], [0, 0.18, 1], UP, m2 * 0.8, g, 'quad', wind=(0.0, 0.6), bend=lambda pts, nn: np.broadcast_to(UP, pts.shape))
        out.append(finish(m, H, lambda p: np.clip(0.35 + p[:, 1] / 0.2, 0, 1), floor=0.3, gamma=1.0, sway=0.0, flutter=0.45))
    return out, dict(height=0.3, clumps=[])
