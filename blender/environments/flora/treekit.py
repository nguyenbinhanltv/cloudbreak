"""Whole plants from cards, strips and tubes: crowns made of clumps, trunks with limbs, rosettes, shrubs and tufts.

The builders return (three levels of detail, meta) as @plant expects it. Trees lean and wall plants face towards +x, which the game
turns towards the road.
"""
import math

import numpy as np

from plantkit import (TAU, UP, Mesh, arch, bezier, cards, finish, openness, rng_for, sort_outside_in, sphere_dirs, strip, tube, unit)

# Everything the set registers with @plant: name -> (function, atlas, kind).
PLANTS = {}


def plant(name, atlas, kind):
    def register(fn):
        PLANTS[name] = (fn, atlas, kind)
        return fn
    return register


def rng_level(name, level):
    return rng_for(f'{name}/{level}')


# ------------------------------------------------------------------ crowns

def ring(n, radius, y, r, rng, start=0.0, jitter=0.2, squash=0.72, centre=(0, 0)):
    """Clumps of foliage in a ragged circle."""
    out = []
    for i in range(n):
        a = start + i / n * TAU + rng.normal(0, jitter * 0.7)
        q = radius * rng.uniform(1 - jitter, 1 + jitter * 0.7)
        s = r * rng.uniform(0.8, 1.2)
        out.append([centre[0] + math.cos(a) * q, y + rng.normal(0, jitter * 2.0), centre[1] + math.sin(a) * q, s, s * squash * rng.uniform(0.88, 1.14), s * rng.uniform(0.9, 1.12)])
    return out


def bulge(d, k, amount=0.14):
    """Uneven surface of a clump: factor on its radius for the directions d."""
    a = np.arctan2(d[:, 2], d[:, 0])
    return 1 + amount * (np.sin(3 * a + 1.7 * k + 2 * d[:, 1]) * 0.6 + np.sin(5 * a - 2.3 * k - 3 * d[:, 1]) * 0.4 + np.sin(4 * d[:, 1] + 0.9 * k) * 0.35)[:, None]


def fillers(C, R, n, rng, size=(0.42, 0.62)):
    """Small clumps in the notches between the big ones, so that the crown does not fall apart into balls."""
    C, R = list(C), list(R)
    m = len(C)
    middle = np.mean(C, 0)
    for _ in range(n):
        for _ in range(20):
            i, j = rng.choice(m, 2, replace=False)
            if np.linalg.norm(C[i] - C[j]) < 1.5 * (R[i][0] + R[j][0]):
                break
        f = rng.uniform(0.35, 0.65)
        q = C[i] * f + C[j] * (1 - f)
        out = unit((q - middle) * [1, 0.6, 1])
        C.append(q + out * R[i][0] * rng.uniform(0.35, 0.75) + rng.normal(0, 0.15, 3))
        R.append((R[i] + R[j]) * 0.5 * rng.uniform(*size))
    return np.array(C), np.array(R)


def crown(mesh, atlas, C, R, rng, flat, sprays, count, scale, centre, size, spray_share=0.32, shape='hull', dome=0.24, depth=(0.84, 1.02), low=-0.45, inset=0.0, keep=0.76, ragged=0.3):
    """Covers clumps (centres C, radii R) with leaf cards: most lie on the surface, some stick out as sprays."""
    area = R[:, 0] * R[:, 2] + R[:, 1] * (R[:, 0] + R[:, 2])
    quota = count * area / area.sum()
    centre, size = np.asarray(centre, float), np.asarray(size, float)
    for k in np.argsort(-C[:, 1]):
        m = max(1 if count < 60 else 3, int(round(quota[k])))
        turn = rng.uniform(0, TAU)
        d = sphere_dirs(int(m * 1.7) + 2, low)
        ca, sa = math.cos(turn), math.sin(turn)
        d = unit(np.stack([d[:, 0] * ca - d[:, 2] * sa, d[:, 1], d[:, 0] * sa + d[:, 2] * ca], -1) + rng.normal(0, 0.16, d.shape))
        q = C[k] + d * np.maximum(R[k] * bulge(d, k) - inset * scale, R[k] * 0.25) * rng.uniform(depth[0], depth[1], (len(d), 1))
        rel = np.linalg.norm((q[:, None] - C[None]) / R[None], axis=-1)
        rel[:, k] = 9
        free = rel.min(1) > keep
        d, q = d[free], q[free]
        if len(d) > m:
            pick = np.sort(rng.permutation(len(d))[:m])
            d, q = d[pick], q[pick]
        if not len(d):
            continue
        out = unit(d / R[k])
        is_spray = rng.random(len(d)) < spray_share

        def bend(pts, nn, k=k):
            a = unit((pts - C[k]) / R[k] ** 2)
            b = unit((pts - centre) / size ** 2)
            s = np.sign((nn * a).sum(-1, keepdims=True) + 1e-6)
            return a * 0.6 + b * 0.35 + nn * s * 0.3
        t = ~is_spray
        if t.any():
            N = unit(out[t] + rng.normal(0, ragged, out[t].shape) + UP * 0.22)
            U = unit(rng.normal(0, 1, N.shape) + UP * 0.35)
            cards(mesh, atlas, rng.choice(flat, t.sum()), q[t], N, U, scale * rng.uniform(0.82, 1.18, t.sum()), rng, shape, dome, bend=bend, wind=(0.3, 0.7))
        if is_spray.any():
            U = unit(out[is_spray] + rng.normal(0, 0.28, out[is_spray].shape) + UP * 0.12)
            N = unit(np.cross(U, rng.normal(0, 1, U.shape)) + UP * 0.55 + out[is_spray] * 0.2)
            base = C[k] + (q[is_spray] - C[k]) * 0.62
            cards(mesh, atlas, rng.choice(sprays, is_spray.sum()), base, N, U, scale * 0.95 * rng.uniform(0.82, 1.2, is_spray.sum()), rng, shape, 0.0, bend=bend, wind=(0.2, 1.0))


def trunk_line(H, lean, rng, n=14, wobble=0.12, bow=0.0, foot=1.6):
    """Trunk axis from below the ground to the top, leaning towards +x."""
    t = np.linspace(0, 1, n + 1)
    ph = rng.uniform(0, TAU, 2)
    x = lean * t ** 1.6 + bow * np.sin(t * math.pi) + wobble * np.sin(t * 5 + ph[0]) * t
    z = wobble * 1.2 * np.sin(t * 4.1 + ph[1]) * t
    p = np.stack([x, H * t, z], -1)
    return np.vstack([[p[0][0] - (p[1][0] - p[0][0]) * 0.3, -foot, p[0][2]], p])


def at_height(line, y):
    return np.array([np.interp(y, line[:, 1], line[:, 0]), y, np.interp(y, line[:, 1], line[:, 2])])


def wood(mesh, atlas, line, r0, r1, bark, C, R, level, rng, flare=(1.1, 0.8, 5), first=0.42, twigs=4, limb_bark=None, rise=0.6, limbs=None):
    """Trunk, limbs to the main clumps, and in the near level the branches inside them."""
    H = line[-1][1]
    sides, step = ((12, 1), (7, 2), (5, 4))[level]
    keep = np.unique(np.concatenate([[0, 1], np.arange(1, len(line), step), [len(line) - 1]]))
    path = line[keep]
    t = np.clip(path[:, 1] / H, 0, 1)
    radius = r1 + (r0 - r1) * (1 - t) ** 0.85
    tube(mesh, atlas, bark, path, radius, sides, flare=flare if level < 2 else (flare[0] * 0.7, flare[1], 3), tile=atlas.cells[bark]['size'][1] * (1, 1.6, 4)[level])
    limb_bark = limb_bark or bark
    main = np.arange(limbs or len(C))
    big = main[np.argsort(-R[main, 0])][:5] if level == 2 else main
    for k in big:
        out = np.hypot(C[k][0] - at_height(line, C[k][1])[0], C[k][2])
        y0 = np.clip(C[k][1] - rise * out - R[k][1] * 0.35, H * first, H * 0.96)
        a = at_height(line, y0)
        b = C[k] - UP * R[k][1] * 0.25
        mid = a + (b - a) * [0.55, 0.3, 0.55] + rng.normal(0, 0.16, 3)
        thick = min(r1 + (r0 - r1) * (1 - y0 / H) ** 0.85, 0.02 + 0.05 * R[k][0])
        n = (5, 3, 1)[level]
        limb = bezier(a, mid, b, n)
        if level == 0:
            limb[1:-1] += rng.normal(0, 0.07, limb[1:-1].shape)
        tube(mesh, atlas, limb_bark, limb, np.linspace(thick, thick * 0.35, n + 1), (6, 4, 3)[level], seed=float(k))
        if level == 0:
            for d in unit(sphere_dirs(twigs, -0.2) + rng.normal(0, 0.35, (twigs, 3))):
                s = limb[int(rng.integers(2, 5))]
                e = C[k] + d * R[k] * rng.uniform(0.55, 0.85)
                tube(mesh, atlas, limb_bark, bezier(s, (s + e) / 2 + UP * 0.12 * R[k][1], e, 2), np.linspace(thick * 0.42, 0.012, 3), 3, seed=float(d[0]))


def wrap(mesh, atlas, cell, centre, radius, a0, span, y0, height, cols, rows, rng, lift=0.05, wind=(0.03, 0.2)):
    """A patch of climbers bent round a trunk. centre(y) and radius(y) describe the trunk."""
    m = -1.0 if rng.random() < 0.5 else 1.0
    pts, nrm, uv = [], [], []
    for i in range(rows + 1):
        f = i / rows
        y = y0 + height * f
        c, r = centre(y), radius(y)
        for k in range(cols + 1):
            g = k / cols
            a = a0 + span * (g - 0.5)
            d = np.array([math.cos(a), 0, math.sin(a)])
            pts.append(c + d * (r + lift * (0.4 + 0.9 * math.sin(math.pi * g)) * (0.6 + 0.8 * math.sin(math.pi * (0.15 + 0.8 * f)))))
            nrm.append(d + UP * 0.12 + rng.normal(0, 0.12, 3))
            uv.append([0.5 + m * (g - 0.5) * 0.93, 0.035 + 0.93 * f])
    i = (np.arange(rows)[:, None] * (cols + 1) + np.arange(cols)).ravel()
    tri = np.concatenate([np.stack([i, i + cols + 2, i + 1], -1), np.stack([i, i + cols + 1, i + cols + 2], -1)])
    uv = np.array(uv)
    col = np.ones((len(pts), 4))
    col[:, 1] = np.repeat(np.linspace(wind[1], wind[0], rows + 1), cols + 1)
    col[:, 2] = rng.random()
    mesh.add(np.array(pts), np.array(nrm), atlas.uv(cell, uv[:, 0], uv[:, 1]), col, tri)


def tree(atlas, name, H, lean, layout, trunk, cells, counts, scales, density=0.34, extras=None, sway=0.32, bow=0.0, bark='bark_pale', limb_bark=None, first=0.42, flare=(1.1, 0.8, 5), low=-0.45, share=0.32, wobble=0.12, rise=0.6,
         bough_inset=0.75, floor=0.13, fill=6):
    """The usual forest tree. counts and scales hold one value per level of detail."""
    rng = rng_for(name)
    line = trunk_line(H, lean, rng, bow=bow, wobble=wobble)
    parts = np.array(layout(rng, line), float)
    limbs = len(parts)
    C, R = fillers(parts[:, :3], parts[:, 3:], fill, rng)
    centre = (C * R[:, :1]).sum(0) / R[:, 0].sum()
    size = np.maximum((np.abs(C - centre) + R).max(0), 1.0)
    centre = centre - UP * size[1] * 0.25
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        wood(m, atlas, line, trunk[0], trunk[1], bark, C, R, level, g, flare=flare, first=first, limb_bark=limb_bark, rise=rise, limbs=limbs)
        if level == 0:
            crown(m, atlas, C, R, g, cells['flat'], cells['spray'], counts[0], scales[0], centre, size, spray_share=share, low=low)
        elif level == 1:
            crown(m, atlas, C, R, g, cells['bough'], cells['bough'], counts[1], scales[1], centre, size, spray_share=0.24, shape='quad', dome=0.3, depth=(0.78, 1.04), inset=bough_inset * 0.6, low=low, keep=0.58, ragged=0.55)
        else:
            crown(m, atlas, C, R, g, cells['bough'], cells['bough'], counts[2], scales[2], centre, size, spray_share=0.2, shape='quad', dome=0.0, depth=(0.7, 0.95), inset=bough_inset * 0.65, low=low, keep=0.45, ragged=0.6)
        if extras:
            extras(m, line, level, g, C, R)
        f = finish(m, H, lambda p: openness(p, C, R.mean(1) * 0.95, density), floor=floor, sway=sway)
        out.append(sort_outside_in(f, centre + UP * size[1] * 0.2))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


# ------------------------------------------------------------------ undergrowth

def rosette_plant(atlas, name, cells, n, length, elevation, droop, spread, H, seg=(4, 2, 1), fold=0.0, width=1.0, keep=(1, 2, 3), half=False, floor=0.25, far=None, native=1.0):
    """Leaves or fronds that arch out of one crown. half: only towards +x, for plants at the foot of a wall."""
    rng = rng_for(name)
    spec = []
    for i in range(n):
        q = i / max(1, n - 1)
        a = (rng.uniform(-1.35, 1.35) if half else i * 2.39996 + rng.normal(0, 0.2))
        r = spread * math.sqrt(rng.random())
        b = rng.uniform(0, TAU)
        spec.append((a, elevation[0] + (elevation[1] - elevation[0]) * q + rng.normal(0, 0.08), length * rng.uniform(0.75, 1.12), droop * rng.uniform(0.75, 1.3), rng.choice(cells), np.array([math.cos(b) * r * (0.3 if half else 1), 0, math.sin(b) * r])))
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        if level == 2 and far:
            far(m, g)
        else:
            for i, (a, el, ln, dr, cell, base) in enumerate(spec):
                if i % keep[level]:
                    continue
                d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)])
                p = arch(base - UP * 0.04, d, ln, dr, seg[level], g.normal(0, 0.12))
                face = np.cross(np.cross(d, UP), d) if abs(d[1]) < 0.97 else np.array([-math.cos(a), 0.2, -math.sin(a)])
                strip(m, atlas, cell, p, face, ln / native, fold=fold if level < 2 else 0, width=width * (1, 1.25, 1.6)[level], rng=g, wind=(0.03, 0.9), roll=g.normal(0, 0.3))
        out.append(finish(m, H, lambda p: np.clip(0.25 + np.linalg.norm(p * [1, 0.8, 1], axis=1) / length * 1.1, 0, 1), floor=floor, sway=0.05, flutter=0.5))
    return out, dict(height=H, clumps=[])


def crossed_quads(atlas, cell, size, n=3):
    """Farthest level of a tuft: a few pictures of the whole plant through its middle."""
    def far(m, g):
        for i in range(n):
            a = i / n * math.pi + g.uniform(0, 0.4)
            d = np.array([math.cos(a), 0, math.sin(a)])
            cards(m, atlas, [cell], [0, -0.05, 0], np.cross(d, UP) + UP * 0.3, UP, size, g, 'quad', wind=(0.05, 0.6), bend=lambda pts, nn: unit(pts + UP * 0.3))
    return far


def shrub(atlas, name, prefix, C, R, counts, scales, H, stems=5, bark='bark_fern'):
    """Shrub of clumps (centres C, radii R). It needs the cells <prefix>_ros1, _ros2, _spr and _far, and a bark for its stems if they show."""
    C, R = np.array(C, float), np.array(R, float)
    centre, size = C.mean(0) - UP * 0.2, np.maximum((np.abs(C - C.mean(0)) + R).max(0), 0.6)
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        if level < 2 and bark:
            for k in range(min(stems, len(C))):
                tube(m, atlas, bark, bezier([0.05 * k - 0.1, -0.3, 0.04 * k], C[k] * [0.4, 0.5, 0.4], C[k], (3, 1)[level]), 0.018, 3)
        crown(m, atlas, C, R, g, [f'{prefix}_ros1', f'{prefix}_ros2'] if level == 0 else [f'{prefix}_far'], [f'{prefix}_spr'], counts[level], scales[level], centre, size, spray_share=(0.34, 0.0, 0.0)[level], shape=('hull', 'quad', 'quad')[level],
              dome=(0.3, 0.3, 0.0)[level], low=-0.35, inset=(0, 0.28, 0.35)[level], keep=(0.74, 0.6, 0.4)[level])
        out.append(sort_outside_in(finish(m, H, lambda p: openness(p, C, R.mean(1), 0.95) * (0.6 + 0.4 * np.clip(p[:, 1] / (0.4 * H), 0, 1)), floor=0.12, sway=0.06, flutter=0.5), centre))
    return out, dict(height=H, clumps=np.concatenate([C, R], 1).round(2).tolist())


def stand(atlas, name, n, radius, cells, plumes, H, scale, lean=0.28, counts=(1.0, 0.45, 0.24), upright=0.1):
    """Reeds and grass: overlapping pictures leaning outwards, plumes above."""
    rng = rng_for(name)
    spec = []
    for i in range(n):
        a = i * 2.39996 + rng.normal(0, 0.3)
        r = radius * math.sqrt((i + 0.3) / n)
        spec.append((a, r, rng.choice(cells), rng.uniform(0.8, 1.15)))
    tops = [(rng.uniform(0, TAU), radius * math.sqrt(rng.random()) * 0.9, H * rng.uniform(0.84, 1.0), rng.choice(['plume1', 'plume2', 'plume2'])) for _ in range(plumes)]
    out = []
    for level in range(3):
        g = rng_level(name, level)
        m = Mesh()
        k = max(2, int(round(n * counts[level])))
        for a, r, cell, s in spec[:: max(1, n // k)][:k] if level else spec:
            o = np.array([math.cos(a), 0, math.sin(a)])
            t = g.uniform(0, TAU)
            face = np.array([math.cos(t), 0, math.sin(t)])
            tilt = lean * (0.35 + 0.65 * r / radius)
            cards(m, atlas, [cell], o * r - UP * 0.12, face + UP * upright, UP + o * tilt + g.normal(0, 0.05, 3), scale * s * (1, 1.12, 1.35)[level], g, ('hull', 'quad', 'quad')[level], wind=(0.0, 1.0),
                  bend=lambda pts, nn, o=o: unit(UP * 0.75 + o * 0.45 + nn * np.sign((nn * o).sum(-1, keepdims=True) + 1e-6) * 0.35))
        for a, r, y, cell in tops[: (len(tops), len(tops) // 2, 0)[level]]:
            o = np.array([math.cos(a), 0, math.sin(a)])
            foot = o * r * 0.6
            u = UP + o * 0.2 + g.normal(0, 0.05, 3)
            t = g.uniform(0, TAU)
            cards(m, atlas, [cell], foot + unit(u) * (y - (0.75, 0.95, 1.1)[level]), [math.cos(t), 0.1, math.sin(t)], u, 1.0 * (1, 1.2, 1.4)[level], g, 'quad', wind=(0.75, 1.0), bend=lambda pts, nn: nn * 0.4 + UP)
        out.append(finish(m, H, lambda p: np.clip(0.22 + p[:, 1] / H * 1.25, 0, 1), floor=0.2, gamma=0.9, sway=0.0, flutter=0.95))
    return out, dict(height=H, clumps=[])
