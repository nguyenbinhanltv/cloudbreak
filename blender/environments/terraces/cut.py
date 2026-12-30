"""Divides every level into fields: along the slope by cross bunds, where a level is wide also by bunds that follow it.
Then deals out the crops."""
from __future__ import annotations

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

from fields import Grid, inside, level_index, smooth

STATES = ('gold', 'half', 'green', 'cut')
# A field may be this wide before it is divided by a bund without a step.
WIDEST = 12.5


class Fields:
    """`label` holds the number of the field for every square metre, 0 where there is none; the lists have one entry per field."""

    def __init__(self, place, lv, road, say=print):
        self.place, self.lv = place, lv
        self.g = f = lv.g.finer()
        x, z = f.mesh()
        self.x, self.z = x, z
        up = lambda a: self._double(a)
        self.level = up(lv.level)
        pinch = up(lv.pinch)
        room = up(lv.room)
        area = np.repeat(np.repeat(lv.area[:-1, :-1], 2, 0), 2, 1)
        k = level_index(self.level, pinch)
        on = room > 0
        key = np.where(on, area.astype(np.int32) * 1024 + k + 1, 0)
        part = self._parts(key)
        part = self._tidy(part, key, 14.0)
        key_of = self._most(key, part, part.max() + 1)
        say(f'cut: {part.max()} level pieces')
        self.along(part, up(lv.wide), say)
        self.key = np.where(self.label > 0, key_of[part], 0)
        self.finish(road, up(lv.beside.off), up(lv.beside.s), up(lv.beside.d), area, say)

    @staticmethod
    def _double(a):
        """Bilinear values at the middles of the quarters of each cell."""
        a = a.astype(np.float32)
        q = lambda b: np.stack([b[:-1] * 0.75 + b[1:] * 0.25, b[:-1] * 0.25 + b[1:] * 0.75], 1).reshape(-1, b.shape[1])
        return q(q(a).T).T

    @staticmethod
    def _most(key, lab, count):
        """The key that covers most of each piece. A scrap of another level that a field has swallowed does not lift it."""
        code, times = np.unique(lab.ravel().astype(np.int64) << 20 | key.ravel().astype(np.int64), return_counts=True)
        order = np.argsort(times, kind='stable')
        out = np.zeros(count, np.int64)
        out[code[order] >> 20] = code[order] & 0xFFFFF
        return out

    @staticmethod
    def _parts(key):
        """Connected pieces of equal key, numbered from 1."""
        n = key.size
        idx = np.arange(n).reshape(key.shape)
        same_r = (key[:, 1:] == key[:, :-1]) & (key[:, 1:] > 0)
        same_d = (key[1:] == key[:-1]) & (key[1:] > 0)
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        a = np.r_[idx[:, 1:][same_r], idx[1:][same_d]]
        b = np.r_[idx[:, :-1][same_r], idx[:-1][same_d]]
        _, lab = connected_components(coo_matrix((np.ones(len(a), np.int8), (a, b)), shape=(n, n)), directed=False)
        lab = np.where(key.ravel() > 0, lab + 1, 0)
        _, lab = np.unique(lab, return_inverse=True)
        lab = lab.reshape(key.shape)
        return lab if (key == 0).any() else lab + 1

    @staticmethod
    def _tidy(part, key, least):
        """Pieces under `least` square metres go to the neighbour they share the longest border with."""
        for _ in range(3):
            size = np.bincount(part.ravel())
            small = size < least
            small[0] = False
            if not small.any():
                break
            j, i = np.nonzero(small[part])
            pairs = []
            for dj, di in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                a, b = np.clip(j + dj, 0, part.shape[0] - 1), np.clip(i + di, 0, part.shape[1] - 1)
                q = part[a, b]
                m = q != part[j, i]
                pairs.append(np.c_[part[j, i][m], q[m]])
            pairs = np.vstack(pairs)
            code, count = np.unique(pairs[:, 0] * (len(size) + 1) + pairs[:, 1], return_counts=True)
            a, b = code // (len(size) + 1), code % (len(size) + 1)
            order = np.lexsort((count, a))
            goal = np.arange(len(size))
            goal[a[order]] = b[order]
            # Not in circles: a small one only goes to a big one or to a smaller number.
            ring = small & small[goal] & (goal > np.arange(len(size)))
            goal[ring] = np.nonzero(ring)[0]
            part = goal[part]
        used, inverse = np.unique(part, return_inverse=True)
        part = inverse.reshape(part.shape)
        return part if used[0] == 0 else part + 1

    def along(self, part, wide, say):
        """Cross bunds every 25 to 90 m, not in line with those above and below. Every square metre belongs to the piece of the
        outer edge that is nearest to it, so the bunds stand square to the edge."""
        f = self.g
        ny, nx = part.shape
        rng = np.random.default_rng(5)
        count = part.max()
        # The lower edge of a piece: its squares that touch a lower level or open ground.
        lower = np.zeros(part.shape, bool)
        level = np.where(part > 0, self.level, -99)
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            other, at = np.roll(part, step, axis), np.roll(level, step, axis)
            lower |= (other != part) & ((at < level - 0.02) | (other == 0))
        lower &= part > 0
        j, i = np.nonzero(lower)
        own = part[j, i]
        order = np.argsort(own, kind='stable')
        j, i, own = j[order], i[order], own[order]
        first = np.searchsorted(own, np.arange(count + 2))
        size = np.bincount(part.ravel(), minlength=count + 1)
        seeds, codes, total = [], [], 0
        self.strip = []
        for n in range(1, count + 1):
            q = slice(first[n], first[n + 1])
            pts = np.c_[i[q], j[q]].astype(np.float32)
            if len(pts) < 3:
                seeds.append(np.c_[pts if len(pts) else np.zeros((1, 2), np.float32), np.full(max(1, len(pts)), n * 4096.0)])
                codes.append(np.full(max(1, len(pts)), total))
                total += 1
                continue
            t = self._order(pts)
            length = t.max()
            depth = size[n] / max(length, 8)
            goal = np.clip(rng.lognormal(np.log(np.clip(26 + 4.2 * depth, 30, 66)), 0.28), 24, 90)
            pieces = max(1, int(round(length / goal)))
            if pieces > 1:
                cuts = np.sort((np.arange(1, pieces) + rng.uniform(-0.3, 0.3, pieces - 1) + 0.35 * (rng.random() - 0.5)) / pieces * length)
                own_piece = np.searchsorted(cuts, t)
            else:
                own_piece = np.zeros(len(t), int)
            seeds.append(np.c_[pts, np.full(len(pts), n * 4096.0)])
            codes.append(total + own_piece)
            total += pieces
        seeds, codes = np.vstack(seeds), np.concatenate(codes)
        J, I = np.nonzero(part)
        P = part[J, I]
        _, hit = cKDTree(seeds).query(np.c_[I, J, P * 4096.0].astype(np.float64), workers=3)
        label = np.zeros(part.shape, np.int64)
        label[J, I] = codes[hit] + 1
        # Wide ones: strips of equal area along the contour.
        lab = label[J, I]
        order = np.lexsort((self.level[J, I], lab))
        ls = lab[order]
        start = np.searchsorted(ls, np.arange(1, total + 2))
        area = np.diff(start)
        width = nd.mean(wide, label, np.arange(1, total + 1))
        edge = np.bincount(codes, minlength=total)
        width = np.minimum(width, 1.25 * area / np.maximum(edge, 6))
        strips = np.clip(np.ceil(width / WIDEST), 1, 8).astype(int)
        strips = np.where(area < 160, 1, strips)
        rank = np.arange(len(ls)) - start[ls - 1]
        sub = np.minimum(rank * strips[ls - 1] // np.maximum(area[ls - 1], 1), strips[ls - 1] - 1)
        base = np.r_[0, np.cumsum(strips)]
        new = np.empty(len(ls), np.int64)
        new[order] = base[ls - 1] + sub + 1
        label[J, I] = new
        label = self._parts(label)
        self.label = self._tidy(label, None, 30.0)
        say(f'cut: {self.label.max()} fields')

    @staticmethod
    def _order(pts):
        """Position along the edge for its squares, which come in no order: distance walked from one end."""
        tree = cKDTree(pts)
        n = len(pts)
        # The farthest end of the farthest end.
        from scipy.sparse.csgraph import dijkstra
        d = tree.sparse_distance_matrix(tree, 2.9, output_type='coo_matrix').tocsr()
        a = dijkstra(d, directed=False, indices=0)
        a = np.where(np.isfinite(a), a, -1)
        far = dijkstra(d, directed=False, indices=int(a.argmax()))
        lost = ~np.isfinite(far)
        if lost.any():
            top = far[~lost].max() + 3
            _, near = cKDTree(pts[~lost]).query(pts[lost])
            far[lost] = far[~lost][near]
        return far

    def finish(self, road, off, s, d, area, say):
        """Height, crop, rows and distance to the road of every field."""
        place, lv = self.place, self.lv
        lab = self.label
        n = lab.max()
        ids = np.arange(1, n + 1)
        self.count = n
        key = self._most(self.key, lab, n + 1)[1:].astype(int)
        self.area = key // 1024
        self.index = key % 1024 - 1
        self.y = np.array([lv.heights[a - 1][min(max(k, 0), len(lv.heights[a - 1]) - 1)] for a, k in zip(self.area, self.index)])
        self.step = np.array([place.AREAS[lv.names[a - 1]]['step'] for a in self.area])
        self.size = np.bincount(lab.ravel(), minlength=n + 1)[1:]
        self.cx = nd.mean(self.x, lab, ids)
        self.cz = nd.mean(self.z, lab, ids)
        self.off = nd.minimum(off, lab, ids)
        # Rows run along the field: its longer axis.
        dx, dz = self.x - np.r_[0, self.cx][lab], self.z - np.r_[0, self.cz][lab]
        xx, zz, xz = (nd.mean(v, lab, ids) for v in (dx * dx, dz * dz, dx * dz))
        self.rows = 0.5 * np.arctan2(2 * xz, xx - zz)

        rng = np.random.default_rng(23)
        state = np.zeros(n, np.int8)
        for a, name in enumerate(lv.names, 1):
            m = self.area == a
            shares = np.array(place.AREAS[name]['shares'], float)
            # Neighbours are often harvested on the same day: the choice drifts slowly over the slope.
            wave = np.sin(self.cx[m] / 37 + a) + np.sin(self.cz[m] / 29 + 2 * a) + rng.normal(0, 1.1, m.sum())
            rank = np.argsort(np.argsort(wave)) / max(1, m.sum())
            weight = np.cumsum(shares / shares.sum())
            order = np.array([3, 0, 1, 2])
            weight = np.cumsum(shares[order] / shares.sum())
            state[m] = order[np.minimum(np.searchsorted(weight, rank, side='right'), 3)]
        if getattr(place, 'HIGH_LATE', None):
            m = (self.area == lv.names.index(place.HIGH_LATE['area']) + 1) & (self.y > place.HIGH_LATE['above']) & (rng.random(n) < 0.7)
            state[m] = rng.choice([1, 1, 2], m.sum())
        g = self.area == (lv.names.index('G') + 1 if 'G' in lv.names else -1)
        state[g & (state == 1) & (self.cz > -1470)] = 0
        for kind, (px, pz), length, depth, name in place.PATCHES:
            m = self.area == lv.names.index(name) + 1
            # Along the contour at the middle of the patch.
            gz, gx = np.gradient(lv.land[self._near(pz, 1)][:, self._near(px, 0)])
            t = np.array([-gz.mean(), gx.mean()])
            t /= np.hypot(*t) + 1e-9
            u = (self.cx - px) * t[0] + (self.cz - pz) * t[1]
            v = (self.cx - px) * -t[1] + (self.cz - pz) * t[0]
            state[m & (np.abs(u) < length / 2) & (np.abs(v) < depth / 2 + 1.5)] = STATES.index(kind)
        fs, fd = (nd.mean(np.where(np.abs(a) < 9e5, a, 0), lab, ids) for a in (s, d))
        near = self.off < 90
        for kind, s0, s1, d0, d1 in place.BESIDE:
            state[near & (fs > s0) & (fs < s1) & (fd > d0) & (fd < d1)] = STATES.index(kind)
        self.state = state
        self.s, self.d = fs, fd
        self.shade = np.clip(rng.normal(0.5, 0.2, n), 0, 1)
        shares = np.bincount(state, weights=self.size, minlength=4) / self.size.sum()
        say('fields: ' + ', '.join(f'{name} {v:.0%}' for name, v in zip(STATES, shares)) + f'; median {np.median(self.size):.0f} m2, {self.size.sum() / 1e4:.0f} ha')

    def _near(self, v, axis):
        g = self.lv.g
        c = int(round((v - (g.z0 if axis else g.x0)) / g.cell))
        return slice(c - 5, c + 6)
