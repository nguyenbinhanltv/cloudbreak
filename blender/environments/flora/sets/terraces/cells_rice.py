"""Rice: the pictures from which the patches of a field are put together.

A hill of rice is a dozen or more tillers from one root. Each has a stem, three or four arching blades, a stiff flag leaf that stands
over the field, and an ear: a stalk with some ten side branches full of grain that bends over in one long hook when it is ripe.
"""
import math

import numpy as np

from leafkit import OUTLINE, Skin, TAU, arc, blade_skin, curve, leaf, rng_for, smooth, srgb, stem_skin, tube, unit, value_noise

# Place of each cell in units of 128 px: column, row, columns, rows; row 0 is the top of the picture.
LAYOUT = {
    'rice': {
        'gold1': (0, 0, 3, 6), 'gold2': (3, 0, 3, 6), 'green1': (6, 0, 3, 6), 'green2': (9, 0, 3, 6), 'sheaf': (12, 0, 4, 5),
        'ear1': (0, 6, 2, 3), 'ear2': (2, 6, 2, 3), 'ear3': (4, 6, 2, 3), 'ear4': (6, 6, 2, 3), 'late1': (8, 6, 2, 3), 'late2': (10, 6, 2, 3),
        'stub1': (12, 5, 2, 2), 'stub2': (14, 5, 2, 2), 'stub_row': (12, 7, 4, 2),
        'row_gold': (0, 9, 8, 4), 'row_green': (8, 9, 8, 4),
        'top_gold': (0, 13, 3, 3), 'top_green': (3, 13, 3, 3), 'straw1': (6, 13, 3, 3), 'straw2': (9, 13, 3, 3), 'sheaf_top': (12, 13, 3, 3), 'flag_gold': (15, 13, 1, 3),
    },
}

OUTLINE['grain'] = curve([(0, 0.05), (0.14, 0.15), (0.42, 0.215), (0.7, 0.17), (0.9, 0.07), (1, 0.0)])


def thin(skin, through):
    skin.trans = skin.trans * through
    return skin


def grain_skin(name, base, light, dark, gloss=0.5):
    """Husk of a grain: ribs along it, paler towards the tip, a darker foot."""
    rng = rng_for('skin' + name)
    h, w = 64, 32
    v = (np.arange(h) + 0.5)[:, None] / h
    u = (np.arange(w) + 0.5)[None, :] / w * 2 - 1
    ribs = 0.5 + 0.5 * np.cos(u * 2.5 * TAU)
    n = value_noise((h, w), (8, 4), rng)
    col = np.ones((h, w, 3)) * srgb(base) * (0.86 + 0.16 * ribs + 0.2 * (n - 0.5))[..., None]
    col = col + (srgb(light) - col) * (smooth(0.35, 0.95, v) * 0.6 * (0.6 + 0.4 * n))[..., None]
    col = col + (srgb(dark) - col) * (1 - smooth(0.0, 0.3, v))[..., None] * 0.75
    return Skin(np.clip(col, 0, 1), 0.4 * ribs, np.full((h, w), 0.34), np.full((h, w), gloss), srgb(base), 0.0003)


SKINS = {
    'culm_ripe': lambda: stem_skin('culm_ripe', '#B2A652', '#7F7A38', gloss=0.55, trans=0.15),
    'culm_late': lambda: stem_skin('culm_late', '#8FA048', '#5E7530', gloss=0.5, trans=0.2),
    'blade_ripe': lambda: thin(blade_skin('blade_ripe', '#AFA548', '#CCC070', '#B6AE58', gloss=0.52, tip='#B79850', tip_amount=0.9, streaks=0.5), 0.8),
    'blade_turning': lambda: thin(blade_skin('blade_turning', '#869A40', '#AEB45C', '#92A24C', gloss=0.48, tip='#BCA652', tip_amount=0.9, streaks=0.45), 0.85),
    'blade_late': lambda: thin(blade_skin('blade_late', '#6A8C33', '#9DB45A', '#789845', gloss=0.44, tip='#A9A350', tip_amount=0.45, streaks=0.35), 0.9),
    'grain_ripe': lambda: grain_skin('grain_ripe', '#D8B65C', '#F0D898', '#8C7034'),
    'grain_half': lambda: grain_skin('grain_half', '#CBBA5C', '#E4D88C', '#7E8138'),
    'grain_late': lambda: grain_skin('grain_late', '#98A850', '#C2C77E', '#5F7A34'),
    'straw_new': lambda: thin(blade_skin('straw_new', '#C9AE6C', '#DEC78E', '#CDB478', gloss=0.6, tip='#B8985A', tip_amount=0.5, streaks=0.45), 0.6),
    'straw_old': lambda: thin(blade_skin('straw_old', '#A68C58', '#BDA676', '#A68C58', gloss=0.72, tip='#8A6E44', tip_amount=0.6, streaks=0.5), 0.45),
    'stubble': lambda: stem_skin('stubble', '#C6AE70', '#8C7444', gloss=0.65, trans=0.1),
    'stubble_wet': lambda: stem_skin('stubble_wet', '#8E7E48', '#54492C', gloss=0.6, trans=0.1),
}

RIPE = dict(culm='culm_ripe', blades=('blade_ripe', 'blade_ripe', 'blade_turning'), flag=('blade_turning', 'blade_ripe'), grain=('grain_ripe', 'grain_ripe', 'grain_ripe', 'grain_half'), droop=1.0)
LATE = dict(culm='culm_late', blades=('blade_late', 'blade_late', 'blade_late', 'blade_turning'), flag=('blade_late',), grain=('grain_late', 'grain_late', 'grain_half'), droop=0.55)


def ear(bag, rng, foot, direction, look, length=0.25, side=0.0, full=1.0, shade=1.0, detail=1.0):
    """One ear. `side`: which way it bends, in radians round the vertical (0 = towards +x).

    The stalk leaves the plant steeply, and the weight of the grain pulls it over: what one sees is the outside of a hook with
    grains hanging from it in short strings that lie close to it. Grains are a quarter bigger than real ones: from the road an
    ear must be a string of beads, not a thread.
    """
    out = np.array([math.cos(side), 0, math.sin(side)])
    d = unit(np.asarray(direction, float))
    n = 14
    line = [np.asarray(foot, float)]
    fall = look['droop'] * rng.uniform(0.85, 1.12)
    for i in range(n):
        t = (i + 0.5) / n
        a = fall * 2.75 * t ** 0.85
        q = unit(d * math.cos(a) + out * math.sin(a) * 0.72 + np.array([0, -1.0, 0]) * max(0.0, math.sin(min(a, 2.0) - 0.55)) * 0.75)
        line.append(line[-1] + q * length / n)
    line = np.array(line)
    k = shade * rng.uniform(0.88, 1.12)
    tube(bag, look['culm'], line, 0.0013, 0.0006, 4, tint=(k, k, k, 0.3))
    branches = 13
    for i in range(branches):
        t = 0.16 + 0.8 * i / (branches - 1)
        j = min(n - 1, int(t * n))
        p = line[j] + (line[j + 1] - line[j]) * min(1.0, t * n - j)
        across = unit(np.cross(line[j + 1] - line[j], rng.normal(0, 1, 3)))
        ln = length * 0.42 * (math.sin(math.pi * (0.24 + 0.66 * t)) ** 0.7) * full * rng.uniform(0.8, 1.15)
        # Each string runs along the stalk it grows from, a little lower, and hangs free at its end.
        string = [p]
        for e in range(6):
            f = t + (e + 0.5) / 6 * ln / length
            m = min(n - 1, int(f * n))
            along = unit(line[m + 1] - line[m])
            string.append(string[-1] + unit(along + across * 0.3 * (1 - e / 6) + np.array([0, -0.32 * fall - 0.07 * e * fall, 0])) * ln / 6)
        string = np.array(string)
        tube(bag, look['culm'], string, 0.0005, 0.0003, 3, tint=(k, k, k, 0.3))
        grains = max(3, int(round(ln / 0.0064 * detail)))
        for g in range(grains):
            f = (g + 0.6) / grains
            e = min(5, int(f * 6))
            q = string[e] + (string[e + 1] - string[e]) * (f * 6 - e)
            axis = unit(string[e + 1] - string[e])
            off = unit(np.cross(axis, rng.normal(0, 1, 3)))
            size = 0.0104 * rng.uniform(0.88, 1.12) / math.sqrt(detail)
            c = k * rng.uniform(0.76, 1.2)
            warm = rng.normal(0, 0.05)
            leaf(bag, str(rng.choice(look['grain'])), q, unit(axis + off * 0.4), unit(off + axis * -0.3 + [0, 0, 0.4]), size, 'grain', 1.0, fold=0.7, droop=0.15, nu=1, nv=3,
                 tint=(c * (1 + warm), c, c * (1 - warm), 0.35))


def blade(bag, rng, skin, p, azimuth, rise, length, droop, width=1.0, shade=1.0, twist=0.4):
    """A leaf blade that leaves the stem at `rise` radians from the vertical."""
    o = np.array([math.cos(azimuth), 0, math.sin(azimuth)])
    d = o * math.sin(rise) + np.array([0, math.cos(rise), 0])
    # Upper side towards the stem: it is what turns up when the blade bends over.
    n = -o * math.cos(rise) + np.array([0, math.sin(rise), 0])
    k = shade * rng.uniform(0.82, 1.2)
    warm = rng.normal(0, 0.05)
    leaf(bag, skin, p, d, n, length, 'blade', width, fold=0.35, droop=droop, twist=rng.normal(0, twist), nu=1, nv=12, tint=(k * (1 + warm), k, k * (1 - warm), 0.15))


def tiller(bag, rng, look, foot, azimuth, spread, height, lean, shade=1.0, with_ear=True, detail=1.0):
    """Stem, blades, flag leaf and ear. `lean`: how far the wind of the last weeks has set it towards +x."""
    o = np.array([math.cos(azimuth), 0, math.sin(azimuth)])
    d = unit(o * spread + np.array([lean, 1, 0]))
    stem = arc(foot, d, height * 0.84, o * 0.12 + np.array([lean * 0.8, 0, 0]), 10, 0.012, rng)
    dark = lambda y: shade * (0.55 + 0.45 * float(smooth(0.1, 0.75, y / height)))
    tube(bag, look['culm'], stem, 0.0026, 0.0015, 4, tint=(shade * 0.8, shade * 0.8, shade * 0.8, 0.2))
    for t, ln, rise, fall in ((0.28, 0.42, 0.5, 2.3), (0.48, 0.44, 0.42, 1.9), (0.68, 0.40, 0.36, 1.5)):
        p = stem[int(t * 10)]
        blade(bag, rng, str(rng.choice(look['blades'])), p, azimuth + rng.normal(0, 1.1), rise * rng.uniform(0.7, 1.35), ln * height * rng.uniform(0.85, 1.2), fall * rng.uniform(0.6, 1.25), 1.2, dark(p[1]))
    # The flag leaf stands up beside the ear.
    blade(bag, rng, str(rng.choice(look['flag'])), stem[9], azimuth + rng.normal(0, 1.2), rng.uniform(0.2, 0.62), 0.27 * height * rng.uniform(0.75, 1.25), rng.uniform(0.15, 0.9), 1.2, shade, 0.25)
    if with_ear:
        turn = rng.normal(0, 0.75) if look['droop'] > 0.8 else rng.uniform(0, TAU)
        ear(bag, rng, stem[-1], stem[-1] - stem[-2], look, 0.265 * height * rng.uniform(0.85, 1.12), turn, shade=shade, detail=detail)


def hill(look, height, tillers, spread=0.24, lean=0.08):
    """One plant seen from the side."""
    def build(bag, rng):
        for i in range(tillers):
            a = i * 2.39996 + rng.normal(0, 0.3)
            f = math.sqrt((i + 0.5) / tillers)
            back = 0.72 + 0.28 * (0.5 + 0.5 * math.sin(a))
            tiller(bag, rng, look, np.array([math.cos(a) * 0.035 * f, 0, math.sin(a) * 0.035 * f]), a, spread * f, height * rng.uniform(0.86, 1.0), lean, back)
        return 'base'
    return build


def ears(look, count, length, spread=0.035, flags=1):
    """The top of a stem: ears bending over towards +x, with a flag leaf. For the cards that stand out of the field."""
    def build(bag, rng):
        for i in range(count):
            x = (i - (count - 1) / 2) * spread
            foot = np.array([x - 0.07, 0, rng.normal(0, 0.012)])
            d = unit([0.18 + rng.normal(0, 0.12), 1, rng.normal(0, 0.1)])
            stem = arc(foot, d, length * rng.uniform(0.28, 0.5), [0.08, 0, 0], 4)
            tube(bag, look['culm'], stem, 0.0016, 0.0012, 4)
            ear(bag, rng, stem[-1], stem[-1] - stem[-2], look, length * rng.uniform(0.92, 1.08), rng.normal(0, 0.3), full=1.05)
        for i in range(flags):
            blade(bag, rng, str(rng.choice(look['flag'])), np.array([-0.07 + rng.normal(0, 0.02), 0, -0.01]), rng.choice([0, math.pi]) + rng.normal(0, 0.3), rng.uniform(0.1, 0.4), length * rng.uniform(0.85, 1.1), rng.uniform(0.2, 0.8), 1.2, 0.95, 0.2)
        return 'base'
    return build


def row(look, width, height, cut, hills=7, tillers=11, depth=0.2):
    """A piece of a row seen from the side: only its upper part, everything below `cut` metres stays in the dark."""
    def build(bag, rng):
        for layer, (z, shade) in enumerate(((-depth, 0.7), (0.0, 1.0))):
            for i in range(hills):
                x0 = ((i + 0.5 + 0.5 * layer) / hills - 0.5) * width * 1.02 + rng.normal(0, 0.015)
                for j in range(tillers):
                    a = j * 2.39996 + rng.normal(0, 0.3) + i
                    f = math.sqrt((j + 0.5) / tillers)
                    k = shade * (0.78 + 0.22 * (0.5 + 0.5 * math.sin(a)))
                    tiller(bag, rng, look, np.array([x0 + math.cos(a) * 0.03 * f, -cut, z + math.sin(a) * 0.03 * f]), a, 0.24 * f, height * rng.uniform(0.86, 1.0), 0.08, k, detail=0.7)
        # What passes the sides comes in again on the other one, so that rows of cards show no gaps.
        inside = width * 0.93
        for i, v in enumerate(bag.v):
            if bag.stem[i]:
                continue
            m = v[:, 0].mean()
            if abs(m) > inside / 2:
                v[:, 0] -= math.copysign(inside, m)
        return 'base'
    return build


def field_top(look, size, height, hills=5, tillers=10):
    """The field seen from above: x runs with the wind. Lower leaves are dark."""
    def build(bag, rng):
        up = np.array([[1, 0, 0], [0, 0, 1.0], [0, 1.0, 0]])
        n = hills
        for i in range(-1, n + 1):
            for j in range(-1, n + 1):
                x0, z0 = ((i + 0.5) / n - 0.5) * size + rng.normal(0, 0.015), ((j + 0.5) / n - 0.5) * size + rng.normal(0, 0.015)
                for q in range(tillers):
                    a = q * 2.39996 + rng.normal(0, 0.3) + i + 2 * j
                    f = math.sqrt((q + 0.5) / tillers)
                    r = math.hypot(x0, z0) / (size * 0.5)
                    if r > 1.02 + 0.12 * math.sin(3 * math.atan2(z0, x0) + 1):
                        continue
                    tiller(bag, rng, look, np.array([x0 + math.cos(a) * 0.03 * f, 0, z0 + math.sin(a) * 0.03 * f]), a, 0.24 * f, height * rng.uniform(0.86, 1.0), 0.1, 1.0, detail=0.7)
        # Up is towards the viewer; what lies deeper is darker.
        for i, v in enumerate(bag.v):
            y = v[:, 1].copy()
            t = np.array(bag.tint[i])
            t[:, :3] *= (0.3 + 0.7 * smooth(0.45, 0.85, y / height))[:, None]
            bag.tint[i] = t
            bag.v[i] = np.stack([v[:, 0], v[:, 2], y - height], -1)
        return 'centre'
    return build


def stub(bag, rng, x0, z0, height, stems, radius=0.035, skins=('stubble', 'stubble', 'stubble_wet'), shade=1.0):
    """What the sickle leaves of one hill: hollow stems cut at a slant, a few torn leaves."""
    for i in range(stems):
        a = i * 2.39996 + rng.normal(0, 0.3)
        f = math.sqrt((i + 0.5) / stems)
        o = np.array([math.cos(a), 0, math.sin(a)])
        h = height * rng.uniform(0.72, 1.12)
        k = shade * rng.uniform(0.75, 1.2)
        foot = np.array([x0, 0, z0]) + o * radius * f
        line = arc(foot, unit(o * 0.3 * f + [rng.normal(0, 0.06), 1, rng.normal(0, 0.06)]), h, [0, 0, 0], 3)
        tube(bag, str(rng.choice(skins)), line, 0.0032, 0.0028, 5, tint=(k, k, k, 0.4))
        # The pale cut.
        tube(bag, 'straw_new', [line[-1] - [0, 0.004, 0], line[-1] + [0, 0.001, 0]], 0.0034, 0.0016, 5, tint=(1.25, 1.2, 1.1, 0.4))
        if rng.random() < 0.4:
            blade(bag, rng, 'straw_old' if rng.random() < 0.6 else 'blade_turning', line[int(rng.integers(0, 3))], a + rng.normal(0, 0.6), rng.uniform(0.5, 1.3), height * rng.uniform(0.6, 1.3), rng.uniform(1.0, 2.6), 1.0, shade, 0.8)


def stubs(width, height, hills, stems=15):
    def build(bag, rng):
        for i in range(hills):
            x = ((i + 0.5) / hills - 0.5) * width if hills > 1 else 0.0
            stub(bag, rng, x + rng.normal(0, 0.008), rng.normal(0, 0.01), height * rng.uniform(0.85, 1.05), stems)
        for _ in range(3 * hills):
            x = rng.uniform(-0.5, 0.5) * width * 1.1
            leaf(bag, 'straw_new', [x, rng.uniform(0.0, 0.3) * height, 0.05], unit([rng.choice([-1, 1]), rng.uniform(-0.1, 0.4), 0.1]), [0, 0.6, 1], rng.uniform(0.08, 0.2), 'blade', 1.0, droop=rng.uniform(-0.5, 0.8), nu=1, nv=5, tint=(1, 1, 1, 0.5))
        return 'base'
    return build


def loose_straw(size, count, bundle=0.0):
    """Straw and leaves that were dropped, from above. bundle: how much they lie one way."""
    def build(bag, rng):
        for i in range(count):
            r = size * 0.5 * math.sqrt(rng.random()) * rng.uniform(0.6, 1.0)
            a = rng.uniform(0, TAU)
            k = 1 + 0.2 * math.sin(3 * a + 1)
            b = rng.normal(0.2, 0.25 + 1.4 * (1 - bundle)) + (math.pi if rng.random() < 0.5 else 0)
            c = rng.uniform(0.62, 1.2)
            p = [math.cos(a) * r * k, math.sin(a) * r * k, 0.02 * rng.random() + i * 3e-6]
            d = unit([math.cos(b), math.sin(b), rng.uniform(-0.03, 0.06)])
            ln = rng.uniform(0.12, 0.42)
            if rng.random() < 0.45:
                line = arc(p, d, ln, [rng.normal(0, 0.15), rng.normal(0, 0.15), -0.05], 5, 0.02, rng)
                tube(bag, 'stubble', line, 0.0022, 0.0014, 4, tint=(c, c, c, 0.5))
            else:
                leaf(bag, 'straw_new' if rng.random() < 0.65 else 'straw_old', p, d, [0, 0, 1], ln, 'blade', rng.uniform(0.8, 1.4), fold=0.2, droop=rng.uniform(-0.6, 0.6), twist=rng.normal(0, 1.2), nu=1, nv=6, tint=(c, c, c * 0.97, 0.5))
        return 'centre'
    return build


def sheaf(height, stems, top=False):
    """Cut rice tied to a sheaf that stands on its cut ends, ears hanging out over the band."""
    def build(bag, rng):
        look = dict(RIPE, droop=1.12)
        band = 0.52 * height
        for i in range(stems):
            a = i * 2.39996 + rng.normal(0, 0.2)
            f = math.sqrt((i + 0.5) / stems)
            o = np.array([math.cos(a), 0, math.sin(a)])
            foot = o * 0.17 * f * rng.uniform(0.85, 1.1)
            waist = o * 0.075 * f + [0, band, 0]
            k = 0.66 + 0.34 * (0.5 + 0.5 * math.sin(a)) if not top else 0.9
            tube(bag, 'stubble' if rng.random() < 0.7 else 'culm_ripe', np.array([foot, (foot + waist) / 2 + o * 0.004, waist]), 0.0024, 0.0022, 4, tint=(k, k, k, 0.4))
            d = unit(o * 0.62 * f + [0, 1, 0])
            up = arc(waist, d, height * rng.uniform(0.2, 0.32), o * 0.5 * f, 4)
            tube(bag, 'culm_ripe', up, 0.0022, 0.0014, 4, tint=(k, k, k, 0.4))
            if i % 2 == 0:
                ear(bag, rng, up[-1], up[-1] - up[-2], look, height * rng.uniform(0.24, 0.3), a + rng.normal(0, 0.3), shade=k)
            if rng.random() < 0.55:
                blade(bag, rng, 'straw_new' if rng.random() < 0.6 else 'blade_ripe', up[int(rng.integers(0, 4))], a + rng.normal(0, 0.8), rng.uniform(0.5, 1.2), height * rng.uniform(0.25, 0.5), rng.uniform(1.0, 2.4), 1.0, k, 0.6)
        # Straw twisted round the waist.
        for j in range(5):
            y = band + (j - 2) * 0.008
            ring = np.array([[math.cos(t) * 0.083, y + 0.006 * math.sin(3 * t + j), math.sin(t) * 0.083] for t in np.linspace(0, TAU, 19)])
            tube(bag, 'straw_new', ring, 0.0055, 0.0055, 4, tint=(0.95, 0.9, 0.8, 0.5))
        if top:
            for i, v in enumerate(bag.v):
                bag.v[i] = np.stack([v[:, 0], v[:, 2], v[:, 1] - height], -1)
            return 'centre'
        return 'base'
    return build


def flag_strip(bag, rng):
    """Two or three blades side by side, for strips that bend in the near level."""
    for x, s, a in ((-0.02, 0.96, -0.02), (0.018, 0.84, 0.05)):
        leaf(bag, 'blade_turning' if x < 0 else 'blade_ripe', [x, 0, 0], unit([a, 1, 0]), [0, 0, 1], 0.34 * s, 'blade', 1.35, fold=0.3, droop=0.0, nu=1, nv=12, tint=(1, 1, 1, 0.1))
    return 'base'


# Real size of the pictures in metres: the width of centred cells, the height of the others.
REACH = {
    'gold1': 1.1, 'gold2': 1.1, 'green1': 1.1, 'green2': 1.1, 'sheaf': 0.95, 'ear1': 0.31, 'ear2': 0.31, 'ear3': 0.31, 'ear4': 0.31, 'late1': 0.33, 'late2': 0.33,
    'stub1': 0.24, 'stub2': 0.24, 'stub_row': 0.31, 'row_gold': 0.64, 'row_green': 0.64, 'top_gold': 1.0, 'top_green': 1.0, 'straw1': 1.0, 'straw2': 1.0, 'sheaf_top': 0.72, 'flag_gold': 0.36,
}

CELLS = {
    'gold1': hill(RIPE, 1.0, 22, spread=0.2, lean=0.05), 'gold2': hill(RIPE, 0.98, 18, spread=0.22, lean=0.08),
    'green1': hill(LATE, 1.0, 22, spread=0.17, lean=0.02), 'green2': hill(LATE, 0.97, 18, spread=0.2, lean=0.04),
    'sheaf': sheaf(0.8, 90), 'sheaf_top': sheaf(0.8, 90, True),
    'ear1': ears(RIPE, 1, 0.27), 'ear2': ears(RIPE, 2, 0.25), 'ear3': ears(RIPE, 3, 0.24, 0.03), 'ear4': ears(dict(RIPE, grain=('grain_half', 'grain_ripe', 'grain_half')), 2, 0.26, 0.04),
    'late1': ears(LATE, 2, 0.25, 0.04), 'late2': ears(LATE, 3, 0.24, 0.035, flags=2),
    'stub1': stubs(0.1, 0.17, 1), 'stub2': stubs(0.1, 0.15, 1, stems=12), 'stub_row': stubs(0.55, 0.17, 4),
    'row_gold': row(RIPE, 1.26, 1.0, 0.4), 'row_green': row(LATE, 1.26, 0.98, 0.4),
    'top_gold': field_top(RIPE, 0.86, 1.0), 'top_green': field_top(LATE, 0.86, 1.0),
    'straw1': loose_straw(0.9, 420), 'straw2': loose_straw(0.9, 300, bundle=0.7), 'flag_gold': flag_strip,
}
