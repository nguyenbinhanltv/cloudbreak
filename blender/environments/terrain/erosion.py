"""Rivers and landslides.

An implicit stream-power solver (Braun & Willett 2013) written for numpy: instead of walking the drainage tree, every
quantity that travels along it (area, the affine update of heights) is composed by pointer doubling, so a step costs
about log2(longest river) array operations. Hollows drain over their lowest pass (minimum spanning tree of basins).

The model does not live on the grid points themselves but on points scattered at random inside the grid cells. Water and
rubble therefore see no preferred directions, and none of the eight-direction artefacts of grid models appear.

A gentle pull towards a smoothed target keeps the designed ridges while the rivers cut their own valleys.
"""
from __future__ import annotations

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import breadth_first_order, minimum_spanning_tree

from grids import Grid, gauss

DIRS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def _shift(a: np.ndarray, dj: int, di: int, fill: float) -> np.ndarray:
    """Array whose element [j, i] is a[j + dj, i + di]."""
    out = np.full_like(a, fill)
    nz, nx = a.shape
    out[max(0, -dj):nz - max(0, dj), max(0, -di):nx - max(0, di)] = a[max(0, dj):nz - max(0, -dj), max(0, di):nx - max(0, -di)]
    return out


class Scatter:
    """One random point per grid cell, with its eight neighbours and the way back to the regular grid."""

    def __init__(self, shape: tuple[int, int], cell: float, seed: int, amount: float = 0.43):
        rng = np.random.default_rng(seed)
        self.shape, self.cell = shape, cell
        self.u = (rng.random(shape, dtype=np.float32) * 2 - 1) * amount
        self.v = (rng.random(shape, dtype=np.float32) * 2 - 1) * amount
        for a in (self.u, self.v):
            a[0, :] = a[-1, :] = a[:, 0] = a[:, -1] = 0
        self.length = [cell * np.hypot(_shift(self.u, dj, di, 0.0) + di - self.u, _shift(self.v, dj, di, 0.0) + dj - self.v) for dj, di in DIRS]
        # Weighted plane fit around every grid point.
        self.near = []
        m = np.zeros((6,) + shape, np.float32)
        for dj, di in [(0, 0)] + DIRS:
            x = _shift(self.u, dj, di, 0.0) + di
            y = _shift(self.v, dj, di, 0.0) + dj
            w = np.exp(-(x * x + y * y) / 0.62)
            self.near.append((dj, di, x, y, w))
            for k, q in enumerate((1.0, x, y, x * x, x * y, y * y)):
                m[k] += w * q
        s0, sx, sy, sxx, sxy, syy = m
        det = s0 * (sxx * syy - sxy * sxy) - sx * (sx * syy - sxy * sy) + sy * (sx * sxy - sxx * sy)
        self.solve = ((sxx * syy - sxy * sxy) / det, -(sx * syy - sxy * sy) / det, (sx * sxy - sxx * sy) / det)

    def scatter(self, a: np.ndarray) -> np.ndarray:
        nz, nx = self.shape
        I, J = np.meshgrid(np.arange(nx, dtype=np.float32), np.arange(nz, dtype=np.float32))
        return Grid(0, 0, 1, nx, nz).sample(a, I + self.u, J + self.v).astype(np.float32)

    def gather(self, a: np.ndarray) -> np.ndarray:
        """Values at the regular grid points."""
        b0 = np.zeros(self.shape, np.float32)
        b1 = np.zeros(self.shape, np.float32)
        b2 = np.zeros(self.shape, np.float32)
        p = np.pad(a, 1, mode='edge')
        nz, nx = self.shape
        for dj, di, x, y, w in self.near:
            q = w * p[1 + dj:1 + dj + nz, 1 + di:1 + di + nx]
            b0 += q
            b1 += q * x
            b2 += q * y
        c0, c1, c2 = self.solve
        out = c0 * b0 + c1 * b1 + c2 * b2
        out[0, :], out[-1, :], out[:, 0], out[:, -1] = a[0, :], a[-1, :], a[:, 0], a[:, -1]
        return out


class Rivers:
    """Drainage of scattered heights."""

    def __init__(self, points: Scatter, outlets: np.ndarray):
        self.points = points
        self.shape, self.cell = points.shape, points.cell
        self.n = self.shape[0] * self.shape[1]
        border = np.zeros(self.shape, bool)
        border[0, :] = border[-1, :] = border[:, 0] = border[:, -1] = True
        self.outlets = (outlets | border).ravel()
        self.index = np.arange(self.n, dtype=np.int64)

    def route(self, h: np.ndarray) -> None:
        nz, nx = self.shape
        best = np.zeros(self.shape, np.float32)
        dist = np.full(self.shape, self.cell, np.float32)
        step = np.zeros(self.shape, np.int32)
        for k, (dj, di) in enumerate(DIRS):
            s = (h - _shift(h, dj, di, np.inf)) / self.points.length[k]
            better = s > best
            np.copyto(best, s, where=better)
            np.copyto(dist, self.points.length[k], where=better)
            np.copyto(step, np.int32(dj * nx + di), where=better)
        rec = self.index + step.ravel()
        dist = dist.ravel()
        rec[self.outlets] = self.index[self.outlets]
        root = rec == self.index
        inner = root & ~self.outlets
        if inner.any():
            self._drain(h.ravel(), rec, dist, inner)
        self.rec, self.dist = rec, dist
        self.root = rec == self.index
        # Longest path, to know how many doublings are needed.
        self.levels = 1
        jump = rec
        while self.levels <= 18:
            nxt = jump[jump]
            if np.array_equal(nxt, jump):
                break
            jump = nxt
            self.levels += 1

    def _drain(self, h: np.ndarray, rec: np.ndarray, dist: np.ndarray, inner: np.ndarray) -> None:
        """Sends the water of every hollow over its lowest pass."""
        nz, nx = self.shape
        label = rec
        while True:
            nxt = label[label]
            if np.array_equal(nxt, label):
                break
            label = nxt
        ids = np.full(self.n, -1, np.int64)
        hollows = np.flatnonzero(inner)
        ids[hollows] = np.arange(1, len(hollows) + 1)
        ids[self.outlets & (rec == self.index)] = 0
        basin = ids[label].reshape(nz, nx)
        H = h.reshape(nz, nx)
        idx = self.index.reshape(nz, nx)
        a, b, p, q, w = [], [], [], [], []
        for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1)):
            i0, i1 = max(0, -di), nx - max(0, di)
            A = basin[:nz - dj, i0:i1]
            B = basin[dj:, i0 + di:i1 + di]
            m = A != B
            if not m.any():
                continue
            a.append(A[m]); b.append(B[m])
            p.append(idx[:nz - dj, i0:i1][m]); q.append(idx[dj:, i0 + di:i1 + di][m])
            w.append(np.maximum(H[:nz - dj, i0:i1][m], H[dj:, i0 + di:i1 + di][m]))
        a, b, p, q, w = (np.concatenate(v) for v in (a, b, p, q, w))
        swap = a > b
        a, b = np.where(swap, b, a), np.where(swap, a, b)
        p, q = np.where(swap, q, p), np.where(swap, p, q)
        count = len(hollows) + 1
        key = a * count + b
        order = np.lexsort((w, key))
        key = key[order]
        first = np.concatenate([[True], key[1:] != key[:-1]])
        pick = order[first]
        a, b, p, q, w = a[pick], b[pick], p[pick], q[pick], w[pick]
        weight = w - w.min() + 1.0
        tree = minimum_spanning_tree(coo_matrix((weight, (a, b)), shape=(count, count)).tocsr())
        _, before = breadth_first_order(tree, 0, directed=False, return_predecessors=True)
        sel = np.arange(1, count)
        parent = before[1:]
        ok = parent >= 0
        sel, parent = sel[ok], parent[ok]
        lo, hi = np.minimum(sel, parent), np.maximum(sel, parent)
        at = np.searchsorted(a * count + b, lo * count + hi)
        target = np.where(sel == lo, q[at], p[at])
        start = hollows[sel - 1]
        rec[start] = target
        dist[start] = self.cell * np.maximum(1.0, np.hypot(start // nx - target // nx, start % nx - target % nx))

    def accumulate(self, source: np.ndarray) -> np.ndarray:
        """Everything that flows through each cell, its own share included."""
        total = np.append(source.ravel().astype(np.float64), 0.0)
        jump = np.append(np.where(self.root, self.n, self.rec), self.n)
        for _ in range(self.levels + 1):
            if not (jump[:-1] < self.n).any():
                break
            total[-1] = 0.0
            total += np.bincount(jump, weights=total, minlength=self.n + 1)
            jump = jump[jump]
        return total[:-1].reshape(self.shape).astype(np.float32)

    def incise(self, h: np.ndarray, f: np.ndarray) -> np.ndarray:
        """Implicit linear stream power: h_i = (h_i + f_i h_receiver) / (1 + f_i), solved exactly along every river."""
        f = f.ravel()
        a = (h.ravel() / (1.0 + f)).astype(np.float32)
        b = (f / (1.0 + f)).astype(np.float32)
        a[self.root] = h.ravel()[self.root]
        b[self.root] = 0.0
        jump = self.rec
        for _ in range(self.levels + 1):
            a = a + b * a[jump]
            b = b * b[jump]
            jump = jump[jump]
        return a.reshape(self.shape)


def relax_slopes(h: np.ndarray, hold: np.ndarray, points: Scatter, fixed: np.ndarray, rounds: int) -> np.ndarray:
    """Landslides: no point may stand higher above a neighbour than the ground there can hold (tangent)."""
    for _ in range(rounds):
        limit = np.full_like(h, np.inf)
        for k, (dj, di) in enumerate(DIRS):
            np.minimum(limit, _shift(h, dj, di, np.inf) + hold * points.length[k], out=limit)
        h = np.where(fixed, h, np.minimum(h, limit))
    return h


def spread(a: np.ndarray, cell: float, hold: np.ndarray, rounds: int = 60) -> np.ndarray:
    """Raises every cell to the highest cone (slope `hold`) that stands on any other cell; sixteen directions."""
    steps = [(0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1)]
    drop = [(hold * cell * float(np.hypot(*s))).astype(np.float32) for s in steps]
    a = a.astype(np.float32)
    for _ in range(rounds):
        most = 0.0
        for (dj, di), fall in zip(steps, drop):
            p = (slice(0, -dj or None), slice(max(0, -di), -di if di > 0 else None))
            q = (slice(dj, None), slice(max(0, di), di if di < 0 else None))
            for low, high in ((p, q), (q, p)):
                lift = np.maximum(0, a[high] - fall[low] - a[low])
                most = max(most, float(lift.max()))
                a[low] += lift
        if most < 0.05:
            break
    return a


def settle(h: np.ndarray, cell: float, hold: np.ndarray, fixed: np.ndarray) -> np.ndarray:
    """Fills the foot of every mountain side that is steeper than its ground can hold, as landslides do in time.

    Summits and ridges stay; valleys cut too deep below them are filled. Towards the plains and the shore, which are
    `fixed`, the filling runs out at the same slope instead of ending in a cliff.
    """
    full = spread(np.where(fixed, -1e4, h), cell, hold)
    cap = -spread(np.where(fixed, -h, -1e4), cell, hold)
    return np.where(fixed, h, np.maximum(h, np.minimum(full, cap))).astype(np.float32)


def slump(h: np.ndarray, cell: float, hold: np.ndarray, keep: np.ndarray) -> np.ndarray:
    """The opposite: lowers what stands too steeply above its surroundings, except where `keep` is set."""
    lowest = -spread(-h, cell, np.where(keep, 50.0, hold))
    return np.where(keep, h, np.minimum(h, lowest)).astype(np.float32)


def evolve(h, cell, fixed, *, steps, cut, target, pull, sigma, hold, soft=0.0, m=0.45, head=0.0, inflow=None, seed=1, rounds=2,
           anchor=None, floor=None):
    """Runs the landscape model and returns heights and drainage area on the grid, and the drainage itself.

    cut     erodibility times time step for a cell that drains one square metre (number or array)
    pull    fraction per step by which the blurred surface returns to the blurred target
    hold    tangent of the steepest slope (array)
    head    area in square metres below which water does not cut a channel: sets the length of the hillslopes
    soft    hillslope diffusion per step, in cell^2 (0..0.2; number or array)
    anchor  optional 0..1 array: fraction per step by which single cells return to the target
    floor   optional lowest height a river may reach: the level of the plain it runs out on
    """
    points = Scatter(h.shape, cell, seed)
    rivers = Rivers(points, fixed)
    source = np.full(h.shape, cell * cell, np.float32)
    if inflow is not None:
        source = source + inflow
    goal = gauss(target, sigma / cell)
    h, target = points.scatter(h), points.scatter(target)
    area = None
    for _ in range(steps):
        h = np.where(fixed, h, h + pull * (goal - gauss(h, sigma / cell)))
        if anchor is not None:
            h += np.where(fixed, 0, anchor * (target - h))
        rivers.route(h)
        area = rivers.accumulate(source)
        f = cut * np.maximum(0, np.power(area, m) - head ** m) / rivers.dist.reshape(h.shape)
        h = np.where(fixed, h, rivers.incise(h, f))
        if floor is not None:
            h = np.where(fixed, h, np.maximum(h, floor))
        h = relax_slopes(h, hold, points, fixed, rounds)
        if np.any(soft > 0):
            p = np.pad(h, 1, mode='edge')
            lap = p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] - 4 * h
            h = np.where(fixed, h, h + soft * lap)
    return points.gather(h), area, rivers
