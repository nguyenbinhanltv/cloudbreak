"""Building blocks for the cells of leaf atlases: whorls, sprays, boughs, fronds, tufts, vines, flowers.

Every builder returns a function `build(bag, rng)` that fills a Bag and says how the picture sits in its cell: 'centre' (centred),
'base' (grows from the bottom centre) or 'top' (hangs from the top centre). `sp` names a skin of the set.
"""
import math
import numpy as np
from leafkit import (Bag, TAU, arc, blade_skin, frame, leaf, pinnate_skin, rot, smooth, srgb, stem_skin, tube, unit, OUTLINE)

# Main colour of each leaf skin, so that dry leaves can be tinted to one brown whatever they were. Sets add theirs.
BASES = {}

# Stalks, hair and the plain leaves that several builders below fall back on.
COMMON_SKINS = {
    'needle': lambda: blade_skin('needle', '#54654C', '#66755A', '#54654C', shape=(256, 32), gloss=0.62, tip='#7F8965', tip_amount=0.5),
    'wood': lambda: stem_skin('wood', '#7E7260', '#4A4034'),
    'twig_green': lambda: stem_skin('twig_green', '#6E7544', '#4C4A2E'),
    'petiole': lambda: stem_skin('petiole', '#8C6A4C', '#6A4A38', gloss=0.45, trans=0.2),
    'rachis': lambda: stem_skin('rachis', '#8F9250', '#6E6E3C', gloss=0.45, trans=0.2),
    'rachis_brown': lambda: stem_skin('rachis_brown', '#6B4E32', '#3D2C1E', gloss=0.55),
    'pinna': lambda: pinnate_skin('pinna', '#4F6A30', '#738546', '#70824F', pairs=10, slope=0.4, gloss=0.42, shape=(256, 96), midrib=0.09, young='#748C40'),
    'pinna_old': lambda: pinnate_skin('pinna_old', '#6A6F3A', '#85834C', '#7C7F50', pairs=10, slope=0.4, gloss=0.5, shape=(256, 96), midrib=0.09, edge='#7A5A32', edge_amount=0.6),
    'grass': lambda: blade_skin('grass', '#61743C', '#86955A', '#718249', gloss=0.55, tip='#978E5E', tip_amount=0.6),
    'grass_dry': lambda: blade_skin('grass_dry', '#A3945C', '#B8AB76', '#A3945C', gloss=0.8, tip='#8A774A', tip_amount=0.5),
    'hair': lambda: blade_skin('hair', '#B59C7C', '#C9B596', '#B59C7C', shape=(128, 16), gloss=0.85, tip='#D8CBB0', tip_amount=0.7),
    'petal': lambda: pinnate_skin('petal', '#9A5A88', '#B88AAA', '#9A5A88', pairs=6, gloss=0.55, shape=(128, 128), vein_strength=0.3, mottle=0.2),
    'stamen': lambda: stem_skin('stamen', '#D9C04A', '#B89A30'),
}

YELLOW, BROWN = '#938E4C', '#6C5A40'


def tone(rng, spread=0.16, warm=0.10, yellow=0.0, brown=0.0, base='#5F7A37'):
    """Per-leaf colour multiplier with the odd yellowing or dead leaf. Alpha marks dry leaves."""
    r = rng.random()
    b = srgb(base)
    if r < brown:
        return np.append(srgb(BROWN) / b * rng.uniform(0.7, 1.2), 1.0)
    if r < brown + yellow:
        return np.append(srgb(YELLOW) / b * rng.uniform(0.8, 1.1), 0.35)
    k = 1 + rng.normal(0, spread)
    h = rng.normal(0, warm)
    return np.array([k * (1 + h), k, k * (1 - 0.7 * h), 0.0]).clip(0.45, 1.7)


# ------------------------------------------------------------------ building blocks


def whorl(bag, sp, pos, axis, n, length, rng, inner=0.35, outer=1.55, outline='elliptic', width=1.0, fold=0.32, droop=(0.25, 0.8), yellow=0.03,
          brown=0.01, petiole=0.14, nu=2, nv=7, stem='twig_green', shade=1.0, notch=0.0, down=None):
    """Leaves in a spiral round a twig end: young and upright in the middle, old and spreading outside."""
    axis = unit(axis)
    a, _, b = frame(axis, [0.31, 0.2, 0.93] if abs(axis[2]) < 0.9 else [0.2, 0.97, 0.1])
    start = rng.uniform(0, TAU)
    for i in range(n):
        t = (i + 0.5) / n
        inc = inner + (outer - inner) * t ** 0.8 + rng.normal(0, 0.12)
        az = start + i * 2.39996 + rng.normal(0, 0.18)
        radial = a * math.cos(az) + b * math.sin(az)
        d = axis * math.cos(inc) + radial * math.sin(inc)
        if down is not None:
            d = unit(d + np.asarray(down) * (0.15 + 0.5 * t))
        nrm = axis - d * np.dot(axis, d) + rng.normal(0, 0.14, 3)
        size = length * (0.55 + 0.45 * min(1, t * 1.7)) * rng.uniform(0.86, 1.12)
        p = np.asarray(pos) + d * petiole * size + axis * (0.03 * (1 - t))
        tint = tone(rng, yellow=yellow * (0.3 + 1.4 * t), brown=brown * t * 1.5, base=BASES.get(sp, '#5F7A37'))
        tint = tint * np.array([shade, shade, shade, 1.0])
        leaf(bag, sp, p, d, nrm, size, outline, width, fold=fold * rng.uniform(0.6, 1.3), droop=rng.uniform(*droop), wave=0.02, waves=2.5, notch=notch, tint=tint,
             nu=nu, nv=nv, phase=rng.uniform(0, 6))
        if petiole > 0.05:
            tube(bag, stem, [np.asarray(pos), p + d * 0.05 * size], 0.0035, 0.0025, 4)


def compound(bag, sp, base, direction, normal, length, pairs, size, rng, droop=0.7, tilt=0.35, outline='leaflet', width=1.0, stem='twig_green', yellow=0.03, shade=1.0, nv=5):
    """Pinnate leaf: leaflets in pairs along a drooping stalk."""
    side, d, n = frame(direction, normal)
    pts, tang, nrm = [np.asarray(base, float)], [], []
    for i in range(pairs + 2):
        a = -droop * ((i + 0.5) / (pairs + 2)) ** 1.2
        t = d * math.cos(a) + n * math.sin(a)
        tang.append(t)
        nrm.append(n * math.cos(a) - d * math.sin(a))
        pts.append(pts[-1] + t * length / (pairs + 2))
    tube(bag, stem, pts, 0.0045, 0.002, 4)
    col = tone(rng, yellow=yellow, brown=0.005, base=BASES.get(sp, '#5F7A37'))
    for i in range(1, pairs + 2):
        s = size * (0.72 + 0.5 * math.sin(math.pi * (i / (pairs + 1.5)) ** 0.8))
        for sgn in (-1, 1):
            dd = unit(tang[i] * 0.5 + side * sgn * 0.95 - nrm[i] * rng.uniform(0.0, 0.45))
            nn = nrm[i] + side * sgn * tilt * rng.uniform(0.2, 1.2) + rng.normal(0, 0.1, 3)
            t = col * np.append(np.full(3, rng.uniform(0.86, 1.14) * shade), 1)
            leaf(bag, sp, pts[i] + dd * 0.006, dd, nn, s * rng.uniform(0.9, 1.1), outline, width, fold=0.18, droop=rng.uniform(0.1, 0.5), nu=1, nv=nv, tint=t)
    leaf(bag, sp, pts[-1], tang[-1], nrm[-1], size, outline, width, fold=0.18, droop=0.3, nu=1, nv=nv, tint=col * np.append(np.full(3, shade), 1))


def dome_tips(rng, n, radius, lift=0.3, jitter=0.35):
    """Twig ends spread over a shallow dome, from the outside in (outer ones lie lower)."""
    out = []
    for i in range(n):
        r = math.sqrt((i + 0.35) / n)
        a = i * 2.39996 + rng.normal(0, 0.25)
        rr = radius * r * rng.uniform(1 - jitter * 0.4, 1 + jitter * 0.25)
        out.append((r, np.array([math.cos(a) * rr, math.sin(a) * rr, lift * (1 - r * r) + rng.normal(0, 0.02)])))
    return sorted(out, key=lambda q: -q[0])


# ------------------------------------------------------------------ tree foliage

def rosette(sp, n_tips, leaves, size, radius, behind=7, accent=None, accents=0, **kw):
    """Twig ends seen from outside the crown: a lower, darker layer and a sunlit one above it."""
    def build(bag, rng, accents=accents):
        turn = rng.uniform(0, TAU)
        for i in range(behind):
            a = turn + i * 2.39996
            r = radius * (0.35 + 0.72 * ((i + 0.5) / behind) ** 0.6)
            p = np.array([math.cos(a) * r, math.sin(a) * r, -0.16 + rng.normal(0, 0.02)])
            whorl(bag, sp, p, unit([p[0] / radius * 0.9, p[1] / radius * 0.9, 0.7]), leaves, size * 1.02, rng, shade=0.72, **{**kw, 'nu': 1, 'nv': 6})
        for r, p in dome_tips(rng, n_tips, radius):
            axis = unit([p[0] / radius * 0.95, p[1] / radius * 0.95 + 0.12, 0.85])
            tube(bag, 'wood', arc([p[0] * 0.15, p[1] * 0.15, -0.18], p - np.array([p[0] * 0.15, p[1] * 0.15, -0.18]), np.linalg.norm(p) + 0.1, axis * 0.4, 4), 0.007, 0.004, 5)
            whorl(bag, sp, p, axis, leaves + int(rng.integers(-1, 2)), size, rng, shade=0.94 + 0.16 * (1 - r), **kw)
            if accents > 0 and rng.random() < 0.55:
                # A flush of young leaves in the middle of the old ones.
                accents -= 1
                whorl(bag, accent, p + axis * 0.03, axis, 6, size * 0.62, rng, **{**kw, 'inner': 0.2, 'outer': 1.0, 'yellow': 0, 'brown': 0})
        return 'centre'
    return build


def spray(sp, height, shoots, leaves, size, **kw):
    """Twig seen from the side, growing out of the bottom of the cell."""
    def build(bag, rng):
        main = arc([0, 0, 0], [0.05, 1, 0], height * 0.72, [rng.uniform(-0.25, 0.25), -0.1, 0.1], 8, 0.05, rng)
        tube(bag, 'wood', main, 0.011, 0.005, 5)
        for i in range(shoots):
            t = 0.28 + 0.72 * (i + 1) / shoots
            k = min(len(main) - 1, int(t * (len(main) - 1)))
            sgn = -1 if i % 2 else 1
            last = i == shoots - 1
            d = unit([0.05, 1, 0.1]) if last else unit([sgn * rng.uniform(0.7, 1.1), rng.uniform(0.45, 0.9), rng.uniform(-0.35, 0.55)])
            ln = height * (0.16 if last else rng.uniform(0.2, 0.34))
            tw = arc(main[k], d, ln, [0, -0.25, 0.05], 5, 0.05, rng)
            tube(bag, 'wood', tw, 0.006, 0.0035, 5)
            whorl(bag, sp, tw[-1], unit(tw[-1] - tw[-2] + np.array([0, 0.25, 0.35])), leaves, size, rng, down=(0, -0.7, 0.05), **kw)
            if ln > height * 0.24:
                whorl(bag, sp, tw[3], unit(tw[3] - tw[2] + np.array([0, 0.4, 0.5])), max(3, leaves // 2), size * 0.9, rng, down=(0, -0.7, 0.05), **kw)
        return 'base'
    return build


def bough(sp, size_leaf, leaves, tips=30, radius=1.15, squash=0.82, **kw):
    """A whole limb of foliage, for cards of the middle and far levels of detail."""
    def build(bag, rng):
        lobes = [(rng.uniform(0, TAU), rng.uniform(0.1, 0.2)) for _ in range(5)]
        for i in range(6):
            a = i / 6 * TAU + rng.uniform(-0.3, 0.3)
            tube(bag, 'wood', arc([0, -0.25, -0.35], [math.cos(a), math.sin(a) + 0.4, 0.3], radius * 0.9, [0, 0.2, 0.1], 6, 0.06, rng), 0.022, 0.008, 5)
        for r, p in dome_tips(rng, tips, radius, lift=0.55, jitter=0.5):
            a = math.atan2(p[1], p[0])
            k = 1 + sum(w * math.cos(3 * (a - o)) for o, w in lobes[:2]) + sum(w * 0.7 * math.cos(5 * (a - o)) for o, w in lobes[2:])
            q = p * np.array([k, k * squash, 1])
            axis = unit([q[0] / radius * 0.9, q[1] / radius * 0.9 + 0.35, 0.75])
            whorl(bag, sp, q, axis, leaves + int(rng.integers(-1, 2)), size_leaf, rng, nu=1, nv=5, shade=0.82 + 0.3 * smooth(-0.8, 0.8, q[1] / radius), **kw)
        return 'centre'
    return build


def rang_rosette(n, tips, radius, size=0.075, length=0.36, shade_y=0.0, pairs=8):
    def build(bag, rng):
        for r, p in dome_tips(rng, tips, radius, lift=0.25):
            axis = unit([p[0] / radius * 0.8, p[1] / radius * 0.8 + 0.1, 0.9])
            a, _, b = frame(axis, [0.2, 0.9, 0.1])
            tube(bag, 'wood', [p * [0.2, 0.2, 1] - [0, 0, 0.2], p], 0.009, 0.005, 5)
            for i in range(n):
                t = (i + 0.5) / n
                inc = 0.5 + 0.95 * t
                az = i * 2.39996 + r * 5
                d = axis * math.cos(inc) + (a * math.cos(az) + b * math.sin(az)) * math.sin(inc)
                compound(bag, 'rang', p, d, axis + rng.normal(0, 0.12, 3), length * (0.7 + 0.35 * t) * rng.uniform(0.9, 1.1), pairs, size, rng, droop=rng.uniform(0.5, 1.1),
                         shade=0.86 + 0.3 * smooth(-0.8, 0.8, p[1] / max(radius, 0.01)) if shade_y else 1.0)
        return 'centre'
    return build


def rang_spray(bag, rng):
    main = arc([0, 0, 0], [0.03, 1, 0], 0.62, [0.2, -0.1, 0.1], 8, 0.05, rng)
    tube(bag, 'wood', main, 0.011, 0.005, 5)
    for i in range(13):
        t = 0.18 + 0.82 * i / 12
        k = min(7, int(t * 8))
        p = main[k] + (main[k + 1] - main[k]) * (t * 8 - k if k < 8 else 0)
        sgn = -1 if i % 2 else 1
        d = unit([sgn * rng.uniform(0.75, 1.15) * (1.15 - t), 0.5 + 0.75 * t, rng.uniform(-0.3, 0.5)])
        compound(bag, 'rang', p, d, [0, 0.65, 0.8], rng.uniform(0.34, 0.46), 9, 0.078, rng, droop=rng.uniform(0.7, 1.2))
    return 'base'


def big_leaves(sp, n, radius, size, tips=1, outline='peltate'):
    """Large round leaves on long stalks (pioneer trees)."""
    def build(bag, rng):
        for r, c in dome_tips(rng, tips, radius if tips > 1 else 0.01, lift=0.3 if tips > 1 else 0.0):
            axis = unit([c[0] / max(radius, 0.1) * 0.8, c[1] / max(radius, 0.1) * 0.8 + 0.1, 0.9])
            for i in range(n - 1, -1, -1):
                t = (i + 0.5) / n
                az = i * 2.39996 + rng.normal(0, 0.15) + r * 7
                rad = (0.12 + 0.88 * t ** 0.65) * (radius if tips == 1 else 0.36)
                p = c + np.array([math.cos(az) * rad, math.sin(az) * rad, 0.22 * (1 - t) + rng.normal(0, 0.012)])
                out = unit([math.cos(az), math.sin(az), 0])
                d = unit(out * 1.0 + np.array([0, -0.35, -0.25 - 0.3 * t]))
                nrm = unit(axis * 1.1 + out * 0.45 * t + rng.normal(0, 0.16, 3))
                s = size * (0.62 + 0.45 * t) * rng.uniform(0.85, 1.12)
                tube(bag, 'petiole', arc(c - axis * 0.12, p - c + axis * 0.3, np.linalg.norm(p - c) + 0.12, -axis * 0.4, 5), 0.0045, 0.003, 4)
                k = 0.86 + 0.3 * smooth(-0.8, 0.8, c[1] / max(radius, 0.1)) if tips > 1 else 1.0
                leaf(bag, sp, p - d * s * 0.28, d, nrm, s, outline, 0.86, fold=0.16, droop=rng.uniform(0.3, 0.9), wave=0.03, waves=2, notch=0.16, nu=3 if tips == 1 else 2, nv=8 if tips == 1 else 6,
                     tint=tone(rng, yellow=0.04, brown=0.012, base=BASES[sp]) * np.array([k, k, k, 1]), phase=rng.uniform(0, 6))
        return 'centre'
    return build


def soi_spray(bag, rng):
    main = arc([0, 0, 0], [-0.03, 1, 0], 0.6, [0.15, -0.1, 0.1], 8, 0.05, rng)
    tube(bag, 'wood', main, 0.013, 0.007, 5)
    n = 13
    for i in range(n):
        t = 0.15 + 0.85 * i / (n - 1)
        k = min(7, int(t * 8))
        p = main[k]
        sgn = -1 if i % 2 else 1
        d = unit([sgn * rng.uniform(0.7, 1.2) * (1.2 - 0.8 * t), 0.35 + 0.6 * t, rng.uniform(-0.2, 0.6)])
        stalk = arc(p, d, rng.uniform(0.16, 0.26), [0, -0.3, 0], 5)
        tube(bag, 'petiole', stalk, 0.005, 0.003, 4)
        s = rng.uniform(0.24, 0.33)
        dd = unit([d[0], -0.75, 0.25])
        leaf(bag, 'soi', stalk[-1] - dd * s * 0.2, dd, [d[0] * 0.4, 0.55, 0.9], s, 'peltate', 0.86, fold=0.2, droop=rng.uniform(0.3, 0.9), wave=0.03, notch=0.16, nu=3, nv=8, tint=tone(rng, yellow=0.05, base=BASES['soi']))
    return 'base'


# ------------------------------------------------------------------ smothering vines

def vine_leaf(bag, p, size, rng, tilt=0.35, silver=0.03, dead=0.008, face=(0, 0.3, 1.0), down=(0, -1, 0.25), nu=3, nv=7, shade=1.0):
    r = rng.random()
    sk = 'vine_silver' if r < silver else 'vine_dead' if r < silver + dead else 'vine'
    d = unit(np.asarray(down, float) + np.array([rng.normal(0, 0.42), rng.normal(0, 0.12), rng.normal(0, 0.15)]))
    nrm = unit(np.asarray(face, float) + rng.normal(0, tilt, 3) * [1, 0.7, 0.4])
    t = tone(rng, 0.13, 0.08, yellow=0.02, base=BASES['vine']) if sk == 'vine' else np.array([1, 1, 1, 0.6 if sk == 'vine_dead' else 0.2])
    leaf(bag, sk, np.asarray(p) - d * size * 0.12, d, nrm, size, 'heart', 0.92, fold=rng.uniform(0.05, 0.4), droop=rng.uniform(0.15, 0.75), wave=0.025, waves=2, notch=0.2, nu=nu, nv=nv,
         tint=t * np.array([shade, shade, shade, 1]), phase=rng.uniform(0, 6))


def vine_mat(leaves, radius, size, silver, seed_shift=0.0):
    """Closed cover of overlapping leaves with a ragged edge; the middle has no holes."""
    def build(bag, rng):
        pts = []
        for i in range(leaves):
            r = math.sqrt((i + 0.5) / leaves)
            a = i * 2.39996
            k = 1 + 0.1 * math.cos(3 * a + 1 + seed_shift) + 0.08 * math.cos(5 * a + 2.2 * seed_shift)
            pts.append((r, np.array([math.cos(a) * radius * r * k, math.sin(a) * radius * r * k, 0.0])))
        for i in range(leaves // 2):
            r = 0.93 * math.sqrt((i + 0.5) / (leaves // 2))
            a = i * 2.39996 + 1
            vine_leaf(bag, [math.cos(a) * radius * r, math.sin(a) * radius * r, -0.1 + rng.normal(0, 0.02)], size * 1.15, rng, silver=0, dead=0, nu=1, nv=5, shade=0.6)
        pts.sort(key=lambda q: q[1][1] + rng.normal(0, 0.05))
        for r, p in pts:
            p[2] = 0.16 * (1 - r * r) + p[1] * 0.1 + rng.normal(0, 0.018)
            face = (p[0] / radius * 0.55, 0.3 + p[1] / radius * 0.35, 1.0)
            vine_leaf(bag, p, size * rng.uniform(0.72, 1.2), rng, silver=silver, face=face, down=(p[0] / radius * 0.5, -1, 0.2))
        return 'centre'
    return build


def vine_cover(leaves, radius, size):
    """A wide piece of the cover for plants that stand further away: hummocks with dark folds, leaves at their real size."""
    def build(bag, rng):
        def lump(x, y):
            return 0.17 * (math.sin(2.6 * x + 0.7) * math.cos(2.9 * y - 0.4) + 0.6 * math.sin(4.7 * x - 3.1 * y + 1.9))
        for i in range(leaves // 3):
            r = 0.95 * math.sqrt((i + 0.5) / (leaves // 3))
            a = i * 2.39996 + 1
            x, y = math.cos(a) * radius * r, math.sin(a) * radius * r
            vine_leaf(bag, [x, y, lump(x, y) - 0.12], size * 1.5, rng, silver=0, dead=0, nu=1, nv=4, shade=0.5)
        pts = []
        for i in range(leaves):
            r = math.sqrt((i + 0.5) / leaves)
            a = i * 2.39996
            k = 1 + 0.07 * math.cos(3 * a + 2) + 0.05 * math.cos(7 * a)
            pts.append((r, math.cos(a) * radius * r * k, math.sin(a) * radius * r * k))
        pts.sort(key=lambda q: q[2] + rng.normal(0, 0.05))
        for r, x, y in pts:
            h = lump(x, y)
            gx, gy = (lump(x + 0.05, y) - h) / 0.05, (lump(x, y + 0.05) - h) / 0.05
            vine_leaf(bag, [x, y, h + 0.22 * (1 - r * r) + rng.normal(0, 0.02)], size * rng.uniform(0.7, 1.2), rng, silver=0.012, dead=0.006, nu=1, nv=5,
                      face=(x / radius * 0.4 - gx * 1.3, 0.3 + y / radius * 0.3 - gy * 1.3, 1.0), down=(x / radius * 0.4, -1, 0.2), shade=0.74 + 0.36 * min(1.0, max(0.0, 0.5 + h / 0.34)))
        return 'centre'
    return build


def vine_strand(bag, rng, x, top, length, size, z=0.0, lean=0.0):
    pts = arc([x, top, z], [lean + rng.normal(0, 0.06), -1, rng.uniform(0, 0.12)], length, [rng.normal(0, 0.1), -0.2, 0], 14, 0.05, rng)
    tube(bag, 'twig_green', pts, 0.006, 0.002, 4)
    step = size * 0.5
    n = max(3, int(length / step))
    for i in range(n):
        t = (i + 0.6) / n
        k = min(13, int(t * 14))
        s = size * (1.05 - 0.62 * t ** 1.6) * rng.uniform(0.75, 1.15)
        sgn = -1 if i % 2 else 1
        p = pts[k] + np.array([sgn * s * rng.uniform(0.2, 0.5), rng.normal(0, 0.02), 0.03 + rng.uniform(0, 0.06)])
        tube(bag, 'twig_green', [pts[k], p], 0.0028, 0.002, 4)
        vine_leaf(bag, p, s, rng, silver=0.03, dead=0.03, face=(sgn * 0.35, 0.3, 1.0), down=(sgn * 0.35, -1, 0.15))


def vine_strands(count, width, height, size):
    def build(bag, rng):
        for i in range(count):
            x = (i / max(1, count - 1) - 0.5) * width * 0.62 + rng.normal(0, 0.03)
            ln = height * (0.96 if i == count // 2 else rng.uniform(0.45, 0.9))
            vine_strand(bag, rng, x, 0, ln, size, z=rng.uniform(-0.05, 0.05), lean=x * 0.12)
        for i in range(count * 5):
            vine_leaf(bag, [rng.uniform(-0.42, 0.42) * width, -rng.uniform(0.0, 0.16) * height, rng.uniform(0.02, 0.1)], size * rng.uniform(0.75, 1.1), rng)
        return 'top'
    return build


def vine_curtain(bag, rng):
    """Dense at the top, breaking up into strands of uneven length."""
    w, h, size = 2.4, 2.4, 0.2
    for i in range(24):
        x = (i / 23 - 0.5) * w * 0.9 + rng.normal(0, 0.03)
        ln = h * (0.42 + 0.3 * (0.5 + 0.5 * math.sin(i * 1.7)) + 0.24 * rng.random())
        vine_strand(bag, rng, x, 0, min(ln, h * 0.97), size, z=rng.uniform(-0.06, 0.04))
    for i in range(230):
        y = -h * 0.62 * rng.random() ** 1.35
        vine_leaf(bag, [rng.uniform(-0.46, 0.46) * w, y, rng.uniform(0.04, 0.16) + 0.06 * y / h], size * rng.uniform(0.7, 1.2), rng, silver=0.05, nu=2, nv=6)
    return 'top'


def vine_spray(bag, rng):
    """Runners that stick out of the cover, seen from the side."""
    for j in range(8):
        x = (j - 3.5) / 3.5
        ln = rng.uniform(0.5, 0.85) * (1 - 0.25 * abs(x))
        pts = arc([x * 0.12, 0, rng.uniform(-0.05, 0.05)], [x * 0.75, 1, rng.uniform(-0.1, 0.3)], ln, [x * 0.8, -0.55, 0.15], 10, 0.05, rng)
        tube(bag, 'twig_green', pts, 0.005, 0.002, 4)
        n = 9
        for i in range(n):
            k = min(10, 1 + int(i / (n - 1) * 9))
            s = 0.185 * (1.08 - 0.55 * i / (n - 1)) * rng.uniform(0.8, 1.15)
            sgn = -1 if i % 2 else 1
            vine_leaf(bag, pts[k] + np.array([sgn * 0.045, 0.02, 0.03 + rng.uniform(0, 0.05)]), s, rng, face=(sgn * 0.3, 0.55, 0.85), down=(sgn * 0.8, -0.75, 0.2))
    return 'base'


# ------------------------------------------------------------------ casuarina, palms, dead wood, lianas

def phi_hair(bag, rng, p, length, width, n, spread=0.16, shade=1.0):
    """A tuft of thread-like green twigs hanging from one point, each made of two or three jointed pieces."""
    for _ in range(n):
        q = np.array(p, float) + [rng.normal(0, width * 0.35), rng.uniform(-0.02, 0.05), rng.normal(0, 0.05)]
        d = unit([rng.normal(0, spread) + (q[0] - p[0]) * 1.2, -1, rng.normal(0, 0.2)])
        ln = length * rng.uniform(0.45, 1.05)
        c = shade * rng.uniform(0.7, 1.28)
        tint = (c * rng.uniform(0.95, 1.14), c, c * 0.94, 0)
        for k in range(2):
            leaf(bag, 'needle', q, d, [0, 0.2, 1], ln * 0.56, 'blade', 1.35, fold=0.1, droop=rng.uniform(0.0, 0.35), nu=1, nv=4, tint=tint)
            q = q + d * ln * 0.5
            d = unit(d + [rng.normal(0, 0.12), -0.15, 0])


def phi_tassel(length, tufts, needles, lean=0.12):
    """Hanging whisk of a casuarina: a thin twig that carries tufts along it and ends in a loose tail."""
    def build(bag, rng):
        main = arc([0, 0, 0], [lean, -1, 0], length * 0.72, [rng.normal(0, 0.12), -0.1, 0], 10, 0.05, rng)
        tube(bag, 'wood', main, 0.007, 0.003, 4)
        for i in range(tufts):
            t = (i + 0.3) / tufts
            k = min(9, int(t * 10))
            p = main[k] + (main[k + 1] - main[k]) * (t * 10 - k)
            sgn = -1 if i % 2 else 1
            out = 0.2 * (1 - 0.75 * t) * rng.uniform(0.5, 1.15)
            q = p + [sgn * out, 0.03 + 0.05 * rng.random(), rng.uniform(-0.05, 0.05)]
            tube(bag, 'wood', [p, q], 0.004, 0.0025, 3)
            phi_hair(bag, rng, q, min(0.42, length * (1 - t) + 0.16), 0.06, needles, shade=0.88 + 0.24 * t)
        return 'top'
    return build


def phi_limb(height, limbs, needles):
    """Rising limbs with their curtains of twigs, for the distant levels."""
    def build(bag, rng):
        for j in range(limbs):
            f = j / (limbs - 1) - 0.5
            line = arc([0, 0.04, 0], [f * 1.7, 1, 0], height * rng.uniform(0.72, 0.98) * (1 - 0.35 * abs(f)), [f * 0.3, -0.1, 0], 12, 0.05, rng)
            tube(bag, 'wood', line, 0.02, 0.005, 4)
            for i in range(15):
                t = 0.12 + 0.88 * (i + rng.random()) / 15
                k = min(11, int(t * 12))
                p = line[k] + (line[k + 1] - line[k]) * (t * 12 - k)
                sgn = -1 if i % 2 else 1
                q = p + [sgn * rng.uniform(0.03, 0.26) * (1.1 - 0.6 * t), rng.uniform(-0.03, 0.1), rng.uniform(-0.08, 0.08)]
                tube(bag, 'wood', [p, q], 0.006, 0.003, 3)
                phi_hair(bag, rng, q, 0.44, 0.1, needles, spread=0.2)
            phi_hair(bag, rng, line[-1], 0.32, 0.08, needles, spread=0.5)
        return 'base'
    return build


def palm_frond(dead=False):
    """Coconut leaf seen from above: long narrow leaflets that hang from the ribs, a few missing."""
    def build(bag, rng):
        L = 4.3 if not dead else 3.0
        n = 104 if not dead else 52
        pts = np.stack([np.sin(np.linspace(0, 1, 41) * 2.2) * 0.04, np.linspace(0, L * 0.93, 41), np.zeros(41)], -1)
        tube(bag, 'rachis' if not dead else 'rachis_brown', pts, 0.034, 0.006, 6)
        for i in range(n):
            t = 0.12 + 0.88 * i / (n - 1)
            k = min(39, int(t * 40))
            clump = 0.09 * math.sin(i * 0.9) + 0.06 * math.sin(i * 0.37 + 1)
            for sgn in (-1, 1):
                if rng.random() < (0.3 if dead else 0.04):
                    continue
                ln = (0.86 * math.sin(math.pi * (0.14 + 0.82 * t) ** 0.85) ** 0.55 + 0.1) * rng.uniform(0.86, 1.05)
                ang = 1.12 - 0.82 * t + clump * sgn + rng.normal(0, 0.06 if not dead else 0.25)
                d = [sgn * math.sin(ang), math.cos(ang), rng.normal(0, 0.06)]
                c = rng.uniform(0.78, 1.2)
                leaf(bag, 'dua' if not dead else 'dua_dead', pts[k] + [0, 0, 0.01 * sgn], d, [sgn * rng.uniform(-0.6, 0.3), 0.1, 1], ln, 'blade', 1.9, fold=0.6, droop=rng.uniform(0.1, 0.8), nu=1, nv=8,
                     twist=rng.normal(0, 0.5), tint=(c * rng.uniform(0.95, 1.1), c, c * 0.95, 0))
        return 'base'
    return build


def nest_leaf(bag, rng):
    leaf(bag, 'nest', [0, 0, 0], [0, 1, 0], [0, 0, 1], 1.0, 'strap', 1.35, fold=0.18, droop=0.0, wave=0.03, waves=5, nu=4, nv=40)
    return 'base'


def liana(bag, rng):
    """Two twisted woody stems with a few leaves and moss."""
    H = 2.4
    for j in range(3):
        y = np.linspace(0, -H, 40)
        ph = j * TAU / 3 + 0.5
        k = 2.2 + j * 0.6
        x = np.sin(-y * k + ph) * (0.045 + 0.02 * j) + 0.03 * math.sin(j)
        z = np.cos(-y * k + ph) * 0.05
        tube(bag, 'wood', np.stack([x, y, z], -1), 0.026 - 0.007 * j, 0.022 - 0.007 * j, 7, tint=(0.8, 0.8, 0.72, 0.3))
    for i in range(26):
        y = -rng.uniform(0.02, 0.98) * H
        vine_leaf(bag, [rng.normal(0, 0.07), y, rng.uniform(0.02, 0.08)], rng.uniform(0.09, 0.15), rng, silver=0, dead=0.1)
    return 'top'


def twigs(bag, rng):
    def grow(p, d, ln, r, depth):
        pts = arc(p, d, ln, [rng.normal(0, 0.3), 0.1, rng.normal(0, 0.2)], 6, 0.12, rng)
        tube(bag, 'wood', pts, r, r * 0.55, 5, tint=(1.1, 1.05, 0.98, 0.5))
        if depth == 0:
            return
        for i in range(3 if depth > 1 else 4):
            k = int(rng.integers(2, 7))
            dd = unit(pts[min(6, k)] - pts[k - 1])
            grow(pts[k], unit(dd + np.array([rng.choice([-1, 1]) * rng.uniform(0.5, 1.0), rng.uniform(0, 0.3), rng.normal(0, 0.3)])), ln * rng.uniform(0.5, 0.68), r * 0.55, depth - 1)
    grow(np.array([0, 0, 0.0]), [0.05, 1, 0], 0.62, 0.014, 3)
    return 'base'


# ------------------------------------------------------------------ undergrowth

def banana(torn, sk, length=2.4, width=1.0, crumple=0.0):
    """Leaf blade split along its side veins into strips that part towards the edge."""
    def build(bag, rng):
        out = OUTLINE['banana']
        a = np.linspace(0, 1, 5)
        for sgn in (-1, 1):
            cuts = [0.012]
            while cuts[-1] < 0.985:
                cuts.append(min(0.99, cuts[-1] + (rng.uniform(0.012, 0.055) if rng.random() < torn else rng.uniform(0.09, 0.3))))
            for va, vb in zip(cuts[:-1], cuts[1:]):
                m = max(2, int((vb - va) * 70))
                v = np.linspace(va, vb, m + 1)
                A, V = np.meshgrid(a, v)
                gap = rng.uniform(0.02, 0.18) * (0.35 + torn)
                skew = rng.normal(0.02, 0.012 + 0.03 * torn)
                fall = rng.normal(0.0, 0.05 + 0.09 * torn) - 0.03
                reach = 1.0 if rng.random() > 0.16 * torn else rng.uniform(0.45, 0.85)
                W = out(V) * width * reach
                Ve = V + skew * A ** 1.6 + (0.5 * (va + vb) - V) * gap * A ** 2
                x = sgn * A * W * (1 - 0.25 * crumple * rng.random()) + sgn * 0.004
                z = 0.05 * A * (1 - A) * 2 + fall * A ** 2 + crumple * 0.06 * np.sin(V * 90 + A * 5) * A
                p = np.stack([x * length, Ve * length, z * length], -1).reshape(-1, 3)
                i = np.arange(m)[:, None] * 5 + np.arange(4)[None, :]
                f = np.stack([i, i + 1, i + 6, i + 5], -1).reshape(-1, 4)
                if sgn < 0:
                    f = f[:, ::-1]
                k = rng.uniform(0.9, 1.1)
                bag.add(p, f, np.stack([0.5 + 0.5 * sgn * A, V], -1).reshape(-1, 2), (k, k, k * 0.97, 0.7 if crumple else 0.0), sk)
        rib = np.stack([np.zeros(21), np.linspace(0, length * 0.985, 21), np.full(21, 0.004)], -1)
        tube(bag, 'rachis' if not crumple else 'rachis_brown', rib, 0.024, 0.004, 6, tint=(1.25, 1.25, 1.1, 0))
        return 'base'
    return build


def fern_frond(length, pairs, pinna, sk='pinna', lobes=8, taper=0.72, bi=False, sub=9, brown=0.0, stalk=0.16, width=1.0, droop=0.15, stem='rachis_brown', leaflet=0.3):
    """Fern leaf: pinnae along a stalk, simple with lobed margins or divided once more."""
    def build(bag, rng):
        pts = np.stack([np.sin(np.linspace(0, 1, 41) * 2.6) * 0.02 * length, np.linspace(0, length, 41), np.zeros(41)], -1)
        tube(bag, stem, pts, 0.009 * length ** 0.5, 0.0025, 5)
        for i in range(pairs):
            t = i / (pairs - 1)
            y = stalk + (1 - stalk) * (0.985 * t)
            k = min(39, int(y * 40))
            p = pts[k] + (pts[k + 1] - pts[k]) * (y * 40 - k)
            env = (math.sin(math.pi * min(1, (t * 0.86 + 0.14)) ** taper) ** 0.75) if t < 1 else 0.05
            env = max(0.05, env)
            for sgn in (-1, 1):
                ln = pinna * env * rng.uniform(0.93, 1.05)
                ang = 1.32 - 0.62 * t + rng.normal(0, 0.04)
                d = unit([sgn * math.sin(ang), math.cos(ang), rng.normal(-0.05, 0.05)])
                nrm = [rng.normal(0, 0.16), rng.normal(0.05, 0.12), 1]
                b = rng.random() < brown * (1.2 - t)
                sk2 = 'pinna_old' if b else sk
                c = rng.uniform(0.88, 1.12) * (0.92 + 0.2 * t)
                if not bi:
                    leaf(bag, sk2, p, d, nrm, ln, 'pinna', width, fold=0.12, droop=rng.uniform(0.0, 0.5), crenate=0.5, teeth=lobes, nu=1, nv=max(8, lobes * 2), tint=(c, c, c, 0))
                    continue
                q = arc(p, d, ln, [0, -0.12, -0.1], sub, 0.015, rng)
                tube(bag, 'rachis', q, 0.0035, 0.0012, 3)
                sd = np.cross(d, unit(nrm))
                for j in range(sub):
                    tt = (j + 0.4) / sub
                    s2 = pinna * leaflet * (math.sin(math.pi * (0.2 + 0.78 * tt)) ** 0.7) * width * (0.45 + 0.55 * env)
                    for sg2 in (-1, 1):
                        dd = unit(d * 0.42 + sd * sg2 * 0.95 + rng.normal(0, 0.05, 3))
                        cc = c * rng.uniform(0.9, 1.1)
                        leaf(bag, sk2, q[j], dd, nrm, max(s2, 0.012), 'pinna', 2.0, fold=0.1, droop=0.25, crenate=0.45, teeth=4, nu=1, nv=6, tint=(cc, cc, cc, 0))
        return 'base'
    return build


def reeds(height, culms, blades, sk='reed', width=0.55, dry=0.12, blade=1.05):
    """Tall canes, nearly hidden by long blades that arch over at the top."""
    def build(bag, rng):
        for c in range(culms):
            x = (c / max(1, culms - 1) - 0.5) * width
            lean = x * 0.42 + rng.normal(0, 0.03)
            h = height * rng.uniform(0.66, 0.86)
            cane = arc([x * 0.55, 0, rng.uniform(-0.06, 0.06)], [lean, 1, 0], h, [lean * 0.3, -0.03, 0.05], 12, 0.012, rng)
            tube(bag, 'rachis' if sk == 'reed' else 'rachis_brown', cane, 0.0065, 0.003, 4, tint=(0.8, 0.86, 0.68, 0))
            for i in range(blades):
                t = 0.03 + 0.95 * (i + rng.uniform(0, 0.6)) / blades
                k = min(11, int(t * 12))
                p = cane[k]
                sgn = -1 if (i + c) % 2 else 1
                s = sk if rng.random() > dry * (1.8 - t) else 'reed_dry'
                k2 = rng.uniform(0.78, 1.22)
                d = unit([sgn * rng.uniform(0.08, 0.34) + lean * 0.3, 1, rng.uniform(-0.2, 0.3)])
                ln = blade * rng.uniform(0.6, 1.08) * (1.0 - 0.22 * t)
                leaf(bag, s, p, d, [-sgn * 0.8, 0.45, 0.7], ln, 'blade', rng.uniform(1.1, 1.6), fold=0.3, droop=rng.uniform(0.5, 2.5) * (0.6 + 0.5 * t), twist=rng.normal(0, 0.6), nu=1, nv=12,
                     tint=(k2, k2, k2 * 0.96, 0))
        return 'base'
    return build


def plume(height, side, colour):
    """Feathery flower head of the reed."""
    def build(bag, rng):
        c = np.array(colour)
        main = arc([0, 0, 0], [0.02, 1, 0], height, [side, -0.25, 0], 16, 0.01, rng)
        tube(bag, 'rachis', main, 0.007, 0.002, 4, tint=(1.1, 1.0, 0.85, 0))
        for i in range(170):
            t = 0.22 + 0.78 * rng.random() ** 0.9
            k = min(15, int(t * 16))
            p = main[k] + (main[k + 1] - main[k]) * (t * 16 - k)
            axis = unit(main[k + 1] - main[k])
            ln = height * 0.26 * (math.sin(math.pi * (0.12 + 0.8 * (t - 0.22) / 0.78)) ** 0.7) * rng.uniform(0.6, 1.1)
            d = unit(axis + np.array([rng.normal(side * 0.5, 0.42), rng.normal(0, 0.1), rng.normal(0, 0.35)]))
            w = rng.uniform(0.75, 1.25)
            leaf(bag, 'hair', p, d, [0, 0.2, 1], ln, 'blade', 3.0, fold=0.0, droop=rng.uniform(0.2, 1.3), nu=1, nv=5, tint=np.append(c * w, 0.4))
        return 'base'
    return build


def grass(height, blades, spread, dry=0.18, width=1.0, seeds=0, droop=(0.6, 1.8)):
    def build(bag, rng):
        for i in range(blades):
            x = rng.normal(0, 1) * spread * 0.16
            a = rng.normal(0, 0.42) + x / spread * 1.2
            d = unit([math.sin(a), math.cos(a), rng.normal(0.05, 0.25)])
            s = 'grass' if rng.random() > dry else 'grass_dry'
            k = rng.uniform(0.75, 1.25)
            leaf(bag, s, [x, 0, rng.uniform(-0.05, 0.05)], d, [-math.sin(a) * 1.2 - np.sign(a) * 0.3, 0.5, 0.75], height * rng.uniform(0.55, 1.15), 'blade', width * rng.uniform(0.8, 1.25), fold=0.3, droop=rng.uniform(*droop),
                 twist=rng.normal(0, 0.5), nu=1, nv=9, tint=(k * rng.uniform(0.95, 1.08), k, k * 0.95, 0))
        for i in range(seeds):
            a = rng.normal(0, 0.22)
            st = arc([rng.normal(0, 0.03), 0, 0.02], [math.sin(a), math.cos(a), 0.05], height * rng.uniform(1.0, 1.25), [a, -0.2, 0], 9, 0.02, rng)
            tube(bag, 'rachis', st, 0.0028, 0.0015, 3)
            for j in range(16):
                q = st[5 + min(4, j // 4)]
                leaf(bag, 'hair', q + rng.normal(0, 0.004, 3), unit([rng.normal(a, 0.3), 1, rng.normal(0, 0.2)]), [0, 0, 1], height * 0.09, 'blade', 5, droop=0.3, nu=1, nv=3, tint=(0.95, 0.85, 0.62, 0.4))
        return 'base'
    return build


def flower(bag, rng, p, size, sk='petal', petals=5, face=(0, 0.25, 1)):
    f = unit(np.asarray(face, float) + rng.normal(0, 0.25, 3))
    a, _, b = frame(f, [0.1, 1, 0.1])
    o = rng.uniform(0, TAU)
    for i in range(petals):
        az = o + i / petals * TAU
        d = unit((a * math.cos(az) + b * math.sin(az)) + f * 0.25)
        k = rng.uniform(0.9, 1.15)
        leaf(bag, sk, p, d, f, size * 0.55, 'obovate', 1.5, fold=0.1, droop=0.35, nu=1, nv=5, tint=(k, k, k, 0.1))
    for i in range(6):
        tube(bag, 'stamen', [p, p + f * size * 0.16 + rng.normal(0, size * 0.05, 3)], size * 0.012, size * 0.018, 3)


def bush_rosette(sp, tips, leaves, size, radius, flowers=0, outline='elliptic', **kw):
    base = rosette(sp, tips, leaves, size, radius, outline=outline, **kw)

    def build(bag, rng):
        out = base(bag, rng)
        for i in range(flowers):
            a, r = rng.uniform(0, TAU), radius * math.sqrt(rng.random()) * 0.95
            flower(bag, rng, np.array([math.cos(a) * r, math.sin(a) * r, 0.34 * (1 - (r / radius) ** 2) + 0.1]), 0.075)
        return out
    return build


def ray_leaf(bag, rng):
    """Giant arrow-shaped leaf of the wet gullies."""
    leaf(bag, 'ray', [0, 0.22, 0], [0, 1, 0], [0, 0, 1], 0.86, 'arrow', 1.12, fold=0.1, droop=0.12, wave=0.035, waves=4.5, notch=0.27, nu=8, nv=26)
    tube(bag, 'rachis', [[0, 0, -0.05], [0, 0.12, -0.03], [0, 0.23, 0.0]], 0.012, 0.009, 6)
    return 'base'


def rieng_stalk(bag, rng):
    """Leafy shoot of a wild ginger."""
    H = 1.62
    cane = arc([0, 0, 0], [-0.04, 1, 0], H * 0.86, [0.1, -0.03, 0.0], 14, 0.008, rng)
    tube(bag, 'rachis', cane, 0.015, 0.006, 6, tint=(0.8, 0.95, 0.68, 0))
    n = 15
    for i in range(n):
        t = 0.2 + 0.8 * i / (n - 1)
        k = min(14, int(t * 14))
        sgn = -1 if i % 2 else 1
        d = unit([sgn * (0.95 - 0.62 * t), 0.8 + 0.5 * t, rng.uniform(-0.15, 0.3)])
        s = 0.41 * (0.78 + 0.35 * math.sin(math.pi * t)) * rng.uniform(0.9, 1.08)
        leaf(bag, 'rieng', cane[k], d, [-sgn * 0.45, 0.6, 0.75], s, 'lance', 1.15, fold=0.3, droop=rng.uniform(0.5, 1.2), wave=0.012, waves=4, nu=2, nv=12, tint=tone(rng, 0.1, 0.06, yellow=0.05, base=BASES['rieng']))
    return 'base'


def creeper(n, radius, size, flowers, sk='muong', fl='petal_blue'):
    """Low mat seen from above."""
    def build(bag, rng):
        for j in range(9):
            a = rng.uniform(0, TAU)
            tube(bag, 'twig_green', arc([rng.normal(0, 0.2), rng.normal(0, 0.2), 0.01], [math.cos(a), math.sin(a), 0], radius * 1.0, [rng.normal(0, 0.8), rng.normal(0, 0.8), 0], 12, 0.1, rng), 0.005, 0.002, 4)
        for i in range(n):
            r = math.sqrt((i + 0.5) / n) * (1 + 0.14 * math.cos(3 * i * 2.39996 + 1))
            a = i * 2.39996
            p = np.array([math.cos(a) * radius * r, math.sin(a) * radius * r, 0.03 + rng.uniform(0, 0.07)])
            b = rng.uniform(0, TAU)
            leaf(bag, sk, p, [math.cos(b), math.sin(b), 0.1], rng.normal(0, 0.25, 3) + [0, 0, 1], size * rng.uniform(0.7, 1.2), 'peltate', 0.98, fold=rng.uniform(0.1, 0.4), droop=0.3, notch=0.14, nu=2, nv=6, tint=tone(rng, 0.14, 0.08, yellow=0.05, base=BASES[sk]))
        for i in range(flowers):
            a, r = rng.uniform(0, TAU), radius * 0.8 * math.sqrt(rng.random())
            flower(bag, rng, np.array([math.cos(a) * r, math.sin(a) * r, 0.14]), 0.085, fl, face=(0, 0, 1))
        return 'centre'
    return build


def weeds(n, height, size, flowers=0):
    def build(bag, rng):
        for i in range(n):
            a = rng.normal(0, 0.45)
            h = height * rng.uniform(0.5, 1.0)
            st = arc([rng.normal(0, 0.06), 0, rng.uniform(-0.04, 0.04)], [math.sin(a), math.cos(a), 0.1], h, [a, -0.15, 0], 7, 0.03, rng)
            tube(bag, 'twig_green', st, 0.004, 0.002, 4)
            for j in range(1, 8):
                for sgn in (-1, 1):
                    s = size * (1.15 - 0.09 * j) * rng.uniform(0.75, 1.15)
                    leaf(bag, 'weed', st[j], unit([sgn * 1.0 + a * 0.4, 0.45, rng.uniform(-0.3, 0.6)]), [0, 0.75, 0.75], s, 'elliptic', 1.1, fold=0.25, droop=rng.uniform(0.2, 0.9), crenate=0.12, teeth=7, nu=1, nv=8, tint=tone(rng, 0.14, 0.08, yellow=0.06, base=BASES['weed']))
            if i < flowers:
                flower(bag, rng, st[-1] + [0, 0.01, 0.02], 0.05, 'petal_blue')
        return 'base'
    return build


def far_fern(bag, rng):
    """Whole clump in one picture for the farthest cards."""
    f = fern_frond(0.95, 18, 0.2, lobes=5, stalk=0.1)
    for i in range(11):
        sub = Bag()
        f(sub, rng)
        a = (i / 10 - 0.5) * 2.5 + rng.normal(0, 0.08)
        droop = rot([0, 0, 1], -a)
        sub.transform(droop @ rot([1, 0, 0], rng.uniform(-0.2, 0.7)), (rng.normal(0, 0.03), 0, 0.02 * i), rng.uniform(0.75, 1.0))
        for v, fa, uv, t, m in zip(sub.v, sub.f, sub.uv, sub.tint, sub.mat):
            bag.add(v, fa - fa.min(), uv, t, sub.skins[m[0]])
    return 'base'


def dead_leaves(bag, rng):
    """Litter: brown and yellow leaves lying flat."""
    for i in range(64):
        a, r = rng.uniform(0, TAU), 0.42 * math.sqrt(rng.random())
        b = rng.uniform(0, TAU)
        c = srgb(rng.choice(['#7A5B38', '#6A4C30', '#8E7446', '#9A8848', '#5C4630'])) / srgb('#40532F') * rng.uniform(0.7, 1.1)
        leaf(bag, 'de', [math.cos(a) * r, math.sin(a) * r, 0.01 + i * 0.0008], [math.cos(b), math.sin(b), 0.05], rng.normal(0, 0.2, 3) + [0, 0, 1], rng.uniform(0.1, 0.17), 'elliptic', rng.uniform(0.8, 1.2), fold=rng.uniform(-0.2, 0.4),
             droop=rng.uniform(-0.3, 0.6), wave=0.04, nu=2, nv=6, tint=np.append(c, 1.0))
    return 'centre'
