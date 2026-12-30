"""From smooth land to rice fields: where the levels lie, and which piece of a level is one field.

Everything rests on two smooth functions on the 2 m grid of the land, which the game reads as well:

    level(x, z)   the height of the smoothed land counted in steps: field k lies where level is between k and k + 1
    pinch(x, z)   0..1, moves the border between the fields 2m and 2m + 1 inside of their pair: 0.5 in the middle, 1 = the
                  upper field has shrunk to nothing and its bund has run into the next one. That is how fields end on a slope.
    room(x, z)    metres to the edge of the terraced ground, negative outside

Lines where these reach whole numbers are the bunds, so drawn steps and modelled steps agree to a hand's breadth."""
from __future__ import annotations

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree


def smooth(a, b, v):
    """0 at a, 1 at b; a may be the larger one."""
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Grid:
    """Samples at (x0 + i * cell, z0 + j * cell)."""
    def __init__(self, x0, z0, cell, nx, nz):
        self.x0, self.z0, self.cell, self.nx, self.nz = float(x0), float(z0), float(cell), int(nx), int(nz)

    def mesh(self):
        return np.meshgrid(self.x0 + self.cell * np.arange(self.nx, dtype=np.float32), self.z0 + self.cell * np.arange(self.nz, dtype=np.float32))

    def finer(self):
        """Middles of the quarters of every cell: 1 m samples of the same ground."""
        return Grid(self.x0 + self.cell / 4, self.z0 + self.cell / 4, self.cell / 2, self.nx * 2 - 2, self.nz * 2 - 2)

    def at(self, a, x, z, order=1):
        return nd.map_coordinates(a, [(np.asarray(z) - self.z0) / self.cell, (np.asarray(x) - self.x0) / self.cell], order=order, mode='nearest', prefilter=order > 1)


def noise(g: Grid, size: float, seed: int) -> np.ndarray:
    """Smooth noise with about one hill per `size` metres, deviation 1."""
    n = np.random.default_rng(seed).standard_normal((g.nz // 4 + 2, g.nx // 4 + 2)).astype(np.float32)
    n = nd.gaussian_filter(n, size / (4 * g.cell) * 0.42, mode='wrap')
    n /= n.std()
    z, x = np.mgrid[0:g.nz, 0:g.nx] / 4.0
    return nd.map_coordinates(n, [z, x], order=3, mode='wrap').astype(np.float32)


def inside(outline, x, z) -> np.ndarray:
    """Even-odd rule."""
    p = np.asarray(outline, float)
    q = np.roll(p, -1, axis=0)
    hit = np.zeros(x.shape, bool)
    for (ax, az), (bx, bz) in zip(p, q):
        if az == bz:
            continue
        m = (az > z) != (bz > z)
        hit ^= m & (x < (bx - ax) * (z - az) / (bz - az) + ax)
    return hit


def dense(line, step=1.0) -> np.ndarray:
    p = np.asarray(line, float)[:, :2]
    length = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.arange(0, length[-1] + step, step)
    return np.c_[np.interp(t, length, p[:, 0]), np.interp(t, length, p[:, 1])]


def signed(mask: np.ndarray, cell: float) -> np.ndarray:
    """Metres to the border of a mask, positive inside."""
    return ((nd.distance_transform_edt(mask) - nd.distance_transform_edt(~mask)) * cell).astype(np.float32)


class RoadSide:
    """Station, side and distance behind the face of the barrier for every sample near the road."""
    def __init__(self, road: dict, g: Grid, reach: float):
        pts = np.c_[road['x'], road['z']]
        x, z = g.mesh()
        dist, n = cKDTree(pts).query(np.c_[x.ravel(), z.ravel()], distance_upper_bound=reach)
        ok = np.isfinite(dist)
        n = np.where(ok, n, 0)
        h = np.asarray(road['heading'])[n]
        d = (x.ravel() - pts[n, 0]) * np.cos(h) - (z.ravel() - pts[n, 1]) * np.sin(h)
        half = np.where(d < 0, np.asarray(road['halfLeft'])[n], np.asarray(road['halfRight'])[n]) + road['shoulder']
        self.s = np.where(ok, road['sMin'] + n, 1e6).reshape(x.shape).astype(np.float32)
        self.d = np.where(ok, d, 1e6).reshape(x.shape).astype(np.float32)
        self.off = np.where(ok, dist - half, reach).reshape(x.shape).astype(np.float32)
        # Behind a wall or a bank the ground begins at its crest (terrain/road.py, CREST).
        deep = {'rockcut': (0.16, 0.9), 'bank': (0.38, 0.55), 'concretewall': (0.06, 0.4)}
        first = np.full((2, len(pts)), 2.5)
        for k, side in enumerate(('Left', 'Right')):
            wall, s = np.asarray(road['wall' + side]), road['sMin'] + np.arange(len(pts))
            crest = 0.1 * wall + 0.3
            for b in road['barriers']:
                if b['side'] == side.lower() and b['kind'] in deep:
                    a, c = deep[b['kind']]
                    crest = np.where((s >= b['from']) & (s < b['to']), a * wall + c, crest)
            first[k] = np.where(wall > 0.4, np.maximum(2.5, crest + 1.6), 2.5)
        # Where the first field may begin.
        self.first = np.where(d < 0, first[0][n], first[1][n]).reshape(x.shape).astype(np.float32)


class Levels:
    """The functions above and what else is known about every sample of the grid."""

    def __init__(self, place, g: Grid, height: np.ndarray, road: dict, say=print):
        self.g, self.place = g, place
        x, z = g.mesh()
        cell = g.cell
        names = list(place.AREAS)
        self.names = names
        beside = RoadSide(road, g, 400.0)
        self.beside = beside

        # ---- where the outlines allow fields
        area = np.zeros(x.shape, np.int8)
        for n, name in enumerate(names):
            area[inside(place.AREAS[name]['outline'], x, z) & (area == 0)] = n + 1
        # Two areas with different steps never touch: a path or a ditch runs between them.
        lo = nd.minimum_filter(np.where(area == 0, 99, area), 3)
        hi = nd.maximum_filter(area, 3)
        free = (area > 0) & ~((lo != hi) & (lo < 99))

        # ---- the land seen over 12 m, without what lies outside (cuttings, brook beds)
        room = signed(free, cell)
        room = nd.gaussian_filter(room, 2.2)
        near = np.full(x.shape, 1e3, np.float32)
        for half, gap, line in place.RIVERS.values():
            near = np.minimum(near, self._line(line, np.max(half)) - gap)
        for line in place.DITCHES.values():
            near = np.minimum(near, self._line(line) - 1.7)
        for hx, hz, r in place.HOUSES:
            near = np.minimum(near, np.hypot(x - hx, z - hz) - r)
        for hx, hz, r in place.ISLANDS:
            near = np.minimum(near, np.hypot(x - hx, z - hz) - r)
        # Outlines on a map are straight, the edge of old fields is not; beside the road it follows the road.
        wander = 2.6 * noise(g, 34, 3) + 1.2 * noise(g, 13, 4)
        ragged = room + wander * smooth(12, 40, beside.off) + 7.0 * noise(g, 85, 5) * smooth(40, 90, beside.off) + 6.0 * noise(g, 48, 6) * smooth(90, 160, beside.off)
        area = self._spread(area, ragged > -20)
        room = np.minimum(np.minimum(ragged, near + np.minimum(0.35 * wander, 0.2)), beside.off - beside.first)

        kept = np.minimum(smooth(-6, 2, room), 1.0) * np.where(beside.off > 1.5, 1, 0) + 1e-4
        blur = lambda a, s: nd.gaussian_filter(a * kept, s / cell) / nd.gaussian_filter(kept, s / cell)
        self.land = land = blur(height, 5.0).astype(np.float32)
        gz, gx = np.gradient(blur(height, 7.0), cell)
        slope = np.hypot(gx, gz)
        # Too steep for fields: shrub.
        steep = nd.gaussian_filter(slope, 5.0 / cell)
        limit = np.full(x.shape, 0.66, np.float32)
        # A place may let single areas climb steeper, on narrower fields.
        tight = np.ones(x.shape, np.float32)
        for n, name in enumerate(names):
            limit[area == n + 1] = place.AREAS[name].get('steepest', 0.66)
            tight[area == n + 1] = place.AREAS[name].get('narrow', 1.0)
        room = np.minimum(room, (limit - steep) * 60.0)

        # ---- levels
        step = np.ones(x.shape, np.float32)
        lowest = np.zeros(x.shape, np.float32)
        level = np.zeros(x.shape, np.float32)
        self.heights = []
        rng = np.random.default_rng(11)
        # Fields are not equally deep, and no two steps equally high.
        uneven = 0.34 * noise(g, 62, 21) + 0.20 * noise(g, 26, 22)
        edge = 0.5 * noise(g, 17, 23) + 0.22 * noise(g, 9, 24)
        for n, name in enumerate(names):
            a = place.AREAS[name]
            h, (low, high) = a['step'], a['levels']
            first, count = int(np.floor(low / h)), int(np.ceil((high - low) / h)) + 2
            y = h * (first + np.arange(-1, count + 1) + 0.0)
            y += h * np.clip(rng.normal(0, 0.09, len(y)), -0.16, 0.16)
            m = area == n + 1
            step[m] = h
            borders = (y[1:] + y[:-1]) / 2
            self.heights.append(y[1:].round(3))
            level[m] = np.interp(land[m] + edge[m] * slope[m] + uneven[m] * h * smooth(0.02, 0.12, slope[m]), borders, np.arange(len(borders)))
            off = np.minimum(land - (low - h * 0.45), (high + h * 0.45) - land) / np.maximum(slope, 0.03)
            room = np.where(m, np.minimum(room, off), room)
        room = np.where(area == 0, np.minimum(room, -2.0), room)
        # On the way along the slope every few fields end somewhere else.
        ends = np.random.default_rng(12).uniform(-1, 1, 400)
        room = np.minimum(room, room + 5.5 * np.interp(level * 0.62 + area * 37.0, np.arange(400), ends) * smooth(30, 70, beside.off) * smooth(20, 6, room))
        # Holes and scraps.
        on = room > 0
        on &= nd.binary_opening(on, iterations=1)
        lab, count = nd.label(on)
        size = np.bincount(lab.ravel()) * cell ** 2
        on &= size[lab] > 260
        lab, count = nd.label(~on)
        size = np.bincount(lab.ravel()) * cell ** 2
        fill = ~on & (size[lab] < 40) & (near > 0) & (beside.off > beside.first)
        on |= fill
        clean = signed(on, cell)
        room = np.where(on, np.where(room > 0, room, np.minimum(clean, 2.0)), np.minimum(room, np.minimum(clean, -0.2)))
        room = np.clip(nd.gaussian_filter(np.clip(room, -9, 9), 0.55), -8, 7.9)
        room = np.where(beside.off < 9, np.minimum(room, beside.off - beside.first), room)
        self.room, self.area, self.step, self.level = room.astype(np.float32), area, step, level
        self.slope = slope

        # ---- where a bund runs into the next one: where fields would be narrower than 2.5 m, and now and then anywhere,
        # more rarely where the face of a double step would be higher than a man, and not beside the road
        gz, gx = np.gradient(nd.gaussian_filter(level, 2.0), cell)
        wide = 1.0 / np.maximum(np.hypot(gx, gz), 1e-3)
        self.wide = wide.astype(np.float32)
        side = np.where(noise(g, 120, 31) > 0, 1.0, -1.0)
        side = np.clip(nd.gaussian_filter(side, 1.5) * 1.6, -1, 1)
        chance = noise(g, 46, 32) + 0.35 * noise(g, 20, 33)
        pinched = np.maximum(smooth(3.4, 2.5, wide / tight), smooth(0, 0.7, np.abs(chance) - np.interp(step, [1.4, 2.1], [1.05, 1.4])) * smooth(26, 14, wide) * smooth(30, 70, beside.off))
        self.pinch = np.clip(0.5 + 0.5 * pinched * side + 0.05 * noise(g, 28, 34) * (1 - pinched), 0, 1).astype(np.float32)
        # A field never ends in a blade: the last metre and a half goes to its neighbour.
        self.pinch[(1 - self.pinch) * 2 * wide < 1.7] = 1.0
        self.pinch[self.pinch * 2 * wide < 1.7] = 0.0
        say(f'levels: {(self.room > 0).sum() * cell * cell / 1e4:.0f} ha')

    def _line(self, line, half=0.0):
        """Metres to a line, or to a band of `half` its width."""
        p = dense(line, 2.0)
        x, z = self.g.mesh()
        return (cKDTree(p).query(np.c_[x.ravel(), z.ravel()], distance_upper_bound=60)[0].clip(0, 60) - half).reshape(x.shape).astype(np.float32)

    @staticmethod
    def _spread(area, where):
        """Every sample gets the area of its nearest neighbour that has one."""
        _, (j, i) = nd.distance_transform_edt(area == 0, return_indices=True)
        return np.where(where, area[j, i], area)


def level_index(level, pinch):
    """Which field of the staircase: whole numbers, two to a pair."""
    pair = np.floor(level / 2)
    return (pair * 2 + (level / 2 - pair >= pinch)).astype(np.int32)
