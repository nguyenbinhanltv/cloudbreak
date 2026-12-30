"""Leaf atlases of the driest coast of Vietnam at the end of the dry season: thorn scrub, prickly pear, pandanus, straw grass.

Leaves here are small, hard and set along the twigs, not in rosettes, and every twig is grey. The pictures keep the holes between the
twigs: against bare pale ground a closed bush reads as a ball, an open one as scrub.
"""
import math

import numpy as np

from cellkit import BASES, COMMON_SKINS, dome_tips, tone
from drykit import prickly_pear
from leafkit import OUTLINE, TAU, Skin, arc, blade_skin, curve, frame, leaf, pinnate_skin, rng_for, rot, smooth, srgb, stem_skin, tube, unit, value_noise

# The skins below are the real colours: pack_atlas.py takes out what the game's leaf shader puts on top.
TRUE_COLOUR = True

# Place of each cell in units of 128 px: column, row, columns, rows; row 0 is the top of the picture.
LAYOUT = {
    'scrub': {
        'bark_pale': (0, 0, 2, 4), 'bark_grey': (2, 0, 2, 4), 'bark_twig': (4, 0, 1, 4), 'bark_shrub': (5, 0, 1, 4), 'coc_spr': (6, 0, 5, 4), 'bang_ros': (11, 0, 5, 4),
        'thorn_spr1': (0, 4, 3, 3), 'thorn_spr2': (3, 4, 3, 3), 'thorn_top': (6, 4, 3, 3), 'low_spr': (9, 4, 3, 3), 'low_top': (12, 4, 3, 3),
        'thorn_far': (0, 7, 3, 3), 'bare_spr': (3, 7, 3, 3), 'wind_spr': (6, 7, 3, 3), 'wind_top': (9, 7, 3, 3), 'low_far': (12, 7, 3, 3),
        'coc_far': (0, 10, 4, 3), 'wind_far': (4, 10, 3, 3), 'bang_far': (7, 10, 4, 3), 'hoa_spr': (11, 10, 3, 3),
        'hoa_white': (0, 13, 3, 3), 'hoa_far': (3, 13, 3, 3), 'hoa_far_white': (6, 13, 3, 3), 'bare_far': (9, 13, 4, 3), 'bang_spr': (13, 13, 3, 3),
    },
    'stem': {
        'pad_skin': (0, 0, 4, 4), 'euph_skin': (4, 0, 2, 4), 'bark_drac': (6, 0, 1, 4), 'bark_pandan': (7, 0, 1, 4),
        'agave_leaf': (8, 0, 1, 4), 'pandan_leaf': (9, 0, 1, 4), 'agave_dry': (10, 0, 1, 4), 'mast': (11, 0, 3, 4), 'pandan_dry': (14, 0, 1, 4), 'agave_leaf2': (15, 0, 1, 4),
        'pad1': (0, 4, 3, 4), 'pad2': (3, 4, 3, 4), 'pear_far1': (6, 4, 5, 4), 'pear_far2': (11, 4, 5, 4),
        'pad3': (0, 8, 3, 4), 'euph_far': (3, 8, 4, 4), 'drac_side': (7, 8, 4, 4), 'pandan_far': (11, 8, 5, 4),
        'straw1': (0, 12, 4, 4), 'straw2': (4, 12, 4, 4), 'straw3': (8, 12, 4, 4), 'low1': (12, 12, 4, 2), 'low2': (12, 14, 4, 2),
    },
}


def dull(skin, through):
    """Thick leaves: only this share of a broad leaf's light comes through."""
    skin.trans = skin.trans * through
    return skin


def pad_paint(name, base, rough=0.5):
    """Skin of a prickly pear joint for the pictures: waxy, blotched, with rows of felt cushions."""
    rng = rng_for('skin' + name)
    h = w = 256
    n1, n2 = value_noise((h, w), (4, 4), rng), value_noise((h, w), (22, 22), rng)
    y, x = np.mgrid[0:h, 0:w] / h
    a, b = (x + y * 0.92) * 7.0, (x - y * 0.92) * 7.0
    d = np.hypot(a - np.round(a), b - np.round(b))
    felt = 1 - smooth(0.07, 0.13, d)
    halo = 1 - smooth(0.1, 0.34, d)
    col = srgb(base) * (0.82 + 0.3 * n1 + 0.14 * n2)[..., None]
    col = col + (srgb('#8E9660') - col) * (halo * 0.35)[..., None]
    col = col + (srgb('#6E5638') - col) * felt[..., None]
    return Skin(np.clip(col, 0, 1), 0.3 * halo + 0.2 * n2 - 0.1 * felt, np.full((h, w), 0.06), np.full((h, w), rough), srgb(base), 0.003)


SKINS = {
    **COMMON_SKINS,
    'thorn': lambda: dull(pinnate_skin('thorn', '#3C4826', '#5F6B3E', '#59643E', pairs=5, gloss=0.34, shape=(128, 64), young='#56622F'), 0.6),
    'low': lambda: dull(pinnate_skin('low', '#4E5636', '#727852', '#6A7050', pairs=4, gloss=0.42, shape=(128, 64), young='#6A6F40'), 0.6),
    'coc': lambda: pinnate_skin('coc', '#6B7A38', '#93A05C', '#84915A', pairs=7, gloss=0.4, shape=(256, 128), young='#93983F'),
    'wind': lambda: dull(pinnate_skin('wind', '#374425', '#58653A', '#55603E', pairs=5, gloss=0.3, shape=(128, 64), young='#4E5B2C'), 0.6),
    'bang': lambda: pinnate_skin('bang', '#435C28', '#77904A', '#647846', pairs=9, gloss=0.34, shape=(256, 128), young='#5C7230', midrib=0.05),
    'bang_red': lambda: pinnate_skin('bang_red', '#8F3A1F', '#C08048', '#A05A38', pairs=9, gloss=0.4, shape=(256, 128), young='#B4722E', midrib=0.05),
    'hoa_leaf': lambda: pinnate_skin('hoa_leaf', '#4A6630', '#7C9454', '#6E8450', pairs=5, gloss=0.4, shape=(128, 64), young='#6C8440'),
    'bract': lambda: pinnate_skin('bract', '#9A1F62', '#B24A86', '#A83278', pairs=5, gloss=0.6, shape=(128, 64), vein_strength=0.4, mottle=0.3, young='#B03A80'),
    'bract_white': lambda: pinnate_skin('bract_white', '#DAD6C2', '#C6CBA4', '#D2CFBC', pairs=5, gloss=0.6, shape=(128, 64), vein_strength=0.4, mottle=0.15),
    'twig_dry': lambda: stem_skin('twig_dry', '#7A7266', '#4A4238'),
    'twig_pale': lambda: stem_skin('twig_pale', '#A39A88', '#6E6456'),
    'thorn_tip': lambda: stem_skin('thorn_tip', '#A08A64', '#5E4A34'),
    'pad': lambda: pad_paint('pad', '#66753F'),
    'pad_old': lambda: pad_paint('pad_old', '#7A7C52', 0.7),
    'spine': lambda: stem_skin('spine', '#C9B48A', '#8A6E48'),
    'fruit': lambda: stem_skin('fruit', '#8E2338', '#5E1A2E', gloss=0.4),
    'petal_yellow': lambda: pinnate_skin('petal_yellow', '#D8B22C', '#E6CE66', '#D0A62C', pairs=4, gloss=0.5, shape=(64, 64), vein_strength=0.2, mottle=0.2),
    'euph': lambda: stem_skin('euph', '#5A6E3C', '#3E4E2A', gloss=0.45),
    'agave': lambda: dull(blade_skin('agave', '#7F8E6A', '#94A07E', '#8A977A', shape=(512, 64), gloss=0.42, tip='#7A7450', tip_amount=0.5, streaks=0.25), 0.15),
    'agave_dead': lambda: dull(blade_skin('agave_dead', '#A08A62', '#B6A27A', '#8E7850', shape=(512, 64), gloss=0.8, tip='#6E5638', tip_amount=0.6, streaks=0.6), 0.3),
    'pandan': lambda: dull(blade_skin('pandan', '#5E6E46', '#808E60', '#74815E', shape=(512, 64), gloss=0.36, tip='#A09A64', tip_amount=0.7, streaks=0.3), 0.5),
    'pandan_dead': lambda: dull(blade_skin('pandan_dead', '#9A8460', '#B09A74', '#8E7856', shape=(512, 64), gloss=0.8, tip='#7E6846', tip_amount=0.6, streaks=0.6), 0.4),
    'drac': lambda: dull(blade_skin('drac', '#6E7E50', '#8C9A6C', '#7E8C66', shape=(256, 32), gloss=0.36, tip='#A29462', tip_amount=0.8, streaks=0.3), 0.5),
    'mast_wood': lambda: stem_skin('mast_wood', '#A08C68', '#6E5A40'),
    'capsule': lambda: stem_skin('capsule', '#7A6246', '#4A3828'),
    'straw': lambda: dull(blade_skin('straw_dry', '#A89A62', '#C2B482', '#A89A62', gloss=0.7, tip='#94834F', tip_amount=0.5, streaks=0.45), 0.55),
    'straw_old': lambda: dull(blade_skin('straw_old', '#8E8258', '#A3966C', '#8B7F4E', gloss=0.8, tip='#786C46', tip_amount=0.5, streaks=0.5), 0.5),
    'grass': lambda: dull(blade_skin('grass_scrub', '#7C7E48', '#979660', '#7C7E48', gloss=0.6, tip='#A89A62', tip_amount=0.8), 0.6),
}

BASES.update({'thorn': '#3C4826', 'low': '#4E5636', 'coc': '#6B7A38', 'wind': '#374425', 'bang': '#435C28', 'bang_red': '#8F3A1F', 'hoa_leaf': '#4A6630', 'bract': '#9A1F62', 'bract_white': '#DAD6C2'})

OUTLINE.update({
    # Stiff wedge with the widest place near the end, as many leaves of dry places have.
    'wedge': curve([(0, 0.02), (0.15, 0.08), (0.45, 0.2), (0.72, 0.29), (0.88, 0.22), (0.96, 0.1), (1, 0.0)]),
    # Fleshy sword: narrow above its foot, widest beyond the middle, long point.
    'sword': curve([(0, 0.05), (0.08, 0.036), (0.3, 0.036), (0.58, 0.042), (0.82, 0.028), (0.95, 0.009), (1, 0.0)]),
    'ribbon': curve([(0, 0.026), (0.1, 0.023), (0.5, 0.021), (0.8, 0.013), (0.94, 0.005), (1, 0.0)]),
})

# ------------------------------------------------------------------ twigs with small leaves


def foliate(bag, rng, sk, line, step, size, first=0.12, share=1.0, outline='wedge', width=1.0, shade=1.0, yellow=0.06, brown=0.04, face=(0, 0.55, 0.8), nv=4):
    """Leaves in two rows along a twig, each turned towards the light."""
    line = np.asarray(line, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    n = int(s[-1] * (1 - first) / step)
    for i in range(n):
        if rng.random() > share:
            continue
        at = s[-1] * first + (i + rng.uniform(-0.3, 0.3)) * step
        p = np.array([np.interp(at, s, line[:, c]) for c in range(3)])
        k = min(len(line) - 2, int(np.searchsorted(s, at)) - 1 if at > 0 else 0)
        t = unit(line[k + 1] - line[k])
        side = unit(np.cross(t, unit(np.asarray(face, float) + rng.normal(0, 0.3, 3)))) * (1 if i % 2 else -1)
        d = unit(t * rng.uniform(0.3, 0.9) + side + rng.normal(0, 0.25, 3))
        # Smaller towards the end of the twig, where they are young.
        ln = size * rng.uniform(0.7, 1.2) * (1 - 0.35 * at / s[-1])
        c = shade * rng.uniform(0.86, 1.14)
        leaf(bag, sk, p + d * ln * 0.12, d, np.asarray(face, float) + rng.normal(0, 0.35, 3), ln, outline, width, fold=rng.uniform(0.1, 0.5), droop=rng.uniform(0, 0.5), nu=1, nv=nv,
             tint=tone(rng, 0.14, 0.08, yellow=yellow, brown=brown, base=BASES[sk]) * [c, c, c, 1])


def thorns(bag, rng, line, count, length):
    for _ in range(count):
        k = int(rng.integers(1, len(line)))
        d = unit(np.cross(line[k] - line[k - 1], rng.normal(0, 1, 3)) + 1e-6)
        tube(bag, 'thorn_tip', [line[k], line[k] + d * length * rng.uniform(0.6, 1.2)], 0.0016, 0.0004, 3)


def twiggy(sk, height, width, mains, size, step, side=0.2, gap=0.055, share=1.0, spines=2, wood='twig_dry', kink=0.16, rise=0.3, lean=0.0, thick=0.0065, outline='wedge', lw=1.0, shade=1.0, **kw):
    """A branchlet of a shrub seen from the side: crooked grey twigs that fork again and again, small leaves along them."""
    def build(bag, rng):
        for j in range(mains):
            f = (j + 0.5) / mains - 0.5
            z = rng.uniform(-0.06, 0.06)
            x = f * 2 * (0.5 * width / height) + lean
            line = arc([0, 0, z * 0.2], [x * 1.15 + rng.normal(0, 0.05), 1, z], height * rng.uniform(0.74, 0.96) * (1 - 0.25 * abs(f)), [lean * 0.6 - x * 0.2, 0.1, 0], 12, kink * 0.5, rng)
            tube(bag, wood, line, thick, thick * 0.35, 5)
            if share > 0:
                foliate(bag, rng, sk, line[6:], step, size, share=share, outline=outline, width=lw, shade=shade, **kw)
            if spines:
                thorns(bag, rng, line, spines * 3, 0.018)
            total = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
            n = max(2, int(total * 0.8 / gap))
            for i in range(n):
                t = 0.18 + 0.8 * (i + rng.uniform(0, 0.6)) / n
                k = min(11, int(t * 12))
                p = line[k] + (line[k + 1] - line[k]) * (t * 12 - k)
                sgn = -1 if (i + j) % 2 else 1
                d = unit([sgn * rng.uniform(0.5, 1.0) + x * 0.5, rng.uniform(0.35, 0.95), rng.normal(0, 0.55)])
                ln = side * rng.uniform(0.5, 1.15) * (1.1 - 0.55 * t)
                tw = arc(p, d, ln, [0, rise, 0], 6, kink, rng)
                tube(bag, wood, tw, thick * 0.42, thick * 0.2, 4)
                dark = shade * (0.78 + 0.28 * smooth(-0.1, 0.12, tw[-1][2]))
                if share > 0:
                    foliate(bag, rng, sk, tw, step, size, share=share, outline=outline, width=lw, shade=dark, **kw)
                if spines:
                    thorns(bag, rng, tw, spines, 0.014)
                if ln > side * 0.7:
                    q = tw[3]
                    t2 = arc(q, unit(d + [rng.normal(0, 0.8), 0.4, rng.normal(0, 0.5)]), ln * 0.55, [0, rise, 0], 4, kink, rng)
                    tube(bag, wood, t2, thick * 0.3, thick * 0.17, 3)
                    if share > 0:
                        foliate(bag, rng, sk, t2, step, size * 0.95, first=0.05, share=share, outline=outline, width=lw, shade=dark, **kw)
        return 'base'
    return build


def cushion(sk, radius, tips, length, size, step, behind=0.6, wood='twig_dry', outline='wedge', lw=1.0, flowers=None, **kw):
    """The surface of a shrub seen straight from outside: twig ends that point at the viewer and outwards, darker ones deeper down."""
    def build(bag, rng):
        turn = rng.uniform(0, TAU)
        for depth, n, dark in ((-0.13, int(tips * behind), 0.5), (0.0, tips, 1.0)):
            for r, p in dome_tips(rng, n, radius * (0.92 if depth else 1.0), lift=0.16, jitter=0.5):
                a = math.atan2(p[1], p[0])
                k = 0.88 + 0.12 * math.cos(3 * a + turn) + 0.1 * math.cos(5 * a - turn)
                p = p * [k, k, 1] + [0, 0, depth]
                out = unit([p[0] / radius * 1.1 + rng.normal(0, 0.3), p[1] / radius * 1.1 + rng.normal(0, 0.3) + 0.1, 0.55])
                line = arc(p - out * length, out, length, rng.normal(0, 0.3, 3), 5, 0.1, rng)
                tube(bag, wood, line, 0.003, 0.0014, 4, tint=(dark, dark, dark, 0))
                foliate(bag, rng, sk, line, step, size, first=0.1, outline=outline, width=lw, shade=dark * (0.86 + 0.24 * (1 - r)), face=(0, 0.25, 1.0), **kw)
        return 'centre'
    return build


def mass(sk, width, height, twigs, size, step, length=0.3, lobes=4, wood='twig_dry', outline='wedge', lw=1.0, share=1.0, limbs=7, under=0.55, accent=None, **kw):
    """A whole limb of a shrub for the middle and far levels: uneven lumps with sky between them on a fan of grey wood. Leaves are drawn larger."""
    def build(bag, rng):
        foot = np.array([0, -height * 0.5, -0.1])
        blobs = []
        for i in range(lobes):
            x = ((i + 0.5) / lobes - 0.5) * width * 0.66 + rng.normal(0, width * 0.03)
            blobs.append((x, height * (0.1 + 0.16 * (1 - abs(x) / (0.5 * width)) + rng.uniform(-0.1, 0.1)), width * rng.uniform(0.17, 0.24), height * rng.uniform(0.2, 0.3)))
        ends = []
        for i in range(limbs):
            b = blobs[i % lobes]
            q = np.array([b[0] + rng.normal(0, b[2] * 0.4), b[1] + rng.normal(0, b[3] * 0.4), rng.uniform(-0.2, 0.05)])
            line = arc(foot, q - foot + [0, 0.3 * height, 0], np.linalg.norm(q - foot) * 1.05, (q - foot) * [0.6, -0.2, 0], 9, 0.08, rng)
            tube(bag, wood, line, 0.011, 0.004, 4, tint=(0.72, 0.72, 0.72, 0))
            ends += list(line[4:])
        ends = np.array(ends)
        for layer, n, dark in ((-0.2, int(twigs * under), 0.5), (0.0, twigs, 1.0)):
            for i in range(n):
                b = blobs[int(rng.integers(lobes))]
                a, r = rng.uniform(0, TAU), math.sqrt(rng.random())
                p = np.array([b[0] + math.cos(a) * r * b[2], b[1] + math.sin(a) * r * b[3] * (1.0 if math.sin(a) > 0 else 1.25), layer + rng.normal(0, 0.05)])
                out = unit([(p[0] - b[0]) / b[2] * 0.8 + rng.normal(0, 0.35), 0.45 + (p[1] - b[1]) / b[3] * 0.5 + rng.normal(0, 0.25), rng.uniform(0, 0.8)])
                line = arc(p - out * length * 0.5, out, length * rng.uniform(0.7, 1.2), [0, 0.2, 0], 5, 0.12, rng)
                near = ends[np.argmin(np.linalg.norm(ends - line[0], axis=1))]
                if np.linalg.norm(near - line[0]) < 0.4 * height:
                    tube(bag, wood, [near, line[0]], 0.0045, 0.003, 3, tint=(0.62 * dark + 0.2,) * 3 + (0,))
                tube(bag, wood, line, 0.0035, 0.002, 3)
                high = float(smooth(-0.35, 0.45, p[1] / height))
                if share > 0:
                    s2 = accent if accent and layer == 0 and rng.random() < 0.55 + 0.3 * high else sk
                    foliate(bag, rng, s2, line, step, size, first=0.0, share=share, outline='heart' if s2 == accent else outline, width=lw, shade=dark * (0.74 + 0.4 * high), nv=3, **kw)
        return 'centre'
    return build


def bare(height, width, stems, dead=0.0):
    """Leafless grey thorn wood, twig upon twig; a few curled leaves still hang on."""
    def build(bag, rng):
        def grow(p, d, ln, r, depth):
            line = arc(p, d, ln, [rng.normal(0, 0.25), 0.12, rng.normal(0, 0.2)], 6, 0.17, rng)
            c = rng.uniform(0.75, 1.15)
            tube(bag, 'twig_pale' if rng.random() < 0.35 else 'twig_dry', line, r, r * 0.55, 5 if r > 0.004 else 3, tint=(c, c, c, 0))
            thorns(bag, rng, line, 3, 0.02)
            if dead and depth < 2 and rng.random() < dead:
                foliate(bag, rng, 'low', line, 0.05, 0.03, brown=0.85, yellow=0.1)
            if depth == 0:
                return
            for i in range(4 if depth > 1 else 5):
                k = int(rng.integers(1, 7))
                dd = unit(line[k] - line[k - 1])
                grow(line[k], unit(dd * 0.8 + [rng.choice([-1, 1]) * rng.uniform(0.4, 1.1), rng.uniform(-0.05, 0.5), rng.normal(0, 0.45)]), ln * rng.uniform(0.42, 0.68), max(0.0016, r * 0.55), depth - 1)
        for j in range(stems):
            x = ((j + 0.5) / stems - 0.5) * width / height * 1.5
            grow(np.array([x * 0.06, 0, 0.0]), unit([x, 1, rng.normal(0, 0.15)]), height * 0.6, 0.0085, 3)
        return 'base'
    return build


# ------------------------------------------------------------------ trees


def coc_leaf(bag, rng, base, d, normal, length, shade=1.0, size=0.085, pairs=4, coarse=False):
    """Pinnate leaf of Lannea with a few broad leaflets."""
    side, d, n = frame(d, normal)
    bend = rng.uniform(0.5, 1.2)
    pts = [np.asarray(base, float)]
    dirs = []
    m = pairs + 2
    for i in range(m):
        t = unit(d * math.cos(bend * (i / m) ** 1.2) - n * math.sin(bend * (i / m) ** 1.2) * 0.7 - np.array([0, 0.25 * i / m, 0]))
        dirs.append(t)
        pts.append(pts[-1] + t * length / m)
    tube(bag, 'twig_green', pts, 0.0032, 0.0016, 3)
    col = tone(rng, 0.13, 0.08, yellow=0.08, brown=0.01, base=BASES['coc'])
    for i in range(2, m):
        for sgn in (-1, 1):
            dd = unit(dirs[i] * 0.45 + side * sgn - np.array([0, rng.uniform(0.1, 0.45), 0]))
            c = shade * rng.uniform(0.85, 1.15)
            leaf(bag, 'coc', pts[i], dd, n + side * sgn * 0.3 + rng.normal(0, 0.15, 3), size * rng.uniform(0.8, 1.15), 'leaflet', 0.95, fold=0.2, droop=rng.uniform(0.2, 0.7), nu=1, nv=4 if coarse else 6, tint=col * [c, c, c, 1])
    leaf(bag, 'coc', pts[-1], dirs[-1], n, size * 1.1, 'leaflet', 0.95, fold=0.2, droop=0.5, nu=1, nv=5, tint=col * [shade, shade, shade, 1])


def coc_spray(bag, rng):
    """Thick knobbly twigs that stay bare to their very ends, and there a tuft of drooping leaves."""
    main = arc([0, 0, 0], [0.05, 1, 0], 0.4, [0, 0, 0], 6, 0.08, rng)
    tube(bag, 'twig_pale', main, 0.013, 0.01, 6)
    ends = []
    for i, (x, y) in enumerate(((-0.46, 0.4), (-0.24, 0.62), (0.03, 0.7), (0.29, 0.58), (0.47, 0.34))):
        a = main[3 + min(3, i % 4)]
        e = np.array([x + rng.normal(0, 0.03), y + rng.normal(0, 0.03), rng.uniform(-0.18, 0.18)])
        line = arc(a, (e - a) * [1.5, 0.6, 1], np.linalg.norm(e - a) * 1.02, [-x * 0.7, 0.8, 0], 7, 0.07, rng)
        tube(bag, 'twig_pale', line, 0.0085, 0.0065, 6)
        ends.append((line[-1], unit(line[-1] - line[-2])))
    for p, d in sorted(ends, key=lambda e: e[0][2]):
        for i in range(9):
            a = i * 2.39996
            o = unit([math.cos(a), 0.6 - 0.1 * i, math.sin(a) * 0.9])
            coc_leaf(bag, rng, p - d * 0.01 * i, unit(d * 0.4 + o), UP2 + [0, 0, 0.5], rng.uniform(0.2, 0.32), size=0.078, shade=0.85 + 0.2 * smooth(-0.15, 0.15, p[2] + o[2] * 0.2))
    return 'base'


UP2 = np.array([0.0, 1.0, 0.0])


def coc_mass(bag, rng):
    """Part of the crown: separate tufts at different heights on a fork of pale wood."""
    foot = np.array([0, -0.82, 0])
    spots = []
    for _ in range(400):
        q = rng.uniform(-1, 1, 2) * [1.0, 0.58]
        if (q[0] / 1.0) ** 2 + ((q[1] - 0.05) / 0.58) ** 2 < 1 and all(np.hypot(*((q - s) * [1, 1.25])) > rng.uniform(0.26, 0.36) for s in spots):
            spots.append(q)
    for q in sorted(spots, key=lambda q: q[1]):
        p = np.array([q[0], q[1], rng.uniform(-0.25, 0.2)])
        mid = foot * [1, 0.45, 1] + [q[0] * 0.35, 0.1, 0]
        tube(bag, 'twig_pale', arc(foot, mid - foot, np.linalg.norm(mid - foot), [q[0] * 0.3, 0, 0], 5, 0.05, rng), 0.018, 0.011, 5, tint=(0.9, 0.9, 0.9, 0))
        tube(bag, 'twig_pale', arc(mid, p - mid + [0, 0.1, 0], np.linalg.norm(p - mid), (p - mid) * [0.4, -0.2, 0], 6, 0.06, rng), 0.01, 0.006, 5)
        for i in range(9):
            a = i * 2.39996 + q[0]
            coc_leaf(bag, rng, p, unit([math.cos(a), 0.5 - 0.09 * i, math.sin(a)]), UP2 + [0, 0, 0.5], rng.uniform(0.26, 0.36), shade=(0.72 + 0.4 * smooth(-0.5, 0.5, q[1])), size=0.115, pairs=3, coarse=True)
    return 'centre'


def bang_tuft(bag, rng, p, axis, n, length, red=0.05, shade=1.0, nv=10, spread=(0.45, 1.5)):
    """Rosette of an Indian almond: big leaves, broadest near the end, standing up like a shuttlecock; one or two have turned red."""
    axis = unit(axis)
    a, _, b = frame(axis, [0.31, 0.2, 0.93] if abs(axis[2]) < 0.9 else [0.2, 0.97, 0.1])
    turn = rng.uniform(0, TAU)
    for i in range(n - 1, -1, -1):
        t = (i + 0.5) / n
        inc = spread[0] + (spread[1] - spread[0]) * t + rng.normal(0, 0.1)
        az = turn + i * 2.39996
        out = a * math.cos(az) + b * math.sin(az)
        d = unit(axis * math.cos(inc) + out * math.sin(inc))
        sk = 'bang_red' if rng.random() < red * (0.4 + 1.6 * t) else 'bang'
        c = shade * rng.uniform(0.85, 1.12)
        leaf(bag, sk, np.asarray(p) + d * 0.015, d, axis - d * np.dot(axis, d) + rng.normal(0, 0.12, 3), length * (0.6 + 0.5 * min(1, 1.6 * t)) * rng.uniform(0.88, 1.1), 'obovate', 1.12, fold=rng.uniform(0.15, 0.4), droop=rng.uniform(0.15, 0.7),
             wave=0.012, waves=2, nu=1, nv=nv, tint=tone(rng, 0.11, 0.07, yellow=0.03 if sk == 'bang' else 0, base=BASES[sk]) * [c, c, c, 1], phase=rng.uniform(0, 6))


def bang_flat(tips, radius, squash, leaves, size, behind=0.5):
    """A tier of the tree from above: rosettes side by side."""
    def build(bag, rng):
        for i in range(5):
            a = i / 5 * TAU
            tube(bag, 'twig_dry', arc([0, 0, -0.2], [math.cos(a), math.sin(a) * squash, 0.1], radius * 0.9, [0, 0, 0.1], 6, 0.05, rng), 0.012, 0.005, 5, tint=(0.8, 0.8, 0.8, 0))
        for depth, n, dark in ((-0.15, int(tips * behind), 0.55), (0, tips, 1.0)):
            for r, p in dome_tips(rng, n, radius, lift=0.12, jitter=0.4):
                bang_tuft(bag, rng, p * [1, squash, 1] + [0, 0, depth], [p[0] / radius * 0.5, p[1] / radius * 0.5 + 0.1, 1], leaves, size, shade=dark * (0.9 + 0.15 * (1 - r)), nv=9)
        return 'centre'
    return build


def bang_side(width, height, tufts, leaves, size, mode='base'):
    """A branch from the side: nearly level wood, rosettes standing up from it."""
    def build(bag, rng):
        line = arc([0, 0, 0], [0.1, 1, 0], height * 0.72, [0.25, 0.05, 0], 9, 0.05, rng)
        tube(bag, 'twig_dry', line, 0.011, 0.005, 5)
        for i in range(tufts):
            t = 0.3 + 0.7 * i / (tufts - 1)
            k = min(8, int(t * 9))
            sgn = -1 if i % 2 else 1
            last = i == tufts - 1
            d = unit([0, 1, 0]) if last else unit([sgn * rng.uniform(0.7, 1.1), rng.uniform(0.4, 0.8), rng.normal(0, 0.4)])
            tw = arc(line[k], d, (0.05 if last else rng.uniform(0.3, 0.42)) * width, [0, 0.4, 0], 5, 0.05, rng)
            tube(bag, 'twig_dry', tw, 0.006, 0.0045, 4)
            bang_tuft(bag, rng, tw[-1], unit(tw[-1] - tw[-2] + np.array([0, 0.35, 0.35])), leaves, size)
        return mode
    return build


def bougain(sk, height, canes, clusters, bract=0.036, green=0.5):
    """Arching canes of a bougainvillea: green below, the outer half hidden under papery bracts in threes."""
    def build(bag, rng):
        for j in range(canes):
            f = (j + 0.5) / canes - 0.5
            line = arc([0, 0, rng.uniform(-0.03, 0.03)], [f * 1.5, 1, rng.uniform(-0.2, 0.3)], height * rng.uniform(0.78, 0.98), [f * 1.4, -0.35, 0.1], 14, 0.05, rng)
            tube(bag, 'twig_green', line, 0.005, 0.0022, 4)
            foliate(bag, rng, 'hoa_leaf', line, 0.026, 0.056, share=green + 0.35, outline='elliptic', width=1.35, yellow=0.04, brown=0.01, nv=5)
            for i in range(clusters):
                t = 0.24 + 0.76 * (i + rng.random()) / clusters
                k = min(13, int(t * 14))
                p = line[k] + rng.normal(0, 0.042, 3) * [1, 1, 1.2]
                tube(bag, 'twig_green', [line[k], p], 0.0016, 0.001, 3)
                papers(bag, rng, sk, p, bract * rng.uniform(0.85, 1.2), 0.85 + 0.25 * smooth(-0.05, 0.08, p[2]))
        return 'base'
    return build


def papers(bag, rng, sk, p, size, shade, nv=7):
    face = unit([rng.normal(0, 0.7), 0.3 + rng.normal(0, 0.5), 0.9])
    a, _, b = frame(face, [0.1, 1, 0.1])
    turn = rng.uniform(0, TAU)
    for i in range(3):
        az = turn + i / 3 * TAU
        c = shade * rng.uniform(0.85, 1.15)
        d = unit(a * math.cos(az) + b * math.sin(az) + face * rng.uniform(0.3, 0.8))
        leaf(bag, sk, p, d, face, size, 'leaflet', 1.75, fold=0.3, droop=rng.uniform(0.2, 0.7), wave=0.02, nu=1, nv=nv, tint=(c, c * rng.uniform(0.9, 1.05), c, 0))
    tube(bag, 'bract_white', [p, p + face * size * 0.45], size * 0.05, size * 0.09, 3)


def bougain_mass(sk, width, height, tufts):
    def build(bag, rng):
        lobes = [(rng.uniform(0, TAU), w) for w in (0.14, 0.1)]
        for layer, n, dark in ((-0.15, tufts // 2, 0.5), (0, tufts, 1.0)):
            for r, p in dome_tips(rng, n, 0.5, lift=0.3, jitter=0.5):
                a = math.atan2(p[1], p[0])
                k = 1 + lobes[0][1] * math.cos(3 * (a - lobes[0][0])) + lobes[1][1] * math.cos(5 * (a - lobes[1][0]))
                q = np.array([p[0] * width * k, p[1] * height * k, layer + p[2] * 0.4])
                out = unit([p[0] * 1.6, p[1] * 1.6 + 0.5, 0.7])
                line = arc(q - out * 0.12, out, 0.2, [0, -0.2, 0], 4, 0.08, rng)
                foliate(bag, rng, 'hoa_leaf', line, 0.03, 0.075, outline='elliptic', width=1.35, shade=dark * (0.8 + 0.25 * (p[1] + 0.5)), face=(0, 0.35, 0.9), nv=3)
                if layer == 0 and rng.random() < 0.86:
                    for _ in range(5):
                        papers(bag, rng, sk, line[-1] + rng.normal(0, 0.05, 3), 0.056, 0.8 + 0.35 * (p[1] + 0.5), nv=5)
        return 'centre'
    return build


# ------------------------------------------------------------------ prickly pear, spurge, dragon tree, agave, pandanus


def joint(bag, rng, foot, up, face, length, width, age=0.4, spines=1.0, spine=0.03, shade=1.0, fruits=0, flowers=0):
    """One flat joint, about as thick as a finger, with tufts of long spines in slanting rows."""
    side, up, face = frame(up, face)
    n, m = 16, 16
    v = 0.5 - 0.5 * np.cos(np.linspace(0, 1, n + 1) * math.pi)
    # Egg-shaped, narrow at its foot, round above.
    half = np.maximum(np.sqrt(np.maximum(0, 1 - (2 * v ** 0.86 - 1) ** 2)) * 0.5, 0.11 * (1 - v) ** 6)
    half[-1] = 0.004
    ang = np.arange(m + 1) / m * TAU
    warp_ = rng.normal(0, 0.06)
    sk = 'pad_old' if age > 0.62 else 'pad'
    V, A = np.meshgrid(v, ang, indexing='ij')
    W = half[:, None] * width
    x, z = np.cos(A) * W, np.sin(A) * W * 0.13 * (1 + 0.5 * age) + warp_ * width * (V - 0.4) ** 2
    pts = np.asarray(foot) + (V * length)[..., None] * up + x[..., None] * side + z[..., None] * face
    i = np.arange(n)[:, None] * (m + 1) + np.arange(m)[None, :]
    faces = np.stack([i, i + 1, i + m + 2, i + m + 1], -1).reshape(-1, 4)
    o = rng.uniform(0.0, 0.4, 2)
    uv = np.stack([(x / 0.3 + 0.5) * 0.55 + o[0], V * length / 0.3 * 0.55 + o[1]], -1).reshape(-1, 2) % 1.0
    k = shade * rng.uniform(0.86, 1.14)
    young = np.array([1.05, 1.08, 0.86]) if age < 0.2 else np.array([1.0, 1.0, 1.0])
    bag.add(pts.reshape(-1, 3), faces, uv, np.append(young * k, 0.0), sk)

    def spray(p, normal, reach):
        # Several spines of unequal length from one cushion.
        for _ in range(int(rng.integers(2, 5))):
            d = unit(normal + rng.normal(0, 0.55, 3))
            c = rng.uniform(0.75, 1.2)
            tube(bag, 'spine', [p, p + d * reach * rng.uniform(0.5, 1.25)], 0.0011, 0.0003, 3, tint=(c, c, c, 0))
    if spines > 0:
        gap = 0.036
        for i in range(-4, 5):
            for j in range(9):
                y = (j + 0.5 * (i % 2)) * gap / length + 0.08
                if y > 0.96:
                    continue
                w = np.interp(y, v, half) * width
                q = i * gap * 0.62
                if abs(q) > w * 0.92 or rng.random() > spines:
                    continue
                bulge = 0.13 * w * math.sqrt(max(0, 1 - (q / w) ** 2)) * (1 + 0.5 * age)
                p = np.asarray(foot) + up * y * length + side * q + face * (bulge + warp_ * width * (y - 0.4) ** 2)
                spray(p, face * 0.9 + side * (q / w) * 0.9 + up * 0.15, spine)
        for a in np.linspace(-2.3, 2.3, 17):
            y = 0.5 + 0.48 * math.cos(a)
            w = np.interp(y, v, half) * width
            p = np.asarray(foot) + up * y * length + side * math.copysign(w, a)
            spray(p, up * math.cos(a) + side * math.sin(a), spine)
    for i in range(fruits):
        a = (i - (fruits - 1) / 2) * 0.42 + rng.normal(0, 0.06)
        y = 0.5 + 0.49 * math.cos(a)
        p = np.asarray(foot) + up * y * length + side * math.sin(a) * width * 0.4
        d = unit(up * math.cos(a) + side * math.sin(a) + rng.normal(0, 0.12, 3))
        c = rng.uniform(0.8, 1.2)
        # Pear-shaped, with a dimple where the flower was.
        size = rng.uniform(0.85, 1.15)
        for a0, a1, r0, r1 in ((-0.004, 0.012, 0.0075, 0.0115), (0.012, 0.026, 0.0115, 0.0135), (0.026, 0.036, 0.0135, 0.0118), (0.036, 0.039, 0.0118, 0.006)):
            tube(bag, 'fruit', [p + d * a0 * size, p + d * a1 * size], r0 * size, r1 * size, 9, tint=(c, c, c, 0))
    for i in range(flowers):
        a = (i - (flowers - 1) / 2) * 0.6 + rng.normal(0, 0.1)
        y = 0.5 + 0.49 * math.cos(a)
        p = np.asarray(foot) + up * y * length + side * math.sin(a) * width * 0.4
        d = unit(up * math.cos(a) + side * math.sin(a) + rng.normal(0, 0.15, 3))
        tube(bag, 'pad', [p, p + d * 0.014, p + d * 0.028], 0.007, 0.0105, 8)
        fa, _, fb = frame(d, [0.1, 0.2, 0.95])
        for ring_, tilt, n2 in ((1.0, 0.75, 8), (0.7, 0.4, 6)):
            for j in range(n2):
                az = j / n2 * TAU + ring_
                o2 = fa * math.cos(az) + fb * math.sin(az)
                c = rng.uniform(0.85, 1.15)
                leaf(bag, 'petal_yellow', p + d * 0.026 + o2 * 0.006, unit(d * 0.8 + o2 * tilt), d, 0.036 * ring_, 'obovate', 1.8, fold=0.2, droop=-0.3, nu=1, nv=6, tint=(c, c * 0.95, c, 0))


def pad_cell(age, fruits=0, flowers=0):
    def build(bag, rng):
        joint(bag, rng, [0, 0, 0], [0, 1, 0], [0, 0, 1], 0.235, 0.183, age, fruits=fruits, flowers=flowers)
        return 'base'
    return build


def pear_group(count, stems, height, spread):
    """The whole clump from the side for the far levels: joints of all sizes in all positions, dark gaps between them."""
    def build(bag, rng):
        pads = prickly_pear(rng, stems, count, height, spread, size=0.25, flat=0.45)
        order = sorted(pads, key=lambda p: p.centre[2])
        for p in order:
            depth = float(smooth(-spread * 0.45, spread * 0.4, p.centre[2]))
            joint(bag, rng, p.foot, p.up, p.face, p.length, p.width, p.age, spines=0.5, spine=0.034, shade=0.62 + 0.42 * depth, fruits=int(rng.integers(2, 5)) if p.age < 0.25 and rng.random() < 0.16 else 0,
                  flowers=1 if p.age < 0.25 and rng.random() < 0.12 else 0)
        return 'base'
    return build


def candelabra(bag, rng):
    """Euphorbia antiquorum from the side: every arm turns up, three or four wings each, pinched every hand's breadth."""
    def arm(line, r):
        s = np.linspace(0, 1, 30)
        k = np.linspace(0, 1, len(line))
        c = np.stack([np.interp(s, k, line[:, i]) for i in range(3)], -1)
        length = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        rr = r * (0.72 + 0.28 * np.abs(np.sin(s * length / 0.22 * math.pi)) ** 0.5) * np.sqrt(np.clip((1.002 - s) * length / 0.07, 0, 1))
        turn = rng.uniform(0, TAU)
        for w in range(4):
            a = turn + w / 4 * TAU
            o = np.array([math.cos(a), 0, math.sin(a)])
            if o[2] < -0.75:
                continue
            q = np.stack([c - o * 0.0, c + o * rr[:, None] * 0.5, c + o * rr[:, None]], 1)
            n = 30
            i = np.arange(n - 1)[:, None] * 3 + np.arange(2)[None, :]
            f = np.stack([i, i + 1, i + 4, i + 3], -1).reshape(-1, 4)
            c2 = 0.7 + 0.4 * max(0.0, o[2]) + 0.15 * o[0]
            tint = np.ones((n * 3, 4)) * [c2, c2, c2, 0]
            tint[::3, :3] *= 0.6
            tint[2::3, :3] *= 1.18
            bag.add(q.reshape(-1, 3), f, np.stack([np.tile([0.1, 0.5, 0.9], n), np.repeat(s * length * 2, 3)], -1), tint, 'euph')
    trunk = arc([0, 0, 0], [0.03, 1, 0], 1.1, [0.05, 0, 0], 8, 0.03, rng)
    tube(bag, 'twig_dry', trunk, 0.075, 0.055, 9, tint=(0.8, 0.8, 0.8, 0))
    for tier in range(5):
        y = trunk[4 + min(4, tier)]
        for j in range(6 if tier < 4 else 4):
            a = tier * 0.9 + j / 6 * TAU
            o = np.array([math.cos(a), 0, math.sin(a) * 0.6])
            out = (0.98 - 0.15 * tier) * rng.uniform(0.72, 1.12)
            top = (1.25 + 0.3 * tier) * rng.uniform(0.75, 1.05)
            mid = y + o * out * 0.8 + [0, 0.12, 0]
            end = y + o * out + [0, top, 0]
            t = np.linspace(0, 1, 9)[:, None]
            line = (1 - t) ** 2 * y + 2 * t * (1 - t) * mid + t * t * end
            arm(line, 0.062)
            for _ in range(2):
                k = int(rng.integers(3, 7))
                b = a + rng.uniform(-1.4, 1.4)
                o2 = np.array([math.cos(b), 0, math.sin(b) * 0.6])
                e = line[k] + o2 * 0.22 + [0, rng.uniform(0.45, 0.95), 0]
                arm((1 - t) ** 2 * line[k] + 2 * t * (1 - t) * (line[k] + o2 * 0.24) + t * t * e, 0.052)
    return 'base'


def sword_star(blades, length, width, sk, droop, side=True, old=0.12, old_skin='straw_old', outline='blade'):
    """Head of narrow leaves around a stem end, from the side."""
    def build(bag, rng):
        for i in range(blades):
            t = (i + 0.5) / blades
            # From the drooping old ones at the bottom to the upright young ones on top.
            el = -0.85 + 2.2 * t ** 0.9
            a = i * 2.39996
            d = unit([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el) * 0.8])
            sk2 = old_skin if t < old * 2 and rng.random() < 0.6 else sk
            c = rng.uniform(0.8, 1.15) * (0.72 + 0.36 * t)
            leaf(bag, sk2, d * 0.02 + [0, 0.06 * (t - 0.5), 0], d, np.cross(np.cross(d, UP2), d) + rng.normal(0, 0.15, 3), length * rng.uniform(0.8, 1.1) * (1 - 0.25 * smooth(0.8, 1, t)), outline, width, fold=0.35, droop=droop * rng.uniform(0.5, 1.4), nu=1, nv=9,
                 tint=(c, c, c * 0.97, 0))
        return 'centre'
    return build


def single(sk, length, outline, width, teeth=0, tooth=0.006, crumple=0.0, spine=False, fold=0.35):
    """One long leaf laid flat, with the teeth of its margin."""
    def build(bag, rng):
        leaf(bag, sk, [0, 0, 0], [0, 1, 0], [0, 0, 1], length, outline, width, fold=fold, droop=0.0, wave=crumple, waves=5, nu=2, nv=30)
        w = OUTLINE[outline]
        for i in range(teeth):
            t = 0.05 + 0.88 * i / teeth
            for sgn in (-1, 1):
                p = np.array([sgn * float(w(t)) * width * length * math.cos(fold), t * length, float(w(t)) * width * length * math.sin(fold)])
                tube(bag, 'thorn_tip', [p - [sgn * 0.002, 0, 0], p + [sgn * tooth, tooth * 0.8, 0]], 0.0018, 0.0006, 3)
        if spine:
            tube(bag, 'capsule', [[0, length * 0.975, 0.001], [0, length * 1.012, 0.001]], 0.0028, 0.0008, 4)
        return 'base'
    return build


def dead_leaf(length, width):
    """Leaf that dried on the plant: folded together, bent and torn."""
    def build(bag, rng):
        for i in range(3):
            leaf(bag, 'agave_dead', [rng.normal(0, 0.004), 0, 0.004 * i], unit([rng.normal(0, 0.03), 1, 0]), [rng.normal(0, 0.4), 0, 1], length * rng.uniform(0.75, 1.0), 'sword', width * rng.uniform(0.7, 1.0), fold=0.9, droop=rng.uniform(-0.15, 0.15), twist=rng.normal(0, 0.5), wave=0.012, waves=6, nu=1, nv=22,
                 tint=(rng.uniform(0.8, 1.1),) * 3 + (0,))
        return 'base'
    return build


def mast_top(bag, rng):
    """The upper part of an agave's dead flower mast: level side branches, each with a tray of dry capsules and bulbils."""
    H = 1.62
    stem = arc([0, 0, 0], [0.01, 1, 0], H, [0.04, 0, 0], 16, 0.008, rng)
    tube(bag, 'mast_wood', stem, 0.022, 0.006, 7)
    for i in range(17):
        t = 0.1 + 0.9 * i / 16
        k = min(15, int(t * 16))
        a = i * 2.39996
        ln = 0.46 * (1.05 - 0.72 * t) * rng.uniform(0.85, 1.15)
        d = unit([math.cos(a), 0.25, math.sin(a) * 0.7])
        line = arc(stem[k], d, ln, [0, 0.8, 0], 7, 0.05, rng)
        tube(bag, 'mast_wood', line, 0.0075, 0.0035, 5)
        for j in range(16):
            b = rng.uniform(0, TAU)
            q = line[int(rng.integers(4, 8))]
            e = q + unit([math.cos(b), rng.uniform(0.3, 1.2), math.sin(b)]) * rng.uniform(0.04, 0.085)
            tube(bag, 'mast_wood', [q, e], 0.0025, 0.0018, 3)
            c = rng.uniform(0.75, 1.25)
            tube(bag, 'capsule', [e, e + (e - q) * 0.15, e + (e - q) * 0.42], 0.0095, 0.004, 5, tint=(c, c, c, 0))
    return 'base'


def pandan_head(bag, rng):
    """A head of pandanus with the rag of old leaves under it."""
    for i in range(12):
        a = i * 2.39996
        d = unit([math.cos(a) * 0.45, -1, math.sin(a) * 0.4])
        c = rng.uniform(0.7, 1.05)
        leaf(bag, 'pandan_dead', [math.cos(a) * 0.05, -0.05, math.sin(a) * 0.05], d, [math.cos(a), 0.2, 0.6], rng.uniform(0.45, 0.75), 'ribbon', 1.5, fold=0.6, droop=0.3, twist=rng.normal(0, 0.4), nu=1, nv=8, tint=(c, c, c, 0))
    for i in range(52):
        t = (i + 0.5) / 52
        el = -0.1 + 1.45 * t
        a = i * 2.39996
        d = unit([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el) * 0.8])
        c = rng.uniform(0.82, 1.15) * (0.7 + 0.4 * t)
        leaf(bag, 'pandan', d * 0.05 + [0, 0.12 * (t - 0.5), 0], d, np.cross(np.cross(d, UP2), d) + rng.normal(0, 0.1, 3), rng.uniform(1.0, 1.3) * (1 - 0.3 * t), 'ribbon', 1.35, fold=0.55, droop=rng.uniform(1.0, 2.2) * (1.05 - 0.5 * t), nu=1, nv=14, tint=(c, c, c * 0.96, 0))
    return 'centre'


# ------------------------------------------------------------------ straw grass


def straw(height, blades, stems, spread, heads=0.5, green=0.08, old=0.35):
    """A tuft that dried where it stood: old grey blades bent over at the bottom, pale thin stems with open heads above."""
    def build(bag, rng):
        for i in range(blades):
            x = rng.normal(0, 1) * spread * 0.15
            a = rng.normal(0, 0.5) + x / spread * 1.3
            r = rng.random()
            sk = 'grass' if r < green else 'straw_old' if r < green + old else 'straw'
            k = rng.uniform(0.75, 1.2)
            leaf(bag, sk, [x, 0, rng.uniform(-0.05, 0.05)], [math.sin(a), math.cos(a), rng.normal(0.05, 0.3)], [-math.sin(a) * 1.2, 0.5, 0.75], height * rng.uniform(0.32, 0.86), 'blade', rng.uniform(0.75, 1.15), fold=0.3, droop=rng.uniform(0.6, 2.9), twist=rng.normal(0, 0.7), nu=1, nv=8, tint=(k * 1.02, k, k * 0.95, 0.2))
        for i in range(stems):
            x = rng.normal(0, 1) * spread * 0.13
            a = x / spread * 1.2 + rng.normal(0.04, 0.2)
            line = arc([x, 0, rng.uniform(-0.05, 0.05)], [math.sin(a), math.cos(a), rng.normal(0, 0.15)], height * rng.uniform(0.7, 1.0), [a * 0.6 + 0.08, -0.12, 0], 9, 0.02, rng)
            k = rng.uniform(0.85, 1.25)
            tube(bag, 'straw', line, 0.0016, 0.0009, 3, tint=(k, k, k, 0.3))
            if rng.random() < heads:
                for j in range(11):
                    q = line[6] + (line[-1] - line[6]) * (j / 11)
                    leaf(bag, 'hair', q, [math.sin(a) + rng.normal(0, 0.5), 1, rng.normal(0, 0.4)], [0, 0, 1], height * 0.075, 'blade', 4.0, droop=0.5, nu=1, nv=3, tint=(1.12 * k, 1.0 * k, 0.74 * k, 0.4))
        return 'base'
    return build


# Real size of the pictures in metres: the width of centred cells, the height of the others.
REACH = {
    'thorn_spr1': 0.78, 'thorn_spr2': 0.78, 'thorn_top': 0.72, 'thorn_far': 1.5, 'bare_spr': 0.95, 'bare_far': 1.25, 'low_spr': 0.5, 'low_top': 0.52, 'low_far': 1.05,
    'wind_spr': 0.72, 'wind_top': 0.8, 'wind_far': 1.7, 'coc_spr': 0.96, 'coc_far': 2.45, 'bang_ros': 1.75, 'bang_spr': 1.05, 'bang_far': 2.7,
    'hoa_spr': 0.74, 'hoa_white': 0.74, 'hoa_far': 1.4, 'hoa_far_white': 1.4,
    'pad1': 0.36, 'pad2': 0.36, 'pad3': 0.36, 'pear_far1': 1.72, 'pear_far2': 1.72, 'euph_far': 3.4, 'drac_side': 1.3, 'mast': 1.75,
    'agave_leaf': 1.05, 'agave_leaf2': 1.05, 'agave_dry': 0.85, 'pandan_leaf': 1.35, 'pandan_dry': 1.05, 'pandan_far': 2.5,
    'straw1': 0.78, 'straw2': 0.78, 'straw3': 0.66, 'low1': 0.3, 'low2': 0.3,
}

CELLS = {
    'thorn_spr1': twiggy('thorn', 0.72, 0.66, 5, 0.034, 0.013, side=0.2, gap=0.05),
    'thorn_spr2': twiggy('thorn', 0.72, 0.6, 4, 0.034, 0.013, side=0.23, gap=0.055, lean=0.12, share=0.9),
    'thorn_top': cushion('thorn', 0.3, 62, 0.15, 0.036, 0.013),
    'thorn_far': mass('thorn', 1.36, 1.2, 165, 0.056, 0.024, length=0.26, lobes=4),
    'bare_spr': bare(0.95, 0.85, 3),
    'bare_far': bare(1.2, 1.5, 6, dead=0.05),
    'low_spr': twiggy('low', 0.46, 0.44, 6, 0.024, 0.0095, side=0.13, gap=0.036, spines=0, thick=0.0045, share=0.92, yellow=0.12, brown=0.08),
    'low_top': cushion('low', 0.22, 70, 0.1, 0.025, 0.0095, yellow=0.12, brown=0.08),
    'low_far': mass('low', 0.96, 0.84, 150, 0.04, 0.017, length=0.19, lobes=4, yellow=0.12, brown=0.08),
    'wind_spr': twiggy('wind', 0.68, 0.56, 5, 0.044, 0.013, side=0.2, gap=0.045, spines=0, outline='elliptic', lw=0.95, lean=0.15, brown=0.01),
    'wind_top': cushion('wind', 0.34, 66, 0.16, 0.046, 0.014, outline='elliptic', lw=0.95, brown=0.01),
    'wind_far': mass('wind', 1.55, 1.36, 210, 0.066, 0.024, length=0.28, lobes=4, outline='elliptic', lw=0.95, brown=0.01),
    'coc_spr': coc_spray,
    'coc_far': coc_mass,
    'bang_ros': bang_flat(13, 0.62, 0.8, 11, 0.23),
    'bang_spr': bang_side(1.0, 0.98, 7, 10, 0.21),
    'bang_far': bang_flat(34, 1.12, 0.74, 10, 0.27),
    'hoa_spr': bougain('bract', 0.7, 7, 40),
    'hoa_white': bougain('bract_white', 0.7, 7, 34, green=0.6),
    'hoa_far': bougain_mass('bract', 1.12, 1.06, 120),
    'hoa_far_white': bougain_mass('bract_white', 1.12, 1.06, 110),
    'pad1': pad_cell(0.4),
    'pad2': pad_cell(0.1, fruits=4),
    'pad3': pad_cell(0.15, flowers=2),
    'pear_far1': pear_group(120, 7, 1.6, 1.0),
    'pear_far2': pear_group(105, 6, 1.5, 1.05),
    'euph_far': candelabra,
    'drac_side': sword_star(76, 0.62, 1.7, 'drac', 0.9),
    'mast': mast_top,
    'agave_leaf': single('agave', 0.98, 'sword', 1.0, teeth=26, tooth=0.005, spine=True),
    'agave_leaf2': single('agave', 0.94, 'sword', 1.05, teeth=24, tooth=0.005, spine=True, crumple=0.004, fold=0.2),
    'agave_dry': dead_leaf(0.8, 1.0),
    'pandan_leaf': single('pandan', 1.28, 'ribbon', 1.15, teeth=70, tooth=0.004, fold=0.3),
    'pandan_dry': single('pandan_dead', 1.0, 'ribbon', 1.2, crumple=0.008, fold=0.7),
    'pandan_far': pandan_head,
    'straw1': straw(0.72, 150, 44, 0.52),
    'straw2': straw(0.72, 110, 60, 0.5, heads=0.75, green=0.03),
    'straw3': straw(0.6, 210, 24, 0.6, heads=0.3, green=0.16),
    'low1': straw(0.27, 190, 14, 0.5, heads=0.2, old=0.5),
    'low2': straw(0.25, 170, 8, 0.52, heads=0.1, green=0.3, old=0.4),
}
