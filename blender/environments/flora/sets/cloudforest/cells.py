"""Leaf atlases of the cloud forest at 2000 m: mossy oaks, rhododendron and wild peach ('oak'); hemlock, Fokienia, bamboo, sedge and wet walls ('ridge')."""
import math

import numpy as np

from cellkit import BASES, COMMON_SKINS, tone, whorl
from leafkit import Bag, arc, blade_skin, frame, leaf, pinnate_skin, rot, smooth, stem_skin, tube, unit, TAU

# The skins below are the real colours: pack_atlas.py takes out what the game's leaf shader puts on top.
TRUE_COLOUR = True

# Place of each cell in units of 128 px: column, row, columns, rows; row 0 is the top of the picture.
LAYOUT = {
    'oak': {
        'bark_moss': (0, 0, 2, 4), 'bark_limb': (2, 0, 1, 4), 'bark_dq': (3, 0, 1, 4), 'bark_dao': (4, 0, 1, 4),
        'beard1': (5, 0, 3, 4), 'beard2': (8, 0, 3, 4), 'usnea': (11, 0, 2, 4), 'epi': (13, 0, 3, 4),
        'oak_spr1': (0, 4, 4, 4), 'oak_spr2': (4, 4, 4, 4), 'oak_top1': (8, 4, 4, 4), 'oak_top2': (12, 4, 4, 4),
        'oak_pad1': (0, 8, 6, 4), 'oak_pad2': (6, 8, 6, 4), 'mat1': (12, 8, 4, 2), 'mat2': (12, 10, 4, 2),
        'dq_ros1': (0, 12, 3, 3), 'dq_ros2': (3, 12, 3, 3), 'dq_spr': (6, 12, 3, 3), 'dq_far': (9, 12, 3, 3), 'dao_spr': (12, 12, 4, 4),
        'fringe1': (0, 15, 6, 1), 'fringe2': (6, 15, 6, 1),
    },
    'ridge': {
        'bark_tsuga': (0, 0, 2, 4), 'bark_pomu': (2, 0, 2, 4), 'bark_dead': (4, 0, 1, 4), 'bark_twig': (5, 0, 1, 4),
        'tsu_spr1': (6, 0, 3, 4), 'tsu_spr2': (9, 0, 3, 4), 'pom_spr': (12, 0, 4, 4),
        'tsu_pad1': (0, 4, 6, 2), 'tsu_pad2': (0, 6, 6, 2), 'tsu_top': (6, 4, 4, 4), 'pom_pad': (10, 4, 3, 4), 'twig_grey': (13, 4, 3, 3),
        'truc_far': (0, 8, 4, 6), 'truc_spr1': (4, 8, 3, 3), 'truc_spr2': (7, 8, 3, 3), 'truc_spr3': (10, 8, 3, 3), 'pelt': (13, 8, 2, 3), 'bark_cane': (15, 7, 1, 4),
        'low1': (4, 11, 4, 3), 'low2': (8, 11, 4, 3), 'low_far': (12, 11, 4, 3),
        'sedge1': (0, 14, 4, 2), 'sedge2': (4, 14, 4, 2), 'drip1': (8, 14, 4, 2), 'drip2': (12, 14, 4, 2),
    },
}


def dull(skin, through):
    """Thick leaves: only this share of a broad leaf's light comes through."""
    skin.trans = skin.trans * through
    return skin


SKINS = {
    **COMMON_SKINS,
    'oak': lambda: dull(pinnate_skin('cf_oak', '#3F5130', '#66753F', '#7A8058', pairs=11, slope=0.45, gloss=0.3, shape=(256, 96), young='#56673A', mottle=0.35), 0.55),
    'oak_new': lambda: dull(pinnate_skin('cf_oak_new', '#8A5438', '#A97E54', '#94704E', pairs=11, slope=0.45, gloss=0.3, shape=(256, 96), young='#7E7440'), 0.8),
    'dq': lambda: dull(pinnate_skin('cf_dq', '#44542F', '#7C8450', '#7E6040', pairs=8, slope=0.4, gloss=0.34, shape=(256, 96), midrib=0.06, young='#5F6B38', mottle=0.3), 0.4),
    'dq_petal': lambda: pinnate_skin('cf_dq_petal', '#A3232F', '#C24A4E', '#9A2430', pairs=5, gloss=0.5, shape=(128, 128), vein_strength=0.25, mottle=0.25),
    'dao_petal': lambda: pinnate_skin('cf_dao_petal', '#E7B7BF', '#D78C9C', '#EBC6CB', pairs=5, gloss=0.6, shape=(128, 128), vein_strength=0.35, mottle=0.2),
    'dao_bud': lambda: pinnate_skin('cf_dao_bud', '#C6566E', '#A33E56', '#C6566E', pairs=4, gloss=0.6, shape=(64, 64), vein_strength=0.2),
    'dao_leaf': lambda: dull(pinnate_skin('cf_dao_leaf', '#7D7A40', '#97935A', '#8C8A58', pairs=9, gloss=0.4, shape=(256, 96), young='#8A5A3C'), 0.8),
    'moss': lambda: dull(blade_skin('cf_moss', '#66722F', '#848C46', '#66722F', shape=(256, 32), gloss=0.72, tip='#98A052', tip_amount=0.6, streaks=0.4), 0.8),
    'moss_dark': lambda: dull(blade_skin('cf_moss_dark', '#3E4A24', '#4E5A2C', '#3E4A24', shape=(256, 32), gloss=0.8, tip='#5E6A34', tip_amount=0.4, streaks=0.4), 0.4),
    'moss_old': lambda: dull(blade_skin('cf_moss_old', '#7A6C38', '#8E8048', '#7A6C38', shape=(256, 32), gloss=0.8, tip='#94824A', tip_amount=0.6, streaks=0.4), 0.6),
    'usnea': lambda: dull(blade_skin('cf_usnea', '#A3A584', '#B5B696', '#A3A584', shape=(256, 32), gloss=0.8, tip='#BDBE9E', tip_amount=0.5, streaks=0.25), 0.7),
    'twig': lambda: stem_skin('cf_twig', '#5E5646', '#2E2A20'),
    'twig_red': lambda: stem_skin('cf_twig_red', '#7C5442', '#40281F'),
    'twig_lichen': lambda: stem_skin('cf_twig_lichen', '#8E8A78', '#483C32'),
    'twig_grey': lambda: stem_skin('cf_twig_grey', '#A09A8E', '#544E46'),
    'tsuga': lambda: dull(blade_skin('cf_tsuga', '#37472F', '#5C6A50', '#7C8A78', shape=(256, 32), gloss=0.32, tip='#55663C', tip_amount=0.4, streaks=0.3), 0.35),
    'tsuga_new': lambda: dull(blade_skin('cf_tsuga_new', '#5F7038', '#77874C', '#7C8A6A', shape=(256, 32), gloss=0.32, tip='#77874C', tip_amount=0.4, streaks=0.3), 0.45),
    'pomu': lambda: dull(blade_skin('cf_pomu', '#465C44', '#667A60', '#8A9A90', shape=(256, 32), gloss=0.42, tip='#5C7050', tip_amount=0.4, streaks=0.3), 0.4),
    'truc': lambda: dull(blade_skin('cf_truc', '#646C3C', '#868B56', '#7C815C', gloss=0.42, tip='#A8995A', tip_amount=0.55, streaks=0.35), 0.75),
    'truc_dry': lambda: dull(blade_skin('cf_truc_dry', '#AD9A64', '#C2B07C', '#AD9A64', gloss=0.7, tip='#97804E', tip_amount=0.5), 0.6),
    'cane': lambda: stem_skin('cf_cane', '#94945A', '#6A6438', gloss=0.45, trans=0.1),
    'low': lambda: dull(blade_skin('cf_low', '#69723F', '#8B9158', '#7F855C', gloss=0.42, tip='#B0A262', tip_amount=0.8, streaks=0.35), 0.75),
    'sedge': lambda: dull(blade_skin('cf_sedge', '#6B7238', '#8A8D4E', '#767C46', gloss=0.45, tip='#B39A5C', tip_amount=0.95, streaks=0.4), 0.7),
    'sedge_dry': lambda: dull(blade_skin('cf_sedge_dry', '#AB9254', '#BFA86C', '#AB9254', gloss=0.7, tip='#8E7242', tip_amount=0.6, streaks=0.4), 0.6),
    'fern': lambda: dull(pinnate_skin('cf_fern', '#546B32', '#78884A', '#71804E', pairs=8, slope=0.4, gloss=0.42, shape=(256, 96), midrib=0.09, young='#7A8C42'), 0.8),
    'strapfern': lambda: dull(blade_skin('cf_strapfern', '#4F6530', '#75853F', '#6E7D48', gloss=0.34, tip='#6E7A38', tip_amount=0.4, streaks=0.3), 0.7),
}

BASES.update({'oak': '#3F5130', 'oak_new': '#8A5438', 'dq': '#44542F', 'dao_leaf': '#7D7A40'})


# ------------------------------------------------------------------ shared shapes

def spread_out(rng, inside, box, apart, tries=4000):
    """Places in a shape that keep their distance. inside(x, y) -> bool, box: half width and half height."""
    got = []
    for _ in range(tries):
        q = rng.uniform(-1, 1, 2) * box
        if inside(*q) and all(np.hypot(*(q - g)) > apart * rng.uniform(0.85, 1.25) for g in got):
            got.append(q)
    return got


def paste(bag, sub, k=1.0):
    """Adds a finished piece, a little darker or lighter."""
    for v, f, uv, tint, mat, stem in zip(sub.v, sub.f, sub.uv, sub.tint, sub.mat, sub.stem):
        bag.add(v, f - f.min(), uv, tint * [k, k, k, 1], sub.skins[mat[0]], stem)


def leaves_of(sp, n, size, new=None, new_share=0.0, **kw):
    """A twig end with its leaves; some carry a flush of young ones."""
    def tuft(bag, p, axis, rng, shade=1.0, small=1.0):
        fresh = new is not None and rng.random() < new_share
        whorl(bag, sp, p, axis, n + int(rng.integers(-1, 2)), size * small * rng.uniform(0.86, 1.14), rng, shade=shade * rng.uniform(0.86, 1.14), **kw)
        if fresh:
            whorl(bag, new, np.asarray(p) + unit(axis) * 0.03, axis, 6, size * 0.72 * small, rng, shade=shade * 1.05, **{**kw, 'inner': 0.15, 'outer': 1.0, 'yellow': 0, 'brown': 0})
    return tuft


def crooked(rng, a, b, n=6, wander=0.05):
    """A twig from a to b that changes its mind on the way."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = np.linspace(0, 1, n + 1)[:, None]
    ln = np.linalg.norm(b - a)
    w = np.cumsum(rng.normal(0, wander * ln, (n + 1, 3)), 0)
    w = w - w[:1] - (w[-1:] - w[:1]) * t
    return a + (b - a) * t + w + np.array([0, -0.08 * ln, 0]) * np.sin(t * math.pi)


def spray(height, width, tuft, apart, skin='twig', lean=0.0, stem=0.012, flat=0.0):
    """A bough from the side: crooked wood inside, leaves only at the ends, the sky between them."""
    def build(bag, rng):
        def shape(x, y):
            f = (y + 0.5 * height) / height
            return 0.24 < f and abs(x - lean * f) < width * 0.5 * (0.6 + 0.4 * math.sin(math.pi * min(1, f * 0.95))) * (1.02 - max(0, f - 0.7) * 2.4)
        spots = sorted(spread_out(rng, shape, np.array([width * 0.5, height * 0.5]), apart), key=lambda q: q[1])
        main = crooked(rng, [0, 0, 0], [lean * 0.7, height * 0.82, 0.05], 12, 0.035)
        tube(bag, skin, main, stem, stem * 0.4, 5)
        for x, y in spots:
            z = rng.uniform(-0.15, 0.15)
            p = np.array([x, y + 0.5 * height, z])
            k = int(np.clip((p[1] / height - 0.16 - 0.5 * abs(x) / width) * 13, 1, 11))
            tube(bag, skin, crooked(rng, main[k], p, 5, 0.06), stem * 0.5, stem * 0.3, 4)
            axis = unit((p - main[k]) * [1, 1 - flat, 1] + [0, 0.22 + flat * 0.25, 0.14])
            tuft(bag, p, axis, rng, 0.78 + 0.34 * smooth(0.2, 1.0, p[1] / height))
        return 'base'
    return build


def top(radius, tuft, apart, skin='twig', deep=0.45, lift=0.3):
    """Ends of a bough seen from outside: tufts side by side, darker ones deeper down, holes between them."""
    def build(bag, rng):
        turn = rng.uniform(0, TAU)

        def shape(x, y, k=1.0):
            a = math.atan2(y, x)
            return math.hypot(x, y) < radius * k * (0.83 + 0.14 * math.cos(3 * a + turn) + 0.11 * math.cos(5 * a + 2 * turn))
        box = np.array([radius, radius]) * 1.1
        for depth, k, dark, gap in ((-0.3, 0.86, deep, 1.35), (0.0, 1.0, 0.94, 1.0)):
            for x, y in spread_out(rng, lambda x, y: shape(x, y, k), box, apart * gap):
                r = math.hypot(x, y) / radius
                p = np.array([x, y, depth + lift * (1 - r * r) + rng.normal(0, 0.04)])
                tube(bag, skin, crooked(rng, [x * 0.5, y * 0.5, depth - 0.22], p, 4), 0.007, 0.004, 4, tint=(0.6, 0.6, 0.6, 0.3))
                tuft(bag, p, unit([x / radius * 0.8 + rng.normal(0, 0.16), y / radius * 0.8 + rng.normal(0, 0.16), 0.85]), rng, dark * (0.9 + 0.24 * (1 - r)))
        return 'centre'
    return build


def pad(width, height, tuft, apart, lobes=3, skin='twig', holes=0.0, hang=None):
    """A layer of foliage at the end of a limb from the side: uneven domes above, bare crooked wood below. For the middle and far levels."""
    def build(bag, rng):
        foot = np.array([rng.normal(0, 0.1), -height * 0.47, 0])
        domes = []
        for i in range(lobes):
            x = ((i + 0.5) / lobes - 0.5) * width * 0.68 + rng.normal(0, 0.05)
            high = 1 - abs(x) / (width * 0.75)
            domes.append((x, height * (0.16 * high - 0.1 + rng.uniform(-0.08, 0.08)), width * rng.uniform(0.18, 0.25) * (0.75 + 0.5 * high), height * rng.uniform(0.28, 0.4) * (0.6 + 0.55 * high)))
        wood = []
        for cx, cy, rx, ry in domes:
            line = crooked(rng, foot, [cx, cy - ry * 0.2, 0], 9, 0.05)
            wood.append(line)
            tube(bag, skin, line, 0.024, 0.009, 5, tint=(0.75, 0.75, 0.75, 0.2))
        nodes = np.concatenate([w[3:] for w in wood])

        def shape(x, y, k=1.0):
            return any(((x - cx) / (rx * k)) ** 2 + ((y - cy) / (ry * k if y > cy else ry * 0.44 * k)) ** 2 < 1 for cx, cy, rx, ry in domes)
        box = np.array([width, height]) * 0.5
        lowest, highest = -0.28 * height, 0.42 * height
        for depth, k, dark, gap in ((-0.35, 0.93, 0.42, 1.25), (0.0, 1.0, 0.92, 1.0)):
            for x, y in sorted(spread_out(rng, lambda x, y: shape(x, y, k), box, apart * gap), key=lambda q: q[1]):
                f = float(smooth(lowest, highest, y))
                if f < 0.5 and rng.random() < holes:
                    continue
                axis = unit([x / width * 1.6 + rng.normal(0, 0.3), 0.4 + 0.6 * f + rng.normal(0, 0.2), rng.uniform(0.1, 0.8)])
                p = np.array([x, y, depth + rng.normal(0, 0.08)])
                below = nodes[nodes[:, 1] < y + 0.1] if (nodes[:, 1] < y + 0.1).any() else nodes
                root = below[np.argmin(np.linalg.norm((below - p) * [1, 0.7, 0.5], axis=1))]
                tube(bag, skin, crooked(rng, root, p - axis * 0.03, 5), 0.008, 0.004, 4, tint=(0.55, 0.55, 0.55, 0.2))
                tuft(bag, p, axis, rng, dark * (0.7 + 0.46 * f))
        if hang:
            for _ in range(hang):
                q = nodes[int(rng.integers(len(nodes)))]
                strand(bag, rng, q, rng.uniform(0.2, 0.55), 0.05, shade=0.8, step=0.03, coarse=2.0)
        return 'centre'
    return build


# ------------------------------------------------------------------ moss and lichen

def strand(bag, rng, p, length, width, sk='moss', shade=1.0, step=0.014, sway=0.05, coarse=1.0):
    """One hanging strand: a thread with short side shoots, densest in the middle, thin at the end."""
    n = max(4, int(length / step))
    line = arc(p, [rng.normal(0, 0.12), -1, rng.normal(0, 0.1)], length, [rng.normal(0, 0.1), -0.3, 0], 12, sway, rng)
    k = shade * rng.uniform(0.72, 1.28)
    warm = rng.uniform(0.95, 1.12)
    tube(bag, 'twig_green', line, 0.0016 * coarse, 0.0008 * coarse, 3, tint=(k, k, k * 0.9, 0.3))
    for i in range(n):
        t = (i + rng.random()) / n
        q = line[min(11, int(t * 12))]
        q = q + (line[min(12, int(t * 12) + 1)] - q) * (t * 12 % 1)
        sgn = -1 if i % 2 else 1
        env = (0.55 + 0.45 * math.sin(math.pi * min(1, t * 1.3))) * (1 - 0.6 * t)
        c = k * rng.uniform(0.75, 1.25)
        leaf(bag, sk, q, unit([sgn * rng.uniform(0.35, 1.0), -rng.uniform(0.5, 1.1), rng.normal(0, 0.4)]), [0, 0.3, 1], width * env * rng.uniform(0.7, 1.3), 'blade', 4.2 * coarse ** 0.5, fold=0.1, droop=rng.uniform(0.2, 0.9), nu=1, nv=2,
             tint=(c * warm, c, c * 0.9, 0.2))


def tufts(bag, rng, p, normal, r, sk, shade, n=9):
    """One shoot of a moss cushion seen from outside: a little star."""
    normal = unit(normal)
    a, _, b = frame(normal, [0.31, 0.2, 0.93] if abs(normal[2]) < 0.9 else [0.2, 0.97, 0.1])
    turn = rng.uniform(0, TAU)
    for i in range(n):
        az = turn + i * 2.39996
        inc = 0.35 + 1.0 * (i + 0.5) / n
        d = normal * math.cos(inc) + (a * math.cos(az) + b * math.sin(az)) * math.sin(inc)
        c = shade * rng.uniform(0.75, 1.25)
        leaf(bag, sk, p, d, normal, r * rng.uniform(0.8, 1.25), 'blade', 6.5, fold=0.25, droop=rng.uniform(0.2, 0.8), nu=1, nv=2, tint=(c, c, c * 0.94, 0.2))


def beard(width, height, strands, thick, sk='moss', dense=0.35):
    """Moss that hangs from a limb: a ragged curtain of strands, in groups, each group with its own length."""
    def build(bag, rng):
        groups = [(rng.uniform(-0.42, 0.42) * width, rng.uniform(0.5, 1.0)) for _ in range(5)]
        groups[0] = (rng.uniform(-0.1, 0.1) * width, 1.0)
        for i in range(strands):
            cx, ln = groups[int(rng.integers(len(groups)))]
            x = np.clip(cx + rng.normal(0, 0.1) * width, -0.45 * width, 0.45 * width)
            q = rng.random()
            old = rng.random() < 0.2
            strand(bag, rng, [x, rng.uniform(-0.02, 0.0), rng.uniform(-0.05, 0.05)], height * 0.95 * ln * (0.35 + 0.65 * q), thick, ('moss_old' if old else sk), shade=0.62 + 0.5 * q)
        # The fringe is closed where it leaves the limb.
        for i in range(int(strands * dense * 6)):
            x = rng.uniform(-0.45, 0.45) * width
            tufts(bag, rng, [x, -abs(rng.normal(0, 0.05)) * height, rng.uniform(0.02, 0.09)], [rng.normal(0, 0.3), -0.2, 1], 0.045, sk, rng.uniform(0.6, 1.1), 7)
        return 'top'
    return build


def usnea(width, height, strands):
    """Old man's beard: pale threads that fork and tangle, hanging nearly straight, with short stiff hairs."""
    def build(bag, rng):
        def thread(p, d, ln, w, k, depth):
            n = max(5, int(ln / 0.05))
            line = arc(p, d, ln, [rng.normal(0, 0.25), -1.2, 0], n, 0.16, rng)
            for j in range(n):
                q = line[j + 1] - line[j]
                leaf(bag, 'usnea', line[j], q, [0, 0, 1], np.linalg.norm(q) * 1.2, 'strap', w * (1.15 - 0.75 * j / n) / 0.003, nu=1, nv=1, tint=(k, k, k * 0.98, 0.3))
                if rng.random() < 0.5:
                    leaf(bag, 'usnea', line[j], [rng.choice([-1, 1]), -rng.uniform(0.2, 0.9), rng.normal(0, 0.4)], [0, 0, 1], rng.uniform(0.012, 0.03), 'blade', 3.0, nu=1, nv=2, tint=(k, k, k * 0.98, 0.3))
                if depth and rng.random() < 0.34:
                    thread(line[j], unit(q) + [rng.choice([-1, 1]) * rng.uniform(0.15, 0.45), 0, rng.normal(0, 0.2)], ln * rng.uniform(0.3, 0.62) * (1 - 0.4 * j / n), w * 0.8, k * rng.uniform(0.85, 1.15), depth - 1)
        for i in range(strands):
            x = np.clip(rng.normal(0, 0.13), -0.3, 0.3) * width
            thread([x, 0, rng.uniform(-0.03, 0.03)], [x / width * 0.7, -1, rng.normal(0, 0.15)], height * rng.uniform(0.35, 0.95) * (1 - 1.1 * abs(x) / width), 0.0034, rng.uniform(0.68, 1.15), 2)
        return 'top'
    return build


def moss_mat(width, height, hang=0.25):
    """A cushion that lies over a limb, a root or a stone, seen from the side: humps above, a ragged fringe below."""
    def build(bag, rng):
        ph = rng.uniform(0, TAU, 4)

        def edge(x):
            t = 2 * x / width
            return max(0.0, 1 - abs(t) ** 3.0)
        high = lambda x: height * (0.36 * edge(x) * (0.72 + 0.2 * math.sin(9 * x / width * 2 + ph[0]) + 0.14 * math.sin(17 * x / width * 2 + ph[1])))
        low = lambda x: -height * 0.3 * edge(x) * (0.7 + 0.25 * math.sin(7 * x / width * 2 + ph[2]))
        lump = lambda x, y: 0.07 * (math.sin(x * 13 + ph[0]) * math.cos(y * 15 + ph[1]) + 0.6 * math.sin(x * 23 - y * 19 + ph[2]))
        for i in range(260):
            x = rng.uniform(-0.49, 0.49) * width
            y = rng.uniform(low(x), high(x)) * 0.92
            tufts(bag, rng, [x, y, -0.06], [0, 0.2, 1], 0.075, 'moss_dark', 0.7, 7)
        for i in range(1500):
            x = rng.uniform(-0.5, 0.5) * width
            y = rng.uniform(low(x), high(x))
            h = lump(x, y)
            gx, gy = (lump(x + 0.02, y) - h) / 0.02, (lump(x, y + 0.02) - h) / 0.02
            up = (y - low(x)) / max(1e-3, high(x) - low(x))
            tufts(bag, rng, [x, y, h + 0.05 * math.sin(math.pi * up)], [-gx * 0.8, -gy * 0.8 + 1.1 * (up - 0.35), 1], rng.uniform(0.022, 0.036), 'moss_old' if rng.random() < 0.1 else 'moss', (0.72 + 0.42 * up) * (0.78 + 4.0 * max(-0.06, min(0.07, h))), 8)
        for i in range(int(90 * width)):
            x = rng.uniform(-0.46, 0.46) * width
            strand(bag, rng, [x, low(x) * rng.uniform(0.5, 0.95), 0.05], height * hang * rng.uniform(0.3, 1.2), 0.028, shade=0.7)
        return 'centre'
    return build


def fringe(width, height, n=150):
    """The underside of a limb: short moss in tongues, a longer strand here and there."""
    def build(bag, rng):
        ph = rng.uniform(0, TAU, 3)
        for i in range(n):
            x = rng.uniform(-0.49, 0.49) * width
            k = 0.45 + 0.3 * math.sin(x * 7 + ph[0]) + 0.2 * math.sin(x * 16 + ph[1])
            strand(bag, rng, [x, 0, rng.uniform(-0.03, 0.05)], height * np.clip(k * rng.uniform(0.6, 1.25), 0.15, 0.95), 0.04, 'moss_old' if rng.random() < 0.15 else 'moss', shade=0.6 + 0.4 * rng.random(), step=0.012)
        for i in range(int(width * 260)):
            tufts(bag, rng, [rng.uniform(-0.49, 0.49) * width, -abs(rng.normal(0, 0.12)) * height, rng.uniform(0.02, 0.07)], [rng.normal(0, 0.3), 0.3, 1], 0.035, 'moss', rng.uniform(0.65, 1.1), 7)
        return 'top'
    return build


# ------------------------------------------------------------------ ferns

def frond(length, pairs, pinna, rng, bend=0.5, side=0.0, sk='fern'):
    """A lobed fern frond that arches over, growing up from the origin and bending towards the viewer or away."""
    sub = Bag()
    line = arc([0, 0, 0], [0, 1, 0.1], length, [side, -bend, 0.25], 16, 0.01, rng)
    tube(sub, 'rachis_brown', line, 0.0032, 0.0012, 4)
    for i in range(pairs):
        t = 0.14 + 0.86 * i / (pairs - 1)
        k = min(15, int(t * 16))
        p, d = line[k] + (line[k + 1] - line[k]) * (t * 16 - k), unit(line[k + 1] - line[k])
        out = np.cross(d, [0, 0, 1])
        env = max(0.08, math.sin(math.pi * min(1, 0.16 + 0.84 * t)) ** 0.7)
        c = rng.uniform(0.82, 1.18)
        for sgn in (-1, 1):
            leaf(sub, sk, p, unit(out * sgn + d * (0.25 + 0.5 * t) + [0, -0.1, rng.normal(0, 0.1)]), [0, 0.1, 1], pinna * env * rng.uniform(0.9, 1.08), 'pinna', 1.55, fold=0.12, droop=rng.uniform(0.1, 0.6), crenate=0.5, teeth=6, nu=1, nv=9, tint=(c, c, c, 0))
    return sub


def epiphytes(bag, rng):
    """What sits in a fork: a clot of moss and roots, lobed fronds and long straps arching out of it, strands below."""
    for i in range(320):
        a, r = rng.uniform(0, TAU), 0.13 * math.sqrt(rng.random())
        p = np.array([math.cos(a) * r * 1.35, math.sin(a) * r * 0.9 - 0.02, 0.06 - r * 0.35])
        tufts(bag, rng, p, [p[0] * 5, p[1] * 5 + 0.3, 1], 0.036, 'moss', rng.uniform(0.6, 1.05), 7)
    for i in range(15):
        a = (i / 14 - 0.5) * 3.9 + rng.normal(0, 0.12)
        behind = i % 3 == 0
        sub = frond(rng.uniform(0.34, 0.5), 15, 0.085, rng, bend=rng.uniform(0.35, 1.0), side=0.0)
        sub.transform(rot([0, 0, 1], -a) @ rot([1, 0, 0], rng.uniform(-0.1, 0.6)), (math.sin(a) * 0.04, 0.02 + math.cos(a) * 0.03, -0.05 if behind else 0.05 + 0.012 * i))
        paste(bag, sub, 0.66 if behind else rng.uniform(0.86, 1.12))
    for i in range(22):
        a = rng.uniform(-1.9, 1.9)
        c = rng.uniform(0.75, 1.2)
        leaf(bag, 'strapfern', [math.sin(a) * 0.04, 0.03, 0.07], unit([math.sin(a), math.cos(a) + 0.3, rng.uniform(-0.1, 0.5)]), [0, 0.3, 1], rng.uniform(0.24, 0.46), 'blade', 3.0, fold=0.2, droop=rng.uniform(1.0, 2.6), nu=1, nv=10, tint=(c, c, c, 0))
    for i in range(16):
        strand(bag, rng, [rng.uniform(-0.15, 0.15), -0.08, 0.05], rng.uniform(0.12, 0.42), 0.04, shade=0.8)
    return 'centre'


def dripping(width, height, ferns, seed=0.0):
    """The lip of a wet wall: a pad of moss, ferns that hang from it, water-combed strands between them."""
    def build(bag, rng):
        ph = rng.uniform(0, TAU, 3)
        reach = lambda x: 0.5 + 0.24 * math.sin(6 * x + ph[0]) + 0.14 * math.sin(13 * x + ph[1])
        for i in range(int(150 * width)):
            x = rng.uniform(-0.48, 0.48) * width
            strand(bag, rng, [x, -0.02, rng.uniform(-0.03, 0.02)], height * np.clip(reach(x) * rng.uniform(0.5, 1.15), 0.1, 0.95), 0.045, 'moss_dark' if rng.random() < 0.35 else 'moss', shade=rng.uniform(0.6, 1.0))
        for i in range(int(760 * width)):
            x = rng.uniform(-0.49, 0.49) * width
            y = -abs(rng.normal(0, 0.2)) * height * reach(x) * 1.6
            tufts(bag, rng, [x, max(y, -height * 0.8), 0.05 + 0.03 * rng.random()], [rng.normal(0, 0.3), 0.4, 1], rng.uniform(0.026, 0.044), 'moss', rng.uniform(0.62, 1.12), 8)
        for i in range(ferns):
            x = ((i + rng.uniform(0.2, 0.8)) / ferns - 0.5) * width * 0.86
            for j in range(3):
                sub = frond(rng.uniform(0.3, 0.5) * height / 0.72, 15, 0.075, rng, bend=0.25)
                sub.transform(rot([0, 0, 1], math.pi - rng.normal(0, 0.55)) @ rot([1, 0, 0], rng.uniform(-0.5, 0.0)), (x, -height * rng.uniform(0.02, 0.28), 0.09 + 0.01 * j))
                paste(bag, sub, rng.uniform(0.75, 1.15))
        return 'top'
    return build


# ------------------------------------------------------------------ rhododendron, peach

DQ = dict(outline='elliptic', width=1.05, fold=0.22, droop=(0.2, 0.9), yellow=0.02, brown=0.01, petiole=0.1, nu=1, nv=6, stem='twig_red', inner=0.5, outer=1.75)


def truss(bag, rng, p, axis, size):
    """A ball of bell flowers at the end of a twig."""
    axis = unit(axis)
    a, _, b = frame(axis, [0.31, 0.2, 0.93] if abs(axis[2]) < 0.9 else [0.2, 0.97, 0.1])
    for i in range(13):
        inc = 0.15 + 1.15 * math.sqrt((i + 0.3) / 13)
        az = i * 2.39996
        d = unit(axis * math.cos(inc) + (a * math.cos(az) + b * math.sin(az)) * math.sin(inc))
        q = np.asarray(p) + d * size * 0.35
        u, _, w = frame(d, [0.3, 0.9, 0.2])
        k = rng.uniform(0.75, 1.2)
        for j in range(5):
            z = j / 5 * TAU + i
            o = u * math.cos(z) + w * math.sin(z)
            leaf(bag, 'dq_petal', q, unit(d * 1.0 + o * 0.55), -o, size * 0.52, 'obovate', 1.7, fold=0.0, droop=-0.9, nu=1, nv=4, tint=(k, k, k, 0.1))
        tube(bag, 'stamen', [q, q + d * size * 0.5], size * 0.016, size * 0.02, 3)


def with_flowers(tuft, share, size=0.085):
    def build(bag, p, axis, rng, shade=1.0):
        tuft(bag, p, axis, rng, shade)
        if shade > 0.6 and rng.random() < share:
            truss(bag, rng, np.asarray(p) + unit(axis) * 0.02, axis, size)
    return build


def blossom(bag, rng, p, d, size):
    """Wild peach: five pale petals round a darker eye with long stamens."""
    a, _, b = frame(d, [0.2, 0.9, 0.3])
    turn = rng.uniform(0, TAU)
    k = rng.uniform(0.86, 1.1)
    for i in range(5):
        z = turn + i / 5 * TAU
        o = a * math.cos(z) + b * math.sin(z)
        leaf(bag, 'dao_petal', p, unit(o + d * 0.35), d, size * 0.56, 'obovate', 1.9, fold=0.1, droop=-0.3, nu=1, nv=4, tint=(k, k * rng.uniform(0.92, 1.0), k * 0.98, 0.05))
    leaf(bag, 'dao_bud', p + d * 0.001, unit(a + d * 0.2), d, size * 0.16, 'peltate', 1.0, nu=1, nv=3)
    leaf(bag, 'dao_bud', p + d * 0.001, unit(-a + d * 0.2), d, size * 0.16, 'peltate', 1.0, nu=1, nv=3)
    for i in range(5):
        tube(bag, 'stamen', [p, p + d * size * 0.24 + (a * rng.normal() + b * rng.normal()) * size * 0.09], size * 0.012, size * 0.02, 3)


def peach(bag, rng):
    """Branch of the wild peach before its leaves: straight new wood on crooked old wood, flowers close to it, some still in bud."""
    def grow(p, d, ln, r, depth):
        line = arc(p, d, ln, [rng.normal(0, 0.25), 0.22, rng.normal(0, 0.15)], 9, 0.07, rng)
        tube(bag, 'twig_lichen', line, r, r * 0.55, 5)
        for i in range(int(ln * (46 if depth < 2 else 16))):
            k = int(rng.integers(1, 10))
            q = line[k] + (line[k - 1] - line[k]) * rng.random()
            o = unit([rng.normal(), rng.normal(0.2, 0.8), rng.normal(0.35, 0.7)])
            q = q + o * 0.013
            x = rng.random()
            if x < 0.6:
                blossom(bag, rng, q, o, rng.uniform(0.046, 0.062))
            elif x < 0.86:
                for j in range(3):
                    leaf(bag, 'dao_bud' if j < 2 else 'dao_petal', q, unit(o + rng.normal(0, 0.15, 3)), [0, 0.3, 1], 0.019, 'elliptic', 2.0, fold=0.5, nu=1, nv=4)
            else:
                for j in range(3):
                    leaf(bag, 'dao_leaf', q, unit(o + rng.normal(0, 0.4, 3) + [0, 0.5, 0]), [0, 0.3, 1], rng.uniform(0.028, 0.05), 'lance', 1.0, fold=0.5, droop=0.3, nu=1, nv=4)
        if depth:
            for i in range(4 if depth > 1 else 3):
                k = 2 + int((i + rng.random()) * 7 / 4)
                sgn = -1 if i % 2 else 1
                grow(line[k], unit(unit(line[k + 1] - line[k]) + np.array([sgn * rng.uniform(0.55, 1.0), rng.uniform(0.0, 0.3), rng.normal(0, 0.3)])), ln * rng.uniform(0.5, 0.72), r * 0.55, depth - 1)
    grow(np.zeros(3), [0.03, 1, 0], 0.95, 0.012, 2)
    return 'base'


# ------------------------------------------------------------------ conifers

def flat_spray(length, half, needle, gap=0.05, new=0.25, droop=0.25, thick=1.0):
    """One bough of a hemlock seen from above: twigs left and right in one plane, needles in two flat rows, tips that nod."""
    def build(bag, rng):
        main = arc([0, 0, 0], [0.02, 1, 0.12], length, [rng.normal(0, 0.12), -0.02, -droop], 20, 0.018, rng)
        tube(bag, 'twig', main, 0.007, 0.002, 5)

        def row(line, size, shade, fresh):
            seg = np.linalg.norm(np.diff(line, axis=0), axis=1)
            total = seg.sum()
            n = max(4, int(total / 0.0085))
            s = np.concatenate([[0], np.cumsum(seg)])
            for i in range(n):
                q = total * (i + rng.random()) / n
                k = min(len(seg) - 1, int(np.searchsorted(s, q) - 1) if q > 0 else 0)
                p = line[k] + (line[k + 1] - line[k]) * ((q - s[k]) / seg[k])
                d = unit(line[k + 1] - line[k])
                o = np.cross(d, [0, 0, 1])
                sgn = -1 if i % 2 else 1
                c = shade * rng.uniform(0.76, 1.24)
                sk = 'tsuga_new' if q / total > 1 - fresh and rng.random() < 0.7 else 'tsuga'
                leaf(bag, sk, p, unit(o * sgn + d * rng.uniform(0.2, 0.7) + [0, 0, rng.normal(0.05, 0.2)]), [0, 0, 1], size * rng.uniform(0.7, 1.15) * (1 - 0.45 * (q / total) ** 3), 'blade', 5.0 * thick, fold=0.15, droop=0.2, nu=1, nv=2, tint=(c, c, c * 0.97, 0))
        n = int(length / gap)
        for i in range(n):
            t = 0.1 + 0.86 * i / (n - 1)
            k = min(19, int(t * 20))
            sgn = -1 if i % 2 else 1
            env = math.sin(math.pi * min(1.0, 0.2 + 0.8 * t)) ** 0.8 * (0.72 + 0.4 * rng.random())
            ln = max(0.05, half * env)
            d = unit(main[k + 1] - main[k])
            ang = sgn * (1.05 - 0.45 * t + rng.normal(0, 0.08))
            tw = arc(main[k], rot([0, 0, 1], -ang) @ d, ln, [0, 0.12, -droop * 1.6], 8, 0.03, rng)
            tube(bag, 'twig', tw, 0.0032, 0.0014, 3)
            shade = rng.uniform(0.78, 1.16)
            row(tw, needle, shade, new)
            m = int(ln / (gap * 1.25))
            for j in range(1, m):
                q = j / m
                kk = min(7, int(q * 8))
                dd = unit(tw[kk + 1] - tw[kk])
                t3 = arc(tw[kk], rot([0, 0, 1], (1 if j % 2 else -1) * 0.9) @ dd, ln * 0.42 * (1 - 0.7 * q) + 0.02, [0, 0.05, -droop], 4, 0.03, rng)
                row(t3, needle * 0.92, shade * rng.uniform(0.85, 1.12), new)
        row(main[8:], needle, 1.0, new)
        return 'base'
    return build


def plate_side(width, height, spray_, n=15, layers=2):
    """A plate of hemlock from the side: a level limb, sprays lying along it, their tips hanging over the edge."""
    def build(bag, rng):
        limb = arc([-width * 0.02, -height * 0.02, -0.1], [1, 0.12, 0], width * 0.44, [0, -0.32, 0], 8, 0.03, rng)
        limb2 = arc([-width * 0.02, -height * 0.02, -0.1], [-1, 0.2, 0], width * 0.44, [0, -0.36, 0], 8, 0.03, rng)
        for line in (limb, limb2):
            tube(bag, 'twig', line, 0.02, 0.006, 5, tint=(0.7, 0.7, 0.7, 0.2))
        for layer in range(layers):
            for i in range(n):
                f = (i + rng.uniform(0.2, 0.8)) / n * 2 - 1
                line = limb if f > 0 else limb2
                p = line[min(8, int(abs(f) * 8.5))] + [0, rng.uniform(-0.05, 0.12) * height * (1 - abs(f)) + 0.02 * layer, 0]
                sub = Bag()
                spray_(sub, rng)
                # Turned out of the picture, leaning over the edge of the plate.
                tilt = rng.uniform(1.25, 1.52)
                yaw = -math.copysign(1.1 * abs(f) ** 0.7, f) + rng.normal(0, 0.35)
                away = layer == 0
                m = rot([0, 0, 1], yaw * 0.9) @ rot([1, 0, 0], tilt if away else math.pi - tilt + 0.25)
                sub.transform(m, p, rng.uniform(0.42, 0.62) * (1 - 0.25 * abs(f)))
                paste(bag, sub, (0.62 if away else 1.0) * rng.uniform(0.85, 1.12))
        return 'centre'
    return build


def plate_top(radius, spray_, n=11):
    """The same plate from above: sprays round the limb like the fingers of a hand, gaps between them."""
    def build(bag, rng):
        for layer, (k, dark, z) in enumerate(((1.0, 0.55, -0.12), (0.94, 1.0, 0.0))):
            for i in range(n):
                a = (i + rng.uniform(-0.25, 0.25)) / n * TAU + 0.3 * layer
                r = radius * rng.uniform(0.05, 0.3)
                sub = Bag()
                spray_(sub, rng)
                sub.transform(rot([0, 0, 1], -a) @ rot([1, 0, 0], -0.25), (math.sin(a) * r, math.cos(a) * r, z + rng.normal(0, 0.03)), radius * k * rng.uniform(0.55, 0.78) / 1.28)
                paste(bag, sub, dark * rng.uniform(0.85, 1.15))
        return 'centre'
    return build


def scale_spray(length, half, droop=0.3, fine=1.0):
    """Fokienia: flat fans of scale leaves, divided three times, each division a flattened ribbon."""
    def build(bag, rng):
        def ribbon(line, w, shade):
            for a, b in zip(line[:-1], line[1:]):
                ln = np.linalg.norm(b - a)
                k = shade * rng.uniform(0.86, 1.14)
                leaf(bag, 'pomu', a, b - a, [0, 0, 1], ln * 1.35, 'leaflet', w / ln / 0.42, fold=0.12, nu=1, nv=3, tint=(k, k, k * 1.02, 0))

        def fan(p, d, ln, depth, shade):
            n = max(3, int(ln / ((0.021 if depth < 2 else 0.03) * fine)))
            line = arc(p, d, ln, [rng.normal(0, 0.1), 0.04, -droop * 0.6], n, 0.02, rng)
            ribbon(line, (0.0082 if depth == 0 else 0.0096) * fine, shade * (1.0 if depth == 0 else 0.86))
            if depth == 0:
                return
            step = {1: 1, 2: 1, 3: 2}[depth]
            for i in range(1, n, step):
                t = i / n
                sgn = -1 if (i // step) % 2 else 1
                dd = unit(line[i + 1] - line[i])
                sub = ln * (0.5 if depth > 1 else 0.36) * (1 - 0.72 * t) * rng.uniform(0.75, 1.15)
                if sub < 0.014:
                    continue
                fan(line[i], rot([0, 0, 1], -sgn * rng.uniform(0.6, 0.85)) @ dd, sub, depth - 1, shade * rng.uniform(0.86, 1.14))
        main = arc([0, 0, 0], [0.02, 1, 0.05], length, [rng.normal(0, 0.1), 0, -droop], 16, 0.02, rng)
        tube(bag, 'twig_red', main, 0.007, 0.002, 5)
        for i in range(2, 17):
            t = i / 16
            sgn = -1 if i % 2 else 1
            d = unit(main[i] - main[i - 1])
            env = half * math.sin(math.pi * min(1, 0.22 + 0.78 * t)) ** 0.75 * rng.uniform(0.8, 1.15) + 0.04
            fan(main[i], rot([0, 0, 1], -sgn * (0.95 - 0.5 * t)) @ d, env, 2, rng.uniform(0.8, 1.14))
        return 'base'
    return build


def cone_side(width, height, spray_, rows=5):
    """A piece of the slim crown of a Fokienia: sprays rising and nodding in loose tiers, dark between them."""
    def build(bag, rng):
        tube(bag, 'twig_red', [[0, -height * 0.48, -0.2], [0, height * 0.45, -0.2]], 0.03, 0.02, 5, tint=(0.4, 0.4, 0.4, 0.2))
        for layer, dark in ((0, 0.45), (1, 1.0)):
            for i in range(rows * 5):
                y = height * (-0.46 + 0.8 * ((i // 5 + rng.uniform(0.1, 0.9)) / rows))
                f = (i % 5 + rng.uniform(0.2, 0.8)) / 5 * 2 - 1
                w = width * 0.5 * (1.0 - 0.32 * abs(2 * y / height) ** 2)
                sub = Bag()
                spray_(sub, rng)
                sub.transform(rot([0, 0, 1], -f * 1.25 + rng.normal(0, 0.2)) @ rot([1, 0, 0], rng.uniform(-0.2, 0.9)), (f * w * 0.32, y, -0.12 + 0.2 * layer + rng.normal(0, 0.03)), rng.uniform(0.42, 0.62) * w / 0.75)
                paste(bag, sub, dark * rng.uniform(0.78, 1.15) * (0.82 + 0.3 * smooth(-0.5, 0.5, y / height)))
        return 'centre'
    return build


def bare_twig(height):
    """Dead branch: broken ends, no fine twigs left, lichen on it."""
    def build(bag, rng):
        def grow(p, d, ln, r, depth):
            line = arc(p, d, ln, [rng.normal(0, 0.45) - 0.5 * p[0], rng.uniform(-0.25, 0.3), rng.normal(0, 0.2)], 7, 0.14, rng)
            tube(bag, 'twig_grey', line, r, r * 0.45, 5, tint=(1, 1, 1, 0.4))
            if depth < 2 and rng.random() < 0.5:
                for _ in range(5):
                    q = line[int(rng.integers(2, 8))]
                    leaf(bag, 'usnea', q, unit([rng.normal(0, 0.25), -1, 0]), [0, 0, 1], rng.uniform(0.04, 0.13), 'blade', 2.6, droop=0.3, nu=1, nv=4, tint=(1, 1, 1, 0.3))
            if depth == 0:
                return
            for i in range(3):
                k = int(rng.integers(2, 7))
                dd = unit(line[k + 1] - line[k])
                grow(line[k], unit(dd + np.array([rng.choice([-1, 1]) * rng.uniform(0.5, 1.3), rng.uniform(-0.3, 0.4), rng.normal(0, 0.4)])), ln * rng.uniform(0.36, 0.64), r * 0.55, depth - 1)
        grow(np.zeros(3), [0.02, 1, 0], height * 0.74, 0.018, 3)
        return 'base'
    return build


# ------------------------------------------------------------------ bamboo and sedge

def bamboo_leaves(bag, rng, p, d, n, size, sk='truc', dry=0.08, wide=1.0, shade=1.0, hang=0.7):
    """Leaves at the end of a bamboo twig, spread like fingers and nodding."""
    d = unit(d)
    for i in range(n):
        f = (i / max(1, n - 1) - 0.5) * 2
        s = np.cross(d, [0, 0, 1]) * f * rng.uniform(0.5, 0.95)
        c = shade * rng.uniform(0.74, 1.26)
        skin = f'{"truc"}_dry' if rng.random() < dry else sk
        leaf(bag, skin, np.asarray(p) - d * 0.02 * (n - i) * 0.5, unit(d + s + [0, -hang * rng.uniform(0.2, 1.0), rng.normal(0.1, 0.3)]), [rng.normal(0, 0.4), 0.5, 1], size * rng.uniform(0.7, 1.15), 'lance', 0.62 * wide, fold=0.25, droop=rng.uniform(0.2, 1.1), twist=rng.normal(0, 0.4), nu=1, nv=7,
             tint=(c * rng.uniform(0.95, 1.1), c, c * 0.94, 0))


def cane_spray(length, side, clusters, dry=0.08):
    """The leafy end of a cane: twigs at every node, fine and drooping, leaves in hands of four or five."""
    def build(bag, rng):
        main = arc([0, 0, 0], [0, 1, 0], length * 0.94, [rng.normal(0, 0.1), 0, 0], 12, 0.012, rng)
        tube(bag, 'cane', main, 0.0062, 0.0018, 5)
        for i in range(clusters):
            t = 0.06 + 0.94 * i / (clusters - 1)
            k = min(11, int(t * 12))
            sgn = -1 if i % 2 else 1
            ln = side * (1 - 0.6 * t) * rng.uniform(0.6, 1.15)
            tw = arc(main[k], unit([sgn * rng.uniform(0.6, 1.0), rng.uniform(0.35, 0.9), rng.normal(0, 0.4)]), ln, [sgn * 0.2, -0.55, 0], 7, 0.04, rng)
            tube(bag, 'cane', tw, 0.002, 0.001, 3)
            for j in (3, 5, 7):
                if ln > 0.1 or j == 7:
                    bamboo_leaves(bag, rng, tw[j], tw[j] - tw[j - 1] + rng.normal(0, 0.02, 3), int(rng.integers(4, 7)), 0.155, wide=1.25, dry=dry, shade=rng.uniform(0.75, 1.15))
        bamboo_leaves(bag, rng, main[-1], [0, 1, 0], 5, 0.14, dry=dry)
        return 'base'
    return build


def bamboo_clump(bag, rng):
    """The whole clump for the far levels: canes of every height fanning out, bare below, plumes of small leaves that nod to all sides."""
    for i in range(30):
        f = np.clip(rng.normal(0, 0.45), -1, 1)
        behind = i < 13
        h = 4.75 * rng.uniform(0.55, 1.0) ** 0.6 * (1 - 0.3 * abs(f) ** 1.5)
        line = arc([f * 0.34 + rng.normal(0, 0.03), 0, -0.3 * behind], [f * 0.16 + rng.normal(0, 0.05), 1, 0], h * 1.03, [f * 0.55 + rng.normal(0, 0.12), -0.22 - 0.2 * abs(f), 0], 20, 0.012, rng)
        shade = 0.5 if behind else 1.0
        c = shade * rng.uniform(0.7, 1.2)
        tube(bag, 'cane', line, rng.uniform(0.011, 0.016), 0.003, 4, tint=(c, c, c, 0.2))
        low = int(rng.integers(6, 11))
        for j in range(low, 21):
            t = (j - low) / (20 - low)
            for sgn in (-1, 1):
                if rng.random() < 0.3:
                    continue
                ln = 0.42 * math.sin(math.pi * min(1, 0.14 + 0.9 * t)) ** 0.6 * rng.uniform(0.4, 1.25) + 0.05
                tw = arc(line[j], unit([sgn * 0.9, 0.5, rng.normal(0, 0.4)]), ln, [sgn * 0.1, -0.9, 0], 4, 0.06, rng)
                for k in (2, 4):
                    bamboo_leaves(bag, rng, tw[k], tw[k] - tw[k - 1], 4, 0.18, wide=1.4, shade=shade * rng.uniform(0.72, 1.2) * (0.72 + 0.4 * t))
    return 'base'


def dwarf(width, height, culms, comb=0.25, dry=0.14):
    """Dwarf bamboo: knee-high stems close together, each with a few broad leaves near its top, all combed one way by the wind."""
    def build(bag, rng):
        order = np.argsort(rng.random(culms))
        for i in range(culms):
            f = ((order[i] + rng.random()) / culms * 2 - 1)
            z = -0.25 + 0.5 * i / culms
            h = height * rng.uniform(0.62, 1.0) * (1 - 0.3 * abs(f) ** 3)
            lean = comb + f * 0.22 + rng.normal(0, 0.09)
            line = arc([f * width * 0.4 - comb * height * 0.35, 0, z * 0.3], [lean, 1, 0], h * 0.93, [comb * 0.8, -0.1, 0], 8, 0.02, rng)
            shade = 0.55 + 0.5 * i / culms
            tube(bag, 'cane', line, 0.0026, 0.0012, 3, tint=(shade, shade, shade * 0.9, 0.2))
            for j in range(3, 9):
                sgn = -1 if j % 2 else 1
                if rng.random() < 0.2:
                    continue
                d = unit(line[j] - line[j - 1]) + np.array([sgn * 0.7 + comb, 0.1, rng.normal(0, 0.3)])
                bamboo_leaves(bag, rng, line[j], d, 2 if j < 8 else 4, 0.125, 'low', dry, 1.5, shade * rng.uniform(0.8, 1.15) * (0.62 + 0.05 * j), 0.45)
        return 'base'
    return build


def fountain(height, blades, spread, dry, comb=0.0, heads=0):
    """Sedge: a dense foot, long narrow blades that rise together and pour over to all sides, last year's straw at the bottom."""
    def build(bag, rng):
        for i in range(blades):
            f = rng.normal(0, 0.5)
            old = rng.random() < dry
            a = f * 1.0 + comb * 0.5
            ln = height * rng.uniform(0.7, 1.35) * (0.8 if old else 1.0)
            k = rng.uniform(0.7, 1.28)
            d = unit([math.sin(a), math.cos(a) * (0.6 if old else 1.0), rng.normal(0.05, 0.3)])
            leaf(bag, 'sedge_dry' if old else 'sedge', [f * spread * 0.12, 0, rng.uniform(-0.04, 0.04)], d, [-math.sin(a) - np.sign(a) * 0.3, 0.6, 0.8], ln, 'blade', rng.uniform(1.0, 1.55), fold=0.3, droop=rng.uniform(1.0, 2.7), twist=rng.normal(0, 0.5), nu=1, nv=11,
                 tint=(k * rng.uniform(0.96, 1.1), k, k * 0.93, 0))
        for i in range(heads):
            a = rng.normal(comb * 0.4, 0.4)
            st = arc([0, 0, 0.03], [math.sin(a), math.cos(a), 0.1], height * rng.uniform(0.85, 1.1), [a * 0.8, -0.35, 0], 8, 0.02, rng)
            tube(bag, 'rachis', st, 0.0014, 0.0009, 3)
            for j in range(3):
                leaf(bag, 'hair', st[-1 - j], unit(st[-1] - st[-3] + rng.normal(0, 0.02, 3)), [0, 0, 1], 0.03, 'elliptic', 0.7, nu=1, nv=3, tint=(0.62, 0.48, 0.32, 0.5))
        return 'base'
    return build


# Real size of the pictures in metres: the width of centred cells, the height of the others.
REACH = {
    'beard1': 1.25, 'beard2': 0.78, 'usnea': 0.8, 'epi': 1.0, 'oak_spr1': 1.36, 'oak_spr2': 1.36, 'oak_top1': 1.3, 'oak_top2': 1.25, 'oak_pad1': 3.0, 'oak_pad2': 3.0, 'mat1': 1.3, 'mat2': 1.1,
    'dq_ros1': 0.72, 'dq_ros2': 0.72, 'dq_spr': 0.74, 'dq_far': 1.5, 'dao_spr': 1.3, 'fringe1': 0.36, 'fringe2': 0.36,
    'tsu_spr1': 1.36, 'tsu_spr2': 1.36, 'pom_spr': 1.05, 'tsu_pad1': 3.0, 'tsu_pad2': 3.0, 'tsu_top': 2.6, 'pom_pad': 1.65, 'twig_grey': 1.25,
    'truc_far': 4.9, 'truc_spr1': 1.25, 'truc_spr2': 1.25, 'truc_spr3': 1.0, 'low1': 0.8, 'low2': 0.8, 'low_far': 0.84, 'sedge1': 0.5, 'sedge2': 0.5, 'drip1': 0.75, 'drip2': 0.75,
}

LEAF = dict(outline='elliptic', width=0.92, fold=0.25, droop=(0.2, 0.95), yellow=0.025, brown=0.012, petiole=0.12, nu=1, nv=6, stem='twig', inner=0.35, outer=1.6)
oak = leaves_of('oak', 12, 0.148, 'oak_new', 0.06, **LEAF)
oak_young = leaves_of('oak', 12, 0.142, 'oak_new', 0.34, **LEAF)
oak_far = leaves_of('oak', 10, 0.18, 'oak_new', 0.05, **{**LEAF, 'nv': 5, 'width': 1.0})
dq = leaves_of('dq', 11, 0.096, **DQ)
dq_far = leaves_of('dq', 9, 0.105, **{**DQ, 'nv': 5, 'width': 1.2})
hemlock, hemlock2 = flat_spray(1.24, 0.46, 0.036, gap=0.05, thick=1.5), flat_spray(1.2, 0.42, 0.036, gap=0.048, new=0.45, droop=0.4, thick=1.5)
hemlock_rough = flat_spray(1.24, 0.46, 0.05, gap=0.082, thick=2.2)
fokienia = scale_spray(0.94, 0.42)
fokienia_rough = scale_spray(0.94, 0.42, fine=1.9)

CELLS = {
    'beard1': beard(0.9, 1.2, 62, 0.05),
    'beard2': beard(0.55, 0.74, 60, 0.042, dense=0.6),
    'usnea': usnea(0.38, 0.76, 46),
    'epi': epiphytes,
    'oak_spr1': spray(1.28, 1.2, oak, 0.165),
    'oak_spr2': spray(1.28, 1.16, oak_young, 0.17, lean=0.14),
    'oak_top1': top(0.53, oak, 0.165),
    'oak_top2': top(0.51, oak_young, 0.17),
    'oak_pad1': pad(2.8, 1.86, oak_far, 0.2, lobes=3, holes=0.12, hang=10),
    'oak_pad2': pad(2.8, 1.7, oak_far, 0.205, lobes=4, holes=0.2, hang=12),
    'mat1': moss_mat(1.24, 0.62),
    'mat2': moss_mat(1.02, 0.52, 0.4),
    'fringe1': fringe(2.1, 0.34),
    'fringe2': fringe(2.1, 0.34, 210),
    'dq_ros1': top(0.295, dq, 0.125, 'twig_red', deep=0.5, lift=0.12),
    'dq_ros2': top(0.275, with_flowers(dq, 0.5), 0.13, 'twig_red', deep=0.5, lift=0.12),
    'dq_spr': spray(0.7, 0.62, dq, 0.108, 'twig_red', stem=0.008),
    'dq_far': top(0.66, dq_far, 0.14, 'twig_red', deep=0.45, lift=0.3),
    'dao_spr': peach,
    'tsu_spr1': hemlock,
    'tsu_spr2': hemlock2,
    'tsu_pad1': plate_side(2.9, 0.95, hemlock_rough),
    'tsu_pad2': plate_side(2.8, 0.95, hemlock_rough, n=12),
    'tsu_top': plate_top(1.24, hemlock_rough),
    'pom_spr': fokienia,
    'pom_pad': cone_side(1.55, 2.1, fokienia_rough),
    'twig_grey': bare_twig(1.2),
    'truc_far': bamboo_clump,
    'truc_spr1': cane_spray(1.2, 0.46, 23),
    'truc_spr2': cane_spray(1.2, 0.42, 21, dry=0.2),
    'truc_spr3': cane_spray(0.95, 0.4, 18),
    'low1': dwarf(1.0, 0.76, 30),
    'low2': dwarf(1.0, 0.7, 26, comb=0.4, dry=0.24),
    'low_far': dwarf(1.06, 0.76, 40, comb=0.3, dry=0.16),
    'sedge1': fountain(0.42, 190, 0.6, 0.3, heads=5),
    'sedge2': fountain(0.4, 170, 0.6, 0.55, comb=0.4, heads=3),
    'drip1': dripping(1.44, 0.72, 5),
    'drip2': dripping(1.44, 0.72, 8),
}
