"""
What lies and grows on the ground, as geometry for tile_scene (Blender side): blades, stalks, leaves, twigs, ferns.
A `Ground` keeps the height of what already lies there, so that every layer rests on the one before.
"""
import os

import numpy as np

from tile_scene import *

TAU = 2 * np.pi


class Ground:
    def __init__(self, size, seed, relief=0.012, cell=0.01):
        self.size, self.cell, self.m = size, cell, int(round(size / cell))
        self.rng = np.random.default_rng(seed)
        self.batch = Batch(size)
        self.base = relief * self.field(0.25, 2.2, seed + 1)
        self.pile = self.base.copy()

    # ------------------------------------------------ fields and places
    def field(self, lo, hi, seed):
        """Periodic noise, unit deviation, wavelengths lo..hi metres."""
        r = np.random.default_rng(seed)
        k = np.fft.fftfreq(self.m, d=self.size / self.m)
        f = np.sqrt(k[None] ** 2 + k[:, None] ** 2) + 1e-9
        a = np.where((f > 1 / hi) & (f < 1 / lo), f ** -1.3, 0)
        z = np.fft.ifft2(np.fft.fft2(r.standard_normal((self.m, self.m))) * a).real
        return z / z.std()

    def at(self, field, xy):
        i = np.mod((np.asarray(xy) / self.cell).astype(int), self.m)
        return field[i[..., 1], i[..., 0]]

    def places(self, n, field=None, sharp=1.5):
        """n random places, denser where the field is high."""
        if field is None:
            return self.rng.random((n, 2)) * self.size
        out = np.zeros((0, 2))
        while len(out) < n:
            p = self.rng.random((n * 2, 2)) * self.size
            out = np.concatenate([out, p[self.rng.random(len(p)) < 1 / (1 + np.exp(-sharp * self.at(field, p)))]])
        return out[:n]

    def settle(self, x, y, reach, lift, weight=0.7):
        """Height and slope for something of radius `reach`; the pile grows a little."""
        m, cell = self.m, self.cell
        r = max(1, int(reach / cell))
        o = np.arange(-r, r + 1)
        jx, jy = np.mod(int(x / cell) + o, m), np.mod(int(y / cell) + o, m)
        patch = self.pile[np.ix_(jy, jx)]
        disc = (o[None] ** 2 + o[:, None] ** 2) <= r * r
        w = disc / disc.sum()
        z = np.quantile(patch[disc], 0.62)
        sx = (patch * o[None] * w).sum() / ((o[None] ** 2 * w).sum() * cell + 1e-9)
        sy = (patch * o[:, None] * w).sum() / ((o[:, None] ** 2 * w).sum() * cell + 1e-9)
        self.pile[np.ix_(jy, jx)] = np.where(disc, np.maximum(patch, z + lift * weight), patch)
        return z + lift * 0.5, np.clip(sx, -0.5, 0.5), np.clip(sy, -0.5, 0.5)

    def raise_along(self, xy, z):
        """Marks the pile below polylines (k, p, 2) so that later layers lie on them."""
        i = np.mod((xy / self.cell).astype(int), self.m)
        np.maximum.at(self.pile, (i[..., 1].ravel(), i[..., 0].ravel()), z.ravel())

    def tones(self, table, n, spread=0.22):
        p = np.array([w for _, w in table])
        return np.stack([lin(c) for c, _ in table])[self.rng.choice(len(table), n, p=p / p.sum())] * (1 - spread + 2 * spread * self.rng.random((n, 1)))

    # ------------------------------------------------ pieces
    def blades(self, root, z0, heading, length, width, arch, tip, foot, rough, droop=1.55, curl=0.22, rows=5):
        """Flat arching blades; the fold along the middle is carried by the two rim normals. `arch` = angle at the root."""
        n = len(root)
        t = np.linspace(0, 1, rows)[None]
        a0 = arch[:, None] * (1 - droop * t)
        ds = length[:, None] / (rows - 1)
        along = np.concatenate([np.zeros((n, 1)), np.cumsum(np.cos(a0[:, 1:]) * ds, 1)], 1)
        up = np.concatenate([np.zeros((n, 1)), np.cumsum(np.sin(a0[:, 1:]) * ds, 1)], 1)
        up = np.maximum(up, -0.004)
        h = heading[:, None] + self.rng.normal(0, curl, n)[:, None] * t
        w = width[:, None] * 0.5 * np.interp(t, [0, .25, .5, .75, 1], [0.75, 1.0, 0.95, 0.68, 0.06])
        cx, cy = root[:, 0:1] + along * np.cos(h), root[:, 1:2] + along * np.sin(h)
        v, nrm, fold = np.zeros((n, rows, 2, 3)), np.zeros((n, rows, 2, 3)), 0.55
        for k, sg in enumerate((-1, 1)):
            v[:, :, k, 0] = cx - np.sin(h) * w * sg
            v[:, :, k, 1] = cy + np.cos(h) * w * sg
            v[:, :, k, 2] = z0[:, None] + up + w * 0.30
            sl = np.sin(a0)
            nrm[:, :, k, 0] = -np.cos(h) * sl + np.sin(h) * sg * fold
            nrm[:, :, k, 1] = -np.sin(h) * sl - np.cos(h) * sg * fold
            nrm[:, :, k, 2] = np.maximum(np.cos(a0), 0.25)
        nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
        f = t[..., None] ** 0.9
        c = foot[:, None] * (1 - f) + tip[:, None] * f
        c = np.repeat(c[:, :, None], 2, 2) * np.array([0.93, 1.07])[None, None, :, None]
        self.batch.add(v.reshape(n, -1, 3), grid_quads(rows, 2), c.reshape(n, -1, 3), nrm.reshape(n, -1, 3), rough)
        return np.stack([cx, cy, z0[:, None] + up], -1)

    def tubes(self, paths, radii, color, rough, sides=7, bark=0.0):
        """paths (k, p, 3), radii (k, p); only the upper half of each tube is built. color (k, 3) or (k, p, 3)."""
        k, p, _ = paths.shape
        d = np.gradient(paths, axis=1)
        d /= np.linalg.norm(d, axis=-1, keepdims=True) + 1e-9
        side = np.stack([-d[..., 1], d[..., 0], np.zeros_like(d[..., 0])], -1)
        l = np.linalg.norm(side, axis=-1, keepdims=True)
        side = np.where(l < 0.05, [[[1.0, 0, 0]]], side / (l + 1e-9))
        up = np.cross(d, side)
        up *= np.where(up[..., 2:] < 0, -1, 1)
        a = np.linspace(-0.15, np.pi + 0.15, sides)
        rr = radii[:, :, None] * (1 + bark * self.rng.normal(0, 1, (k, p, sides)))
        v = paths[:, :, None] + side[:, :, None] * (np.cos(a)[None, None, :, None] * rr[..., None]) + up[:, :, None] * (np.sin(a)[None, None, :, None] * rr[..., None])
        n = side[:, :, None] * np.cos(a)[None, None, :, None] + up[:, :, None] * np.sin(a)[None, None, :, None]
        n = n * np.where(n[..., 2:] < 0, [[1, 1, 0]], [[1, 1, 1]])
        n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
        c = color[:, None] if color.ndim == 2 else np.repeat(color, sides, 1)
        self.batch.add(v.reshape(k, -1, 3), grid_quads(p, sides), np.broadcast_to(c, (k, p * sides, 3)), n.reshape(k, -1, 3), rough)

    def wander(self, k, p, step, bendy, start=None):
        """k winding paths of p points in the plane."""
        a = self.rng.random((k, 1)) * TAU + np.cumsum(self.rng.normal(0, bendy, (k, p)), 1)
        s = self.rng.random((k, 1, 2)) * self.size if start is None else start[:, None]
        return np.stack([np.cumsum(np.cos(a), 1), np.cumsum(np.sin(a), 1)], -1) * np.reshape(step, (-1, 1, 1)) + s

    def twigs(self, n, length, radius, tones, points=9, bendy=0.16, rough=0.65, bark=0.05):
        """Lying sticks; length and radius = (least, most)."""
        L = length[0] + (length[1] - length[0]) * self.rng.random(n) ** 1.8
        xy = self.wander(n, points, L / points, bendy)
        z = np.array([self.settle(*np.mod(q[points // 2], self.size), 0.03, radius[1])[0] for q in xy])
        zz = z[:, None] + self.rng.normal(0, 0.04, (n, 1)) * np.linspace(-1, 1, points)[None] * L[:, None] + radius[1] * 0.5
        rad = (radius[0] + (radius[1] - radius[0]) * self.rng.random(n) ** 2)[:, None] * np.linspace(1.1, 0.55, points)[None]
        self.tubes(np.concatenate([xy, zz[..., None]], -1), rad, self.tones(tones, n), rough, sides=6, bark=bark)

    def roots(self, n, points, radius, tones):
        xy = self.wander(n, points, 0.030, 0.085)
        rad = (radius[0] + (radius[1] - radius[0]) * self.rng.random(n))[:, None] * np.linspace(1.15, 0.45, points)[None]
        bury = 0.35 + 0.55 * np.sin(np.linspace(0, 9, points)[None] + self.rng.random((n, 1)) * TAU)
        z = self.at(self.base, xy) - rad * bury + 0.004
        self.tubes(np.concatenate([xy, z[..., None]], -1), rad, self.tones(tones, n), 0.66, sides=9, bark=0.06)
        self.raise_along(xy, z + rad * 0.6)

    def leaves(self, n, length, width, tones, rough=0.55, lift=0.004, where=None, curl=0.36):
        """Lying broad leaves with a midrib; `width` = share of the length."""
        rng, R, C = self.rng, 11, 7
        t, s = np.linspace(0, 1, R)[:, None], np.linspace(-1, 1, C)[None]
        L = (length[0] + (length[1] - length[0]) * rng.random(n) ** 1.3)[:, None, None]
        w = width * np.sin(np.pi * np.clip(t[:, 0], 0, 1) ** (0.8 + 0.4 * rng.random((n, 1)))) ** 0.75
        x = np.broadcast_to((t - 0.5)[None] * L, (n, R, C))
        y = s[None] * w[:, :, None] * L * (0.8 + 0.4 * rng.random((n, 1, 1)))
        roll, arch = rng.normal(0.05, curl, (n, 1, 1)), rng.normal(0.08, curl, (n, 1, 1))
        z = -roll * y * y / (0.35 * L) - arch * x * x / L + np.abs(y) * rng.normal(0.10, 0.16, (n, 1, 1))
        turn = rng.random(n) * TAU
        ca, sa = np.cos(turn)[:, None, None], np.sin(turn)[:, None, None]
        p = self.places(n, where)
        pose = np.array([self.settle(p[i, 0], p[i, 1], L[i, 0, 0] * 0.33, lift) for i in range(n)])
        wx, wy = ca * x - sa * y, sa * x + ca * y
        tilt = rng.normal(0, 0.10, (n, 2))
        wz = z + pose[:, 0, None, None] + (pose[:, 1] + tilt[:, 0])[:, None, None] * wx + (pose[:, 2] + tilt[:, 1])[:, None, None] * wy
        v = np.stack([wx + p[:, 0, None, None], wy + p[:, 1, None, None], wz], -1).reshape(n, -1, 3)
        vein = 1 + 0.32 * np.exp(-(s / 0.10) ** 2) * (rng.random(n) < 0.6)[:, None, None]
        veins = 1 + 0.07 * np.sin((t[None] * 8 - np.abs(s)[None] * 2.4) * TAU)
        rot = 1 - 0.38 * rng.random((n, 1, 1)) * np.clip(np.abs(s)[None] * 1.2 - 0.35 + 0.45 * np.sin(t[None] * 7 + turn[:, None, None] * 3), 0, 1)
        c = self.tones(tones, n)[:, None, None, :] * (vein * veins * rot)[..., None]
        self.batch.add(v, grid_quads(R, C), c.reshape(n, -1, 3), frames(v, R, C), rough)

    def ferns(self, plants, size, tones, where=None, fronds=(4, 8)):
        """Fronds of rows of leaflets, seen from above."""
        rng, P, K = self.rng, 17, 5
        q = grid_quads(K, 3)
        for cx, cy in self.places(plants, where, 2.5):
            z0 = self.settle(cx, cy, 0.05, 0.0)[0]
            count = rng.integers(*fronds)
            reach = size[0] + (size[1] - size[0]) * rng.random() ** 1.3
            tone = self.tones(tones, 1)[0]
            start = rng.random() * TAU
            for f in range(count):
                a = start + TAU * (f + rng.random() * 0.6) / count
                L = reach * (0.75 + 0.4 * rng.random())
                u = np.linspace(0.10, 1, P)
                rise = (0.75 * u - 0.72 * u * u) * L * (0.7 + 0.5 * rng.random())
                width = 0.26 * L * np.sin(np.pi * u ** 0.75) ** 0.8 + 0.004
                bend = rng.normal(0, 0.35)
                for sgn in (-1, 1):
                    m = np.linspace(0, 1, K)[None, :, None]
                    w = np.linspace(-1, 1, 3)[None, None]
                    out = m * width[:, None, None] * sgn
                    half = (0.40 * L / P) * np.sin(np.pi * np.clip(m * 0.92 + 0.08, 0, 1)) ** 0.6 * w
                    lx = (u * L)[:, None, None] + half + 0.30 * np.abs(out)
                    ly = np.broadcast_to(out, lx.shape) + bend * lx * lx / L * 0.5
                    lz = rise[:, None, None] - 0.35 * np.abs(out) + np.abs(half) * 0.35 + z0 + 0.014
                    v = np.stack([cx + np.cos(a) * lx - np.sin(a) * ly, cy + np.sin(a) * lx + np.cos(a) * ly, np.broadcast_to(lz, lx.shape)], -1).reshape(P, -1, 3)
                    c = np.repeat((tone * (0.80 + 0.35 * rng.random((P, 1))))[:, None], K * 3, 1) * (1 + 0.25 * np.repeat(m, 3, 2).reshape(1, -1, 1))
                    self.batch.add(v, q, c, frames(v, K, 3), 0.42)

    def render(self, name, n=2048):
        np.save(os.path.join(SCRATCH, f'{name}_ground.npy'), self.base.astype(np.float32))
        render(self.batch, self.size, n, name)
