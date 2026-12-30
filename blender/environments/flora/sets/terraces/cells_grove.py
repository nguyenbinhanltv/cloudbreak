"""Trees of the valley: giant and slender bamboo, mountain pine, hawthorn (sơn tra).

The pine brushes come from the pine set: same species, painted darker, as it stands on the ridge above Mù Cang Chải.
"""
import importlib.util
import math
import os

import numpy as np

from cellkit import BASES, bush_rosette, tone
from leafkit import OUTLINE, TAU, arc, blade_skin, curve, frame, leaf, pinnate_skin, smooth, stem_skin, tube, unit


def _pines():
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'pine', 'cells.py')
    spec = importlib.util.spec_from_file_location('pine_cells_for_terraces', path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


PINE = _pines()

LAYOUT = {
    'grove': {
        'culm': (0, 0, 1, 6), 'culm_old': (1, 0, 1, 6), 'tre_b1': (2, 0, 4, 6), 'tre_b2': (6, 0, 4, 6), 'tre_b3': (10, 0, 3, 6), 'bark_limb': (13, 0, 1, 3), 'bark_haw': (13, 3, 1, 3), 'bark_low': (14, 0, 2, 3), 'bark_high': (14, 3, 2, 3),
        'tre_s1': (0, 6, 4, 4), 'tre_s2': (4, 6, 4, 4), 'tre_top': (8, 6, 4, 4), 'spr1': (12, 6, 4, 4),
        'pad1': (0, 10, 5, 3), 'pad2': (5, 10, 5, 3), 'top1': (10, 10, 3, 3), 'pad_top': (13, 10, 3, 3),
        'haw_ros1': (0, 13, 3, 3), 'haw_ros2': (3, 13, 3, 3), 'haw_spr': (6, 13, 3, 3), 'haw_far': (9, 13, 3, 3), 'spr3': (12, 13, 3, 3),
    },
}

OUTLINE['bamboo'] = curve([(0, 0.012), (0.05, 0.05), (0.2, 0.082), (0.45, 0.078), (0.75, 0.044), (0.93, 0.012), (1, 0.0)])


def thin(skin, through):
    skin.trans = skin.trans * through
    return skin


SKINS = {
    'bam': lambda: blade_skin('bam', '#6E8438', '#94A856', '#7C9140', gloss=0.42, tip='#B4A45A', tip_amount=0.5, streaks=0.3),
    'bam_young': lambda: blade_skin('bam_young', '#8FA446', '#B0BF66', '#9CB04E', gloss=0.42, tip='#B9B060', tip_amount=0.3, streaks=0.25),
    'bam_dry': lambda: thin(blade_skin('bam_dry', '#B8A066', '#D0BE8E', '#B8A066', gloss=0.7, tip='#94784C', tip_amount=0.5, streaks=0.5), 0.7),
    'bam_twig': lambda: stem_skin('bam_twig', '#A3A35C', '#6C6E3C', gloss=0.45),
    'haw': lambda: pinnate_skin('haw', '#66793F', '#97A36A', '#8E9A72', pairs=6, gloss=0.46, shape=(256, 128), young='#8C9A54'),
    'haw_dry': lambda: pinnate_skin('haw_dry', '#A8743E', '#C29658', '#A8743E', pairs=6, gloss=0.6, shape=(256, 128)),
    'haw_twig': lambda: stem_skin('haw_twig', '#7A6A58', '#463C32'),
    'haw_fruit': lambda: stem_skin('haw_fruit', '#C3BE58', '#8F8E3C', gloss=0.36, trans=0.1),
    'haw_blush': lambda: stem_skin('haw_blush', '#C98E48', '#96603A', gloss=0.36, trans=0.1),
    **{k: v for k, v in PINE.SKINS.items() if k in ('pine', 'pine_new', 'pine_brown', 'twig', 'twig_grey')},
}
# The pines of the pass are darker and bluer than those of the southern highlands.
SKINS['pine'] = lambda: PINE.dull(blade_skin('pine_dark', '#3F5534', '#566A44', '#4E6238', shape=(256, 32), gloss=0.28, tip='#66763F', tip_amount=0.4, streaks=0.3), 0.4)
BASES['haw'] = '#66793F'


def fan(bag, rng, p, direction, leaves, size, shade=1.0, dry=0.04, young=0.12, hang=1.0):
    """Leaves at the end of a twig: five to nine narrow blades side by side that hang from it."""
    d0 = unit(np.asarray(direction, float))
    side = unit(np.cross(d0, [0, 0.25, 1.0]))
    for i in range(leaves):
        f = (i + 0.5) / leaves * 2 - 1
        sgn = 1 if i % 2 else -1
        a = sgn * (0.25 + 0.75 * abs(f)) + rng.normal(0, 0.12)
        d = unit(d0 * math.cos(a) + side * math.sin(a) + np.array([0, -0.75 * hang, rng.normal(0.1, 0.35)]))
        r = rng.random()
        k = shade * rng.uniform(0.74, 1.24)
        w = rng.normal(0, 0.05)
        leaf(bag, 'bam_dry' if r < dry else 'bam_young' if r > 1 - young else 'bam', np.asarray(p) - d0 * size * 0.22 * (1 - abs(f)) * rng.random(), d, [d[0] * 0.3, 0.6, 0.8], size * rng.uniform(0.72, 1.12), 'bamboo', 1.0,
             fold=0.2, droop=rng.uniform(0.2, 1.0), twist=rng.normal(0, 0.35), nu=1, nv=7, tint=(k * (1 + w), k, k * (1 - w), 0.1))


def bamboo_spray(height, twigs, leaves, size, lean=0.2):
    """A side branch from a node: thin twigs in a bundle, each ending in fans of leaves that hang."""
    def build(bag, rng):
        for i in range(twigs):
            f = ((i + 0.5) / twigs * 2 - 1)
            d = unit([f * 0.8 + lean * 0.5, 1, rng.normal(0, 0.3)])
            line = arc([0, 0, 0], d, height * rng.uniform(0.62, 0.98) * (1 - 0.25 * abs(f)), [f * 0.5 + lean, -0.5, 0.05], 10, 0.02, rng)
            tube(bag, 'bam_twig', line, 0.0034, 0.0012, 4)
            for j in range(7):
                t = 0.25 + 0.75 * j / 6
                p = line[min(10, int(t * 10))]
                sgn = -1 if (i + j) % 2 else 1
                out = unit(line[min(10, int(t * 10))] - line[max(0, int(t * 10) - 1)])
                q = p if j == 6 else p + unit(out * 0.7 + [sgn * rng.uniform(0.5, 1.0), rng.uniform(-0.1, 0.4), rng.normal(0, 0.4)]) * size * rng.uniform(0.5, 1.1)
                if j < 6:
                    tube(bag, 'bam_twig', [p, q], 0.0014, 0.001, 3)
                fan(bag, rng, q, unit(q - p) if j < 6 else out, leaves, size, shade=0.78 + 0.34 * t)
        return 'base'
    return build


def bamboo_plume(length, bend, sprays, leaves, size, dense=1.0, wood=True):
    """The arching end of a culm from the side: it thins out and hangs over, every node carries a bundle of leafy twigs that hang down from it."""
    def build(bag, rng):
        n = 22
        line = arc([0, 0, 0], [0.05, 1, 0], length, [bend, -0.35 * abs(bend), 0], n, 0.01, rng)
        if wood:
            tube(bag, 'bam_twig', line, 0.017, 0.003, 6)
        for i in range(sprays):
            t = 0.06 + 0.94 * (i + rng.random() * 0.5) / sprays
            k = min(n - 1, int(t * n))
            p = line[k]
            along = unit(line[k + 1] - line[k])
            sgn = -1 if (i % 2) != (rng.random() < 0.25) else 1
            d = unit(along * 0.75 + np.array([sgn * rng.uniform(0.5, 1.1), 0.1, rng.normal(0, 0.55)]))
            ln = length * (0.3 * math.sin(math.pi * (0.25 + 0.7 * t)) + 0.05) * rng.uniform(0.45, 1.25)
            tw = arc(p, d, ln, [sgn * 0.1, -0.95, 0], 6, 0.03, rng)
            tube(bag, 'bam_twig', tw, 0.0038, 0.0012, 3, tint=(0.8, 0.8, 0.8, 0.2))
            shade = 0.72 + 0.4 * smooth(-0.5, 0.8, d[2] + 0.4 * t)
            for j in range(max(2, int(7 * dense))):
                # Leaves all along the twig from near the cane on, in tresses: whole at the end, looser inside.
                f = 0.22 + 0.78 * (j + rng.random()) / max(2, int(7 * dense))
                q = tw[min(6, int(round(f * 6)))] + rng.normal(0, size * (0.6 - 0.35 * f), 3)
                fan(bag, rng, q, unit(tw[-1] - tw[-2] + [sgn * 0.25 + rng.normal(0, 0.3), 0.1, 0]), leaves, size, shade=shade * rng.uniform(0.82, 1.12), hang=1.15)
        return 'base'
    return build


def bamboo_top(radius, fans, leaves, size):
    """Leaves of a clump from above or outside, for cards that close its head."""
    def build(bag, rng):
        turn = rng.uniform(0, TAU)
        for depth, share, dark in ((-0.4, 0.7, 0.5), (0.0, 1.0, 1.0)):
            n = int(fans * share)
            for i in range(n):
                r = math.sqrt((i + 0.4) / n)
                a = i * 2.39996 + rng.normal(0, 0.3)
                k = 0.86 + 0.16 * math.cos(3 * a + turn) + 0.12 * math.cos(5 * a - turn)
                p = np.array([math.cos(a) * r * radius * k, math.sin(a) * r * radius * k, depth + 0.35 * (1 - r * r) + rng.normal(0, 0.05)])
                root = p * [0.6, 0.6, 1] - [0, 0, 0.3]
                tube(bag, 'bam_twig', arc(root, p - root, np.linalg.norm(p - root), [0, 0, -0.3], 4), 0.004, 0.002, 3, tint=(dark, dark, dark, 0.2))
                fan(bag, rng, p, unit([p[0], p[1] - 0.2 * radius, 0.25 * radius]), leaves, size, shade=dark * rng.uniform(0.85, 1.12), hang=0.45)
        return 'centre'
    return build


HAW = dict(outline='elliptic', width=1.05, droop=(0.0, 0.6), fold=0.3, yellow=0.07, brown=0.02, petiole=0.12, nu=1, nv=6, stem='haw_twig')


def fruit(bag, rng, p, size):
    """Small crab-apple of the sơn tra, yellow-green with a rusty cheek."""
    a = np.array([rng.normal(0, 0.3), 1, rng.normal(0, 0.3)])
    a = unit(a)
    rings = [p + a * size * q for q in (-0.46, -0.36, -0.16, 0.08, 0.3, 0.42)]
    k = rng.uniform(0.85, 1.12)
    skin = 'haw_blush' if rng.random() < 0.3 else 'haw_fruit'
    for i, (w0, w1) in enumerate(((0.16, 0.36), (0.36, 0.5), (0.5, 0.5), (0.5, 0.36), (0.36, 0.1))):
        tube(bag, skin, [rings[i], rings[i + 1]], size * w0, size * w1, 9, tint=(k, k, k, 0.1))


def haw_rosette(tips, leaves, size, radius, fruits):
    base = bush_rosette('haw', tips, leaves, size, radius, **HAW)

    def build(bag, rng):
        out = base(bag, rng)
        for i in range(fruits):
            r, a = radius * (0.25 + 0.6 * rng.random()), i * 2.39996 + rng.normal(0, 0.3)
            p = np.array([math.cos(a) * r, math.sin(a) * r, 0.3])
            for j in range(int(rng.integers(1, 4))):
                q = p + np.array([rng.normal(0, 0.025), rng.normal(-0.02, 0.02), rng.uniform(0, 0.03)])
                fruit(bag, rng, q, rng.uniform(0.032, 0.043))
        return out
    return build


def haw_spray(height, shoots, fruits):
    def build(bag, rng):
        main = arc([0, 0, 0], [0.05, 1, 0], height * 0.75, [0.2, -0.15, 0.1], 8, 0.05, rng)
        tube(bag, 'haw_twig', main, 0.008, 0.003, 5)
        for i in range(shoots):
            t = 0.2 + 0.8 * i / (shoots - 1)
            p = main[min(8, int(t * 8))]
            sgn = -1 if i % 2 else 1
            d = unit([sgn * rng.uniform(0.6, 1.1) * (1.1 - 0.6 * t), rng.uniform(0.3, 0.9), rng.uniform(-0.3, 0.5)])
            tw = arc(p, d, height * rng.uniform(0.18, 0.32), [0, -0.3, 0], 5, 0.04, rng)
            tube(bag, 'haw_twig', tw, 0.004, 0.002, 4)
            for j in range(8):
                q = tw[1 + j % 5]
                a = j * 2.39996
                t2 = tone(rng, yellow=0.07, brown=0.0, base=BASES['haw'])
                leaf(bag, 'haw_dry' if rng.random() < 0.03 else 'haw', q, unit(unit(tw[-1] - tw[0]) * 0.6 + [math.cos(a), math.sin(a) * 0.5 - 0.25, math.sin(a) * 0.6]), [0, 0.6, 0.8], rng.uniform(0.075, 0.11), 'elliptic', 1.05, fold=0.3, droop=rng.uniform(0.1, 0.8), nu=1, nv=6, tint=t2)
        for i in range(fruits):
            p = main[int(rng.integers(3, 9))] + np.array([rng.uniform(-0.18, 0.18), rng.uniform(-0.1, 0.02), rng.uniform(0.05, 0.14)])
            fruit(bag, rng, p, rng.uniform(0.032, 0.043))
        return 'base'
    return build


def haw_bough(radius, tips):
    from cellkit import bough
    base = bough('haw', 0.115, 9, tips=tips, radius=radius, squash=0.85, **{k: v for k, v in HAW.items() if k not in ('nu', 'nv')})

    def build(bag, rng):
        out = base(bag, rng)
        for i in range(20):
            r, a = radius * 0.62 * math.sqrt(rng.random()), rng.uniform(0, TAU)
            fruit(bag, rng, np.array([math.cos(a) * r, math.sin(a) * r * 0.85, 0.66]), 0.042)
        return out
    return build


REACH = {
    'tre_b1': 2.9, 'tre_b2': 2.7, 'tre_b3': 2.8, 'tre_s1': 1.0, 'tre_s2': 0.92, 'tre_top': 2.2,
    'spr1': 1.36, 'spr3': 1.08, 'top1': 1.3, 'pad1': 2.95, 'pad2': 2.95, 'pad_top': 2.7,
    'haw_ros1': 0.66, 'haw_ros2': 0.62, 'haw_spr': 0.66, 'haw_far': 1.7,
}

CELLS = {
    'tre_b1': bamboo_plume(3.1, 0.75, 34, 6, 0.24), 'tre_b2': bamboo_plume(2.9, 1.15, 34, 6, 0.24), 'tre_b3': bamboo_plume(2.7, 0.3, 30, 6, 0.24),
    'tre_s1': bamboo_spray(0.92, 7, 7, 0.19), 'tre_s2': bamboo_spray(0.86, 6, 8, 0.2, lean=0.5), 'tre_top': bamboo_top(0.95, 70, 7, 0.25),
    'spr1': PINE.pine_spray(1.3, 1.12, 96), 'spr3': PINE.pine_spray(1.0, 0.85, 105, new=0.1), 'top1': PINE.pine_top(0.5, 100, apart=0.21, new=0.05, length=0.2, width=1.2),
    'pad1': PINE.pine_pad(2.75, 1.6, 84, apart=0.225), 'pad2': PINE.pine_pad(2.75, 1.5, 84, apart=0.225, lobes=4, holes=0.15), 'pad_top': PINE.pine_top(1.14, 78, apart=0.24, new=0.03, length=0.24, width=1.8),
    'haw_ros1': haw_rosette(13, 8, 0.1, 0.26, 7), 'haw_ros2': haw_rosette(11, 8, 0.105, 0.25, 3), 'haw_spr': haw_spray(0.6, 13, 7), 'haw_far': haw_bough(0.74, 125),
}
