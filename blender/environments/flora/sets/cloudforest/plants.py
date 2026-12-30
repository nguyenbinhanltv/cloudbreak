"""Cloud forest of the Hoàng Liên range at 2000 m: evergreen oaks bent and forked low under sleeves of moss, hemlock and Fokienia above them,
rhododendron, wild peach and bamboo at the edges, dead silver trunks and wind-combed cushions on the ridge.

In fog a tree is its outline. Every crown here is a handful of separate layers on visible crooked limbs, never one ball.
"""
import math

import numpy as np

from plantkit import TAU, UP, Atlas, Mesh, arch, bezier, cards, finish, openness, rng_for, sort_outside_in, sphere_dirs, strip, tube, unit
from treekit import at_height, crossed_quads, plant, rng_level, trunk_line

OAK, RIDGE = Atlas('oak'), Atlas('ridge')


# ------------------------------------------------------------------ crooked wood

def wander(rng, a, b, n, amount, lead=None, sag=0.0):
    """A limb from a to b with bends of its own. lead: direction it starts in; sag: how far its middle hangs, as a share of its length."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    ln = float(np.linalg.norm(b - a))
    mid = (a + b) / 2 if lead is None else a + unit(lead) * ln * 0.45
    p = bezier(a, mid - UP * sag * ln, b, n)
    t = np.linspace(0, 1, n + 1)[:, None]
    w = np.cumsum(rng.normal(0, 1.5 * amount * ln, (n + 1, 3)) * [1, 0.7, 1], 0)
    w = w - w[:1] - (w[-1:] - w[:1]) * t
    p = p + w
    # Wood grows round its corners.
    for _ in range(5 if n > 9 else 2 if n > 4 else 1):
        p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
    return p


def along(path, f):
    """Point at the share f of a path, and the direction there."""
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    q = f * s[-1]
    k = min(len(path) - 2, max(0, int(np.searchsorted(s, q) - 1)))
    d = path[k + 1] - path[k]
    return path[k] + d * ((q - s[k]) / max(1e-6, s[k + 1] - s[k])), unit(d)


class Bones:
    """The limbs of a tree: paths with their thickness; clouds of leaves find the nearest one that can carry them."""

    def __init__(self):
        self.paths, self.radii, self.order = [], [], []

    def add(self, path, r0, r1, order):
        self.paths.append(path)
        self.radii.append((r0, r1))
        self.order.append(order)
        return path

    def carry(self, rng, c, r, thin=0.45, inner=0.25, amount=0.05):
        """Grows a branch to the cloud at c from the limb that lies best below it."""
        best = None
        for k, path in enumerate(self.paths):
            if self.order[k] > 1:
                continue
            for f in np.linspace(inner, 0.92, 9):
                q, d = along(path, f)
                gap = c - q
                reach = float(np.linalg.norm(gap))
                steep = gap[1] / max(reach, 1e-3)
                cost = reach * (1.0 + 1.6 * max(0, 0.12 - steep) + 0.9 * max(0, -float(np.dot(unit(gap), d)) + 0.2)) + 0.5 * self.order[k]
                if best is None or cost < best[0]:
                    best = (cost, k, f, q, d)
        _, k, f, q, d = best
        r0, r1 = self.radii[k]
        here = r0 + (r1 - r0) * f
        thick = min(here * 0.72, 0.03 + 0.035 * r + 0.012 * float(np.linalg.norm(c - q)))
        path = wander(rng, q, c, 7, amount, lead=d * 0.6 + unit(c - q) * 0.7 + UP * 0.1, sag=0.04)
        return self.add(path, thick, thick * thin, self.order[k] + 1)


def limbs(m, atlas, bones, level, bark, tile=None, least=(0.0, 0.03, 0.06), fat=(1.0, 1.06, 1.25)):
    """Draws the bones. Moss makes them thicker and lumpy; far away the thin ones go."""
    for k, path in enumerate(bones.paths):
        r0, r1 = bones.radii[k]
        if r0 < least[level]:
            continue
        n = len(path)
        keep = np.arange(n) if level == 0 else np.unique(np.linspace(0, n - 1, (5 if bones.order[k] < 1 else 4 if bones.order[k] < 2 else 3) if level == 1 else (3 if bones.order[k] < 2 else 2)).round().astype(int))
        p = path[keep]
        r = np.linspace(r0, r1, n)[keep]
        if level == 0:
            r = r * (1 + 0.16 * np.sin(np.arange(n) * 2.3 + k))
        sides = ((9, 6, 4, 3), (5, 4, 3, 3), (4, 3, 3, 3))[level][min(3, bones.order[k])]
        tube(m, atlas, bark, p, r * fat[level], sides, seed=float(k), tile=tile and tile * (1, 1, 2.5)[level])


def saddle(m, cell, path, f0, f1, radius, rng, side, seg=3, lift=0.05):
    """A cushion of moss laid over a limb: its humps on top, its fringe hanging down one side."""
    c = OAK.cells[cell]
    h = c['size'][1]
    angles = np.radians([-58, 0, 62, 118]) * side
    pts, nrm, uv = [], [], []
    flip = rng.random() < 0.5
    for i in range(seg + 1):
        t = i / seg
        q, d = along(path, f0 + (f1 - f0) * t)
        out = unit(np.cross(d, UP) + 1e-4)
        top = unit(np.cross(out, d))
        bulge = math.sin(math.pi * (0.08 + 0.84 * t))
        for j, a in enumerate(angles):
            n = top * math.cos(a) + out * math.sin(a)
            r = radius + lift * (0.25 + bulge) * (1.0, 1.0, 0.75, 0.3)[j]
            p = q + n * r
            if j == 3:
                p = q + out * side * (radius + lift * 0.5) - top * (radius * 0.4 + h * 0.28)
            pts.append(p)
            nrm.append(n + UP * 0.25)
            uv.append([(1 - t if flip else t) * 0.96 + 0.02, (0.97, 0.66, 0.36, 0.03)[j]])
    k = len(angles)
    i = (np.arange(seg)[:, None] * k + np.arange(k - 1)).ravel()
    tri = np.concatenate([np.stack([i, i + 1, i + k + 1], -1), np.stack([i, i + k + 1, i + k], -1)])
    uv = np.array(uv)
    col = np.ones((len(pts), 4))
    col[:, 1] = np.tile([0, 0, 0.02, 0.15], seg + 1)
    col[:, 2] = rng.random()
    m.add(np.array(pts), np.array(nrm), OAK.uv(cell, uv[:, 0], uv[:, 1]), col, tri)


def hem(m, cell, path, f0, f1, radius, rng, drop=1.0, seg=3):
    """Moss that hangs from the underside of a limb all along it."""
    c = OAK.cells[cell]
    ln = float(np.linalg.norm(along(path, f1)[0] - along(path, f0)[0]))
    share = min(0.96, ln / c['size'][0])
    u0 = rng.uniform(0.02, max(0.021, 0.98 - share))
    h = c['size'][1] * drop
    pts, uv = [], []
    out = None
    for i in range(seg + 1):
        t = i / seg
        q, d = along(path, f0 + (f1 - f0) * t)
        out = unit(np.cross(d, UP) + 1e-4)
        pts += [q - UP * radius * 0.55, q - UP * (radius * 0.55 + h) + out * rng.normal(0, 0.03)]
        uv += [[u0 + share * t, 0.985], [u0 + share * t, 0.03]]
    i = np.arange(seg) * 2
    tri = np.concatenate([np.stack([i, i + 1, i + 3], -1), np.stack([i, i + 3, i + 2], -1)])
    uv = np.array(uv)
    col = np.ones((len(pts), 4))
    col[:, 1] = np.tile([0, 0.5], seg + 1)
    col[:, 2] = rng.random()
    m.add(np.array(pts), np.tile(out + UP * 0.4, (len(pts), 1)), OAK.uv(cell, uv[:, 0], uv[:, 1]), col, tri)


def dress(m, bones, level, g, line, trunk, mats, hems, beards, ferns, usnea=0):
    """Moss on the wood: cushions on top, hems and beards below, ferns in the forks. Numbers are for the near level."""
    wood = [(p, r, o) for p, r, o in zip(bones.paths, bones.radii, bones.order)]
    weight = np.array([np.linalg.norm(p[-1] - p[0]) * (r[0] + 0.03) for p, r, _ in wood])
    weight = weight / weight.sum()
    r_at = lambda r, f: r[0] + (r[1] - r[0]) * f
    if level == 0:
        for i in range(mats):
            p, r, _ = wood[g.choice(len(wood), p=weight)]
            ln = float(np.linalg.norm(p[-1] - p[0]))
            f = g.uniform(0.0, 0.62)
            w = g.uniform(0.7, 1.3) / ln
            saddle(m, g.choice(['mat1', 'mat2']), p, f, min(0.98, f + w), r_at(r, f + w / 2), g, g.choice([-1, 1]), lift=0.03 + 0.25 * r_at(r, f))
    for i in range((hems, hems // 3, 0)[level]):
        p, r, _ = wood[g.choice(len(wood), p=weight)]
        ln = float(np.linalg.norm(p[-1] - p[0]))
        f = g.uniform(0.02, 0.6)
        w = min(2.0, ln * 0.5) / ln
        hem(m, g.choice(['fringe1', 'fringe2']), p, f, min(0.97, f + w), r_at(r, f + w / 2), g, g.uniform(0.75, 1.5) * (1, 1.4)[level], (3, 2)[level])
    for i in range((beards, beards // 2, beards // 6)[level]):
        p, r, o = wood[g.choice(len(wood), p=weight)]
        f = g.uniform(0.2, 0.96)
        q, d = along(p, f)
        a = math.atan2(d[2], d[0]) + math.pi / 2 + g.normal(0, 0.45)
        cell = 'usnea' if i < usnea * (1, 0.5, 0.3)[level] else g.choice(['beard1', 'beard2', 'beard1'])
        cards(m, OAK, [cell], q - UP * r_at(r, f) * 0.5, [math.cos(a), 0.05, math.sin(a)], UP + g.normal(0, 0.04, 3), g.uniform(0.55, 1.0) * (1, 1.25, 1.9)[level], g, ('hull', 'quad', 'quad')[level], wind=(0.0, 1.0), bend=lambda pts, nn: nn * 0.5 + UP * 0.6)
    for i in range((ferns, ferns // 3, 0)[level]):
        k = int(g.integers(1, len(wood)))
        p, r, _ = wood[k]
        q, d = along(p, g.uniform(0.0, 0.35))
        for j in range((2, 1)[level]):
            a = g.uniform(0, TAU)
            face = np.array([math.cos(a), 0.55, math.sin(a)])
            cards(m, OAK, ['epi'], q + UP * r[0] * 0.8, face, UP + g.normal(0, 0.2, 3), g.uniform(0.6, 0.95) * (1, 1.2)[level], g, ('hull', 'quad')[level], 0.12, wind=(0.05, 0.6), bend=lambda pts, nn: nn * 0.5 + UP * 0.6)


# ------------------------------------------------------------------ leaves

def clouds(m, atlas, spots, level, g, centre, size, counts, sprays, tops, pads, scale=1.0, pad_span=2.55, top_span=1.05, limit=99, below=0.55, upright=0.12, native=1.0):
    """Layers of foliage. spots: (place, radius, squash, where the branch comes from). Domed above, open below."""
    for k, (c, r, squash, root) in enumerate(spots):
        out = unit((c - root) * [1, 0.25, 1] + 1e-4)

        def bend(pts, nn, c=c, r=r, squash=squash):
            a = unit((pts - c + UP * r * 0.25) / [1, squash, 1])
            b = unit((pts - centre) / size)
            s = np.sign((nn * a).sum(-1, keepdims=True) + 1e-6)
            return a * 0.6 + b * 0.35 + nn * s * 0.25 + UP * 0.12
        turn = g.uniform(0, TAU)
        if level == 0:
            n = max(4, int(round(counts[0] * r * r)))
            for i in range(n):
                f = math.sqrt((i + 0.5) / n)
                a = turn + i * 2.39996
                q = np.array([math.cos(a) * f, 0, math.sin(a) * f])
                d = unit(q * 1.2 + out * 0.3 + UP * (0.95 - 0.8 * f) + g.normal(0, 0.2, 3))
                ragged = 1 + 0.16 * math.sin(3 * a + k) + 0.1 * math.sin(5 * a - 2 * k)
                base = c + q * r * 0.62 * ragged + UP * r * squash * (0.45 * (1 - f * f) - below) - d * 0.2 * native
                cards(m, atlas, [g.choice(sprays)], base, unit(np.cross(d, g.normal(0, 1, 3)) + UP * 0.3), d, scale * g.uniform(0.82, 1.18) * (0.72 + 0.28 * r), g, 'hull', bend=bend, wind=(0.25, 1.0))
            n = max(2, int(round(counts[1] * r * r)))
            for i in range(n):
                f = math.sqrt((i + 0.4) / n)
                a = turn + 1.3 + i * 2.39996
                q = np.array([math.cos(a) * f, 0, math.sin(a) * f])
                p = c + q * r * 0.82 + UP * r * squash * (0.66 * (1 - f * f) + 0.08)
                cards(m, atlas, [g.choice(tops)], p, unit(UP + q * 0.75 + g.normal(0, 0.25, 3)), g.normal(0, 1, 3) + out, scale * g.uniform(0.85, 1.2) * (0.72 + 0.28 * r), g, 'hull', 0.25, bend=bend, wind=(0.5, 0.9))
        else:
            n = (3, 2)[level - 1] if r > limit * (0.0 if level == 1 else 0.7) else (2, 1)[level - 1]
            for i in range(n):
                a = turn + i / n * math.pi + g.normal(0, 0.2)
                face = np.array([math.cos(a), g.uniform(-0.1, 0.35), math.sin(a)])
                cards(m, atlas, [g.choice(pads)], c + UP * r * squash * upright, face, UP + out * 0.25 + g.normal(0, 0.1, 3), 2.0 * r / pad_span * (1.08, 1.2)[level - 1] * g.uniform(0.92, 1.1), g, 'quad', bend=bend, wind=(0.3, 0.9))
            for i in range((2, 1)[level - 1]):
                o = np.array([math.cos(turn + i * 3), 0, math.sin(turn + i * 3)]) * r * (0.34, 0)[level - 1]
                cards(m, atlas, [g.choice(tops)], c + o + UP * r * squash * 0.34, UP + o * 0.6 / r + g.normal(0, 0.2, 3), g.normal(0, 1, 3), 2.0 * r / top_span * (0.66, 0.95)[level - 1], g, 'quad', (0.25, 0.0)[level - 1], bend=bend, wind=(0.4, 0.8))


def stem(m, atlas, bark, line, radius, level, flare=(0.9, 0.7, 5), sides=(12, 7, 5), step=(1, 2, 4), tile=(3.0, 4.5, 9.0)):
    keep = np.unique(np.concatenate([[0, 1], np.arange(1, len(line), step[level]), [len(line) - 1]]))
    path, r = line[keep], np.asarray(radius)[keep]
    tube(m, atlas, bark, path, r, sides[level], flare=flare if level < 2 else (flare[0] * 0.7, flare[1], 3), tile=tile[level])


def mossy_oak(name, H, trunk, forks, layers, r0, counts=(13, 7), scale=0.95, dress_with=None, sway=0.26, amount=0.055, floor=0.16, density=0.36, shoots=16):
    """trunk: points from the foot to the first fork. forks: (azimuth, reach, height, share along the trunk where it starts) of the main limbs.

    layers: (height, distance from the axis, radius, squash, azimuth) of the clouds of leaves, as shares of nothing: metres and radians.
    """
    rng = rng_for(name)
    n = 9
    t = np.linspace(0, 1, n + 1)
    key = np.array(trunk, float)
    s = np.linspace(0, 1, len(key))
    line = np.stack([np.interp(t, s, key[:, c]) for c in range(3)], -1)
    line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    line[1:-1] += rng.normal(0, 0.05, line[1:-1].shape) * [1, 0.2, 1]
    line = np.vstack([line[0] - [0, 1.4, 0], line])
    r_line = np.concatenate([[r0], r0 * (1 - 0.3 * t)])
    head = line[-1]
    bones = Bones()
    ends = []
    for i, (az, reach, high, start) in enumerate(forks):
        a = at_height(line, line[1][1] + (head[1] - line[1][1]) * start) if start < 1 else head - UP * 0.15
        d = np.array([math.cos(az), 0, math.sin(az)])
        b = np.array([head[0], 0, head[2]]) * 0.6 + d * reach + UP * high
        thick = r0 * (0.62, 0.55, 0.46, 0.42, 0.36)[min(i, 4)]
        bones.add(wander(rng, a - d * r0 * 0.3, b, 14, amount, lead=d * 0.7 + UP * (0.95 if start == 1 else 0.6), sag=-0.02), thick, thick * 0.2, 0)
        ends.append((b, 1.15 - 0.08 * i, 0.5, bones.paths[-1][-3]))
    # Every limb ends in leaves.
    spots = ends
    axis = np.array([head[0], 0, head[2]]) * 0.6
    for y, dist, r, squash, az in layers:
        d = np.array([math.cos(az), 0, math.sin(az)])
        c = axis + d * dist + UP * y
        path = bones.carry(rng, c - UP * r * squash * 0.35, r)
        spots.append((c, r, squash, path[2]))
        # Small layers beside the big one, on their own twig, so that no outline is a clean dome.
        for j in range(2 if r > 1.25 else 1):
            sgn = -1 if j else 1
            q, dd = along(path, rng.uniform(0.5, 0.75))
            e = c + np.cross(dd, UP) * sgn * r * rng.uniform(0.75, 1.05) + dd * r * rng.uniform(-0.2, 0.3) - UP * r * rng.uniform(0.1, 0.5)
            rr = r * rng.uniform(0.42, 0.6)
            twig = wander(rng, q, e - UP * rr * 0.2, 5, 0.06, lead=unit(e - q) + dd * 0.4)
            bones.add(twig, 0.03 + 0.012 * r, 0.014, 2)
            spots.append((e, rr, squash * rng.uniform(0.85, 1.15), q))
    C, R = np.array([q[0] for q in spots]), np.array([[q[1], q[1] * q[2], q[1]] for q in spots])
    centre = (C * R[:, :1]).sum(0) / R[:, 0].sum()
    size = np.maximum((np.abs(C - centre) + R).max(0), 0.8)
    centre = centre - UP * size[1] * 0.3
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        stem(m, OAK, 'bark_moss', line, r_line, level)
        limbs(m, OAK, bones, level, 'bark_limb')
        if level == 0:
            # Twigs that carry the boughs.
            for (c, r, squash, _), path in zip(spots, bones.paths):
                for i in range(2):
                    a = g.uniform(0, TAU)
                    e = path[-1] + np.array([math.cos(a) * r * 0.6, r * squash * g.uniform(0.1, 0.6), math.sin(a) * r * 0.6])
                    tube(m, OAK, 'bark_limb', bezier(path[-2], path[-1], e, 2), np.linspace(0.026, 0.01, 3), 3, seed=float(i))
        if dress_with:
            dress(m, bones, level, g, line, r0, **dress_with)
        # Shoots straight out of the old wood: they break the line of the bare limbs.
        for i in range((shoots, shoots // 2, 0)[level]):
            q, d = along(bones.paths[int(g.integers(len(bones.paths)))], g.uniform(0.35, 0.95))
            u = unit(d * 0.5 + g.normal(0, 0.7, 3) + UP * 0.45)
            cards(m, OAK, [g.choice(['oak_spr1', 'oak_spr2'])], q, np.cross(u, g.normal(0, 1, 3)) + UP * 0.2, u, g.uniform(0.6, 1.0) * (1, 1.3)[level], g, ('hull', 'quad')[level], wind=(0.1, 0.9), bend=lambda pts, nn: nn * 0.5 + UP * 0.5)
        clouds(m, OAK, spots, level, g, centre, size, counts, ['oak_spr1', 'oak_spr1', 'oak_spr2'], ['oak_top1', 'oak_top1', 'oak_top2'], ['oak_pad1', 'oak_pad2'], scale, limit=1.3)
        f = finish(m, H, lambda p: openness(p, C, R.mean(1) * 0.92, density), floor=floor, gamma=0.85, sway=sway, flutter=0.35)
        out.append(sort_outside_in(f, centre + UP * size[1] * 0.2))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


@plant('oak_moss_A', 'oak', 'tall')
def oak_moss_a():
    """The oak of the fog: forks at the height of a man's reach into four thick limbs that wind outwards, the crown in broad flat layers over them."""
    return mossy_oak('oak_moss_A', 14.2,
                     [[0, 0, 0], [0.12, 1.0, 0.1], [-0.08, 2.0, 0.02], [0.1, 3.1, -0.06]],
                     [(0.25, 4.0, 9.2, 1), (2.5, 3.3, 10.4, 1), (4.35, 3.5, 9.0, 1), (5.6, 1.3, 11.6, 1), (1.4, 3.9, 6.9, 0.72)],
                     [(13.1, 0.6, 1.75, 0.5, 5.4), (12.4, 2.5, 1.55, 0.48, 1.9), (11.9, 2.9, 1.5, 0.48, 3.6),
                      (10.6, 3.9, 1.65, 0.44, 0.2), (10.9, 4.2, 1.35, 0.46, 2.7), (10.1, 4.1, 1.5, 0.44, 4.5), (9.6, 4.6, 1.2, 0.44, 5.5),
                      (8.3, 5.2, 1.3, 0.42, 0.75), (7.7, 4.6, 1.15, 0.42, 1.5), (8.7, 5.3, 1.05, 0.42, 3.7),
                      (12.3, 1.3, 1.7, 0.5, 4.4), (11.3, 1.9, 1.6, 0.5, 0.9), (9.5, 2.6, 1.35, 0.46, 3.1), (9.2, 3.0, 1.3, 0.46, 1.9), (7.0, 3.6, 0.95, 0.42, 4.9)],
                     0.46, counts=(11, 6), scale=1.12, dress_with=dict(mats=22, hems=20, beards=52, ferns=9))


@plant('oak_moss_B', 'oak', 'tall')
def oak_moss_b():
    """Leans out over the road like an old man over a gate: the trunk leaves the bank at a slant, turns, and all its layers hang on the far side."""
    return mossy_oak('oak_moss_B', 9.2,
                     [[0, 0, 0], [0.55, 0.9, 0.06], [1.5, 1.95, -0.08], [2.1, 3.3, 0.05]],
                     [(0.15, 4.6, 6.6, 1), (1.15, 3.0, 7.4, 1), (5.1, 3.3, 7.0, 1), (3.3, 1.7, 7.3, 0.85)],
                     [(8.6, 1.3, 1.4, 0.46, 0.6), (7.9, 3.1, 1.35, 0.44, 0.0), (7.5, 5.0, 1.25, 0.42, 0.25), (7.7, 3.4, 1.15, 0.44, 1.3), (7.2, 3.7, 1.2, 0.44, 5.2),
                      (7.6, 1.9, 1.1, 0.46, 3.4), (6.1, 5.6, 0.95, 0.42, 6.0), (5.9, 4.3, 0.85, 0.42, 1.0),
                      (8.1, 2.0, 1.35, 0.48, 4.6), (7.0, 2.6, 1.15, 0.44, 2.2), (6.6, 3.2, 1.0, 0.42, 0.7)],
                     0.4, counts=(12, 6), scale=1.05, dress_with=dict(mats=22, hems=18, beards=50, ferns=8, usnea=8), amount=0.075, sway=0.2)


@plant('oak_vault', 'oak', 'tall')
def oak_vault():
    """One half of the roof over the fog road: a clear stem, taller than a truck, and long limbs that reach nine metres out towards +x
    under flat layers. Its partner across the road does the same."""
    return mossy_oak('oak_vault', 13.4,
                     [[0, 0, 0], [0.1, 2.0, 0.1], [0.42, 4.1, -0.06], [1.15, 6.2, 0.05]],
                     [(0.12, 7.6, 9.6, 1), (0.9, 5.4, 10.0, 1), (5.45, 5.7, 9.8, 1), (3.3, 2.5, 11.0, 1), (2.2, 2.7, 9.6, 0.86)],
                     [(9.7, 8.2, 1.45, 0.42, 0.03), (10.0, 6.8, 1.5, 0.44, 0.5), (9.9, 6.6, 1.5, 0.44, 5.75), (10.8, 5.1, 1.65, 0.46, 0.12), (9.2, 7.5, 1.1, 0.42, 0.8),
                      (9.3, 7.8, 1.05, 0.42, 5.45), (11.5, 3.3, 1.7, 0.48, 0.35), (11.4, 3.7, 1.55, 0.46, 5.25), (12.3, 1.6, 1.7, 0.5, 0.95), (11.8, 2.0, 1.5, 0.48, 3.4),
                      (10.7, 3.1, 1.3, 0.46, 2.3), (10.8, 3.3, 1.35, 0.46, 4.3), (10.4, 4.6, 1.35, 0.44, 1.3), (12.7, 0.7, 1.3, 0.5, 5.0), (9.1, 5.4, 0.95, 0.42, 0.2)],
                     0.44, counts=(11, 6), scale=1.12, dress_with=dict(mats=24, hems=22, beards=56, ferns=9), amount=0.06, sway=0.2)


# ------------------------------------------------------------------ hemlock and Fokienia

def dusk(f, lo, hi, share):
    """The pole inside the crown of a conifer lies in the shade of its own limbs."""
    y = np.clip((f['pos'][:, 1] - lo) / (hi - lo), 0, 1)
    f['col'][:, 0] *= np.where(f['wood'], 1 - (1 - share) * y, 1).astype(np.float32)
    return f


def plate(m, level, g, path, span, bend, dark=False):
    """A limb of a hemlock with its foliage: sprays in one level layer to both sides, nodding at their ends."""
    ln = float(np.linalg.norm(path[-1] - path[0]))
    if level == 0:
        n = max(5, int(ln * 4.0))
        for i in range(n):
            f = 0.22 + 0.78 * (i + g.random()) / n
            q, d = along(path, min(f, 1))
            across = np.cross(d, UP) * (-1 if i % 2 else 1)
            open_ = 0.25 + 0.75 * math.sin(math.pi * min(1, 0.18 + 0.7 * f))
            u = unit(d * (0.55 + 0.6 * f) + across * (1.0 - 0.55 * f) + UP * g.normal(0.06, 0.12))
            size = span * open_ * g.uniform(0.75, 1.2)
            p = arch(q - u * 0.08, u, 1.3 * size, g.uniform(0.35, 0.95), 2, g.normal(0, 0.15))
            strip(m, RIDGE, g.choice(['tsu_spr1', 'tsu_spr2']), p, unit(UP + across * g.normal(0, 0.5) + d * g.normal(0, 0.3)), size, width=1.15, rng=g, wind=(0.1, 0.9), roll=g.normal(0, 0.35))
        # Whole layers of sprays, a little under the limb: the plate as one sees it from the road.
        for i in range(max(1, int(round(ln / 2.1)))):
            q, d = along(path, min(0.95, (0.42, 0.84, 0.62)[i % 3] + g.uniform(-0.05, 0.05)))
            cards(m, RIDGE, ['tsu_top'], q - UP * (0.05 + 0.03 * i), UP + g.normal(0, 0.1, 3), d + g.normal(0, 0.4, 3) * [1, 0, 1], (0.62 + 0.1 * ln) * (0.9 if i else 1.0) * g.uniform(0.9, 1.1), g, 'hull', 0.12, bend=bend, wind=(0.2, 0.8))
        # The hanging edge that is seen from the road below.
        for i in range(max(4, int(ln * 2.3))):
            q, d = along(path, g.uniform(0.35, 1.0))
            across = np.cross(d, UP) * g.choice([-1, 1])
            u = unit(across * g.uniform(0.2, 0.9) + d * g.uniform(0.2, 0.9) - UP * g.uniform(0.35, 1.0))
            cards(m, RIDGE, [g.choice(['tsu_spr1', 'tsu_spr2'])], q + across * span * g.uniform(0.1, 0.5), np.cross(u, g.normal(0, 1, 3)) + UP * 0.25, u, span * g.uniform(0.55, 0.88), g, 'quad', bend=bend, wind=(0.2, 1.0))
        return
    if abs(path[-1][1] - path[0][1]) > 0.6 * ln:
        # The leaders of the broken top stand up: fans along them, not a layer.
        for i in range((3, 2)[level - 1]):
            q, d = along(path, 0.12 + 0.24 * i)
            u = unit(d + g.normal(0, 0.22, 3))
            cards(m, RIDGE, [g.choice(['tsu_spr1', 'tsu_spr2'])], q, np.cross(u, [math.cos(i * 1.9), 0.0, math.sin(i * 1.9)]), u, ln / 1.36 * (0.95, 1.15)[level - 1], g, 'quad', bend=bend, wind=(0.2, 0.9))
        return
    if level == 1:
        for i in range(2):
            q, d = along(path, 0.45 + 0.4 * i)
            across = np.cross(d, UP) * (1 if i else -1)
            u = unit(across * 0.5 + d * 0.6 - UP * g.uniform(0.35, 0.8))
            cards(m, RIDGE, [g.choice(['tsu_spr1', 'tsu_spr2'])], q, np.cross(u, g.normal(0, 1, 3)) + UP * 0.25, u, span * 0.95, g, 'quad', bend=bend, wind=(0.2, 1.0))
    mid, d = along(path, 0.62)
    w = max(ln, 1.1) * 0.92
    cards(m, RIDGE, ['tsu_top'], mid - UP * 0.04, UP + g.normal(0, 0.12, 3), d, w / 2.3 * (1.0, 1.12)[level - 1], g, 'quad', bend=bend, wind=(0.2, 0.8))
    for i in range((2, 1)[level - 1]):
        a = math.atan2(d[2], d[0]) + math.pi / 2 + (i - 0.5) * (1.3, 0)[level - 1] + g.normal(0, 0.2)
        cards(m, RIDGE, [g.choice(['tsu_pad1', 'tsu_pad2'])], mid + UP * 0.02, [math.cos(a), 0.1, math.sin(a)], UP + d * g.normal(0.0, 0.08), w / 2.5 * (1.05, 1.2)[level - 1], g, 'quad', bend=bend, wind=(0.2, 0.8))


@plant('tsuga', 'ridge', 'tall')
def tsuga():
    """Old hemlock: a thick grey bole, limbs in dark level plates with the sky between them, the top broken long ago and carried on by two side limbs."""
    name, H = 'tsuga', 21.6
    rng = rng_for(name)
    line = trunk_line(H * 0.93, 0.7, rng, n=16, wobble=0.26, bow=0.4, foot=1.6)
    # Height, length and azimuth of the limbs: tiers with gaps, longer on the open side, one missing altogether.
    spec = []
    tiers = [(0.25, 3.2, 2), (0.34, 5.0, 3), (0.43, 5.4, 4), (0.52, 4.3, 4), (0.6, 5.0, 5), (0.675, 3.7, 4), (0.75, 4.3, 5), (0.82, 3.0, 4), (0.88, 3.0, 5), (0.94, 2.1, 4), (0.975, 1.6, 3)]
    turn = 0.4
    for y, ln, n in tiers:
        for i in range(n):
            a = turn + i / n * TAU + rng.normal(0, 0.22)
            spec.append((H * 0.93 * y + rng.normal(0, 0.28), ln * rng.uniform(0.6, 1.1) * (1 + 0.16 * math.cos(a)), a))
        turn += 1.1
    bones, tops = [], []
    for y, ln, a in spec:
        d = np.array([math.cos(a), 0, math.sin(a)])
        t = y / H
        b = at_height(line, y)
        rise = 0.02 + 0.32 * max(0, t - 0.6) - 0.5 * max(0, 0.5 - t)
        # Limbs leave the trunk level or sinking and lift their ends a little.
        bones.append(wander(rng, b, b + d * ln + UP * ln * rise, 6, 0.028, lead=d - UP * 0.1, sag=0.045))
    for a, ln, lift in ((0.5, 1.7, 1.9), (3.4, 1.3, 1.5), (5.2, 0.9, 0.9)):
        d = np.array([math.cos(a), 0, math.sin(a)])
        b = line[-1] - UP * 0.5
        tops.append(wander(rng, b, b + d * ln + UP * lift, 6, 0.04, lead=d + UP * 0.2))
    paths = bones + tops
    C = np.array([along(p, 0.65)[0] for p in paths])
    R = np.array([[0.42 * np.linalg.norm(p[-1] - p[0]) + 0.25, 0.42, 0.42 * np.linalg.norm(p[-1] - p[0]) + 0.25] for p in paths])
    size = np.array([5.0, H * 0.45, 5.0])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        r = 0.06 + 0.35 * (1 - np.clip(line[:, 1] / (H * 0.93), 0, 1)) ** 0.75
        stem(m, RIDGE, 'bark_tsuga', line, r, level, flare=(0.55, 0.7, 6), sides=(12, 7, 4), step=(2, 4, 8))
        if level < 2:
            # The splintered end of the old leader.
            for i in range((4, 2)[level]):
                a = i * 1.7
                q = line[-1] + np.array([math.cos(a), 0, math.sin(a)]) * 0.04
                tube(m, RIDGE, 'bark_dead', np.array([q - UP * 0.3, q + UP * (0.35 + 0.3 * i % 0.8)]), np.array([0.05, 0.008]), 3)
        for k, p in enumerate(paths):
            ln = float(np.linalg.norm(p[-1] - p[0]))
            thick = 0.02 + 0.017 * ln
            q = p if level == 0 else p[[0, 3, -2]] if level == 1 else p[[0, -3]]
            if level < 2 or ln > 2.4:
                tube(m, RIDGE, 'bark_twig', q, np.linspace(thick, thick * (0.35, 0.3, 0.2)[level], len(q)) * (1, 1.1, 1.3)[level], (5, 3, 3)[level], seed=float(k))

            def bend(pts, nn, c=C[k]):
                a = unit((pts - c + UP * 0.5) * [1, 2.2, 1])
                b = unit((pts - at_height(line, c[1] - 1.0)) * [1, 0.6, 1])
                return a * 0.5 + b * 0.3 + UP * 0.45 + nn * np.sign((nn * a).sum(-1, keepdims=True) + 1e-6) * 0.25
            plate(m, level, g, p, (0.78 + 0.1 * ln) * (1.05 if ln > 1.6 else 0.9), bend)
        # Dead snags below the crown.
        for i in range((7, 5, 0)[level]):
            y, a, ln = H * (0.1 + 0.022 * i), i * 2.4, 0.5 + 0.2 * (i * 0.37 % 1) * 4
            d = np.array([math.cos(a), -0.12, math.sin(a)])
            b = at_height(line, y)
            tube(m, RIDGE, 'bark_dead', wander(rng_for(f'{name}{i}'), b, b + d * ln, (3, 1)[level], 0.06, lead=d), np.linspace(0.035, 0.012, (4, 2)[level]), 3)
        f = dusk(finish(m, H, lambda p: openness(p, C, R.mean(1) * 0.8, 0.5), floor=0.2, gamma=0.85, sway=0.2, flutter=0.28), H * 0.2, H * 0.34, 0.5)
        out.append(sort_outside_in(f, at_height(line, H * 0.6)))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


@plant('pomu', 'ridge', 'tall')
def pomu():
    """Fokienia: a slim spire over the oaks, bare and red below, its short limbs rising and then nodding under blue-green fans."""
    name, H = 'pomu', 20.0
    rng = rng_for(name)
    line = trunk_line(H, 0.35, rng, n=16, wobble=0.1, bow=0.12, foot=1.4)
    spec = []
    for i in range(58):
        t = 0.27 + 0.72 * ((i + rng.uniform(-0.3, 0.3)) / 57)
        if rng.random() < 0.08:
            continue
        # Widest a third up the crown, with a loose edge.
        w = 1.95 * math.sin(math.pi * min(1, 0.22 + 0.8 * (max(0.0, t - 0.3) / 0.7) ** 0.85)) ** 0.85 * rng.uniform(0.6, 1.22) + 0.18
        spec.append((H * t, w, i * 2.39996 + rng.normal(0, 0.35)))
    out = []
    axis = lambda y: at_height(line, y)
    C = np.array([axis(y) + np.array([math.cos(a), 0, math.sin(a)]) * w * 0.55 + UP * 0.1 for y, w, a in spec])
    R = np.array([0.3 + 0.32 * w for _, w, _ in spec])

    def bend(pts, nn):
        c = np.stack([np.interp(pts[:, 1], line[:, 1], line[:, 0]), pts[:, 1] - 0.4, np.interp(pts[:, 1], line[:, 1], line[:, 2])], -1)
        a = unit(pts - c)
        return a * 0.8 + UP * 0.2 + nn * np.sign((nn * a).sum(-1, keepdims=True) + 1e-6) * 0.3
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        r = 0.03 + 0.3 * (1 - np.clip(line[:, 1] / H, 0, 1)) ** 0.85
        stem(m, RIDGE, 'bark_pomu', line, r, level, flare=(0.7, 0.55, 7), sides=(12, 7, 4), step=(2, 4, 8), tile=(2.4, 3.6, 7.2))
        for k, (y, w, a) in enumerate(spec):
            d = np.array([math.cos(a), 0, math.sin(a)])
            b = axis(y - 0.25 * w)
            p = wander(rng_for(f'{name}{k}'), b, b + d * w + UP * w * 0.32, 5, 0.03, lead=d + UP * 0.75)
            if level < 2 and (level == 0 or w > 1.0):
                q = p if level == 0 else p[[0, 2, 5]]
                tube(m, RIDGE, 'bark_twig', q, np.linspace(0.014 + 0.016 * w, 0.008, len(q)), (4, 3)[level], seed=float(k))
            if level == 0:
                n = max(4, int(round(w * 6.6)))
                for i in range(n):
                    f = 0.16 + 0.84 * (i + g.random()) / n
                    q, dd = along(p, min(1, f))
                    across = np.cross(dd, UP) * (-1 if i % 2 else 1)
                    u = unit(dd * (0.7 + 0.5 * f) + across * (0.95 - 0.55 * f) + UP * g.uniform(-0.1, 0.35))
                    s = g.uniform(0.85, 1.3) * (0.78 + 0.16 * w)
                    strip(m, RIDGE, 'pom_spr', arch(q - u * 0.06, u, 0.99 * s, g.uniform(0.5, 1.25), 2, g.normal(0, 0.15)), unit(UP * 0.8 + d * 0.3 + g.normal(0, 0.45, 3)), s, width=1.05, rng=g, wind=(0.1, 1.0), roll=g.normal(0, 0.4))
        if level == 0:
            # The dark heart of the crown, behind the fans.
            for i in range(11):
                t = 0.31 + 0.6 * (i + 0.4) / 11
                a = i * 2.2 + g.normal(0, 0.2)
                s = 0.62 + 0.42 * math.sin(math.pi * min(1, 0.25 + 0.75 * (t - 0.3) / 0.62))
                for j in range(2):
                    b = a + j * math.pi / 2
                    cards(m, RIDGE, ['pom_pad'], axis(H * t) + np.array([-math.sin(b), 0, math.cos(b)]) * g.normal(0, 0.15) - UP * 0.4 * s, [math.cos(b), 0.05, math.sin(b)], UP + g.normal(0, 0.15, 3), s, g, 'quad', bend=bend, wind=(0.2, 0.7))
            for i in range(5):
                a = i * 1.26
                cards(m, RIDGE, ['pom_spr'], line[-1] - UP * (0.55 + 0.1 * i), [math.cos(a), 0.2, math.sin(a)], UP + g.normal(0, 0.16, 3), 0.8, g, 'hull', bend=bend, wind=(0.3, 1.0))
        else:
            # Fans at the ends of the limbs keep the loose outline, broad pictures between them the dark heart.
            for k, (y, w, a) in enumerate(spec):
                if level == 2 and k % 2:
                    continue
                d = np.array([math.cos(a), 0.3, math.sin(a)])
                for j in range((2, 1)[level - 1]):
                    s = (0.8 + 0.62 * w) * (1, 1.25)[level - 1]
                    cards(m, RIDGE, ['pom_spr'], axis(y - 0.25 * w) + d * w * (0.42, 0.3)[level - 1] - UP * 0.12, np.cross(d, g.normal(0, 1, 3)) + UP * (1.2, 0.3)[j if level == 1 else k % 4 // 2], unit(d + UP * g.uniform(-0.15, 0.3)), s, g, 'quad', bend=bend, wind=(0.3, 0.9))
            n = (12, 7)[level - 1]
            for i in range(n):
                t = 0.29 + 0.68 * (i + 0.4) / n
                w = 1.95 * math.sin(math.pi * min(1, 0.22 + 0.8 * ((t - 0.29) / 0.7) ** 0.85)) ** 0.85 * (1.0 if i % 3 else 0.72) + 0.15
                s = 2 * w / 1.5 * 0.82
                for j in range(2):
                    a = i * 1.9 + j * math.pi / 2 + g.normal(0, 0.2)
                    o = np.array([-math.sin(a), 0, math.cos(a)]) * g.normal(0, 0.12) * w
                    cards(m, RIDGE, ['pom_pad'], axis(H * t) + o - UP * 0.17 * s, [math.cos(a), 0.05, math.sin(a)], UP + g.normal(0, 0.12, 3), s * g.uniform(0.85, 1.1), g, 'quad', bend=bend, wind=(0.3, 0.9))
            for i in range((4, 2)[level - 1]):
                a = i / (4, 2)[level - 1] * math.pi
                cards(m, RIDGE, ['pom_spr'], line[-1] - UP * 0.8, [math.cos(a), 0.05, math.sin(a)], UP + g.normal(0, 0.05, 3), 1.05, g, 'quad', bend=bend, wind=(0.3, 1.0))
        f = dusk(finish(m, H, lambda p: openness(p, C, R, 0.6), floor=0.2, gamma=0.85, sway=0.3, flutter=0.3), H * 0.24, H * 0.36, 0.38)
        out.append(sort_outside_in(f, axis(H * 0.6)))
    return out, dict(height=H, clumps=[])


@plant('snag', 'ridge', 'tall')
def snag():
    """A conifer that died standing: silver, its grain turned like rope, the top snapped off, the stumps of limbs drooping."""
    name, H = 'snag', 12.2
    rng = rng_for(name)
    line = trunk_line(H, 0.9, rng, n=12, wobble=0.16, bow=0.25, foot=1.2)
    arms = []
    for i in range(17):
        y = H * (0.3 + 0.66 * (i + rng.uniform(0, 0.7)) / 17)
        arms.append((y, i * 2.39996 + rng.normal(0, 0.4), rng.uniform(0.35, 1.0) ** 1.4 * (2.9 - 1.6 * y / H) + 0.3))
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        r = 0.11 + 0.23 * (1 - np.clip(line[:, 1] / H, 0, 1)) ** 0.8
        stem(m, RIDGE, 'bark_dead', line, r, level, flare=(0.8, 0.5, 6), sides=(11, 6, 4), step=(1, 3, 6), tile=(3.2, 3.2, 6.4))
        # Splinters round the break, one long one on the side that held.
        for i in range((8, 4, 2)[level]):
            a = i / (8, 4, 2)[level] * TAU + 0.3
            o = np.array([math.cos(a), 0, math.sin(a)])
            q = line[-1] + o * 0.075
            ln = (0.95 if i == 0 else 0.55 if i == 1 else 0.22 + 0.2 * ((i * 0.61) % 1))
            tube(m, RIDGE, 'bark_dead', np.array([q - UP * 0.4, q + UP * ln * 0.5 + o * 0.01, q + UP * ln + o * 0.05]), np.array([0.075, 0.05, 0.006]), (4, 3, 3)[level])
        for k, (y, a, ln) in enumerate(arms):
            if level == 2 and ln < 1.0:
                continue
            d = np.array([math.cos(a), 0, math.sin(a)])
            b = at_height(line, y)
            path = wander(rng_for(f'{name}{k}'), b, b + d * ln + UP * ln * (0.18 - 0.5 * (1 - y / H)), 5, 0.045, lead=d + UP * 0.25, sag=-0.06)
            q = path[:: (1, 2, 5)[level]] if level < 2 else path[[0, -1]]
            tube(m, RIDGE, 'bark_dead', q, np.linspace(0.026 + 0.024 * ln, 0.012, len(q)) * (1, 1, 1.4)[level], (5, 4, 3)[level], seed=float(k))
            if ln > 0.8:
                for j in range((4, 1, 1)[level]):
                    q, dd = along(path, (0.45, 0.65, 0.85, 1.0)[j] if level == 0 else 0.6)
                    u = unit(dd + np.cross(dd, UP) * g.uniform(-0.9, 0.9) + UP * g.uniform(-0.1, 0.5))
                    cards(m, RIDGE, ['twig_grey'], q - u * 0.04, np.cross(u, g.normal(0, 1, 3)), u, (0.55, 1.1, 1.3)[level] * g.uniform(0.7, 1.2), g, ('hull', 'quad', 'quad')[level], wind=(0.05, 0.4))
        out.append(finish(m, H, lambda p: np.clip(0.55 + p[:, 1] * 0.5, 0, 1), floor=0.6, sway=0.08, flutter=0.15))
    return out, dict(height=H, clumps=[])


# ------------------------------------------------------------------ rhododendron and peach

def rhododendron(name, tops, seed):
    """Several twisted red-brown stems from one stool under an umbrella of small leather leaves."""
    H = 5.0
    rng = rng_for('do_quyen' + seed)
    bones = Bones()
    stems = [(0.3, 1.5, 3.5), (1.9, 1.35, 3.3), (3.3, 1.6, 3.1), (4.7, 1.2, 3.6)]
    for i, (a, reach, high) in enumerate(stems):
        d = np.array([math.cos(a), 0, math.sin(a)])
        bones.add(wander(rng, d * 0.12 - UP * 0.5, d * reach + UP * high, 10, 0.075, lead=d * 0.55 + UP, sag=0.0), (0.105, 0.09, 0.085, 0.07)[i], 0.032, 0)
    spots = []
    layers = [(4.6, 0.35, 0.85, 1.0), (4.35, 1.25, 0.8, 0.1), (4.3, 1.2, 0.75, 2.2), (4.15, 1.35, 0.8, 4.0), (4.25, 1.0, 0.62, 5.2), (3.65, 2.0, 0.72, 0.6), (3.6, 1.95, 0.66, 1.75), (3.45, 2.1, 0.74, 3.1),
              (3.55, 2.0, 0.66, 4.45), (3.75, 2.1, 0.6, 5.6), (2.85, 2.1, 0.5, 2.5), (2.7, 1.9, 0.46, 0.0)]
    for y, dist, r, a in layers:
        c = np.array([math.cos(a) * dist, y, math.sin(a) * dist]) + rng.normal(0, 0.08, 3)
        path = bones.carry(rng, c - UP * r * 0.25, r, inner=0.4, amount=0.07)
        spots.append((c, r, 0.55, path[2]))
    C, R = np.array([q[0] for q in spots]), np.array([[q[1], q[1] * q[2], q[1]] for q in spots])
    centre = C.mean(0) - UP * 0.5
    size = np.array([2.5, 1.4, 2.5])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        limbs(m, OAK, bones, level, 'bark_dq', least=(0, 0.024, 0.06), fat=(1, 1.1, 1.5))
        clouds(m, OAK, spots, level, g, centre, size, (30, 26), ['dq_spr'], tops, ['dq_far'], 0.92, pad_span=1.22, top_span=(0.62 if level else 1.0), native=0.55)
        f = finish(m, H, lambda p: openness(p, C, R.mean(1), 0.8), floor=0.18, gamma=0.85, sway=0.14, flutter=0.35)
        out.append(sort_outside_in(f, centre))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


@plant('do_quyen_tree', 'oak', 'tall')
def do_quyen_tree():
    return rhododendron('do_quyen_tree', ['dq_ros1'], 'A')


@plant('do_quyen_red', 'oak', 'tall')
def do_quyen_red():
    """The one in five that flowers in March."""
    return rhododendron('do_quyen_red', ['dq_ros2', 'dq_ros2', 'dq_ros1'], 'B')


@plant('do_quyen_wind', 'oak', 'shrub')
def do_quyen_wind():
    """The same shrub where the wind never stops: a hard cushion, shaved on one side, all its growth on the other (+x)."""
    name, H = 'do_quyen_wind', 1.6
    rng = rng_for(name)
    spots, bones = [], Bones()
    for i in range(11):
        x = -0.75 + 2.1 * (i + 0.5) / 11
        z = 0.62 * math.sin(i * 2.4) * (1 - 0.25 * abs(x))
        # The windward side starts on the ground and rises in one line to the crest near the lee edge.
        y = 0.14 + 0.5 * (x + 0.75) / 1.5 * (1.25 if x < 0.9 else 0.75) + rng.normal(0, 0.05) - 0.2 * abs(z)
        r = 0.46 + 0.12 * rng.random()
        c = np.array([x, y, z])
        root = np.array([-0.35, -0.25, 0.0])
        bones.add(wander(rng, root + rng.normal(0, 0.08, 3) * [1, 0, 1], c, 5, 0.08, lead=[0.6, 0.6, z]), 0.036, 0.014, 0)
        spots.append((c, r, 0.8, root))
    C, R = np.array([q[0] for q in spots]), np.array([[q[1], q[1] * q[2], q[1]] for q in spots])
    centre, size = np.array([0.2, 0.0, 0.0]), np.array([1.3, 1.0, 1.0])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        if level < 2:
            limbs(m, OAK, bones, level, 'bark_dq', least=(0, 0.02, 1), fat=(1, 1, 1))
        clouds(m, OAK, spots if level < 2 else spots[::2], level, g, centre, size, (34, 34), ['dq_spr'], ['dq_ros1'], ['dq_far'], 0.72 if level == 0 else (1.0, 1.35)[level - 1], pad_span=1.15 * (1, 0.8)[level == 2], top_span=(0.62 if level else 1.0), native=0.5, upright=0.0)
        out.append(sort_outside_in(finish(m, H, lambda p: openness(p, C, R.mean(1), 1.0) * (0.55 + 0.45 * np.clip(p[:, 1] / 0.5, 0, 1)), floor=0.2, sway=0.05, flutter=0.3), centre))
    return out, dict(height=1.4, clumps=np.concatenate([C, R], 1).round(2).tolist())


@plant('dao_rung', 'oak', 'tall')
def dao_rung():
    """Wild peach in March: a short dark trunk under grey lichen, limbs like an open hand, and a haze of pale flowers on bare twigs."""
    name, H = 'dao_rung', 5.1
    rng = rng_for(name)
    line = np.array([[0, -0.7, 0], [0, 0, 0], [0.06, 0.45, 0.03], [0.0, 0.85, -0.05], [0.1, 1.25, 0.0]])
    bones = Bones()
    forks = [(0.2, 1.75, 3.7), (1.5, 1.5, 3.9), (2.75, 1.7, 3.5), (4.1, 1.55, 3.8), (5.3, 1.6, 3.4)]
    for i, (a, reach, high) in enumerate(forks):
        d = np.array([math.cos(a), 0, math.sin(a)])
        bones.add(wander(rng, line[-1 if i < 3 else -2] - UP * 0.05, d * reach + UP * high, 9, 0.07, lead=d * 0.95 + UP * 0.6), (0.085, 0.078, 0.07, 0.066, 0.06)[i], 0.024, 0)
    ends = []
    for k in range(5):
        for j, f in enumerate((0.42, 0.6, 0.78, 1.0)):
            q, d = along(bones.paths[k], f)
            if f == 1.0:
                ends.append((q, unit(d + UP * 0.2), bones.paths[k]))
                continue
            side = np.cross(d, UP) * (-1 if (j + k) % 2 else 1)
            u = unit(d * 0.6 + side * rng.uniform(0.6, 1.0) + UP * rng.uniform(0.1, 0.55))
            e = q + u * rng.uniform(0.6, 1.15)
            bones.add(wander(rng, q, e, 5, 0.07, lead=u), 0.034, 0.014, 1)
            ends.append((e, unit(e - q), bones.paths[-1]))
    C = np.array([e + d * 0.3 for e, d, _ in ends])
    centre = np.array([0.0, 2.6, 0.0])

    def bend(pts, nn):
        a = unit(pts - centre)
        return a * 0.55 + UP * 0.3 + nn * np.sign((nn * a).sum(-1, keepdims=True) + 1e-6) * 0.4
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        r = np.array([0.17, 0.16, 0.135, 0.125, 0.12])
        stem(m, OAK, 'bark_dao', line, r, level, flare=(0.5, 0.25, 5), sides=(9, 6, 4), step=(1, 1, 3), tile=(1.8, 1.8, 3.6))
        limbs(m, OAK, bones, level, 'bark_dao', least=(0, 0.03, 0.05), fat=(1, 1.1, 1.4))
        for e, d, path in ends:
            for j in range((5, 3, 1)[level]):
                q, dd = along(path, g.uniform(0.35, 1.0)) if j else (e, d)
                u = unit(dd * 0.8 + g.normal(0, 0.45, 3) + UP * 0.35)
                cards(m, OAK, ['dao_spr'], q - u * 0.04, np.cross(u, g.normal(0, 1, 3)) + UP * 0.1, u, (0.62, 0.86, 1.2)[level] * g.uniform(0.75, 1.15), g, ('hull', 'quad', 'quad')[level], bend=bend, wind=(0.15, 0.9))
        out.append(finish(m, H, lambda p: np.clip(0.45 + np.linalg.norm((p - centre) * [1, 1, 1], axis=1) * 0.3, 0, 1), floor=0.55, sway=0.16, flutter=0.35))
    return out, dict(height=H, clumps=[])


# ------------------------------------------------------------------ bamboo, sedge, moss

@plant('truc_clump', 'ridge', 'stem')
def truc_clump():
    """Mountain bamboo at the edge of the forest: two score of thin canes from one foot, straight below, bowing under their leaves above."""
    name, H = 'truc_clump', 4.5
    rng = rng_for(name)
    canes = []
    for i in range(46):
        a = i * 2.39996 + rng.normal(0, 0.3)
        f = math.sqrt((i + 0.5) / 46)
        o = np.array([math.cos(a), 0, math.sin(a)])
        foot = o * f * 0.42
        h = 5.2 * rng.uniform(0.62, 1.05) * (1 - 0.18 * f)
        # Bends little at the foot and more and more towards the tip.
        path = [foot - UP * 0.3]
        d = unit(UP + o * (0.05 + 0.16 * f) + rng.normal(0, 0.035, 3))
        n = 8
        for k in range(n):
            t = (k + 0.5) / n
            d = unit(d + (o * 0.4 - UP * 0.36) * t ** 2.6 * rng.uniform(0.4, 1.0))
            path.append(path[-1] + d * h / n)
        canes.append((np.array(path), f, o))
    out = []

    def bend(pts, nn):
        a = unit((pts - [0, 1.6, 0]) * [1, 0.55, 1])
        return a * 0.6 + UP * 0.35 + nn * np.sign((nn * a).sum(-1, keepdims=True) + 1e-6) * 0.3
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        for k, (p, f, o) in enumerate(canes):
            if level == 0 and (f > 0.45 or k % 2):
                tube(m, RIDGE, 'bark_cane', p[[0, 2, 4, 6, 8]], np.array([0.017, 0.016, 0.013, 0.009, 0.004]) * g.uniform(0.85, 1.15), 3, tile=1.5, span=0.5, seed=float(k))
            elif level == 1 and k % 4 == 1:
                tube(m, RIDGE, 'bark_cane', p[[0, 3, 7]], np.array([0.022, 0.02, 0.008]), 3, tile=3.0, span=0.5, seed=float(k))
            if level:
                continue
            across = unit(np.cross(o, UP))
            strip(m, RIDGE, g.choice(['truc_spr1', 'truc_spr2']), p[5:], across * g.choice([-1, 1]) + UP * 0.6, 1.0, width=1.0, rng=g, wind=(0.35, 1.0), roll=g.normal(0, 0.6), v0=0.02, v1=0.97)
            for j in range(3):
                q, d = along(p, g.uniform(0.42, 0.9))
                u = unit(d * 0.7 + o * g.uniform(-0.1, 0.7) + across * g.uniform(-0.9, 0.9) - UP * g.uniform(0.0, 0.35))
                cards(m, RIDGE, [g.choice(['truc_spr1', 'truc_spr2', 'truc_spr3'])], q, np.cross(u, g.normal(0, 1, 3)) + UP * 0.25, u, g.uniform(0.55, 0.9), g, 'quad', bend=bend, wind=(0.3, 1.0))
        if level:
            n = (5, 3)[level - 1]
            for i in range(n):
                a = i / n * math.pi + g.uniform(0, 0.25)
                o = np.array([math.cos(a), 0, math.sin(a)]) * (0.3, 0.1)[level - 1] * (-1 if i % 2 else 1)
                cards(m, RIDGE, ['truc_far'], o - UP * 0.1, [math.cos(a), 0.06, math.sin(a)], UP + o * 0.12, (0.9, 0.97)[level - 1] * g.uniform(0.92, 1.05), g, ('hull', 'quad')[level - 1], bend=bend, wind=(0.0, 1.0))
        out.append(finish(m, H, lambda p: np.clip(0.2 + 0.2 * np.hypot(p[:, 0], p[:, 2]) + 0.6 * np.clip((p[:, 1] - 1.0) / 2.6, 0, 1), 0, 1), floor=0.25, sway=0.3, flutter=0.5))
    return out, dict(height=4.7, clumps=[])


def patch(name, n, radius, cells, H, scale, lean, counts=(1.0, 0.45, 0.22), comb=0.0, far=None, upright=0.12, anchor=0.05):
    """A piece of a low carpet: overlapping pictures of whole tufts, all leaning a little with the wind (+x)."""
    rng = rng_for(name)
    spec = [(i * 2.39996 + rng.normal(0, 0.3), radius * math.sqrt((i + 0.3) / n), rng.choice(cells), rng.uniform(0.78, 1.18)) for i in range(n)]
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        k = max(2, int(round(n * counts[level])))
        for a, r, cell, s in spec[:: max(1, n // k)][:k] if level else spec:
            o = np.array([math.cos(a), 0, math.sin(a)])
            # Most pictures face across the wind, so that the lean shows in the outline.
            t = math.pi / 2 + g.normal(0, 0.75)
            face = np.array([math.cos(t), 0, math.sin(t)])
            u = UP + o * lean * (0.3 + 0.7 * r / radius) + np.array([comb, 0, 0]) + g.normal(0, 0.05, 3)
            cards(m, RIDGE, [far if level == 2 and far else cell], o * r - UP * anchor, face + UP * upright, u, scale * s * (1, 1.16, 1.5)[level], g, ('hull', 'quad', 'quad')[level], wind=(0.0, 1.0), flip=False,
                  bend=lambda pts, nn, o=o: unit(UP * 0.8 + o * 0.35 + nn * np.sign((nn * (o + UP * 0.2)).sum(-1, keepdims=True) + 1e-6) * 0.3))
        out.append(finish(m, H, lambda p: np.clip(0.2 + p[:, 1] / H * 1.2, 0, 1), floor=0.25, gamma=0.9, sway=0.0, flutter=0.8))
    return out, dict(height=H, clumps=[])


@plant('truc_low', 'ridge', 'grass')
def truc_low():
    """Dwarf bamboo of the summits, knee-high, closed like a pelt."""
    return patch('truc_low', 15, 0.95, ['low1', 'low2', 'low1'], 0.75, 0.98, 0.22, comb=0.14, far='low_far')


@plant('sedge', 'ridge', 'grass')
def sedge():
    """Tussock of sedge: old straw at the foot, a fountain of narrow blades above."""
    return patch('sedge', 9, 0.2, ['sedge1', 'sedge2', 'sedge1'], 0.42, 1.0, 0.6, counts=(1.0, 0.5, 0.3), comb=0.06, anchor=0.03)


def hump(m, g, c, r, h, sides, rings, seed):
    """One cushion of moss: a dome that goes down into the ground, its edge uneven."""
    pts, uv = [np.asarray(c, float) + UP * h], [[0.5, 0.5]]
    k = np.arange(sides) / sides * TAU
    wob = 1 + 0.16 * np.sin(3 * k + seed) + 0.1 * np.sin(5 * k - 2 * seed)
    for i in range(1, rings + 1):
        t = i / rings
        y = h * (math.cos(t * 1.72))
        for a, w in zip(k, wob):
            q = r * math.sin(min(1.0, t * 1.05) * math.pi / 2) ** 0.85 * (1 + (w - 1) * t)
            pts.append(np.asarray(c) + [math.cos(a) * q, y, math.sin(a) * q])
            uv.append([0.5 + 0.46 * math.cos(a) * t, 0.5 + 0.46 * math.sin(a) * t * min(1.0, 0.7 / 1.05 + 0.3)])
    tri = [[0, 1 + (j + 1) % sides, 1 + j] for j in range(sides)]
    for i in range(rings - 1):
        a, b = 1 + i * sides, 1 + (i + 1) * sides
        for j in range(sides):
            n = (j + 1) % sides
            tri += [[a + j, a + n, b + n], [a + j, b + n, b + j]]
    pts, uv = np.array(pts), np.array(uv)
    nrm = unit((pts - c + UP * h * 0.25) / [r * r, h * h * 1.2, r * r])
    col = np.ones((len(pts), 4))
    col[:, 1] = 0
    col[:, 2] = 0.5
    # Turned round its middle, so that neighbours do not show the same piece of the picture.
    a = g.uniform(0, TAU)
    d = (uv - 0.5) @ np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
    m.add(pts, nrm, RIDGE.uv('pelt', d[:, 0] + 0.5, d[:, 1] + 0.5), col, np.array(tri), wood=True)


@plant('moss_cushion', 'ridge', 'ground')
def moss_cushion():
    """Fresh moss on wall tops, kerbs, boulders and roots: a few swollen cushions run together."""
    rng = rng_for('moss_cushion')
    spec = [(0, 0, 0.36, 0.17)] + [(math.cos(i * 1.31) * rng.uniform(0.3, 0.5), math.sin(i * 1.31) * rng.uniform(0.25, 0.46), rng.uniform(0.15, 0.27), rng.uniform(0.07, 0.13)) for i in range(5)]
    out = []
    for level in range(3):
        g = rng_level('moss_cushion', level)
        m = Mesh()
        for k, (x, z, r, h) in enumerate(spec[: (6, 4, 1)[level]]):
            hump(m, g, np.array([x, -0.02, z]), r * (1, 1, 1.7)[level], h, (12, 7, 6)[level], (4, 2, 1)[level], k * 1.7)
        if level < 2:
            for i in range((5, 2)[level]):
                a = i * 1.26 + 0.5
                q = np.array([math.cos(a) * 0.42, 0.0, math.sin(a) * 0.4])
                cards(m, RIDGE, [g.choice(['sedge1', 'sedge2'])], q, [math.cos(a), 0.1, math.sin(a)], UP + g.normal(0, 0.2, 3), g.uniform(0.32, 0.5), g, 'quad', wind=(0.0, 1.0), bend=lambda pts, nn: nn * 0.3 + UP)
        out.append(finish(m, 0.2, lambda p: np.clip(0.45 + p[:, 1] * 5, 0, 1), floor=0.55, sway=0, flutter=0.4))
    return out, dict(height=0.2, clumps=[])


@plant('moss_curtain', 'ridge', 'wall')
def moss_curtain():
    """The lip and the face of a wet wall: moss that hangs in tongues, small ferns dripping out of it. The face looks along +x, the lip is at the origin."""
    name, W, D = 'moss_curtain', 3.0, 1.25
    rng = rng_for(name)
    ph = rng.uniform(0, TAU, 2)
    reach = lambda z: float(np.clip((1 - abs(2 * z / W) ** 2.6) * (0.66 + 0.3 * math.sin(2.4 * z + ph[0]) + 0.16 * math.sin(5.3 * z + ph[1])), 0.12, 1.0))
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        # A long pad in the middle, shorter and thinner ones towards both ends: no end of the curtain is a straight edge.
        pads = [(-1.22, 0.3), (-0.72, 0.62), (-0.2, 0.86), (0.38, 0.95), (0.9, 0.6), (1.3, 0.34)] if level < 2 else [(-1.0, 0.44), (-0.3, 0.88), (0.45, 0.98), (1.12, 0.4)]
        rows = (3, 2, 1)[level]
        for j in range(rows - 1, -1, -1):
            for z0, k0 in pads:
                z = z0 * (1 - 0.12 * j) + g.uniform(-0.08, 0.08)
                top = -D * 0.62 * j / max(1, rows) * (0.4 + 0.6 * k0) - g.uniform(0, 0.05)
                if j and -top > D * reach(z) * 0.85:
                    continue
                k = k0 * g.uniform(0.9, 1.12) * (1.0 if j == 0 else 0.9)
                h = RIDGE.cells['drip1']['size'][1] * k * (0.85 + 0.3 * reach(z))
                x = 0.03 + 0.03 * (rows - 1 - j) + 0.02 * g.random()
                y = np.linspace(0, -h, (3, 2, 1)[level] + 1)
                path = np.stack([x + 0.07 * np.sin(np.linspace(0.1, 1, len(y)) * math.pi), top + y, np.linspace(0, g.normal(0, 0.07), len(y)) + z], -1)
                strip(m, RIDGE, g.choice(['drip1', 'drip2']), path, [1, 0.1, g.normal(0, 0.12)], h / 0.75, width=g.uniform(0.95, 1.15), rng=g, wind=(0.0, 0.35), v0=0.97, v1=0.03)
        # Cushions along the lip hide where the pictures begin.
        n = (7, 4, 0)[level]
        for i in range(n):
            z = ((i + g.uniform(0.2, 0.8)) / n - 0.5) * (W - 0.4)
            hump(m, g, np.array([-0.06 - 0.06 * g.random(), -0.03, z]), g.uniform(0.17, 0.28), g.uniform(0.07, 0.12), (8, 6)[level], (3, 2)[level], i * 1.3)
        out.append(finish(m, 1.0, lambda p: np.clip(0.75 + 0.35 * p[:, 1] + p[:, 0], 0.2, 1), floor=0.45, sway=0.0, flutter=0.5))
    return out, dict(height=0.25, drop=1.5, width=W, clumps=[])
