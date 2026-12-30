"""Autumn on the limestone plateau: dead maize and buckwheat between stones, China firs behind the houses, crooked trees out of cracks,
straw and silver grass, dark single trees where a cleft protects them.

Beds of maize and buckwheat are plants of their own: a piece of a field, so that whole fields can be seen across the valley as pictures.
"""
import math

import numpy as np

from plantkit import TAU, UP, Atlas, Mesh, arch, bezier, cards, finish, openness, rng_for, sort_outside_in, sphere_dirs, strip, tube, unit
from treekit import at_height, crossed_quads, crown, plant, rng_level, shrub, stand, tree, trunk_line

WOOD, FIELD = Atlas('wood'), Atlas('field')


def flat(a):
    return np.array([math.cos(a), 0.0, math.sin(a)])


def outward(pts, nn, o, up=0.75, out=0.45, own=0.35):
    """Shading of thin upright plants: lit like the ground they stand on, a little towards their side."""
    return unit(UP * up + o * out + nn * np.sign((nn * o).sum(-1, keepdims=True) + 1e-6) * own)


# ------------------------------------------------------------------ China fir

def fir(name, H, lean, reach, whorls, bare, trunk, thin=0.0, bow=0.0, dead=9, forked=None):
    """Narrow dark cone in storeys. Below, bare trunk with dead boughs that stay on for years; boughs hang low down and rise at the top."""
    rng = rng_for(name)
    line = trunk_line(H * 0.965, lean, rng, n=14, wobble=0.05, bow=bow, foot=1.3)
    arms = []
    turn = rng.uniform(0, TAU)
    y = H * bare
    step = (H * 0.94 - y) / whorls
    for w in range(whorls):
        t = (w + 0.5) / whorls
        n = 5 if t < 0.75 else 4
        for i in range(n):
            a = turn + (i + 0.5 * (w % 2)) / n * TAU + rng.normal(0, 0.18)
            ln = reach * ((1 - t) ** 0.72 * (0.8 + 0.2 * min(1, t * 6)) + 0.1) * rng.uniform(0.7, 1.12) * (1 + 0.12 * math.cos(a))
            if rng.random() < thin * (1.2 - t):
                continue
            arms.append((y + step * (w + rng.uniform(0.2, 0.75)), a, max(0.55, ln), -0.34 + 1.05 * t + rng.normal(0, 0.07)))
    stumps = [(H * bare * rng.uniform(0.35, 1.05), rng.uniform(0, TAU), rng.uniform(0.7, 1.35)) for _ in range(dead)]
    axis = np.array([[0, H * f, 0] for f in np.linspace(bare, 0.95, 9)])
    wide = np.array([reach * ((1 - f) ** 0.72 + 0.12) * 0.62 for f in np.linspace(0, 1, 9)])

    def bend(pts, nn):
        c = np.stack([np.interp(pts[:, 1], line[:, 1], line[:, 0]), pts[:, 1], np.interp(pts[:, 1], line[:, 1], line[:, 2])], -1)
        o = unit((pts - c) * [1, 0, 1] + 1e-4)
        return unit(o * 0.8 + UP * 0.32 + nn * np.sign((nn * (o + UP * 0.4)).sum(-1, keepdims=True) + 1e-6) * 0.3)
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        keep = [np.arange(len(line)), np.unique(np.r_[0, 1, np.arange(1, len(line), 3), len(line) - 1]), np.array([0, 1, 7, len(line) - 1])][level]
        p = line[keep]
        t = np.clip(p[:, 1] / H, 0, 1)
        tube(m, WOOD, 'bark_fir', p, trunk * (1 - t) ** 0.8 + 0.02, (10, 6, 4)[level], flare=(0.5, 0.35, 5) if level < 2 else None, tile=(1.8, 1.8, 5.4)[level])
        for i, (y, a, ln) in enumerate(stumps):
            if level == 2:
                break
            d = flat(a) + UP * g.uniform(-0.25, 0.1)
            b = at_height(line, y)
            if level == 0:
                tube(m, WOOD, 'bark_twig', bezier(b, b + d * ln * 0.35, b + d * ln * 0.6 - UP * 0.08, 2), np.linspace(0.018, 0.008, 3), 3)
            if level == 0 or i % 2 == 0:
                cards(m, WOOD, ['fir_dead'], b + d * ln * 0.12, np.cross(d, UP) + UP * g.uniform(-0.6, 0.6), d - UP * 0.12, ln * 0.82, g, 'quad', bend=bend, wind=(0.1, 0.6))
        for i, (y, a, ln, rise) in enumerate(arms):
            o = flat(a)
            b = at_height(line, y)
            d = unit(o + UP * rise)
            tip = b + d * ln
            t = (y / H - bare) / (1 - bare)
            if level == 0:
                path = bezier(b, b + d * ln * 0.55 - UP * 0.05 * ln, tip + UP * 0.06 * ln, 3)
                tube(m, WOOD, 'bark_twig', path, np.linspace(0.013 + 0.009 * ln, 0.008, 4), 3, seed=float(i))
                # One bough seen from above, one hanging on edge below it, and tufts that fill the storey near its end.
                s = ln / 1.42
                across = np.cross(o, UP)
                cards(m, WOOD, [g.choice(['fir_br1', 'fir_br2', 'fir_br1'])], b + d * ln * 0.1, UP + o * -rise * 0.6 + across * g.normal(0, 0.28), d, s * g.uniform(0.95, 1.12), g, 'hull', bend=bend, wind=(0.15, 0.9))
                cards(m, WOOD, ['fir_side'], b + d * ln * 0.12 - UP * 0.04, across + UP * g.normal(0, 0.25), d - UP * 0.05, s * g.uniform(0.9, 1.05), g, 'hull', bend=bend, wind=(0.15, 0.9))
                for q in (-1, 1):
                    if ln > 1.0:
                        e = unit(d * 0.75 + across * q * g.uniform(0.5, 0.85) + UP * g.uniform(-0.1, 0.18))
                        cards(m, WOOD, [g.choice(['fir_br1', 'fir_br2', 'fir_side'])], b + d * ln * g.uniform(0.26, 0.42), UP * 0.9 + g.normal(0, 0.45, 3), e, s * g.uniform(0.62, 0.78), g, 'hull', bend=bend, wind=(0.3, 1.0))
                if i % 2 and t < 0.85:
                    # Short growth close to the trunk.
                    e = unit(flat(a + 0.6) + UP * g.uniform(-0.1, 0.5))
                    cards(m, WOOD, ['fir_side'], b + e * 0.05 + UP * g.uniform(-0.3, 0.3), np.cross(e, g.normal(0, 1, 3)), e, s * g.uniform(0.42, 0.6), g, 'quad', bend=bend, wind=(0.1, 0.8))
            elif level == 1:
                s = ln / 1.42 * 1.12
                across = np.cross(o, UP)
                cards(m, WOOD, ['fir_br1' if i % 3 else 'fir_br2'], b + d * ln * 0.06, UP + across * (0.55 if i % 2 else -0.55), d, s * g.uniform(1.0, 1.15), g, 'quad', bend=bend, wind=(0.15, 0.9))
                if i % 2 == 0 or t > 0.5:
                    cards(m, WOOD, ['fir_side'], b + d * ln * 0.06, across + UP * 0.35, d, s * 1.1, g, 'quad', bend=bend, wind=(0.15, 0.9))
        if level < 2:
            for i in range((4, 2)[level]):
                cards(m, WOOD, ['fir_top'], line[-1] - UP * (0.95 + 0.12 * i), flat(i * 0.8 + 0.3), UP + g.normal(0, 0.05, 3), (1.0, 1.1)[level], g, ('hull', 'quad')[level], bend=bend, wind=(0.5, 1.0))
        else:
            # Five pictures of the crown through the trunk, and a few level ones that close it from above.
            c = at_height(line, H * bare)
            u = line[-1] + UP * H * 0.03 - c
            k = np.linalg.norm(u) / 9.62
            for i in range(5):
                f = flat(i / 5 * math.pi + 0.2)
                cards(m, WOOD, ['fir_far'], c - unit(u) * 0.15, f, u, k * (1.0, 1.04, 0.97, 1.02, 0.99)[i], g, 'quad', bend=bend, wind=(0.05, 0.7))
            for i in range(9):
                f = 0.12 + 0.1 * i
                a = i * 2.39996
                q = at_height(line, H * (bare + (1 - bare) * f * 0.92))
                ln = reach * ((1 - f) ** 0.72 + 0.1)
                cards(m, WOOD, ['fir_br1'], q + flat(a) * ln * 0.05, UP + flat(a) * 0.3, flat(a) - UP * 0.1, ln / 1.42 * 1.25, g, 'quad', bend=bend, wind=(0.1, 0.8))
        f = finish(m, H, lambda p: openness(p, np.array([at_height(line, q[1]) for q in axis]), wide, 1.05), floor=0.16, gamma=0.85, sway=0.28, flutter=0.35)
        out.append(sort_outside_in(f, [0, H * 0.4, 0]))
    return out, dict(height=H, clumps=np.concatenate([axis, np.stack([wide] * 3, -1)], 1).round(2).tolist())


@plant('sa_moc', 'wood', 'tree')
def sa_moc():
    """Sa mộc, the China fir of every farm up here: a dark narrow cone in storeys above a bare trunk with dead lower boughs."""
    return fir('sa_moc', 13.2, 0.18, 2.15, 15, 0.24, 0.17)


@plant('sa_moc2', 'wood', 'tree')
def sa_moc2():
    """Its neighbour: grown up in the row, bare for longer, thinner, with gaps where boughs were cut for the fire."""
    return fir('sa_moc2', 11.4, -0.22, 1.8, 12, 0.36, 0.14, thin=0.16, bow=0.2, dead=13)


# ------------------------------------------------------------------ hemlock

@plant('hemlock', 'wood', 'tree')
def hemlock():
    """Thiết sam on the ridge: a stout trunk bent by the wind, a few flat storeys of dark needles far out on level limbs, broken top."""
    H = 11.0
    rng = rng_for('hemlock')
    line = trunk_line(H * 0.95, 0.9, rng, n=14, wobble=0.24, bow=-0.45, foot=1.4)
    plates = []
    # Height, direction, reach, half width: storeys longer on the lee side (+x).
    for i, (y, ln, r) in enumerate([(4.5, 2.7, 1.25), (5.3, 2.0, 1.1), (5.9, 3.0, 1.45), (6.7, 2.2, 1.25), (7.3, 2.9, 1.4), (8.0, 2.4, 1.3), (8.6, 2.0, 1.3), (9.2, 2.3, 1.35), (9.7, 1.4, 1.2), (10.2, 0.9, 1.25), (10.5, 0.35, 1.2)]):
        a = i * 2.39996 + rng.normal(0, 0.3)
        d = flat(a)
        ln *= 1 + 0.32 * d[0]
        rise = rng.uniform(0.02, 0.22) + 0.02 * i
        plates.append((y, d, ln, rise, r * rng.uniform(0.92, 1.12)))
    C, bones = [], []
    for y, d, ln, rise, r in plates:
        b = at_height(line, y)
        e = b + d * ln + UP * ln * rise
        path = bezier(b, b + d * ln * 0.5 - UP * ln * 0.06, e, 5)
        path[1:-1] += rng.normal(0, 0.05, path[1:-1].shape)
        bones.append(path)
        C.append(e - d * r * 0.25 + UP * 0.12)
    C = np.array(C)
    R = np.array([[r, 0.36, r] for *_, r in plates])
    out = []
    for level in range(3):
        g = rng_level('hemlock', level)
        m = Mesh()
        keep = [np.arange(len(line)), np.unique(np.r_[0, 1, np.arange(1, len(line), 2), len(line) - 1]), np.array([0, 1, 5, 10, len(line) - 1])][level]
        p = line[keep]
        t = np.clip(p[:, 1] / H, 0, 1)
        tube(m, WOOD, 'bark_grey', p, 0.05 + 0.24 * (1 - t) ** 0.85, (11, 7, 4)[level], flare=(0.8, 0.5, 5), tile=(2.4, 2.4, 7.2)[level])
        for k, path in enumerate(bones):
            th = 0.03 + 0.022 * plates[k][2]
            q = path if level == 0 else path[[0, 2, 5]] if level == 1 else path[[0, 5]]
            tube(m, WOOD, 'bark_twig', q, np.linspace(th, th * 0.35, len(q)), (6, 4, 3)[level], seed=float(k))
        for i in range((6, 4, 0)[level]):
            # Dead stubs below the living storeys.
            a, y = rng_for(f'hem{i}').uniform(0, TAU), 1.8 + 0.55 * i
            b = at_height(line, y)
            tube(m, WOOD, 'bark_twig', bezier(b, b + flat(a) * 0.4, b + flat(a) * (0.6 + 0.12 * i) - UP * 0.1, 2), [0.03, 0.02, 0.008], 3)
        for k, (c, (rx, ry, _)) in enumerate(zip(C, R)):
            def bend(pts, nn, c=c, rx=rx):
                q = (pts - c) / [rx, 0.8, rx]
                return unit(UP * 0.8 + q * [0.6, 0.35, 0.6] + nn * np.sign((nn * UP).sum(-1, keepdims=True) + 1e-6) * 0.22)
            turn = g.uniform(0, TAU)
            o = unit(plates[k][1])
            if level == 0:
                n = int(12 * rx * rx) + 5
                for i in range(n):
                    f = math.sqrt((i + 0.4) / n)
                    q = flat(turn + i * 2.39996)
                    d = unit(q * (0.35 + f) + o * 0.5 + g.normal(0, 0.15, 3) * [1, 0.4, 1])
                    base = c + q * f * rx * 0.62 - d * 0.35 + UP * (0.26 * (1 - f * f) + g.uniform(-0.1, 0.08))
                    cards(m, WOOD, ['hem_spray'], base, UP + g.normal(0, 0.24, 3), d - UP * 0.22 * f, g.uniform(0.9, 1.25), g, 'hull', bend=bend, wind=(0.2, 1.0))
                for i in range(4):
                    a = turn + i / 4 * math.pi
                    cards(m, WOOD, ['hem_pad'], c + UP * 0.06 + flat(a + 1.57) * g.uniform(-0.3, 0.3) * rx, flat(a) + UP * g.uniform(-0.1, 0.25), UP, rx * 0.8 * g.uniform(0.85, 1.05), g, 'quad', bend=bend, wind=(0.3, 0.8))
            else:
                for i in range((5, 2)[level - 1]):
                    a = turn + i * 2.39996
                    d = flat(a)
                    cards(m, WOOD, ['hem_spray'], c - d * 0.45 + UP * 0.1, UP + g.normal(0, 0.2, 3), d - UP * 0.08, rx * (1.35, 1.7)[level - 1], g, 'quad', bend=bend, wind=(0.2, 1.0))
                for i in range((3, 3)[level - 1]):
                    a = turn + i / 3 * math.pi
                    cards(m, WOOD, ['hem_pad'], c + UP * 0.1, flat(a) + UP * 0.12, UP, rx * (0.94, 1.0)[level - 1], g, 'quad', bend=bend, wind=(0.3, 0.8))
        f = finish(m, H, lambda p: openness(p, C, R.mean(1) * 0.8, 0.8), floor=0.2, sway=0.16, flutter=0.3)
        out.append(sort_outside_in(f, [0.5, 7.4, 0]))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


# ------------------------------------------------------------------ broad-leaved trees

@plant('nghien', 'wood', 'tree')
def nghien():
    """Nghiến, the ironwood of limestone: a grey trunk with roots over the rock, broad round dark crown of a few heavy domes."""
    def layout(rng, line):
        t = line[-1]
        return [[t[0], 11.6, t[2], 2.3, 1.75, 2.2]] + [[t[0] + 1.6, 10.3, -1.9, 2.0, 1.5, 2.0], [t[0] - 1.9, 10.4, 1.4, 1.9, 1.45, 1.9], [t[0] + 1.3, 10.7, 1.9, 1.8, 1.35, 1.8]] + \
            [[t[0] + math.cos(a) * r, y, math.sin(a) * r, s, s * 0.7, s] for a, r, y, s in ((0.2, 3.9, 8.9, 1.9), (1.35, 3.4, 8.5, 1.7), (2.4, 3.6, 8.9, 1.75), (3.6, 3.3, 8.4, 1.65), (4.5, 3.7, 9.0, 1.8), (5.5, 3.5, 8.5, 1.6))] + \
            [[t[0] + 3.0, 6.6, 1.3, 1.25, 0.85, 1.2], [t[0] - 2.5, 6.9, -1.5, 1.15, 0.8, 1.15]]
    return tree(WOOD, 'nghien', 11.4, 0.6, layout, (0.36, 0.13), dict(flat=['nghien_ros1', 'nghien_ros2'], spray=['nghien_spr'], bough=['nghien_far']), (640, 170, 52), (1.18, 0.72, 1.12), density=0.36, bark='bark_grey', limb_bark='bark_grey',
                first=0.36, flare=(1.5, 0.7, 6), bow=0.35, wobble=0.22, fill=7)


@plant('stone_oak', 'wood', 'tree')
def stone_oak():
    """Old evergreen oak that shades an altar or a yard: short thick trunk that forks low, long level boughs, wider than high."""
    def layout(rng, line):
        t = line[-1]
        return [[t[0], 8.0, t[2], 2.2, 1.45, 2.1]] + [[t[0] + math.cos(a) * r, y, math.sin(a) * r, s, s * 0.62, s] for a, r, y, s in (
            (0.1, 2.6, 7.2, 1.9), (1.4, 2.4, 7.4, 1.75), (2.7, 2.5, 7.0, 1.8), (3.9, 2.3, 7.4, 1.7), (5.2, 2.6, 7.1, 1.8),
            (0.55, 4.7, 5.7, 1.55), (1.75, 4.2, 5.5, 1.45), (2.95, 4.5, 5.3, 1.5), (4.3, 4.1, 5.6, 1.4), (5.6, 4.6, 5.4, 1.5))] + \
            [[t[0] + 5.6, 4.4, -0.6, 1.0, 0.6, 1.0], [t[0] - 3.4, 4.2, 2.9, 0.95, 0.6, 0.95]]
    return tree(WOOD, 'stone_oak', 7.6, 0.5, layout, (0.46, 0.2), dict(flat=['oak_ros'], spray=['oak_ros'], bough=['nghien_far']), (560, 150, 48), (1.0, 0.72, 1.12), density=0.36, bark='bark_grey', limb_bark='bark_grey',
                first=0.26, flare=(1.9, 0.6, 6), bow=0.3, wobble=0.3, fill=6)


def crooked(name, line, r0, r1, arms, tufts, cards_per, H, scale, seed_dead=2, foot=(1.3, 0.3, 4)):
    """A small old tree on rock. line: trunk; arms: (share of the trunk where it leaves, end, radius of its cushion)."""
    rng = rng_for(name)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]) / np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
    at = lambda f: np.array([np.interp(f, s, line[:, k]) for k in range(3)])
    bones, C, R = [], [], []
    for f, end, r in arms:
        a, e = at(f), np.array(end, float)
        path = bezier(a, a + (e - a) * [0.62, 0.2, 0.62] + rng.normal(0, 0.12, 3), e - UP * r * 0.2, 6)
        path[1:-1] += rng.normal(0, 0.045, path[1:-1].shape)
        bones.append(path)
        C.append(e)
        R.append([r, r * 0.58, r * rng.uniform(0.9, 1.05)])
    C, R = np.array(C), np.array(R)
    centre = (C * R[:, :1]).sum(0) / R[:, 0].sum()
    size = np.maximum((np.abs(C - centre) + R).max(0), 0.8)
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        n = len(line)
        keep = [np.arange(n), np.unique(np.r_[0, np.arange(1, n, 2), n - 1]), np.unique(np.r_[0, np.arange(1, n, 4), n - 1])][level]
        p = line[keep]
        tube(m, WOOD, 'bark_crag', p, r0 + (r1 - r0) * s[keep] ** 0.8, (10, 7, 4)[level], flare=foot if level < 2 else None, tile=(1.6, 1.6, 4.8)[level], span=1.0)
        if level < 2:
            # Roots that hold on to the rock on both sides of the crack.
            for i in range((6, 3)[level]):
                a = i / 6 * TAU + 0.5
                d = np.array([math.cos(a) * 0.35, 0, math.sin(a)])
                q = line[1] + UP * 0.12
                tube(m, WOOD, 'bark_crag', bezier(q, q + d * 0.3 + UP * 0.02, q + d * (0.55 + 0.1 * (i % 3)) - UP * (0.34 + 0.12 * (i % 2)), (4, 2)[level]), np.linspace(r0 * 0.5, 0.014, (5, 3)[level]), (5, 3)[level], seed=float(i))
        for k, path in enumerate(bones):
            th = 0.018 + 0.045 * R[k, 0]
            q = path if level == 0 else path[[0, 3, 6]] if level == 1 else path[[0, 6]]
            tube(m, WOOD, 'bark_crag', q, np.linspace(th, th * 0.35, len(q)), (6, 4, 3)[level], seed=float(k))
            if level == 0:
                for i in range(5):
                    a = g.uniform(0, TAU)
                    e = C[k] + flat(a) * R[k] * 0.62 + UP * g.uniform(-0.1, 0.4) * R[k, 1]
                    tube(m, WOOD, 'bark_twig', bezier(path[3 + i % 3], (path[4] + e) / 2 + UP * 0.05, e, 2), np.linspace(th * 0.4, 0.006, 3), 3, seed=float(i))
        for i in range((seed_dead, seed_dead, 0)[level]):
            # Dead twigs.
            f = 0.45 + 0.25 * i
            a = rng_for(f'{name}{i}').uniform(0, TAU)
            b = at(f)
            tube(m, WOOD, 'bark_twig', bezier(b, b + flat(a) * 0.25, b + flat(a) * 0.5 + UP * 0.25, 2), [0.014, 0.01, 0.004], 3)
        share = R[:, 0] ** 2 / (R[:, 0] ** 2).sum()
        for k in range(len(C)):
            def bend(pts, nn, k=k):
                a = unit((pts - C[k] + UP * R[k, 1] * 0.4) / R[k] ** 2)
                b = unit((pts - centre) / size ** 2)
                return unit(a * 0.65 + b * 0.25 + UP * 0.25 + nn * np.sign((nn * a).sum(-1, keepdims=True) + 1e-6) * 0.25)
            turn = g.uniform(0, TAU)
            if level == 0:
                n = max(5, int(cards_per * share[k]))
                d = sphere_dirs(int(n * 1.25), -0.12)
                ca, sa = math.cos(turn), math.sin(turn)
                d = np.stack([d[:, 0] * ca - d[:, 2] * sa, d[:, 1], d[:, 0] * sa + d[:, 2] * ca], -1)
                d = unit(d + g.normal(0, 0.18, d.shape))
                q = C[k] + d * R[k] * g.uniform(0.62, 1.0, (len(d), 1))
                N = unit(d / R[k] * [1, 1, 1] * 0.5 + UP * 0.55 + g.normal(0, 0.3, d.shape))
                cards(m, WOOD, g.choice(tufts, len(d)), q, N, g.normal(0, 1, d.shape), scale * g.uniform(0.8, 1.2, len(d)), g, 'hull', 0.26, bend=bend, wind=(0.4, 0.9))
                n2 = n // 2
                a = turn + np.arange(n2) * 2.39996
                o = np.stack([np.cos(a), np.full(n2, 0.35), np.sin(a)], -1)
                cards(m, WOOD, ['crag_spr'] * n2, C[k] + o * R[k] * 0.45, np.cross(o, g.normal(0, 1, o.shape)) + UP * 0.5, o + g.normal(0, 0.2, o.shape) + UP * 0.2, scale * g.uniform(0.9, 1.25, n2), g, 'hull', bend=bend, wind=(0.3, 1.0))
            else:
                w = R[k, 0] * 2.1 / 1.82
                for i in range((3, 2)[level - 1]):
                    cards(m, WOOD, ['crag_pad'], C[k] + UP * R[k, 1] * 0.1, flat(turn + i / (3, 2)[level - 1] * math.pi) + UP * g.uniform(0, 0.25), UP + g.normal(0, 0.08, 3), w * (1.1, 1.2)[level - 1], g, 'quad', bend=bend, wind=(0.4, 0.9))
                for i in range((4, 1)[level - 1]):
                    a = turn + i * 1.57
                    cards(m, WOOD, ['crag_far'], C[k] + UP * R[k, 1] * (0.42 if level == 2 else 0.3) + flat(a) * (R[k, 0] * 0.42 if level == 1 else 0), UP + flat(a) * 0.5 + g.normal(0, 0.15, 3), g.normal(0, 1, 3), w * (0.82, 1.35)[level - 1], g, 'quad', (0.3, 0.2)[level - 1], bend=bend, wind=(0.5, 0.9))
        f = finish(m, H, lambda p: openness(p, C, R.mean(1), 1.0), floor=0.2, sway=0.16, flutter=0.35)
        out.append(sort_outside_in(f, centre))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


def curve(points, n):
    """Smooth line through the points."""
    p = np.asarray(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = q[i:i + 4]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [p[-1]])


@plant('crag_tree', 'wood', 'tree')
def crag_tree():
    """Grows out of a crack towards the light: the trunk leaves the rock almost level (+x), then turns up; level cushions of small leaves."""
    line = curve([[-0.5, -0.35, 0.05], [0, 0, 0], [0.6, 0.28, 0.08], [1.1, 0.85, -0.05], [1.25, 1.6, -0.22], [1.0, 2.35, -0.12], [1.2, 3.0, 0.1], [1.5, 3.6, 0.1]], 3)
    arms = [(0.40, [2.35, 1.75, 0.75], 0.62), (0.52, [0.35, 2.55, -1.0], 0.7), (0.60, [2.5, 2.75, -0.55], 0.78), (0.72, [0.2, 3.35, 0.65], 0.72), (0.84, [2.35, 3.75, 0.7], 0.8), (0.9, [0.95, 4.1, -0.65], 0.72), (0.98, [1.55, 4.3, 0.2], 0.85)]
    return crooked('crag_tree', line, 0.15, 0.045, arms, ['crag_ros1', 'crag_top', 'crag_top'], 230, 4.5, 1.12)


@plant('crag_tree2', 'wood', 'tree')
def crag_tree2():
    """Two stems from one root on a ledge, one of them pressed down by the wind."""
    rng = rng_for('crag_tree2-line')
    line = curve([[0, -0.6, 0], [0, 0, 0], [-0.12, 0.5, 0.1], [0.18, 1.0, 0.22], [0.1, 1.6, 0.05], [-0.25, 2.1, -0.1], [-0.2, 2.7, -0.2]], 3)
    arms = [(0.2, [1.35, 1.2, 0.45], 0.55), (0.24, [2.0, 1.55, -0.1], 0.62), (0.5, [-1.0, 1.9, 0.5], 0.62), (0.62, [0.95, 2.35, 0.35], 0.66), (0.78, [-1.0, 2.7, -0.65], 0.66), (0.92, [0.35, 3.05, -0.6], 0.66), (0.98, [-0.3, 3.2, 0.05], 0.74)]
    return crooked('crag_tree2', line, 0.13, 0.04, arms, ['crag_ros1', 'crag_ros2', 'crag_top'], 200, 3.4, 1.1, seed_dead=3)


@plant('plum_autumn', 'wood', 'tree')
def plum_autumn():
    """Plum or peach of a farmyard, pruned and broken for thirty years: dark crooked limbs, a haze of twigs, the last yellow leaves."""
    H = 4.6
    rng = rng_for('plum_autumn')
    fork = np.array([0.16, 1.05, 0.04])
    trunk = curve([[0, -0.6, 0], [0, 0, 0], [0.12, 0.5, -0.04], fork], 3)
    limbs = []
    for i, (a, ln, up) in enumerate([(0.2, 2.5, 0.95), (1.7, 2.3, 1.15), (2.9, 2.4, 0.85), (4.1, 2.2, 1.3), (5.3, 2.4, 1.0)]):
        d = unit(flat(a) + UP * up)
        kink = np.cross(d, UP) * rng.choice([-1, 1])
        pts = [fork, fork + d * ln * 0.28 + kink * 0.12, fork + d * ln * 0.6 - kink * 0.1 + UP * 0.05, fork + d * ln * 0.85 + UP * ln * 0.14, fork + d * ln + UP * ln * 0.3]
        limbs.append(curve(pts, 2))
    subs = []
    for i, limb in enumerate(limbs):
        for f, q in ((3, 1), (4, -1), (5, 1), (6, -1)):
            d = unit(limb[f + 1] - limb[f])
            s = np.cross(d, UP) * q
            e = limb[f] + unit(d * 0.6 + s * 0.8 + UP * 0.55) * rng.uniform(0.7, 1.15)
            subs.append((i, curve([limb[f], (limb[f] + e) / 2 + rng.normal(0, 0.07, 3), e], 2)))
    C = np.array([l[-1] for l in limbs])
    out = []

    def bend(pts, nn):
        o = unit((pts - [0, 1.6, 0]) * [1, 0.7, 1])
        return unit(o * 0.55 + UP * 0.35 + nn * np.sign((nn * o).sum(-1, keepdims=True) + 1e-6) * 0.4)
    for level in range(3):
        g = rng_level('plum_autumn', level)
        m = Mesh()
        p = trunk if level == 0 else trunk[[0, 3, len(trunk) - 1]]
        tube(m, WOOD, 'bark_plum', p, np.linspace(0.155, 0.115, len(p)), (9, 6, 4)[level], flare=(0.7, 0.25, 4), tile=1.6, span=1.0)
        for k, limb in enumerate(limbs):
            q = limb if level == 0 else limb[::2] if level == 1 else limb[[0, 4, 8]]
            tube(m, WOOD, 'bark_plum', q, np.linspace(0.085, 0.022, len(q)), (6, 4, 3)[level], seed=float(k))
        for k, (i, path) in enumerate(subs):
            if level < 2:
                q = path if level == 0 else path[[0, 4]]
                tube(m, WOOD, 'bark_plum', q, np.linspace(0.03, 0.01, len(q)), (4, 3)[level], seed=float(k))
        ends = [(l[-1], unit(l[-1] - l[-2]), 1.0) for l in limbs] + [(l[-3], unit(l[-1] - l[-3]), 0.9) for l in limbs] + [(q[-1], unit(q[-1] - q[-2]), 0.85) for _, q in subs] + [(q[2], unit(q[-1] - q[0]), 0.8) for _, q in subs]
        for k, (e, d, s) in enumerate(ends):
            if level == 1 and k % 2 or level == 2 and k % 4:
                continue
            for j in range((3, 2, 1)[level]):
                u = unit(d + UP * 0.5 + g.normal(0, 0.42, 3))
                cards(m, WOOD, [g.choice(['plum_twig1', 'plum_twig2', 'plum_twig2'])], e - u * 0.12, np.cross(u, g.normal(0, 1, 3)), u, s * g.uniform(0.75, 1.05) * (1, 1.3, 1.75)[level], g, ('hull', 'quad', 'quad')[level], bend=bend, wind=(0.15, 1.0))
        f = finish(m, H, lambda p: np.clip(0.55 + 0.16 * p[:, 1], 0, 1), floor=0.6, sway=0.14, flutter=0.35)
        out.append(sort_outside_in(f, [0, 2.6, 0]))
    return out, dict(height=H, clumps=[])


# ------------------------------------------------------------------ shrubs and hanging plants on the rock

@plant('crag_shrub', 'wood', 'shrub')
def crag_shrub():
    """Dense shrub of the limestone: small grey-green leaves, wider than high, shaped by goats and wind."""
    return shrub(WOOD, 'crag_shrub', 'crag', [[0.05, 0.74, 0], [0.58, 0.5, 0.2], [-0.52, 0.52, 0.32], [0.12, 0.44, -0.6], [0.22, 0.34, 0.68], [-0.48, 0.32, -0.46], [0.72, 0.22, -0.34], [-0.72, 0.2, 0.0], [0.0, 0.2, 0.1]],
                 [[0.56, 0.46, 0.54], [0.46, 0.4, 0.44], [0.48, 0.4, 0.46], [0.46, 0.38, 0.44], [0.42, 0.34, 0.42], [0.4, 0.34, 0.4], [0.36, 0.28, 0.36], [0.38, 0.28, 0.38], [0.6, 0.3, 0.6]], (118, 26, 9), (0.72, 0.62, 1.05), 1.25, bark='bark_crag')


@plant('crag_tuft', 'field', 'hang')
def crag_tuft():
    """What hangs out of a crack: straw and green blades that bend over the edge, small ferns. Faces +x, its root in the rock."""
    rng = rng_for('crag_tuft')
    spec = [(rng.uniform(-1.15, 1.15), rng.uniform(-0.1, 0.16), rng.choice(['hang1', 'hang1', 'hang2']), rng.uniform(0.78, 1.18), rng.uniform(-0.22, 0.22)) for _ in range(9)]
    out = []

    def bend(pts, nn):
        return unit(np.array([0.75, 0.55, 0]) + (pts - [0, 0.1, 0]) * [0.4, 0.3, 0.9] + nn * np.sign(nn[:, :1] + 1e-6) * 0.25)
    for level in range(3):
        g = rng_level('crag_tuft', level)
        m = Mesh()
        for i, (a, y, cell, s, z) in enumerate(spec[: (9, 4, 2)[level]]):
            o = np.array([math.cos(a), 0, math.sin(a)])
            if level == 2:
                o = flat((-0.7, 0.7)[i])
            # Cut in two along its middle and folded over the lip: up and out first, then down.
            base = np.array([-0.05, y + 0.06, z])
            cards(m, FIELD, [cell], base + o * (0.02, 0.05, 0.06)[level], o + UP * (0.55 - 0.3 * (i % 2)), UP - o * 0.35, s * (1.0, 1.2, 1.35)[level], g, ('hull', 'quad', 'quad')[level], (0.42, 0.3, 0.2)[level], bend=bend, wind=(0.02, 1.0))
        if level < 2:
            for i in range((9, 3)[level]):
                a = g.uniform(-1.2, 1.2)
                o = np.array([math.cos(a), g.uniform(0.2, 1.1), math.sin(a)])
                p = arch([-0.04, g.uniform(-0.05, 0.12), g.uniform(-0.2, 0.2)], o, g.uniform(0.34, 0.5), 2.0, (4, 2)[level])
                strip(m, FIELD, 'frond', p, UP * 0.6 + np.array([-o[0], 0.4, -o[2]]) * 0.2, 1.0, fold=0.2 if level == 0 else 0, width=(1, 1.4)[level], rng=g, wind=(0.03, 0.9), roll=g.normal(0, 0.3))
            for i in range((5, 2)[level]):
                a = g.uniform(-1.3, 1.3)
                o = flat(a)
                cards(m, FIELD, ['tuft1' if i % 2 else 'tuft2'], [0.0, -0.02 + 0.02 * i, g.uniform(-0.15, 0.15)], flat(a + 1.4) + UP * 0.3, UP * 0.55 + o * 0.75, g.uniform(0.6, 0.85), g, ('hull', 'quad')[level], bend=bend, wind=(0.02, 1.0))
        out.append(finish(m, 0.5, lambda p: np.clip(0.4 + np.linalg.norm(p, axis=1) * 1.1, 0, 1), floor=0.3, sway=0.0, flutter=0.8))
    return out, dict(height=0.4, clumps=[])


# ------------------------------------------------------------------ maize

def stalk(m, rng, g, x, z, level, height, shade=1.0, lean=None):
    """One dead stalk with real leaves in the near level, a picture of a stalk further away."""
    tilt = rng.normal(0, 0.09, 2) if lean is None else np.asarray(lean, float)
    u = unit([tilt[0], 1, tilt[1]])
    base = np.array([x, -0.05, z])
    turn = rng.uniform(0, TAU)
    if level == 0:
        L = height * 0.92
        path = bezier(base, base + u * L * 0.5, base + u * L + np.array([tilt[0], 0, tilt[1]]) * 0.5, 4)
        tube(m, FIELD, 'corn_cane', path, np.linspace(0.0145, 0.007, 5), 5, tile=0.95, span=1.0, wind=(0, 0.6))
        cards(m, FIELD, [rng.choice(['corn1', 'corn2'])], base, flat(turn), u, height / 1.86, g, 'hull', wind=(0.0, 1.0), bend=lambda p, n: outward(p, n, flat(turn), 0.6, 0.2, 0.6))
        cards(m, FIELD, [rng.choice(['corn1', 'corn2'])], base, flat(turn + 1.5), u, height / 1.86 * 0.96, g, 'hull', wind=(0.0, 1.0), bend=lambda p, n: outward(p, n, flat(turn), 0.6, 0.2, 0.6))
        for i in range(6):
            f = 0.16 + 0.7 * i / 6 + rng.uniform(-0.03, 0.03)
            a = turn + i * math.pi + rng.normal(0, 0.45)
            q = path[0] + (path[-1] - path[0]) * f
            o = flat(a)
            ln = 0.68 * (0.72 + 0.4 * math.sin(math.pi * f)) * rng.uniform(0.85, 1.1)
            up = rng.uniform(0.8, 1.7)
            leaf = arch(q, unit(o + UP * up), ln * 0.4, 2.2, 2)
            down = arch(leaf[-1], unit(o * 0.45 - UP * rng.uniform(0.5, 1.6)), ln * 0.6, 1.4, 3, rng.normal(0, 0.5))
            strip(m, FIELD, rng.choice(['corn_leaf1', 'corn_leaf1', 'corn_leaf2']), np.vstack([leaf, down[1:]]), UP - o * 0.5, 1.0, fold=0.55, width=0.62, rng=g, wind=(0.1, 1.0), roll=rng.normal(0, 1.0))
    else:
        for i in range((2, 1)[level - 1]):
            cards(m, FIELD, [rng.choice(['corn1', 'corn2'])], base, flat(turn + i * 1.5), u, height / 1.86, g, 'quad', wind=(0.0, 1.0), bend=lambda p, n: outward(p, n, flat(turn), 0.6, 0.2, 0.6))


def maize_light(p):
    return np.clip(0.38 + p[:, 1] / 1.9 * 0.85, 0, 1)


@plant('corn_dry', 'field', 'crop')
def corn_dry():
    """One planting hole of dead maize: three stalks that lean against each other, leaves hanging, a few empty husks."""
    out = []
    for level in range(3):
        rng, g = rng_for('corn_dry'), rng_level('corn_dry', level)
        m = Mesh()
        for x, z, h, l in ((0.07, 0.02, 1.9, (0.08, 0.02)), (-0.06, 0.07, 1.72, (-0.11, 0.06)), (0.0, -0.09, 1.55, (0.03, -0.2))):
            stalk(m, rng, g, x, z, level, h, lean=l)
        out.append(finish(m, 1.9, maize_light, floor=0.42, sway=0.05, flutter=0.5))
    return out, dict(height=1.9, clumps=[])


BED = 3.6


def holes(name, dx, dz, miss, half=BED / 2):
    """Planting holes of a piece of a field: rows along x."""
    rng = rng_for(f'{name}-holes')
    nz, nx = int(round(2 * half / dz)), int(round(2 * half / dx))
    return [((i + 0.5) / nx * 2 * half - half + rng.normal(0, 0.07) + 0.12 * (j % 2), (j + 0.5) / nz * 2 * half - half + rng.normal(0, 0.05), rng.uniform(0.82, 1.06)) for j in range(nz) for i in range(nx) if rng.random() > miss]


def corn_bed_of(name, miss, height=1.86):
    """Four rows of five holes, a third of them empty: a piece of a standing field, as it is seen from the road and across the valley."""
    spots = holes(name, 0.72, 0.9, miss)
    out = []
    for level in range(3):
        rng, g = rng_for(name), rng_level(name, level)
        m = Mesh()
        for k, (x, z, s) in enumerate(spots):
            n = 2 + (rng.random() < 0.45)
            for i in range(n):
                a = rng.uniform(0, TAU)
                t = flat(a) * 0.08
                h = height * s * rng.uniform(0.82, 1.0)
                l = rng.normal(0, 0.1, 2) + [t[0], t[2]]
                turn = rng.uniform(0, TAU)
                cell = rng.choice(['corn1', 'corn2'])
                if level == 2:
                    continue
                if level == 1 and i > 1:
                    continue
                u = unit([l[0], 1, l[1]])
                base = np.array([x + t[0], -0.06, z + t[2]])
                for j in range(2 if level == 0 else 1):
                    cards(m, FIELD, [cell], base, flat(turn + 1.5 * j), u, h / 1.86, g, ('hull', 'quad')[level], wind=(0.0, 1.0), bend=lambda p, n: outward(p, n, flat(turn), 0.6, 0.2, 0.6))
                if level == 0:
                    for j in range(3):
                        f = 0.25 + 0.2 * j + rng.uniform(0, 0.1)
                        o = flat(turn + j * math.pi + rng.normal(0, 0.8))
                        q = base + u * h * f
                        leaf = arch(q, unit(o + UP * 1.2), 0.3, 2.4, 2)
                        down = arch(leaf[-1], unit(o * 0.45 - UP), 0.36, 1.2, 2, rng.normal(0, 0.5))
                        strip(m, FIELD, rng.choice(['corn_leaf1', 'corn_leaf2']), np.vstack([leaf, down[1:]]), UP - o * 0.5, 1.0, fold=0.0, width=0.6, rng=g, wind=(0.1, 1.0), roll=rng.normal(0, 1.0))
        if level == 2:
            # Pictures of a whole piece of a row: along the four rows, and across.
            for j in range(4):
                z = (j + 0.5) / 4 * BED - BED / 2
                for sx in (-0.9, 0.9):
                    cards(m, FIELD, ['corn_row'], [sx + g.normal(0, 0.1), -0.06, z + g.normal(0, 0.06)], np.array([0.12 * (j % 2), 0.1, 1]), UP, height / 1.86 * g.uniform(0.86, 0.96), g, 'quad', wind=(0.0, 1.0), bend=lambda p, n: outward(p, n, np.array([0.0, 0, 0]), 0.8, 0.0, 0.4))
            for i in range(2):
                for sz in (-0.9, 0.9):
                    cards(m, FIELD, ['corn_row'], [(i - 0.5) * 1.7, -0.06, sz], np.array([1, 0.1, 0.15]), UP, height / 1.86 * g.uniform(0.84, 0.94), g, 'quad', wind=(0.0, 1.0), bend=lambda p, n: outward(p, n, np.array([0.0, 0, 0]), 0.8, 0.0, 0.4))
        out.append(finish(m, height, maize_light, floor=0.4, sway=0.04, flutter=0.5))
    return out, dict(height=height, clumps=[])


@plant('corn_bed', 'field', 'crop')
def corn_bed():
    return corn_bed_of('corn_bed', 0.24)


@plant('corn_bed2', 'field', 'crop')
def corn_bed2():
    """A poorer corner of the field: more holes, lower."""
    return corn_bed_of('corn_bed2', 0.48, 1.68)


@plant('corn_stook', 'field', 'crop')
def corn_stook():
    """Cut stalks set up as a tent to dry, tied under the tassels."""
    rng0 = rng_for('corn_stook')
    n = 26
    feet = [(i * 2.39996 + rng0.normal(0, 0.1), 0.58 * (0.72 + 0.28 * ((i * 0.618) % 1)), rng0.uniform(0.86, 1.06)) for i in range(n)]
    out = []
    for level in range(3):
        g = rng_level('corn_stook', level)
        m = Mesh()

        def bend(pts, nn):
            o = unit(pts * [1, 0, 1] + 1e-4)
            return unit(o * 0.8 + UP * 0.35 + nn * np.sign((nn * o).sum(-1, keepdims=True) + 1e-6) * 0.3)
        if level == 0:
            for i, (a, r, k) in enumerate(feet):
                foot, knot = flat(a) * r - UP * 0.08, flat(a) * 0.07 + UP * 1.22
                top = knot + (knot - foot) * [0.36, 0.22, 0.36] * k
                tube(m, FIELD, 'corn_cane', np.array([foot, (foot + knot) / 2 + g.normal(0, 0.015, 3), knot, top]), [0.014, 0.012, 0.008, 0.003], 4, tile=0.95, span=1.0)
            for i in range(46):
                a = i * 2.39996
                f = g.uniform(0.12, 0.98)
                r = 0.58 * (1 - f) + 0.09
                o = flat(a)
                q = o * r + UP * 1.22 * f
                p = arch(q, unit(o + UP * g.uniform(-0.3, 0.8)), g.uniform(0.32, 0.58), g.uniform(1.6, 2.6), 3, g.normal(0, 0.7))
                strip(m, FIELD, g.choice(['corn_leaf1', 'corn_leaf1', 'corn_leaf2']), p, UP + o * 0.2, 1.0, width=0.55, rng=g, wind=(0.1, 0.8), roll=g.normal(0, 1.2))
            tube(m, FIELD, 'corn_cane', np.array([flat(b) * 0.115 + UP * (1.2 + 0.015 * math.sin(2 * b)) for b in np.linspace(0, TAU, 9)]), 0.013, 3, tile=0.95, span=1.0)
        for i in range((9, 7, 0)[level]):
            # The wall of stalks: strips cut from the picture of a sheaf, narrow at the knot.
            a = i / (9, 7, 1)[level] * TAU
            foot, knot = flat(a) * 0.53 - UP * 0.06, flat(a) * 0.075 + UP * 1.22
            o = unit(flat(a) + UP * 0.35)
            cards(m, FIELD, ['sheaf'], foot * [0.9, 1, 0.9], o, knot - foot, (0.8, 0.86)[level], g, 'quad', bend=bend, wind=(0.0, 0.5))
        for i in range((4, 3, 4)[level]):
            cards(m, FIELD, ['stook'], [0, -0.05, 0], flat(i / (4, 3, 4)[level] * math.pi + 0.2), UP, (0.94, 0.97, 0.98)[level], g, ('hull', 'quad', 'quad')[level], bend=bend, wind=(0.0, 0.5))
        out.append(finish(m, 1.7, lambda p: np.clip(0.3 + np.hypot(p[:, 0], p[:, 2]) * 0.9 + 0.25 * p[:, 1], 0, 1), floor=0.35, sway=0.02, flutter=0.4))
    return out, dict(height=1.75, clumps=[])


# ------------------------------------------------------------------ buckwheat

def buck_light(p):
    return np.clip(0.2 + p[:, 1] / 0.5 * 0.85, 0, 1)


@plant('buckwheat', 'field', 'crop')
def buckwheat():
    """Tam giác mạch in bloom, a clump of a dozen plants: red stems, arrow-shaped leaves, clusters of pink and white."""
    out = []
    spec = [(i * 2.39996, 0.2 * math.sqrt((i + 0.3) / 9), 0.92 + 0.2 * ((i * 0.618) % 1)) for i in range(9)]
    for level in range(3):
        g = rng_level('buckwheat', level)
        m = Mesh()
        for i, (a, r, s) in enumerate(spec[: (9, 5, 3)[level]]):
            o = flat(a)
            cards(m, FIELD, ['buck1' if i % 2 else 'buck2'], o * r - UP * 0.04, flat(a + 1.3 + g.normal(0, 0.4)) + UP * 0.08, UP + o * (0.12 + 0.9 * r), s * (1, 1.05, 1.1)[level], g, ('hull', 'quad', 'quad')[level], bend=lambda p, n, o=o: outward(p, n, o, 0.85, 0.3, 0.3), wind=(0.0, 1.0))
        for i in range((4, 2, 1)[level]):
            a = i * 1.9 + 0.4
            cards(m, FIELD, ['buck_top'], flat(a) * (0.12, 0.08, 0)[level] + UP * (0.42 + 0.03 * i), UP + flat(a) * 0.35, g.normal(0, 1, 3), (0.62, 0.8, 0.95)[level], g, ('hull', 'quad', 'quad')[level], (0.3, 0.2, 0.0)[level], bend=lambda p, n: UP + p * [0.8, 0, 0.8], wind=(0.6, 0.9))
        out.append(finish(m, 0.55, buck_light, floor=0.3, sway=0.04, flutter=0.6))
    return out, dict(height=0.55, clumps=[])


@plant('buckwheat_bed', 'field', 'crop')
def buckwheat_bed():
    """A closed piece of a bed, 3.5 m wide, its surface as uneven as the ground: upright plants, clusters laid over them, a skirt of low ones round the edge."""
    half = 1.75
    top = lambda x, z: 0.86 + 0.15 * math.sin(x * 2.1 + 1) * math.cos(z * 1.7) - 0.16 * (math.hypot(x, z) / half) ** 4
    rng0 = rng_for('buckwheat_bed')
    spots = []
    for i in range(70):
        r, a = half * math.sqrt((i + 0.5) / 70), i * 2.39996 + rng0.normal(0, 0.1)
        x, z = math.cos(a) * r, math.sin(a) * r
        spots.append((x, z, top(x, z) + rng0.normal(0.04, 0.06)))
    rim = [(half * rng0.uniform(0.9, 1.06), (i + rng0.uniform(-0.3, 0.3)) / 20 * TAU, rng0.uniform(0.6, 0.86)) for i in range(20)]
    out = []

    def bend(p, nn):
        return unit(UP + nn * [0.35, 0, 0.35] * np.sign(nn[:, 2:] + 1e-6) + p * [0.08, 0, 0.08])
    for level in range(3):
        g = rng_level('buckwheat_bed', level)
        m = Mesh()
        if level < 2:
            for i, (x, z, s) in enumerate(spots[:: (1, 2)[level]]):
                cards(m, FIELD, [g.choice(['buck1', 'buck2'])], [x, -0.05, z], flat(g.uniform(0, TAU)) + UP * 0.1, UP + g.normal(0, 0.1, 3), s * (1.02, 1.12)[level], g, ('hull', 'quad')[level], bend=bend, wind=(0.0, 1.0))
            for i, (r, a, s) in enumerate(rim[:: (1, 2)[level]]):
                cards(m, FIELD, [g.choice(['buck1', 'buck2'])], flat(a) * r - UP * 0.05, flat(a) + UP * 0.2, UP + flat(a) * g.uniform(0.1, 0.4) + g.normal(0, 0.1, 3), s * (1.0, 1.25)[level], g, ('hull', 'quad')[level], bend=bend, wind=(0.0, 1.0))
        else:
            for i in range(6):
                f = (i + 0.5) / 3 - 1
                w = math.sqrt(1 - f * f)
                for k in (0, 1):
                    d = flat(k * 1.57 + 0.12 * (i % 2))
                    s = np.array([-d[2], 0, d[0]])
                    for q in (-1, 1):
                        cards(m, FIELD, ['buck_far'], d * f * half * 0.94 - UP * 0.05 + s * q * half * 0.5 * w, d + UP * 0.15, UP, g.uniform(0.94, 1.06), g, 'quad', bend=bend, wind=(0.0, 1.0))
        k = (34, 14, 9)[level]
        for i in range(k):
            r, a = half * 0.9 * math.sqrt((i + 0.5) / k), i * 2.39996 + 0.7
            x, z = math.cos(a) * r, math.sin(a) * r
            tilt = flat(a) * (0.1 + 0.32 * (r / half) ** 3) + g.normal(0, 0.16, 3) * [1, 0, 1]
            cards(m, FIELD, ['buck_top'], [x, 0.455 * top(x, z), z], UP + tilt, g.normal(0, 1, 3), (0.8, 1.25, 1.55)[level] * g.uniform(0.85, 1.15), g, ('hull', 'quad', 'quad')[level], (0.22, 0.1, 0)[level], bend=lambda p, n: UP + n * 0.2, wind=(0.6, 0.9))
        out.append(finish(m, 0.55, buck_light, floor=0.34, sway=0.03, flutter=0.6))
    return out, dict(height=0.55, clumps=[])


# ------------------------------------------------------------------ grasses and herbs

@plant('silver_grass', 'field', 'reed')
def silver_grass():
    """Chè vè and lau: a clump up to the chest, half dry, with silver heads combed to one side that light up against the sun."""
    rng = rng_for('silver_grass')
    clumps = [(i * 2.39996 + rng.normal(0, 0.3), 0.3 * math.sqrt((i + 0.2) / 9), rng.uniform(0.82, 1.12)) for i in range(9)]
    heads = [(rng.uniform(0, TAU), 0.34 * math.sqrt(rng.random()), rng.uniform(1.6, 2.12), rng.choice(['plume1', 'plume2', 'plume1'])) for _ in range(15)]
    out = []
    for level in range(3):
        g = rng_level('silver_grass', level)
        m = Mesh()
        if level < 2:
            for a, r, s in clumps[: (9, 5)[level]]:
                o = flat(a)
                cards(m, FIELD, [g.choice(['mis1', 'mis2'])], o * r - UP * 0.1, flat(g.uniform(0, TAU)) + UP * 0.1, UP + o * (0.1 + 0.7 * r), s * (1, 1.12)[level], g, ('hull', 'quad')[level], bend=lambda p, n, o=o: outward(p, n, o), wind=(0.0, 1.0))
            for i in range((16, 6)[level]):
                # Single blades that arch out of the clump.
                a = i * 2.39996 + g.normal(0, 0.3)
                o = flat(a)
                p = arch(o * 0.1 + UP * 0.05, unit(o * g.uniform(0.35, 0.7) + UP), g.uniform(0.95, 1.4), g.uniform(1.5, 2.3), (5, 3)[level], g.normal(0, 0.25))
                strip(m, FIELD, 'mis_leaf', p, UP * 0.3 - o, 1.0, fold=0.35 if level == 0 else 0, width=(0.6, 1.0)[level], rng=g, wind=(0.05, 1.0), roll=g.normal(0, 0.7))
            for a, r, y, cell in heads[: (15, 8)[level]]:
                o = flat(a)
                top = o * r * 1.9 + UP * y + np.array([0.1, 0, 0])
                foot = o * r * 0.4
                stem = bezier(foot, foot + UP * y * 0.6, top - UP * 0.42, (4, 2)[level])
                u = unit(stem[-1] - stem[-2])
                tube(m, FIELD, 'corn_cane', stem, np.linspace(0.0045, 0.0028, len(stem)) * (1, 1.6)[level], 3, tile=0.95, wind=(0, 0.9))
                t = g.uniform(-0.5, 0.5)
                for k in range(2 if level == 0 else 1):
                    cards(m, FIELD, [cell], stem[-1] - u * 0.2, flat(t + 1.57 + 1.1 * k), u, g.uniform(0.9, 1.15) * (1, 1.2)[level], g, 'quad', flip=False, wind=(0.75, 1.0), bend=lambda p, n: nn_soft(n))
        else:
            for i in range(3):
                cards(m, FIELD, ['mis_far'], [0, -0.06, 0], flat(i * 1.05 + 0.2), UP, 1.02, g, 'quad', wind=(0.0, 1.0), bend=lambda p, n: outward(p, n, np.zeros(3), 0.85, 0, 0.35))
        out.append(finish(m, 2.1, lambda p: np.clip(0.2 + p[:, 1] / 2.1 * 1.3, 0, 1), floor=0.28, sway=0.06, flutter=0.95))
    return out, dict(height=2.1, clumps=[])


def nn_soft(n):
    return n * [0.25, 0.1, 0.25] + UP


@plant('dry_grass', 'field', 'turf')
def dry_grass():
    """Straw-yellow tussock, green at the heart, thin empty heads."""
    return stand(FIELD, 'dry_grass', 9, 0.3, ['tuft1', 'tuft1', 'tuft2'], 0, 0.5, 1.05, lean=0.5, counts=(1.0, 0.45, 0.24))


@plant('grass_drift', 'field', 'ground')
def grass_drift():
    """Two metres of tussocks at their natural distance, with gaps. Covers the slopes as far as one can see."""
    rng = rng_for('grass_drift')
    spec = [(i * 2.39996 + rng.normal(0, 0.4), 1.12 * math.sqrt((i + 0.4) / 17), rng.uniform(0.62, 1.12), rng.choice(['tuft1', 'tuft1', 'tuft1', 'tuft2'])) for i in range(17)]
    out = []
    for level in range(3):
        g = rng_level('grass_drift', level)
        m = Mesh()
        if level < 2:
            for i, (a, r, s, cell) in enumerate(spec):
                c = flat(a) * r - UP * 0.05
                t = g.uniform(0, TAU)
                for k in range((3, 1)[level]):
                    o = flat(t + k * 2.1)
                    cards(m, FIELD, [cell], c + o * 0.05, flat(t + k * 2.1 + 1.2) + UP * 0.12, UP + o * 0.3, s * g.uniform(0.85, 1.1) * (1, 1.18)[level], g, ('hull', 'quad')[level], wind=(0.0, 1.0), bend=lambda p, n, o=o: outward(p, n, o, 0.85, 0.35, 0.3))
        else:
            for i in range(5):
                d = flat(i * 1.257 + 0.2)
                cards(m, FIELD, ['drift1' if i % 3 else 'drift2'], d * (0.3 if i % 2 else -0.35) - UP * 0.04, d + UP * 0.25, UP, 0.98 * g.uniform(0.9, 1.05), g, 'quad', wind=(0.0, 1.0), bend=lambda p, n: outward(p, n, np.zeros(3), 0.95, 0, 0.3))
        out.append(finish(m, 0.5, lambda p: np.clip(0.3 + p[:, 1] / 0.5 * 1.1, 0, 1), floor=0.35, sway=0.0, flutter=0.8))
    return out, dict(height=0.5, clumps=[])


@plant('wormwood', 'field', 'clump')
def wormwood():
    """Ngải cứu gone wild along walls and paths: grey-green, brown seed heads."""
    return stand(FIELD, 'wormwood', 8, 0.26, ['worm1', 'worm2'], 0, 0.8, 1.06, lean=0.36, counts=(1.0, 0.5, 0.3), upright=0.06)
