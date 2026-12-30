"""Rice for the near fields: square patches of 1.2 m that close to one cover, stubble of the same size, and sheaves.

A patch holds five rows of six hills; the rows run along x. The ears hang towards +x: the game turns a patch in quarter turns until that is
east, where the wind of the last weeks has set them. There are four levels: plants, rows of ears, rows, and a few pictures
of rows that stand in the crop skin of the land, which takes over behind them.
"""
import math

import numpy as np

from plantkit import TAU, UP, Atlas, Mesh, cards, finish, rng_for, strip, unit
from treekit import plant, rng_level

RICE = Atlas('rice')
SIDE = 1.2
ROWS, HILLS = 5, 6


def picture(m, cell, foot, right, w, h, g, up=UP, normal=None, wind=(0.5, 1.0), crop=(0.0, 1.0), mirror=False):
    """A picture of any size that stands on `foot` (the middle of its lower edge). crop: which part of its height is shown."""
    right, up = unit(np.asarray(right, float)), np.asarray(up, float)
    foot = np.asarray(foot, float)
    pts = np.array([foot - right * w / 2, foot + right * w / 2, foot + right * w / 2 + up * h, foot - right * w / 2 + up * h])
    u = np.array([0.985, 0.015, 0.015, 0.985] if mirror else [0.015, 0.985, 0.985, 0.015])
    v = np.array([crop[0], crop[0], crop[1], crop[1]])
    n = np.broadcast_to(unit(np.asarray(normal, float)) if normal is not None else np.cross(right, up), (4, 3))
    col = np.ones((4, 4))
    col[:, 1] = [wind[0], wind[0], wind[1], wind[1]]
    col[:, 2] = g.random()
    m.add(pts, n, RICE.uv(cell, u, v), col, [[0, 1, 2], [0, 2, 3]])


def level_dirs(a):
    return np.array([math.cos(a), 0, math.sin(a)])


def light_of(height, dark=0.07):
    """How much sky reaches a height inside a closed field."""
    def f(p):
        y = np.clip(p[:, 1] / height, 0, 1.05)
        return dark + (1 - dark) * np.clip((y - 0.18) / 0.72, 0, 1) ** 1.5
    return f


def soft(g, strength=0.75):
    """Shading normal of a card inside the field: upwards, tipped to a side of its own, so that the low sun picks ears out one by one."""
    a = g.uniform(0, TAU)
    n = unit(UP + level_dirs(a) * strength * g.uniform(0.3, 1.0))
    return lambda pts, nn: np.broadcast_to(n, pts.shape)


def field_patch(name, tufts, ears, flags, row, top, height, per_hill=4, hang=0.5, droop=1.0):
    rng = rng_for(name)
    hills = []
    for r in range(ROWS):
        for h in range(HILLS):
            hills.append(((h + 0.5) / HILLS * SIDE - SIDE / 2 + rng.normal(0, 0.018), (r + 0.5) / ROWS * SIDE - SIDE / 2 + rng.normal(0, 0.018), rng.uniform(0.92, 1.05), rng.uniform(0, TAU)))
    out = []
    for level in range(4):
        g = rng_level(name, level)
        m = Mesh()

        def ear_card(x, z, s, size, shape):
            a = g.normal(0, hang)
            face = np.array([-math.sin(a), 0, math.cos(a)])
            y = height * s * g.uniform(0.74, 0.9) - 0.1
            cards(m, RICE, [g.choice(ears)], [x + g.normal(0, 0.05), y, z + g.normal(0, 0.05)], face, UP + g.normal(0, 0.12, 3), size * g.uniform(0.92, 1.2), g, shape, flip=False, wind=(0.72, 1.0), bend=soft(g, 0.95))
        if level == 0:
            for x, z, s, a in hills:
                for k in range(2):
                    b = a + k * (math.pi / 2 + g.normal(0, 0.2))
                    cards(m, RICE, [g.choice(tufts)], [x, -0.03, z], [-math.sin(b), 0, math.cos(b)], UP, s * height, g, 'hull', wind=(0.0, 0.85), bend=soft(g, 0.6))
                for _ in range(per_hill):
                    ear_card(x, z, s, 1.22, 'quad')
                b = g.uniform(0, TAU)
                d = unit(UP + level_dirs(b) * g.uniform(0.15, 0.6))
                foot = np.array([x, height * s * g.uniform(0.62, 0.74), z]) + level_dirs(b) * 0.04
                bow = level_dirs(b) * 0.05
                strip(m, RICE, flags, np.array([foot, foot + d * 0.16, foot + d * 0.31 + bow - UP * 0.02]), np.cross(np.cross(d, UP), d), g.uniform(0.85, 1.15), rng=g, wind=(0.6, 1.0), roll=g.normal(0, 0.4))
        else:
            rows = (ROWS, ROWS, 3)[level - 1]
            w, h = RICE.cells[row]['size']
            for r in range(rows):
                z = (r + 0.5) / rows * SIDE - SIDE / 2
                n = unit(UP * 0.9 + [g.normal(0, 0.35), 0, g.choice([-1, 1]) * 0.45])
                tilt = UP + np.array([0, 0, g.normal(0, 0.1)])
                # Rows are shifted against each other: where the pictures of two patches meet, no line runs through all of them.
                shift = g.uniform(-0.2, 0.2)
                if level < 3:
                    picture(m, row, [shift, height - h * 0.97, z + g.normal(0, 0.02)], [1, 0, g.normal(0, 0.04)], w * 1.06, h, g, tilt, n, (0.4, 1.0), mirror=g.random() < 0.3)
                else:
                    # From here on a picture reaches down to the ground: nothing else stands there any more.
                    picture(m, row, [shift, 0.12, z], [1, 0, g.normal(0, 0.05)], w * 1.06, height * 0.88, g, tilt, n, (0.1, 1.0), (0.12, 1.0), mirror=g.random() < 0.3)
            if level == 1:
                # A second row in the gaps, and stems below.
                for r in range(rows):
                    z = (r + 1.0) / rows * SIDE - SIDE / 2
                    picture(m, row, [g.normal(0, 0.12), height - h * g.uniform(1.0, 1.1), z], [1, 0, g.normal(0, 0.12)], w, h, g, UP + [0, 0, g.normal(0, 0.18)], unit(UP + [0, 0, g.choice([-1, 1]) * 0.6]), (0.4, 1.0), mirror=g.random() < 0.3)
                    for c in range(3):
                        cards(m, RICE, [g.choice(tufts)], [(c + 0.5) / 3 * SIDE - SIDE / 2 + g.normal(0, 0.05), -0.03, z - 0.12], [g.normal(0, 0.5), 0, 1], UP, height * 1.02, g, 'quad', wind=(0.0, 0.85), bend=soft(g, 0.6))
            elif level == 2:
                for c in range(5):
                    cards(m, RICE, [g.choice(tufts)], [g.uniform(-0.5, 0.5), -0.03, (c + 0.5) / 5 * SIDE - SIDE / 2], [g.normal(0, 0.8), 0, 1], UP, height * 1.05, g, 'quad', wind=(0.0, 0.85), bend=soft(g, 0.6))
            # Rows are thin when one looks along them.
            for c in range((5, 3, 2)[level - 1]):
                count = (5, 3, 2)[level - 1]
                x = (c + 0.5) / count * SIDE - SIDE / 2
                y0, hh, cut = (height - h * 0.98, h, 0.0) if level < 3 else (0.12, height * 0.88, 0.12)
                picture(m, row, [x, y0, g.normal(0, 0.05)], [g.normal(0, 0.1), 0, 1], w, hh, g, UP + [g.normal(0, 0.1), 0, 0], unit(UP + [g.choice([-1, 1]) * 0.55, 0, g.normal(0, 0.3)]), (0.4, 1.0), (cut, 1.0), mirror=g.random() < 0.3)
            for i in range((40, 12, 0)[level - 1]):
                q = (i * 0.618034) % 1.0
                ear_card((q - 0.5) * SIDE, ((i + 0.5) / (40, 12, 1)[level - 1] - 0.5) * SIDE, 1.0, (1.18, 1.6, 1)[level - 1], 'quad')
            for i in range((4, 2, 1)[level - 1]):
                a = i * TAU / 4 + math.pi / 4
                r = (0.34, 0.3, 0.0)[level - 1]
                size = (0.72, 0.95, 1.34)[level - 1]
                cards(m, RICE, [top], [math.cos(a) * r, height * (0.8 + 0.02 * i), math.sin(a) * r], unit(UP + g.normal(0, 0.1, 3)), [0, 0, -1], size, g, 'quad', flip=False, wind=(0.85, 0.95), bend=soft(g, 0.45))
        out.append(finish(m, height, light_of(height), floor=0.05, gamma=1.0, sway=0.62, flutter=0.36))
    return out, dict(height=height, clumps=[])


@plant('lua_chin', 'rice', 'crop')
def lua_chin():
    """Ripe rice."""
    return field_patch('lua_chin', ['gold1', 'gold2'], ['ear1', 'ear2', 'ear3', 'ear4'], 'flag_gold', 'row_gold', 'top_gold', 0.98)


@plant('lua_xanh', 'rice', 'crop')
def lua_xanh():
    """Late rice, still green; with a warmer tint it is half ripe."""
    return field_patch('lua_xanh', ['green1', 'green2'], ['late1', 'late2', 'late1'], 'flag_gold', 'row_green', 'top_green', 0.95, per_hill=3, hang=0.9)


@plant('goc_ra', 'rice', 'crop')
def goc_ra():
    """Stubble: hills cut a hand above the ground, straw between the rows."""
    rng = rng_for('goc_ra')
    hills = [((h + 0.5) / HILLS * SIDE - SIDE / 2 + rng.normal(0, 0.016), (r + 0.5) / ROWS * SIDE - SIDE / 2 + rng.normal(0, 0.014), rng.uniform(0.85, 1.12), rng.uniform(0, TAU)) for r in range(ROWS) for h in range(HILLS)]
    out = []
    for level in range(4):
        g = rng_level('goc_ra', level)
        m = Mesh()
        if level == 0:
            for x, z, s, a in hills:
                for k in range(2):
                    b = a + k * math.pi / 2
                    cards(m, RICE, [g.choice(['stub1', 'stub2'])], [x, -0.012, z], [-math.sin(b), 0, math.cos(b)], UP + g.normal(0, 0.05, 3), s, g, 'quad', wind=(0, 0), bend=soft(g, 0.8))
        else:
            count = (2, 1, 1)[level - 1]
            for r in range((ROWS, ROWS, 3)[level - 1]):
                z = (r + 0.5) / (ROWS, ROWS, 3)[level - 1] * SIDE - SIDE / 2
                for c in range(count):
                    x = (c + 0.5) / count * SIDE - SIDE / 2
                    picture(m, 'stub_row', [x, -0.012, z], [1, 0, g.normal(0, 0.05)], SIDE / count * 1.02, 0.31, g, UP, unit(UP + [0, 0, g.choice([-1, 1]) * 0.6]), (0, 0), mirror=g.random() < 0.5)
            for c in range((3, 2, 1)[level - 1]):
                n = (3, 2, 1)[level - 1]
                picture(m, 'stub_row', [(c + 0.5) / n * SIDE - SIDE / 2, -0.012, 0], [0, 0, 1], SIDE, 0.31, g, UP, unit(UP + [g.choice([-1, 1]) * 0.6, 0, 0]), (0, 0))
        for i in range((4, 3, 2, 1)[level]):
            a = i * 2.4 + 0.5
            r = 0.36 if level < 3 else 0
            cards(m, RICE, [g.choice(['straw1', 'straw2'])], [math.cos(a) * r, 0.03 + 0.012 * i, math.sin(a) * r], unit(UP + g.normal(0, 0.05, 3)), g.normal(0, 1, 3) * [1, 0, 1], (0.7, 0.8, 1.0, 1.35)[level] * g.uniform(0.9, 1.1), g, ('hull', 'quad', 'quad', 'quad')[level], wind=(0, 0), bend=lambda pts, nn: np.broadcast_to(UP, pts.shape))
        out.append(finish(m, 0.2, lambda p: np.clip(0.42 + p[:, 1] / 0.16, 0, 1), floor=0.3, gamma=1.0, sway=0.0, flutter=0.0))
    return out, dict(height=0.18, clumps=[])


@plant('lua_bo', 'rice', 'crop')
def lua_bo():
    """Three sheaves leaning on each other to dry."""
    rng = rng_for('lua_bo')
    spec = [(math.cos(i * TAU / 3 + 0.4) * 0.27, math.sin(i * TAU / 3 + 0.4) * 0.27, rng.uniform(0.94, 1.08), i * TAU / 3 + 0.4) for i in range(3)]
    c = RICE.cells['sheaf']
    w, h = c['size']
    ay = c['anchor'][1]
    out = []
    for level in range(4):
        g = rng_level('lua_bo', level)
        m = Mesh()
        for x, z, s, a in spec:
            axis = unit(UP - level_dirs(a) * 0.2)
            foot = np.array([x, -0.02, z])
            o = level_dirs(a)

            def bend(pts, nn, foot=foot, axis=axis):
                q = pts - foot
                r = q - axis * (q @ axis)[:, None]
                return unit(unit(r + 1e-5) * 0.9 + UP * 0.55)
            if level < 2:
                # The bound stems are a solid body; the picture of the sheaf is wrapped round it.
                sides, rings = (9, 5)[level], (0.0, 0.52 * 0.8 * s)
                ea = unit(np.cross(axis, [0.2, 0, 0.97]))
                eb = np.cross(axis, ea)
                k = np.arange(sides + 1) / sides
                pts, nrm, uv = [], [], []
                for j, y in enumerate(rings):
                    r = (0.165, 0.078)[j] * s
                    for q in k:
                        d = ea * math.cos(q * TAU) + eb * math.sin(q * TAU)
                        pts.append(foot + axis * y + d * r)
                        nrm.append(d + UP * 0.2)
                        t = abs(((q * 3) % 2) - 1) * 2 - 1
                        uv.append([0.5 + t * (0.17, 0.075)[j] / w * 0.9, ay + (0.0, 0.43)[j] / h])
                uv = np.array(uv)
                i = np.arange(sides)
                tri = np.concatenate([np.stack([i, i + sides + 1, i + 1], -1), np.stack([i + 1, i + sides + 1, i + sides + 2], -1)])
                col = np.ones((len(pts), 4))
                col[:, 1], col[:, 2] = 0.0, g.random()
                m.add(np.array(pts), np.array(nrm), RICE.uv('sheaf', uv[:, 0], uv[:, 1]), col, tri)
            for k in range((4, 3, 2, 2)[level]):
                b = a + k * math.pi / (4, 3, 2, 2)[level]
                cards(m, RICE, ['sheaf'], foot, [-math.sin(b), 0, math.cos(b)], axis, s, g, ('hull', 'quad', 'quad', 'quad')[level], wind=(0.0, 0.5), bend=bend)
            if level < 3:
                for k in range((2, 1, 1)[level]):
                    cards(m, RICE, ['sheaf_top'], foot + axis * (0.66 - 0.1 * k) * s, axis, [math.cos(k + a), 0, math.sin(k + a)], s * (1.05 + 0.1 * k), g, 'quad', -0.25 if level == 0 else 0.0, wind=(0.4, 0.5), bend=bend)
        out.append(finish(m, 0.85, lambda p: np.clip(0.35 + p[:, 1] / 0.75, 0, 1), floor=0.25, gamma=1.0, sway=0.02, flutter=0.1))
    return out, dict(height=0.85, clumps=[])
