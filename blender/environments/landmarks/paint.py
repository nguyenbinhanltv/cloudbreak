"""
Small tileable-texture toolkit: numpy fields of size N x N, values 0..1, everything wraps.
Row 0 is the TOP of the picture; texture v grows upwards in the renderer (flipY is off, see surfaces.py: rows are flipped on write).
"""
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

N = 1024
Y, X = np.mgrid[0:N, 0:N].astype(np.float32)


def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def full(c):
    return np.broadcast_to(rgb(c) if isinstance(c, str) else np.asarray(c, np.float32), (N, N, 3)).copy()


def mix(a, b, t):
    if isinstance(a, str): a = rgb(a)
    if isinstance(b, str): b = rgb(b)
    t = np.asarray(t, np.float32)
    if t.ndim == 2 and (np.ndim(a) in (1, 3) and np.shape(a)[-1] == 3 or np.ndim(b) in (1, 3) and np.shape(b)[-1] == 3):
        t = t[..., None]
    return a * (1 - t) + b * t


def step(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-9), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, s):
    if a.ndim == 3:
        return np.stack([nd.gaussian_filter(a[..., i], s, mode='wrap') for i in range(3)], -1)
    return nd.gaussian_filter(a, s, mode='wrap')


def spectral(seed, beta=2.0, lo=1, hi=1e9, ax=1.0, ay=1.0):
    """1/f noise, mean .5, about +-.5 at two sigma. ax/ay > 1 squeeze the noise along that axis."""
    r = np.random.default_rng(seed)
    f = np.fft.rfft2(r.standard_normal((N, N)))
    fy = np.fft.fftfreq(N)[:, None] * N / ay
    fx = np.fft.rfftfreq(N)[None, :] * N / ax
    q = np.hypot(fx, fy)
    q[0, 0] = 1
    a = q ** (-beta / 2)
    a[(q < lo) | (q > hi)] = 0
    a[0, 0] = 0
    o = np.fft.irfft2(f * a, s=(N, N))
    return np.clip(o / (o.std() * 4) + 0.5, 0, 1).astype(np.float32)


def worley(n, seed, k=2, jitter=None):
    r = np.random.default_rng(seed)
    if jitter is None:
        p = r.random((n, 2)) * N
    else:
        g = int(round(np.sqrt(n)))
        c = np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1).reshape(-1, 2) + 0.5
        p = (c + (r.random((g * g, 2)) - 0.5) * jitter) * N / g
    q = np.concatenate([p + np.array([i, j]) * N for i in (-1, 0, 1) for j in (-1, 0, 1)])
    d, i = cKDTree(q).query(np.stack([X, Y], -1).reshape(-1, 2), k=k, workers=3)
    return d.reshape(N, N, k).astype(np.float32), (i % len(p)).reshape(N, N, k)


def warp(a, dx, dy, order=1):
    return nd.map_coordinates(a, [(Y + dy) % N, (X + dx) % N], order=order, mode='wrap')


def hashed(ids, seed, n=65536):
    """A stable random number per integer id."""
    return np.random.default_rng(seed).random(n).astype(np.float32)[ids % n]


def courses(row_edges, col_edges, wx=0.0, wy=0.0, radius=4.0):
    """
    Coursed blockwork. row_edges: pixel edges from 0 to N; col_edges[r]: edges of row r, any start, spanning N.
    Returns block id, distance to the block edge (pixels, rounded corners), and local coordinates 0..1.
    """
    yy = (Y + wy) % N
    xx = (X + wx) % N
    row = np.clip(np.searchsorted(row_edges, yy, side='right') - 1, 0, len(row_edges) - 2)
    ids = np.zeros((N, N), np.int64)
    dx = np.zeros((N, N), np.float32)
    lu = np.zeros((N, N), np.float32)
    base = 0
    for r in range(len(row_edges) - 1):
        e = np.asarray(col_edges[r], float)
        m = row == r
        q = (xx[m] - e[0]) % N + e[0]
        c = np.clip(np.searchsorted(e, q, side='right') - 1, 0, len(e) - 2)
        ids[m] = base + c
        a, b = e[c], e[c + 1]
        dx[m] = np.minimum(q - a, b - q)
        lu[m] = (q - a) / (b - a)
        base += len(e) - 1
    re = np.asarray(row_edges, float)
    a, b = re[row], re[row + 1]
    dy = np.minimum(yy - a, b - yy)
    lv = (yy - a) / (b - a)
    cx, cy = np.maximum(radius - dx, 0), np.maximum(radius - dy, 0)
    dist = np.where((cx > 0) & (cy > 0), radius - np.hypot(cx, cy), np.minimum(dx, dy))
    return ids, dist.astype(np.float32), lu, lv.astype(np.float32)


def random_edges(rng, total, lo, hi):
    """Edges with random gaps between lo and hi that add up exactly to `total`."""
    while True:
        w = []
        while sum(w) < total:
            w.append(rng.uniform(lo, hi))
        w = np.array(w) * total / sum(w)
        if w.min() > lo * 0.8:
            return np.concatenate([[0], np.cumsum(w)])


def normals(h, k):
    """h in pixels of height, k = strength. OpenGL convention: +Y up in texture space (rows are flipped on write)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def cavity(h, r=10, gain=0.12):
    """1 on open surface, falling towards 0 in joints and pits."""
    return np.clip(1 + (h - blur(h, r)) * gain, 0, 1) * np.clip(1 + (h - blur(h, r * 3)) * gain * 0.5, 0.3, 1)


def streaks(seed, length=70, density=0.5):
    """Vertical drip marks: 0 clean, 1 stained."""
    a = spectral(seed, 1.2, 4, 220, ax=1.0, ay=1.0)
    a = nd.gaussian_filter1d(a, length, axis=0, mode='wrap')
    a = (a - a.mean()) / (a.std() * 4) + 0.5
    b = spectral(seed + 1, 2.4, 1, 12)
    return step(0.62 - 0.35 * density, 0.95 - 0.3 * density, a * 0.75 + b * 0.45)


def scatter(n, seed, r0, r1, soft=1.5):
    """Random round dots, 0..1."""
    r = np.random.default_rng(seed)
    out = np.zeros((N, N), np.float32)
    for x, y, q in zip(r.random(n) * N, r.random(n) * N, r.uniform(r0, r1, n)):
        k = int(q + soft * 2 + 2)
        ix, iy = int(x), int(y)
        gy, gx = np.mgrid[-k:k + 1, -k:k + 1]
        d = np.hypot(gx - (x - ix), gy - (y - iy))
        v = 1 - step(q - soft, q + soft, d)
        ys, xs = (iy + gy) % N, (ix + gx) % N
        out[ys, xs] = np.maximum(out[ys, xs], v)
    return out
