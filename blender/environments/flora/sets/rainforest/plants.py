"""Every plant of the rainforest, in three levels of detail."""
import math

import numpy as np

from plantkit import (TAU, UP, Atlas, Mesh, arch, bezier, cards, finish, openness, rng_for, sort_outside_in, sphere_dirs, strip, tube, unit)
from treekit import (at_height, bulge, crossed_quads, plant, ring, rng_level, rosette_plant, shrub, stand, tree, trunk_line, wrap)

TREE, UNDER = Atlas('tree'), Atlas('under')


# ------------------------------------------------------------------ climbers and guests on the trees

def trunk_vines(mesh, line, r0, y0, y1, level, rng, share=1.0):
    """Climbers on the lower trunk: a leafy sleeve with gaps, thinner towards the top, and tails hanging off it."""
    H = line[-1][1]

    def radius(y):
        return r0 * (1 - 0.55 * max(0, y) / H) * (1 + 0.9 * math.exp(-max(0, y) / 0.7))
    y = y0
    a = rng.uniform(0, TAU)
    size = (0.62, 0.95, 1.5)[level]
    while y < y1:
        f = (y - y0) / (y1 - y0)
        w = 1.5 * size * rng.uniform(0.85, 1.15) * (1 - 0.35 * f)
        h = w * rng.uniform(1.0, 1.35)
        span = min(3.6, w / max(0.08, radius(y) + 0.05))
        wrap(mesh, TREE, rng.choice(['vine_mat1', 'vine_mat2', 'vine_cur', 'vine_str1']) if level < 2 else 'vine_far', lambda q: at_height(line, q), radius, a, span, y, h, (4, 2, 2)[level], (2, 2, 1)[level], rng, lift=0.06 + 0.05 * level)
        a += rng.uniform(1.6, 2.9)
        y += h * (0.42 + 0.75 * f) / share
    for i in range((6, 2, 0)[level]):
        y = rng.uniform(y0 + 1.2, y1)
        a = rng.uniform(0, TAU)
        d = np.array([math.cos(a), 0, math.sin(a)])
        cards(mesh, TREE, [rng.choice(['vine_str1', 'vine_str2'])], at_height(line, y) + d * (radius(y) + 0.1), d + UP * 0.1, UP + rng.normal(0, 0.06, 3), rng.uniform(0.6, 0.95), rng, 'quad', wind=(0.08, 0.6),
              bend=lambda pts, nn, d=d: np.broadcast_to(d, pts.shape) + UP * 0.1)


def tails(mesh, C, R, picks, level, rng, length=(1.4, 2.6)):
    """Leafy vines that hang out of the crown."""
    for k in picks[::level + 1] if level < 2 else []:
        a = rng.uniform(0, TAU)
        d = np.array([math.cos(a), 0, math.sin(a)])
        p = C[k] + d * R[k] * [0.7, 0, 0.7] - UP * R[k][1] * 0.45
        ln = rng.uniform(*length)
        n = (3, 1, 1)[level]
        q = np.linspace(0, 1, n + 1)
        path = p + np.stack([d[0] * 0.12 * np.sin(q * 2.4), -ln * q, d[2] * 0.12 * np.sin(q * 2.4)], -1)
        strip(mesh, TREE, rng.choice(['vine_str1', 'vine_str2', 'vine_cur']), path, d, ln / 1.78, width=rng.uniform(0.85, 1.1), rng=rng, wind=(0.35, 1.0), v1=0.03)


def hanging(mesh, start, end, sag, rng, level, radius=0.03, leaves=6):
    """Woody liana between two points, with leaves here and there."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    line = bezier(start, (start + end) / 2 - UP * sag + rng.normal(0, 0.25, 3) * [1, 0, 1], end, (10, 4, 2)[level])
    t = np.linspace(0, 1, len(line))[:, None]
    line = line + np.sin(t * 9 + rng.uniform(0, 6)) * 0.09 * np.sin(t * math.pi) * [1, 0, 0.6]
    tube(mesh, TREE, 'bark_liana', line, radius * (1, 1.2, 1.6)[level], (4, 3, 3)[level], seed=float(rng.uniform(0, 3)))
    for i in range((leaves, leaves // 3, 0)[level]):
        p = line[int(rng.integers(1, len(line) - 1))]
        d = unit(rng.normal(0, 1, 3) * [1, 0.2, 1])
        cards(mesh, TREE, [rng.choice(['vine_str1', 'vine_str2', 'vine_spr'])], p, d, UP + rng.normal(0, 0.1, 3), rng.uniform(0.45, 0.8), rng, 'quad', wind=(0.3, 0.8), bend=lambda pts, nn, d=d: np.broadcast_to(d, pts.shape) + UP * 0.2)


def nest_fern(mesh, at, out, rng, level, n=10, scale=0.95):
    """Bird's nest fern sitting on a trunk."""
    n, seg = ((n, 3), (n // 2, 2), (0, 1))[level]
    for i in range(n):
        a = (i / n - 0.5) * 4.6 + rng.normal(0, 0.12)
        side = np.cross(out, UP)
        d = unit(out * math.cos(a) * 0.8 + side * math.sin(a) + UP * rng.uniform(0.6, 1.1))
        path = arch(at + d * 0.03, d, 1.0 * scale * rng.uniform(0.75, 1.1), rng.uniform(0.7, 1.3), seg)
        strip(mesh, TREE, 'nest', path, np.cross(np.cross(d, UP), d) + 1e-3, scale, rng=rng, width=(1, 1.5, 1)[level], wind=(0.1, 0.55))


# ------------------------------------------------------------------ forest trees

CHO = dict(flat=['cho_ros1', 'cho_ros2'] * 6 + ['cho_ros3'], spray=['cho_spr'], bough=['cho_bough'])
DE = dict(flat=['de_ros1', 'de_ros2'] * 8 + ['de_ros3'], spray=['de_spr'], bough=['de_bough'])
RANG = dict(flat=['rang_ros1', 'rang_ros2', 'rang_ros3'], spray=['rang_spr'], bough=['rang_bough'])
SOI = dict(flat=['soi_ros1', 'soi_ros2'], spray=['soi_spr'], bough=['soi_bough'])


@plant('tree_cho', 'tree', 'tall')
def tree_cho():
    """Tall dipterocarp: clean pale bole, broad cauliflower crown far above the rest."""
    def layout(rng, line):
        cx = line[-1][0] * 0.75
        return ([[cx + 0.3, 19.4, 0.1, 2.3, 1.7, 2.2]] + ring(6, 3.0, 17.9, 2.0, rng, 0.3, centre=(cx, 0), jitter=0.3, squash=0.8) + ring(5, 4.4, 15.6, 1.75, rng, 0.9, centre=(cx, 0), squash=0.72, jitter=0.28)
                + [[cx + 2.6, 13.0, -1.9, 1.4, 0.95, 1.4], [cx - 2.6, 13.4, 1.9, 1.25, 0.9, 1.3]])

    def extras(m, line, level, g, C, R):
        trunk_vines(m, line, 0.42, 0.2, 8.0, level, g)
        nest_fern(m, at_height(line, 9.6) + [0.25, 0, 0.1], unit(np.array([0.9, 0, 0.45])), g, level)
        hanging(m, C[7] - UP * 0.6, at_height(line, 0.2) + [-1.7, 0, 1.4], 1.4, g, level)
        hanging(m, C[13] - UP * 0.4, at_height(line, 0.1) + [-1.1, 0, 0.5], 0.4, g, level, radius=0.022)
        tails(m, C, R, [8, 9, 10, 12, 13], level, g)
    return tree(TREE, 'tree_cho', 21, 0.9, layout, (0.46, 0.14), CHO, (720, 170, 50), (1.5, 1.1, 1.75), extras=extras, first=0.5, flare=(1.7, 0.9, 5), fill=8)


@plant('tree_de', 'tree', 'tall')
def tree_de():
    """Oak or chestnut with a heavy dark crown that leans out over the road."""
    def layout(rng, line):
        return ([[4.2, 15.3, 0.2, 2.1, 1.6, 2.1], [2.2, 15.9, -1.8, 1.9, 1.5, 1.9], [2.0, 15.5, 2.0, 2.0, 1.45, 2.0], [0.2, 14.8, 0.1, 1.9, 1.45, 2.0]]
                + [[6.3, 13.5, 0.9, 1.8, 1.25, 1.8], [5.7, 13.0, -2.3, 1.75, 1.2, 1.7], [4.0, 12.7, 3.3, 1.7, 1.2, 1.7], [-1.6, 13.0, -1.8, 1.6, 1.15, 1.6], [-1.3, 12.6, 2.0, 1.65, 1.15, 1.6]]
                + [[7.4, 11.6, -0.6, 1.3, 0.85, 1.4], [2.6, 11.8, -3.4, 1.4, 0.95, 1.35], [-2.6, 10.6, 0.2, 1.25, 0.85, 1.25]])

    def extras(m, line, level, g, C, R):
        trunk_vines(m, line, 0.42, 0.1, 9.0, level, g, 1.15)
        nest_fern(m, at_height(line, 7.6) + [0.2, 0.1, -0.2], unit(np.array([0.7, 0, -0.7])), g, level, 11, 1.15)
        hanging(m, C[7] - UP * 0.5, at_height(line, 0.1) + [-1.5, 0, -1.2], 0.9, g, level)
        hanging(m, C[11] - UP * 0.4, at_height(line, 0.0) + [-2.0, 0, 0.6], 0.3, g, level, radius=0.022)
        tails(m, C, R, [4, 5, 6, 9, 10], level, g, (1.2, 2.0))
    return tree(TREE, 'tree_de', 16.5, 3.2, layout, (0.44, 0.15), DE, (720, 170, 50), (1.45, 1.1, 1.75), extras=extras, bark='bark_brown', limb_bark='bark_brown', bow=0.5, first=0.36, flare=(1.2, 0.8, 4), fill=8)


@plant('tree_rang', 'tree', 'tall')
def tree_rang():
    """Light, feathery crown in flat layers with sky between them."""
    def layout(rng, line):
        cx = line[-1][0]
        return ([[cx, 15.2, 0, 1.6, 1.0, 1.6]] + ring(4, 2.1, 14.0, 1.6, rng, 0.5, centre=(cx, 0), squash=0.56, jitter=0.28) + ring(5, 3.6, 12.2, 1.55, rng, 0.1, centre=(cx * 0.8, 0), squash=0.54, jitter=0.28)
                + ring(3, 3.1, 9.9, 1.3, rng, 1.3, centre=(cx * 0.6, 0), squash=0.52, jitter=0.25))

    def extras(m, line, level, g, C, R):
        trunk_vines(m, line, 0.26, 0.1, 5.5, level, g, 0.9)
        hanging(m, C[11] - UP * 0.3, at_height(line, 0.1) + [-0.8, 0, 0.9], 0.8, g, level, radius=0.02, leaves=4)
    return tree(TREE, 'tree_rang', 15.4, 0.8, layout, (0.3, 0.07), RANG, (640, 150, 50), (1.3, 1.0, 1.55), density=0.42, extras=extras, first=0.42, flare=(1.0, 0.6, 5), share=0.42, bough_inset=0.6, rise=0.75, fill=5)


@plant('tree_troi', 'tree', 'tall')
def tree_troi():
    """Emergent: a long bare bole, a few heavy limbs and a small broken crown that makes the skyline ragged."""
    def layout(rng, line):
        cx = line[-1][0]
        return ([[cx + 0.4, 22.3, 0.2, 1.8, 1.35, 1.8], [cx - 1.9, 21.3, -0.8, 1.55, 1.1, 1.5], [cx + 2.5, 20.8, 1.2, 1.6, 1.05, 1.6], [cx + 0.8, 20.4, -2.3, 1.5, 1.05, 1.5]]
                + [[cx - 2.6, 18.4, 1.7, 1.3, 0.85, 1.3], [cx + 3.4, 17.6, -1.1, 1.3, 0.8, 1.25], [cx - 1.2, 15.7, -2.2, 1.1, 0.7, 1.1]])

    def extras(m, line, level, g, C, R):
        trunk_vines(m, line, 0.4, 0.1, 12.0, level, g, 0.95)
        for q in (0, 2):
            hanging(m, C[4 + q] - UP * 0.4, at_height(line, 6.0 - q * 2.9) + [-0.5 - q * 0.3, 0, 0.5 - q * 0.6], 0.5, g, level)
        tails(m, C, R, [4, 6], level, g)
        # Dead stubs below the crown.
        for y, a in ((13.4, 0.6), (11.8, 3.4), (16.6, 4.6))[:(3, 3, 1)[level]]:
            p = at_height(line, y)
            d = np.array([math.cos(a), 0.45, math.sin(a)])
            tube(m, TREE, 'bark_pale', bezier(p, p + d * 0.9, p + d * [1.7, 2.1, 1.7], 3 if level == 0 else 1), np.linspace(0.075, 0.02, 4 if level == 0 else 2), (5, 3, 3)[level])
    return tree(TREE, 'tree_troi', 22.8, 0.5, layout, (0.42, 0.13), CHO, (450, 110, 34), (1.45, 1.08, 1.65), extras=extras, first=0.62, flare=(1.9, 1.0, 5), share=0.4, fill=4)


@plant('tree_soi', 'tree', 'medium')
def tree_soi():
    """Pioneer with big round leaves: forked from low down, a spreading umbrella."""
    def layout(rng, line):
        return ([[0.8, 8.1, 0.2, 1.5, 0.95, 1.5]] + ring(5, 2.1, 7.2, 1.35, rng, 0.2, centre=(0.7, 0), squash=0.62, jitter=0.3) + ring(5, 3.2, 5.8, 1.2, rng, 0.8, centre=(0.6, 0), squash=0.6, jitter=0.3) + [[-1.4, 4.4, -1.2, 0.95, 0.65, 0.95]])

    def extras(m, line, level, g, C, R):
        if level < 2:
            trunk_vines(m, line, 0.15, 0.0, 3.2, level, g, 0.8)
    return tree(TREE, 'tree_soi', 8.3, 0.7, layout, (0.17, 0.05), SOI, (360, 100, 32), (1.25, 0.92, 1.4), extras=extras, first=0.16, flare=(0.6, 0.4, 4), share=0.3, density=0.5, bough_inset=0.6, rise=0.8, wobble=0.2, fill=5)


@plant('tree_deo', 'tree', 'medium')
def tree_deo():
    """Middle-sized dark tree with a deep round crown reaching far down."""
    def layout(rng, line):
        return ([[0.7, 11.6, 0.1, 1.75, 1.35, 1.75]] + ring(5, 2.0, 10.1, 1.65, rng, 0.4, centre=(0.6, 0), squash=0.78, jitter=0.3) + ring(6, 2.9, 7.9, 1.5, rng, 0.0, centre=(0.5, 0), squash=0.76, jitter=0.28)
                + ring(3, 2.6, 5.7, 1.15, rng, 0.9, centre=(0.3, 0), squash=0.72, jitter=0.28))

    def extras(m, line, level, g, C, R):
        trunk_vines(m, line, 0.22, 0.0, 5.2, level, g, 0.9)
        tails(m, C, R, [12, 13, 14], level, g, (0.8, 1.6))
    return tree(TREE, 'tree_deo', 12.2, 0.7, layout, (0.25, 0.06), DE, (540, 135, 42), (1.3, 1.0, 1.5), extras=extras, first=0.24, bark='bark_brown', flare=(0.8, 0.5, 4), density=0.42, bough_inset=0.65, fill=6)


@plant('tree_non', 'tree', 'young')
def tree_non():
    """Slender young tree racing for the light."""
    def layout(rng, line):
        cx = line[-1][0]
        return [[cx, 8.5, 0, 1.0, 0.95, 1.0], [cx * 0.8 + 0.8, 7.4, 0.4, 0.85, 0.6, 0.85], [cx * 0.7 - 0.8, 6.9, -0.3, 0.85, 0.6, 0.8], [cx * 0.6 + 0.5, 6.0, -0.9, 0.75, 0.5, 0.75], [cx * 0.5 - 0.3, 5.1, 0.9, 0.7, 0.45, 0.7]]
    return tree(TREE, 'tree_non', 8.9, 0.8, layout, (0.085, 0.025), RANG, (180, 48, 16), (1.05, 0.75, 1.1), first=0.4, flare=(0.5, 0.3, 4), share=0.5, density=0.6, bough_inset=0.4, wobble=0.25, fill=2)


@plant('tree_non2', 'tree', 'young')
def tree_non2():
    """Young broadleaf with drooping leaves."""
    def layout(rng, line):
        cx = line[-1][0]
        return [[cx, 6.3, 0, 1.05, 0.9, 1.0], [cx * 0.7 - 0.7, 5.3, 0.6, 0.85, 0.6, 0.85], [cx * 0.7 + 0.8, 5.0, -0.5, 0.85, 0.6, 0.85], [cx * 0.5, 4.0, -0.8, 0.7, 0.5, 0.7], [cx * 0.4 + 0.4, 3.3, 0.7, 0.6, 0.42, 0.6]]
    return tree(TREE, 'tree_non2', 6.7, 0.5, layout, (0.075, 0.025), CHO, (170, 46, 16), (1.0, 0.72, 1.05), first=0.25, flare=(0.5, 0.3, 4), share=0.55, density=0.6, bough_inset=0.4, wobble=0.2, fill=2)


@plant('tree_phi', 'tree', 'conifer')
def tree_phi():
    """Casuarina: straight dark stem, thin rising limbs, grey-green twigs hanging from them like hair, sky everywhere between."""
    H = 13.5
    rng = rng_for('tree_phi')
    line = trunk_line(H, 0.9, rng, wobble=0.16, bow=-0.3)
    limbs = []
    n_limbs = 44
    for i in range(n_limbs):
        t = 0.2 + 0.79 * (i / (n_limbs - 1)) ** 0.9
        a = i * 2.39996 + rng.normal(0, 0.35)
        ln = (2.75 * (1 - t) ** 0.6 + 0.4) * rng.uniform(0.55, 1.2) * (0.7 if t < 0.3 else 1)
        limbs.append((t, a, ln))
    C = np.array([at_height(line, H * t) + np.array([math.cos(a), 0.3, math.sin(a)]) * ln * 0.65 for t, a, ln in limbs])
    R = np.array([ln * 0.4 + 0.25 for _, _, ln in limbs])
    out = []
    for level in range(3):
        g = rng_level('tree_phi', level)
        m = Mesh()
        path = np.vstack([line[:2], line[2::(1, 2, 4)[level]]])
        t = np.clip(path[:, 1] / H, 0, 1)
        tube(m, TREE, 'bark_brown', path, 0.03 + 0.19 * (1 - t) ** 0.9, (9, 5, 4)[level], flare=(0.6, 0.4, 4))
        for i, (t, a, ln) in enumerate(limbs):
            if level == 2 and i % 2:
                continue
            p = at_height(line, H * t)
            d = np.array([math.cos(a), 0, math.sin(a)])
            limb = bezier(p, p + d * ln * 0.5 + UP * ln * 0.5, p + d * ln + UP * ln * 0.42, 4)
            if level < 2:
                tube(m, TREE, 'bark_brown', limb[::(2, 4)[level]], np.linspace(0.014 + 0.014 * ln, 0.007, (3, 2)[level]), 3)
            c = np.array([p[0], p[1] - 0.3 * ln, p[2]])

            def bend(pts, nn, c=c):
                o = unit((pts - c) * [1, 0.6, 1])
                return o * 0.75 + nn * np.sign((nn * o).sum(-1, keepdims=True) + 1e-6) * 0.25 + UP * 0.25
            if level < 2:
                n = max(3, int(round((8.5, 3.6)[level] * ln)))
                for j in range(n):
                    f = 0.12 + 0.88 * (j + g.uniform(0.1, 0.9)) / n
                    k = min(3, int(f * 4))
                    b = limb[k] + (limb[k + 1] - limb[k]) * (f * 4 - k)
                    side = np.cross(d, UP) * (-1 if j % 2 else 1)
                    b = b + side * g.uniform(0.0, 0.34) * (1.15 - f) * ln * 0.6 + UP * 0.03
                    # Everything hangs; the tips of the limbs are still held outwards.
                    u = unit(UP - d * (0.12 + 0.5 * f) - side * g.uniform(0.0, 0.3))
                    s = (0.95, 1.4)[level] * g.uniform(0.7, 1.2) * (1.12 - 0.35 * f)
                    a2 = g.uniform(0, TAU)
                    cards(m, TREE, [g.choice(['phi_spr1', 'phi_spr2'])], b, [math.cos(a2), 0.05, math.sin(a2)], u, s, g, 'quad', 0.0, bend=bend, wind=(0.35, 1.0))
            else:
                u = unit(d * 0.75 + UP * 0.45)
                cards(m, TREE, ['phi_bough'], p + d * 0.1, np.cross(u, np.cross(UP, u)) + g.normal(0, 0.9, 3), u, 0.3 + 0.36 * ln, g, 'quad', 0.0, bend=bend, wind=(0.35, 1.0))
        # Leader.
        for j in range((3, 2, 1)[level]):
            aa = j * 2.2 + 0.4
            cards(m, TREE, ['phi_bough'], line[-1] - UP * 1.1, [math.cos(aa), 0.1, math.sin(aa)], UP + g.normal(0, 0.08, 3), 0.55, g, 'quad', wind=(0.4, 1.0), bend=lambda pts, nn: nn * 0.3 + UP * 0.6 + unit((pts - line[-1]) * [1, 0, 1] + 1e-4) * 0.5)
        f = finish(m, H, lambda p: openness(p, C, R, 0.3), floor=0.3, sway=0.4)
        out.append(sort_outside_in(f, line[7]))
    return out, dict(height=H, clumps=[])


@plant('palm_dua', 'tree', 'palm')
def palm_dua():
    """Coconut palm of the sandbar: a slender curved stem, a round head of fronds, dry ones hanging below."""
    H = 10.2
    rng = rng_for('palm_dua')
    t = np.linspace(0, 1, 15)
    line = np.stack([2.3 * t ** 1.5 - 0.7 * np.sin(t * math.pi), H * t, 0.25 * np.sin(t * 3)], -1)
    line = np.vstack([line[0] - UP * 1.2, line])
    top = line[-1]
    fronds = []
    for i in range(25):
        q = i / 24
        fronds.append((i * 2.39996 + rng.normal(0, 0.15), 1.25 - 1.95 * q ** 1.15 + rng.normal(0, 0.07), 3.5 + 1.0 * math.sin(math.pi * min(1, 0.3 + q * 0.7)) * rng.uniform(0.85, 1.1), rng.uniform(1.0, 1.5) + 0.35 * q, 'dua'))
    for i in range(6):
        fronds.append((i * 1.05 + rng.normal(0, 0.3), -1.1 + rng.normal(0, 0.12), 2.7, 0.5, 'dua_dead'))
    out = []
    for level in range(3):
        g = rng_level('palm_dua', level)
        m = Mesh()
        path = np.vstack([line[:2], line[2::(1, 2, 5)[level]]])
        s = np.clip(path[:, 1] / H, 0, 1)
        tube(m, TREE, 'bark_palm', path, 0.115 + 0.12 * np.exp(-np.maximum(path[:, 1], 0) / 0.5) + 0.03 * (1 - s), (9, 6, 4)[level])
        for i, (a, el, ln, droop, cell) in enumerate(fronds):
            if level == 2 and (i % 2 or cell == 'dua_dead'):
                continue
            if level == 1 and cell == 'dua_dead' and i % 2:
                continue
            d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)])
            p = arch(top - UP * 0.12 + d * 0.1, d, ln, droop, (8, 4, 2)[level], g.normal(0, 0.15))
            face = np.cross(np.cross(d, UP), d) if abs(d[1]) < 0.97 else np.array([math.cos(a), 0.3, math.sin(a)])
            strip(m, TREE, cell, p, face, ln / 4.5 if cell == 'dua' else ln / 3.2, fold=(-0.42, -0.42, 0)[level], width=(1.05, 1.05, 1.5)[level], rng=g, wind=(0.1, 1.0), roll=g.normal(0, 0.5))
        if level < 2:
            for i in range((9, 5)[level]):
                a = i * 2.4
                c = top + np.array([math.cos(a) * 0.2, -0.32 - 0.1 * (i % 3), math.sin(a) * 0.2])
                k = arch(c + UP * 0.12, [0, -1, 0], 0.26, 0, 2)
                tube(m, TREE, 'bark_palm', k, [0.03, 0.115, 0.03], (6, 4)[level], ao=0.75)
        c = top + UP * 0.1

        def shade(p):
            r = np.linalg.norm(p - c, axis=1)
            low = np.where(p[:, 1] < top[1] - 0.2, np.exp(-r * 0.6), 0)
            return 0.45 + 0.55 * np.clip(r / 1.6, 0, 1) - 0.35 * low
        out.append(finish(m, H, shade, floor=0.3, sway=0.35))
    return out, dict(height=H + 2.2, clumps=[])


# ------------------------------------------------------------------ vines

def cover(mesh, C, R, rng, count, scale, shape='quad', dome=0.35, low=-0.12, core=None, sprouts=0, strands=0, guests=0):
    """Mounds of climbers: leaf mats laid like shingles over lumps that reach the ground, runners on top, tails at the foot, and darkness inside."""
    area = R[:, 0] * R[:, 2] + R[:, 1] * (R[:, 0] + R[:, 2])
    quota = count * area / area.sum()

    def surface(k, d):
        return C[k] + d * R[k] * bulge(d, k + 0.4, 0.2)

    def hidden(q, k, margin=0.82):
        rel = np.linalg.norm((q[:, None] - C[None]) / R[None], axis=-1)
        rel[:, k] = 9
        return rel.min(1) < margin
    for k in np.argsort(-(C[:, 1] + R[:, 1])):
        def bend(pts, nn, k=k):
            return unit((pts - C[k]) / R[k] ** 2) * 0.7 + nn * 0.45 + UP * 0.12
        m = max(3, int(round(quota[k])))
        free_under = C[k][1] - R[k][1] * 0.8 > 0.2
        d = sphere_dirs(int(m * 1.7) + 2, -0.8 if free_under else low)
        a = rng.uniform(0, TAU)
        d = unit(np.stack([d[:, 0] * math.cos(a) - d[:, 2] * math.sin(a), d[:, 1], d[:, 0] * math.sin(a) + d[:, 2] * math.cos(a)], -1) + rng.normal(0, 0.13, d.shape))
        q = C[k] + (surface(k, d) - C[k]) * rng.uniform(0.88, 1.03, (len(d), 1))
        free = ~hidden(q, k) & (q[:, 1] > -0.35)
        d, q = d[free][:m], q[free][:m]
        if not len(d):
            continue
        out = unit(d / R[k])
        down = unit(UP - out * out[:, 1:2] + rng.normal(0, 0.45, out.shape))
        names = rng.choice({'near': ['vine_mat1', 'vine_mat1', 'vine_mat2', 'vine_cur', 'vine_str1'], 'middle': ['vine_far'] * 7 + ['vine_cur', 'vine_str1'], 'far': ['vine_far']}[shape], len(d))
        # Wide pieces show the same leaves on fewer cards.
        size = np.select([names == 'vine_cur', names == 'vine_str1', names == 'vine_far'], [0.62, 0.8, 0.5], 1.0) * scale
        for i, nm in enumerate(names):
            if nm in ('vine_cur', 'vine_str1'):
                # These hang from their upper edge.
                q[i] = q[i] + down[i] * 0.45 * scale
        cards(mesh, TREE, names, q, unit(out + rng.normal(0, 0.26, out.shape)), down, size * rng.uniform(0.75, 1.25, len(d)), rng, 'quad', dome, bend=bend, wind=(0.12, 0.4))
        if core:
            rows, cols = core
            v = np.linspace(-0.2, 1, rows + 1)
            th = np.arccos(np.clip(v[::-1], -1, 1))
            ph = np.arange(cols + 1) / cols * TAU
            pts = np.stack([np.sin(th)[:, None] * np.cos(ph), np.cos(th)[:, None] * np.ones(cols + 1), np.sin(th)[:, None] * np.sin(ph)], -1).reshape(-1, 3)
            i = (np.arange(rows)[:, None] * (cols + 1) + np.arange(cols)).ravel()
            tri = np.concatenate([np.stack([i, i + 1, i + cols + 2], -1), np.stack([i, i + cols + 2, i + cols + 1], -1)])
            uv = TREE.uv('vine_mat1', 0.5 + 0.26 * np.cos(np.tile(np.arange(cols + 1) * 2.1, rows + 1)), 0.5 + 0.26 * np.sin(np.repeat(np.arange(rows + 1) * 1.7, cols + 1)))
            mesh.add(C[k] + pts * R[k] * 0.74, pts, uv, (0.34, 0.05, 0.1, 0.0), tri)

    def spots(n, e0, e1):
        got = []
        for _ in range(n * 6):
            k = int(rng.integers(len(C)))
            a, e = rng.uniform(0, TAU), rng.uniform(e0, e1)
            d = np.array([math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)])
            p = surface(k, d[None])[0]
            if not hidden(p[None], k, 0.95)[0]:
                got.append((k, d, p))
            if len(got) == n:
                break
        return got
    for k, d, p in spots(sprouts, 0.5, 1.45):
        cards(mesh, TREE, [rng.choice(['vine_spr', 'vine_spr', 'rang_spr', 'cho_spr'])], p - d * 0.15, unit(np.cross(d, rng.normal(0, 1, 3))) + d * 0.4, unit(d + UP * 0.8 + rng.normal(0, 0.3, 3)), scale * rng.uniform(0.7, 1.25), rng, 'quad', 0.0, wind=(0.2, 1.0),
              bend=lambda pts, nn, d=d: np.broadcast_to(d, pts.shape) + nn * 0.2)
    # The smothered shrub still pushes some leaves through.
    for k, d, p in spots(guests, 0.0, 0.9):
        cards(mesh, TREE, [rng.choice(['rang_ros3', 'soi_ros2', 'cho_ros1', 'de_ros2'])], p, d + rng.normal(0, 0.3, 3) + UP * 0.3, rng.normal(0, 1, 3) + UP, scale * rng.uniform(0.6, 0.95), rng, 'quad', 0.25, wind=(0.2, 0.7), bend=lambda pts, nn, d=d: np.broadcast_to(d, pts.shape) + nn * 0.4)
    for k, d, p in spots(strands, -0.05, 0.55):
        o = unit(d * [1, 0, 1])
        cards(mesh, TREE, [rng.choice(['vine_str1', 'vine_str2'])], p + d * 0.05, o + UP * 0.15, UP + rng.normal(0, 0.15, 3), scale * rng.uniform(0.6, 1.0), rng, 'quad', 0.0, wind=(0.1, 0.8), bend=lambda pts, nn, o=o: np.broadcast_to(o, pts.shape) + UP * 0.15)


def dome_plant(name, C, R, counts, scales, sprouts, strands, guests, H, extra=None):
    C, R = np.array(C, float), np.array(R, float)
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        cover(m, C, R, g, counts[level], scales[level], ('near', 'middle', 'far')[level], (0.35, 0.3, 0.25)[level], core=((4, 8), (3, 6), (2, 5))[level], sprouts=sprouts[level], strands=strands[level], guests=guests[level])
        if extra:
            extra(m, level, g)
        out.append(sort_outside_in(finish(m, H, lambda p: openness(p, C, R.mean(1) * 0.86, 0.55) * (0.5 + 0.5 * np.clip(p[:, 1] / (H * 0.4), 0, 1)), floor=0.07, gamma=1.05, sway=0.05, flutter=0.5), C.mean(0)))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


@plant('vine_domeA', 'tree', 'vine')
def vine_dome_a():
    """Climbers have smothered a thicket: a broad draped hood with shoulders that run down to the ground."""
    return dome_plant('vine_domeA', [[0, 0.2, 0], [1.35, 0, 0.75], [-1.3, 0, 0.7], [0.35, 0, -1.3], [-0.45, 1.6, -0.1], [-1.5, 0, -0.9]],
                      [[1.35, 2.2, 1.3], [1.05, 1.45, 1.05], [1.0, 1.7, 1.0], [1.15, 1.35, 1.0], [0.8, 1.2, 0.8], [0.8, 0.95, 0.85]], (230, 78, 38), (0.56, 0.95, 1.22), (16, 6, 2), (18, 7, 0), (10, 4, 0), 2.9)


@plant('vine_domeB', 'tree', 'vine')
def vine_dome_b():
    """Taller hood over a small tree, with a shoulder hanging towards the road."""
    def stem(m, level, g):
        if level < 2:
            tube(m, TREE, 'bark_liana', bezier([0.3, -0.8, 0], [0.1, 1.5, 0.3], [0, 3.6, 0], 5), 0.08, 5)
    return dome_plant('vine_domeB', [[0, 1.0, 0], [0.15, 2.9, 0.15], [1.0, 0.2, 0.4], [-0.85, 0.3, 0.75], [0.2, 0, -1.15], [1.75, 0, -0.35], [0.75, 2.0, -0.35]],
                      [[1.1, 2.4, 1.05], [0.85, 1.5, 0.85], [1.1, 2.1, 1.0], [1.05, 1.65, 1.0], [1.15, 1.5, 0.95], [0.75, 1.0, 0.8], [0.7, 0.9, 0.7]], (270, 92, 44), (0.56, 0.95, 1.2), (18, 7, 2), (22, 8, 0), (12, 4, 0), 4.6, stem)


@plant('vine_tower', 'tree', 'vine')
def vine_tower():
    """Dead trunk wrapped to the top; two bare limbs still stand out."""
    line = np.array([[0, -1.2, 0], [0, 0, 0], [0.15, 2.5, 0.05], [0.4, 5.0, -0.1], [0.75, 7.4, 0.05], [1.0, 9.2, 0.2]])
    C = [[0.0, 0.1, 0.1], [0.7, 0.0, -0.5], [0.1, 2.2, 0.1], [0.3, 4.0, 0.0], [0.5, 5.6, -0.1], [0.78, 7.1, 0.05], [1.45, 5.9, 0.75], [-0.75, 0, -0.6]]
    R = [[1.15, 2.0, 1.1], [0.95, 1.3, 0.95], [0.78, 1.6, 0.78], [0.68, 1.5, 0.68], [0.8, 1.2, 0.76], [0.66, 1.1, 0.66], [0.55, 0.75, 0.55], [0.95, 1.1, 0.9]]

    def bare(m, level, g):
        path = line[[(0, 1, 2, 3, 4, 5), (0, 1, 3, 5), (0, 3, 5)][level], :] if level else line
        tube(m, TREE, 'bark_pale', path, np.linspace(0.2, 0.05, len(path)), (7, 5, 3)[level])
        for a, b, c in (([0.55, 6.0, 0], [1.6, 7.4, 1.0], [2.0, 9.0, 1.3]), ([0.85, 8.0, 0.1], [0.1, 9.0, -0.6], [-0.4, 10.0, -0.7]))[:(2, 2, 1)[level]]:
            n = (4, 2, 1)[level]
            tube(m, TREE, 'bark_pale', bezier(a, b, c, n), np.linspace(0.07, 0.015, n + 1), (5, 3, 3)[level])
        for p, d in (((2.0, 8.9, 1.3), (0.5, 1, 0.2)), ((-0.4, 9.9, -0.7), (-0.4, 1, -0.2)), ((1.0, 9.1, 0.2), (0.2, 1, 0.3)))[:(3, 2, 0)[level]]:
            cards(m, TREE, ['twig'], p, np.cross(d, [0.3, 0.1, 0.9]), d, 1.1, g, 'quad', wind=(0.3, 0.8))
    return dome_plant('vine_tower', C, R, (300, 100, 46), (0.52, 0.88, 1.1), (18, 7, 1), (28, 10, 0), (7, 2, 0), 9.6, bare)


def press(mesh, limit, soft):
    """Flattens what sticks out towards the road (+x), so that hanging plants stay on their wall."""
    for p in mesh.pos:
        over = np.maximum(p[:, 0] - (limit - soft), 0)
        p[:, 0] = np.where(over > 0, limit - soft + soft * np.tanh(over / soft), p[:, 0])


def curtain(name, width, height, counts, seed_bow, top_mats, lip=0.25):
    """Vines falling from a lip at the origin down the face behind them; the face looks along +x.

    The fringe has tongues of different lengths and thins out at both ends, so that neighbours merge without showing where one stops.
    counts: columns of matted leaves and single strands per level of detail.
    """
    out = []
    ph = rng_for(name).uniform(0, TAU, 3)

    def reach(z):
        t = np.clip(2 * z / width, -1, 1)
        return float(np.clip((1 - abs(t) ** 2.4) * (0.68 + 0.34 * math.sin(2.7 * t + ph[0]) + 0.16 * math.sin(6.9 * t + ph[1])), 0.1, 1))

    def hang(m, g, cell, z, top, bottom, x, sc, seg):
        """A piece of the fringe that keeps the size of its leaves: short pieces show the lower end of the picture."""
        w, h = TREE.cells[cell]['size']
        ln = min(top - bottom, h * sc * 0.94)
        y = np.linspace(bottom + ln, bottom, seg + 1)
        side = np.linspace(0, g.normal(0, 0.1), seg + 1) + z
        path = np.stack([x + seed_bow * np.sin(np.clip(-y / height, 0, 1) * math.pi) + g.normal(0, 0.02, seg + 1), y, side], -1)
        strip(m, TREE, cell, path, [1, 0.05, g.normal(0, 0.12)], sc, width=g.uniform(0.9, 1.15), rng=g, wind=(0.03, 0.7), v0=min(0.97, 0.03 + ln / (h * sc)), v1=0.03)

    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        mats, strands = counts[level]
        size = (0.8, 1.0, 1.35)[level]
        h = TREE.cells['vine_cur']['size'][1] * size
        for i in range(mats):
            z = ((i + 0.5 + g.uniform(-0.3, 0.3)) / mats - 0.5) * (width - 0.5)
            ln = height * reach(z) * g.uniform(0.86, 1.1)
            pieces = max(1, math.ceil(ln / (h * 0.62))) if level < 2 else 1
            for j in range(pieces):
                # Laid like shingles: the upper piece hangs over the lower one.
                hang(m, g, 'vine_cur', z + g.normal(0, 0.1), 0.05, -ln * (j + 1) / pieces, 0.05 + 0.05 * (pieces - 1 - j), size * g.uniform(0.85, 1.15) * (ln / (h * 0.9) if level == 2 and ln > h * 0.9 else 1), (2, 1, 1)[level])
        for i in range(strands):
            z = ((i + 0.5 + g.uniform(-0.4, 0.4)) / strands - 0.5) * width
            hang(m, g, g.choice(['vine_str1', 'vine_str2']), z, 0.05, -height * min(1.0, reach(z) * g.uniform(0.9, 1.35) + 0.06), 0.12 + 0.05 * g.random(), size * g.uniform(0.8, 1.2), (3, 1, 1)[level])
        k = top_mats[level]
        for i in range(k):
            z = ((i + g.uniform(0.2, 0.8)) / k - 0.5) * width
            q = np.array([-lip * g.uniform(0.0, 1.0), 0.04 + 0.1 * g.random(), z])
            cards(m, TREE, ['vine_far' if level else g.choice(['vine_mat1', 'vine_mat2'])], q, [g.uniform(0.3, 1.1), 1, g.normal(0, 0.25)], [-0.7, 0.9, g.normal(0, 0.3)], (0.62, 0.44, 0.66)[level] * g.uniform(0.8, 1.15), g, ('hull', 'quad', 'quad')[level], (0.3, 0.2, 0.0)[level],
                  bend=lambda pts, nn: nn + np.array([0.5, 0.6, 0]), wind=(0.05, 0.4))
        if level == 0:
            for i in range(5):
                q = np.array([-lip * g.uniform(0, 1.2), 0.08, g.uniform(-0.5, 0.5) * width])
                cards(m, TREE, ['vine_spr'], q, [1, 0.4, g.normal(0, 0.5)], [g.uniform(-0.2, 0.5), 1, g.normal(0, 0.4)], g.uniform(0.45, 0.75), g, 'quad', wind=(0.1, 1.0), bend=lambda pts, nn: nn + UP * 0.6)

        def shade(p):
            return np.clip(0.62 + 0.38 * (1 - np.clip(-p[:, 1] / height, 0, 1)) + (p[:, 0] - 0.1) * 1.2, 0.2, 1)
        press(m, 0.2, 0.12)
        out.append(finish(m, 1.0, shade, floor=0.35, sway=0.0, flutter=0.5))
    return out, dict(height=0.6, drop=height, width=width, clumps=[])


@plant('vine_curtainA', 'tree', 'wall')
def vine_curtain_a():
    return curtain('vine_curtainA', 3.6, 3.7, ((6, 9), (3, 4), (2, 1)), 0.12, (9, 4, 2))


@plant('vine_curtainB', 'tree', 'wall')
def vine_curtain_b():
    return curtain('vine_curtainB', 2.6, 2.0, ((5, 8), (3, 3), (2, 1)), 0.05, (7, 3, 1))


@plant('vine_spill', 'tree', 'wall')
def vine_spill():
    """Runs along the top of a parapet and hangs down on the far side (-x); hardly anything on the road side."""
    W = 3.0
    out = []
    for level in range(3):
        g = rng_level('vine_spill', level)
        m = Mesh()
        n = (11, 5, 2)[level]
        for i in range(n):
            z = ((i + g.uniform(0.2, 0.8)) / n - 0.5) * W
            q = np.array([-0.24 - 0.12 * g.random(), 0.05 + 0.07 * g.random(), z])
            cards(m, TREE, ['vine_far' if level else g.choice(['vine_mat1', 'vine_mat2'])], q, [g.uniform(-0.2, 0.25), 1, g.normal(0, 0.2)], [-0.4, 0.1, g.choice([-1, 1])], (0.34, 0.27, 0.48)[level] * g.uniform(0.85, 1.15), g, ('hull', 'quad', 'quad')[level], (0.3, 0.2, 0)[level], wind=(0.03, 0.3),
                  bend=lambda pts, nn: nn + UP * 0.6)
        k = (6, 3, 1)[level]
        for i in range(k):
            z = ((i + 0.5) / k - 0.5) * W * 0.8 + g.normal(0, 0.1)
            cell = 'vine_cur' if i % 3 == 0 else g.choice(['vine_str1', 'vine_str2'])
            ln = g.uniform(0.7, 1.35)
            y = np.linspace(0.1, -ln, (4, 2, 1)[level] + 1)
            strip(m, TREE, cell, np.stack([-0.42 - 0.12 * np.sin(np.linspace(0, 1, len(y)) * math.pi), y, np.full(len(y), z)], -1), [-1, 0.1, 0], ln / 1.9, width=1.4, rng=g, wind=(0.02, 0.7), v1=0.03)
        if level < 2:
            for i in range((9, 4)[level]):
                cards(m, TREE, ['vine_spr'], [-0.2 - 0.2 * g.random(), 0.05, g.uniform(-0.5, 0.5) * W], [1, 0.5, g.normal(0, 0.6)], [g.uniform(-0.6, 0.05), 1, g.normal(0, 0.6)], g.uniform(0.32, 0.55), g, 'quad', wind=(0.1, 1.0), bend=lambda pts, nn: nn + UP * 0.7)
        press(m, 0.02, 0.05)
        out.append(finish(m, 0.6, lambda p: np.clip(0.7 + p[:, 1] * 0.6, 0.35, 1), floor=0.35, sway=0.0, flutter=0.5))
    return out, dict(height=0.6, drop=1.4, width=W, clumps=[])


# ------------------------------------------------------------------ undergrowth

def bananas(name, stems, seed):
    rng = rng_for(name)
    spec = []
    for x, z, h, lean_a, lean in stems:
        leaves = []
        n = int(round(8 + (h - 1.5) * 1.6))
        for i in range(n):
            q = i / (n - 1)
            leaves.append((i * 2.55 + rng.normal(0, 0.25) + seed, 1.35 - 1.25 * q + rng.normal(0, 0.07), (1.75 + 0.75 * math.sin(math.pi * (0.25 + 0.6 * q))) * (0.62 + 0.13 * h) * rng.uniform(0.88, 1.1), 0.75 + 1.25 * q + rng.normal(0, 0.12),
                           'banana2' if rng.random() < 0.08 + 0.5 * q ** 1.5 else 'banana1'))
        dead = [(rng.uniform(0, TAU), rng.uniform(1.0, 1.7) * (0.6 + 0.15 * h)) for _ in range(int(3 + h))]
        spec.append((x, z, h, lean_a, lean, leaves, dead))
    H = max(s[2] for s in spec) + 1.7
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        tops = []
        for x, z, h, la, lean, leaves, dead in spec:
            top = np.array([x + math.cos(la) * lean, h, z + math.sin(la) * lean])
            stem = bezier([x, -0.6, z], [x, h * 0.6, z], top, (5, 2, 1)[level])
            tube(m, UNDER, 'bark_banana', stem, np.linspace(0.05 + 0.032 * h, 0.03 + 0.018 * h, len(stem)), (8, 5, 3)[level], ao=0.9)
            tops.append(top)
            for i, (a, el, ln, droop, cell) in enumerate(leaves):
                if level == 2 and i % 2:
                    continue
                d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)])
                p = arch(top - UP * 0.1, d, ln, droop, (5, 3, 2)[level], g.normal(0, 0.12))
                face = np.cross(np.cross(d, UP), d) if abs(d[1]) < 0.97 else np.array([-math.cos(a), 0.2, -math.sin(a)])
                strip(m, UNDER, cell, p, face, ln / 2.4, fold=(0.32, 0, 0)[level], width=1.12, rng=g, wind=(0.05, 1.0), roll=g.normal(0, 0.35), lift=0.35)
            for i, (a, ln) in enumerate(dead):
                if level == 2 or (level == 1 and i % 2):
                    continue
                d = np.array([math.cos(a), 0.15, math.sin(a)])
                y = h * g.uniform(0.72, 0.98)
                b = np.array([np.interp(y, stem[:, 1], stem[:, 0]), y, np.interp(y, stem[:, 1], stem[:, 2])])
                p = arch(b, d, ln, 6.0, (4, 2)[level])
                p[:, [0, 2]] = b[[0, 2]] + (p[:, [0, 2]] - b[[0, 2]]) * 0.62
                strip(m, UNDER, 'banana_dead', p, [math.cos(a), 0.6, math.sin(a)], ln / 1.8, fold=-0.4 if level == 0 else 0, width=0.8, rng=g, wind=(0.02, 0.4), roll=g.normal(0, 0.8), lift=0.5)
        T = np.array(tops)

        def shade(p):
            r = np.min(np.linalg.norm((p[:, None] - T[None]) * [1, 0.7, 1], axis=-1), 1)
            return np.clip(0.32 + r * 0.55, 0, 1) * (0.55 + 0.45 * np.clip(p[:, 1] / 1.4, 0, 1))
        out.append(finish(m, H, shade, floor=0.3, sway=0.12, flutter=0.55))
    return out, dict(height=H, clumps=[])


@plant('banana_A', 'under', 'banana')
def banana_a():
    return bananas('banana_A', [(0, 0, 2.9, 0.4, 0.25), (0.75, 0.55, 2.2, 0.8, 0.35), (-0.7, 0.35, 2.5, 2.6, 0.35), (0.25, -0.8, 1.6, 4.8, 0.3), (-0.45, -0.55, 0.9, 3.9, 0.15)], 0.0)


@plant('banana_B', 'under', 'banana')
def banana_b():
    return bananas('banana_B', [(0, 0, 2.3, 5.9, 0.35), (0.6, -0.4, 1.4, 5.2, 0.25), (-0.4, 0.5, 1.0, 2.2, 0.15)], 1.7)


@plant('fern_tree', 'under', 'fern')
def fern_tree():
    """Tree fern."""
    H = 3.1
    line = bezier([0, -0.6, 0], [0.0, 1.4, 0.1], [0.45, H, 0.0], 8)
    top = line[-1]
    rng = rng_for('fern_tree')
    fr = [(i * 2.39996 + rng.normal(0, 0.12), 1.15 - 1.15 * (i / 17) + rng.normal(0, 0.06), rng.uniform(1.75, 2.35), 1.05 + 0.5 * i / 17) for i in range(18)]
    out = []
    for level in range(3):
        g = rng_level('fern_tree', level)
        m = Mesh()
        p = line[::(1, 4, 8)[level]]
        tube(m, UNDER, 'bark_fern', p, np.linspace(0.13, 0.085, len(p)), (8, 5, 3)[level])
        for i, (a, el, ln, droop) in enumerate(fr):
            if level == 1 and i % 3 == 2 or level == 2 and i % 3:
                continue
            d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)])
            q = arch(top + d * 0.04, d, ln, droop, (6, 3, 2)[level], g.normal(0, 0.1))
            strip(m, UNDER, 'tfern', q, np.cross(np.cross(d, UP), d), ln / 2.15, fold=(0.16, 0, 0)[level], width=(1.0, 1.1, 1.5)[level], rng=g, wind=(0.05, 0.9), roll=g.normal(0, 0.25))
        if level == 0:
            for i in range(7):
                a = i * 0.93
                q = arch(top - UP * 0.1, [math.cos(a), -0.1, math.sin(a)], 1.2, 5.0, 3)
                q[:, [0, 2]] = top[[0, 2]] + (q[:, [0, 2]] - top[[0, 2]]) * 0.5
                strip(m, UNDER, 'fern2', q, [math.cos(a), 0.4, math.sin(a)], 1.15, rng=g, wind=(0.02, 0.4))

        def shade(p):
            r = np.linalg.norm(p - top, axis=1)
            return np.clip(0.3 + r * 0.5, 0, 1) * np.where(p[:, 1] < H - 0.4, 0.8, 1)
        out.append(finish(m, H + 0.8, shade, floor=0.25, sway=0.08, flutter=0.5))
    return out, dict(height=H + 0.9, clumps=[])


@plant('fern_bush', 'under', 'fern')
def fern_bush():
    """Knee to waist high clump of forest ferns."""
    return rosette_plant(UNDER, 'fern_bush', ['fern1', 'fern1', 'fern2', 'tfern'], 22, 1.15, (1.2, 0.45), 1.15, 0.28, 0.95, (4, 2, 1), fold=0.12, keep=(1, 2, 1), far=crossed_quads(UNDER, 'fern_far', 1.15, 3), native=1.02)


@plant('fern_wall', 'under', 'fern')
def fern_wall():
    """Sword and strap ferns that root in joints and at wall feet; they only grow towards +x."""
    return rosette_plant(UNDER, 'fern_wall', ['sword1', 'sword2', 'sword1', 'fern2'], 15, 0.55, (1.15, 0.15), 1.5, 0.12, 0.42, (4, 2, 1), keep=(1, 2, 3), half=True, native=0.74, floor=0.35)


@plant('ray', 'under', 'lush')
def ray():
    """Giant taro: upright stalks with shiny arrow leaves."""
    rng = rng_for('ray')
    spec = [(i * 2.39996 + rng.normal(0, 0.2), rng.uniform(0.85, 1.55) * (1 - 0.35 * (i / 8)), rng.uniform(0.18, 0.5) + 0.35 * i / 8, rng.uniform(0.75, 1.1)) for i in range(9)]
    out = []
    for level in range(3):
        g = rng_level('ray', level)
        m = Mesh()
        for i, (a, h, lean, s) in enumerate(spec):
            if level == 2 and i % 2:
                continue
            o = np.array([math.cos(a), 0, math.sin(a)])
            tip = o * (lean + 0.1) + UP * h
            stalk = bezier(o * 0.05 - UP * 0.2, o * lean * 0.35 + UP * h * 0.75, tip, (3, 1, 1)[level])
            if level < 2:
                tube(m, UNDER, 'bark_banana', stalk, np.linspace(0.024, 0.011, len(stalk)), 3, span=0.2, seed=0.4)
            d = unit(o * 0.9 - UP * g.uniform(0.25, 0.75) + g.normal(0, 0.12, 3))
            p = arch(tip - d * 0.2 * s, d, 1.08 * s, 0.5, (4, 2, 1)[level])
            strip(m, UNDER, 'ray', p, unit(o * 0.55 + UP), s, fold=(0.22, 0.18, 0)[level], rng=g, wind=(0.3, 0.9), roll=g.normal(0, 0.2), lift=0.4)
        out.append(finish(m, 1.7, lambda p: np.clip(0.3 + p[:, 1] * 0.5 + np.hypot(p[:, 0], p[:, 2]) * 0.25, 0, 1), floor=0.25, sway=0.06, flutter=0.45))
    return out, dict(height=1.75, clumps=[])


@plant('rieng', 'under', 'lush')
def rieng():
    """Wild ginger thicket."""
    return rosette_plant(UNDER, 'rieng', ['rieng'], 17, 1.75, (1.42, 0.95), 0.75, 0.5, 1.75, (4, 2, 1), keep=(1, 2, 3), native=1.7, width=1.15, floor=0.3)




@plant('bush_A', 'under', 'shrub')
def bush_a():
    """Dense glossy shrub, chest high to two metres."""
    return shrub(UNDER, 'bush_A', 'bush', [[0, 1.45, 0], [0.75, 1.05, 0.35], [-0.7, 1.1, 0.45], [0.2, 1.0, -0.8], [-0.35, 0.75, -0.55], [0.55, 0.6, 0.85]], [[0.75, 0.6, 0.75], [0.65, 0.5, 0.65], [0.65, 0.5, 0.65], [0.65, 0.5, 0.6], [0.55, 0.45, 0.55], [0.5, 0.42, 0.5]],
                 (92, 24, 9), (1.05, 0.72, 1.15), 2.05)


@plant('bush_B', 'under', 'shrub')
def bush_b():
    """Low sprawling shrub with pink flowers (mua)."""
    return shrub(UNDER, 'bush_B', 'mua', [[0, 0.75, 0], [0.75, 0.55, 0.2], [-0.65, 0.6, 0.4], [0.1, 0.5, -0.75], [0.2, 0.45, 0.8]], [[0.65, 0.5, 0.65], [0.55, 0.42, 0.55], [0.55, 0.42, 0.55], [0.5, 0.4, 0.5], [0.5, 0.38, 0.5]], (68, 18, 7), (0.95, 0.66, 1.1), 1.25)


@plant('reed_A', 'under', 'reed')
def reed_a():
    return stand(UNDER, 'reed_A', 17, 0.95, ['reed1', 'reed1', 'reed2', 'reed2', 'reed_dry'], 9, 3.15, 1.0)


@plant('reed_B', 'under', 'reed')
def reed_b():
    return stand(UNDER, 'reed_B', 9, 0.5, ['reed1', 'reed2', 'reed_dry'], 4, 2.6, 0.82)


@plant('grass_A', 'under', 'grass')
def grass_a():
    return stand(UNDER, 'grass_A', 13, 0.62, ['grass1', 'grass1', 'grass2'], 0, 0.95, 1.0, lean=0.4)


@plant('grass_B', 'under', 'grass')
def grass_b():
    return stand(UNDER, 'grass_B', 9, 0.36, ['grass3', 'grass3', 'weed1', 'grass2'], 0, 0.5, 0.85, lean=0.45, counts=(1, 0.5, 0.25))


@plant('weed', 'under', 'grass')
def weed():
    return stand(UNDER, 'weed', 9, 0.32, ['weed1', 'weed2', 'weed1', 'grass3'], 0, 0.5, 0.95, lean=0.5, counts=(1, 0.5, 0.25))


@plant('muong', 'under', 'ground')
def muong():
    """Beach morning glory: a flat net of round leaves on the sand."""
    out = []
    rng = rng_for('muong')
    spec = [(rng.uniform(0, TAU), 1.5 * math.sqrt((i + 0.3) / 13), rng.uniform(0, TAU), rng.choice(['muong', 'muong2', 'muong2']), rng.uniform(0.85, 1.2)) for i in range(13)]
    for level in range(3):
        g = rng_level('muong', level)
        m = Mesh()
        for i, (a, r, t, cell, s) in enumerate(spec[:: (1, 2, 5)[level]]):
            cards(m, UNDER, [cell], [math.cos(a) * r, 0.05 + 0.012 * i, math.sin(a) * r], UP + g.normal(0, 0.1, 3), [math.cos(t), 0, math.sin(t)], s * (1, 1.35, 2.2)[level], g, ('hull', 'quad', 'quad')[level], (0.12, 0, 0)[level], wind=(0.0, 0.15))
        out.append(finish(m, 0.3, lambda p: np.ones(len(p)), floor=0.9, sway=0, flutter=0.3))
    return out, dict(height=0.25, clumps=[])
