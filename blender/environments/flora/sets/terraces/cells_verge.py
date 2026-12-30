"""What grows beside the road and on the banks of the terraces: miscanthus with silver-pink plumes, daisies, maize, short grass."""
import math

import numpy as np

from cellkit import grass
from leafkit import OUTLINE, TAU, arc, blade_skin, curve, frame, leaf, pinnate_skin, smooth, stem_skin, tube, unit

LAYOUT = {
    'verge': {
        'mis1': (0, 0, 2, 4), 'mis2': (2, 0, 2, 4), 'mis_far': (4, 0, 2, 3), 'ngo_far': (6, 0, 2, 3),
        'plume1': (4, 3, 1, 2), 'plume2': (5, 3, 1, 2), 'ngo_leaf': (6, 3, 1, 3), 'ngo_dry': (7, 3, 1, 3),
        'daisy_w': (0, 4, 2, 2), 'daisy_y': (2, 4, 2, 2), 'tassel': (4, 5, 1, 2), 'cob': (5, 5, 1, 1), 'ngo_stem': (5, 6, 1, 2),
        'daisy_top': (0, 6, 2, 2), 'bo1': (2, 7, 3, 1), 'bo2': (2, 6, 2, 1), 'bo3': (6, 6, 2, 1), 'bo_far': (6, 7, 2, 1),
    },
}

OUTLINE['ray_floret'] = curve([(0, 0.05), (0.25, 0.1), (0.7, 0.14), (0.92, 0.11), (1, 0.03)])
OUTLINE['maize'] = curve([(0, 0.052), (0.08, 0.05), (0.3, 0.06), (0.55, 0.054), (0.8, 0.033), (1, 0.0)])


def thin(skin, through):
    skin.trans = skin.trans * through
    return skin


SKINS = {
    'mis_blade': lambda: blade_skin('mis_blade', '#6F7E3C', '#A5AA66', '#7F8C48', gloss=0.5, tip='#B09A5C', tip_amount=0.85, streaks=0.4),
    'mis_dry': lambda: thin(blade_skin('mis_dry', '#AE9B62', '#C8B988', '#AE9B62', gloss=0.7, tip='#948050', tip_amount=0.5, streaks=0.5), 0.7),
    'mis_hair': lambda: thin(blade_skin('mis_hair', '#CDB2A6', '#E6D6CC', '#CDB2A6', shape=(128, 16), gloss=0.7, tip='#EFE6DE', tip_amount=0.8), 0.9),
    'mis_stem': lambda: stem_skin('mis_stem', '#A79C5C', '#6E6438', gloss=0.6),
    'ngo': lambda: blade_skin('ngo', '#5F7C34', '#A9B870', '#6F8A42', gloss=0.44, tip='#A8A058', tip_amount=0.5, streaks=0.35),
    'ngo_old': lambda: thin(blade_skin('ngo_old', '#B59C66', '#D2BF92', '#B59C66', gloss=0.7, tip='#8E7448', tip_amount=0.6, streaks=0.5), 0.6),
    'ngo_cane': lambda: stem_skin('ngo_cane', '#8E9850', '#5C6030', gloss=0.5, trans=0.1),
    'husk': lambda: thin(blade_skin('husk', '#B9AC74', '#D6CC9E', '#B9AC74', gloss=0.6, tip='#8E7A4C', tip_amount=0.6, streaks=0.5), 0.4),
    'silk': lambda: stem_skin('silk', '#7A4A30', '#4A2C1E'),
    'daisy_white': lambda: thin(blade_skin('daisy_white', '#E4E2D8', '#F4F2EA', '#DDDACE', shape=(64, 32), gloss=0.6, tip='#E9E6DA', tip_amount=0.4, streaks=0.2), 0.6),
    'daisy_gold': lambda: thin(blade_skin('daisy_gold', '#E0B52C', '#F2CE52', '#E0B52C', shape=(64, 32), gloss=0.6, tip='#EBC440', tip_amount=0.4, streaks=0.2), 0.6),
    'daisy_eye': lambda: stem_skin('daisy_eye', '#C99A2A', '#8A6418', gloss=0.8),
    'herb': lambda: pinnate_skin('herb', '#5E7A36', '#8A9C58', '#728A48', pairs=5, gloss=0.55, shape=(128, 64), young='#7F9A48'),
    'herb_stem': lambda: stem_skin('herb_stem', '#7C8A48', '#5A5230'),
    'bank': lambda: blade_skin('bank', '#62803A', '#93A85C', '#6F8C46', gloss=0.5, tip='#A9A35C', tip_amount=0.7, streaks=0.35),
}


def miscanthus(height, canes, plumes=0, width=0.6):
    """A clump from the side: narrow blades with a pale rib that arch far over, dry ones below; `plumes` canes carry their heads."""
    def build(bag, rng):
        for c in range(canes):
            x = rng.normal(0, 1) * width * 0.13
            lean = x / width * 1.1 + rng.normal(0.03, 0.08)
            h = height * rng.uniform(0.34, 0.6)
            cane = arc([x, 0, rng.uniform(-0.08, 0.08)], [lean, 1, rng.normal(0, 0.1)], h, [lean * 0.4 + 0.06, -0.03, 0], 10, 0.012, rng)
            tube(bag, 'mis_stem', cane, 0.004, 0.0012, 4)
            for i in range(9):
                # The last ones come out of the tip of the cane and hide it.
                t = 0.04 + 0.8 * (i + rng.uniform(0, 0.7)) / 6 if i < 6 else 1.0
                p = cane[min(10, int(t * 10))]
                sgn = -1 if (i + c) % 2 else 1
                old = rng.random() < 0.5 - 0.55 * t
                k = rng.uniform(0.75, 1.22) * (0.72 + 0.35 * t)
                d = unit([sgn * rng.uniform(0.08, 0.42) + lean * 0.4, 1, rng.uniform(-0.25, 0.35)])
                leaf(bag, 'mis_dry' if old else 'mis_blade', p, d, [-sgn * 0.8, 0.45, 0.7], height * rng.uniform(0.42, 0.72) * (1 - 0.2 * t), 'blade', rng.uniform(0.7, 1.05), fold=0.35, droop=rng.uniform(0.9, 2.7) * (0.7 + 0.4 * t),
                     twist=rng.normal(0, 0.6), nu=1, nv=12, tint=(k, k, k * 0.96, 0.1))
        for j in range(plumes):
            a = ((j + 0.5) / plumes - 0.5) * 0.7 + rng.normal(0, 0.05)
            foot = arc([a * 0.12, 0, 0.04], [a * 0.8, 1, 0.1], height * rng.uniform(0.66, 0.8), [a * 0.3 + 0.05, 0, 0], 8)
            tube(bag, 'mis_stem', foot, 0.005, 0.003, 4)
            head(bag, rng, foot[-1], foot[-1] - foot[-2], height * rng.uniform(0.24, 0.3))
        return 'base'
    return build


def head(bag, rng, foot, direction, length, strands=15):
    """Plume of miscanthus: a fan of long thin strands, all swept to the leeward side (+x), each a row of silky spikelets."""
    d0 = unit(np.asarray(direction, float))
    axis = arc(foot, d0, length * 0.42, [0.25, 0, 0], 6)
    tube(bag, 'mis_stem', axis, 0.003, 0.0012, 4)
    for i in range(strands):
        t = i / (strands - 1)
        p = axis[min(6, int(t * 6.99))]
        a = rng.normal(0.0, 0.3) * (1.25 - 0.6 * t)
        d = unit(d0 + [a + 0.12, 0, rng.normal(0, 0.25)])
        ln = length * rng.uniform(0.62, 0.86) * (1.05 - 0.35 * t)
        line = arc(p, d, ln, [0.55 + 0.3 * a, -0.35, 0], 9, 0.02, rng)
        k = rng.uniform(0.8, 1.15)
        tube(bag, 'mis_stem', line, 0.0009, 0.0005, 3)
        for j in range(26):
            f = (j + rng.random()) / 26
            e = min(8, int(f * 9))
            q = line[e] + (line[e + 1] - line[e]) * (f * 9 - e)
            u = unit(line[e + 1] - line[e])
            # Pink at the root of the strands, silver where the hair is open.
            pink = 0.5 * (1 - f) + rng.uniform(0, 0.2)
            c = np.array([1.0 + 0.02 * pink, 1.0 - 0.2 * pink, 1.0 - 0.14 * pink]) * k * rng.uniform(0.85, 1.12)
            leaf(bag, 'mis_hair', q, unit(u + rng.normal(0, 0.34, 3)), [0, 0.3, 1], length * 0.085 * rng.uniform(0.7, 1.2), 'blade', 6.5, droop=0.5, nu=1, nv=3, tint=np.append(c, 0.4))


def plume_cell(height, side):
    def build(bag, rng):
        stem = arc([-0.06, 0, 0], [0.1, 1, 0], height * 0.46, [side * 0.3, 0, 0], 6)
        tube(bag, 'mis_stem', stem, 0.0045, 0.003, 4)
        head(bag, rng, stem[-1], stem[-1] - stem[-2], height * 0.56, 19)
        return 'base'
    return build


def daisy(bag, rng, p, face, size, skin, rays):
    f = unit(np.asarray(face, float))
    a, _, b = frame(f, [0.1, 0.2, 0.95] if abs(f[1]) > 0.9 else [0.1, 1, 0.1])
    o = rng.uniform(0, TAU)
    for i in range(rays):
        az = o + (i + rng.normal(0, 0.12)) / rays * TAU
        d = unit(a * math.cos(az) + b * math.sin(az) + f * rng.uniform(0.02, 0.22))
        k = rng.uniform(0.88, 1.08)
        leaf(bag, skin, p, d, f, size * 0.5 * rng.uniform(0.9, 1.05), 'ray_floret', 1.7 if rays < 12 else 1.25, fold=0.15, droop=0.25, nu=1, nv=4, tint=(k, k, k, 0.1))
    tube(bag, 'daisy_eye', [p - f * size * 0.02, p + f * size * 0.07, p + f * size * 0.1], size * 0.15, size * 0.08, 9)


def daisies(height, stems, skin, rays, size, spread):
    """Branching herbs with a few flowers each, open towards the light, over a bed of small cut leaves and grass."""
    def build(bag, rng):
        grass(height * 0.62, 46, spread * 1.2, dry=0.25, width=1.0, droop=(0.8, 2.2))(bag, rng)
        for i in range(stems):
            x = ((i + 0.5) / stems - 0.5) * spread * 0.8 + rng.normal(0, 0.02)
            main = arc([x * 0.6, 0, rng.uniform(-0.04, 0.05)], [x * 0.9, 1, rng.normal(0.05, 0.12)], height * rng.uniform(0.6, 0.85), [x * 0.6, 0, 0.05], 8, 0.02, rng)
            tube(bag, 'herb_stem', main, 0.0022, 0.0014, 4)
            for j in range(9):
                q = main[int(rng.integers(0, 8))]
                sgn = rng.choice([-1, 1])
                k = rng.uniform(0.75, 1.2)
                leaf(bag, 'herb', q, unit([sgn, rng.uniform(0.2, 0.9), rng.normal(0.1, 0.4)]), [0, 0.7, 0.7], height * rng.uniform(0.08, 0.16), 'lance', 1.0, fold=0.2, droop=rng.uniform(0.2, 1.0), nu=1, nv=5, tint=(k, k, k * 0.95, 0.1))
            for j in range(int(rng.integers(1, 4))):
                k = 8 if j == 0 else int(rng.integers(4, 7))
                d = unit(main[k] - main[k - 1] + [rng.normal(0, 0.55) * (j > 0), 0, rng.normal(0, 0.3) * (j > 0)])
                st = arc(main[k], d, height * rng.uniform(0.12, 0.26), [0, 0.25, 0], 5, 0.02, rng)
                tube(bag, 'herb_stem', st, 0.0014, 0.0011, 3)
                daisy(bag, rng, st[-1], unit([rng.normal(-0.15, 0.35), 0.75, rng.uniform(0.2, 0.9)]), size * rng.uniform(0.85, 1.12), skin, rays)
        return 'base'
    return build


def daisies_top(bag, rng):
    """The same from above: flowers scattered over leaves, white ones and a few yellow."""
    for i in range(420):
        r, a = 0.24 * math.sqrt(rng.random()), rng.uniform(0, TAU)
        k = rng.uniform(0.6, 1.15)
        b = rng.uniform(0, TAU)
        leaf(bag, 'herb' if rng.random() < 0.55 else 'grass', [math.cos(a) * r, math.sin(a) * r, rng.uniform(-0.06, -0.01)], unit([math.cos(b), math.sin(b), rng.uniform(0, 0.5)]), [0, 0, 1], rng.uniform(0.04, 0.11), 'lance' if rng.random() < 0.5 else 'blade', 1.2, droop=0.6, nu=1, nv=4, tint=(k, k, k, 0.1))
    for i in range(15):
        r, a = 0.22 * math.sqrt((i + 0.5) / 15), i * 2.39996 + rng.normal(0, 0.3)
        daisy(bag, rng, np.array([math.cos(a) * r, math.sin(a) * r, 0.02]), [rng.normal(0, 0.25), rng.normal(0, 0.25), 1], 0.06 * rng.uniform(0.85, 1.1), 'daisy_white' if i % 4 else 'daisy_gold', 14 if i % 4 else 9)
    return 'centre'


def maize_leaf(sk):
    """One leaf laid flat for bent strips: wavy edges, a pale rib; the old one is split and has holes."""
    def build(bag, rng):
        leaf(bag, sk, [0, 0, 0], [0, 1, 0], [0, 0, 1], 0.86, 'maize', 1.75, fold=0.16, wave=0.018 if sk == 'ngo' else 0.03, waves=5.5, nu=5, nv=40, tint=(1, 1, 1, 0.1))
        return 'base'
    return build


def tassel(bag, rng):
    main = arc([0, 0, 0], [0.02, 1, 0], 0.36, [0.05, 0, 0], 8)
    tube(bag, 'ngo_cane', main, 0.004, 0.0015, 4)
    for i in range(11):
        t = 0.3 + 0.7 * i / 10
        p = main[min(8, int(t * 8))]
        d = [0.02, 1, 0] if i == 10 else unit([(-1 if i % 2 else 1) * rng.uniform(0.35, 0.7), 1, rng.normal(0, 0.3)])
        line = arc(p, d, 0.17 * rng.uniform(0.8, 1.1), [0.0, -0.45, 0], 7)
        tube(bag, 'straw_new', line, 0.0016, 0.001, 3)
        for j in range(22):
            q = line[min(7, int(j / 22 * 7.99))]
            k = rng.uniform(0.75, 1.1)
            leaf(bag, 'straw_new', q + rng.normal(0, 0.002, 3), unit([rng.normal(0, 0.6), rng.uniform(-0.6, 0.6), 0.4]), [0, 0, 1], 0.013, 'grain', 1.2, nu=1, nv=2, tint=(k, k, k * 0.95, 0.4))
    return 'base'


def cob(bag, rng):
    """Cob in its drying husk, silk brown."""
    d = unit([0.35, 1, 0])
    for i in range(16):
        a = i * 2.39996
        o = np.array([math.cos(a), 0, math.sin(a)])
        leaf(bag, 'husk', o * 0.012, unit(d + o * 0.16), o, 0.2 * rng.uniform(0.85, 1.05), 'lance', 1.5, fold=0.6, droop=-0.35, nu=2, nv=8, tint=(rng.uniform(0.85, 1.1),) * 3 + (0.3,))
    for i in range(24):
        tube(bag, 'silk', arc(d * 0.19, unit(d + rng.normal(0, 0.3, 3)), 0.05, [0, -0.8, 0], 4), 0.0008, 0.0006, 3)
    return 'base'


def maize_plant(bag, rng):
    """The whole plant for the last level."""
    H = 1.9
    for off, z, k in ((-0.3, -0.12, 0.78), (0.28, -0.05, 0.86), (0.0, 0.08, 1.0)):
        h = H * rng.uniform(0.86, 0.95)
        cane = arc([off, 0, z], [rng.normal(0, 0.03), 1, 0], h, [0, 0, 0], 12, 0.01, rng)
        tube(bag, 'ngo_cane', cane, 0.013, 0.006, 5, tint=(k, k, k, 0.2))
        for i in range(11):
            t = 0.12 + 0.8 * i / 10
            sgn = -1 if i % 2 else 1
            old = t < 0.42
            c = k * rng.uniform(0.85, 1.15)
            leaf(bag, 'ngo_old' if old else 'ngo', cane[int(t * 12)], unit([sgn * rng.uniform(0.4, 0.7), 1, rng.normal(0, 0.3)]), [-sgn, 0.6, 0.6], rng.uniform(0.6, 0.85), 'maize', 1.15, fold=0.2, droop=rng.uniform(1.6, 2.7), nu=2, nv=12, tint=(c, c, c, 0.2))
        for i in range(8):
            leaf(bag, 'straw_new', cane[-1], unit([rng.normal(0, 0.45), 1, rng.normal(0, 0.3)]), [0, 0, 1], 0.24, 'blade', 1.6, droop=0.6, nu=1, nv=5, tint=(k, k, k, 0.4))
    return 'base'


def bank_grass(width, height, blades, dry=0.18, seeds=6, clover=0):
    """The green edge of every field: short dense grass as a strip, mown once in the summer."""
    def build(bag, rng):
        for i in range(blades):
            x = rng.uniform(-0.5, 0.5) * width
            edge = 1 - 0.45 * smooth(0.36, 0.5, abs(x) / width)
            tall = height * (0.62 + 0.38 * math.sin(x * 9 + 1) * math.sin(x * 21)) * edge
            a = rng.normal(0.05, 0.5)
            k = rng.uniform(0.7, 1.25)
            leaf(bag, 'bank' if rng.random() > dry else 'grass_dry', [x, 0, rng.uniform(-0.06, 0.06)], unit([math.sin(a), math.cos(a), rng.normal(0.05, 0.3)]), [-math.sin(a), 0.5, 0.75], tall * rng.uniform(0.55, 1.15), 'blade', rng.uniform(1.4, 2.1), fold=0.3,
                 droop=rng.uniform(0.5, 1.9), twist=rng.normal(0, 0.5), nu=1, nv=8, tint=(k * rng.uniform(0.95, 1.1), k, k * 0.95, 0.05))
        for i in range(seeds):
            x = rng.uniform(-0.42, 0.42) * width
            a = rng.normal(0.08, 0.2)
            st = arc([x, 0, 0.02], [math.sin(a), math.cos(a), 0.05], height * rng.uniform(0.9, 1.2), [a + 0.1, -0.15, 0], 8, 0.02, rng)
            tube(bag, 'rachis', st, 0.0018, 0.001, 3)
            for j in range(12):
                leaf(bag, 'hair', st[5 + min(3, j // 3)], unit([rng.normal(a, 0.3), 1, rng.normal(0, 0.2)]), [0, 0, 1], height * 0.1, 'blade', 4, droop=0.3, nu=1, nv=3, tint=(0.95, 0.85, 0.62, 0.4))
        for i in range(clover):
            x = rng.uniform(-0.46, 0.46) * width
            k = rng.uniform(0.75, 1.15)
            leaf(bag, 'herb', [x, rng.uniform(0.02, 0.4) * height, rng.uniform(0.03, 0.09)], unit([rng.normal(0, 0.8), 0.6, 0.5]), [0, 0.5, 1], rng.uniform(0.05, 0.09), 'lance', 1.5, fold=0.2, droop=0.6, nu=1, nv=5, tint=(k, k, k, 0.05))
        return 'base'
    return build


REACH = {
    'mis1': 1.7, 'mis2': 1.6, 'mis_far': 1.95, 'plume1': 0.8, 'plume2': 0.74, 'ngo_far': 2.1, 'ngo_leaf': 0.88, 'ngo_dry': 0.88, 'tassel': 0.52, 'cob': 0.26,
    'daisy_w': 0.5, 'daisy_y': 0.48, 'daisy_top': 0.5, 'bo1': 0.3, 'bo2': 0.32, 'bo3': 0.3, 'bo_far': 0.34,
}

CELLS = {
    'mis1': miscanthus(1.5, 13), 'mis2': miscanthus(1.42, 11, width=0.75), 'mis_far': miscanthus(1.6, 17, plumes=6, width=0.8), 'plume1': plume_cell(0.74, 0.5), 'plume2': plume_cell(0.68, 0.9),
    'ngo_leaf': maize_leaf('ngo'), 'ngo_dry': maize_leaf('ngo_old'), 'tassel': tassel, 'cob': cob, 'ngo_far': maize_plant,
    'daisy_w': daisies(0.44, 9, 'daisy_white', 14, 0.05, 0.42), 'daisy_y': daisies(0.42, 9, 'daisy_gold', 9, 0.046, 0.42), 'daisy_top': daisies_top,
    'bo1': bank_grass(0.84, 0.24, 210, seeds=7), 'bo2': bank_grass(0.58, 0.25, 150, dry=0.3, seeds=8), 'bo3': bank_grass(0.54, 0.22, 140, clover=22, seeds=3), 'bo_far': bank_grass(0.62, 0.27, 190, dry=0.25, seeds=5),
}
