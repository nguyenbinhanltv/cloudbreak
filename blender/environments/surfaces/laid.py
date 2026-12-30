"""Stones of a mortared wall that push each other into place, on a periodic tile (the way stonewall.py lays its own)."""
import numpy as np

from lib import *

P = 4.0


class Course:
    def __init__(self, size, pos, a, b, lean, theta, wob):
        self.size, self.pos, self.a, self.b, self.lean, self.theta, self.wob = size, pos, a, b, lean, theta, wob

    def gauge(self, n, du=0.0, dv=0.0, k=9):
        """Smallest and second smallest polygon norm at each texel (1 = rim of the stone), and who owns the smallest."""
        size, pos = self.size, self.pos
        u, v = grid(n, size)
        u, v = u + du, v + dv
        _, near = nearest(pos, size, n, k, du if np.ndim(du) else None, dv if np.ndim(dv) else None)
        ca, sa = np.cos(self.lean).astype(F), np.sin(self.lean).astype(F)
        ct, st = np.cos(self.theta), np.sin(self.theta)
        support = 1 / ((np.abs(ct) / self.a[:, None]) ** P + (np.abs(st) / self.b[:, None]) ** P) ** (1 / P) * self.wob
        nx, ny = (ct / support).astype(F), (st / support).astype(F)
        g1, g2 = np.full((n, n), 1e9, F), np.full((n, n), 1e9, F)
        who = np.zeros((n, n), np.int32)
        for j in range(k):
            c = near[..., j]
            x = wrapped(u - pos[c, 0].astype(F), size)
            y = wrapped(v - pos[c, 1].astype(F), size)
            lx, ly = x * ca[c] + y * sa[c], -x * sa[c] + y * ca[c]
            g = np.full((n, n), -1e9, F)
            for s in range(self.theta.shape[1]):
                np.maximum(g, lx * nx[c, s] + ly * ny[c, s], out=g)
            closer = g < g1
            g2 = np.where(closer, g1, np.minimum(g2, g))
            who = np.where(closer, c, who)
            g1 = np.where(closer, g, g1)
        return g1, g2, who


def lay(rng, size, radii, sides=8, wide=(1.05, 0.55), limits=(0.03, 0.27, 0.028, 0.2), rounds=26, grid_n=320):
    """`radii` as in scatter(); `wide` = least width to height and its random share; `limits` = half width and half height, min and max."""
    pos, r = scatter(rng, size, radii, spacing=0.86, rounds=40)
    count = len(pos)
    ratio = wide[0] + wide[1] * rng.random(count)
    theta = 2 * np.pi * (np.arange(sides) + 0.5 + (rng.random((count, sides)) - 0.5) * 0.9) / sides
    course = Course(size, pos, r * np.sqrt(ratio), r / np.sqrt(ratio), rng.normal(0, 0.16, count), theta, 0.86 + 0.24 * rng.random((count, sides)))
    u, v = grid(grid_n, size)
    for _ in range(rounds):
        _, _, who = course.gauge(grid_n)
        flat = who.ravel()
        x, y = wrapped(u - course.pos[who, 0], size), wrapped(v - course.pos[who, 1], size)
        area = np.bincount(flat, minlength=count) + 1e-6
        mean = lambda q: np.bincount(flat, q.ravel(), count) / area
        course.pos = np.mod(course.pos + np.stack([mean(x), mean(y)], 1) * 0.75, size)
        ca, sa = np.cos(course.lean)[who], np.sin(course.lean)[who]
        lx, ly = x * ca + y * sa, -x * sa + y * ca
        course.a = np.clip(course.a + (np.sqrt(mean(lx * lx)) * 1.72 - course.a) * 0.32, limits[0], limits[1])
        course.b = np.clip(course.b + (np.sqrt(mean(ly * ly)) * 1.72 - course.b) * 0.32, limits[2], limits[3])
    return course
