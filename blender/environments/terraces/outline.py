"""The borders between fields as lines that both neighbours share, so that nothing can gape between them.

A line runs from one place where three grounds meet to the next. It knows the field on its left and on its right (0 = open
ground). Bunds that follow the slope lie exactly on the whole numbers of the level function, edges on the zero of `room`."""
from __future__ import annotations

import numpy as np

EAST, SOUTH, WEST, NORTH = range(4)


class Lines:
    def __init__(self, lv, fields, say=print, reach=1e9):
        self.lv, self.f = lv, fields
        lab = np.pad(np.where(np.r_[1e9, fields.off][fields.label] < reach, fields.label, 0), 1)
        # Unit edges between squares that belong to different fields, from corner to corner.
        jh, ih = np.nonzero(lab[1:, 1:-1] != lab[:-1, 1:-1])
        jv, iv = np.nonzero(lab[1:-1, 1:] != lab[1:-1, :-1])
        w = lab.shape[1] - 1
        a = np.r_[jh * w + ih, jv * w + iv]
        b = np.r_[jh * w + ih + 1, (jv + 1) * w + iv]
        # Seen along the edge (east, south): what lies on its left and on its right.
        left = np.r_[lab[jh, ih + 1], lab[jv + 1, iv + 1]]
        right = np.r_[lab[jh + 1, ih + 1], lab[jv + 1, iv]]
        corners, back = np.unique(np.r_[a, b], return_inverse=True)
        a, b = back[:len(a)], back[len(a):]
        n = len(corners)
        g = fields.g
        # Corners lie between the squares.
        self.p = np.c_[g.x0 - g.cell / 2 + (corners % w) * g.cell, g.z0 - g.cell / 2 + (corners // w) * g.cell].astype(np.float64)
        self._place(a, b, left, right, n)
        self._trace(a, b, left, right, n)
        say(f'lines: {len(self.lines)} with {sum(len(q) for q in self.lines)} points, {self.length / 1000:.0f} km')

    # ---- where the corners belong

    def _place(self, a, b, left, right, n):
        f, lv, p = self.f, self.lv, self.p
        index = np.r_[-1, f.index]
        area = np.r_[0, f.area]
        inner = (left > 0) & (right > 0)
        hi = np.maximum(index[left], index[right])
        step = inner & (index[left] != index[right]) & (area[left] == area[right])
        edge = ~inner
        contour = np.zeros(n, bool)
        want = np.zeros(n)
        for v in (a, b):
            contour[v[step]] = True
            want[v[step]] = hi[step]
        border = np.zeros(n, bool)
        for v in (a, b):
            border[v[edge]] = True
        g = lv.g
        level = lambda q: g.at(lv.level, q[:, 0], q[:, 1])
        pinch = lambda q: g.at(lv.pinch, q[:, 0], q[:, 1])
        room = lambda q: g.at(lv.room, q[:, 0], q[:, 1])
        odd = want % 2 == 1
        rise = lambda q: level(q) - np.where(odd, want - 1 + 2 * pinch(q), want)
        start = p.copy()

        def towards(value, which):
            for _ in range(4):
                q = p[which]
                h = 0.6
                v = value(p)[which]
                gx = (value(p + [h, 0]) - value(p - [h, 0]))[which] / (2 * h)
                gz = (value(p + [0, h]) - value(p - [0, h]))[which] / (2 * h)
                k = np.clip(v / np.maximum(gx * gx + gz * gz, 1e-6), -40, 40)
                move = -np.c_[gx, gz] * k[:, None]
                far = np.hypot(*move.T)
                p[which] = q + move * np.minimum(1, 0.5 / np.maximum(far, 1e-9))[:, None]
                off = p[which] - start[which]
                far = np.hypot(*off.T)
                p[which] = start[which] + off * np.minimum(1, 1.1 / np.maximum(far, 1e-9))[:, None]
        both = contour & border
        for _ in range(2):
            towards(room, border)
            towards(rise, contour)
        towards(room, both)
        towards(rise, both)

        # Steps and edges are ironed a little along themselves, bunds between them as much as they like.
        firm = contour | border
        for rounds, use, free in ((3, step | edge, firm), (14, np.ones(len(a), bool), ~firm)):
            ea, eb = a[use], b[use]
            count = np.bincount(np.r_[ea, eb], minlength=n)
            move = free & ((count == 2) | ~firm)
            for _ in range(rounds):
                total = np.zeros_like(p)
                for c in (0, 1):
                    total[:, c] = np.bincount(np.r_[ea, eb], weights=np.r_[p[eb, c], p[ea, c]], minlength=n)
                mean = total / np.maximum(count, 1)[:, None]
                p[move] = 0.5 * p[move] + 0.5 * mean[move]

    # ---- from edges to lines

    def _trace(self, a, b, left, right, n):
        m = len(a)
        degree = np.bincount(np.r_[a, b], minlength=n)
        ends = np.r_[a, b]
        order = np.argsort(ends, kind='stable')
        first = np.searchsorted(ends[order], np.arange(n + 1)).tolist()
        half = order.tolist()   # half edge e < m leaves a[e], e >= m leaves b[e - m]
        A, B = a.tolist(), b.tolist()
        used = bytearray(m)
        node = degree != 2
        off = np.r_[1e9, self.f.off]
        lines, sides = [], []
        P = self.p
        self.length = 0.0

        def walk(h):
            e = h % m
            used[e] = 1
            ahead = h < m
            v0, v = (A[e], B[e]) if ahead else (B[e], A[e])
            path = [v0, v]
            l, r = (left[e], right[e]) if ahead else (right[e], left[e])
            while not node[v] and v != v0:
                nxt = -1
                for q in half[first[v]:first[v + 1]]:
                    if not used[q % m]:
                        nxt = q
                        break
                if nxt < 0:
                    break
                e = nxt % m
                used[e] = 1
                v = B[e] if nxt < m else A[e]
                path.append(v)
            return path, int(l), int(r)

        starts = [h for v in np.nonzero(node)[0].tolist() for h in half[first[v]:first[v + 1]]]
        for h in starts:
            if not used[h % m]:
                path, l, r = walk(h)
                lines.append(path)
                sides.append((l, r))
        for e in range(m):
            if not used[e]:
                path, l, r = walk(e)
                lines.append(path)
                sides.append((l, r))
        self.sides = np.array(sides, int).reshape(-1, 2)
        self.lines, self.nodes = [], []
        for path, (l, r) in zip(lines, sides):
            q = P[path]
            self.length += float(np.hypot(*np.diff(q, axis=0).T).sum())
            near = min(off[l], off[r])
            slack, longest = (0.05, 5.0) if near < 45 else (0.10, 9.0) if near < 110 else (0.22, 18.0)
            self.lines.append(q[simplify(q, slack, longest)])
            self.nodes.append((path[0], path[-1]))


def simplify(p: np.ndarray, slack: float, longest: float) -> np.ndarray:
    """Points that are needed to stay within `slack` metres of the line (Douglas-Peucker), none farther apart than `longest`."""
    n = len(p)
    keep = np.zeros(n, bool)
    keep[[0, -1]] = True
    todo = [(0, n - 1)]
    if np.hypot(*(p[0] - p[-1])) < 1e-6 and n > 3:
        # A closed ring: two more fixed points.
        third = n // 3
        keep[[third, 2 * third]] = True
        todo = [(0, third), (third, 2 * third), (2 * third, n - 1)]
    while todo:
        i, j = todo.pop()
        if j - i < 2:
            continue
        a, d = p[i], p[j] - p[i]
        length = np.hypot(*d)
        q = p[i + 1:j] - a
        off = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / length if length > 1e-6 else np.hypot(*q.T)
        k = int(off.argmax())
        if off[k] > slack:
            k += i + 1
        elif length > longest:
            k = (i + j) // 2
        else:
            continue
        keep[k] = True
        todo += [(i, k), (k, j)]
    return np.nonzero(keep)[0]
