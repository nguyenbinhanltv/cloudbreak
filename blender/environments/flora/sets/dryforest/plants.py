"""The lower forest of the pass in February: trees in rust-red leaves or in none, thorny bamboo in the ravines, dark orchards at the foot.

Two plants of the pine forest live here as well, because only this pass needs them: the bent pine of the edges, built from the pictures of
the pine set, and the trunk that a storm threw down.
"""
import math

import numpy as np

import floraset
import treekit
from drykit import Look, colonise, dry_tree, strewn
from plantkit import TAU, UP, Atlas, Mesh, arch, bezier, cards, finish, openness, rng_for, sort_outside_in, tube, unit
from treekit import at_height, fillers, plant, ring, rng_level, tree, trunk_line

DRY = Atlas('dry')


def pine_forest():
    """The builders of the pine set, which draw from its atlas. Its own plants are taken off the list again."""
    here, mine = floraset.current(), dict(treekit.PLANTS)
    module = floraset.FloraSet('pine').module('plants')
    floraset._current = here
    treekit.PLANTS.clear()
    treekit.PLANTS.update(mine)
    return module


PINE = pine_forest()


def cloud(blobs):
    b = np.array(blobs, float)

    def inside(p):
        return np.linalg.norm((p[:, None] - b[None, :, :3]) / b[None, :, 3:], axis=-1).min(1) < 1
    return inside, (b[:, :3] - b[:, 3:]).min(0), (b[:, :3] + b[:, 3:]).max(0)


def upright(rng, H, top, lean, wobble):
    """Trunk that is straight for a tree of the dry forest: it changes direction a little at every fire it survived."""
    y = np.array([-0.6, 0, 0.18, 0.4, 0.62, 0.82, 1.0]) * top
    y[0] = -0.6
    p = np.stack([lean * np.clip(y / top, 0, 1) ** 1.3 + rng.normal(0, wobble, 7) * (y > 0.1), y, rng.normal(0, wobble, 7) * (y > 0.1)], -1)
    return [p]


def forest_tree(name, H, bole, lean, crown, goals, look, trunk, bark, tip, kill, wobble=0.12, step=0.24, reach=2.2, jitter=0.24, density=0.2, **kw):
    rng = rng_for(name)
    inside, low, high = cloud(crown)
    wood = colonise(rng, upright(rng, H, bole, lean, wobble), strewn(rng, inside, low, high, goals), step=step, reach=reach, kill=kill, pull=(0, 0.16, 0), jitter=jitter, trunk=trunk, tip=tip)
    base = dict(thinnest=(0.0075, 0.018, 0.045), tolerance=(0.045, 0.13, 0.32), sides=((0.12, 11), (0.06, 7), (0.025, 5), (0, 3)), shortest=(0.2, 0.7, 1.5), fat=(1, 1.1, 1.4), switch=0.05, flare=(0.55, 0.35, 5))
    return dry_tree(DRY, name, wood, look, H, bark, 'bark_twig', density=density, sway=0.22, flutter=0.4, **{**base, **kw})


@plant('dry_tree_a', 'dry', 'tree')
def dry_tree_a():
    """Dipterocarp of the dry forest: thick furrowed bark, a few heavy crooked limbs, an open crown of rust-red leaves that will fall soon."""
    look = Look(near=['rust_spr1', 'rust_spr1', 'rust_spr2'], far=['rust_far'], scale=1.05, far_scale=1.4, groups=(26, 13), turn=(2, 2), upright=0.25, sink=0.8, spread=0.4, flat=0.3, extra=0.3, radial=0.5)
    crown = [[0.2, 8.6, 0, 1.9, 1.7, 1.9], [1.8, 7.6, 0.8, 1.5, 1.2, 1.4], [-1.7, 7.4, 0.5, 1.5, 1.3, 1.4], [0.2, 7.0, -1.9, 1.5, 1.1, 1.3], [0.9, 5.9, 1.8, 1.0, 0.8, 0.9]]
    return forest_tree('dry_tree_a', 10.6, 5.2, 0.35, crown, 420, look, 0.17, 'bark_block', 0.0105, 0.46)


@plant('dry_tree_a2', 'dry', 'tree')
def dry_tree_a2():
    """A younger one, slim, with its leaves in the top only and most of them gone."""
    look = Look(near=['rust_spr2', 'rust_spr2', 'rust_spr1'], far=['rust_far'], scale=1.0, far_scale=1.35, groups=(17, 9), turn=(2, 2), upright=0.4, sink=0.8, spread=0.4, flat=0.25, extra=0.25, radial=0.5)
    crown = [[0.5, 7.2, 0.1, 1.2, 1.5, 1.2], [-0.5, 6.0, 0.7, 1.0, 1.1, 0.9], [1.0, 5.6, -0.6, 0.9, 0.9, 0.9]]
    return forest_tree('dry_tree_a2', 8.6, 5.0, 0.5, crown, 260, look, 0.105, 'bark_block', 0.0095, 0.42, wobble=0.16)


@plant('dry_tree_b', 'dry', 'tree')
def dry_tree_b():
    """Leafless: ash-grey, forked from low down, its thin twigs a haze against the light."""
    look = Look(near=['twig_fine'], far=['twig_far'], scale=1.0, far_scale=1.4, groups=(22, 11), turn=(2, 2), upright=0.4, sink=1.0, spread=0.4, flat=0.1, extra=0.3, low=0.45, radial=0.6)
    crown = [[0.1, 7.6, 0, 1.8, 1.7, 1.8], [1.5, 6.6, -0.7, 1.4, 1.3, 1.3], [-1.6, 6.5, -0.4, 1.4, 1.4, 1.3], [0.1, 5.9, 1.7, 1.4, 1.2, 1.2]]
    return forest_tree('dry_tree_b', 9.6, 3.4, -0.3, crown, 420, look, 0.14, 'bark_ash', 0.0095, 0.44, density=0.08, floor=0.45)


@plant('dry_tree_b2', 'dry', 'tree')
def dry_tree_b2():
    """Tall and thin, two stems from one foot, bare."""
    name = 'dry_tree_b2'
    rng = rng_for(name)
    look = Look(near=['twig_fine'], far=['twig_far'], scale=0.95, far_scale=1.4, groups=(16, 8), turn=(2, 2), upright=0.5, sink=1.0, spread=0.4, flat=0.1, extra=0.3, low=0.45, radial=0.6)
    inside, low, high = cloud([[0.9, 8.0, 0.2, 1.1, 1.5, 1.1], [-0.9, 6.8, -0.3, 1.0, 1.4, 1.0], [0.4, 6.2, 0.9, 0.9, 0.9, 0.8]])
    stems = [np.array([[0.05, -0.6, 0], [0, 0, 0], [0.22, 1.6, 0.06], [0.42, 3.2, -0.04], [0.62, 5.2, 0.1]]), np.array([[0, -0.4, 0], [-0.1, 0, -0.02], [-0.42, 1.4, -0.12], [-0.6, 2.9, -0.1], [-0.8, 4.4, -0.24]])]
    wood = colonise(rng, stems, strewn(rng, inside, low, high, 280), step=0.24, reach=2.2, kill=0.44, pull=(0, 0.2, 0), jitter=0.22, trunk=0.1, tip=0.009)
    return dry_tree(DRY, name, wood, look, 9.4, 'bark_ash', 'bark_twig', density=0.08, floor=0.45, sway=0.25, flutter=0.4, thinnest=(0.0075, 0.018, 0.04), tolerance=(0.045, 0.13, 0.32), shortest=(0.2, 0.7, 1.5), fat=(1, 1.1, 1.4), flare=(0.5, 0.3, 5))


@plant('bamboo_dry', 'dry', 'bamboo')
def bamboo_dry():
    """Thorny bamboo at the end of the dry season: a packed clump of yellow-green canes that rise together and arch away from each other."""
    name, H = 'bamboo_dry', 9.4
    rng = rng_for(name)
    canes = []
    for i in range(24):
        a = i * 2.39996 + rng.normal(0, 0.25)
        q = math.sqrt((i + 0.5) / 24)
        o = np.array([math.cos(a), 0, math.sin(a)])
        ln = (10.4 - 2.4 * q) * rng.uniform(0.78, 1.08)
        out = 0.25 + 2.5 * q * rng.uniform(0.7, 1.25)
        base = o * 0.85 * q
        # Straight for half its length, then the thin top bends over.
        top = base + o * out * 1.35 + UP * ln * 0.86
        line = bezier(base, base + o * out * 0.18 + UP * ln * 0.72, top, 9)
        tip = arch(line[-1], unit(line[-1] - line[-2]), 1.5, 1.7, 4)
        canes.append((np.vstack([base - UP * 0.4, line, tip[1:]]), rng.uniform(0.032, 0.044) * (1.1 - 0.25 * q), o, ln))
    spots = []
    for k, (line, r, o, ln) in enumerate(canes):
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        for t in np.linspace(0.42, 0.985, 11):
            t = t + rng.normal(0, 0.012)
            p = np.array([np.interp(t * s[-1], s, line[:, c]) for c in range(3)])
            spots.append((p, unit(o + rng.normal(0, 0.8, 3) * [1, 0.5, 1] + UP * 0.35), 0.55 + 0.6 * math.sin(math.pi * min(1, t * 0.95)), t, k))
    P = np.array([s[0] for s in spots])
    centre = np.array([0, 6.2, 0])
    size = np.array([3.4, 4.0, 3.4])

    def bend(pts, nn):
        a = unit((pts - centre + UP * 1.5) / size)
        return a * 0.75 + nn * np.sign((nn * a).sum(-1, keepdims=True) + 1e-6) * 0.35 + UP * 0.1
    out_ = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        for k, (line, r, o, ln) in enumerate(canes):
            if level == 2 and k % 3:
                continue
            q = line if level == 0 else line[[0, 4, 8, 10, 14]] if level == 1 else line[[0, 6, 11]]
            t = np.linspace(0, 1, len(q))
            tube(m, DRY, 'bark_culm', q, r * (1, 1.05, 1.6)[level] * (1 - t ** 1.6 * 0.86), (6, 4, 3)[level], wind=(0, 0.35), seed=float(k), tile=1.44 * (1, 2, 4)[level], span=1.0 if level < 2 else None)
        if level == 0:
            for p, d, s, t, k in spots:
                n = 1 if t < 0.55 else 2
                for j in range(n):
                    u = unit(d + g.normal(0, 0.35, 3) + UP * 0.25)
                    cards(m, DRY, [g.choice(['bam_spr1', 'bam_spr1', 'bam_spr2'])], p, np.cross(u, g.normal(0, 1, 3)) + UP * 0.35, u, s * g.uniform(0.85, 1.15), g, 'hull', bend=bend, wind=(0.35, 1.0))
            # Bare thorny branches that bar the way at the foot.
            for i in range(26):
                a = g.uniform(0, TAU)
                o = np.array([math.cos(a), 0, math.sin(a)])
                p = o * g.uniform(0.3, 0.95) + UP * g.uniform(0.5, 3.0)
                e = p + o * g.uniform(0.5, 1.1) + UP * g.uniform(-0.1, 0.5) + g.normal(0, 0.25, 3)
                tube(m, DRY, 'bark_culm', bezier(p, (p + e) / 2 + UP * 0.12, e, 2), np.array([0.009, 0.006, 0.003]), 3)
        elif level == 1:
            for k in range(0, len(spots), 3):
                p, d, s, t, _ = spots[k]
                u = unit(UP * 0.8 + d)
                cards(m, DRY, ['bam_far'], p - u * 0.9, np.cross(u, g.normal(0, 1, 3)) + d * 0.4, u, 0.78 * g.uniform(0.85, 1.15), g, 'quad', bend=bend, wind=(0.3, 1.0))
        else:
            for i in range(17):
                a = i * 2.39996
                q = math.sqrt((i + 0.4) / 17)
                o = np.array([math.cos(a), 0, math.sin(a)])
                p = o * 2.2 * q + UP * (6.6 - 3.1 * q * q)
                cards(m, DRY, ['bam_far'], p, np.array([-math.sin(a), 0.1, math.cos(a)]) + g.normal(0, 0.5, 3) * [1, 0.2, 1], UP + o * 0.75 * q, 1.25 * g.uniform(0.9, 1.1), g, 'quad', bend=bend, wind=(0.3, 1.0))
        f = finish(m, H, lambda p: openness(p, P[::4], np.full(len(P[::4]), 0.62), 0.42) * (0.45 + 0.55 * np.clip(p[:, 1] / 4.5, 0, 1)), floor=0.22, gamma=0.85, sway=0.45, flutter=0.4)
        out_.append(sort_outside_in(f, centre))
    return out_, dict(height=H, clumps=[])


@plant('orchard_tree', 'dry', 'tree')
def orchard_tree():
    """Watered fruit tree: a short trunk under a round, dark, closed crown."""
    def layout(rng, line):
        parts = [[0.1, 5.6, 0.1, 1.5, 1.2, 1.5]]
        parts += ring(6, 1.55, 4.3, 1.25, rng, jitter=0.16, squash=0.85)
        parts += ring(6, 1.75, 2.9, 1.1, rng, start=0.5, jitter=0.16, squash=0.8)
        return parts
    return tree(DRY, 'orchard_tree', 5.9, 0.1, layout, (0.15, 0.06), dict(flat=['orch_top'], spray=['orch_spr'], bough=['orch_far']), (330, 60, 22), (0.92, 0.74, 1.0), density=0.6, bark='bark_ash', limb_bark='bark_twig', first=0.2, low=-0.75, share=0.36, rise=0.8, fill=8)


# ------------------------------------------------------------------ of the pine forest

@plant('pine_edge', 'pine', 'tall')
def pine_edge():
    """Bent pine of the open crests: leaning trunk, limbs only on the lee side, a flat crown combed towards +x."""
    return PINE.pine('pine_edge', 13.6, 2.6, 0.5, 4.3, 15, (0.24, 0.07), flat=0.95, side=0.75, stubs=6, bow=-0.5, wobble=0.28, change=0.36, droop=0.1)


@plant('pine_fallen', 'dry', 'ground')
def pine_fallen():
    """Pine thrown by a storm years ago, lying along z with its roots at the origin side: a plate of soil and torn roots, the trunk, broken limbs."""
    name = 'pine_fallen'
    rng = rng_for(name)
    line = np.array([[0, 0.55, 0.05], [0.02, 0.5, 1.2], [0.1, 0.42, 3.4], [0.02, 0.36, 5.6], [0.16, 0.34, 7.9], [0.06, 0.3, 10.0], [0.12, 0.24, 11.6]])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        p = line if level == 0 else line[[0, 2, 4, 6]] if level == 1 else line[[0, 6]]
        t = np.linspace(0, 1, len(p))
        tube(m, DRY, 'bark_pine', p, 0.3 - 0.17 * t, (12, 7, 5)[level], tile=2.8 * (1, 1, 2)[level])
        # Broken end: long splinters.
        for i in range((7, 4, 0)[level]):
            a = i / 7 * TAU
            o = np.array([math.cos(a) * 0.09, math.sin(a) * 0.09, 0])
            tube(m, DRY, 'bark_twig', np.array([line[-1] + o - [0, 0, 0.3], line[-1] + o * 1.25 + [0, 0, 0.15 + 0.5 * ((i * 0.37) % 1)]]), np.array([0.05, 0.006]), 3)
        # The root plate: a lumpy disc of red earth held by the roots, still upright.
        rows, cols = ((4, 14), (3, 9), (2, 6))[level]
        pts, nn, uv = [], [], []
        for side, z, k in ((-1, -0.24, 1.0), (1, 0.16, 0.92)):
            for i in range(rows + 1):
                for j in range(cols + 1):
                    a, r = j / cols * TAU, i / rows
                    edge = 1.05 + 0.16 * math.sin(3 * a + 1) + 0.11 * math.sin(7 * a + 2.2)
                    rr = r * edge * k
                    bump = 0.1 * math.sin(5 * a + 7 * r) + 0.07 * math.sin(11 * a - 5 * r)
                    q = np.array([math.cos(a) * rr, 0.6 + math.sin(a) * rr * 0.95, z * (1.15 - r ** 3) + side * bump * r * 0.8])
                    pts.append(q)
                    nn.append([math.cos(a) * r * 0.8, math.sin(a) * r * 0.8, side])
                    uv.append([0.5 + math.cos(a) * r * 0.48, 0.5 + math.sin(a) * r * 0.4])
        pts, nn, uv = np.array(pts), np.array(nn), np.array(uv)
        half = (rows + 1) * (cols + 1)
        for s, off in ((-1, 0), (1, half)):
            i = (np.arange(rows)[:, None] * (cols + 1) + np.arange(cols)).ravel()
            tri = np.concatenate([np.stack([i, i + 1, i + cols + 2], -1), np.stack([i, i + cols + 2, i + cols + 1], -1)])
            m.add(pts[off:off + half], nn[off:off + half], DRY.uv('bark_pine', uv[off:off + half, 0], uv[off:off + half, 1]), [0.8, 0, 0.5, 0.5], tri if s > 0 else tri[:, ::-1], wood=True)
        for i in range((17, 11, 7)[level]):
            a = i * 2.39996 + 0.3
            o = np.array([math.cos(a), math.sin(a), 0])
            r = g.uniform(0.55, 1.0)
            c = np.array([0, 0.6, -0.12]) + o * r
            d = unit(o + [0, 0.12, g.uniform(-0.75, 0.05)])
            if c[1] < 0.12:
                continue
            cards(m, DRY, ['roots'], c - d * 0.12, np.cross(d, [0, 0, 1]) * g.uniform(-0.6, 0.6) + np.array([0, 0, -1]), d, g.uniform(0.7, 1.15), g, ('hull', 'quad', 'quad')[level], wind=(0, 0.02))
        # Snapped limbs, most of them on the upper side.
        for i in range((11, 7, 3)[level]):
            s = 3.6 + i * 0.7
            a = g.uniform(0.2, math.pi - 0.2)
            b = np.array([np.interp(s, line[:, 2], line[:, 0]), np.interp(s, line[:, 2], line[:, 1]), s])
            d = unit([math.cos(a), math.sin(a), 0.55])
            ln = g.uniform(0.4, 1.7)
            tube(m, DRY, 'bark_twig', bezier(b, b + d * ln * 0.6, b + d * ln + [0, 0.12 * ln, 0.2 * ln], (3, 1, 1)[level]), np.linspace(0.05, 0.02, (4, 2, 2)[level]), (5, 3, 3)[level])
            if level < 2 and i % 2:
                cards(m, DRY, ['twig_fine'], b + d * ln, np.cross(d, UP) + UP * 0.2, d + UP * 0.3, g.uniform(0.6, 0.9), g, 'quad', wind=(0, 0.2))
        out.append(finish(m, 2.0, lambda p: np.clip(0.42 + p[:, 1] * 0.75, 0, 1), floor=0.45, sway=0, flutter=0.05))
    return out, dict(height=1.7, clumps=[])


@plant('litter_dry', 'dry', 'ground')
def litter_dry():
    """Fallen leaves of the dry forest, a carpet some two metres wide."""
    rng = rng_for('litter_dry')
    spec = [(rng.uniform(0, TAU), 0.95 * math.sqrt((i + 0.2) / 8), rng.uniform(0, TAU), rng.uniform(0.8, 1.2)) for i in range(8)]
    out = []
    for level in range(3):
        g = rng_level('litter_dry', level)
        m = Mesh()
        for i, (a, r, t, s) in enumerate(spec[:: (1, 2, 4)[level]]):
            cards(m, DRY, ['litter'], [math.cos(a) * r, 0.035 + 0.008 * i, math.sin(a) * r], UP + g.normal(0, 0.05, 3), [math.cos(t), 0, math.sin(t)], s * (1, 1.3, 1.8)[level], g, ('hull', 'quad', 'quad')[level], (0.08, 0, 0)[level], wind=(0, 0.02))
        out.append(finish(m, 0.3, lambda p: np.ones(len(p)), floor=0.85, sway=0, flutter=0.0))
    return out, dict(height=0.2, clumps=[])
