"""Trees of the valley: clumps of giant bamboo, slender bamboo, the pine of the ridges, hawthorn round the houses.

Bamboo is built culm by culm: a clump is a ring of canes that lean outwards, each a smooth curve that gets thinner and hangs over at
its end under the weight of its leaves. Leaves grow from the upper half only, in bundles at the nodes.
"""
import math

import numpy as np

from plantkit import TAU, UP, Atlas, Mesh, bezier, cards, finish, openness, rng_for, sort_outside_in, tube, unit
from treekit import at_height, plant, ring, rng_level, tree, trunk_line

GROVE = Atlas('grove')


def dirs(a):
    return np.array([math.cos(a), 0, math.sin(a)])


def culm_line(foot, a, length, lean, hang, n=26, turn=0.0):
    """Axis of one cane. lean: its angle to the vertical at the foot; hang: how much further it has bent at the tip, both in radians."""
    p = [np.asarray(foot, float) - UP * 0.4, np.asarray(foot, float)]
    for i in range(n):
        t = (i + 0.5) / n
        inc = lean + hang * t ** 2.3
        b = a + turn * t
        p.append(p[-1] + (dirs(b) * math.sin(inc) + UP * math.cos(inc)) * length / n)
    return np.array(p)


def bamboo(name, culms, H, thick, lods, sprays, bare=0.38, density=0.36, plume=1.0, sway=0.42, cells=('tre_b1', 'tre_b2', 'tre_b3'), usual=None):
    """culms: list of (foot, azimuth, length, lean, hang, turn, old). lods: per level (share of culms, sides, points on a culm).

    sprays: per level (boughs per culm, side bundles per culm, cards that close the head, their size). Boughs hang off the upper part of a
    cane, the last one goes on where the cane ends. usual: length of the cane those numbers are for; longer ones carry more. The leaves of the first level are cut to their outline, the others are plain quads.
    """
    lines = [culm_line(f, a, ln, lean, hang, turn=turn) for f, a, ln, lean, hang, turn, _ in culms]
    n = len(lines[0]) - 1
    # Where leaves are, for the light inside the clump.
    C = np.array([line[int(t * n)] for line in lines for t in (0.55, 0.72, 0.88, 0.99)])
    R = np.full(len(C), 0.9 * plume)
    if len(C) > 70:
        C, R = C[:: 2], R[:: 2] * 1.25
    centre = C.mean(0)
    size = np.maximum(np.abs(C - centre).max(0) + 1.0, 1.0)
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        share, sides, points = lods[level]
        keep = max(3, int(round(len(lines) * share)))
        chosen = np.round(np.linspace(0, len(lines) - 1, keep)).astype(int)
        for k in chosen:
            line = lines[k]
            r0 = thick * (0.8 + 0.4 * ((k * 0.618) % 1)) * share ** -0.3
            # The last piece disappears in its bough.
            at = np.unique(np.round(np.linspace(0, 0.93, points) ** 0.9 * n).astype(int))
            t = at / n
            tube(m, GROVE, 'culm_old' if culms[k][6] else 'culm', line[at], r0 * (1 - 0.9 * t ** 1.4), sides, wind=(0, 0), tile=(2.8, 6, 20)[level], seed=float(k), span=1.0)

        def bend(pts, nn):
            b = unit((pts - centre) / size)
            s = np.sign((nn * b).sum(-1, keepdims=True) + 1e-6)
            return b * 0.55 + nn * s * 0.4 + UP * 0.35
        boughs, bundles, tops, grow = sprays[level]
        grow = grow * plume
        shape = ('hull', 'quad', 'quad')[level]
        for k, line in enumerate(lines):
            a = culms[k][1]
            more = culms[k][2] / usual if usual else 1.0
            whole = int(boughs * more) + (g.random() < boughs * more % 1)
            for j in range(whole):
                # From the tip downwards.
                t = 0.9 - (0.9 - bare - 0.06) * (j / max(1.0, boughs * more)) ** 0.9 + (g.uniform(-0.05, 0.05) if j else 0)
                i = min(n - 1, max(2, int(t * n)))
                along = unit(line[i + 1] - line[i])
                across = unit(np.cross(along, dirs(g.uniform(0, TAU)) + UP * 0.2))
                side = np.cross(across, along)
                # The bough goes on as the cane does and sinks away from it to one side.
                d = along + (side * g.uniform(-0.55, 0.55) + dirs(a) * 0.15 - UP * g.uniform(0.0, 0.35) if j else -UP * 0.12)
                cards(m, GROVE, [g.choice(cells)], line[i] - along * 0.3, across, d, grow * g.uniform(0.82, 1.1) * (0.92 if j == 0 else 1.0), g, shape, bend=bend, wind=(0.25, 0.95))
            whole = int(bundles) + (g.random() < bundles % 1)
            for j in range(whole):
                t = bare + (0.96 - bare) * (j + g.random()) / max(1, whole)
                i = min(n - 1, int(t * n))
                d = unit(dirs(g.uniform(0, TAU)) + dirs(a) * 0.35 + UP * g.uniform(-0.45, 0.3))
                cards(m, GROVE, [g.choice(['tre_s1', 'tre_s2'])], line[i], unit(np.cross(d, g.normal(0, 1, 3)) + UP * 0.35), d, 1.25 * grow * g.uniform(0.85, 1.2), g, shape, bend=bend, wind=(0.3, 0.9))
        for i in range(tops):
            line = lines[int(g.integers(0, len(lines)))]
            j = int(g.uniform(0.6, 0.95) * n)
            o = unit((line[j] - centre) / size + UP * 0.45)
            cards(m, GROVE, ['tre_top'], line[j] + g.normal(0, 0.25, 3), o + g.normal(0, 0.3, 3), g.normal(0, 1, 3) - UP, 0.95 * grow * g.uniform(0.85, 1.15), g, shape, (0.25, 0.2, 0.0)[level], bend=bend, wind=(0.5, 0.9))
        f = finish(m, H, lambda p: openness(p, C, R, density) * np.clip(0.36 + p[:, 1] / (0.5 * H), 0, 1), floor=0.14, gamma=0.8, sway=sway, flutter=0.5)
        out.append(sort_outside_in(f, centre))
    return out, dict(height=H, clumps=np.concatenate([C, np.repeat(R[:, None], 3, 1)], 1).round(2).tolist())


def ringed(rng, n, foot, length, lean, hang, old=0.16, towards=None):
    """Canes of a clump: the inner ones upright, the outer ones leaning away from the middle. towards(azimuth) -> factor on length and hang."""
    out = []
    for i in range(n):
        f = math.sqrt((i + 0.5) / n)
        a = i * 2.39996 + rng.normal(0, 0.25)
        far, more = towards(a) if towards else (1.0, 1.0)
        out.append((dirs(a) * foot * f * rng.uniform(0.85, 1.1), a + rng.normal(0, 0.3), length * rng.uniform(0.82, 1.06) * far, lean * (0.15 + 0.85 * f) * rng.uniform(0.7, 1.2), hang * rng.uniform(0.75, 1.2) * more, rng.normal(0, 0.35), rng.random() < old))
    return out


@plant('tre_A', 'grove', 'tree')
def tre_a():
    """Giant bamboo (mai), 14 m: about thirty canes from a foot 2.5 m wide, a fountain whose ends hang over four metres out."""
    rng = rng_for('tre_A')
    return bamboo('tre_A', ringed(rng, 30, 1.25, 16.4, 0.15, 1.75), 14.0, 0.056, ((1.0, 4, 8), (0.5, 3, 5), (0.22, 3, 3)), ((4.6, 3.0, 10, 1.08), (3.2, 0.5, 9, 1.32), (1.7, 0, 9, 1.85)))


@plant('tre_B', 'grove', 'tree')
def tre_b():
    """A denser, younger clump, 9 m high on a foot of 1.6 m."""
    rng = rng_for('tre_B')
    return bamboo('tre_B', ringed(rng, 24, 0.8, 10.6, 0.19, 1.75, old=0.08), 9.0, 0.036, ((1.0, 4, 6), (0.45, 3, 4), (0.22, 3, 3)), ((3.6, 2.4, 9, 1.0), (2.5, 0.4, 8, 1.25), (1.4, 0, 7, 1.7)), bare=0.24, plume=0.8, density=0.44)


@plant('tre_vom', 'grove', 'tree')
def tre_vom():
    """The clump that makes the vault: sixteen of its canes lean over the road (+x), bend evenly and end level, twelve to fifteen metres out, nine above the ground."""
    rng = rng_for('tre_vom')

    def towards(a):
        f = max(0.0, math.cos(a)) ** 0.8
        return 1.0 + 0.16 * f, 1.0 + 0.12 * f
    canes = ringed(rng, 24, 1.25, 15.0, 0.14, 1.6, towards=towards)
    for i in range(16):
        # Spread like the ribs of a fan, so that neighbours along the road close the roof between them.
        a = -0.75 + 1.5 * (i + 0.5) / 16 + rng.normal(0, 0.06)
        near = i % 3 == 1
        canes.append((np.array([0.6, 0, 0]) + rng.normal(0, 0.45, 3) * [1, 0, 1], a, rng.uniform(14.0, 16.5) if near else rng.uniform(17.2, 20.2),
                      rng.uniform(0.34, 0.44) if near else rng.uniform(0.42, 0.54), rng.uniform(1.65, 1.95), rng.normal(0, 0.12), False))
    return bamboo('tre_vom', canes, 14.5, 0.058, ((1.0, 4, 8), (0.5, 3, 5), (0.24, 3, 4)), ((4.8, 2.8, 12, 1.14), (3.3, 0.6, 10, 1.4), (1.8, 0, 10, 1.98)), usual=15.0)


@plant('truc_A', 'grove', 'tree')
def truc_a():
    """Slender bamboo, 10 m: five straight canes apart from each other, bare up to 4 m."""
    rng = rng_for('truc_A')
    canes = []
    for i in range(5):
        a = i * 2.39996 + rng.normal(0, 0.3)
        canes.append((dirs(a) * 0.62 * math.sqrt((i + 0.4) / 5), a, 10.4 * rng.uniform(0.84, 1.05), rng.uniform(0.02, 0.07), rng.uniform(0.7, 1.35), rng.normal(0, 0.3), False))
    return bamboo('truc_A', canes, 10.0, 0.026, ((1.0, 4, 6), (1.0, 3, 4), (0.6, 3, 3)), ((4.6, 4.0, 1, 1.0), (3.4, 1.0, 1, 1.2), (2.0, 0, 1, 1.6)), bare=0.42, plume=0.74, density=0.3, sway=0.5)


# ------------------------------------------------------------------ pine

def conifer(name, H, reach, bare, whorls, per, trunk, flat, counts, lean=0.4, ground=False, dense=1.0):
    """Mountain pine: limbs in whorls round a straight trunk, longest below, each with its needles in flat clouds at the end.

    flat: 0 = pointed top, 1 = as wide above as below. counts: cards per square metre of cloud in the first level (boughs, tops).
    """
    rng = rng_for(name)
    line = trunk_line(H, lean, rng, n=14, wobble=0.1, bow=0.0, foot=1.2)
    spots, bones = [], []
    turn = rng.uniform(0, TAU)
    for w in range(whorls):
        t = (w + 0.15) / whorls
        y = H * (bare + (0.95 - bare) * t ** 0.92)
        profile = min(1.0, 0.72 + 1.1 * t) * (1 - (1 - flat) * t ** 1.25)
        strong = rng.uniform(0.72, 1.12)
        limbs = max(2, per + int(rng.integers(-1, 2)))
        for i in range(limbs):
            a = turn + w * 0.7 + (i + rng.uniform(-0.3, 0.3)) / limbs * TAU
            ln = max(0.35, reach * profile * strong * rng.uniform(0.58, 1.16))
            d = dirs(a)
            rise = -0.08 + 0.5 * t + rng.normal(0, 0.1)
            # Between two whorls single limbs stand off the count.
            p = at_height(line, min(H * 0.97, y + rng.normal(0, 0.2) * (H / 17) + (0.5 * H * (0.95 - bare) / whorls if rng.random() < 0.22 else 0)))
            b = p + d * ln + UP * ln * rise
            path = bezier(p, p + d * ln * 0.6 + UP * ln * (rise * 0.3 - 0.06), b, 4)
            bones.append(path)
            r = 0.36 + 0.27 * ln
            spots.append((b - d * r * 0.25 + UP * r * 0.1, r, 0.5, path[2]))
            if ln > 1.6:
                spots.append((path[2] + np.cross(d, UP) * rng.choice([-1, 1]) * r * 0.55 + UP * r * 0.16, r * 0.74, 0.5, path[1]))
    for i in range(2 if flat < 0.3 else 4):
        a = turn + i * 2.1
        r = 0.42 + 0.3 * flat * reach * 0.5
        spots.append((line[-1] + dirs(a) * r * (0.2 + flat) + UP * rng.uniform(-0.35, 0.1), r, 0.85 - 0.25 * flat, line[-1] - UP))
    C, R = np.array([s[0] for s in spots]), np.array([[s[1], s[1] * s[2], s[1]] for s in spots])
    centre = (C * R[:, :1]).sum(0) / R[:, 0].sum()
    size = np.maximum((np.abs(C - centre) + R).max(0), 0.8)
    centre = centre - UP * size[1] * 0.3
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        r0, r1 = trunk
        step = (1, 3, 7)[level]
        keep = np.unique(np.concatenate([[0, 1], np.arange(1, len(line), step), [len(line) - 1]]))
        path = line[keep]
        radius = r1 + (r0 - r1) * (1 - np.clip(path[:, 1] / H, 0, 1)) ** 0.85
        cut = 0 if ground else 0.45 * H
        low, high = path[path[:, 1] <= cut + 1e-6], path[path[:, 1] >= cut - 1e-6]
        if ground:
            tube(m, GROVE, 'bark_limb', path, radius, (7, 5, 3)[level])
        else:
            join = at_height(line, cut)
            rj = float(np.interp(cut, path[:, 1], radius))
            tube(m, GROVE, 'bark_low', np.vstack([low[low[:, 1] < cut - 0.05], join]), np.append(radius[: len(low[low[:, 1] < cut - 0.05])], rj), (10, 6, 4)[level], flare=(0.4, 0.45, 5), tile=(2.4, 2.4, 6)[level])
            up = high[high[:, 1] > cut + 0.05]
            tube(m, GROVE, 'bark_high', np.vstack([join, up]), np.append([rj], radius[len(radius) - len(up):]), (9, 5, 3)[level], tile=(2.0, 3.0, 9)[level])
        for b in bones[:: (1, 1, 3)[level]]:
            pts = b if level == 0 else b[[0, 2, 4]] if level == 1 else b[[0, 4]]
            thick = 0.014 + 0.017 * np.linalg.norm(b[-1] - b[0])
            tube(m, GROVE, 'bark_limb', pts, np.linspace(thick, thick * 0.4, len(pts)), (4, 3, 3)[level], seed=float(b[0][0]))
        for k, (c, r, squash, root) in enumerate(spots):
            if level == 2 and r < 0.5 and k % 2:
                continue
            away = unit((c - root) * [1, 0.25, 1])

            def bend(pts, nn, c=c, r=r, squash=squash):
                a = unit((pts - c + UP * r * 0.25) / [1, squash, 1])
                b = unit((pts - centre) / size)
                s = np.sign((nn * a).sum(-1, keepdims=True) + 1e-6)
                return a * 0.55 + b * 0.4 + nn * s * 0.25 + UP * 0.12
            spin = g.uniform(0, TAU)
            if level == 0:
                n = max(3, int(round(counts[0] * r * r * dense)))
                for i in range(n):
                    f = math.sqrt((i + 0.5) / n)
                    q = dirs(spin + i * 2.39996) * f
                    d = unit(q * 1.15 + away * 0.45 + UP * (0.95 - 0.7 * f) + g.normal(0, 0.16, 3))
                    cards(m, GROVE, [g.choice(['spr1', 'spr3', 'spr1'])], c + q * r * 0.62 + UP * r * squash * (0.45 * (1 - f * f) - 0.55) - d * 0.2, unit(np.cross(d, g.normal(0, 1, 3)) + UP * 0.25), d, g.uniform(0.75, 1.05) * (0.62 + 0.3 * r), g, 'hull', bend=bend, wind=(0.25, 1.0))
                for i in range(max(1, int(round(counts[1] * r * r * dense)))):
                    q = dirs(spin + 1.3 + i * 2.39996) * math.sqrt((i + 0.3) / max(1, counts[1] * r * r))
                    cards(m, GROVE, ['top1'], c + q * r * 0.7 + UP * r * squash * 0.4, unit(UP + q * 0.7 + g.normal(0, 0.22, 3)), g.normal(0, 1, 3) + away, g.uniform(0.85, 1.15) * (0.6 + 0.3 * r), g, 'hull', 0.22, bend=bend, wind=(0.5, 0.9))
            else:
                n = ((2, 1) if r > 0.62 else (1, 1))[level - 1]
                for i in range(n):
                    a = spin + i / n * math.pi + g.normal(0, 0.2)
                    cards(m, GROVE, [g.choice(['pad1', 'pad2'])], c + UP * r * squash * 0.1, [math.cos(a), g.uniform(0, 0.4), math.sin(a)], UP + away * 0.3 + g.normal(0, 0.1, 3), 2.0 * r / 2.5 * (1.15, 1.35)[level - 1] * g.uniform(0.92, 1.1), g, 'quad', bend=bend, wind=(0.3, 0.9))
                if level == 1 or k % 2 == 0:
                    cards(m, GROVE, ['pad_top'], c + UP * r * squash * 0.25, UP + away * 0.35 + g.normal(0, 0.2, 3), g.normal(0, 1, 3), 2.0 * r / 2.3 * (1.05, 1.35)[level - 1], g, 'quad', (0.25, 0.0)[level - 1], bend=bend, wind=(0.4, 0.8))
        f = finish(m, H, lambda p: openness(p, C, R.mean(1), 0.62), floor=0.12, sway=0.24)
        out.append(sort_outside_in(f, centre + UP * size[1] * 0.2))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


@plant('thong_A', 'grove', 'tree')
def thong_a():
    """Pine of the ridge above the pass, 17 m, dark: a cone that has begun to flatten, bare in its lower third."""
    return conifer('thong_A', 17.0, 3.5, 0.34, 10, 4, (0.24, 0.05), 0.42, (7, 4))


@plant('thong_B', 'grove', 'tree')
def thong_b():
    """Young pine, 8 m, a cone down to the ground."""
    return conifer('thong_B', 8.0, 2.1, 0.07, 9, 4, (0.12, 0.02), 0.06, (9, 5), lean=0.1, ground=True)


@plant('son_tra', 'grove', 'tree')
def son_tra():
    """Hawthorn (sơn tra, táo mèo) of the Hmông gardens: low round crown of grey-green leaves with small yellow-green apples."""
    cells = dict(flat=['haw_ros1', 'haw_ros2'], spray=['haw_spr'], bough=['haw_far'])

    def layout(rng, line):
        return ring(5, 1.15, 2.75, 0.92, rng, jitter=0.14, squash=0.8) + ring(3, 0.5, 3.6, 0.82, rng, start=0.6, jitter=0.1, squash=0.8)
    return tree(GROVE, 'son_tra', 4.4, 0.25, layout, (0.1, 0.03), cells, (210, 40, 17), (1.0, 1.0, 1.35), density=0.8, bark='bark_haw', first=0.24, flare=(0.6, 0.3, 4), low=-0.6, share=0.34, wobble=0.18, rise=0.8, fill=4, bough_inset=0.4)
