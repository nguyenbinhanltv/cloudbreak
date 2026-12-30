"""Plants of dry country: crooked branching that fills a given space, open crowns carried by their twigs, prickly pears, ribbed succulents.

treekit.py hides its limbs behind closed clumps of leaves. In dry country the wood shows, so here the branches grow first, towards
points strewn through the space of the crown, and the leaves sit where the twigs end. All levels of detail use the same twigs: the
farther ones gather neighbouring twig ends under one larger picture, which keeps the outline in its place.
"""
import math

import numpy as np

from leafkit import TAU, unit
from plantkit import UP, Mesh, cards, finish, openness, sort_outside_in, tube
from treekit import rng_level


# ------------------------------------------------------------------ wood

class Wood:
    """Branches as chains (points, radii), thickest first, and the ends of the twigs: place, direction, thickness."""

    def __init__(self, chains, tips, along):
        self.chains, self.tips, self.along = chains, tips, along

    @property
    def ends(self):
        return np.array([t[0] for t in self.tips])


def strewn(rng, inside, low, high, count, tries=60000):
    """Random points of the box low..high that lie in the shape. inside(points) -> bool array."""
    low, high = np.asarray(low, float), np.asarray(high, float)
    got = np.zeros((0, 3))
    while len(got) < count and tries > 0:
        p = rng.uniform(0, 1, (count * 3, 3)) * (high - low) + low
        got = np.vstack([got, p[inside(p)]])
        tries -= count * 3
    return got[:count]


def colonise(rng, stems, goals, step=0.18, reach=1.4, kill=0.4, pull=(0, 0.1, 0), jitter=0.22, trunk=0.1, tip=0.006, limit=160):
    """Grows branches from the given stems towards the goals until each has a twig near it.

    stems: polylines the growth starts from; they begin at the ground. trunk and tip: radius at the foot of the first stem and at the twig ends.
    """
    pos, parent = [], []
    for s in stems:
        s = np.asarray(s, float)
        last = -1
        for a, b in zip(s[:-1], s[1:]):
            n = max(1, int(round(np.linalg.norm(b - a) / step)))
            for i in range(n):
                pos.append(a + (b - a) * i / n)
                parent.append(last)
                last = len(pos) - 1
        pos.append(s[-1])
        parent.append(last)
    pull = np.asarray(pull, float)
    left = np.asarray(goals, float)
    P = np.array(pos)
    D = np.linalg.norm(left[:, None] - P[None], axis=-1)
    # Growth starts at the upper half of the stems only: no twigs at the foot.
    D[:, P[:, 1] < min(left[:, 1].min(), P[:, 1].max() * 0.4)] = 1e9
    near, dist = D.argmin(1), D.min(1)
    count = {}
    for _ in range(limit):
        ok = dist < reach
        if not ok.any():
            # Bridge to the closest goal.
            if not len(left) or dist.min() > 1e8:
                break
            ok = dist <= dist.min() + 1e-6
        fresh = []
        for k in np.unique(near[ok]):
            if count.get(k, 0) > 3:
                continue
            g = unit(left[ok][near[ok] == k] - P[k]).sum(0)
            back = P[k] - P[parent[k]] if parent[k] >= 0 else UP * step
            d = unit(unit(g) + unit(back) * 0.45 + pull + rng.normal(0, jitter, 3))
            fresh.append((k, P[k] + d * step))
            count[k] = count.get(k, 0) + 1
        if not fresh:
            break
        base = len(P)
        P = np.vstack([P, [q for _, q in fresh]])
        parent += [k for k, _ in fresh]
        d = np.linalg.norm(left[:, None] - P[None, base:], axis=-1)
        better = d.min(1) < dist
        near = np.where(better, base + d.argmin(1), near)
        dist = np.minimum(dist, d.min(1))
        keep = dist > kill
        left, near, dist = left[keep], near[keep], dist[keep]
        if not len(left):
            break
    n = len(P)
    kids = [[] for _ in range(n)]
    for i, p in enumerate(parent):
        if p >= 0:
            kids[p].append(i)
    r = np.zeros(n)
    for i in range(n - 1, -1, -1):
        r[i] = sum(r[k] ** 2.2 for k in kids[i]) ** (1 / 2.2) if kids[i] else 1.0
    # A little taper along unbranched pieces, then everything between the wanted trunk and tip.
    order = np.zeros(n)
    for i in range(n - 1, -1, -1):
        order[i] = max([order[k] + 1 for k in kids[i]], default=0)
    r = r * (1 + 0.02 * order)
    r = tip * r ** (math.log(trunk / tip) / math.log(max(r.max(), 1.01)))
    chains, ends, along = [], [], []
    todo = [(i, None) for i, p in enumerate(parent) if p < 0]
    while todo:
        i, root = todo.pop()
        line, thick = ([P[root]], [min(r[root], r[i] * 1.25)]) if root is not None else ([], [])
        while True:
            line.append(P[i])
            thick.append(r[i])
            if not kids[i]:
                break
            nxt = max(kids[i], key=lambda k: (r[k], -k))
            todo += [(k, i) for k in kids[i] if k != nxt]
            i = nxt
        line = np.array(line)
        if len(line) < 2:
            continue
        chains.append((line, np.array(thick)))
        ends.append((line[-1], unit(line[-1] - line[max(0, len(line) - 4)]), float(np.linalg.norm(line[-1] - line[0]))))
        for k in range(1, len(line) - 1):
            if thick[k] < tip * 3.2:
                along.append((line[k], unit(line[k + 1] - line[k - 1])))
    chains.sort(key=lambda c: -c[1][0])
    return Wood(chains, ends, along)


def simpler(line, tolerance):
    """Indices of the points that keep a polyline within the tolerance (Douglas-Peucker)."""
    keep = {0, len(line) - 1}
    todo = [(0, len(line) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        d = unit(line[b] - line[a])
        q = line[a + 1:b] - line[a]
        off = np.linalg.norm(q - (q @ d)[:, None] * d, axis=1)
        k = int(off.argmax())
        if off[k] > tolerance:
            keep.add(a + 1 + k)
            todo += [(a, a + 1 + k), (a + 1 + k, b)]
    return sorted(keep)


def timber(mesh, atlas, wood, level, bark, twig_bark=None, thinnest=(0.0, 0.012, 0.03), tolerance=(0.03, 0.09, 0.22), sides=((0.09, 10), (0.045, 7), (0.02, 5), (0, 3)), flare=None, fat=(1, 1.1, 1.35), tile=None, shortest=(0.0, 0.35, 0.9), switch=0.045, wind=0.12):
    """Bark tubes for the branches that matter at this level of detail."""
    for i, (line, r) in enumerate(wood.chains):
        size = r[: max(2, len(r) // 2)].mean()
        length = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        if i and (size < thinnest[level] or length < shortest[level]):
            continue
        k = simpler(line, tolerance[level] * (1 if i else 0.8))
        n = next(s for t, s in sides if r[0] * 1.02 >= t)
        n = max(3, (n, round(n * 0.62), round(n * 0.4))[level])
        cell = twig_bark if twig_bark and r[0] < switch else bark
        tube(mesh, atlas, cell, line[k], r[k] * fat[level], n, wind=(0, wind if i else 0), flare=flare if i == 0 and level < 2 else None, seed=float(i % 7), tile=atlas.cells[cell]['size'][1] * (tile or (1, 1.5, 3))[level])


# ------------------------------------------------------------------ foliage

def gather(points, n, rng, rounds=8, squash=1.0):
    """k-means: which of n groups each point belongs to, and the middle of the groups. Empty groups are dropped."""
    points = np.asarray(points, float)
    n = min(n, len(points))
    w = np.array([1, squash, 1])
    c = [points[int(rng.integers(len(points)))]]
    while len(c) < n:
        # Farthest first: the outline is covered before the middle.
        d = np.min([np.linalg.norm((points - q) * w, axis=1) for q in c], 0)
        c.append(points[int(d.argmax())])
    c = np.array(c)
    for _ in range(rounds):
        who = np.linalg.norm((points[:, None] - c[None]) * w, axis=-1).argmin(1)
        c = np.array([points[who == k].mean(0) if (who == k).any() else c[k] for k in range(len(c))])
    used = np.unique(who)
    return np.searchsorted(used, who), c[used]


def soft_normals(centre, size, own=0.3, up=0.12, local=None):
    """Shading normals of a crown: mostly those of its rounded outline, a little of the card itself."""
    def bend(pts, nn):
        a = unit((pts - centre) / size ** 2)
        s = np.sign((nn * a).sum(-1, keepdims=True) + 1e-6)
        out = a * 0.8 + nn * s * own + UP * up
        return out + unit(pts - local) * 0.5 if local is not None else out
    return bend


class Look:
    """How a plant carries its leaves at each level of detail.

    near: cells that grow from a twig end, over: cells that lie on the crown (None = none), far: cells of whole limbs.
    """

    def __init__(self, near, far, over=(), scale=1.0, over_scale=1.0, far_scale=1.0, groups=(26, 12), turn=(2, 2), spread=0.35, upright=0.15, extra=0.0, sink=0.35, fill=1.0, flat=0.35, low=0.0, radial=0.0):
        self.near, self.far, self.over = list(near), list(far), list(over)
        self.scale, self.over_scale, self.far_scale = scale, over_scale, far_scale
        self.groups, self.turn, self.spread, self.upright, self.extra, self.sink, self.fill, self.flat = groups, turn, spread, upright, extra, sink, fill, flat
        # Pictures of whole limbs: how far they are let down by a share of their height, and how much they point away from the middle.
        self.low, self.radial = low, radial


def clothe(mesh, atlas, wood, look, level, g, centre, size, own=0.3):
    """Leaves on the twig ends, or on groups of them."""
    ends, dirs = wood.ends, np.array([t[1] for t in wood.tips])
    if level == 0:
        for p, d, _ in wood.tips:
            u = unit(d + UP * look.upright + g.normal(0, look.spread * 0.5, 3))
            face = np.cross(u, g.normal(0, 1, 3)) + UP * look.flat
            cards(mesh, atlas, [g.choice(look.near)], p - u * look.sink * 0.4 * look.scale, face, u, look.scale * g.uniform(0.8, 1.2), g, 'hull', bend=soft_normals(centre, size, own), wind=(0.25, 1.0))
        spare = wood.along
        for i in g.permutation(len(spare))[: int(len(wood.tips) * look.extra)]:
            p, d = spare[int(i)]
            o = unit(g.normal(0, 1, 3) + unit(p - centre) * 0.8 + UP * 0.3)
            u = unit(d * 0.6 + o)
            cards(mesh, atlas, [g.choice(look.near)], p - u * 0.04, np.cross(u, g.normal(0, 1, 3)) + UP * look.flat, u, look.scale * g.uniform(0.6, 0.95), g, 'hull', bend=soft_normals(centre, size, own), wind=(0.2, 0.9))
        if look.over:
            out = unit((ends - centre) / size)
            for i in np.nonzero(out[:, 1] > -0.1)[0]:
                if g.random() < look.fill:
                    cards(mesh, atlas, [g.choice(look.over)], ends[i] + out[i] * 0.02, out[i] + UP * 0.35 + g.normal(0, 0.25, 3), g.normal(0, 1, 3), look.over_scale * g.uniform(0.8, 1.2), g, 'hull', 0.25, bend=soft_normals(centre, size, own), wind=(0.3, 0.8))
        return
    who, mid = gather(ends, look.groups[level - 1], g, squash=1.35)
    for k in range(len(mid)):
        mine = ends[who == k]
        r = max(float(np.linalg.norm(mine - mid[k], axis=1).max()) if len(mine) > 1 else 0.0, 0.12) + look.scale * 0.24
        cell = [g.choice(look.far)]
        w = atlas.cells[cell[0]]['size'][0]
        out = unit((mid[k] - centre) * [1, 0.4, 1] + 1e-4)
        base = g.uniform(0, math.pi)
        lean = unit(dirs[who == k].mean(0) * 0.35 + UP + out * look.radial)
        at = mid[k] - lean * look.low * 2.0 * r / w * look.far_scale * atlas.cells[cell[0]]['size'][1]
        for j in range(look.turn[level - 1]):
            a = base + j / look.turn[level - 1] * math.pi + g.normal(0, 0.15)
            cards(mesh, atlas, [g.choice(look.far)], at, np.array([math.cos(a), g.uniform(-0.1, 0.4), math.sin(a)]) + out * 0.2, lean + g.normal(0, 0.12, 3), 2.0 * r / w * look.far_scale * g.uniform(0.94, 1.1), g, 'quad', bend=soft_normals(centre, size, own), wind=(0.25, 0.8))


def dry_tree(atlas, name, wood, look, H, bark, twig_bark=None, density=0.34, floor=0.25, gamma=0.85, sway=0.25, flutter=0.35, extras=None, sort=True, **kw):
    """Three levels of detail of a plant that shows its wood."""
    ends = wood.ends
    centre = ends.mean(0)
    size = np.maximum(np.abs(ends - centre).max(0), 0.35)
    low = centre - UP * size[1] * 0.55
    rng = rng_level(name, 'blobs')
    who, mid = gather(ends, 18, rng)
    rad = np.array([max(0.12, np.linalg.norm(ends[who == k] - mid[k], axis=1).mean() + look.scale * 0.2 if look else 0.2) for k in range(len(mid))])
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        timber(m, atlas, wood, level, bark, twig_bark, **kw)
        if look:
            clothe(m, atlas, wood, look, level, g, low, size)
        if extras:
            extras(m, level, g, wood)
        f = finish(m, H, lambda p: openness(p, mid, rad, density), floor=floor, gamma=gamma, sway=sway, flutter=flutter)
        out.append(sort_outside_in(f, centre) if sort else f)
    return out, dict(height=H, clumps=np.concatenate([mid, np.stack([rad] * 3, -1)], 1).round(2).tolist())


# ------------------------------------------------------------------ prickly pear

class Pad:
    """One flat joint of a prickly pear: foot, direction it grows in, normal of its faces, length, age (0 youngest .. 1 oldest)."""

    def __init__(self, foot, up, face, length, generation):
        self.foot, self.up, self.length, self.generation = np.asarray(foot, float), unit(up), length, generation
        f = np.asarray(face, float)
        self.face = unit(f - self.up * np.dot(f, self.up))
        self.side = np.cross(self.up, self.face)
        self.width = length * 0.78
        self.kids = 0
        self.age = 0.5

    @property
    def centre(self):
        return self.foot + self.up * self.length * 0.52

    def rim(self, angle):
        """Point of the edge; angle 0 is the top, positive towards `side`."""
        return self.centre + (self.up * math.cos(angle) * self.length * 0.47 + self.side * math.sin(angle) * self.width * 0.5)


def prickly_pear(rng, stems, count, height, spread, size=0.235, flat=0.0, upward=0.7):
    """Grows joints upwards from a few old ones. flat < 1 squeezes the plant in z, for pictures seen from the front."""
    pads = []
    squeeze = np.array([1, 1, 1 - flat])
    for i in range(stems):
        a = i * 2.39996 + rng.normal(0, 0.3)
        o = np.array([math.cos(a), 0, math.sin(a)]) * squeeze
        r = spread * 0.5 * math.sqrt((i + 0.5) / stems)
        pads.append(Pad(o * r - UP * 0.07, UP + o * rng.uniform(0.15, 0.85), o + rng.normal(0, 0.5, 3), size * rng.uniform(1.0, 1.25), 0))
    deepest = max(3, round(height / (size * 0.72)))
    tries = 0
    while len(pads) < count and tries < count * 40:
        tries += 1
        # The lowest that still have room, more often than not, so that the plant grows as a mound and not as a few long chains.
        free = [p for p in pads if p.kids < 3 and p.generation < deepest]
        if not free:
            break
        pick = int(len(free) * rng.random() ** upward)
        p = sorted(free, key=lambda q: q.generation)[pick]
        for _ in range(int(rng.integers(1, 3))):
            a = rng.normal(0, 0.62)
            foot = p.rim(a)
            grow = p.up * math.cos(a) + p.side * math.sin(a)
            away = unit((foot * [1, 0, 1]) + 1e-3)
            d = unit(grow + UP * 0.32 + away * 0.18 + rng.normal(0, 0.16, 3))
            turn = rng.normal(0, 0.75)
            f = p.face * math.cos(turn) + np.cross(d, p.face) * math.sin(turn)
            q = Pad(foot - d * 0.012, d * np.where(squeeze < 1, 0.8, 1), f + (np.array([0, 0, 0.5]) if flat else 0), size * rng.uniform(0.68, 1.1) * (1 - 0.035 * p.generation), p.generation + 1)
            c = q.centre
            top = q.foot + q.up * q.length
            if top[1] > height or np.hypot(top[0], top[2]) > spread * (0.72 + 0.4 * min(1.0, top[1] / height * 1.4)) or top[1] < 0.03:
                continue
            # Joints do not grow through each other.
            if any(np.linalg.norm(c - o.centre) < 0.55 * (q.length + o.length) * 0.5 for o in pads if o is not p):
                continue
            pads.append(q)
            p.kids += 1
            if len(pads) >= count or p.kids >= 3:
                break
    deepest = max(p.generation for p in pads)
    for p in pads:
        p.age = float(np.clip(1 - (p.generation + (0.8 if not p.kids else 0)) / deepest + rng.normal(0, 0.08), 0, 1))
    return pads


# ------------------------------------------------------------------ ribbed stems

def ribbed(mesh, atlas, cell, path, radius, ribs=4, stations=8, waist=0.16, every=0.24, depth=0.52, seed=0.0, level=0):
    """A succulent stem with thin wings: its cross-section is a star, and the wings pinch in where a season's growth ended."""
    path = np.asarray(path, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    at = np.linspace(0, s[-1], stations + 1)
    c = np.stack([np.interp(at, s, path[:, k]) for k in range(3)], -1)
    t = unit(np.gradient(c, axis=0))
    ref = np.array([0.0, 0.0, 1.0]) if abs(t[0][2]) < 0.85 else np.array([1.0, 0, 0])
    a = unit(np.cross(t, ref))
    b = np.cross(t, a)
    r = np.interp(at / s[-1], np.linspace(0, 1, len(np.atleast_1d(radius))), np.atleast_1d(radius))
    r = r * (1 - waist * (0.5 + 0.5 * np.cos(at / every * TAU)))
    r[-1] *= 0.45
    n = ribs * 2
    ang = np.arange(n + 1) / n * TAU + seed
    out = np.cos(ang)[None, :, None] * a[:, None] + np.sin(ang)[None, :, None] * b[:, None]
    k = np.where(np.arange(n + 1) % 2 == 0, 1.0, depth)
    pts = c[:, None] + r[:, None, None] * k[None, :, None] * out
    size = atlas.cells[cell]['size']
    crest = np.arange(n + 1) % 2 == 0
    for j in range(stations):
        v0 = (at[j] / size[1] + seed) % 1.0
        v1 = v0 + (at[j + 1] - at[j]) / size[1]
        if v1 > 1:
            v0, v1 = 0.0, v1 - v0
        for i in range(n):
            # Every flank of a wing has its own normal, a little rounded, so that the light finds the edges.
            q = np.array([pts[j, i], pts[j, i + 1], pts[j + 1, i], pts[j + 1, i + 1]])
            flat = unit(np.cross(q[1] - q[0], q[2] - q[0]))
            mid = unit(out[j, i] + out[j, i + 1])
            flat = flat if np.dot(flat, mid) > 0 else -flat
            nn = np.array([out[j, i], out[j, i + 1], out[j + 1, i], out[j + 1, i + 1]]) * 0.45 + flat
            edge = np.array([crest[i], crest[i + 1], crest[i], crest[i + 1]])
            uv = atlas.uv(cell, np.where(edge, 0.73, 0.25), np.array([v0, v0, v1, v1]))
            col = np.ones((4, 4))
            # The grooves between the wings lie in shade.
            col[:, 0] = np.where(edge, 1.0, 0.55)
            col[:, 1] = 0.05
            col[:, 2] = 0.5
            col[:, 3] = 0.5
            tri = np.array([[0, 1, 3], [0, 3, 2]])
            if np.dot(np.cross(q[1] - q[0], q[3] - q[0]), mid) < 0:
                tri = tri[:, ::-1]
            mesh.add(q, nn, uv, col, tri, wood=True)
