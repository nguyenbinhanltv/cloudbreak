"""Pine forest of the Đà Lạt highlands: Pinus kesiya of different ages, bracken, dry grass and fallen needles.

The pine is a tall bare pole. Limbs leave it in loose whorls only in the upper part; each carries its needles in a few separate clouds
near its end, with the sky between them, and the top is flat or broken, never a cone.
"""
import math

import numpy as np

from plantkit import TAU, UP, Atlas, Mesh, bezier, cards, finish, openness, rng_for, sort_outside_in, tube, unit
from treekit import at_height, crossed_quads, plant, rng_level, rosette_plant, shrub, stand, trunk_line

PINE, FLOOR = Atlas('pine'), Atlas('floor')


def bole(m, line, r0, r1, level, bark=('bark_low', 'bark_mid', 'bark_high'), change=0.42):
    """Trunk with plated bark below and orange bark above. The piece between them starts and ends on whole pictures, so nothing shows."""
    H = line[-1][1]
    sides, step = ((12, 1), (7, 2), (4, 5))[level]
    keep = np.unique(np.concatenate([[0, 1], np.arange(1, len(line), step), [len(line) - 1]]))
    path = line[keep]
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    radius = r1 + (r0 - r1) * (1 - np.clip(path[:, 1] / H, 0, 1)) ** 0.8
    flare = (0.42, 0.5, 5)
    if len(bark) == 1:
        tube(m, PINE, bark[0], path, radius, sides, flare=flare)
        return
    tile = 3.0
    first = max(1, round(change * s[-1] / tile)) * tile
    cuts = [0, first, first + 5.0, s[-1]]
    for name, a, b, t in zip(bark, cuts[:-1], cuts[1:], (tile * (1, 1, 2)[level], 5.0, (2.6, 5.0, s[-1])[level])):
        at = np.unique(np.concatenate([[a], s[(s > a + 0.05) & (s < b - 0.05)], [b]]))
        piece = np.stack([np.interp(at, s, path[:, c]) for c in range(3)], -1)
        tube(m, PINE, name, piece, np.interp(at, s, radius), sides, flare=flare if a == 0 else None, tile=t)


def stub(m, p, d, length, r, level, g, cell='bark_limb', twig=None):
    """Dead remains of a limb: bends down, then up, and breaks off."""
    line = bezier(p, p + d * length * 0.6 - UP * length * 0.12, p + d * length + UP * length * 0.1, (3, 2, 1)[level])
    tube(m, PINE, cell, line, np.linspace(r, r * 0.4, len(line)), (5, 3, 3)[level])
    if twig and level < 2:
        t = g.uniform(0, TAU)
        cards(m, PINE, [twig], line[-1] - d * 0.1, np.cross(d, UP) + UP * math.cos(t) * 0.6, d + UP * 0.25, g.uniform(0.7, 1.1), g, 'quad', wind=(0.2, 0.7))


def clouds(m, spots, level, g, centre, size, counts, scale=1.0):
    """The needles. spots: (place, radius, squash, where the limb comes from). Each cloud is domed above and open below."""
    for k, (c, r, squash, root) in enumerate(spots):
        out = unit((c - root) * [1, 0.25, 1])

        def bend(pts, nn, c=c, r=r, squash=squash):
            a = unit((pts - c + UP * r * 0.25) / [1, squash, 1])
            b = unit((pts - centre) / size)
            s = np.sign((nn * a).sum(-1, keepdims=True) + 1e-6)
            return a * 0.6 + b * 0.35 + nn * s * 0.25 + UP * 0.12
        turn = g.uniform(0, TAU)
        if level == 0:
            n = max(4, int(round(counts[0] * r * r)))
            for i in range(n):
                f = math.sqrt((i + 0.5) / n)
                a = turn + i * 2.39996
                q = np.array([math.cos(a) * f, 0, math.sin(a) * f])
                # Boughs fan out from where the limb enters the cloud, the outer ones flatter.
                d = unit(q * 1.15 + out * 0.3 + UP * (1.05 - 0.75 * f) + g.normal(0, 0.16, 3))
                base = c + q * [r * 0.62, 0, r * 0.62] + UP * r * squash * (0.45 * (1 - f * f) - 0.55) - d * 0.2
                face = unit(np.cross(d, g.normal(0, 1, 3)) + UP * 0.25)
                cards(m, PINE, [g.choice(['spr1', 'spr2', 'spr1', 'spr2', 'spr3'])], base, face, d, scale * g.uniform(0.82, 1.18) * (0.72 + 0.28 * r), g, 'hull', bend=bend, wind=(0.25, 1.0))
            n = max(2, int(round(counts[1] * r * r)))
            for i in range(n):
                f = math.sqrt((i + 0.4) / n)
                a = turn + 1.3 + i * 2.39996
                q = np.array([math.cos(a) * f, 0, math.sin(a) * f])
                p = c + q * r * 0.8 + UP * r * squash * (0.62 * (1 - f * f) + 0.08)
                cards(m, PINE, [g.choice(['top1', 'top2'])], p, unit(UP + q * 0.7 + g.normal(0, 0.22, 3)), g.normal(0, 1, 3) + out, scale * g.uniform(0.85, 1.2) * (0.72 + 0.28 * r), g, 'hull', 0.22, bend=bend, wind=(0.5, 0.9))
        else:
            n = (3, 2)[level - 1] if r > 0.8 else (2, 1)[level - 1]
            for i in range(n):
                a = turn + i / n * math.pi + g.normal(0, 0.2)
                face = np.array([math.cos(a), g.uniform(-0.1, 0.35), math.sin(a)])
                w = 2.0 * r / 2.55 * (1.12, 1.25)[level - 1]
                cards(m, PINE, [g.choice(['pad1', 'pad1', 'pad2', 'pad3'])], c + UP * r * squash * 0.08, face, UP + out * 0.25 + g.normal(0, 0.1, 3), w * g.uniform(0.92, 1.1), g, 'quad', bend=bend, wind=(0.3, 0.9))
            cards(m, PINE, ['pad_top'], c + UP * r * squash * 0.3, UP + out * 0.3 + g.normal(0, 0.2, 3), g.normal(0, 1, 3), 2.0 * r / 2.3 * (1.0, 1.15)[level - 1], g, 'quad', (0.25, 0.0)[level - 1], bend=bend, wind=(0.4, 0.8))


def pine(name, H, lean, bare, reach, limbs, trunk, bow=0.0, flat=0.5, side=0.0, stubs=5, counts=(13, 7), sway=0.3, wobble=0.16, top=0.35, scale=1.0, droop=0.0, change=0.42, bark=('bark_low', 'bark_mid', 'bark_high')):
    """bare: share of the height without living limbs, reach: length of the longest limb, limbs: how many.

    flat: 0 = the limbs get steadily shorter upwards, 1 = the top is as wide as the middle; side: how much longer they are towards +x.
    """
    rng = rng_for(name)
    line = trunk_line(H, lean, rng, n=16, wobble=wobble, bow=bow, foot=1.4)
    arms = []
    turn = rng.uniform(0, TAU)
    for i in range(limbs):
        # Loose whorls: three or four limbs near one height, then a gap.
        w = i // 3
        t = (w + rng.uniform(-0.1, 0.32)) / math.ceil(limbs / 3)
        y = H * (bare + (0.965 - bare) * t)
        a = turn + i * 2.39996 + rng.normal(0, 0.3)
        d = np.array([math.cos(a), 0, math.sin(a)])
        profile = min(1.0, 0.55 + 1.6 * t) * (1 - (1 - flat) * smoothstep(0.3, 1.0, t))
        ln = reach * profile * rng.uniform(0.62, 1.12) * (1 + side * d[0])
        if rng.random() < 0.12:
            ln *= 0.55
        arms.append((y, d, max(0.7, ln), 0.1 + 0.75 * t - droop * (1 - t)))
    spots, bones = [], []
    for y, d, ln, rise in arms:
        a = at_height(line, y)
        b = a + d * ln + UP * ln * rise
        # Limbs start out level or sinking and turn up towards the light at their end.
        path = bezier(a, a + d * ln * 0.62 + UP * ln * (rise * 0.25 - 0.06), b, 5)
        path[1:-1] += rng.normal(0, 0.06, path[1:-1].shape)
        bones.append(path)
        r = 0.5 + 0.24 * ln * rng.uniform(0.8, 1.15)
        spots.append((b + UP * r * 0.12, r, rng.uniform(0.5, 0.68), path[3]))
        across = np.cross(d, UP)
        if ln > 1.7:
            for sgn in (-1, 1):
                if rng.random() < 0.78:
                    f = rng.uniform(0.5, 0.74)
                    q = path[int(f * 5)]
                    e = q + across * sgn * ln * rng.uniform(0.24, 0.4) + d * ln * rng.uniform(0.02, 0.2) + UP * ln * rng.uniform(0.04, 0.2)
                    bones.append(bezier(q, (q + e) / 2 - UP * 0.05, e, 2))
                    rr = r * rng.uniform(0.6, 0.85)
                    spots.append((e + UP * rr * 0.1, rr, rng.uniform(0.5, 0.66), q))
    tip = line[-1]
    for i in range(3):
        a = turn + i * 2.1
        r = top * reach * rng.uniform(0.5, 0.75) + 0.3
        spots.append((tip + np.array([math.cos(a), 0, math.sin(a)]) * r * 0.75 + UP * rng.uniform(-0.25, 0.3), r, 0.66, tip - UP))
    C, R = np.array([s[0] for s in spots]), np.array([[s[1], s[1] * s[2], s[1]] for s in spots])
    centre = (C * R[:, :1]).sum(0) / R[:, 0].sum()
    size = np.maximum((np.abs(C - centre) + R).max(0), 0.8)
    centre = centre - UP * size[1] * 0.3
    dead = [(H * bare * rng.uniform(0.45, 1.02), rng.uniform(0, TAU), rng.uniform(0.35, 1.5), rng.random() < 0.4) for _ in range(stubs)]
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        bole(m, line, trunk[0], trunk[1], level, bark, change)
        for k, path in enumerate(bones):
            ln = float(np.linalg.norm(path[-1] - path[0]))
            thick = 0.014 + 0.017 * ln
            if level == 2 and ln < reach * 0.6:
                continue
            p = path if level == 0 else path[[0, len(path) // 2, -1]] if level == 1 else path[[0, -1]]
            tube(m, PINE, 'bark_limb', p, np.linspace(thick, thick * 0.4, len(p)) * (1, 1.1, 1.5)[level], (5, 3, 3)[level], seed=float(k))
            if level == 0:
                # Twigs that carry the boughs.
                c, r, squash, _ = spots[k] if k < len(spots) else spots[-1]
                for i in range(3):
                    a = g.uniform(0, TAU)
                    e = path[-1] + np.array([math.cos(a) * r * 0.6, r * squash * g.uniform(0.0, 0.5), math.sin(a) * r * 0.6])
                    tube(m, PINE, 'bark_limb', bezier(path[-2], path[-1], e, 2), np.linspace(thick * 0.45, 0.01, 3), 3, seed=float(i))
        for y, a, ln, twig in dead[:(stubs, stubs, min(2, stubs))[level]]:
            stub(m, at_height(line, y), np.array([math.cos(a), g.uniform(-0.15, 0.2), math.sin(a)]), ln, 0.014 + 0.016 * ln, level, g, twig='twig_dead' if twig else None)
        clouds(m, spots, level, g, centre, size, counts, scale)
        # Pines let more light through than broad leaves do: the clouds shade mostly themselves.
        f = finish(m, H, lambda p: openness(p, C, R.mean(1) * 0.9, 0.5), floor=0.2, gamma=0.85, sway=sway, flutter=0.3)
        out.append(sort_outside_in(f, centre + UP * size[1] * 0.2))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


@plant('pine_old', 'pine', 'tall')
def pine_old():
    """The old pine of the ridges: a long bare pole and a wide, flat, broken crown."""
    return pine('pine_old', 26.5, 0.7, 0.66, 4.7, 17, (0.34, 0.1), flat=0.85, side=0.12, stubs=7, bow=0.35)


@plant('pine_tall', 'pine', 'tall')
def pine_tall():
    """Grown up between others: slim, crown narrow and one-sided, the top still climbing."""
    return pine('pine_tall', 24.0, -0.5, 0.64, 3.4, 18, (0.27, 0.07), flat=0.45, side=0.3, stubs=6, bow=-0.4, wobble=0.22)


@plant('pine_mid', 'pine', 'tall')
def pine_mid():
    """Middle-aged: straight, with a deep open crown of rising limbs, rounded above."""
    return pine('pine_mid', 18.0, 0.4, 0.5, 3.5, 20, (0.21, 0.05), flat=0.4, stubs=4, bow=0.15, change=0.5)


@plant('pine_young', 'pine', 'young')
def pine_young():
    """Young pine of the clearings: needles nearly down to the grass, long shoots, no tidy cone."""
    H = 5.4
    rng = rng_for('pine_young')
    line = trunk_line(H, 0.15, rng, n=10, wobble=0.07, foot=0.8)
    arms = []
    for i in range(19):
        w = i // 4
        t = (w + rng.uniform(0, 0.25)) / 5
        a = i * 2.39996 + rng.normal(0, 0.25)
        d = np.array([math.cos(a), 0, math.sin(a)])
        ln = (1.5 - 0.95 * t) * rng.uniform(0.7, 1.15)
        arms.append((H * (0.14 + 0.7 * t), d, ln, 0.5 + 0.5 * t))
    C = np.array([at_height(line, y) + d * ln * 0.75 + UP * ln * rise * 0.8 for y, d, ln, rise in arms])
    R = np.array([0.35 + 0.25 * ln for _, _, ln, _ in arms])
    out = []
    for level in range(3):
        g = rng_level('pine_young', level)
        m = Mesh()
        p = line[[0, 1, 3, 5, 7, 9, 11] if level == 0 else [0, 1, 6, 11] if level == 1 else [0, 11]]
        tube(m, PINE, 'bark_limb', p, 0.018 + 0.05 * (1 - np.clip(p[:, 1] / H, 0, 1)), (7, 4, 3)[level], tile=1.6)

        def bend(pts, nn):
            axis = np.stack([np.interp(pts[:, 1], line[:, 1], line[:, 0]), pts[:, 1] * 0.8, np.interp(pts[:, 1], line[:, 1], line[:, 2])], -1)
            o = unit((pts - axis) * [1, 0.5, 1] + 1e-4)
            return o * 0.7 + UP * 0.35 + nn * np.sign((nn * o).sum(-1, keepdims=True) + 1e-6) * 0.25
        for i, (y, d, ln, rise) in enumerate(arms):
            a = at_height(line, y)
            path = bezier(a, a + d * ln * 0.6 + UP * ln * rise * 0.2, a + d * ln + UP * ln * rise, 4)
            if level < 2:
                tube(m, PINE, 'bark_limb', path[::(2, 4)[level]], np.linspace(0.02, 0.008, (3, 2)[level]), 3)
            u = unit(path[-1] - path[1] + UP * 0.25 * ln)
            if level == 0:
                for j, f in enumerate((0.3, 0.55, 0.8, 1.0)[: 3 if ln < 0.9 else 4]):
                    b = path[int(f * 4)] - u * 0.25
                    s = np.cross(d, UP) * (-1 if j % 2 else 1) * (0 if f == 1 else 0.6)
                    cards(m, PINE, [g.choice(['spr3', 'spr1', 'spr2'])], b, np.cross(u + s, g.normal(0, 1, 3)) + UP * 0.3, u + s + g.normal(0, 0.12, 3), g.uniform(0.75, 1.0), g, 'hull', bend=bend, wind=(0.3, 1.0))
            elif level == 1:
                for j in range(2):
                    cards(m, PINE, [g.choice(['spr1', 'spr2'])], a + d * ln * 0.25, np.cross(u, g.normal(0, 1, 3)) + UP * 0.2, u, 0.55 + 0.62 * ln, g, 'quad', bend=bend, wind=(0.3, 1.0))
            elif i % 2 == 0:
                cards(m, PINE, [g.choice(['spr1', 'spr2'])], a, np.cross(u, UP) + g.normal(0, 0.5, 3), u, 0.8 + 0.8 * ln, g, 'quad', bend=bend, wind=(0.3, 1.0))
        for j in range((3, 2, 1)[level]):
            a = j * 1.05 + 0.4
            cards(m, PINE, ['candle'], line[-1] - UP * 0.95, [math.cos(a), 0.05, math.sin(a)], UP + g.normal(0, 0.05, 3), 1.15, g, ('hull', 'quad', 'quad')[level], bend=bend, wind=(0.5, 1.0))
        f = finish(m, H, lambda p: openness(p, C, R, 0.5), floor=0.25, sway=0.35)
        out.append(sort_outside_in(f, at_height(line, H * 0.5)))
    return out, dict(height=H, clumps=[])


@plant('pine_dead', 'pine', 'tall')
def pine_dead():
    """Struck by lightning years ago: a leaning silver pole with a splintered top and a few bare limbs."""
    H = 13.5
    rng = rng_for('pine_dead')
    line = trunk_line(H, 2.4, rng, n=12, wobble=0.2, bow=-0.3, foot=1.2)
    arms = [(H * rng.uniform(0.42, 0.97), i * 2.39996 + rng.normal(0, 0.4), rng.uniform(0.8, 2.9)) for i in range(13)]
    out = []
    for level in range(3):
        g = rng_level('pine_dead', level)
        m = Mesh()
        p = line[[(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13), (0, 1, 5, 9, 13), (0, 7, 13)][level], :]
        tube(m, PINE, 'bark_dead', p, 0.07 + 0.2 * (1 - np.clip(p[:, 1] / H, 0, 1)) ** 0.8, (10, 6, 4)[level], flare=(0.5, 0.5, 5))
        for i in range((5, 3, 1)[level]):
            a = i / 5 * TAU
            q = line[-1] + np.array([math.cos(a), 0, math.sin(a)]) * 0.045
            tube(m, PINE, 'bark_dead', np.array([q - UP * 0.25, q + UP * (0.25 + 0.5 * ((i * 0.37) % 1)) + np.array([math.cos(a), 0, math.sin(a)]) * 0.05]), np.array([0.05, 0.008]), 3)
        for y, a, ln in arms[: (13, 11, 6)[level]]:
            d = np.array([math.cos(a), 0.1, math.sin(a)])
            b = at_height(line, y)
            limb = bezier(b, b + d * ln * 0.6 - UP * 0.1 * ln, b + d * ln + UP * ln * rng_for(f'{y:.3f}').uniform(-0.1, 0.5), (4, 2, 1)[level])
            tube(m, PINE, 'bark_dead', limb, np.linspace(0.02 + 0.02 * ln, 0.012, len(limb)), (5, 3, 3)[level])
            for f in (2, 3, 4)[: 3 if level == 0 else 1 if level == 1 else 0]:
                q = limb[min(f, len(limb) - 1)]
                u = unit(d + np.cross(d, UP) * g.uniform(-0.8, 0.8) + UP * 0.35)
                cards(m, PINE, ['twig_grey'], q - u * 0.05, np.cross(u, g.normal(0, 1, 3)), u, (0.75, 1.15)[level] * g.uniform(0.7, 1.15), g, 'quad', wind=(0.1, 0.6))
        out.append(finish(m, H, lambda p: np.ones(len(p)), floor=0.8, sway=0.12, flutter=0.2))
    return out, dict(height=H, clumps=[])


# ------------------------------------------------------------------ the floor of the forest

@plant('bracken', 'floor', 'fern')
def bracken():
    """Bracken, knee to waist high: stiff stalks, fronds held out flat, here and there a rusty one."""
    return rosette_plant(FLOOR, 'bracken', ['bracken1', 'bracken1', 'bracken2', 'bracken_dry'], 14, 1.02, (1.4, 0.85), 1.15, 0.45, 1.0, (4, 2, 1), fold=0.16, keep=(1, 2, 1), far=crossed_quads(FLOOR, 'bracken_far', 1.2, 3), native=1.1)


@plant('bracken_low', 'floor', 'fern')
def bracken_low():
    return rosette_plant(FLOOR, 'bracken_low', ['bracken1', 'bracken2', 'bracken_dry'], 9, 0.74, (1.25, 0.7), 1.1, 0.3, 0.65, (3, 2, 1), fold=0.16, keep=(1, 2, 1), far=crossed_quads(FLOOR, 'bracken_far', 0.85, 2), native=1.1)


def bundle(name, n, radius, cells, H, scale, lean, far=None):
    return stand(FLOOR, name, n, radius, cells, 0, H, scale, lean=lean, counts=(1.0, 0.42, 0.2))


@plant('straw_tall', 'floor', 'grass')
def straw_tall():
    """Dry yellow grass up to the hip, with seed heads."""
    return bundle('straw_tall', 13, 0.72, ['tall1', 'tall2', 'tall1', 'tall3'], 1.15, 0.98, 0.32)


@plant('straw', 'floor', 'grass')
def straw():
    return bundle('straw', 9, 0.42, ['tall1', 'tall3', 'tall3', 'low1'], 0.8, 0.66, 0.4)


@plant('tussock', 'floor', 'grass')
def tussock():
    """Short tuft, half green, that also stands on the shoulder of the road."""
    return bundle('tussock', 9, 0.36, ['low1', 'low2', 'low1'], 0.42, 1.0, 0.5)


@plant('needles', 'floor', 'ground')
def needles():
    """Fallen needles and cones, a felt some two metres wide that hugs the slope."""
    out = []
    rng = rng_for('needles')
    spec = [(rng.uniform(0, TAU), 0.95 * math.sqrt((i + 0.2) / 9), rng.uniform(0, TAU), rng.choice(['litter1', 'litter2']), rng.uniform(0.85, 1.25)) for i in range(9)]
    for level in range(3):
        g = rng_level('needles', level)
        m = Mesh()
        for i, (a, r, t, cell, s) in enumerate(spec[:: (1, 2, 5)[level]]):
            cards(m, FLOOR, [cell], [math.cos(a) * r, 0.035 + 0.008 * i, math.sin(a) * r], UP + g.normal(0, 0.05, 3), [math.cos(t), 0, math.sin(t)], s * (1, 1.3, 1.9)[level], g, ('hull', 'quad', 'quad')[level], (0.06, 0, 0)[level], wind=(0.0, 0.0))
        if level == 0:
            for i in range(2):
                a = rng.uniform(0, TAU)
                cards(m, FLOOR, ['cones'], [math.cos(a) * 0.5, 0.14, math.sin(a) * 0.5], UP + g.normal(0, 0.2, 3), g.normal(0, 1, 3), 1.0, g, 'quad', 0.12, wind=(0, 0))
        out.append(finish(m, 0.3, lambda p: np.ones(len(p)), floor=0.85, sway=0, flutter=0.0))
    return out, dict(height=0.2, clumps=[])


@plant('heath', 'floor', 'shrub')
def heath():
    """Low leathery shrub of the clearings."""
    return shrub(FLOOR, 'heath', 'bush', [[0, 0.85, 0], [0.6, 0.6, 0.2], [-0.55, 0.65, 0.3], [0.1, 0.55, -0.65]], [[0.55, 0.45, 0.55], [0.5, 0.38, 0.5], [0.5, 0.38, 0.5], [0.45, 0.35, 0.45]], (60, 16, 6), (0.95, 0.62, 1.05), 1.3, bark=None)
