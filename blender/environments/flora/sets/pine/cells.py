"""Leaf atlases of the pine forest of the Đà Lạt highlands: Pinus kesiya, and what grows on its needle-covered ground."""
import math

import numpy as np

from cellkit import BASES, COMMON_SKINS, bush_rosette, bough, fern_frond, grass, spray
from leafkit import Bag, arc, blade_skin, frame, leaf, pinnate_skin, rot, smooth, stem_skin, tube, unit, TAU

# The skins below are the real colours: pack_atlas.py takes out what the game's leaf shader puts on top.
# `gloss` is roughness. Needles are smooth: a rough surface spreads the highlight, and the crown turns white against the sun.
TRUE_COLOUR = True

# Place of each cell in units of 128 px: column, row, columns, rows; row 0 is the top of the picture.
LAYOUT = {
    'pine': {
        'bark_low': (0, 0, 2, 4), 'bark_mid': (2, 0, 2, 4), 'bark_high': (4, 0, 2, 4), 'bark_limb': (6, 0, 1, 4), 'bark_dead': (7, 0, 1, 4),
        'spr1': (8, 0, 4, 4), 'spr2': (12, 0, 4, 4),
        'spr3': (0, 4, 4, 4), 'top1': (4, 4, 4, 4), 'top2': (8, 4, 4, 4), 'twig_dead': (12, 4, 4, 4),
        'pad1': (0, 8, 6, 4), 'pad2': (6, 8, 6, 4), 'candle': (12, 8, 4, 4),
        'pad_top': (0, 12, 4, 4), 'pad3': (4, 12, 6, 4), 'twig_grey': (10, 12, 4, 4),
    },
    'floor': {
        'bracken1': (0, 0, 4, 5), 'bracken2': (4, 0, 4, 5), 'bracken_dry': (8, 0, 4, 5), 'bracken_far': (12, 0, 4, 4),
        'tall1': (0, 5, 4, 5), 'tall2': (4, 5, 4, 5), 'tall3': (8, 5, 4, 5), 'low1': (12, 4, 4, 3), 'low2': (12, 7, 4, 3),
        'litter1': (0, 10, 4, 4), 'litter2': (4, 10, 4, 4), 'cones': (8, 10, 3, 3), 'far_grass': (11, 10, 5, 3),
        'bush_ros1': (8, 13, 2, 2), 'bush_ros2': (10, 13, 2, 2), 'bush_spr': (12, 13, 2, 2), 'bush_far': (14, 13, 2, 2),
    },
}


def dull(skin, through):
    """Thick leaves: only this share of a broad leaf's light comes through."""
    skin.trans = skin.trans * through
    return skin


SKINS = {
    **COMMON_SKINS,
    'pine': lambda: dull(blade_skin('pine', '#4F6334', '#667845', '#5E7038', shape=(256, 32), gloss=0.28, tip='#7C8A4A', tip_amount=0.4, streaks=0.3), 0.42),
    'pine_new': lambda: dull(blade_skin('pine_new', '#748A44', '#889A54', '#7C9142', shape=(256, 32), gloss=0.28, tip='#95A25E', tip_amount=0.3, streaks=0.2), 0.5),
    'pine_brown': lambda: dull(blade_skin('pine_brown', '#80603F', '#97775A', '#80603F', shape=(256, 32), gloss=0.75, tip='#644A34', tip_amount=0.5, streaks=0.5), 0.4),
    'twig': lambda: stem_skin('twig', '#8A5F42', '#4A3226'),
    'twig_grey': lambda: stem_skin('twig_grey', '#8E857A', '#4E463E'),
    'cone': lambda: pinnate_skin('cone', '#7A5438', '#A07A54', '#5A3E2A', pairs=3, gloss=0.6, shape=(64, 64), vein_strength=0.3, mottle=0.4),
    'bracken': lambda: dull(pinnate_skin('bracken', '#62703A', '#7E884E', '#767F50', pairs=8, slope=0.4, gloss=0.55, shape=(256, 96), midrib=0.09, young='#8B8E4C'), 0.6),
    'bracken_dry': lambda: pinnate_skin('bracken_dry', '#8C6A46', '#A3825C', '#957452', pairs=8, slope=0.4, gloss=0.7, shape=(256, 96), midrib=0.09, young='#B58C50', mottle=0.4),
    'straw': lambda: dull(blade_skin('straw', '#BCA36A', '#D2BE8C', '#BCA36A', gloss=0.7, tip='#A48954', tip_amount=0.5, streaks=0.4), 0.55),
    'grass': lambda: dull(blade_skin('grass_pine', '#87864A', '#A09A60', '#87864A', gloss=0.6, tip='#B0985E', tip_amount=0.8), 0.6),
    'grass_dry': lambda: dull(blade_skin('grass_dry_pine', '#B89E66', '#CCB786', '#B89E66', gloss=0.75, tip='#9C8152', tip_amount=0.5), 0.55),
    'bush': lambda: pinnate_skin('bush_pine', '#58692F', '#84904E', '#7E8A54', pairs=6, gloss=0.42, shape=(256, 128), young='#93703E'),
}

BASES.update({'bush': '#58692F', 'bracken': '#62703A'})

# ------------------------------------------------------------------ needles


def brush(bag, p, axis, rng, needles=80, length=0.17, shoot=0.13, width=1.0, shade=1.0, sag=0.3, old=0.03, new=0.0, nv=3, light=(0, 0.85, 0.5), spikes=15):
    """The end of a shoot: long soft needles all round its last hand's breadth, pointing forward, their tips sinking.

    The needles gather in spikes with gaps between them. Single needles vanish some metres away, and a tuft of even
    needles would turn into a round blob there; a dozen spikes keep it a star. The lower ones are painted darker.
    """
    axis = unit(axis)
    a, _, b = frame(axis, [0.31, 0.2, 0.93] if abs(axis[2]) < 0.9 else [0.2, 0.97, 0.1])
    p = np.asarray(p, float)
    tube(bag, 'twig', [p - axis * shoot * 1.1, p], 0.0065, 0.005, 5)
    turn = rng.uniform(0, TAU)
    shade = shade * rng.uniform(0.82, 1.18)
    per = max(2, round(needles / spikes))
    for i in range(spikes):
        t = (i + rng.random()) / spikes
        az = turn + i * 2.39996
        out = a * math.cos(az) + b * math.sin(az)
        # Old needles at the back stand off, young ones in front are still close to the shoot.
        inc = 1.35 - 1.15 * t + rng.normal(0, 0.12)
        d = unit(axis * math.cos(inc) + out * math.sin(inc) - np.array([0, sag * rng.uniform(0.2, 1.0) * (1.1 - 0.5 * t), 0]))
        ln = length * rng.uniform(0.78, 1.25) * (1 - 0.2 * t)
        tone = shade * rng.uniform(0.8, 1.2) * (0.5 + 0.72 * smooth(-0.75, 0.95, float(np.dot(d, light))))
        r = rng.random()
        skin = 'pine_brown' if r < old * (1.6 - t) else 'pine_new' if r > 1 - new * t else 'pine'
        for _ in range(per):
            k = tone * rng.uniform(0.82, 1.2)
            side = rng.normal(0, 1, 3)
            # They start apart and end together.
            q = p - axis * shoot * (1 - t + rng.uniform(-0.12, 0.12)) + out * 0.004 + side * 0.006
            leaf(bag, skin, q, unit(d * ln + rng.normal(0, 0.011, 3) - side * 0.004), unit(out * 0.6 + [0, 0.5, 0.6]), ln * rng.uniform(0.8, 1.06), 'blade', 1.15 * width, fold=0.1,
                 droop=rng.uniform(0.1, 0.45), nu=1, nv=nv, tint=(k * rng.uniform(0.94, 1.1), k, k * 0.96, 0.1))


def spread_out(rng, inside, box, apart, tries=4000):
    """Places in a shape that keep their distance. inside(x, y) -> bool, box: half width and half height."""
    got = []
    for _ in range(tries):
        q = rng.uniform(-1, 1, 2) * box
        if inside(*q) and all(np.hypot(*(q - g)) > apart * rng.uniform(0.85, 1.25) for g in got):
            got.append(q)
    return got


def fork(rng, p, d, length, depth, spread=0.75, rise=0.35, tips=None, branches=None, flat=0.6):
    """A twig that divides; returns its pieces and its ends."""
    tips = [] if tips is None else tips
    branches = [] if branches is None else branches
    line = arc(p, d, length, [0, rise, 0], 5, 0.05, rng)
    branches.append((line, depth))
    end = unit(line[-1] - line[-2])
    if depth == 0:
        tips.append((line[-1], end))
        return tips, branches
    fork(rng, line[-1], unit(end + rng.normal(0, 0.12, 3)), length * 0.72, depth - 1, spread, rise, tips, branches, flat)
    for sgn in (-1, 1):
        k = 3 if sgn < 0 else 4
        side = np.array([sgn * rng.uniform(0.7, 1.1) * spread, rng.uniform(0.0, 0.35), rng.normal(0, flat)])
        fork(rng, line[k], unit(end * 0.75 + side), length * rng.uniform(0.6, 0.8), depth - 1, spread, rise, tips, branches, flat)
    return tips, branches


def pine_spray(height, width, needles, new=0.0, apart=0.235, lean=0.0):
    """A bough seen from the side: bare wood inside, tufts at the ends that do not touch each other, so that the sky stays in between."""
    def build(bag, rng):
        def shape(x, y):
            f = (y + 0.5 * height) / height
            return 0.26 < f and abs(x - lean * f) < width * 0.5 * (0.62 + 0.38 * math.sin(math.pi * min(1, f * 0.95))) * (1.02 - max(0, f - 0.72) * 2.6)
        spots = sorted(spread_out(rng, shape, np.array([width * 0.5, height * 0.5]), apart), key=lambda q: q[1])
        stem = arc([0, 0, 0], [lean * 0.7, 1, 0.05], height * 0.8, [0, 0.2, 0], 12, 0.05, rng)
        tube(bag, 'twig', stem, 0.013, 0.005, 5)
        for x, y in spots:
            z = rng.uniform(-0.16, 0.16)
            p = np.array([x, y + 0.5 * height, z])
            k = int(np.clip((p[1] / height - 0.12 - 0.55 * abs(x) / width) * 13, 1, 11))
            root = stem[k]
            tube(bag, 'twig', arc(root, p - root + [0, -0.1, 0], np.linalg.norm(p - root), [0, 0.5, 0], 5, 0.04, rng), 0.006, 0.004, 4)
            brush(bag, p, unit((p - root) + [0, 0.32, 0.1]), rng, needles, length=0.2, width=1.2, shade=0.84 + 0.3 * smooth(0.2, 1.0, p[1] / height), new=new, spikes=20)
        return 'base'
    return build


def pine_top(radius, needles, apart=0.23, new=0.15, length=0.17, width=1.0):
    """Ends of a bough seen from above or straight from outside: tufts side by side, darker ones deeper down."""
    def build(bag, rng):
        turn = rng.uniform(0, TAU)

        def shape(x, y, k=1.0):
            a = math.atan2(y, x)
            return math.hypot(x, y) < radius * k * (0.84 + 0.13 * math.cos(3 * a + turn) + 0.11 * math.cos(5 * a + 2 * turn))
        box = np.array([radius, radius]) * 1.1
        for depth, k, dark, gap in ((-0.3, 0.8, 0.45, 1.5), (0.0, 1.0, 0.9, 1.0)):
            for x, y in spread_out(rng, lambda x, y: shape(x, y, k), box, apart * gap):
                r = math.hypot(x, y) / radius
                p = np.array([x, y, depth + 0.3 * (1 - r * r) + rng.normal(0, 0.04)])
                root = np.array([x * 0.55, y * 0.55, depth - 0.25])
                tube(bag, 'twig', arc(root, p - root, np.linalg.norm(p - root), [0, 0, 0.3], 4), 0.007, 0.004, 4, tint=(0.55, 0.55, 0.55, 0.3))
                brush(bag, p, unit([x / radius * 0.9 + rng.normal(0, 0.15), y / radius * 0.9 + rng.normal(0, 0.15), 0.8]), rng, needles, length=length, width=width, sag=0.1, shade=dark * (0.88 + 0.26 * (1 - r)), new=new if dark > 0.5 else 0, light=(0, 0.25, 0.95))
        return 'centre'
    return build


def pine_pad(width, height, needles, apart=0.255, lobes=3, holes=0.0):
    """A cloud of foliage at the end of a limb seen from the side, for the middle and far levels: uneven domes above, open below."""
    def build(bag, rng):
        foot = np.array([0, -height * 0.46, 0])
        _, wood = fork(rng, foot, [0.05, 1, 0], height * 0.34, 2, 1.7, 0.25, flat=0.3)
        for line, left in wood:
            tube(bag, 'twig', line, 0.007 + 0.006 * left, 0.005 + 0.005 * left, 5, tint=(0.7, 0.7, 0.7, 0.2))
        nodes = np.concatenate([line for line, _ in wood])
        # Domes of different size side by side, each with its own flat underside.
        domes = []
        for i in range(lobes):
            x = ((i + 0.5) / lobes - 0.5) * width * 0.66 + rng.normal(0, 0.05)
            high = 1 - abs(x) / (width * 0.75)
            domes.append((x, height * (0.18 * high - 0.12 + rng.uniform(-0.07, 0.07)), width * rng.uniform(0.2, 0.27) * (0.75 + 0.5 * high), height * rng.uniform(0.3, 0.42) * (0.6 + 0.55 * high)))

        def shape(x, y, k=1.0):
            return any(((x - cx) / (rx * k)) ** 2 + ((y - cy) / (ry * k if y > cy else ry * 0.42 * k)) ** 2 < 1 for cx, cy, rx, ry in domes)
        box = np.array([width, height]) * 0.5
        lowest, highest = -0.3 * height, 0.42 * height
        for depth, k, dark, gap in ((-0.35, 0.92, 0.42, 1.35), (0.0, 1.0, 0.9, 1.0)):
            for x, y in sorted(spread_out(rng, lambda x, y: shape(x, y, k), box, apart * gap), key=lambda q: q[1]):
                f = float(smooth(lowest, highest, y))
                if f < 0.5 and rng.random() < holes:
                    continue
                axis = unit([x / width * 1.7 + rng.normal(0, 0.3), 0.45 + 0.6 * f + rng.normal(0, 0.2), rng.uniform(0, 0.6)])
                p = np.array([x, y, depth + rng.normal(0, 0.08)])
                below = nodes[nodes[:, 1] < y + 0.05]
                root = below[np.argmin(np.linalg.norm((below - p) * [1, 0.7, 0.5], axis=1))]
                tube(bag, 'twig', arc(root, axis * 0.4 + unit(p - root), np.linalg.norm(p - root), [0, 0.3, 0], 5) * [1, 1, 0.3] + [0, 0, depth - 0.12], 0.006, 0.004, 4, tint=(0.5, 0.5, 0.5, 0.2))
                brush(bag, p, axis, rng, needles, length=0.24, width=1.8, shade=dark * (0.72 + 0.46 * f), nv=2, old=0.02, spikes=13)
        return 'centre'
    return build


def dead_twig(skin_, height, needles=0):
    """Bare broken branch, with a few brown needles where it died last."""
    def build(bag, rng):
        def grow(p, d, ln, r, depth):
            line = arc(p, d, ln, [rng.normal(0, 0.5), rng.uniform(-0.3, 0.2), rng.normal(0, 0.3)], 6, 0.16, rng)
            tube(bag, skin_, line, r, r * 0.5, 5, tint=(1, 1, 1, 0.5))
            if depth == 0:
                if needles and rng.random() < 0.5:
                    brush(bag, line[-1], line[-1] - line[-2], rng, needles, old=1.0, sag=0.9)
                return
            for i in range(3):
                k = int(rng.integers(2, 6))
                dd = unit(line[k + 1] - line[k])
                grow(line[k], unit(dd + np.array([rng.choice([-1, 1]) * rng.uniform(0.5, 1.2), rng.uniform(-0.3, 0.4), rng.normal(0, 0.4)])), ln * rng.uniform(0.4, 0.65), r * 0.55, depth - 1)
        grow(np.zeros(3), [0.1, 1, 0], height * 0.62, 0.016, 3)
        return 'base'
    return build


def candles(bag, rng):
    """Top of a young pine: the leader and its whorl of upright shoots with pale new needles."""
    for i in range(6):
        a = i / 5 * TAU
        side = 0 if i == 5 else 1
        d = unit([math.cos(a) * 0.5 * side, 1, math.sin(a) * 0.5 * side])
        ln = 0.62 if i == 5 else rng.uniform(0.38, 0.5)
        line = arc([0, 0, 0], d, ln, [0, 0.3, 0], 6, 0.03, rng)
        tube(bag, 'twig', line, 0.012, 0.006, 5)
        for k in (2, 4, 6):
            brush(bag, line[k], unit(line[k] - line[k - 1]), rng, 95, length=0.21, new=0.5, sag=0.2, shade=0.9 + 0.05 * k)
    return 'base'


# ------------------------------------------------------------------ the floor of the forest

def bracken(length, sk='bracken', brown=0.0):
    """Bracken: a stiff stalk, broad triangular frond divided three times, lying nearly flat. Its parts keep gaps that last into the distance."""
    def build(bag, rng):
        n = 8
        stalk = np.stack([np.sin(np.linspace(0, 1, 31) * 2) * 0.03, np.linspace(0, length, 31), np.zeros(31)], -1)
        tube(bag, 'rachis' if sk == 'bracken' else 'rachis_brown', stalk, 0.008, 0.002, 5)
        for i in range(n):
            t = i / (n - 1)
            y = 0.26 + 0.72 * t ** 0.8
            k = min(29, int(y * 30))
            env = (1 - t) ** 0.8 * 0.98 + 0.05
            for sgn in (-1, 1):
                sub = Bag()
                m = max(5, int(15 * env))
                ln = 0.52 * length * env * rng.uniform(0.92, 1.06)
                s2 = 'bracken_dry' if rng.random() < brown else sk
                fern_frond(ln, m, ln * (0.17 + 0.1 * t), sk=s2, lobes=5, taper=0.62, stalk=0.07, width=1.9, stem='rachis' if sk == 'bracken' else 'rachis_brown')(sub, rng)
                turn = rot([0, 0, 1], -sgn * (1.16 - 0.5 * t + rng.normal(0, 0.05))) @ rot([0, 1, 0], sgn * rng.uniform(-0.15, 0.3)) @ rot([1, 0, 0], rng.uniform(-0.25, 0.1))
                sub.transform(turn, stalk[k] + [0, 0, 0.004 * i])
                c = rng.uniform(0.72, 1.2)
                for v, f, uv, tint, mat, stem in zip(sub.v, sub.f, sub.uv, sub.tint, sub.mat, sub.stem):
                    bag.add(v, f - f.min(), uv, tint * [c, c, c, 1], sub.skins[mat[0]], stem)
        return 'base'
    return build


def bracken_clump(bag, rng):
    """The whole plant in one picture for the farthest cards: single arching fronds, some in front of others."""
    frond = bracken(1.0, brown=0.2)
    for i in range(11):
        sub = Bag()
        frond(sub, rng)
        behind = i < 6
        a = ((i + 0.5) / 6 - 0.5) * 2.1 if behind else ((i - 5.5) / 5 - 0.5) * 2.3
        # Seen from the side a frond is foreshortened: it leans to the viewer or away.
        sub.transform(rot([0, 0, 1], -a - rng.normal(0, 0.12)) @ rot([1, 0, 0], rng.uniform(0.35, 0.85)), (rng.normal(0, 0.06), 0, 0.06 * i), rng.uniform(0.72, 0.95) if behind else rng.uniform(0.5, 0.68))
        k = 0.6 if behind else 1.12
        for v, f, uv, tint, mat, stem in zip(sub.v, sub.f, sub.uv, sub.tint, sub.mat, sub.stem):
            bag.add(v, f - f.min(), uv, tint * [k, k, k, 1], sub.skins[mat[0]], stem)
    return 'base'


def straw(height, stems, spread, heads=0.5, green=0.12):
    """Tall highland grass gone dry: thin stems that lean together with the wind, feathery heads, a mop of old blades below."""
    def build(bag, rng):
        grass(height * 0.62, stems * 2, spread * 1.1, dry=1 - green, width=1.0, droop=(0.8, 2.4))(bag, rng)
        for i in range(stems):
            x = rng.normal(0, 1) * spread * 0.17
            a = x / spread * 1.1 + rng.normal(0.08, 0.16)
            line = arc([x, 0, rng.uniform(-0.05, 0.05)], [math.sin(a), math.cos(a), rng.normal(0, 0.12)], height * rng.uniform(0.72, 1.0), [a * 0.7 + 0.1, -0.12, 0], 10, 0.015, rng)
            k = rng.uniform(0.8, 1.2)
            tube(bag, 'straw', line, 0.0024, 0.0012, 3, tint=(k, k, k, 0.5))
            for j in range(3):
                q = line[int(rng.integers(1, 6))]
                leaf(bag, 'straw', q, unit([rng.choice([-1, 1]) * rng.uniform(0.3, 0.8), 1, rng.normal(0, 0.3)]), [0, 0.4, 1], height * rng.uniform(0.22, 0.4), 'blade', 1.2, fold=0.2, droop=rng.uniform(0.8, 2.6), nu=1, nv=6, tint=(k, k, k * 0.95, 0.5))
            if rng.random() < heads:
                for j in range(14):
                    f = j / 14
                    q = line[7] + (line[-1] - line[7]) * f
                    leaf(bag, 'hair', q, unit([a + rng.normal(0, 0.35), 1, rng.normal(0, 0.3)]), [0, 0, 1], height * 0.085, 'blade', 4.5, droop=0.5, nu=1, nv=3, tint=(1.1, 0.95, 0.68, 0.5))
        return 'base'
    return build


def litter(radius, needles, cones, twigs):
    """Fallen needles on the ground, seen from above: a rust-coloured felt that frays out at its edge."""
    def build(bag, rng):
        for i in range(needles):
            a, r = rng.uniform(0, TAU), radius * rng.random() ** 0.62
            k = 1 + 0.14 * math.sin(3 * a + 1) + 0.1 * math.sin(5 * a + 2)
            b = rng.normal(0.5, 1.1)
            c = rng.uniform(0.55, 1.3)
            p = [math.cos(a) * r * k, math.sin(a) * r * k, 0.02 * (1 - r / radius) + i * 4e-6]
            for sgn in (-1, 1):
                leaf(bag, 'pine_brown', p, unit([math.cos(b + sgn * 0.07), math.sin(b + sgn * 0.07), rng.uniform(-0.02, 0.1)]), [0, 0, 1], rng.uniform(0.13, 0.2), 'blade', 1.1, droop=rng.uniform(-0.3, 0.3), nu=1, nv=3, tint=(c * rng.uniform(0.95, 1.12), c, c * 0.94, 0.8))
        for _ in range(twigs):
            a, r, b = rng.uniform(0, TAU), radius * 0.7 * rng.random(), rng.uniform(0, TAU)
            tube(bag, 'twig', arc([math.cos(a) * r, math.sin(a) * r, 0.03], [math.cos(b), math.sin(b), 0], rng.uniform(0.15, 0.35), rng.normal(0, 0.3, 3) * [1, 1, 0], 5, 0.1, rng), 0.006, 0.003, 4)
        for _ in range(cones):
            a, r = rng.uniform(0, TAU), radius * 0.72 * math.sqrt(rng.random())
            cone(bag, rng, [math.cos(a) * r, math.sin(a) * r, 0.05], unit([rng.normal(), rng.normal(), 0.25]), 0.075)
        return 'centre'
    return build


def cone(bag, rng, p, axis, length):
    """Open cone: rows of woody scales around a core."""
    axis = unit(axis)
    a, _, b = frame(axis, [0.1, 0.2, 0.95])
    p = np.asarray(p, float)
    for i in range(46):
        t = (i + 0.5) / 46
        az = i * 2.39996
        out = a * math.cos(az) + b * math.sin(az)
        w = math.sin(math.pi * (0.16 + 0.78 * t)) ** 0.7
        c = rng.uniform(0.75, 1.2)
        leaf(bag, 'cone', p + axis * length * (t - 0.5) + out * length * 0.1, unit(out + axis * (0.1 + 0.9 * t)), axis, length * 0.36 * w, 'obovate', 2.0, fold=0.15, droop=-0.4, nu=1, nv=4, tint=(c, c, c, 0.6))


def cone_group(bag, rng):
    for x, y, s in ((-0.07, 0.02, 0.09), (0.06, 0.05, 0.085), (0.02, -0.07, 0.075)):
        cone(bag, rng, [x, y, 0.05], unit([rng.normal(), rng.normal(), 0.2]), s)
    return 'centre'


# Real size of the pictures in metres: the width of centred cells, the height of the others.
REACH = {
    'spr1': 1.36, 'spr2': 1.36, 'spr3': 1.08, 'top1': 1.3, 'top2': 1.22, 'twig_dead': 1.25, 'twig_grey': 1.25, 'candle': 1.0, 'pad1': 2.95, 'pad2': 2.95, 'pad3': 2.85, 'pad_top': 2.7,
    'bracken1': 1.2, 'bracken2': 1.2, 'bracken_dry': 1.15, 'bracken_far': 1.1, 'tall1': 1.25, 'tall2': 1.25, 'tall3': 1.1, 'low1': 0.42, 'low2': 0.42, 'far_grass': 1.1,
    'litter1': 1.3, 'litter2': 1.3, 'cones': 0.3, 'bush_ros1': 0.6, 'bush_ros2': 0.6, 'bush_spr': 0.62, 'bush_far': 1.3,
}

BUSH = dict(outline='elliptic', width=1.15, droop=(0.0, 0.5), fold=0.3, yellow=0.05, brown=0.03, petiole=0.08, nu=1, nv=6)

CELLS = {
    'spr1': pine_spray(1.3, 1.12, 96),
    'spr2': pine_spray(1.3, 1.08, 96, lean=0.14, apart=0.25),
    'spr3': pine_spray(1.0, 0.85, 105, new=0.25),
    'top1': pine_top(0.5, 100, apart=0.21, length=0.2, width=1.2),
    'top2': pine_top(0.46, 110, apart=0.21, new=0.3, length=0.2, width=1.2),
    'twig_dead': dead_twig('twig', 1.2, 26),
    'twig_grey': dead_twig('twig_grey', 1.2),
    'candle': candles,
    'pad1': pine_pad(2.75, 1.8, 84, apart=0.225),
    'pad2': pine_pad(2.75, 1.65, 84, apart=0.225, lobes=4, holes=0.15),
    'pad3': pine_pad(2.7, 1.5, 84, apart=0.235, lobes=2, holes=0.25),
    'pad_top': pine_top(1.14, 78, apart=0.24, new=0.1, length=0.24, width=1.8),
    'bracken1': bracken(1.12, brown=0.04),
    'bracken2': bracken(1.12, brown=0.25),
    'bracken_dry': bracken(1.06, sk='bracken_dry'),
    'bracken_far': bracken_clump,
    'tall1': straw(1.12, 46, 0.62),
    'tall2': straw(1.12, 34, 0.6, heads=0.8, green=0.05),
    'tall3': straw(0.98, 52, 0.66, heads=0.25, green=0.35),
    'low1': grass(0.34, 150, 0.56, dry=0.7, width=1.7, droop=(0.5, 1.8)),
    'low2': grass(0.3, 140, 0.56, dry=0.45, width=1.7, droop=(0.5, 1.9)),
    'far_grass': straw(0.98, 120, 1.7, heads=0.6),
    'litter1': litter(0.52, 900, 2, 5),
    'litter2': litter(0.5, 700, 1, 8),
    'cones': cone_group,
    'bush_ros1': bush_rosette('bush', 12, 9, 0.1, 0.24, behind=8, **BUSH),
    'bush_ros2': bush_rosette('bush', 10, 9, 0.11, 0.24, behind=8, flowers=2, **BUSH),
    'bush_spr': spray('bush', 0.58, 14, 9, 0.105, **BUSH),
    'bush_far': bough('bush', 0.13, 8, tips=66, radius=0.6, **{k: v for k, v in BUSH.items() if k not in ('nu', 'nv')}),
}
