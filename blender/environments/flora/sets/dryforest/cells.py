"""Leaf atlas of the dry forest below the pines, February: broad leaves turned to rust and half fallen, bare grey crowns, thorny bamboo, orchards."""
import math

import numpy as np

from cellkit import BASES, COMMON_SKINS, dome_tips, tone, whorl
from leafkit import OUTLINE, TAU, arc, blade_skin, curve, frame, leaf, pinnate_skin, smooth, stem_skin, tube, unit

# The skins below are the real colours: pack_atlas.py takes out what the game's leaf shader puts on top.
TRUE_COLOUR = True

# Place of each cell in units of 128 px: column, row, columns, rows; row 0 is the top of the picture.
LAYOUT = {
    'dry': {
        'bark_block': (0, 0, 2, 4), 'bark_ash': (2, 0, 2, 4), 'bark_twig': (4, 0, 1, 4), 'bark_culm': (5, 0, 1, 4), 'rust_spr1': (6, 0, 5, 4), 'rust_spr2': (11, 0, 5, 4),
        'rust_far': (0, 4, 5, 4), 'twig_fine': (5, 4, 4, 4), 'twig_far': (9, 4, 5, 4), 'bark_pine': (14, 4, 2, 4),
        'bam_spr1': (0, 8, 4, 4), 'bam_spr2': (4, 8, 4, 4), 'bam_far': (8, 8, 4, 4), 'litter': (12, 8, 4, 4),
        'orch_spr': (0, 12, 4, 4), 'orch_top': (4, 12, 4, 4), 'orch_far': (8, 12, 4, 4), 'roots': (12, 12, 4, 4),
    },
}


def dull(skin, through):
    """Dry or thick leaves: only this share of a broad leaf's light comes through."""
    skin.trans = skin.trans * through
    return skin


SKINS = {
    **COMMON_SKINS,
    'rust': lambda: dull(pinnate_skin('rust', '#8E4F30', '#B27C54', '#A8765A', pairs=11, slope=0.35, gloss=0.5, shape=(256, 128), midrib=0.05, young='#A66A36', mottle=0.45), 0.75),
    'rust_dark': lambda: dull(pinnate_skin('rust_dark', '#6C4230', '#8E6248', '#8A6650', pairs=11, slope=0.35, gloss=0.6, shape=(256, 128), midrib=0.05, young='#7E5434', mottle=0.5), 0.6),
    'ochre': lambda: dull(pinnate_skin('ochre', '#A07A3C', '#BE9C60', '#AE8C58', pairs=11, slope=0.35, gloss=0.5, shape=(256, 128), midrib=0.05, young='#8C8440', mottle=0.45), 0.8),
    'twig_ash': lambda: stem_skin('twig_ash', '#9A948A', '#5C554C'),
    'twig_dark': lambda: stem_skin('twig_dark', '#6E6256', '#3A322A'),
    'bam_leaf': lambda: dull(blade_skin('bam_leaf', '#7C8644', '#9AA064', '#8A9258', shape=(256, 32), gloss=0.45, tip='#B09C5C', tip_amount=0.7, streaks=0.3), 0.8),
    'bam_dry': lambda: dull(blade_skin('bam_dry', '#B09A62', '#C4B282', '#B09A62', shape=(256, 32), gloss=0.7, tip='#94804E', tip_amount=0.5, streaks=0.4), 0.7),
    'culm': lambda: stem_skin('culm', '#8E9150', '#6A6A38', gloss=0.4),
    'orch': lambda: dull(pinnate_skin('orch', '#3A5426', '#66803F', '#76774A', pairs=9, gloss=0.26, shape=(256, 128), young='#4E6A2C'), 0.7),
    'orch_new': lambda: pinnate_skin('orch_new', '#7E8440', '#A2A868', '#8C8A54', pairs=9, gloss=0.34, shape=(256, 128), young='#94683C'),
    'root': lambda: stem_skin('root', '#7A5A44', '#3E2A20'),
}

BASES.update({'rust': '#8E4F30', 'rust_dark': '#6C4230', 'ochre': '#A07A3C', 'orch': '#3A5426', 'orch_new': '#7E8440'})

OUTLINE['broad'] = curve([(0, 0.04), (0.06, 0.16), (0.22, 0.29), (0.45, 0.32), (0.68, 0.25), (0.86, 0.12), (0.95, 0.04), (1, 0.0)])


# ------------------------------------------------------------------ leaves of the dry season

def crook(rng, p, d, length, r, depth, sk, out, bag, spread=0.9, rise=0.25, wobble=0.13, forks=(2, 4), thinnest=0.0016, shade=1.0):
    """Crooked twig that forks; `out` collects its ends."""
    line = arc(p, d, length, [0, rise, 0], 6, wobble, rng)
    c = shade * rng.uniform(0.85, 1.12)
    tube(bag, sk, line, r, max(thinnest, r * 0.6), 5 if r > 0.004 else 3, tint=(c, c, c, 0))
    end = unit(line[-1] - line[-2])
    if depth == 0:
        out.append((line, end))
        return
    crook(rng, line[-1], unit(end + rng.normal(0, 0.18, 3)), length * 0.7, max(thinnest, r * 0.62), depth - 1, sk, out, bag, spread, rise, wobble, forks, thinnest, shade)
    for i in range(int(rng.integers(*forks))):
        k = int(rng.integers(2, 6))
        sgn = -1 if i % 2 else 1
        side = np.array([sgn * rng.uniform(0.6, 1.1) * spread, rng.uniform(-0.05, 0.4), rng.normal(0, 0.55)])
        crook(rng, line[k], unit(unit(line[k] - line[k - 1]) * 0.7 + side), length * rng.uniform(0.5, 0.8), max(thinnest, r * 0.55), depth - 1, sk, out, bag, spread, rise, wobble, forks, thinnest, shade)


def withered(bag, rng, p, axis, n, length, shade=1.0, nv=9, mix=(0.5, 0.25)):
    """Big leaves at the end of a twig, dry and curled, hanging from their stalks. mix: share of rust-red and of brown ones, the rest is ochre."""
    axis = unit(axis)
    a, _, b = frame(axis, [0.31, 0.2, 0.93] if abs(axis[2]) < 0.9 else [0.2, 0.97, 0.1])
    turn = rng.uniform(0, TAU)
    for i in range(n):
        az = turn + i * 2.39996
        o = a * math.cos(az) + b * math.sin(az)
        inc = rng.uniform(0.6, 1.5)
        stalk = unit(axis * math.cos(inc) + o * math.sin(inc) + [0, -0.15, 0])
        q = np.asarray(p) + stalk * length * rng.uniform(0.18, 0.3)
        tube(bag, 'twig_dark', [p, q], 0.0018, 0.0012, 3)
        r = rng.random()
        sk = 'rust' if r < mix[0] else 'rust_dark' if r < mix[0] + mix[1] else 'ochre'
        d = unit(stalk * 0.7 + [rng.normal(0, 0.25), -rng.uniform(0.3, 1.1), rng.normal(0, 0.3)])
        c = shade * rng.uniform(0.78, 1.2)
        leaf(bag, sk, q, d, o * 0.5 + rng.normal(0, 0.3, 3) + [0, 0.5, 0.5], length * rng.uniform(0.7, 1.15), 'broad', rng.uniform(0.75, 1.0), fold=rng.uniform(0.15, 0.8), droop=rng.uniform(-0.5, 0.9), twist=rng.normal(0, 0.5), wave=0.03, waves=2.5,
             nu=2, nv=nv, tint=(c * rng.uniform(0.95, 1.08), c, c * 0.95, 0.35), phase=rng.uniform(0, 6))


def rust_spray(height, share, leaves, lean=0.0):
    """End of a limb in February: side twigs that still hold bunches of rust-coloured leaves, others already bare."""
    def build(bag, rng):
        main = arc([0, 0, 0], [lean, 1, 0], height * 0.9, [lean * 2, 0.1, 0.05], 12, 0.07, rng)
        tube(bag, 'twig_dark', main, 0.0115, 0.0045, 5)
        spots = []
        for i in range(15):
            t = 0.16 + 0.84 * i / 14
            k = min(11, int(t * 12))
            sgn = -1 if i % 2 else 1
            d = unit(main[12] - main[10]) if i == 14 else unit([sgn * rng.uniform(0.75, 1.15) * (1.12 - 0.35 * t), rng.uniform(0.15, 0.75), rng.normal(0, 0.5)])
            tw = arc(main[k], d, rng.uniform(0.3, 0.56) * (1.12 - 0.5 * t), [0, 0.25, 0], 7, 0.1, rng)
            tube(bag, 'twig_dark', tw, 0.0052, 0.0028, 4)
            spots.append((tw[-1], tw[-1] - tw[-2], leaves))
            spots.append((tw[4], tw[4] - tw[3] + [0, 0.02, 0.02], leaves - 2))
            side = arc(tw[3], unit(unit(tw[4] - tw[3]) * 0.6 + [sgn * -0.3, rng.uniform(0.3, 1), rng.normal(0, 0.5)]), rng.uniform(0.12, 0.24), [0, 0.2, 0], 5, 0.1, rng)
            tube(bag, 'twig_dark', side, 0.0034, 0.0022, 3)
            spots.append((side[-1], side[-1] - side[-2], leaves - 1))
        for p, d, n in sorted(spots, key=lambda s: s[0][2]):
            if rng.random() < share:
                withered(bag, rng, p, d, n, 0.135, shade=0.72 + 0.34 * smooth(-0.2, 0.2, p[2]), nv=7, mix=(0.55, 0.25))
        return 'base'
    return build


def rust_mass(bag, rng):
    """Part of the crown for the far levels: a torn cloud of brown leaves, sky and dark wood in its gaps."""
    holes = [(np.array([math.cos(a), math.sin(a)]) * rng.uniform(0.35, 0.95) * [1.3, 1.0], rng.uniform(0.2, 0.36)) for a in rng.uniform(0, TAU, 9)]
    spots = []
    for _ in range(3200):
        q = rng.uniform(-1, 1, 2) * [1.4, 1.12]
        a = math.atan2(q[1], q[0])
        edge = 0.8 + 0.2 * math.sin(2 * a + 0.6) * math.sin(3 * a + 1.9) + 0.16 * math.sin(5 * a + 1) + 0.1 * math.sin(9 * a)
        if math.hypot(q[0] / 1.4, q[1] / 1.12) > edge or any(np.hypot(*(q - h)) < r for h, r in holes):
            continue
        if all(np.hypot(*(q - s)) > rng.uniform(0.13, 0.27) for s in spots):
            spots.append(q)
    for i in range(6):
        f = (i + 0.5) / 6 - 0.5
        tube(bag, 'twig_dark', arc([f * 0.5, -0.85 + 0.5 * abs(f), -0.1], [f * 2.3, 1, 0], 1.55 * (1 - 0.35 * abs(f)), [f, 0, 0], 9, 0.1, rng), 0.018, 0.006, 5, tint=(0.8, 0.8, 0.8, 0))
    for q in sorted(spots, key=lambda q: q[1]):
        p = np.array([q[0], q[1], rng.uniform(-0.3, 0.25)])
        foot = p * [0.62, 0.7, 0.5] + [0, -0.2, 0]
        line = arc(foot, p - foot, np.linalg.norm(p - foot), (p - foot) * [0.3, -0.2, 0], 5, 0.1, rng)
        tube(bag, 'twig_dark', line, 0.0085, 0.0045, 4)
        if rng.random() < 0.88:
            withered(bag, rng, p, line[-1] - line[-2] + [0, 0, 0.1], int(rng.integers(5, 10)), 0.18, shade=(0.66 + 0.42 * smooth(-0.8, 0.8, q[1])) * (0.85 + 0.5 * (p[2] + 0.3)), nv=5)
        else:
            crook(rng, p, line[-1] - line[-2], 0.22, 0.004, 1, 'twig_dark', [], bag, thinnest=0.003)
    return 'centre'


def bare_twigs(height, depth, reach, thinnest=0.0029):
    """Leafless crown wood, forked down to twigs as thin as wire."""
    def build(bag, rng):
        ends = []
        crook(rng, np.zeros(3), [0.03, 1, 0], height * reach, 0.0125, depth, 'twig_ash', ends, bag, spread=0.85, rise=0.35, wobble=0.12, forks=(2, 4), thinnest=thinnest)
        return 'base'
    return build


def bare_mass(bag, rng):
    for i in range(7):
        f = (i + 0.5) / 7 - 0.5
        crook(rng, np.array([f * 0.12, 0, rng.uniform(-0.1, 0.1)]), unit([f * 2.2, 1, rng.normal(0, 0.15)]), 0.62 * (1 - 0.35 * abs(f)), 0.015, 3, 'twig_ash', [], bag, spread=0.85, rise=0.3, forks=(2, 4), thinnest=0.0056, shade=0.8 if i % 2 else 1.0)
    return 'base'


# ------------------------------------------------------------------ bamboo

def bam_leaves(bag, rng, line, n, length, dry, shade=1.0, nv=6):
    """Narrow leaves in two rows towards the end of a twig, hanging."""
    for i in range(n):
        t = 0.3 + 0.7 * (i + 0.5) / n
        k = min(len(line) - 2, int(t * (len(line) - 1)))
        p = line[k] + (line[k + 1] - line[k]) * (t * (len(line) - 1) - k)
        d0 = unit(line[k + 1] - line[k])
        sgn = -1 if i % 2 else 1
        side = unit(np.cross(d0, [0, 0.4, 1])) * sgn
        d = unit(d0 * 0.8 + side * rng.uniform(0.35, 0.8) + [0, -rng.uniform(0.15, 0.7), rng.normal(0, 0.25)])
        c = shade * rng.uniform(0.8, 1.18)
        leaf(bag, 'bam_dry' if rng.random() < dry else 'bam_leaf', p, d, [rng.normal(0, 0.4), 0.6, 0.8], length * rng.uniform(0.7, 1.15), 'lance', 0.62, fold=0.2, droop=rng.uniform(0.2, 0.9), nu=1, nv=nv, tint=(c * rng.uniform(0.95, 1.08), c, c * 0.94, 0))


def bam_spray(height, twigs, dry, lean):
    """A leafy side branch: arches over under the weight of its leaves."""
    def build(bag, rng):
        main = arc([0, 0, 0], [lean * 0.4, 1, 0], height * 1.05, [lean, -0.75, 0.05], 14, 0.04, rng)
        tube(bag, 'culm', main, 0.0055, 0.002, 5)
        for i in range(twigs):
            t = 0.16 + 0.84 * (i + rng.random() * 0.7) / twigs
            k = min(13, int(t * 14))
            sgn = -1 if i % 2 else 1
            d0 = unit(main[min(14, k + 1)] - main[k])
            tw = arc(main[k], unit(d0 * 0.8 + [sgn * rng.uniform(0.4, 1.0), rng.uniform(-0.1, 0.4), rng.normal(0, 0.45)]), rng.uniform(0.16, 0.36) * (1.1 - 0.4 * t), [0, -0.7, 0], 7, 0.06, rng)
            tube(bag, 'culm', tw, 0.0022, 0.0012, 3)
            bam_leaves(bag, rng, tw, int(rng.integers(6, 10)), 0.135, dry, shade=0.84 + 0.24 * smooth(-0.15, 0.15, tw[-1][2]))
        return 'base'
    return build


def bam_mass(bag, rng):
    """Outer part of the clump for the far levels: several arching tops with sky between them."""
    for j in range(8):
        f = (j + 0.5) / 8 - 0.5
        main = arc([f * 0.35, 0, rng.uniform(-0.25, 0.2)], [f * 0.9, 1, 0], rng.uniform(1.7, 2.25) * (1 - 0.35 * abs(f)), [f * 2.6, -0.75, 0], 16, 0.03, rng)
        tube(bag, 'culm', main, 0.014, 0.003, 4)
        for i in range(26):
            t = 0.22 + 0.78 * (i + rng.random()) / 26
            k = min(15, int(t * 16))
            d0 = unit(main[k + 1] - main[k])
            sgn = -1 if i % 2 else 1
            tw = arc(main[k], unit(d0 * 0.6 + [sgn * rng.uniform(0.4, 1.0), rng.uniform(-0.3, 0.3), rng.normal(0, 0.5)]), rng.uniform(0.2, 0.42), [0, -0.9, 0], 6, 0.06, rng)
            tube(bag, 'culm', tw, 0.0035, 0.002, 3)
            bam_leaves(bag, rng, tw, 8, 0.2, 0.25, shade=0.7 + 0.35 * t, nv=4)
    return 'base'


# ------------------------------------------------------------------ orchard and floor

ORCH = dict(outline='elliptic', width=0.8, droop=(0.2, 0.9), fold=0.3, yellow=0.02, brown=0.005, petiole=0.1)


def orch_spray(bag, rng):
    """Drooping twig of an evergreen fruit tree, long pointed leaves in two rows, a flush of pale young ones at some ends."""
    main = arc([0, 0, 0], [0.05, 1, 0], 0.62, [0.1, -0.1, 0.1], 9, 0.05, rng)
    tube(bag, 'twig_dark', main, 0.01, 0.005, 5)
    for i in range(15):
        t = 0.12 + 0.88 * i / 14
        k = min(8, int(t * 9))
        sgn = -1 if i % 2 else 1
        d = unit([0, 1, 0.1]) if i == 14 else unit([sgn * rng.uniform(0.7, 1.1) * (1.15 - 0.5 * t), rng.uniform(0.2, 0.7), rng.normal(0, 0.5)])
        tw = arc(main[k], d, rng.uniform(0.2, 0.34) * (1.1 - 0.45 * t), [0, -0.5, 0], 6, 0.05, rng)
        tube(bag, 'twig_dark', tw, 0.0035, 0.002, 3)
        shade = 0.82 + 0.25 * smooth(-0.15, 0.15, tw[-1][2])
        whorl(bag, 'orch_new' if rng.random() < 0.14 else 'orch', tw[-1], unit(tw[-1] - tw[-2] + np.array([0, 0.1, 0.3])), 7, 0.15, rng, down=(0, -0.6, 0.05), shade=shade, **ORCH)
        whorl(bag, 'orch', tw[3], unit(tw[3] - tw[2] + np.array([0, 0.3, 0.4])), 5, 0.14, rng, down=(0, -0.6, 0.05), shade=shade * 0.92, **ORCH)
    return 'base'


def orch_top(tips, radius, size, leaves=8, squash=1.0):
    def build(bag, rng):
        turn = rng.uniform(0, TAU)
        for depth, n, dark in ((-0.16, int(tips * 0.6), 0.5), (0.0, tips, 1.0)):
            for r, p in dome_tips(rng, n, radius, lift=0.24, jitter=0.45):
                a = math.atan2(p[1], p[0])
                k = 1 + 0.09 * math.cos(3 * a + turn) + 0.07 * math.cos(5 * a - turn)
                q = p * [k, k * squash, 1] + [0, 0, depth]
                sk = 'orch_new' if depth == 0 and rng.random() < 0.08 else 'orch'
                whorl(bag, sk, q, unit([q[0] / radius * 0.9, q[1] / radius * 0.9 + 0.12, 0.8]), leaves, size, rng, shade=dark * (0.86 + 0.2 * smooth(-0.8, 0.8, p[1] / radius) + 0.08 * (1 - r)), nu=1, nv=6, **ORCH)
        return 'centre'
    return build


def floor_leaves(bag, rng):
    """Fallen leaves of the dry forest, curled, a few lying on others, with twigs between them."""
    for i in range(120):
        a, r = rng.uniform(0, TAU), 0.6 * rng.random() ** 0.62
        k = 1 + 0.14 * math.sin(3 * a + 1) + 0.1 * math.sin(5 * a + 2)
        b = rng.uniform(0, TAU)
        c = rng.uniform(0.65, 1.2)
        q = rng.random()
        leaf(bag, 'rust' if q < 0.35 else 'rust_dark' if q < 0.75 else 'ochre', [math.cos(a) * r * k, math.sin(a) * r * k, 0.012 + 0.0004 * i], [math.cos(b), math.sin(b), rng.uniform(-0.05, 0.12)], rng.normal(0, 0.28, 3) + [0, 0, 1], rng.uniform(0.11, 0.19), 'broad', rng.uniform(0.75, 1.0),
             fold=rng.uniform(-0.3, 0.6), droop=rng.uniform(-0.8, 0.6), wave=0.04, nu=2, nv=6, tint=(c, c, c * 0.96, 0.6))
    for _ in range(9):
        a, r, b = rng.uniform(0, TAU), 0.42 * rng.random(), rng.uniform(0, TAU)
        tube(bag, 'twig_ash', arc([math.cos(a) * r, math.sin(a) * r, 0.05], [math.cos(b), math.sin(b), 0], rng.uniform(0.15, 0.4), rng.normal(0, 0.4, 3) * [1, 1, 0], 6, 0.14, rng), 0.005, 0.002, 4)
    return 'centre'


def torn_roots(bag, rng):
    """Broken roots of a tree that the storm threw over, bent and frayed, red soil still in them."""
    ends = []
    for i in range(11):
        f = (i + 0.5) / 11 - 0.5
        c = rng.uniform(0.75, 1.1)
        crook(rng, np.array([f * 0.3, 0, rng.uniform(-0.05, 0.05)]), unit([f * 2.4, 1, rng.normal(0, 0.25)]), rng.uniform(0.22, 0.4) * (1 - 0.4 * abs(f)), rng.uniform(0.012, 0.024), 2, 'root', ends, bag, spread=0.9, rise=-0.15, wobble=0.2, forks=(2, 4), thinnest=0.002, shade=c)
    return 'base'


# Real size of the pictures in metres: the width of centred cells, the height of the others.
REACH = {
    'rust_spr1': 1.12, 'rust_spr2': 1.12, 'rust_far': 2.9, 'twig_fine': 1.35, 'twig_far': 1.95, 'bam_spr1': 1.05, 'bam_spr2': 1.05, 'bam_far': 2.2, 'litter': 1.45,
    'orch_spr': 0.98, 'orch_top': 1.2, 'orch_far': 2.5, 'roots': 0.92,
}

CELLS = {
    'rust_spr1': rust_spray(1.08, 0.88, 6),
    'rust_spr2': rust_spray(1.05, 0.5, 5, lean=0.1),
    'rust_far': rust_mass,
    'twig_fine': bare_twigs(1.3, 4, 0.34),
    'twig_far': bare_mass,
    'bam_spr1': bam_spray(1.0, 26, 0.12, 0.35),
    'bam_spr2': bam_spray(0.95, 20, 0.4, -0.45),
    'bam_far': bam_mass,
    'litter': floor_leaves,
    'orch_spr': orch_spray,
    'orch_top': orch_top(24, 0.5, 0.15),
    'orch_far': orch_top(74, 1.06, 0.19, squash=0.95),
    'roots': torn_roots,
}
