"""The finished road as the land sees it: centreline, edges, walls and the limits they set for the ground beside them."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from grids import Grid, noise, smooth_max, smooth_min, smoothstep

# Where the ground begins behind a wall: this share of its height plus so many metres. A bank is uneven; this is its mean.
CREST = {'rockcut': (0.16, 0.9), 'bank': (0.38, 0.55), 'concretewall': (0.06, 0.4)}


class Road:
    def __init__(self, path: Path):
        d = json.loads(Path(path).read_text())
        self.s_min, self.s_max = d['sMin'], d['sMax']
        for key in ('x', 'y', 'z', 'heading', 'bank', 'halfLeft', 'halfRight', 'wallLeft', 'wallRight', 'curvature'):
            setattr(self, key, np.asarray(d[key], dtype=np.float64))
        self.s = self.s_min + np.arange(len(self.x)) * d['ds']
        self.shoulder = d['shoulder']
        self.barriers = d['barriers']
        self.right_x, self.right_z = np.cos(self.heading), -np.sin(self.heading)
        self.e_left = self.halfLeft + self.shoulder
        self.e_right = self.halfRight + self.shoulder
        t = np.tan(self.bank)
        self.edge_left = self.y - t * self.e_left
        self.edge_right = self.y + t * self.e_right
        # Where the road's own ground strip begins, metres behind the barrier face (see RoadGenerator.groundStrip).
        self.start_left = np.asarray(d['stripLeft'], np.float64) if 'stripLeft' in d else self._start(self.wallLeft, 'left')
        self.start_right = np.asarray(d['stripRight'], np.float64) if 'stripRight' in d else self._start(self.wallRight, 'right')
        # On which side the mountain rises at both ends: 1 left, -1 right, 0 neither.
        rises = [{'left': 1, 'right': -1}.get(z['uphill'], 0) for z in d['zones']]
        self.uphill = (rises[0], rises[-1])
        self.views = [(v['side'], v['from'], v['to'], v.get('open', 1.0), v.get('drop')) for v in d.get('views') or []]
        self.intro = [(tuple(a), tuple(b)) for shot in d.get('intro') or [] for a, b in zip(shot['eye'], shot['eye'][1:])]
        # Bridges: there the land passes under the road and the road asks nothing of it.
        self.bridges = [{'skew': 0.0, 'walls': False, 'deck': 0.0, 'wings': 6.0} | b for b in d.get('bridges') or []]
        self.over = self._over()
        self.allow([], [])

    def allow(self, cuts, drops) -> None:
        """Tangents of the steepest hillside behind a wall and of the steepest fall beyond a barrier, per station. The
        lists hold (side, from, to, degrees) where the rock stands steeper than ordinary ground."""
        for name, runs, usual in (('cut', cuts, SLOPE_MAX), ('drop', drops, DROP_MAX)):
            for side in ('left', 'right'):
                most = np.full(len(self.s), usual)
                for run_side, a, b, degrees in runs:
                    if run_side == side:
                        w = smoothstep(a - 30, a, self.s) * (1 - smoothstep(b, b + 30, self.s))
                        most = np.maximum(most, usual + (np.tan(np.radians(degrees)) - usual) * w)
                setattr(self, f'{name}_{side}', most)

    def _over(self) -> np.ndarray:
        """Metres from every station to the nearer end of the bridge it lies on, 0 on solid ground."""
        return np.maximum(self.opening(np.arange(len(self.s)), 0.0)[0], 0.0)

    def opening(self, k: np.ndarray, d) -> tuple[np.ndarray, np.ndarray]:
        """How many metres of road inside the opening of a bridge a point `d` metres beside station k lies, negative outside
        of it; and whether the ground stands upright at its ends (BridgeDef.walls)."""
        inside, upright = np.full(np.shape(k), -np.inf), np.zeros(np.shape(k), bool)
        for b in self.bridges:
            along = self.s[k] - b['skew'] * d
            q = np.minimum(along - b['from'], b['to'] - along)
            inside, upright = np.maximum(q, inside), np.where(q > inside, b['walls'], upright)
        return inside, upright

    def exact(self, s, d) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """World position (x, y, z) of road coordinates between the stations."""
        f = lambda a: np.interp(s, self.s, a)
        return f(self.x) + f(self.right_x) * d, f(self.y) + np.tan(f(self.bank)) * d, f(self.z) + f(self.right_z) * d

    def extended(self, radii: tuple[float, float], tail: int = 78) -> 'Road':
        """The road with a made-up continuation at both ends, so that the bench in the hillside does not just stop. It turns
        towards the mountain with the given radii."""
        out = object.__new__(Road)
        out.__dict__.update(self.__dict__)
        n = len(self.s)

        def grow(end: int, step: int, radius: float, turn: int):
            x, z, y, h = self.x[end], self.z[end], self.y[end], self.heading[end]
            grade = (self.y[end] - self.y[end - step * 8]) / 8
            rows = []
            for k in range(1, tail + 1):
                h += turn * step * (1.0 / radius) * min(1.0, k / 18)
                x += -np.sin(h) * step
                z += -np.cos(h) * step
                y += grade
                rows.append((x, z, y, h))
            return np.array(rows if step > 0 else rows[::-1])

        # Driving backwards the mountain lies on the other side: the same turn seen backwards.
        south, north = grow(0, -1, radii[0], self.uphill[0]), grow(n - 1, 1, radii[1], self.uphill[1])
        put = lambda a, first, last: np.concatenate([np.full(tail, first) if np.isscalar(first) else first, a, np.full(tail, last) if np.isscalar(last) else last])
        out.x = put(self.x, south[:, 0], north[:, 0])
        out.z = put(self.z, south[:, 1], north[:, 1])
        out.y = put(self.y, south[:, 2] - 0.12, north[:, 2] - 0.12)
        out.heading = put(self.heading, south[:, 3], north[:, 3])
        for key in ('bank', 'curvature'):
            setattr(out, key, put(getattr(self, key), 0.0, 0.0))
        for key in ('halfLeft', 'halfRight', 'wallLeft', 'wallRight', 'start_left', 'start_right', 'e_left', 'e_right',
                    'cut_left', 'cut_right', 'drop_left', 'drop_right'):
            v = getattr(self, key)
            setattr(out, key, put(v, float(v[0]), float(v[-1])))
        out.s = self.s_min - tail + np.arange(n + 2 * tail)
        out.s_min, out.s_max = out.s[0], out.s[-1]
        out.right_x, out.right_z = np.cos(out.heading), -np.sin(out.heading)
        t = np.tan(out.bank)
        out.edge_left = out.y - t * out.e_left
        out.edge_right = out.y + t * out.e_right
        out.real = (out.s >= self.s_min) & (out.s <= self.s_max)
        out.over = out._over()
        return out

    def _start(self, wall: np.ndarray, side: str) -> np.ndarray:
        """How far walls lean back, and how thick they are at the top: Barriers.crest in src/world/road/barriers.ts."""
        lean = wall * 0.1 + 0.3
        for b in self.barriers:
            if b['side'] == side and b['kind'] in CREST:
                per_metre, thick = CREST[b['kind']]
                lean = np.where((self.s >= b['from']) & (self.s < b['to']), wall * per_metre + thick, lean)
        return np.where(wall > 0.4, lean, 0.3)

    def index(self, s: float) -> int:
        return int(np.clip(round(s - self.s_min), 0, len(self.s) - 1))

    def at(self, s: float, d: float) -> tuple[float, float, float]:
        i = self.index(s)
        return (self.x[i] + self.right_x[i] * d, self.y[i] + np.tan(self.bank[i]) * d, self.z[i] + self.right_z[i] * d)

    def points(self, step: int = 2) -> np.ndarray:
        return np.stack([self.x, self.z, self.y], axis=1)[::step][self.over[::step] <= 0]

    def legs(self, grid: Grid, reach: float, piece: int = 60):
        """Road coordinates of the cells around each short piece of road.

        Yields (rows, columns, station index, signed offset d). Pieces are handled one by one, so that a cell between
        two legs of a hairpin is seen from both.
        """
        n = len(self.s)
        for a in range(0, n, piece):
            b = min(n, a + piece)
            # One more station on either side tells whether a cell really belongs to this piece.
            lo, hi = max(0, a - 1), min(n, b + 1)
            xs, zs = self.x[lo:hi], self.z[lo:hi]
            i0 = max(0, int(np.floor((xs.min() - reach - grid.x0) / grid.cell)))
            i1 = min(grid.nx, int(np.ceil((xs.max() + reach - grid.x0) / grid.cell)) + 1)
            j0 = max(0, int(np.floor((zs.min() - reach - grid.z0) / grid.cell)))
            j1 = min(grid.nz, int(np.ceil((zs.max() + reach - grid.z0) / grid.cell)) + 1)
            if i0 >= i1 or j0 >= j1:
                continue
            X, Z = np.meshgrid(grid.x[i0:i1], grid.z[j0:j1])
            q = (X[..., None] - xs) ** 2 + (Z[..., None] - zs) ** 2
            k = q.argmin(axis=-1)
            near = np.take_along_axis(q, k[..., None], -1)[..., 0]
            k = k + lo
            inside = (near < reach * reach) & (k >= a) & (k < b)
            if not inside.any():
                continue
            J, I = np.nonzero(inside)
            k = k[J, I]
            d = (X[J, I] - self.x[k]) * self.right_x[k] + (Z[J, I] - self.z[k]) * self.right_z[k]
            yield J + j0, I + i0, k, d

    def distance(self, grid: Grid, reach: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Distance to the centreline, nearest station index and signed offset; `reach` beyond that distance."""
        dist = np.full(grid.shape, reach, np.float32)
        station = np.full(grid.shape, -1, np.int32)
        offset = np.zeros(grid.shape, np.float32)
        for J, I, k, d in self.legs(grid, reach):
            r = np.hypot(grid.x[I] - self.x[k], grid.z[J] - self.z[k])
            better = r < dist[J, I]
            J, I, k, d, r = J[better], I[better], k[better], d[better], r[better]
            dist[J, I] = r
            station[J, I] = k
            offset[J, I] = d
        return dist, station, offset


def view_openness(road: Road, views, side: str) -> tuple[np.ndarray, np.ndarray]:
    """0..1 per station: how strictly the land on this side must stay below the driver's eyes; and the tangent of the angle
    below the horizon that has to stay free (0 where the view does not say)."""
    out, free = np.zeros(len(road.s)), np.zeros(len(road.s))
    for view_side, a, b, amount, *drop in views:
        if view_side != side:
            continue
        ramp = smoothstep(a - 25, a + 5, road.s) * (1 - smoothstep(b - 5, b + 25, road.s))
        out = np.maximum(out, amount * ramp)
        if drop and drop[0]:
            free = np.maximum(free, np.tan(np.radians(drop[0])) * ramp)
    return out, free


# The driver's eyes above the middle of the road.
EYE = 2.3


WALL, OPEN = 0, 1
SLOPE_MAX = np.tan(np.radians(58.0))
# Between upright abutments the grid opens this much too early, so that the step from one sample to the next lies behind the wall.
UPRIGHT = 2.6
DROP_MAX = np.tan(np.radians(38.0))


def side_values(road: Road, k: np.ndarray, d: np.ndarray):
    """Per cell: distance behind the barrier face, edge height, wall height, start of the strip."""
    left = d < 0
    pick = lambda a, b: np.where(left, a[k], b[k])
    o = np.abs(d) - pick(road.e_left, road.e_right)
    return o, pick(road.edge_left, road.edge_right), pick(road.wallLeft, road.wallRight), pick(road.start_left, road.start_right), left


def strip_height(edge, wall, start, o):
    """Height of the road's own ground strip before it bends to the terrain (RoadGenerator.groundStrip, `near`)."""
    is_wall = wall > 0.4
    q = np.maximum(0.0, o - start)
    return np.where(is_wall, edge + wall - 0.02 + 0.3 * q, edge - 0.05 - 0.03 * q)


def brief_limits(road: Road, k, d):
    """The limits of the brief: highest and lowest ground beside one leg, and whether a wall stands there."""
    o, edge, wall, _, left = side_values(road, k, d)
    is_wall = wall > 0.4
    q = np.maximum(0.0, o)
    cut, drop = np.where(left, road.cut_left[k], road.cut_right[k]), np.where(left, road.drop_left[k], road.drop_right[k])
    high_wall = edge + wall + cut * q
    low_wall = edge + wall - 0.45 - drop * np.maximum(0.0, q - 5.0)
    high_open = np.where(q <= 14.0, edge, edge + cut * (q - 14.0))
    low_open = edge - 0.35 - drop * q
    return o, np.where(is_wall, high_wall, high_open), np.where(is_wall, low_wall, low_open), is_wall


class Stack:
    """Legs of the road that lie above one another on one slope.

    A leg asks nothing of the ground behind another leg, else its cuts and fills would run through that one. Between two
    legs the ground may be as steep as it takes to get from the edge of the upper to the top of the wall of the lower one.
    """

    # Stations further apart than this belong to different legs.
    APART = 40

    def __init__(self, road: Road, grid: Grid, reach: float):
        self.road = road
        far, self.near, self.near_d = road.distance(grid, reach + 9.0)
        self.next = np.full(grid.shape, -1, np.int32)
        self.next_d = np.zeros(grid.shape, np.float32)
        best = np.full(grid.shape, np.inf, np.float32)
        for J, I, k, d in road.legs(grid, reach + 9.0):
            other = (np.abs(k - self.near[J, I]) >= self.APART) & ~self._behind(J, I, k, self.near, self.near_d) & (np.abs(d) < best[J, I])
            J, I, k, d = J[other], I[other], k[other], d[other]
            best[J, I], self.next[J, I], self.next_d[J, I] = np.abs(d), k, d
        # Tangent of the straight slope between the benches of the two legs a cell lies between.
        self.slope = np.zeros(grid.shape, np.float32)
        J, I = np.nonzero(self.next >= 0)
        y, r = zip(*(self._bench(k[J, I], d[J, I]) for k, d in ((self.near, self.near_d), (self.next, self.next_d))))
        self.slope[J, I] = np.abs(y[0] - y[1]) / np.maximum(r[0] + r[1], 4.0)

    def _behind(self, J, I, k, leg, leg_d) -> np.ndarray:
        """True where `leg` runs between the cells and the stations k."""
        road, n, d = self.road, leg[J, I], leg_d[J, I]
        side = (road.x[k] - road.x[n]) * road.right_x[n] + (road.z[k] - road.z[n]) * road.right_z[n]
        return (n >= 0) & (np.abs(k - n) >= self.APART) & (side * d < 0) & (np.abs(side) > 6.0)

    def _bench(self, k, d):
        """Height of the bench beside station k and how far behind it a cell lies."""
        o, edge, wall, start, _ = side_values(self.road, k, d)
        bench = np.where(wall > 0.4, start + 2.6, 1.6)
        return strip_height(edge, wall, start, bench), np.maximum(0.0, o - bench)

    def between(self, J, I, k, q, bench, at_bench, high, low, hard_high, hard_low):
        behind = self._behind(J, I, k, self.near, self.near_d) | self._behind(J, I, k, self.next, self.next_d)
        run = self.slope[J, I] * np.maximum(0.0, q - bench)
        high, low = np.maximum(high, at_bench + 1.02 * run), np.minimum(low, at_bench - 0.12 - 1.02 * run)
        hard_high, hard_low = np.maximum(hard_high, at_bench + 0.3 + 1.1 * run), np.minimum(hard_low, at_bench - 0.35 - 1.1 * run)
        none = lambda v, value: np.where(behind, value, v)
        return none(high, np.inf), none(low, -np.inf), none(hard_high, np.inf), none(hard_low, -np.inf)


class Beside:
    """What the road asks of the land around it, all legs combined. Infinite where it asks for nothing."""

    def __init__(self, road: Road, grid: Grid, views, reach: float, stacked: bool = True, fills: float = 90.0):
        self.road = road
        shape = grid.shape
        self.high = np.full(shape, np.inf, np.float32)
        self.view = np.full(shape, np.inf, np.float32)
        self.low = np.full(shape, -np.inf, np.float32)
        self.hard_high = np.full(shape, np.inf, np.float32)
        self.hard_low = np.full(shape, -np.inf, np.float32)
        self.behind = np.full(shape, np.inf, np.float32)
        self.profile = np.zeros(shape, np.float32)
        self.bench = np.full(shape, 4.0, np.float32)
        # 0 along the real road, rising to 1 at the far end of its made-up continuation: there the forest closes again.
        self.gone = np.zeros(shape, np.float32)
        # True under the bridges: no strip of the road's own ground there.
        self.open = np.zeros(shape, bool)
        # Tangent of what the ground beside the road holds where rock stands steeper than usual or legs lie close together.
        self.rock = None
        beyond = np.maximum(road.s[road.real][0] - road.s, road.s - road.s[road.real][-1]) / max(1, int((~road.real).sum()) // 2)
        beyond = smoothstep(0.18, 0.85, beyond)
        open_side, free_side = ({side: view_openness(road, views, side)[n] for side in ('left', 'right')} for n in (0, 1))
        sloping = any(v.any() for v in free_side.values())
        # Slopes beside the road vary a little from place to place, like real cuts and fills.
        wave = lambda phase: 0.5 * np.sin(road.s / 23.0 + phase) + 0.5 * np.sin(road.s / 61.0 + 2.1 * phase)
        vary = {'left': wave(0.4), 'right': wave(2.6)}
        self.stack = stack = Stack(road, grid, reach) if stacked else None
        steeper = (road.cut_left > SLOPE_MAX) | (road.cut_right > SLOPE_MAX) | (road.drop_left > DROP_MAX) | (road.drop_right > DROP_MAX)
        if steeper.any() or (stack and stack.slope.any()):
            self.rock = 1.12 * stack.slope if stack else np.zeros(shape, np.float32)
        for J, I, k, d in road.legs(grid, reach + 9.0):
            o, edge, wall, start, left = side_values(road, k, d)
            ok = o < reach
            J, I, k, d, o, edge, wall, start, left = (v[ok] for v in (J, I, k, d, o, edge, wall, start, left))
            is_wall = wall > 0.4
            q = np.maximum(0.0, o)
            v = np.where(left, vary['left'][k], vary['right'][k])
            near = strip_height(edge, wall, start, q)
            bench = np.where(is_wall, start + 2.6, 1.6)
            cut, drop = np.where(left, road.cut_left[k], road.cut_right[k]) / SLOPE_MAX, np.where(left, road.drop_left[k], road.drop_right[k]) / DROP_MAX
            steep = np.where(wall > 4.2, 1.26 + 0.2 * v, 1.0 + 0.16 * v) * cut
            at_bench = strip_height(edge, wall, start, np.minimum(q, bench))
            high = np.where(is_wall, at_bench + steep * np.maximum(0.0, q - bench),
                            np.where(q <= 14.0, at_bench - 0.05 * np.maximum(0.0, q - bench), at_bench - 0.6 + (1.0 + 0.2 * v) * cut * (q - 14.0)))
            # A fill ends where it meets the ravine: further out the limit bends down and lets go.
            loose = 0.004 * (90.0 / fills) ** 2 * np.maximum(0.0, q - fills) ** 2
            low = np.where(is_wall, strip_height(edge, wall, start, np.minimum(q, bench + 1.5)) - 0.2 - 0.62 * drop * np.maximum(0.0, q - bench - 1.5),
                           at_bench - 0.12 - (0.66 + 0.06 * v) * drop * np.clip(q - 1.3, 0.0, 30.0) - 0.775 * drop * np.maximum(0.0, q - 31.3)) - loose
            # Trees of 12 m must stay below a line that just clears the parapet.
            r = np.maximum(0.0, q - 1.5)
            wide = np.where(left, open_side['left'][k], open_side['right'][k])
            fall = edge - 0.1 - 0.2 * r - np.minimum(12.0, 0.27 * r)
            if sloping:
                # A line from the driver's eyes, as far down as the ground can fall at all; trees stand below it too.
                free = np.where(left, free_side['left'][k], free_side['right'][k])
                line = road.y[k] + EYE - free * np.abs(d) - np.minimum(12.0, 0.27 * r)
                fall = np.where(free > 0, np.minimum(fall, np.maximum(line, edge - 0.1 - 0.92 * DROP_MAX * drop * r)), fall)
            fade = 70.0 * smoothstep(0.62 * reach, reach, q)
            view = np.where(wide > 0.004, fall + 0.5 * (1.0 / np.maximum(wide, 0.004) - 1.0) * (2.0 + 0.55 * r) + fade, np.inf)
            _, hard_high, hard_low, _ = brief_limits(road, k, d)
            hard_low = hard_low - loose
            free = 160.0 * beyond[k] ** 2
            high, view, hard_high, low, hard_low = high + free, view + free, hard_high + free, low - free, hard_low - free
            if stack:
                high, low, hard_high, hard_low = stack.between(J, I, k, q, bench, at_bench, high, low, hard_high, hard_low)
            if road.bridges:
                # Under a bridge the ground stays clear of the deck. It falls away from the ends as steeply as the wings of an
                # abutment allow; between upright walls the road asks for nothing at all.
                t, upright = road.opening(k, d)
                t = np.where(upright, t + UPRIGHT, t)
                under, out = t > 0, np.maximum(0.0, q - 2.0)
                fall = np.where(upright, 1e3, 1.15 * np.maximum(t, 0.0))
                low, hard_low = np.where(under, low - fall, low), np.where(under, hard_low - fall, hard_low)
                clear = edge - 2.2 - np.where(upright, 0.0, np.minimum(0.8 * np.maximum(t, 0.0), 1.6)) + 0.9 * out
                high, hard_high = np.where(under, np.minimum(high, clear), high), np.where(under, np.minimum(hard_high, clear), hard_high)
                view = np.where(under, np.inf, view)
            f = lambda a: a.astype(np.float32)
            closer = o < self.behind[J, I]
            jc, ic = J[closer], I[closer]
            self.behind[jc, ic] = f(o[closer])
            self.profile[jc, ic] = f(near[closer])
            self.bench[jc, ic] = f(bench[closer])
            self.gone[jc, ic] = f(beyond[k][closer])
            if road.bridges:
                self.open[jc, ic] = under[closer]
            if self.rock is not None:
                face = np.where(is_wall, np.where(cut > 1, cut * SLOPE_MAX, 0.0), np.where(drop > 1, drop * DROP_MAX, 0.0)) * (q < 90)
                self.rock[jc, ic] = np.maximum(self.rock[jc, ic], f(1.05 * face[closer]))
            if road.bridges and upright.any():
                # The step at an abutment is held by its wall.
                face = np.where(upright & (np.abs(t) < 7.0) & (q < 14.0), 9.0, 0.0)
                self.rock = np.zeros(shape, np.float32) if self.rock is None else self.rock
                self.rock[jc, ic] = np.maximum(self.rock[jc, ic], f(face[closer]))
            np.minimum.at(self.high, (J, I), f(high))
            np.minimum.at(self.view, (J, I), f(view))
            np.maximum.at(self.low, (J, I), f(low))
            np.minimum.at(self.hard_high, (J, I), f(hard_high))
            np.maximum.at(self.hard_low, (J, I), f(hard_low))
        # Open slopes are cut into hollows and noses like the rest of the mountain, never one smooth ramp.
        r = np.where(np.isfinite(self.behind), np.maximum(0.0, self.behind - 3.0), 0.0)
        hollow = np.clip(0.45 + 0.6 * noise(grid, 52, 91) + 0.35 * noise(grid, 120, 93), 0.0, 1.7)
        self.view = self.view - (np.minimum(9.0, 0.13 * r) * hollow + np.minimum(1.6, 0.05 * r) * np.clip(noise(grid, 17, 92), 0.0, 1.5)).astype(np.float32)

    def limits(self, grid: Grid, k: np.ndarray, d: np.ndarray):
        """Highest and lowest ground `d` metres to the right of the stations k, whether a wall stands there, and where the
        limits of these stations count: not where another leg of the road is nearer."""
        o, high, low, is_wall = brief_limits(self.road, k, d)
        if not self.stack:
            return high, low, is_wall, np.ones(len(k), bool)
        I = np.clip(np.round((self.road.x[k] + self.road.right_x[k] * d - grid.x0) / grid.cell).astype(int), 0, grid.nx - 1)
        J = np.clip(np.round((self.road.z[k] + self.road.right_z[k] * d - grid.z0) / grid.cell).astype(int), 0, grid.nz - 1)
        _, edge, wall, start, _ = side_values(self.road, k, d)
        bench = np.where(is_wall, start + 2.6, 1.6)
        _, _, high, low = self.stack.between(J, I, k, np.maximum(0.0, o), bench, strip_height(edge, wall, start, bench), high, low, high, low)
        return high, low, is_wall, np.abs(self.stack.near[J, I] - k) < Stack.APART

    def strip(self) -> np.ndarray:
        """1 where the ground continues the road's own strip, right behind the barrier."""
        return (1.0 - smoothstep(self.bench - 0.6, self.bench + 2.2, self.behind)) * (1.0 - self.gone) * ~self.open

    def spare(self, amount: np.ndarray) -> None:
        """Lifts the view limit where a building stands on purpose (1 = no limit)."""
        self.view = np.where(amount > 0, self.view + 400.0 * amount, self.view)
        self.high = np.where(amount > 0, np.maximum(self.high, np.minimum(self.high + 400.0 * amount, self.hard_high)), self.high)

    def shape(self, h: np.ndarray, floor: np.ndarray, soft: float, spare: float = 0.0) -> np.ndarray:
        """Cut and fill. `soft` widens the rounding of the edges between cut, fill and untouched land.

        `spare` metres are kept free below the view limit further out: room for the relief that erosion still adds.
        """
        near = self.behind < np.inf
        big = 1e4
        k = 0.05 + soft * (smoothstep(4.0, 14.0, self.behind) + 1.6 * smoothstep(20.0, 80.0, self.behind))
        view = np.maximum(np.where(near, self.view - spare * smoothstep(12.0, 60.0, self.behind), big), floor + 4.0)
        view = np.where(np.isfinite(view), view, big)
        out = smooth_min(h, view, k + 2.0 * soft)
        out = smooth_max(out, np.where(near, self.low, -big), k)
        out = smooth_min(out, np.where(near, self.high, big), k)
        out = np.clip(out, np.where(near, self.hard_low + 0.02, -big), big)
        out = np.minimum(out, np.where(near, self.hard_high - 0.02, big))
        # Right behind the barrier only the nearest leg counts, and the land follows the road's own ground strip.
        return np.where(near, out + (self.profile - out) * self.strip(), h).astype(np.float32)
