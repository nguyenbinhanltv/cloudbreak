"""Plants of the driest coast of Vietnam, at the end of the dry season: thorn scrub, small crooked trees, prickly pear, succulents, straw.

Nearly everything here shows its wood. Shrubs grow from several stems out of bare ground, their crowns are open below and cut by the wind
above; trees are no taller than a house and never straight. Models that the wind has shaped lean towards +x.
"""
import math

import numpy as np

from drykit import Look, colonise, dry_tree, gather, prickly_pear, ribbed, strewn
from plantkit import TAU, UP, Atlas, Mesh, arch, bezier, cards, finish, openness, rng_for, sort_outside_in, strip, tube, unit
from treekit import crossed_quads, plant, rng_level, stand

SCRUB, STEM = Atlas('scrub'), Atlas('stem')


def lumps(blobs, floor=0.0):
    """A space made of ellipsoids: rows of (x, y, z, rx, ry, rz)."""
    b = np.array(blobs, float)

    def inside(p):
        return (np.linalg.norm((p[:, None] - b[None, :, :3]) / b[None, :, 3:], axis=-1).min(1) < 1) & (p[:, 1] > floor)
    low, high = (b[:, :3] - b[:, 3:]).min(0), (b[:, :3] + b[:, 3:]).max(0)
    return inside, low, high


def from_ground(rng, count, spread, height, foot=0.12, out=1.0):
    """Stems that leave the ground close together and part at once."""
    stems = []
    for i in range(count):
        a = i * 2.39996 + rng.normal(0, 0.35)
        o = np.array([math.cos(a), 0, math.sin(a)])
        b = o * foot * rng.uniform(0.4, 1.2)
        r = spread * rng.uniform(0.5, 1.1)
        stems.append(np.array([b - UP * 0.25, b, b + o * r * 0.45 * out + UP * height * 0.4, b + o * r * out + UP * height * rng.uniform(0.75, 1.1)]))
    return stems


def bush(name, blobs, stems, goals, look, H, step=0.1, reach=0.75, kill=0.2, trunk=0.026, tip=0.0032, spread=0.35, bark='bark_shrub', floor=0.12, jitter=0.3, density=0.9, **kw):
    """A shrub of several stems that fills the given lumps."""
    rng = rng_for(name)
    inside, low, high = lumps(blobs, floor * H)
    wood = colonise(rng, from_ground(rng, stems, spread, H * 0.32), strewn(rng, inside, low, high, goals), step=step, reach=reach, kill=kill, pull=(0, 0.06, 0), jitter=jitter, trunk=trunk, tip=tip, limit=90)
    base = dict(thinnest=(0.0042, 0.008, 0.014), tolerance=(0.03, 0.09, 0.2), sides=((0.02, 5), (0, 3)), shortest=(0.12, 0.35, 0.5), fat=(1, 1.15, 1.5))
    return dry_tree(SCRUB, name, wood, look, H, bark, density=density, floor=0.2, gamma=0.95, sway=0.08, flutter=0.4, **{**base, **kw})


THORN = dict(near=['thorn_spr1', 'thorn_spr2'], over=['thorn_top'], far=['thorn_far'])


@plant('scrub_thorn', 'scrub', 'shrub')
def scrub_thorn():
    """Dense thorn shrub, taller than a man: grey stems, small dark leaves, a lumpy crown that comes down to the ground on most sides."""
    look = Look(**THORN, scale=0.78, over_scale=0.95, far_scale=1.02, groups=(17, 8), turn=(2, 2), fill=0.7, extra=0.45, sink=0.55)
    return bush('scrub_thorn', [[0, 1.45, 0, 0.85, 0.8, 0.8], [0.75, 1.05, 0.3, 0.72, 0.72, 0.66], [-0.65, 0.95, 0.45, 0.68, 0.7, 0.62], [0.1, 0.85, -0.75, 0.72, 0.65, 0.58], [-0.6, 0.6, -0.35, 0.55, 0.5, 0.55], [0.2, 0.5, 0.75, 0.6, 0.42, 0.45]], 9, 260, look, 2.2, kill=0.17, trunk=0.026, spread=0.55, floor=0.09)


@plant('scrub_wind', 'scrub', 'shrub')
def scrub_wind():
    """The same shrub where the sea wind reaches it: low and long, rising from the windward side like a wedge."""
    look = Look(**THORN, scale=0.7, over_scale=0.88, far_scale=1.02, groups=(15, 7), turn=(2, 2), fill=0.8, extra=0.35, sink=0.55, upright=0.0)
    return bush('scrub_wind', [[0.45, 0.85, 0, 0.8, 0.52, 0.75], [1.05, 0.95, 0.3, 0.6, 0.5, 0.58], [-0.25, 0.55, 0.35, 0.72, 0.45, 0.65], [-0.8, 0.33, -0.15, 0.6, 0.3, 0.62], [0.35, 0.5, -0.65, 0.72, 0.45, 0.48], [0.9, 0.45, -0.1, 0.6, 0.35, 0.6]], 8, 230, look, 1.5, kill=0.165, trunk=0.024, spread=0.5, floor=0.07)


@plant('scrub_low', 'scrub', 'shrub')
def scrub_low():
    """Knee-high cushion of thin grey twigs with hard little leaves."""
    look = Look(near=['low_spr'], over=['low_top'], far=['low_far'], scale=0.76, over_scale=0.85, far_scale=1.08, groups=(8, 4), turn=(2, 2), fill=0.75, extra=0.4, sink=0.7)
    return bush('scrub_low', [[0, 0.38, 0, 0.42, 0.32, 0.4], [0.35, 0.27, 0.2, 0.36, 0.26, 0.34], [-0.32, 0.24, -0.15, 0.36, 0.24, 0.36]], 7, 80, look, 0.75, step=0.07, reach=0.5, kill=0.135, trunk=0.011, tip=0.0026, spread=0.26, floor=0.06)


@plant('scrub_bare', 'scrub', 'shrub')
def scrub_bare():
    """One shrub in four has dropped its leaves: a tangle of pale grey twigs."""
    look = Look(near=['bare_spr'], far=['bare_far'], scale=0.8, far_scale=1.15, groups=(9, 4), turn=(2, 2), extra=0.6, sink=1.0, spread=0.6)
    return bush('scrub_bare', [[0, 0.95, 0, 0.75, 0.65, 0.7], [0.55, 0.7, 0.35, 0.5, 0.52, 0.5], [-0.5, 0.65, -0.3, 0.5, 0.5, 0.5]], 8, 75, look, 1.6, kill=0.22, trunk=0.022, spread=0.45, bark='bark_twig', density=0.25, floor=0.1)


def small_tree(name, H, trunk_path, blobs, goals, look, trunk, bark, twig_bark, step=0.17, reach=1.5, kill=0.42, tip=0.006, pull=(0, 0.1, 0), jitter=0.24, flare=(0.6, 0.35, 5), density=0.4, **kw):
    rng = rng_for(name)
    inside, low, high = lumps(blobs)
    wood = colonise(rng, trunk_path, strewn(rng, inside, low, high, goals), step=step, reach=reach, kill=kill, pull=pull, jitter=jitter, trunk=trunk, tip=tip)
    return dry_tree(SCRUB, name, wood, look, H, bark, twig_bark, density=density, flare=flare, **{**dict(thinnest=(0.006, 0.014, 0.034), tolerance=(0.03, 0.1, 0.24), shortest=(0.15, 0.5, 1.0)), **kw})


# Flat broken crown on a trunk that has changed its mind twice.
COC_TRUNK = [np.array([[-0.1, -0.5, 0], [0, 0, 0], [0.28, 0.7, 0.05], [0.22, 1.35, -0.12], [0.5, 1.9, -0.05], [0.45, 2.3, 0.05]])]
COC_CROWN = [[0.3, 4.6, 0.1, 1.5, 0.65, 1.4], [1.7, 4.2, 0.6, 1.15, 0.55, 1.1], [-1.2, 4.0, 0.7, 1.2, 0.55, 1.1], [0.2, 3.9, -1.5, 1.2, 0.5, 1.0], [1.5, 3.4, -0.7, 0.7, 0.4, 0.6]]


@plant('tree_coc', 'scrub', 'tree')
def tree_coc():
    """Lannea in leaf: pale crooked trunk, thick knobbly twigs, light tufts of leaves only at their ends."""
    look = Look(near=['coc_spr'], far=['coc_far'], scale=1.3, far_scale=1.0, groups=(14, 7), turn=(2, 2), upright=0.55, sink=1.0, spread=0.3, flat=0.2)
    return small_tree('tree_coc', 5.6, COC_TRUNK, COC_CROWN, 230, look, 0.15, 'bark_pale', 'bark_pale', kill=0.42, tip=0.0105, jitter=0.3)


@plant('tree_coc_bare', 'scrub', 'tree')
def tree_coc_bare():
    """The same tree without a single leaf: half of them stand like this in May."""
    rng = rng_for('tree_coc_bare')
    trunk = [np.array([[0.1, -0.5, 0], [0, 0, 0], [-0.3, 0.8, 0.1], [-0.1, 1.6, 0.2], [0.15, 2.2, 0.05]])]
    crown = [[0.1, 4.3, 0, 1.3, 0.9, 1.3], [1.4, 3.8, 0.5, 1.0, 0.7, 1.0], [-1.4, 3.7, -0.3, 1.1, 0.75, 1.0], [0.0, 3.3, 1.5, 1.0, 0.6, 0.8]]
    look = Look(near=['bare_spr'], far=['bare_far'], scale=1.05, far_scale=1.35, groups=(12, 6), turn=(2, 2), upright=0.4, sink=1.6, spread=0.35, flat=0.1, extra=0.25)
    return small_tree('tree_coc_bare', 5.2, trunk, crown, 230, look, 0.14, 'bark_pale', 'bark_pale', kill=0.37, tip=0.0085, jitter=0.32, density=0.15)


@plant('tree_wind', 'scrub', 'tree')
def tree_wind():
    """Small-leaved evergreen of the crests, combed inland: the trunk lies over, the crown streams away from the sea in flat layers."""
    trunk = [np.array([[-0.5, -0.5, 0], [-0.35, 0, 0], [-0.1, 0.55, 0.08], [0.2, 0.95, -0.05], [0.65, 1.35, 0.0]])]
    crown = [[0.1, 1.9, 0, 0.8, 0.32, 0.9], [1.0, 2.35, 0.25, 1.1, 0.4, 1.1], [2.1, 2.75, -0.1, 1.2, 0.42, 1.05], [1.6, 2.0, -0.7, 0.9, 0.3, 0.7], [2.9, 2.5, 0.3, 0.8, 0.3, 0.8], [-0.5, 1.45, 0.1, 0.45, 0.22, 0.55]]
    look = Look(near=['wind_spr'], over=['wind_top'], far=['wind_far'], scale=0.9, over_scale=1.05, far_scale=1.02, groups=(18, 9), turn=(2, 2), upright=0.1, sink=0.55, fill=0.8, extra=0.4, flat=0.5)
    return small_tree('tree_wind', 3.5, trunk, crown, 340, look, 0.12, 'bark_grey', 'bark_shrub', step=0.14, kill=0.26, tip=0.0055, pull=(0.28, 0.02, 0), jitter=0.24, density=0.75)


@plant('tree_bang', 'scrub', 'tree')
def tree_bang():
    """Indian almond: a straight trunk and level tiers of big leaves with air between them, like a pagoda."""
    name, H = 'tree_bang', 6.6
    rng = rng_for(name)
    line = np.array([[-0.05, -0.6, 0], [0, 0, 0], [0.14, 1.5, 0.05], [0.05, 2.7, -0.08], [0.2, 3.9, 0.0], [0.12, 4.9, 0.1], [0.3, 5.6, 0.0]])
    at = lambda y: np.array([np.interp(y, line[:, 1], line[:, k]) for k in range(3)])
    limbs, spots = [], []
    for tier, (y0, reach, n) in enumerate(((2.5, 2.35, 5), (3.7, 2.75, 6), (4.85, 2.35, 6), (5.55, 1.45, 4))):
        for i in range(n):
            a = tier * 1.1 + i / n * TAU + rng.normal(0, 0.24)
            d = np.array([math.cos(a), 0, math.sin(a)])
            ln = reach * rng.uniform(0.62, 1.1)
            y = y0 + rng.normal(0, 0.13)
            end = at(y) + d * ln + UP * (0.1 + 0.12 * tier + rng.uniform(-0.12, 0.3))
            path = bezier(at(y), at(y) + d * ln * 0.5 + UP * 0.22, end, 5)
            limbs.append((path, 0.018 + 0.016 * ln, True))
            across = np.cross(d, UP)
            spots.append((path[-1], d, tier))
            for f, sgn in ((2, 1), (3, -1), (4, 1)):
                if ln < 1.3 and f == 2:
                    continue
                e = path[f] + across * sgn * ln * (0.42 - 0.06 * f) + d * ln * 0.16 + UP * rng.uniform(0.02, 0.18)
                limbs.append((bezier(path[f], (path[f] + e) / 2 + UP * 0.04, e, 2), 0.013, False))
                spots.append((e, unit(e - path[f]), tier))
            spots.append((path[2] + UP * 0.05, d, tier))
    spots.append((line[-1] + UP * 0.1, UP, 4))
    P = np.array([s[0] for s in spots])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        p = line[(0, 1, 2, 3, 4, 5, 6),] if level == 0 else line[(0, 1, 3, 5, 6),] if level == 1 else line[(0, 1, 6),]
        tube(m, SCRUB, 'bark_grey', p, 0.03 + 0.1 * (1 - np.clip(p[:, 1] / H, 0, 1)) ** 0.8, (10, 6, 4)[level], flare=(0.7, 0.35, 5) if level < 2 else None, tile=1.8 * (1, 1.5, 3)[level])
        for k, (path, r, main) in enumerate(limbs):
            if level and not main:
                continue
            q = path[:: (1, 2, 5)[level]] if main else path
            q = np.vstack([q, path[-1]]) if not np.allclose(q[-1], path[-1]) else q
            tube(m, SCRUB, 'bark_twig', q, np.linspace(r, 0.008, len(q)) * (1, 1.1, 1.4)[level], (5, 3, 3)[level], seed=float(k % 7))

        def bend(pts, nn):
            o = unit((pts - at(4.2)) * [0.5, 0.35, 0.5])
            return o * 0.6 + UP * 0.6 + nn * np.sign((nn * (o + UP)).sum(-1, keepdims=True) + 1e-6) * 0.3
        if level == 0:
            for c, d, tier in spots:
                cards(m, SCRUB, ['bang_ros'], c + UP * 0.06, UP + d * 0.25 + g.normal(0, 0.13, 3), d + g.normal(0, 0.8, 3), g.uniform(0.62, 0.85) * (0.8 if tier > 2 else 1), g, 'hull', 0.2, bend=bend, wind=(0.3, 0.8))
                u = unit(d + UP * g.uniform(0.35, 0.8) + g.normal(0, 0.2, 3))
                cards(m, SCRUB, ['bang_spr'], c - u * 0.45, np.cross(u, UP) * g.uniform(-0.5, 0.5) + UP * 0.5 - d * 0.3 + g.normal(0, 0.3, 3), u, g.uniform(0.75, 1.0) * (0.8 if tier > 2 else 1), g, 'hull', bend=bend, wind=(0.1, 0.9))
        else:
            for tier in range(5):
                mine = P[[s[2] == tier for s in spots]]
                who, mid = gather(mine, ((9, 8, 6, 3, 1), (4, 4, 3, 2, 1))[level - 1][tier], g)
                for k in range(len(mid)):
                    r = max(0.34, float(np.linalg.norm((mine[who == k] - mid[k])[:, [0, 2]], axis=1).max())) + 0.3
                    d = unit((mid[k] - at(mid[k][1])) * [1, 0, 1] + 1e-4)
                    cards(m, SCRUB, ['bang_far'], mid[k] + UP * 0.08, UP + d * 0.3 + g.normal(0, 0.12, 3), np.cross(d, UP) + g.normal(0, 0.3, 3), 2 * r / 2.7 * 1.05, g, 'quad', (0.2, 0.0)[level - 1], bend=bend, wind=(0.3, 0.8))
                    for j in range((2, 1)[level - 1]):
                        a = math.atan2(d[2], d[0]) + math.pi / 2 + j * math.pi / 2 + g.normal(0, 0.4)
                        cards(m, SCRUB, ['bang_spr'], mid[k] - UP * 0.25 - d * 0.1, [math.cos(a), 0.25, math.sin(a)], UP * 0.8 + d * 0.6, 2 * r / 1.05 * (0.7, 0.85)[level - 1], g, 'quad', bend=bend, wind=(0.2, 0.9))
        f = finish(m, H, lambda p: openness(p, P[::2], np.full(len(P[::2]), 0.42), 0.75), floor=0.25, gamma=0.85, sway=0.2, flutter=0.4)
        out.append(sort_outside_in(f, at(4.0)))
    return out, dict(height=H, clumps=[])


def bougainvillea(name, spray, far):
    """Sprawls over whatever holds it: canes rise, arch over and hang down towards +x, the coloured bracts on the outside."""
    H = 2.7
    rng = rng_for(name)
    inside, low, high = lumps([[-0.1, 1.85, 0, 0.75, 0.75, 0.95], [0.5, 1.6, 0.55, 0.62, 0.7, 0.62], [0.55, 1.5, -0.5, 0.62, 0.75, 0.62], [0.9, 0.95, 0.05, 0.42, 0.6, 0.8], [-0.4, 1.1, -0.2, 0.55, 0.75, 0.75], [0.1, 0.8, 0.4, 0.6, 0.5, 0.6]])
    wood = colonise(rng, from_ground(rng, 4, 0.3, 0.9, foot=0.08), strewn(rng, inside, low, high, 190), step=0.11, reach=0.9, kill=0.21, pull=(0.05, 0, 0), jitter=0.28, trunk=0.03, tip=0.004, limit=90)
    look = Look(near=[spray], far=[far], scale=0.86, far_scale=0.98, groups=(14, 7), turn=(2, 2), upright=-0.1, sink=0.8, extra=0.45)
    return dry_tree(SCRUB, name, wood, look, H, 'bark_shrub', density=0.9, floor=0.3, sway=0.08, thinnest=(0.005, 0.01, 0.02), sides=((0.02, 5), (0, 3)), shortest=(0.15, 0.4, 0.6))


@plant('hoa_giay', 'scrub', 'shrub')
def hoa_giay():
    return bougainvillea('hoa_giay', 'hoa_spr', 'hoa_far')


@plant('hoa_giay_white', 'scrub', 'shrub')
def hoa_giay_white():
    return bougainvillea('hoa_giay_white', 'hoa_white', 'hoa_far_white')


# ------------------------------------------------------------------ prickly pear

def joint(mesh, p, level, g):
    """Lens of eight corners with a raised middle. Its picture comes from the quarter of pad_skin that suits its age."""
    n = 7
    a = np.arange(n) / n * TAU
    # Egg-shaped, the narrow end at the foot.
    y = np.cos(a)
    out = [p.centre + p.up * c * p.length * 0.5 + p.side * s * p.width * 0.5 * (1 + 0.12 * c) for c, s in zip(y, np.sin(a))]
    out.append(p.foot - p.up * 0.004)
    order = np.argsort(np.append(a, math.pi))
    rim = np.array(out)[order]
    k = len(rim)
    thick = p.length * (0.05 + 0.06 * p.age)
    cx, cy = {0: (0.25, 0.75), 1: (0.75, 0.75), 2: (0.25, 0.25), 3: (0.75, 0.25)}[0 if p.age < 0.2 else 1 if p.age < 0.5 else 2 if p.age < 0.78 else 3]
    turn = g.uniform(-0.4, 0.4)
    size = 0.6
    for sgn in (1, -1):
        front = p.centre - p.up * p.length * 0.05 + p.face * sgn * thick
        pts = np.vstack([rim, front])
        local = np.stack([(pts - p.centre) @ p.side, (pts - p.centre) @ p.up], -1)
        c, s = math.cos(turn + sgn), math.sin(turn + sgn)
        uv = np.stack([cx + (local[:, 0] * c - local[:, 1] * s) / size, cy + (local[:, 0] * s + local[:, 1] * c) / size], -1)
        lo = np.array([0.03 if cx < 0.5 else 0.53, 0.03 if cy < 0.5 else 0.53])
        uv = np.clip(uv, lo, lo + 0.44)
        nn = np.vstack([unit(rim - p.centre) * 0.75 + p.face * sgn * 0.75, p.face * sgn])
        i = np.arange(k)
        tri = np.stack([np.full(k, k), i, (i + 1) % k], -1)
        q = pts[tri[0]]
        if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), p.face * sgn) < 0:
            tri = tri[:, ::-1]
        mesh.add(pts, nn, STEM.uv('pad_skin', uv[:, 0], uv[:, 1]), [1, 0.1, 0.5, 0.5], tri, wood=True)


def pear(name, stems, count, height, spread, size=0.235, bloom=0.14, fruit=0.2, upward=0.7):
    rng = rng_for(name)
    pads = prickly_pear(rng, stems, count, height, spread, size, upward=upward)
    young = [p for p in pads if p.kids == 0]
    dress = {}
    for p in young:
        r = rng.random()
        dress[id(p)] = 'pad3' if r < bloom else 'pad2' if r < bloom + fruit else 'pad1'
    C = np.array([p.centre for p in pads])
    top = max((p.foot + p.up * p.length)[1] for p in pads)
    heart = C.mean(0) * [1, 0.7, 1]
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()

        def bend(pts, nn):
            return nn * 0.8 + unit(pts - heart) * 0.5 + UP * 0.15
        if level < 2:
            for p in pads:
                cell = dress.get(id(p), 'pad1')
                if level == 0:
                    joint(m, p, level, g)
                    # The ring of spines, flowers and fruit that shows beyond the edge.
                    cards(m, STEM, [cell], p.foot, p.face, p.up, p.length / 0.235, g, 'quad', wind=(0, 0.05), bend=bend)
                else:
                    cards(m, STEM, [cell], p.foot, p.face, p.up, p.length / 0.235 * 1.03, g, 'quad', wind=(0, 0.05), bend=bend)
        else:
            a0 = g.uniform(0, math.pi)
            for i in range(3):
                a = a0 + i / 3 * math.pi
                cards(m, STEM, [('pear_far1', 'pear_far2')[i % 2]], [0, -0.04, 0], [math.cos(a), 0.05, math.sin(a)], UP, [top / 1.5], g, 'quad', wind=(0, 0.05), bend=bend)
            for i in range(4):
                a = a0 + i * math.pi / 2
                o = np.array([math.cos(a), 0, math.sin(a)])
                cards(m, STEM, [('pear_far2', 'pear_far1')[i % 2]], o * spread * 0.38 - UP * 0.04, o + UP * 0.15, UP + o * 0.2, [top / 1.5 * 0.72], g, 'quad', wind=(0, 0.05), bend=bend)
        f = finish(m, top, lambda p: openness(p, C, np.full(len(C), size * 0.42), 2.2), floor=0.3, gamma=0.9, sway=0.0, flutter=0.12)
        out.append(sort_outside_in(f, heart))
    return out, dict(height=top, clumps=[])


@plant('cactus_pad', 'stem', 'cactus')
def cactus_pad():
    """Prickly pear as tall as a man: a thicket of flat joints on corky old ones, yellow flowers and red fruit on the youngest."""
    return pear('cactus_pad', 11, 135, 1.75, 1.0, size=0.255)


@plant('cactus_low', 'stem', 'cactus')
def cactus_low():
    """Sprawling young clump that creeps over grit and boulders, hip high."""
    return pear('cactus_low', 11, 78, 0.95, 1.0, size=0.235, bloom=0.2, fruit=0.1, upward=1.0)


# ------------------------------------------------------------------ the other succulents

@plant('cactus_tall', 'stem', 'cactus')
def cactus_tall():
    """Candelabra spurge: a short grey trunk, and arms of thin dark wings that all turn upwards."""
    name, H = 'cactus_tall', 3.5
    rng = rng_for(name)
    trunk = np.array([[0, -0.4, 0], [0, 0, 0], [0.05, 0.5, 0.02], [0.02, 1.0, -0.03], [0.06, 1.5, 0.0], [0.04, 2.0, 0.03]])
    arms = []
    for tier in range(5):
        y = trunk[2] + (trunk[5] - trunk[2]) * tier / 4
        n = (5, 5, 4, 4, 3)[tier]
        for j in range(n):
            a = tier * 0.8 + j / n * TAU + rng.normal(0, 0.12)
            o = np.array([math.cos(a), 0, math.sin(a)])
            out_ = (0.95 - 0.14 * tier) * rng.uniform(0.7, 1.12)
            top = min(H - y[1], (1.35 + 0.12 * tier) * rng.uniform(0.7, 1.15))
            line = bezier(y, y + o * out_ * 0.95 + UP * 0.12, y + o * out_ + UP * top, 8)
            arms.append((line, 0.052 * rng.uniform(0.88, 1.12), 0))
            for _ in range(int(rng.integers(0, 3))):
                k = int(rng.integers(3, 6))
                b = a + rng.uniform(-1.5, 1.5)
                o2 = np.array([math.cos(b), 0, math.sin(b)])
                arms.append((bezier(line[k], line[k] + o2 * 0.24 + UP * 0.03, line[k] + o2 * 0.26 + UP * rng.uniform(0.4, 0.85), 6), 0.043, 1))
    arms.append((bezier(trunk[-1] - UP * 0.1, trunk[-1] + UP * 0.6, trunk[-1] + UP * 1.35, 8), 0.06, 0))
    P = np.vstack([l[len(l) // 2:] for l, _, _ in arms])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        p = trunk[(0, 1, 2, 3, 4, 5),] if level == 0 else trunk[(0, 1, 5),]
        tube(m, STEM, 'bark_drac', p, np.linspace(0.105, 0.05, len(p)), (9, 6, 4)[level], flare=(0.4, 0.2, 4) if level < 2 else None)
        if level < 2:
            for k, (line, r, order) in enumerate(arms):
                length = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
                # Two rings of corners per season's growth: one at the waist, one at the shoulder.
                season = length / max(1, round(length / 0.26))
                ribbed(m, STEM, 'euph_skin', line, [r * 0.7, r, r, r * 0.92], ribs=(4 if order == 0 else 3, 3)[level], stations=max(2, int(round(length / season * 2)) if level == 0 else int(round(length / 0.55))), waist=(0.34, 0.0)[level], every=season, depth=(0.34, 0.5)[level], seed=float(k) * 1.3)
        else:
            for i in range(3):
                a = i / 3 * math.pi + 0.3
                cards(m, STEM, ['euph_far'], [0, -0.05, 0], [math.cos(a), 0.05, math.sin(a)], UP, H / 3.2, g, 'quad', wind=(0, 0.05), bend=lambda pts, nn: nn * 0.6 + unit((pts - UP * 1.6) * [1, 0.3, 1]) * 0.7)
        # Straw caught at its foot.
        for i in range((4, 2, 1)[level]):
            a = i * 2.4
            cards(m, STEM, ['low1'], [math.cos(a) * 0.16, -0.05, math.sin(a) * 0.16], [math.cos(a), 0.2, math.sin(a)], UP, 0.9, g, 'quad', wind=(0, 0.6))
        out.append(finish(m, H, lambda p: openness(p, P[::2], np.full(len(P[::2]), 0.13), 2.0), floor=0.35, gamma=0.9, sway=0.02, flutter=0.08))
    return out, dict(height=H, clumps=[])


@plant('dracaena', 'stem', 'palm')
def dracaena():
    """Dragon tree of the rock ledges: ringed bare stems that fork, a mop of sword leaves on each end, dead ones hanging below it."""
    name, H = 'dracaena', 3.0
    rng = rng_for(name)
    stems = []
    for x, z, h, a, lean, forks in ((0, 0, 2.45, 0.4, 0.5, 2), (0.14, -0.1, 1.75, 5.2, 0.55, 2), (-0.12, 0.1, 1.2, 2.6, 0.45, 0)):
        o = np.array([math.cos(a), 0, math.sin(a)])
        b = np.array([x, 0, z])
        fork = b + o * lean * 0.75 + UP * h * 0.62 if forks else b + o * lean + UP * h
        stems.append((np.vstack([b - UP * 0.3, bezier(b, b + UP * h * 0.4 + o * 0.03, fork, 5)]), 0.052 * (h / 2.4) ** 0.5, not forks))
        for j in range(forks):
            c = a + (-0.9, 1.0)[j] + rng.normal(0, 0.2)
            q = np.array([math.cos(c), 0, math.sin(c)])
            e = fork + q * rng.uniform(0.3, 0.45) + UP * h * rng.uniform(0.3, 0.42)
            stems.append((bezier(fork, fork + q * 0.25 + UP * 0.12, e, 4), 0.034, True))
    heads = [(s[-1], unit(s[-1] - s[-2])) for s, _, tip in stems if tip]
    P = np.array([h[0] for h in heads])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        for k, (line, r, tip) in enumerate(stems):
            q = line if level == 0 else line[[0, len(line) // 2, -1]]
            tube(m, STEM, 'bark_drac', q, np.linspace(r, r * 0.75, len(q)), (8, 5, 3)[level], seed=float(k), flare=(0.5, 0.15, 5) if k % 3 == 0 and level == 0 else None)
        for c, d in heads:
            s = g.uniform(0.85, 1.12)
            for j in range((5, 3, 2)[level]):
                a = j / (5, 3, 2)[level] * math.pi + g.normal(0, 0.15)
                face = np.array([math.cos(a), g.uniform(-0.1, 0.3), math.sin(a)])
                cards(m, STEM, ['drac_side'], c + d * 0.03, face, d * 0.6 + UP * 0.6 + g.normal(0, 0.12, 3), s * (1, 1.05, 1.15)[level], g, ('hull', 'quad', 'quad')[level], bend=lambda pts, nn, c=c: unit(pts - c + UP * 0.2) * 0.7 + nn * 0.35, wind=(0.1, 0.8))
            for j in range((2, 1, 1)[level]):
                cards(m, STEM, ['drac_side'], c + d * (0.05 + 0.05 * j), d + g.normal(0, 0.2, 3), g.normal(0, 1, 3), s * 0.92, g, ('hull', 'quad', 'quad')[level], 0.35, bend=lambda pts, nn, c=c: unit(pts - c + UP * 0.25), wind=(0.1, 0.8))
        out.append(finish(m, H, lambda p: np.clip(np.linalg.norm(p[:, None] - P[None], axis=-1).min(1) / 0.5 + 0.35, 0, 1), floor=0.35, sway=0.1, flutter=0.4))
    return out, dict(height=H, clumps=[])


def sword_rosette(name, n, length, seg=(3, 1, 1), dead=9, mast=0.0, limp=0.0):
    """Agave: stiff swords in a spiral, the inner ones nearly upright, the lowest level with the ground, a skirt of dried ones."""
    rng = rng_for(name)
    spec = []
    for i in range(n):
        q = i / (n - 1)
        spec.append((i * 2.39996 + rng.normal(0, 0.08), 1.42 - 1.3 * q ** 0.85 + rng.normal(0, 0.05), length * (0.72 + 0.38 * math.sin(math.pi * (0.15 + 0.75 * q))) * rng.uniform(0.92, 1.08), rng.uniform(-0.12, 0.3) + limp * q, 'agave_leaf' if rng.random() < 0.6 else 'agave_leaf2'))
    old = [(rng.uniform(0, TAU), rng.uniform(-0.12, 0.12), length * rng.uniform(0.6, 0.9)) for _ in range(dead)]
    H = length * 1.05 + mast
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        for i, (a, el, ln, droop, cell) in enumerate(spec):
            if i % (1, 2, 3)[level]:
                continue
            d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)])
            foot = np.array([math.cos(a), 0, math.sin(a)]) * 0.05 + UP * (0.08 - 0.1 * i / n)
            face = np.cross(np.cross(d, UP), d) if abs(d[1]) < 0.985 else -np.array([math.cos(a), 0, math.sin(a)])
            cell = cell if not mast or g.random() > 0.55 else 'agave_dry'
            strip(m, STEM, cell, arch(foot, d, ln, droop, seg[level]), face, ln / 0.98, fold=(0.45, 0.4, 0)[level], width=(1.25, 1.75, 2.4)[level], rng=g, wind=(0, 0.08), roll=g.normal(0, 0.12), lift=0.35)
        for a, el, ln in old[: (dead, dead // 2, 0)[level]]:
            d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)])
            strip(m, STEM, 'agave_dry', arch(np.array([math.cos(a), 0, math.sin(a)]) * 0.06 + UP * 0.04, d, ln, 0.05, (2, 1, 1)[level]), UP + g.normal(0, 0.4, 3), ln / 0.8, width=1.3, rng=g, wind=(0, 0.05))
        if mast:
            pole = np.array([[0, 0.1, 0], [0.05, mast * 0.35, 0.02], [0.02, mast * 0.7, 0.0], [0.12, mast * 1.02, 0.03]])
            pole = pole if level < 2 else pole[[0, 3]]
            tube(m, STEM, 'bark_pandan', pole, np.linspace(0.036, 0.017, len(pole)), (7, 4, 3)[level], wind=(0, 0.1))
            top = pole[-1] - UP * 0.42
            for i in range((3, 2, 2)[level]):
                a = i / (3, 2, 2)[level] * math.pi + 0.3
                cards(m, STEM, ['mast'], top, [math.cos(a), 0, math.sin(a)], UP + [0.05, 0, 0.02], 1.0, g, ('hull', 'quad', 'quad')[level], wind=(0.1, 0.35))
        shade = lambda p: np.clip(0.28 + np.hypot(p[:, 0], p[:, 2]) * 1.15 / length + p[:, 1] * 0.55 / length, 0, 1)
        out.append(finish(m, H, shade, floor=0.3, sway=0.05 if mast else 0, flutter=0.35))
    return out, dict(height=H, clumps=[])


@plant('agave', 'stem', 'cactus')
def agave():
    return sword_rosette('agave', 46, 1.02)


@plant('agave_mast', 'stem', 'cactus')
def agave_mast():
    """Flowered once and dying: half its swords dried up, a dead mast of four metres with its trays of capsules."""
    return sword_rosette('agave_mast', 34, 0.95, dead=16, mast=3.0, limp=0.7)


@plant('dua_dai', 'stem', 'palm')
def dua_dai():
    """Pandanus behind the beach: leaning forked stems on stilt roots, heads of long keeled leaves that bend over and hang."""
    name, H = 'dua_dai', 2.6
    rng = rng_for(name)
    stems, roots = [], []
    for x, z, h, a, lean in ((0, 0, 1.35, 0.3, 0.55), (0.25, 0.3, 0.95, 1.4, 0.7), (-0.3, 0.05, 1.05, 3.3, 0.7), (0.1, -0.35, 0.75, 4.9, 0.65), (-0.15, 0.5, 0.45, 2.3, 0.5)):
        o = np.array([math.cos(a), 0, math.sin(a)])
        b = np.array([x, 0, z])
        stems.append((np.vstack([b - UP * 0.2, bezier(b, b + UP * h * 0.55 + o * 0.05, b + o * lean + UP * h, 5)]), 0.055))
        for j in range(4):
            c = a + j * 1.6 + rng.normal(0, 0.3)
            q = np.array([math.cos(c), 0, math.sin(c)])
            s = b + UP * rng.uniform(0.2, 0.42) + o * 0.04
            roots.append(bezier(s, s + q * 0.16 + UP * 0.02, b + q * rng.uniform(0.2, 0.34) - UP * 0.15, 3))
    heads = [(s[-1], unit(s[-1] - s[-2])) for s, _ in stems]
    leaves = []
    for k, (c, d) in enumerate(heads):
        n = 34 if k < 3 else 26
        for i in range(n):
            t = (i + 0.5) / n
            leaves.append((k, i * 2.39996 * 1.02 + k, -0.15 + 1.45 * t + rng.normal(0, 0.07), rng.uniform(0.95, 1.35) * (1 - 0.25 * t) * (1 if k < 3 else 0.85), rng.uniform(1.3, 2.5) * (1.1 - 0.6 * t)))
    P = np.array([h[0] for h in heads])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        for k, (line, r) in enumerate(stems):
            q = line if level == 0 else line[[0, len(line) // 2, -1]]
            tube(m, STEM, 'bark_pandan', q, np.linspace(r, r * 0.8, len(q)), (8, 5, 3)[level], seed=float(k))
        if level < 2:
            for k, r in enumerate(roots[:: (1, 2)[level]]):
                tube(m, STEM, 'bark_pandan', r if level == 0 else r[[0, -1]], 0.016, (4, 3)[level], seed=float(k))
            for i, (k, a, el, ln, droop) in enumerate(leaves):
                if level == 1 and i % 2:
                    continue
                c = heads[k][0]
                d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)])
                p = arch(c + d * 0.04 + UP * 0.12 * (el - 0.5), d, ln, droop, (4, 3)[level], g.normal(0, 0.2))
                face = np.cross(np.cross(d, UP), d) if abs(d[1]) < 0.97 else -np.array([math.cos(a), 0.1, math.sin(a)])
                strip(m, STEM, 'pandan_leaf', p, face, ln / 1.28, fold=(0.5, 0)[level], width=(1.05, 1.8)[level], rng=g, wind=(0.03, 0.7), roll=g.normal(0, 0.25), lift=0.35)
            for k, (c, d) in enumerate(heads):
                for i in range((9, 4)[level]):
                    a = i * 2.4 + k
                    q = np.array([math.cos(a), 0, math.sin(a)])
                    ln = g.uniform(0.45, 0.8)
                    p = np.array([c + q * 0.05 - UP * 0.04, c + q * 0.15 - UP * ln * 0.45, c + q * 0.13 - UP * ln])
                    strip(m, STEM, 'pandan_dry', p if level == 0 else p[[0, 2]], q + UP * 0.2, ln, width=1.5, rng=g, wind=(0.02, 0.3), roll=g.normal(0, 0.5))
        else:
            for c, d in heads:
                for i in range(3):
                    a = i / 3 * math.pi + g.normal(0, 0.2)
                    cards(m, STEM, ['pandan_far'], c + UP * 0.02, [math.cos(a), g.uniform(-0.05, 0.25), math.sin(a)], UP + d * 0.2, 0.95, g, 'quad', bend=lambda pts, nn, c=c: unit(pts - c + UP * 0.2) * 0.7 + nn * 0.3, wind=(0.1, 0.7))
        shade = lambda p: np.clip(np.linalg.norm(p[:, None] - P[None], axis=-1).min(1) / 0.75 + 0.15, 0, 1) * np.clip(0.55 + p[:, 1] * 0.45, 0, 1)
        f = finish(m, H, shade, floor=0.3, sway=0.06, flutter=0.45)
        out.append(sort_outside_in(f, P.mean(0)))
    return out, dict(height=H, clumps=[])


# ------------------------------------------------------------------ straw

def tuft(name, n, radius, cells, H, scale, lean, counts=(1.0, 0.45, 0.22)):
    return stand(STEM, name, n, radius, cells, 0, H, scale, lean=lean, counts=counts)


@plant('grass_straw', 'stem', 'grass')
def grass_straw():
    """Tuft of dead grass up to the knee, seed heads gone thin."""
    return tuft('grass_straw', 9, 0.4, ['straw1', 'straw2', 'straw3', 'straw1'], 0.62, 0.86, 0.45)


@plant('grass_mat', 'stem', 'grass')
def grass_mat():
    """What the goats left: ankle-high, grey-yellow, wide open."""
    return tuft('grass_mat', 8, 0.42, ['low1', 'low2', 'low1', 'straw3'], 0.3, 0.95, 0.55)
