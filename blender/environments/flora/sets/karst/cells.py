"""Leaf atlases of the limestone plateau above the Nho Quế in late October: dead maize, buckwheat in bloom, silver grass and straw,
China firs, crooked evergreens out of cracks, a plum tree that has nearly lost its leaves."""
import math

import numpy as np

from cellkit import BASES, COMMON_SKINS, bough, bush_rosette, fern_frond, grass, spray, tone, whorl
from leafkit import OUTLINE, TAU, Bag, arc, blade_skin, curve, frame, leaf, pinnate_skin, rot, smooth, stem_skin, tube, unit

# The skins below are the real colours: pack_atlas.py takes out what the game's leaf shader puts on top.
TRUE_COLOUR = True

# Place of each cell in units of 128 px: column, row, columns, rows; row 0 is the top of the picture.
LAYOUT = {
    'wood': {
        'bark_fir': (0, 0, 2, 4), 'bark_grey': (2, 0, 2, 4), 'bark_crag': (4, 0, 2, 4), 'bark_plum': (6, 0, 1, 4),
        'fir_top': (7, 0, 2, 4), 'fir_dead': (9, 0, 2, 4), 'fir_br1': (11, 0, 4, 4), 'bark_twig': (15, 0, 1, 4),
        'fir_far': (0, 4, 4, 8), 'fir_side': (4, 4, 4, 4), 'fir_br2': (4, 8, 4, 4),
        'plum_twig1': (8, 4, 4, 4), 'plum_twig2': (8, 8, 4, 4),
        'nghien_far': (12, 4, 4, 4), 'nghien_ros1': (12, 8, 2, 2), 'nghien_ros2': (14, 8, 2, 2), 'nghien_spr': (12, 10, 2, 2), 'oak_ros': (14, 10, 2, 2),
        'hem_pad': (0, 12, 5, 2), 'crag_pad': (0, 14, 5, 2), 'hem_spray': (5, 12, 3, 4),
        'crag_spr': (8, 12, 2, 2), 'crag_ros1': (8, 14, 2, 2), 'crag_ros2': (10, 12, 2, 2), 'crag_top': (10, 14, 2, 2), 'crag_far': (12, 12, 4, 3),
    },
    'field': {
        'corn1': (0, 0, 3, 6), 'corn2': (3, 0, 3, 6), 'corn_leaf1': (6, 0, 1, 6), 'corn_leaf2': (7, 0, 1, 6), 'corn_cane': (8, 0, 1, 6),
        'mis1': (9, 0, 3, 6), 'mis2': (12, 0, 3, 6), 'mis_leaf': (15, 0, 1, 6),
        'corn_row': (0, 6, 5, 4), 'stook': (5, 6, 3, 4), 'sheaf': (8, 6, 2, 4), 'mis_far': (10, 6, 3, 4), 'plume1': (13, 6, 2, 4), 'plume2': (15, 6, 1, 4),
        'buck1': (0, 10, 3, 3), 'buck2': (3, 10, 3, 3), 'buck_top': (6, 10, 3, 3), 'hang1': (9, 10, 3, 3), 'hang2': (12, 10, 3, 3), 'frond': (15, 10, 1, 3),
        'buck_far': (0, 13, 6, 2), 'drift1': (0, 15, 6, 1), 'drift2': (6, 15, 6, 1), 'tuft1': (6, 13, 3, 2), 'tuft2': (9, 13, 3, 2), 'worm1': (12, 13, 2, 3), 'worm2': (14, 13, 2, 3),
    },
}

# Broad at the foot, drawn out into a stiff point.
OUTLINE['fir'] = curve([(0, 0.03), (0.12, 0.052), (0.5, 0.040), (0.85, 0.016), (1, 0.0)])
OUTLINE['petal'] = curve([(0, 0.05), (0.3, 0.26), (0.65, 0.34), (0.9, 0.2), (1, 0.02)])
# The leaf of buckwheat: an arrowhead with its widest place near the stalk.
OUTLINE['buck'] = curve([(0, 0.32), (0.08, 0.42), (0.25, 0.4), (0.5, 0.27), (0.75, 0.13), (0.92, 0.035), (1, 0.0)])


def dull(skin, through):
    """Thick leaves: only this share of a broad leaf's light comes through."""
    skin.trans = skin.trans * through
    return skin


SKINS = {
    **COMMON_SKINS,
    # China fir: hard dark needles with a blue bloom, the old ones bronze.
    'fir': lambda: dull(blade_skin('fir', '#3C5236', '#55694A', '#7C8A78', shape=(128, 32), gloss=0.34, tip='#5C6B40', tip_amount=0.4, streaks=0.3), 0.4),
    'fir_new': lambda: dull(blade_skin('fir_new', '#587046', '#6E8455', '#7F8F72', shape=(128, 32), gloss=0.34, tip='#7F8F52', tip_amount=0.4, streaks=0.2), 0.45),
    'fir_brown': lambda: dull(blade_skin('fir_brown', '#74543A', '#8B6A4C', '#7C5F44', shape=(128, 32), gloss=0.7, tip='#573E2C', tip_amount=0.5, streaks=0.5), 0.35),
    'hemlock': lambda: dull(blade_skin('hemlock', '#35452E', '#46573A', '#62705A', shape=(128, 32), gloss=0.4, tip='#53623A', tip_amount=0.4, streaks=0.3), 0.35),
    # Small leathery leaves with a grey bloom.
    'crag': lambda: dull(pinnate_skin('crag', '#59664A', '#8C9674', '#8D9682', pairs=5, gloss=0.46, shape=(128, 64), midrib=0.07, vein_strength=0.4, young='#7A7F4E', mottle=0.3), 0.5),
    'crag_dark': lambda: dull(pinnate_skin('crag_dark', '#43533A', '#75825C', '#77836A', pairs=5, gloss=0.4, shape=(128, 64), midrib=0.07, vein_strength=0.4, young='#66713F', mottle=0.3), 0.5),
    'crag_red': lambda: dull(pinnate_skin('crag_red', '#84553C', '#B08A62', '#93705A', pairs=5, gloss=0.5, shape=(128, 64), midrib=0.07, vein_strength=0.4, young='#A8843F', mottle=0.4), 0.8),
    'nghien': lambda: dull(pinnate_skin('nghien', '#3A4C2D', '#6C7A52', '#5B6845', pairs=6, slope=0.5, gloss=0.36, shape=(256, 192), young='#5F7038'), 0.6),
    'oak': lambda: dull(pinnate_skin('oak', '#4B5A35', '#7F8A5E', '#77805C', pairs=8, slope=0.5, gloss=0.42, shape=(256, 128), young='#767A40'), 0.6),
    'plum': lambda: pinnate_skin('plum', '#B8974E', '#D0B570', '#AE965E', pairs=8, slope=0.5, gloss=0.6, shape=(256, 96), young='#A6702F', edge='#7A4E28', edge_amount=0.55, mottle=0.4),
    'twig_dark': lambda: stem_skin('twig_dark', '#6E625A', '#38302C'),
    'twig_red': lambda: stem_skin('twig_red', '#7A5344', '#45302A'),
    'twig_fir': lambda: stem_skin('twig_fir', '#6A5642', '#403227'),
    # Fields.
    'corn': lambda: dull(blade_skin('corn', '#AC9B78', '#C6BA99', '#A59674', shape=(512, 64), gloss=0.74, bump=0.0016, tip='#867352', tip_amount=0.55, streaks=0.5), 0.8),
    'corn_old': lambda: dull(blade_skin('corn_old', '#8B7759', '#A89575', '#88765A', shape=(512, 64), gloss=0.78, bump=0.0016, tip='#69543D', tip_amount=0.6, streaks=0.6), 0.7),
    'corn_green': lambda: dull(blade_skin('corn_green', '#8E8B55', '#B0A872', '#8E8B58', shape=(512, 64), gloss=0.65, bump=0.0016, tip='#A98F58', tip_amount=0.8, streaks=0.5), 0.8),
    'cane': lambda: stem_skin('cane', '#A08C68', '#6A553D', gloss=0.6),
    'husk': lambda: blade_skin('husk', '#C6B897', '#D6CBAF', '#BFB08F', gloss=0.7, tip='#A98F5E', tip_amount=0.5, streaks=0.3),
    'buck_leaf': lambda: dull(pinnate_skin('buck_leaf', '#6C7B46', '#A06A5C', '#7E8656', pairs=5, slope=0.5, gloss=0.5, shape=(128, 128), young='#8B6A44', vein_strength=0.4, edge='#8E4A40', edge_amount=0.35, mottle=0.35), 0.85),
    'buck_stem': lambda: stem_skin('buck_stem', '#8E5148', '#60322E', gloss=0.5, trans=0.2),
    'buck_petal': lambda: blade_skin('buck_petal', '#DDB3BF', '#D592A6', '#D9AEBB', shape=(64, 32), gloss=0.6, tip='#EBDDDF', tip_amount=0.9, streaks=0.15),
    'buck_white': lambda: blade_skin('buck_white', '#E6D8DA', '#DDB6C0', '#E2D2D5', shape=(64, 32), gloss=0.6, tip='#EFE8E6', tip_amount=0.8, streaks=0.1),
    'buck_red': lambda: blade_skin('buck_red', '#A8505E', '#B8707A', '#A0505C', shape=(64, 32), gloss=0.6, tip='#C98BA0', tip_amount=0.5, streaks=0.2),
    'mis': lambda: dull(blade_skin('mis', '#8C8B52', '#CFC9A4', '#8F8E5C', shape=(512, 64), gloss=0.55, tip='#BFA468', tip_amount=0.9, streaks=0.4), 0.8),
    'mis_dry': lambda: dull(blade_skin('mis_dry', '#B2A27A', '#CFC3A0', '#AFA079', shape=(512, 64), gloss=0.65, tip='#A08150', tip_amount=0.5, streaks=0.4), 0.8),
    'silk': lambda: blade_skin('silk', '#C3B8A6', '#D3CABB', '#C3B8A6', shape=(128, 16), gloss=0.6, tip='#DDD6C9', tip_amount=0.8, streaks=0.15),
    'straw': lambda: dull(blade_skin('straw_karst', '#ABA07E', '#C2B897', '#ABA07E', gloss=0.7, tip='#8E7F5A', tip_amount=0.5, streaks=0.4), 0.7),
    'grass': lambda: dull(blade_skin('grass_karst', '#777B50', '#92976A', '#777B50', gloss=0.6, tip='#A6976C', tip_amount=0.9), 0.75),
    'grass_dry': lambda: dull(blade_skin('grass_dry_karst', '#A79A78', '#BEB293', '#A79A78', gloss=0.72, tip='#887856', tip_amount=0.5), 0.75),
    'worm': lambda: dull(pinnate_skin('worm', '#84886A', '#A3A78A', '#ABAF98', pairs=4, gloss=0.6, shape=(128, 64), mottle=0.3), 0.7),
    'worm_seed': lambda: stem_skin('worm_seed', '#A08A66', '#6F5A40', gloss=0.8, trans=0.3),
    'pinna': lambda: dull(pinnate_skin('pinna_karst', '#5F6F3C', '#7E8850', '#76804F', pairs=8, slope=0.4, gloss=0.5, shape=(256, 96), midrib=0.09, young='#8C8648'), 0.7),
    'pinna_old': lambda: pinnate_skin('pinna_old_karst', '#8F6C44', '#A98A5C', '#957652', pairs=8, slope=0.4, gloss=0.6, shape=(256, 96), midrib=0.09, mottle=0.4),
}

BASES.update({'crag': '#59664A', 'crag_dark': '#43533A', 'crag_red': '#84553C', 'nghien': '#3A4C2D', 'oak': '#4B5A35', 'plum': '#C29A44', 'buck_leaf': '#6C7B46', 'worm': '#84886A'})


def grey(k, alpha=0.2, warm=0.0):
    return (k * (1 + warm), k, k * (1 - warm), alpha)


# ------------------------------------------------------------------ conifers

def needles(bag, line, rng, skin, size, step, shade=1.0, new=0.0, old=0.0, flat=1.0, width=1.0, spread=(1.15, 0.65), up=(0, 0, 1), bare=0.0):
    """Two ranks of stiff needles along a shoot, a third standing up between them. `flat`: 1 = combed into a plane."""
    line = np.asarray(line, float)
    n = len(line) - 1
    seg = np.linalg.norm(line[-1] - line[0])
    count = max(4, int(seg / step))
    for i in range(count):
        t = (i + 0.5) / count
        if t < bare:
            continue
        k = min(n - 1, int(t * n))
        d = unit(line[k + 1] - line[k])
        p = line[k] + (line[k + 1] - line[k]) * (t * n - k)
        side = unit(np.cross(d, up))
        lift = np.cross(side, d)
        a = spread[0] + (spread[1] - spread[0]) * t
        ln = size * (0.55 + 0.6 * math.sin(math.pi * min(1, 0.18 + 0.72 * t))) * rng.uniform(0.82, 1.15)
        tone_ = shade * rng.uniform(0.75, 1.22)
        r = rng.random()
        for q in (-1, 1) if i % 3 else (-1, 1, 0):
            s2 = 'fir_brown' if r < old * (1.4 - t) else skin if r < 1 - new * t else 'fir_new'
            e = d * math.cos(a) + (side * q + lift * (0.25 if q else 1.1) * (1.6 - flat)) * math.sin(a)
            leaf(bag, s2, p, unit(e + rng.normal(0, 0.09, 3)), lift + rng.normal(0, 0.2, 3), ln * (1 if q else 0.7), 'fir', 1.25 * width, fold=0.15, droop=rng.uniform(-0.1, 0.35), nu=1, nv=2,
                 tint=grey(tone_, 0.1, rng.normal(0, 0.05)))


def fir_branch(length, reach, shoots, brown=0.1, lean=0.0):
    """A bough of China fir from above: side shoots in pairs, each with two combed ranks of needles, longest at a third of its length."""
    def build(bag, rng):
        main = arc([0, 0, 0], [lean, 1, 0], length * 0.9, [-lean * 1.6, 0, 0.06], 16, 0.02, rng)
        tube(bag, 'twig_fir', main, 0.012, 0.004, 5)
        needles(bag, main, rng, 'fir', 0.085, 0.011, 0.95, new=0.4, old=0.35, bare=0.2)
        for i in range(shoots):
            t = 0.1 + 0.84 * (i + 0.4) / shoots
            k = min(15, int(t * 16))
            for q in (-1, 1):
                if rng.random() < 0.1:
                    continue
                env = math.sin(math.pi * min(1, 0.2 + 0.74 * t) ** 0.85) ** 0.8
                ln = reach * env * rng.uniform(0.72, 1.1)
                p = main[k] + (main[k + 1] - main[k]) * rng.random() if k < 15 else main[k]
                a = 1.02 - 0.45 * t + rng.normal(0, 0.09)
                line = arc(p, [q * math.sin(a), math.cos(a), rng.uniform(-0.12, 0.06)], ln, [0, 0.5, -0.18], 8, 0.05, rng)
                tube(bag, 'twig_fir', line, 0.006, 0.003, 4)
                dead = rng.random() < brown * (1.5 - t)
                needles(bag, line, rng, 'fir_brown' if dead else 'fir', 0.082, 0.0105, rng.uniform(0.8, 1.14) * (0.8 + 0.24 * t), new=0.35, old=0.5 if dead else 0.12, bare=0.12)
                # The stronger ones fork once more.
                if ln > reach * 0.55:
                    for f, w in ((3, -1), (5, 1)):
                        d = unit(line[f + 1] - line[f])
                        s = np.array([d[1], -d[0], 0]) * w
                        sub = arc(line[f], unit(d * 0.8 + s * 0.8), ln * rng.uniform(0.3, 0.45), [0, 0.3, -0.1], 5, 0.05, rng)
                        needles(bag, sub, rng, 'fir', 0.075, 0.0115, rng.uniform(0.82, 1.15), new=0.4, old=0.06)
        return 'base'
    return build


def fir_side(length, rise, brown=0.12):
    """The same bough from the side: shoots stand up along its upper edge and hang in tassels below, the tip turns up."""
    def build(bag, rng):
        main = arc([0, 0, 0], [0.0, 1, 0], length * 0.88, [0.12, 0.05, 0], 16, 0.02, rng)
        tube(bag, 'twig_fir', main, 0.013, 0.004, 5)
        for i in range(30):
            t = 0.08 + 0.92 * i / 29
            k = min(15, int(t * 16))
            q = 1 if i % 2 else -1
            ln = rise * (0.45 + 0.75 * math.sin(math.pi * min(1, 0.15 + 0.75 * t))) * (0.8 if q > 0 else 1.05) * rng.uniform(0.6, 1.1)
            d = unit([q * rng.uniform(0.45, 0.95), rng.uniform(0.5, 1.0), rng.uniform(-0.6, 0.6)])
            line = arc(main[k], d, ln, [-0.12 * q if q < 0 else 0.1, 0.3, 0], 7, 0.05, rng)
            tube(bag, 'twig_fir', line, 0.005, 0.003, 4)
            dead = q < 0 and rng.random() < brown * 2
            needles(bag, line, rng, 'fir_brown' if dead else 'fir', 0.085, 0.0115, rng.uniform(0.8, 1.12) * (1.05 if q > 0 else 0.78), new=0.4 if q > 0 else 0.05, old=0.5 if dead else 0.1, flat=0.5, up=(0, 0.35, 0.94))
        needles(bag, main, rng, 'fir', 0.09, 0.011, 1.0, new=0.5, old=0.2, flat=0.4)
        return 'base'
    return build


def fir_top(bag, rng):
    """Leader with its last whorls, every shoot reaching up."""
    main = arc([0, 0, 0], [0.02, 1, 0], 1.32, [0.02, 0, 0], 14, 0.015, rng)
    tube(bag, 'twig_fir', main, 0.016, 0.005, 5)
    needles(bag, main, rng, 'fir', 0.085, 0.01, 1.0, new=0.6, flat=0.3)
    for w, y in enumerate((1, 4, 7, 10)):
        for i in range(6):
            a = i / 6 * TAU + w
            d = unit([math.cos(a) * (1.05 - 0.12 * w), 0.8 + 0.18 * w, math.sin(a)])
            line = arc(main[y], d, (0.46 - 0.085 * w) * rng.uniform(0.8, 1.12), [0, 0.7, 0], 7, 0.05, rng)
            tube(bag, 'twig_fir', line, 0.006, 0.003, 4)
            needles(bag, line, rng, 'fir', 0.078, 0.011, rng.uniform(0.82, 1.15) * (0.85 + 0.15 * math.sin(a)), new=0.5, flat=0.4)
    return 'base'


def fir_dead(bag, rng):
    """Lower branch that died in the shade and stays on for years: bare twigs, some with a brush of rusty needles."""
    main = arc([0, 0, 0], [0.05, 1, 0], 1.25, [0.1, -0.12, 0.05], 12, 0.05, rng)
    tube(bag, 'twig_fir', main, 0.012, 0.004, 5, tint=(0.8, 0.78, 0.78, 0.6))
    for i in range(15):
        k = 1 + int(i * 0.7)
        q = 1 if i % 2 else -1
        line = arc(main[k], [q * rng.uniform(0.6, 1), rng.uniform(0.2, 0.8), rng.normal(0, 0.3)], rng.uniform(0.14, 0.34), [q * 0.1, -0.5, 0], 6, 0.12, rng)
        tube(bag, 'twig_fir', line, 0.005, 0.0025, 4, tint=(0.8, 0.76, 0.74, 0.6))
        if rng.random() < 0.62:
            needles(bag, line, rng, 'fir_brown', 0.07, 0.013, rng.uniform(0.75, 1.2), old=1, flat=0.4, bare=0.25)
    return 'base'


def fir_far(bag, rng):
    """The whole crown from the side: whorl above whorl, each with a gap below it, hanging at the foot and rising at the top."""
    H, W = 9.6, 2.15
    tube(bag, 'twig_fir', [[0, 0, 0], [0.03, H * 0.5, 0], [0, H * 0.98, 0]], 0.13, 0.02, 6, tint=(0.8, 0.7, 0.62, 0.4))
    whorls = 17
    for w in range(whorls):
        t = (w + rng.uniform(-0.18, 0.18)) / (whorls - 1)
        t = min(1.0, max(0.0, t))
        reach = W * (1 - t) ** 0.82 * (0.72 + 0.28 * smooth(0.0, 0.14, t)) + 0.2
        for i in range(9):
            a = i / 9 * TAU + w * 1.1 + rng.normal(0, 0.2)
            ln = reach * rng.uniform(0.62, 1.12)
            fall = -0.42 + 1.25 * t + rng.normal(0, 0.08)
            d = unit([math.cos(a), fall, math.sin(a)])
            p0 = np.array([0, H * (0.04 + 0.92 * t) + rng.normal(0, 0.09), 0])
            line = arc(p0, d, ln, [0, 0.55, 0], 9, 0.03, rng)
            tube(bag, 'twig_fir', line, 0.022, 0.008, 4, tint=(0.75, 0.65, 0.55, 0.4))
            back = 0.62 + 0.38 * (0.5 + 0.5 * math.sin(a))
            for _ in range(int(26 + 34 * ln)):
                f = 0.12 + 0.88 * math.sqrt(rng.random())
                k = min(8, int(f * 9))
                p = line[k] + (line[k + 1] - line[k]) * (f * 9 - k)
                q = rng.choice([-1, 1])
                out = unit(line[k + 1] - line[k])
                e = unit(out * 0.75 + np.array([-out[2], 0, out[0]]) * q * rng.uniform(0.3, 1.0) + [0, rng.uniform(-0.75, 0.75), 0])
                s = 'fir_brown' if rng.random() < 0.05 + 0.2 * max(0, 0.5 - f) * (1 - t) else 'fir_new' if rng.random() < 0.18 * f else 'fir'
                leaf(bag, s, p, e, [rng.normal(0, 0.4), 0.8, 0.5], rng.uniform(0.17, 0.32), 'fir', 1.9, fold=0.1, droop=rng.uniform(0, 0.4), nu=1, nv=2,
                     tint=grey(back * rng.uniform(0.75, 1.2) * (0.78 + 0.3 * f), 0.1, rng.normal(0, 0.05)))
    return 'base'


def hemlock_spray(length):
    """Flat fan of fine twigs, the ends nodding."""
    def build(bag, rng):
        main = arc([0, 0, 0], [0.04, 1, 0], length * 0.86, [0.1, -0.1, -0.1], 14, 0.03, rng)
        tube(bag, 'twig_red', main, 0.009, 0.003, 5)
        needles(bag, main, rng, 'hemlock', 0.036, 0.0065, 1.0, width=1.5, bare=0.3)
        for i in range(17):
            t = 0.1 + 0.86 * i / 16
            k = min(13, int(t * 14))
            q = 1 if i % 2 else -1
            env = math.sin(math.pi * min(1, 0.22 + 0.72 * t))
            line = arc(main[k], [q, 0.75 + 0.5 * t, rng.uniform(-0.15, 0.1)], length * 0.42 * env * rng.uniform(0.7, 1.1), [0, 0.35, -0.2], 8, 0.05, rng)
            tube(bag, 'twig_red', line, 0.005, 0.002, 4)
            needles(bag, line, rng, 'hemlock', 0.034, 0.0068, rng.uniform(0.82, 1.15), width=1.5)
            for f in (2, 3, 4, 5, 6):
                d = unit(line[f + 1] - line[f])
                w = 1 if f % 2 else -1
                sub = arc(line[f], unit(d + np.array([d[1], -d[0], 0]) * w * 0.95), length * 0.15 * env * rng.uniform(0.6, 1.2), [0, 0.1, -0.2], 5, 0.05, rng)
                needles(bag, sub, rng, 'hemlock', 0.032, 0.0072, rng.uniform(0.8, 1.2), width=1.5)
        return 'base'
    return build


# ------------------------------------------------------------------ pads: the foliage of an old tree on rock, seen from the side

def pads(width, height, tuft, plates, bark='twig_dark', count=1.0, twigs=0.3):
    """Level cushions side by side and one above the other: closed and domed above, ragged and open below, with the limb showing between."""
    def build(bag, rng):
        foot = np.array([0, -height * 0.46, 0])
        for cx, cy, rx, ry in plates:
            c = np.array([cx * width, cy * height, 0])
            limb = arc(foot, unit(c - foot + [0, 0.1, 0]), np.linalg.norm(c - foot) * 0.96, [0, 0.35, 0], 8, 0.05, rng)
            limb = limb + (c - [0, ry * height * 0.3, 0] - limb[-1]) * np.linspace(0, 1, 9)[:, None]
            tube(bag, bark, limb, 0.016, 0.008, 5, tint=(0.8, 0.8, 0.8, 0.3))
            n = int(rx * width * ry * height * 420 * count)
            spots = []
            for i in range(n):
                a, r = rng.uniform(0, TAU), math.sqrt(rng.random())
                x, y = math.cos(a) * r, math.sin(a) * r
                y = y if y > 0 else y * 0.35
                spots.append((y, x, rng.normal(0, 0.12)))
            for y, x, z in sorted(spots):
                p = c + [x * rx * width, y * ry * height, z + 0.12 * (1 - x * x)]
                if rng.random() < twigs:
                    tube(bag, bark, [limb[5] * [0.6, 1, 1] + p * [0.4, 0, 0], p], 0.005, 0.003, 4, tint=(0.7, 0.7, 0.7, 0.3))
                tuft(bag, rng, p, unit([x * 0.8 + rng.normal(0, 0.25), 0.75 + 0.4 * y, 0.55]), 0.6 + 0.5 * float(smooth(-0.4, 0.75, y)))
        return 'centre'
    return build


def leaf_tuft(skin, size, leaves=7, red=0.0):
    def tuft(bag, rng, p, axis, shade):
        whorl(bag, 'crag_red' if rng.random() < red else skin, p, axis, leaves, size, rng, outline='obovate', width=1.15, inner=0.3, outer=1.5, petiole=0.05, yellow=0.03, brown=0.01, nu=1, nv=3, shade=shade * rng.uniform(0.85, 1.15), stem='twig_dark')
    return tuft


def hemlock_tuft(bag, rng, p, axis, shade):
    for _ in range(3):
        d = unit([axis[0] + rng.normal(0, 0.7), rng.uniform(-0.25, 0.5), rng.uniform(-0.1, 0.8)])
        line = arc(p, d, rng.uniform(0.1, 0.2), [0, -0.3, 0], 4)
        needles(bag, line, rng, 'hemlock', 0.045, 0.009, shade * rng.uniform(0.85, 1.15), width=1.7, up=(0, 0.75, 0.65))


# ------------------------------------------------------------------ the plum tree

def plum_twig(height, leaves, spurs=1.0, seed_lean=0.1):
    """Long upright shoots of last summer on a crooked older twig, short spurs with buds; the last leaves hang from their stalks."""
    def build(bag, rng):
        def buds(line, r):
            for k in range(1, len(line) - 1):
                if rng.random() < 0.5 * spurs:
                    d = unit([rng.choice([-1, 1]), rng.uniform(0.1, 0.8), rng.normal(0, 0.4)])
                    tube(bag, 'twig_dark', [line[k], line[k] + d * rng.uniform(0.01, 0.03)], r * 0.8, r * 0.5, 4)

        def hang(p):
            d = unit([rng.normal(0, 0.55), -1, rng.uniform(-0.1, 0.4)])
            t = tone(rng, 0.18, 0.12, brown=0.12, base=BASES['plum'])
            leaf(bag, 'plum', p + d * 0.012, d, [rng.normal(0, 0.6), 0.1, 1], rng.uniform(0.055, 0.088), 'elliptic', rng.uniform(0.85, 1.1), fold=rng.uniform(0.1, 0.7), droop=rng.uniform(0.2, 1.4), twist=rng.normal(0, 0.6), nu=1, nv=6, tint=t)

        def grow(p, d, ln, r, depth):
            n = 9 if depth else 7
            line = arc(p, d, ln, [rng.normal(0, 0.35), 0.4, rng.normal(0, 0.25)], n, 0.1 if depth else 0.045, rng)
            tube(bag, 'twig_dark' if depth > 1 else 'twig_red', line, r, r * 0.45, 5, tint=(1, 1, 1, 0.4))
            buds(line, r)
            if depth <= 1:
                for k in range(2, n + 1):
                    if rng.random() < leaves:
                        hang(line[k])
            if not depth:
                return
            for i in range(4 if depth > 1 else 3):
                k = int(rng.integers(2, n))
                dd = unit(line[k + 1] - line[k])
                q = rng.choice([-1, 1])
                grow(line[k], unit(dd * 0.8 + [q * rng.uniform(0.4, 1.0), rng.uniform(0.1, 0.6), rng.normal(0, 0.45)]), ln * rng.uniform(0.42, 0.72), r * 0.58, depth - 1)
        grow(np.zeros(3), [seed_lean, 1, 0], height * 0.5, 0.011, 3)
        grow(np.array([0, 0.02, 0]), [-seed_lean * 2.2, 1, 0.1], height * 0.42, 0.008, 2)
        return 'base'
    return build


# ------------------------------------------------------------------ maize

def corn_leaf_at(bag, rng, p, sgn, length, skin=None, z=0.0):
    """A dead leaf: leaves the stalk upwards, breaks after a hand's width and hangs, its edges rolled in."""
    skin = skin or rng.choice(['corn', 'corn_old', 'corn_green'], p=[0.7, 0.25, 0.05])
    a = rng.uniform(0.3, 0.75)
    k = rng.uniform(0.75, 1.2)
    ln = length * rng.uniform(0.75, 1.1)
    first = ln * rng.uniform(0.2, 0.42)
    tint = grey(k, 0.6, rng.normal(0.02, 0.04))
    side = rng.uniform(-0.5, 0.6) + z
    fold, w = rng.uniform(0.5, 1.1), rng.uniform(0.62, 0.86)
    d = unit([sgn * math.sin(a), math.cos(a), side])
    line = arc(p, d, first, [sgn * 0.5, -1.1, side * 0.4], 6)
    # Both halves are ribbons that share their outline, so that the break does not show as a joint.
    path = np.vstack([line, arc(line[-1], unit(line[-1] - line[-2] + [0, -0.9, 0]), ln - first, [-sgn * rng.uniform(0.1, 0.5), -2.0, rng.normal(0, 0.4)], 12, 0.05, rng)[1:]])
    ribbon(bag, skin, path, [-sgn * 0.6, 0.5, 0.7], 0.052 * w * length / 0.62, fold, rng.normal(0, 1.3), rng, tint)


def ribbon(bag, skin, path, face, half, fold, twist, rng, tint):
    """A long leaf along a given path: V-shaped across, its margin rippled a little."""
    path = np.asarray(path, float)
    n = len(path)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    v = s / s[-1]
    t = unit(np.gradient(path, axis=0))
    side = unit(np.cross(t, np.broadcast_to(np.asarray(face, float), t.shape)))
    nrm = np.cross(side, t)
    a = (twist * v)[:, None]
    side, nrm = side * np.cos(a) + nrm * np.sin(a), nrm * np.cos(a) - side * np.sin(a)
    w = half * np.minimum(1, 0.55 + 3 * v) * np.clip((1 - v) * 2.4, 0, 1) ** 0.75
    ph = rng.uniform(0, TAU)
    rows = []
    for q in (-1.0, -0.5, 0.0, 0.5, 1.0):
        up = abs(q) * math.sin(fold) + 0.16 * q * q * np.sin(v * 21 + ph + q)
        rows.append(path + side * (q * w * math.cos(fold))[:, None] + nrm * (up * w)[:, None])
    pts = np.stack(rows, 1).reshape(-1, 3)
    i = np.arange(n - 1)[:, None] * 5 + np.arange(4)[None, :]
    faces = np.stack([i, i + 1, i + 6, i + 5], -1).reshape(-1, 4)
    uv = np.stack([np.tile(np.linspace(0, 1, 5), n), np.repeat(v, 5)], -1)
    bag.add(pts, faces, uv, tint, skin)


def corn_plant(bag, rng, x, height, z=0.0, lean=0.0, leaves=9, tassel=True, ear=True, shade=1.0):
    main = arc([x, -0.02, z], [lean, 1, rng.normal(0, 0.03)], height * 0.93, [lean * 0.8 + rng.normal(0, 0.08), -0.02, 0], 14, 0.02, rng)
    first = len(bag.tint)
    tube(bag, 'cane', main, 0.0135, 0.006, 6, v_scale=1.0)
    for i in range(1, 11):
        # Nodes.
        q = main[i + 1]
        tube(bag, 'cane', [q - [0, 0.008, 0], q + [0, 0.008, 0]], 0.0155 - 0.0007 * i, 0.0155 - 0.0007 * i, 6, tint=(0.62, 0.55, 0.5, 0.4))
    for i in range(leaves):
        t = 0.14 + 0.78 * (i + rng.uniform(-0.2, 0.2)) / leaves
        k = min(13, int(t * 14))
        if rng.random() < 0.12:
            continue
        corn_leaf_at(bag, rng, main[k], -1 if i % 2 else 1, 0.62 * (0.72 + 0.4 * math.sin(math.pi * t)))
    if ear:
        k = int(rng.integers(5, 8))
        sgn = rng.choice([-1, 1])
        for j in range(5):
            leaf(bag, 'husk', main[k], unit([sgn * (0.35 + 0.1 * j), rng.uniform(-0.8, 0.4) - 0.3 * j, 0.2]), [sgn * 0.3, 0.3, 1], rng.uniform(0.16, 0.24), 'elliptic', 0.75, fold=0.5, droop=rng.uniform(-0.4, 0.8), nu=1, nv=6, tint=grey(rng.uniform(0.85, 1.1), 0.5))
    if tassel:
        for j in range(7):
            d = unit([lean + rng.normal(0, 0.32), 1, rng.normal(0, 0.25)])
            line = arc(main[-1 if j % 2 else -2], d, rng.uniform(0.12, 0.24), [rng.normal(0, 0.5), -0.6, 0], 6, 0.05, rng)
            tube(bag, 'cane', line, 0.0042, 0.0022, 4, tint=(0.95, 0.88, 0.78, 0.6))
    if shade != 1.0:
        for i in range(first, len(bag.tint)):
            bag.tint[i] = bag.tint[i] * [shade, shade, shade, 1]


def corn(lean, leaves=9, height=1.86):
    def build(bag, rng):
        corn_plant(bag, rng, 0, height, lean=lean, leaves=leaves)
        return 'base'
    return build


def corn_leaf(droop, curl, skin):
    """One leaf laid out flat along the cell, to be bent by the model."""
    def build(bag, rng):
        L = 0.72
        for sgn in (0,):
            leaf(bag, skin, [0, 0, 0], [0, 1, 0], [0, 0, 1], L, 'strap', 1.0, fold=curl, droop=droop, wave=0.05, waves=6, nu=3, nv=40, tint=(1, 1, 1, 0.6))
        # Torn ribbons at the edge.
        for i in range(5):
            y = rng.uniform(0.15, 0.7) * L
            q = rng.choice([-1, 1])
            leaf(bag, skin, [q * 0.03, y, 0.004], unit([q * 0.25, 1, 0.1]), [0, 0, 1], rng.uniform(0.08, 0.16), 'blade', 3.0, droop=0.3, nu=1, nv=5, tint=grey(rng.uniform(0.8, 1.1), 0.6))
        return 'base'
    return build


def corn_row(bag, rng):
    """Eight or nine stalks of a row and what stands behind them."""
    for x, z, k in [(q, -0.5, 0.62) for q in (-0.85, -0.38, 0.12, 0.6, 0.95)] + [(q, 0.1, 1.0) for q in (-0.98, -0.66, -0.22, 0.02, 0.36, 0.74)]:
        corn_plant(bag, rng, x + rng.normal(0, 0.05), rng.uniform(1.45, 1.86), z=z, lean=rng.normal(0, 0.1), leaves=9, shade=k)
    return 'base'


def stook(bag, rng):
    """Stalks set up against each other and tied below the tassels."""
    n = 34
    order = sorted(range(n), key=lambda i: math.sin(i * 2.39996))
    for i in order:
        a = i * 2.39996
        r = 0.5 * (0.62 + 0.38 * rng.random())
        foot = np.array([math.cos(a) * r, -0.02, math.sin(a) * r])
        knot = np.array([math.cos(a) * 0.075, 1.24, math.sin(a) * 0.075])
        top = knot + (knot - foot) * [0.55, 0.36, 0.55] * rng.uniform(0.6, 1.15)
        line = np.array([foot, (foot + knot) / 2 + rng.normal(0, 0.012, 3), knot, (knot + top) / 2 + [0, 0.0, 0], top])
        k = 0.62 + 0.42 * (0.5 + 0.5 * math.sin(a))
        tube(bag, 'cane', line, 0.0125, 0.006, 5, tint=grey(k * rng.uniform(0.8, 1.15), 0.5))
        for _ in range(3):
            f = rng.uniform(0.2, 0.97)
            q = len(bag.tint)
            corn_leaf_at(bag, rng, foot + (knot - foot) * f, np.sign(math.cos(a)) or 1, rng.uniform(0.42, 0.62), z=math.sin(a) * 0.9)
            for m in range(q, len(bag.tint)):
                bag.tint[m] = bag.tint[m] * [k * 1.1, k * 1.1, k * 1.1, 1]
        if rng.random() < 0.6:
            for _ in range(3):
                tube(bag, 'cane', arc(top, unit(top - knot + rng.normal(0, 0.1, 3)), rng.uniform(0.08, 0.16), [rng.normal(0, 0.4), -0.5, 0], 4), 0.0035, 0.002, 3, tint=(0.95, 0.88, 0.78, 0.6))
    for y in (1.21, 1.25):
        ring = [[math.cos(b) * 0.115, y + 0.01 * math.sin(3 * b), math.sin(b) * 0.115] for b in np.linspace(0, TAU, 14)]
        tube(bag, 'cane', ring, 0.009, 0.009, 4, tint=(0.75, 0.6, 0.42, 0.6))
    return 'base'


def sheaf(bag, rng):
    """Side of a stook, laid out flat: stalks close together, leaves hanging down over them."""
    for z, k in ((-0.05, 0.55), (0.0, 0.95)):
        for i in range(11):
            x = (i / 10 - 0.5) * 0.74 + rng.normal(0, 0.012)
            line = arc([x, -0.02, z + rng.normal(0, 0.015)], [rng.normal(0, 0.03), 1, 0], 1.78, [rng.normal(0, 0.06), 0, 0], 8, 0.012, rng)
            tube(bag, 'cane', line, 0.0125, 0.008, 5, tint=grey(k * rng.uniform(0.75, 1.15), 0.5))
    for i in range(26):
        corn_leaf_at(bag, rng, [rng.uniform(-0.34, 0.34), rng.uniform(0.5, 1.78), 0.03], rng.choice([-1, 1]), rng.uniform(0.4, 0.66), z=0.5)
    return 'base'


# ------------------------------------------------------------------ buckwheat

def blossom(bag, rng, p, size, face, shade=1.0, red=0.08, white=0.4):
    """A cluster of small five-petalled flowers and buds, thumb-sized."""
    face = unit(face)
    a, _, b = frame(face, [0.1, 1, 0.12])
    for i in range(8):
        az, r = i * 2.39996 + rng.uniform(0, 1), size * 0.5 * math.sqrt((i + 0.4) / 8)
        q = p + a * math.cos(az) * r + b * math.sin(az) * r + face * (size * 0.3 * (1 - (r / size * 2) ** 2) + rng.normal(0, 0.001))
        f = unit(face + (a * math.cos(az) + b * math.sin(az)) * 0.7 * r / size * 2 + rng.normal(0, 0.2, 3))
        r_ = rng.random()
        sk = 'buck_red' if r_ < red else 'buck_white' if r_ < red + white else 'buck_petal'
        u, _, w = frame(f, [0.2, 1, 0.1])
        o = rng.uniform(0, TAU)
        k = shade * rng.uniform(0.86, 1.12)
        for j in range(5):
            c = o + j / 5 * TAU
            leaf(bag, sk, q, unit((u * math.cos(c) + w * math.sin(c)) + f * 0.45), f, size * 0.24, 'petal', 1.0, fold=0.1, droop=-0.2, nu=1, nv=2, tint=(k, k, k, 0.1))


def buck_plant(bag, rng, x, z, height, shade=1.0, flowers=1.0, leaves=1.0, lean=None):
    lean = rng.normal(0, 0.16) if lean is None else lean
    main = arc([x, 0, z], [lean, 1, rng.normal(0, 0.1)], height * 0.86, [lean * 0.6, -0.1, 0], 10, 0.05, rng)
    tint = grey(shade, 0.1)
    tube(bag, 'buck_stem', main, 0.0038, 0.002, 4, tint=tint)
    ends = [(main[-1], unit(main[-1] - main[-2]))]
    for i in range(6):
        k = 3 + i
        d = unit([rng.choice([-1, 1]) * rng.uniform(0.4, 0.9), 1, rng.normal(0, 0.4)])
        line = arc(main[k], d, height * (0.44 - 0.035 * i) * rng.uniform(0.7, 1.1), [0, 0.35, 0], 6, 0.05, rng)
        tube(bag, 'buck_stem', line, 0.0026, 0.0014, 3, tint=tint)
        ends.append((line[-1], unit(line[-1] - line[-2])))
        if rng.random() < 0.6:
            ends.append((line[3], unit([d[0], 1, 0.4])))
    for i in range(int(17 * leaves)):
        k = int(rng.integers(1, 9))
        q = rng.choice([-1, 1])
        size = rng.uniform(0.035, 0.062) * (1.15 - 0.05 * k)
        d = unit([q * rng.uniform(0.5, 1), rng.uniform(-0.35, 0.4), rng.uniform(-0.2, 0.8)])
        p = main[k] + d * 0.03
        tube(bag, 'buck_stem', [main[k], p], 0.0014, 0.001, 3, tint=tint)
        t = tone(rng, 0.16, 0.12, yellow=0.12, brown=0.04, base=BASES['buck_leaf'])
        leaf(bag, 'buck_leaf', p, d, [0, 0.75, 0.7], size, 'buck', 0.95, fold=rng.uniform(0.1, 0.5), droop=rng.uniform(0.2, 0.9), notch=0.16, nu=1, nv=6, tint=t * [shade, shade, shade, 1])
    for p, d in ends:
        n = 1 + (rng.random() < 0.7)
        for j in range(n):
            if rng.random() < flowers:
                blossom(bag, rng, p + rng.normal(0, 0.012, 3) * (j > 0), rng.uniform(0.026, 0.044), d * 0.6 + [0, 0.35, 0.6], shade * 1.0)


def buckwheat(height, plants, width):
    def build(bag, rng):
        for i in range(plants):
            x = (i / max(1, plants - 1) - 0.5) * width * 0.6 + rng.normal(0, 0.02)
            buck_plant(bag, rng, x, rng.uniform(-0.14, 0.12), height * rng.uniform(0.78, 1.0), shade=rng.uniform(0.86, 1.08), lean=x / width * 0.6 + rng.normal(0, 0.08))
        return 'base'
    return build


def buck_top(radius):
    """A closed bed from above: flowers side by side, leaves and red stems in the gaps."""
    def build(bag, rng):
        for i in range(150):
            a, r = rng.uniform(0, TAU), radius * math.sqrt(rng.random()) * (1 + 0.1 * math.sin(3 * i))
            b = rng.uniform(0, TAU)
            leaf(bag, 'buck_leaf', [math.cos(a) * r, math.sin(a) * r, -0.1 + rng.normal(0, 0.03)], [math.cos(b), math.sin(b), 0.1], rng.normal(0, 0.35, 3) + [0, 0, 1], rng.uniform(0.045, 0.07), 'buck', 0.95, fold=0.3, droop=0.4, notch=0.16, nu=1, nv=5,
                 tint=tone(rng, 0.16, 0.12, yellow=0.12, base=BASES['buck_leaf']) * [0.72, 0.72, 0.72, 1])
        for i in range(210):
            r = radius * math.sqrt((i + 0.5) / 210) * (1 + 0.09 * math.sin(i * 2.39996 * 3 + 1) + 0.06 * math.sin(i * 2.39996 * 7))
            a = i * 2.39996 + rng.normal(0, 0.2)
            z = 0.05 * math.sin(a * 2 + r * 9) + rng.normal(0, 0.03)
            p = np.array([math.cos(a) * r, math.sin(a) * r, z])
            tube(bag, 'buck_stem', [p - [rng.normal(0, 0.03), rng.normal(0, 0.03), 0.16], p], 0.002, 0.0015, 3)
            blossom(bag, rng, p, rng.uniform(0.03, 0.048), [rng.normal(0, 0.25), rng.normal(0, 0.25), 1], 0.86 + 2.2 * max(0, z))
        return 'centre'
    return build


def buck_far(bag, rng):
    """A piece of a bed from the side: a closed band of bloom over red stems."""
    for z, k in ((-0.3, 0.7), (0.0, 0.88), (0.25, 1.05)):
        for i in range(12):
            x = (i / 11 - 0.5) * 1.62 + rng.normal(0, 0.04)
            buck_plant(bag, rng, x, z, rng.uniform(0.38, 0.55) * (1 - 0.14 * (z > 0.1)) * (1 - 0.3 * abs(x / 0.9) ** 6), shade=k, leaves=0.9)
    return 'base'


# ------------------------------------------------------------------ grasses

def miscanthus(height, blades, spread, dry=0.45):
    """The body of a clump of silver grass: long blades with a white midrib that rise, bend over and hang."""
    def build(bag, rng):
        for i in range(blades):
            x = rng.normal(0, 1) * spread * 0.13
            a = x / spread * 1.3 + rng.normal(0, 0.16)
            ln = height * rng.uniform(0.62, 1.12)
            k = rng.uniform(0.72, 1.2)
            s = 'mis_dry' if rng.random() < dry else 'mis'
            leaf(bag, s, [x, rng.uniform(0, 0.2) * height * (i % 3 == 0), rng.uniform(-0.08, 0.08)], [math.sin(a), math.cos(a), rng.normal(0.03, 0.16)], [-math.sin(a) - 0.4 * np.sign(a), 0.4, 0.8], ln, 'blade', rng.uniform(0.42, 0.72), fold=0.35,
                 droop=rng.uniform(0.5, 2.4), twist=rng.normal(0, 0.5), nu=1, nv=18, tint=grey(k, 0.2 if s == 'mis' else 0.5, rng.normal(0, 0.04)))
        for i in range(5):
            x = rng.normal(0, 1) * spread * 0.1
            tube(bag, 'cane', arc([x, 0, 0.02], [x * 0.8, 1, 0], height * 0.95, [x, 0, 0], 8, 0.01, rng), 0.0045, 0.003, 4, tint=(1.05, 1.0, 0.85, 0.4))
        return 'base'
    return build


def feather(bag, rng, foot, d, length, side, racemes=15, shade=1.0, hairs=16):
    """Head of silver grass: a fan of silky strings, combed to one side by the wind."""
    d = unit(d)
    axis = arc(foot, d, length * 0.42, [side * 0.35, 0, 0], 6)
    tube(bag, 'cane', axis, 0.0032, 0.0016, 4, tint=(1.1, 1.0, 0.86, 0.3))
    for i in range(racemes):
        t = i / (racemes - 1)
        k = min(5, int(t * 6))
        a = rng.normal(0, 0.3) + side * 0.35 * (1 - 0.4 * t)
        ln = length * (0.66 - 0.16 * t) * rng.uniform(0.8, 1.12)
        line = arc(axis[k], unit(d + [a, 0.1, rng.normal(0, 0.3)]), ln, [side * rng.uniform(0.5, 1.2), -0.35 * rng.random(), 0], 8, 0.03, rng)
        for j in range(hairs):
            f = (j + rng.random()) / hairs
            q = min(7, int(f * 8))
            p = line[q] + (line[q + 1] - line[q]) * (f * 8 - q)
            e = unit(unit(line[q + 1] - line[q]) + [rng.normal(0, 0.24), rng.normal(0, 0.16), rng.normal(0, 0.3)])
            w = shade * rng.uniform(0.78, 1.16)
            leaf(bag, 'silk', p, e, [0, 0.2, 1], rng.uniform(0.024, 0.042), 'blade', 2.9, droop=rng.uniform(0, 0.6), nu=1, nv=3, tint=(w * 1.02, w, w * 0.97, 0.1))


def plume(length, side):
    def build(bag, rng):
        stalk = arc([0, 0, 0], [0.0, 1, 0], 0.26, [side * 0.1, 0, 0], 4)
        tube(bag, 'cane', stalk, 0.0036, 0.003, 4, tint=(1.1, 1.0, 0.86, 0.3))
        feather(bag, rng, stalk[-1], stalk[-1] - stalk[-2], length, side, 30, hairs=44)
        return 'base'
    return build


def mis_far(bag, rng):
    """The whole clump with its heads."""
    miscanthus(1.35, 190, 1.5)(bag, rng)
    for i in range(15):
        x = rng.normal(0, 0.16)
        a = x * 1.15 + rng.normal(0.05, 0.1)
        line = arc([x, 0.2, rng.uniform(-0.15, 0.1)], [math.sin(a), math.cos(a), 0], rng.uniform(1.0, 1.55), [a * 0.5, 0, 0], 8, 0.01, rng)
        tube(bag, 'cane', line, 0.005, 0.003, 4, tint=(1.05, 1.0, 0.85, 0.4))
        feather(bag, rng, line[-1], line[-1] - line[-2], rng.uniform(0.3, 0.44), 0.8, 20, rng.uniform(0.85, 1.08), hairs=20)
    return 'base'


def tuft(height, blades, spread, dry, culms=0, droop=(0.5, 1.9)):
    """Tussock: a dense foot of old leaves, fine blades standing and arching out, a few thin stems with empty heads."""
    def build(bag, rng):
        grass(height * 0.62, blades // 2, spread * 1.0, dry=min(1, dry + 0.25), width=1.6, droop=(1.2, 2.8))(bag, rng)
        grass(height, blades, spread, dry=dry, width=1.15, droop=droop)(bag, rng)
        for _ in range(culms):
            x = rng.normal(0, 1) * spread * 0.12
            a = x / spread * 1.2 + rng.normal(0.06, 0.2)
            line = arc([x, 0, 0], [math.sin(a), math.cos(a), rng.normal(0, 0.1)], height * rng.uniform(1.0, 1.3), [a * 0.5 + 0.15, -0.15, 0], 8, 0.02, rng)
            k = rng.uniform(0.85, 1.2)
            tube(bag, 'straw', line, 0.0016, 0.001, 3, tint=(k, k, k, 0.5))
            for j in range(9):
                q = line[4 + j // 3]
                leaf(bag, 'hair', q + rng.normal(0, 0.003, 3), unit([a + rng.normal(0, 0.4), 1, rng.normal(0, 0.3)]), [0, 0, 1], height * 0.09, 'blade', 4.0, droop=0.4, nu=1, nv=3, tint=(0.95, 0.86, 0.66, 0.5))
        return 'base'
    return build


def drift(width, height, tufts, dry):
    """Several tussocks side by side with gaps between them, for the distance."""
    def build(bag, rng):
        for i in range(tufts):
            x = ((i + 0.5) / tufts - 0.5) * width * 0.9 + rng.normal(0, 0.05)
            sub = Bag()
            h = height * rng.uniform(0.55, 1.0) * (1 - 0.3 * abs(x / width * 2) ** 4)
            tuft(h * 0.9, 34, h * 1.25, dry, culms=3)(sub, rng)
            c = rng.uniform(0.75, 1.15)
            for v, f, uv, t, mat, stem in zip(sub.v, sub.f, sub.uv, sub.tint, sub.mat, sub.stem):
                bag.add(v + [x, 0, rng.uniform(-0.2, 0.2) * 0], f - f.min(), uv, t * [c, c, c, 1], sub.skins[mat[0]], stem)
        return 'base'
    return build


def hanging(length, blades, fronds, dry):
    """What lives in a crack: blades that leave it upwards, bend over and hang against the rock, small ferns between them."""
    def build(bag, rng):
        for i in range(fronds):
            sub = Bag()
            old = rng.random() < 0.35
            fern_frond(rng.uniform(0.24, 0.4), 11, 0.075, lobes=4, stalk=0.16, width=1.5, sk='pinna_old' if old else 'pinna')(sub, rng)
            a = rng.choice([-1, 1]) * rng.uniform(1.2, 2.7)
            sub.transform(rot([0, 0, 1], a) @ rot([1, 0, 0], rng.uniform(-0.6, 0.3)), (rng.normal(0, 0.04), -0.07 - 0.04 * rng.random(), 0.02 + 0.02 * i))
            for v, f, uv, t, mat, stem in zip(sub.v, sub.f, sub.uv, sub.tint, sub.mat, sub.stem):
                bag.add(v, f - f.min(), uv, t, sub.skins[mat[0]], stem)
        for i in range(blades):
            a = rng.normal(0, 0.75)
            up = rng.uniform(-0.1, 0.9)
            s = 'grass_dry' if rng.random() < dry else 'grass'
            k = rng.uniform(0.72, 1.22)
            ln = length * rng.uniform(0.5, 1.15)
            leaf(bag, s, [rng.normal(0, 0.035), -0.05, 0.02 + 0.05 * rng.random()], unit([math.sin(a), up * 0.5, rng.uniform(0.3, 0.9)]), [0, 0.9, 0.5], ln, 'blade', rng.uniform(0.9, 1.5), fold=0.3, droop=rng.uniform(1.4, 2.3) + 0.5 * up, twist=rng.normal(0, 0.4), nu=1, nv=12,
                 tint=grey(k, 0.2, rng.normal(0, 0.05)))
        return 'top'
    return build


def frond(bag, rng):
    fern_frond(0.46, 15, 0.088, lobes=5, stalk=0.12, width=1.45, brown=0.2)(bag, rng)
    return 'base'


def wormwood(stems, height):
    """Mugwort of the roadsides: hard brown stems, finely cut leaves with white undersides, brown seed heads above."""
    def build(bag, rng):
        for i in range(stems):
            x = rng.normal(0, 0.05)
            a = x * 2.2 + rng.normal(0, 0.16)
            line = arc([x, 0, rng.uniform(-0.04, 0.04)], [math.sin(a), math.cos(a), 0.03], height * rng.uniform(0.68, 0.98), [a * 0.5, 0, 0], 12, 0.025, rng)
            tube(bag, 'twig_red', line, 0.0036, 0.0018, 4, tint=(1, 0.96, 0.9, 0.3))
            for j in range(20):
                t = 0.1 + 0.72 * j / 20
                k = min(11, int(t * 12))
                q = 1 if j % 2 else -1
                d = unit([q, rng.uniform(0.2, 0.9), rng.normal(0, 0.5)])
                dry = rng.random() < 0.3 * (1.1 - t)
                size = 0.075 * (1.15 - 0.6 * t)
                stalk = arc(line[k], d, size * 0.9, [0, -0.4, 0], 4)
                for m, w in ((1, -1), (1, 1), (2, -1), (2, 1), (3, -1), (3, 1), (4, 0)):
                    c = tone(rng, 0.16, 0.06, base=BASES['worm']) * ((0.95, 0.74, 0.5, 1) if dry else (1, 1, 1, 1))
                    leaf(bag, 'worm', stalk[m], unit(d + np.array([-d[1], d[0], 0]) * w * 0.9), [0, 0.6, 0.8], size * 0.5, 'lance', 1.3, fold=0.2, droop=rng.uniform(0, 0.9), nu=1, nv=3, tint=c)
            for j in range(26):
                t = 0.66 + 0.34 * rng.random()
                p = line[min(11, int(t * 12))] + [rng.normal(0, 0.028 * (1.4 - t)), rng.normal(0.02, 0.02), rng.normal(0, 0.02)]
                tube(bag, 'worm_seed', [p, p + [rng.normal(0, 0.004), 0.011, 0.002]], 0.0034, 0.002, 4, tint=grey(rng.uniform(0.7, 1.25), 0.5))
        return 'base'
    return build


# Real size of the pictures in metres: the width of centred cells, the height of the others.
REACH = {
    'fir_top': 1.5, 'fir_dead': 1.4, 'fir_br1': 1.62, 'fir_br2': 1.5, 'fir_side': 1.62, 'fir_far': 10.2, 'plum_twig1': 1.25, 'plum_twig2': 1.35,
    'nghien_far': 2.6, 'nghien_ros1': 1.0, 'nghien_ros2': 1.0, 'nghien_spr': 1.0, 'oak_ros': 0.8, 'hem_pad': 2.5, 'crag_pad': 1.9, 'hem_spray': 1.15,
    'crag_spr': 0.6, 'crag_ros1': 0.62, 'crag_ros2': 0.62, 'crag_top': 0.62, 'crag_far': 1.5,
    'corn1': 2.0, 'corn2': 2.0, 'corn_leaf1': 0.8, 'corn_leaf2': 0.8, 'corn_row': 1.98, 'stook': 1.86, 'sheaf': 1.86, 'mis1': 1.75, 'mis2': 1.75, 'mis_leaf': 1.1, 'mis_far': 2.2, 'plume1': 0.8, 'plume2': 0.78,
    'buck1': 0.62, 'buck2': 0.62, 'buck_top': 0.84, 'buck_far': 0.62, 'hang1': 0.72, 'hang2': 0.72, 'frond': 0.5, 'drift1': 0.44, 'drift2': 0.44, 'tuft1': 0.56, 'tuft2': 0.56, 'worm1': 0.8, 'worm2': 0.8,
}

SMALL = dict(outline='obovate', width=1.1, droop=(0.0, 0.5), fold=0.3, yellow=0.04, brown=0.015, petiole=0.06, nu=1, nv=4)
BROAD = dict(outline='heart', width=0.78, droop=(0.2, 0.7), fold=0.25, yellow=0.03, brown=0.01, petiole=0.2, nu=1, nv=6, notch=0.12)

CELLS = {
    'fir_br1': fir_branch(1.55, 0.62, 12),
    'fir_br2': fir_branch(1.42, 0.54, 10, brown=0.22, lean=0.12),
    'fir_side': fir_side(1.55, 0.42),
    'fir_top': fir_top,
    'fir_dead': fir_dead,
    'fir_far': fir_far,
    'hem_spray': hemlock_spray(1.1),
    'hem_pad': pads(2.4, 0.95, hemlock_tuft, [(0.0, 0.16, 0.36, 0.26), (-0.27, -0.06, 0.2, 0.2), (0.26, -0.04, 0.22, 0.2)], 'twig_red', 0.75),
    'crag_pad': pads(1.82, 0.72, leaf_tuft('crag_dark', 0.05), [(0.02, 0.14, 0.36, 0.3), (-0.27, -0.08, 0.2, 0.22), (0.27, -0.05, 0.2, 0.22)], 'twig_dark', 3.2, 0.1),
    'plum_twig1': plum_twig(1.2, 0.2),
    'plum_twig2': plum_twig(1.3, 0.045, seed_lean=-0.12),
    'nghien_ros1': bush_rosette('nghien', 19, 8, 0.122, 0.42, behind=12, **BROAD),
    'nghien_ros2': bush_rosette('nghien', 16, 9, 0.13, 0.42, behind=12, **BROAD),
    'nghien_spr': spray('nghien', 0.92, 20, 7, 0.12, **BROAD),
    'nghien_far': bough('nghien', 0.15, 8, tips=105, radius=1.08, **{k: v for k, v in BROAD.items() if k not in ('nu', 'nv')}),
    'oak_ros': bush_rosette('oak', 13, 9, 0.115, 0.31, behind=9, outline='elliptic', width=0.95, droop=(0.1, 0.6), fold=0.3, yellow=0.08, brown=0.03, petiole=0.1, nu=1, nv=5),
    'crag_spr': spray('crag', 0.57, 19, 9, 0.052, **SMALL),
    'crag_ros1': bush_rosette('crag', 34, 9, 0.05, 0.25, behind=16, **SMALL),
    'crag_ros2': bush_rosette('crag', 30, 9, 0.052, 0.25, behind=14, accent='crag_red', accents=5, **SMALL),
    'crag_top': bush_rosette('crag_dark', 34, 9, 0.05, 0.25, behind=16, **SMALL),
    'crag_far': bough('crag', 0.062, 8, tips=170, radius=0.62, squash=0.74, **{k: v for k, v in SMALL.items() if k not in ('nu', 'nv')}),
    'corn1': corn(0.05),
    'corn2': corn(-0.12, 8, 1.7),
    'corn_leaf1': corn_leaf(0.1, 0.5, 'corn'),
    'corn_leaf2': corn_leaf(0.15, 0.7, 'corn_old'),
    'corn_row': corn_row,
    'stook': stook,
    'sheaf': sheaf,
    'buck1': buckwheat(0.58, 5, 0.6),
    'buck2': buckwheat(0.54, 4, 0.56),
    'buck_top': buck_top(0.38),
    'buck_far': buck_far,
    'mis1': miscanthus(1.55, 190, 0.86),
    'mis2': miscanthus(1.45, 160, 0.8, dry=0.7),
    'mis_leaf': lambda bag, rng: (leaf(bag, 'mis', [0, 0, 0], [0, 1, 0], [0, 0, 1], 1.05, 'blade', 2.4, fold=0.3, droop=0, nu=2, nv=30, tint=(1, 1, 1, 0.2)), 'base')[1],
    'mis_far': mis_far,
    'plume1': plume(0.5, 0.75),
    'plume2': plume(0.46, 0.35),
    'tuft1': tuft(0.44, 92, 0.62, 0.78, culms=9),
    'tuft2': tuft(0.4, 92, 0.62, 0.5, culms=5),
    'drift1': drift(2.4, 0.42, 9, 0.85),
    'drift2': drift(2.4, 0.4, 8, 0.6),
    'hang1': hanging(0.52, 95, 3, 0.55),
    'hang2': hanging(0.46, 66, 8, 0.35),
    'frond': frond,
    'worm1': wormwood(6, 0.76),
    'worm2': wormwood(4, 0.72),
}
