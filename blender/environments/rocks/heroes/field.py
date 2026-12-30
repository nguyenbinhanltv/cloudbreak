"""
Tools for rocks that are given as a function: distance(points) -> metres to the surface, negative inside.
The same function makes the volume that is meshed and, evaluated again at every texel, the pictures: detail costs no memory.
Axes: X to the right, Y into the hill (the front looks towards -Y), Z up; metres.
"""
import math
import os

import numpy as np
import scipy.fft
from scipy import ndimage

F = np.float32
CACHE = os.environ.get('HERO_CACHE', os.path.join(os.environ.get('TMPDIR', '/tmp'), 'hero-rocks'))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smax(a, b, k):
    """Intersection with a fillet of about k metres."""
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def smin(a, b, k):
    return -smax(-a, -b, k)


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


# ------------------------------------------------------------------------------------------------ noise

_tiles = {}
TILE = 160          # cells; the longest wave is a quarter of it


def _tile(seed, beta):
    key = (seed, beta)
    if key not in _tiles:
        os.makedirs(CACHE, exist_ok=True)
        path = os.path.join(CACHE, f'noise_{seed}_{beta}_{TILE}.npy')
        if os.path.exists(path):
            _tiles[key] = np.load(path)
        else:
            rng = np.random.default_rng(seed)
            k = np.fft.fftfreq(TILE, 1 / TILE).astype(F)
            kz = np.fft.rfftfreq(TILE, 1 / TILE).astype(F)
            f = np.sqrt(k[:, None, None] ** 2 + k[None, :, None] ** 2 + kz[None, None, :] ** 2)
            f[0, 0, 0] = 1
            amp = f ** (-beta - 1.0) * smooth(2.6, 3.8, f) * (1 - smooth(26, 38, f))
            n = scipy.fft.irfftn(scipy.fft.rfftn(rng.standard_normal((TILE,) * 3, dtype=F), workers=3) * amp.astype(F), workers=3).astype(F)
            n /= n.std()
            _tiles[key] = ndimage.spline_filter(n, order=3, output=F, mode='grid-wrap')
            np.save(path, _tiles[key])
    return _tiles[key]


def turn(seed):
    """Some rotation, so that repeats of a tile never line up."""
    q = np.linalg.qr(np.random.default_rng(1000 + seed).normal(size=(3, 3)))[0]
    return q.astype(F)


def noise(p, wave, seed=0, stretch=(1, 1, 1), beta=1.7, order=3, spin=True):
    """Uneven field with a deviation of 1: waves of `wave` metres and down to a tenth of it. `stretch` lengthens them along an axis."""
    q = [p[i] / (stretch[i] * wave) for i in range(3)]
    if spin and stretch == (1, 1, 1):
        r = turn(seed)
        q = [r[i, 0] * q[0] + r[i, 1] * q[1] + r[i, 2] * q[2] for i in range(3)]
    elif spin and stretch[0] == stretch[1]:
        a = 0.6 + 1.7 * seed
        q[0], q[1] = math.cos(a) * q[0] + math.sin(a) * q[1], math.cos(a) * q[1] - math.sin(a) * q[0]
    k = TILE / 4.0
    off = np.random.default_rng(77 + seed).random(3) * TILE
    c = np.stack([q[i] * k + off[i] for i in range(3)])
    return ndimage.map_coordinates(_tile(seed % 5, beta), c, order=order, mode='grid-wrap', prefilter=False, output=F)


_table = np.random.default_rng(4242).random(1 << 14).astype(F)


def hashed(*ints):
    """0..1 for whole-numbered coordinates."""
    h = 0
    for i, m in zip(ints, (7349, 17911, 28307, 39119)):
        h = h + np.asarray(i).astype(np.int64) * m
    h = (h ^ (h >> 7)) * 40503
    return _table[(h ^ (h >> 11)) & ((1 << 14) - 1)]


def blocks(u, k, size, width, seed):
    """Values 0..1 that stay the same over cells of `size` along u and step within `width` (share of a cell); and the distance to the step in metres."""
    f = u / size + 13.7 * hashed(k, seed, 5)
    i = np.floor(f)
    e = np.minimum(f - i, 1 + i - f)
    return i, e * size


def colour(code):
    """'#RRGGBB' -> linear colour as a column."""
    c = np.array([int(code[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)[:, None]


def blend(a, b, t):
    return a + (b - a) * np.clip(t, 0, 1)


# ------------------------------------------------------------------------------------------------ volume

class Field:
    """A distance function sampled on a grid, worked out only near the surface."""

    def __init__(self, fn, lo, hi, h, coarse=4, band=None):
        self.h, self.lo = h, np.array(lo, float)
        n = np.ceil((np.array(hi) - self.lo) / (h * coarse)).astype(int) + 1
        self.fn = fn
        H = h * coarse
        axes = [(self.lo[i] + H * np.arange(n[i])).astype(F) for i in range(3)]
        g = np.meshgrid(*axes, indexing='ij')
        c = fn(tuple(a.ravel() for a in g)).reshape(n).astype(F)
        band = band or 2.2 * H
        near = ndimage.binary_dilation(np.abs(c) < band, iterations=1)
        m = (n - 1) * coarse + 1
        self.n = tuple(int(i) for i in m)
        d = ndimage.zoom(c, [a / b for a, b in zip(m, n)], order=1, grid_mode=False, mode='nearest').astype(F)
        want = ndimage.zoom(near.astype(np.uint8), [a / b for a, b in zip(m, n)], order=0, grid_mode=False, mode='nearest') > 0
        idx = np.nonzero(want)
        step = 1_500_000
        for s in range(0, len(idx[0]), step):
            part = tuple(a[s:s + step] for a in idx)
            d[part] = fn(tuple((self.lo[i] + h * part[i]).astype(F) for i in range(3)))
        self.d = d
        self.evaluated = len(idx[0])

    def axis(self, i):
        return self.lo[i] + self.h * np.arange(self.n[i])

    def sample(self, a, p, order=1, scale=1):
        """Looks a grid (every `scale`-th sample) up at points (3 x N)."""
        c = np.stack([(p[i] - self.lo[i]) / (self.h * scale) for i in range(3)])
        return ndimage.map_coordinates(a, c, order=order, mode='nearest', output=F)

    def soften(self):
        """Blurred solids for normals and occlusion, the wide ones on coarser grids."""
        solid = (0.5 - np.clip(self.d / self.h, -0.5, 0.5)).astype(F)
        self.solid = solid

    def blurred(self, sigma):
        """Blurred solid with a deviation of `sigma` metres; returns the grid and its scale."""
        scale = max(1, int(sigma / self.h / 2.5))
        a = self.solid
        if scale > 1:
            a = ndimage.uniform_filter(a, scale, mode='nearest')[::scale, ::scale, ::scale]
        return ndimage.gaussian_filter(a, sigma / (self.h * scale), mode='nearest', truncate=3.0), scale

    def gradient(self, blurred, p, e=None):
        a, scale = blurred
        e = e or self.h * scale
        g = []
        for i in range(3):
            q0, q1 = [np.array(c) for c in p], [np.array(c) for c in p]
            q0[i] = q0[i] - e
            q1[i] = q1[i] + e
            g.append(self.sample(a, q0, scale=scale) - self.sample(a, q1, scale=scale))
        g = np.stack(g)
        return g / (np.linalg.norm(g, axis=0) + 1e-9)


# ------------------------------------------------------------------------------------------------ quick pictures

def sides(field, path, views=4, light=(-0.55, -0.6, 0.55), scale=1):
    """The rock seen from all sides without perspective, lit from the upper left: shape and relief at the resolution of the grid."""
    from PIL import Image
    d = field.d
    out = []
    L = unit(light)
    ao = ndimage.gaussian_filter((d < 0).astype(F)[::2, ::2, ::2], 3)
    for v in range(views):
        a = d if v % 2 == 0 else np.swapaxes(d, 0, 1)
        o = ao if v % 2 == 0 else np.swapaxes(ao, 0, 1)
        # view 0 from -Y, 1 from +X, 2 from +Y, 3 from -X
        if v == 1:
            a, o = a[:, ::-1], o[:, ::-1]
        if v == 2:
            a, o = a[::-1, ::-1], o[::-1, ::-1]
        if v == 3:
            a, o = a[::-1, :], o[::-1, :]
        solid = a < 0
        first = np.argmax(solid, axis=1)
        hit = solid.any(axis=1)
        i, k = np.meshgrid(np.arange(a.shape[0]), np.arange(a.shape[2]), indexing='ij')
        j = np.clip(first, 1, None)
        d1, d0 = a[i, j, k], a[i, j - 1, k]
        depth = j - np.clip(d1 / (d1 - d0 - 1e-9), 0, 1)
        depth = np.where(hit, depth, np.nan)
        gx = np.gradient(depth, axis=0)
        gz = np.gradient(depth, axis=1)
        n = np.stack([gx, -np.ones_like(gx), gz], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        lit = np.clip(n @ np.array([L[0], L[1], L[2]]), 0, 1)
        occ = 1 - np.clip(o[np.clip(i // 2, 0, o.shape[0] - 1), np.clip(j // 2 - 1, 0, o.shape[1] - 1), np.clip(k // 2, 0, o.shape[2] - 1)] - 0.35, 0, 0.6) * 1.3
        c = (0.13 + 0.10 * np.clip(n[..., 2], 0, 1) + 0.75 * lit) * occ
        img = np.where(hit & np.isfinite(c), np.nan_to_num(c), 1.02)
        out.append(img)
    w = sum(i.shape[0] for i in out) + 6 * (len(out) - 1)
    t = max(i.shape[1] for i in out)
    sheet = np.ones((t, w)) * 1.02
    x = 0
    for img in out:
        sheet[t - img.shape[1]:, x:x + img.shape[0]] = img.T[::-1]
        x += img.shape[0] + 6
    im = Image.fromarray((np.clip(sheet, 0, 1) ** (1 / 1.8) * 255).astype(np.uint8))
    if scale != 1:
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    im.save(path)


def preview(make, names):
    """python <kind>.py <folder> [names]: a sheet of side views of every rock."""
    import sys
    import time
    for name in sys.argv[2:] or names:
        t = time.time()
        r = make(name)
        f = Field(r.shape, r.lo, r.hi, max(r.h, max(b - a for a, b in zip(r.lo, r.hi)) / 420))
        print(name, f.n, f.evaluated, '%.0fs' % (time.time() - t), flush=True)
        sides(f, f'{sys.argv[1]}/{name}.png', scale=min(1.6, 460 / f.n[2], 440 / f.n[0]))
