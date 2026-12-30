"""Regular height grids and the small numeric tools every stage of the bake shares."""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree


class Grid:
    """Samples at (x0 + i * cell, z0 + j * cell); arrays are indexed [j, i] = [south, east]."""

    def __init__(self, x0: float, z0: float, cell: float, nx: int, nz: int):
        self.x0, self.z0, self.cell, self.nx, self.nz = float(x0), float(z0), float(cell), int(nx), int(nz)

    @property
    def shape(self) -> tuple[int, int]:
        return (self.nz, self.nx)

    @property
    def x(self) -> np.ndarray:
        return self.x0 + np.arange(self.nx) * self.cell

    @property
    def z(self) -> np.ndarray:
        return self.z0 + np.arange(self.nz) * self.cell

    def mesh(self) -> tuple[np.ndarray, np.ndarray]:
        return np.meshgrid(self.x, self.z)

    def coarser(self, k: int) -> 'Grid':
        return Grid(self.x0, self.z0, self.cell * k, (self.nx - 1) // k + 1, (self.nz - 1) // k + 1)

    def contains(self, x, z, margin: float = 0.0):
        return ((x >= self.x0 + margin) & (x <= self.x0 + (self.nx - 1) * self.cell - margin)
                & (z >= self.z0 + margin) & (z <= self.z0 + (self.nz - 1) * self.cell - margin))

    def sample(self, values: np.ndarray, x, z, order: int = 1) -> np.ndarray:
        """Interpolated lookup at world positions, clamped to the border."""
        u = (np.asarray(x) - self.x0) / self.cell
        v = (np.asarray(z) - self.z0) / self.cell
        if order == 1:
            u = np.clip(u, 0, self.nx - 1)
            v = np.clip(v, 0, self.nz - 1)
            i = np.minimum(u.astype(np.int64), self.nx - 2)
            j = np.minimum(v.astype(np.int64), self.nz - 2)
            fu = (u - i).astype(np.float32)
            fv = (v - j).astype(np.float32)
            a = values[j, i]
            b = values[j, i + 1]
            c = values[j + 1, i]
            d = values[j + 1, i + 1]
            return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv
        return ndimage.map_coordinates(values, [v, u], order=order, mode='nearest', prefilter=order > 1)

    def resample_to(self, values: np.ndarray, other: 'Grid', order: int = 3) -> np.ndarray:
        """Values of this grid on the points of another grid."""
        z = (other.z - self.z0) / self.cell
        x = (other.x - self.x0) / self.cell
        if order <= 1:
            X, Z = np.meshgrid(x, z)
            return ndimage.map_coordinates(values, [Z, X], order=1, mode='nearest').astype(np.float32)
        # Separable cubic: much faster than a full map_coordinates on a dense target.
        rows = _cubic_axis(values.astype(np.float32), z, 0)
        return _cubic_axis(rows, x, 1)

    def polygon(self, points) -> np.ndarray:
        """Boolean mask of the samples inside a polygon."""
        image = Image.new('L', (self.nx, self.nz), 0)
        pts = [((x - self.x0) / self.cell, (z - self.z0) / self.cell) for x, z in points]
        ImageDraw.Draw(image).polygon(pts, fill=1, outline=1)
        return np.asarray(image, dtype=bool)


def _cubic_axis(a: np.ndarray, t: np.ndarray, axis: int) -> np.ndarray:
    """Catmull-Rom interpolation along one axis at fractional positions t."""
    n = a.shape[axis]
    t = np.clip(t, 0, n - 1)
    i = np.minimum(np.floor(t).astype(np.int64), n - 2)
    f = (t - i).astype(np.float32)
    idx = [np.clip(i + k, 0, n - 1) for k in (-1, 0, 1, 2)]
    w = [((-0.5 * f + 1.0) * f - 0.5) * f, (1.5 * f - 2.5) * f * f + 1.0, ((-1.5 * f + 2.0) * f + 0.5) * f, (0.5 * f - 0.5) * f * f]
    shape = (-1, 1) if axis == 0 else (1, -1)
    out = None
    for k in range(4):
        part = np.take(a, idx[k], axis=axis) * w[k].reshape(shape)
        out = part if out is None else out + part
    return out.astype(np.float32)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def smooth_min(a, b, k):
    """Polynomial smooth minimum with blend width k."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b + (a - b) * h - k * h * (1.0 - h)


def smooth_max(a, b, k):
    return -smooth_min(-a, -b, k)


def spline(points, spacing: float, closed: bool = False) -> np.ndarray:
    """Centripetal Catmull-Rom through points of any dimension, resampled at an even spacing (first two axes)."""
    p = np.asarray(points, dtype=np.float64)
    if closed:
        p = np.vstack([p[-1], p, p[0], p[1]])
    else:
        p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for k in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[k - 1], p[k], p[k + 1], p[k + 2]
        d = lambda a, b: max(1e-6, np.hypot(*(b[:2] - a[:2])) ** 0.5)
        t0, t1 = 0.0, d(p0, p1)
        t2 = t1 + d(p1, p2)
        t3 = t2 + d(p2, p3)
        n = max(2, int(np.ceil(np.hypot(*(p2[:2] - p1[:2])) / spacing)))
        t = np.linspace(t1, t2, n, endpoint=False)[:, None]
        a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
        a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
        a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
        b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
        out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    out.append(p[-2][None, :])
    return np.vstack(out)


def distance_to(points: np.ndarray, X: np.ndarray, Z: np.ndarray, reach: float = np.inf) -> tuple[np.ndarray, np.ndarray]:
    """Distance to and index of the nearest of many points."""
    tree = cKDTree(points[:, :2])
    d, i = tree.query(np.stack([X.ravel(), Z.ravel()], axis=1), distance_upper_bound=reach, workers=4)
    return d.reshape(X.shape).astype(np.float32), i.reshape(X.shape)


def noise(grid: Grid, wavelength: float, seed: int) -> np.ndarray:
    """Smooth random field with zero mean and unit deviation; one bump per wavelength. Fixed to world positions."""
    step = wavelength / 2.0
    i0 = int(np.floor(grid.x0 / step)) - 3
    j0 = int(np.floor(grid.z0 / step)) - 3
    ni = int(np.ceil((grid.nx * grid.cell) / step)) + 8
    nj = int(np.ceil((grid.nz * grid.cell) / step)) + 8
    # Hash of lattice coordinates, so that every grid sees the same field.
    I, J = np.meshgrid(np.arange(i0, i0 + ni), np.arange(j0, j0 + nj))
    h = np.sin(I * 127.1 + J * 311.7 + seed * 74.7) * 43758.5453
    a = (h - np.floor(h)).astype(np.float32) - 0.5
    a = ndimage.gaussian_filter(a, 0.9)
    a /= a.std() + 1e-9
    return Grid(i0 * step, j0 * step, step, ni, nj).resample_to(a, grid)


def gauss(a: np.ndarray, sigma: float) -> np.ndarray:
    """Gaussian blur that switches to a smaller grid for wide kernels."""
    if sigma < 0.3:
        return a
    if sigma <= 6:
        return ndimage.gaussian_filter(a, sigma, mode='nearest', truncate=3.0)
    k = max(2, int(sigma // 3))
    nz, nx = a.shape
    pz, px = (-nz) % k, (-nx) % k
    b = np.pad(a, ((0, pz), (0, px)), mode='edge')
    small = b.reshape(b.shape[0] // k, k, b.shape[1] // k, k).mean(axis=(1, 3), dtype=np.float32)
    small = ndimage.gaussian_filter(small, sigma / k, mode='nearest', truncate=3.0)
    g = Grid((k - 1) / 2, (k - 1) / 2, k, small.shape[1], small.shape[0])
    return g.resample_to(small, Grid(0, 0, 1, nx, nz))


def solve_membrane(value: np.ndarray, fixed: np.ndarray, sweeps: int = 60) -> np.ndarray:
    """Laplace interpolation between fixed samples, coarse to fine."""
    nz, nx = value.shape
    if min(nz, nx) > 24:
        k = 2
        pz, px = (-nz) % k, (-nx) % k
        v = np.pad(np.where(fixed, value, 0), ((0, pz), (0, px)))
        f = np.pad(fixed.astype(np.float32), ((0, pz), (0, px)))
        block = lambda q: q.reshape(q.shape[0] // k, k, q.shape[1] // k, k).sum(axis=(1, 3))
        weight = block(f)
        small = np.where(weight > 0, block(v) / np.maximum(weight, 1), 0).astype(np.float32)
        guess = solve_membrane(small, weight > 0, sweeps)
        g = Grid(0.5, 0.5, 2, guess.shape[1], guess.shape[0])
        out = np.where(fixed, value, g.resample_to(guess, Grid(0, 0, 1, nx, nz), order=1)).astype(np.float32)
    else:
        start = value[fixed].mean() if fixed.any() else 0.0
        out = np.where(fixed, value, start).astype(np.float32)
        sweeps = 400
    J, I = np.ogrid[:nz, :nx]
    red = ((I + J) & 1) == 0
    omega = 1.75
    for _ in range(sweeps):
        for colour in (red, ~red):
            p = np.pad(out, 1, mode='edge')
            mean = 0.25 * (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:])
            np.copyto(out, out + omega * (mean - out), where=colour & ~fixed)
        omega = 1.75
    for _ in range(4):
        p = np.pad(out, 1, mode='edge')
        mean = 0.25 * (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:])
        np.copyto(out, mean, where=~fixed)
    return out


def splat(grid: Grid, x: np.ndarray, z: np.ndarray, v: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Average of scattered values per cell, and where there are any."""
    i = np.round((x - grid.x0) / grid.cell).astype(np.int64)
    j = np.round((z - grid.z0) / grid.cell).astype(np.int64)
    ok = (i >= 0) & (j >= 0) & (i < grid.nx) & (j < grid.nz)
    k = j[ok] * grid.nx + i[ok]
    size = grid.nx * grid.nz
    total = np.bincount(k, weights=v[ok], minlength=size)
    count = np.bincount(k, minlength=size)
    mean = np.where(count > 0, total / np.maximum(count, 1), 0).astype(np.float32)
    return mean.reshape(grid.shape), (count > 0).reshape(grid.shape)


def fit(grid: Grid, h: np.ndarray, pts: np.ndarray, sigmas, strength: float = 1.0) -> np.ndarray:
    """Bends a surface smoothly until it passes through scattered (x, z, height) points."""
    out = h.astype(np.float32).copy()
    for sigma in sigmas:
        r = (pts[:, 2] - grid.sample(out, pts[:, 0], pts[:, 1])) * strength
        mean, has = splat(grid, pts[:, 0], pts[:, 1], r)
        s = sigma / grid.cell
        w = has.astype(np.float32)
        num = gauss(mean * w, s)
        den = gauss(w, s)
        # Full correction on the line, fading to nothing about three sigma away.
        peak = gauss(w, s * 0.5)
        reach = np.clip(den / (0.35 * np.maximum(ndimage.maximum_filter(den, size=max(3, int(2 * s) | 1)), 1e-9)), 0, 1)
        del peak
        out += np.where(den > 1e-7, num / np.maximum(den, 1e-7), 0) * smoothstep(0.0, 1.0, reach)
    return out
