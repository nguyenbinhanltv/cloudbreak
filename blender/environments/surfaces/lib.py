"""
Shared helpers for the tiling surface sets (numpy + scipy, no Blender needed).

Every field is periodic and indexed [row, col] = [v, u] with v growing by row. Textures are uploaded with
flipY = false, so row 0 is v = 0: for walls that is the FOOT, and "up" is towards higher rows. The pictures
therefore look upside down in an image viewer; `preview()` turns them the right way round.
Heights are metres, colours are linear unless a name says srgb.
"""
import os
import subprocess
import sys

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'textures', 'surfaces')
SCRATCH = os.environ.get('ROCKS_SCRATCH', os.path.join(ROOT, 'blender', 'cache', 'rocks'))
os.makedirs(SCRATCH, exist_ok=True)
WORKERS = 4
F = np.float32


# ---------------------------------------------------------------- colour

def lin(c):
    """sRGB (0..1 or '#rrggbb' or 0..255 tuple) to linear."""
    if isinstance(c, str):
        c = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = np.asarray(c, dtype=F)
    if c.max() > 1.5:
        c = c / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055).astype(F)


def luma(c):
    return c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722


def mix(a, b, t):
    if np.ndim(t) == 2 and (np.ndim(a) == 3 or np.ndim(b) == 3 or np.ndim(a) == 1 or np.ndim(b) == 1):
        t = t[..., None]
    return a + (b - a) * t


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- periodic fields

def grid(n, size):
    """u, v in metres at texel centres."""
    a = (np.arange(n, dtype=F) + 0.5) * (size / n)
    return np.meshgrid(a, a)


def noise(n, size, rng, lo, hi, beta=1.0, aniso=1.0, angle=0.0):
    """Band-limited Gaussian noise, unit deviation. Wavelengths lo..hi metres, spectrum f^-beta.
    aniso > 1 stretches features along `angle` (0 = u axis) by that factor."""
    k = np.fft.fftfreq(n, d=size / n)
    kx = k[None, : ]
    ky = k[:, None]
    ca, sa = np.cos(angle), np.sin(angle)
    ku = (kx * ca + ky * sa) * np.sqrt(aniso)
    kv = (-kx * sa + ky * ca) / np.sqrt(aniso)
    f = np.sqrt(ku * ku + kv * kv).astype(F)
    f[0, 0] = 1
    amp = np.power(f, -beta - 0.0)
    amp *= smooth(0.7 / hi, 1.1 / hi, f) * (1 - smooth(0.8 / lo, 1.25 / lo, f))
    amp[0, 0] = 0
    white = rng.standard_normal((n, n)).astype(F)
    out = np.fft.ifft2(np.fft.fft2(white) * amp).real.astype(F)
    return out / (out.std() + 1e-9)


def blur(a, metres, size):
    s = metres / (size / a.shape[0])
    if np.ndim(a) == 3:
        return np.stack([ndimage.gaussian_filter(a[..., i], s, mode='wrap') for i in range(a.shape[2])], -1)
    return ndimage.gaussian_filter(a, s, mode='wrap')


def blur_uv(a, mu, mv, size):
    px = size / a.shape[0]
    return ndimage.gaussian_filter(a, (mv / px, mu / px), mode='wrap')


def warp(a, du, dv, size):
    """Samples a at (u + du, v + dv), offsets in metres."""
    n = a.shape[0]
    px = size / n
    r, c = np.meshgrid(np.arange(n, dtype=F), np.arange(n, dtype=F), indexing='ij')
    return ndimage.map_coordinates(a, [r + dv / px, c + du / px], order=1, mode='grid-wrap').astype(F)


def nearest(points, size, n, k=2, du=None, dv=None):
    """Distance to and index of the k closest points on the torus, for every texel."""
    u, v = grid(n, size)
    if du is not None:
        u = np.mod(u + du, size)
        v = np.mod(v + dv, size)
    tree = cKDTree(np.mod(points, size), boxsize=size)
    q = np.stack([u.ravel(), v.ravel()], -1).astype(np.float64)
    q = np.minimum(q, np.nextafter(size, 0))
    d, i = tree.query(q, k=k, workers=WORKERS)
    return d.reshape(n, n, k).astype(F), i.reshape(n, n, k).astype(np.int32)


def wrapped(a, size):
    """Shortest signed difference on the torus."""
    return a - np.round(a / size) * size


def scatter(rng, size, radii, spacing=0.95, rounds=10, accepted=None, keep=None):
    """Random packing on the torus. `radii` big to small in groups: list of (count, rmin, rmax).
    Returns positions (n, 2) and radii. `keep(points)` can reject candidates."""
    pos = np.zeros((0, 2)) if accepted is None else accepted[0]
    rad = np.zeros(0) if accepted is None else accepted[1]
    for count, r0, r1 in radii:
        have = 0
        for _ in range(rounds):
            need = count - have
            if need <= 0:
                break
            cand = rng.random((int(need * 1.8) + 16, 2)) * size
            if keep is not None:
                cand = cand[keep(cand)]
            r = r0 + (r1 - r0) * rng.random(len(cand)) ** 1.4
            if len(pos):
                tree = cKDTree(pos, boxsize=size)
                d, i = tree.query(cand, k=min(8, len(pos)), workers=WORKERS)
                if d.ndim == 1:
                    d, i = d[:, None], i[:, None]
                ok = ((d - (rad[i] + r[:, None]) * spacing) > 0).all(1)
                cand, r = cand[ok], r[ok]
            if not len(cand):
                continue
            pairs = cKDTree(np.mod(cand, size), boxsize=size).query_pairs(2 * r1 * spacing, output_type='ndarray')
            if len(pairs):
                delta = wrapped(cand[pairs[:, 0]] - cand[pairs[:, 1]], size)
                clash = np.hypot(delta[:, 0], delta[:, 1]) < (r[pairs[:, 0]] + r[pairs[:, 1]]) * spacing
                drop = np.zeros(len(cand), bool)
                drop[pairs[clash].max(1)] = True
                cand, r = cand[~drop], r[~drop]
            cand, r = cand[:need], r[:need]
            pos, rad = np.concatenate([pos, cand]), np.concatenate([rad, r])
            have += len(cand)
    return pos, rad


# ---------------------------------------------------------------- relief

def slopes(h, px):
    gu = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px)
    gv = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    return gu, gv


def normal_from(gu, gv):
    """Tangent space, x along +u, y along +v (rows grow with v)."""
    l = 1 / np.sqrt(gu * gu + gv * gv + 1)
    return np.stack([-gu * l, -gv * l, l], -1)


def occlusion(h, px, radius, dirs=12, steps=7, strength=1.0):
    """Horizon-based ambient occlusion of a periodic height field, 1 = open."""
    total = np.zeros_like(h)
    rmax = max(2.0, radius / px)
    dist = np.unique(np.round(np.geomspace(1, rmax, steps)).astype(int))
    for a in range(dirs):
        t = 2 * np.pi * (a + 0.37) / dirs
        horizon = np.zeros_like(h)
        for d in dist:
            ox, oy = int(round(np.cos(t) * d)), int(round(np.sin(t) * d))
            if ox == 0 and oy == 0:
                continue
            rise = (np.roll(h, (-oy, -ox), (0, 1)) - h) / (np.hypot(ox, oy) * px)
            rise *= 1 - 0.6 * (d / rmax) ** 2
            np.maximum(horizon, rise, out=horizon)
        horizon *= strength
        total += 1 - horizon / np.sqrt(1 + horizon * horizon)
    return total / dirs


def cavity(h, metres, size):
    """Height relative to the surroundings: positive on ridges, negative in hollows, unit deviation."""
    c = h - blur(h, metres, size)
    return c / (c.std() + 1e-9)


def down(a, n):
    """Box filter to n x n."""
    k = a.shape[0] // n
    if k == 1:
        return a
    if a.ndim == 3:
        return a.reshape(n, k, n, k, a.shape[2]).mean((1, 3))
    return a.reshape(n, k, n, k).mean((1, 3))


def level(c, size, metres=0.6, amount=0.8, keep_mean=True):
    """Takes out slow brightness changes, so that nothing catches the eye when the tile repeats."""
    l = luma(c)
    b = blur(l, metres, size)
    out = c * np.power(b.mean() / b, amount)[..., None]
    return out


def match_mean(c, target, amount=1.0):
    """Scales linear colour so that its average becomes `target` (sRGB hex)."""
    m = c.reshape(-1, 3).mean(0)
    return c * (1 + (lin(target) / m - 1) * amount)


# ---------------------------------------------------------------- output

def to8(a, rng=None):
    a = np.clip(a, 0, 1) * 255
    if rng is not None:
        a = a + rng.random(a.shape, dtype=F) - 0.5
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def webp(array8, path, quality, lossless=False):
    from PIL import Image
    tmp = os.path.join(SCRATCH, 'tmp_%d_%s.png' % (os.getpid(), os.path.basename(path)))
    Image.fromarray(array8).save(tmp, compress_level=1)
    cmd = ['cwebp', '-quiet', '-m', '6', '-mt', '-sharp_yuv', '-sns', '0', '-f', '0', '-segments', '1', '-pass', '6', '-q', str(quality), tmp, '-o', path]
    subprocess.run(cmd, check=True)
    os.remove(tmp)
    return os.path.getsize(path)


def save_set(name, albedo, height, rough, ao, size, n, strength=1.0, height_range=None, q=(82, 88, 80), detail=None):
    """Writes <name>_{albedo,normal,orm}.webp. Inputs may be supersampled; albedo is linear."""
    os.makedirs(OUT, exist_ok=True)
    rng = np.random.default_rng(1)
    c = srgb(down(albedo, n))
    h = down(height, n)
    gu, gv = slopes(h, size / n)
    if detail is not None:  # extra slopes that live only in the normal map
        gu, gv = gu + detail[0], gv + detail[1]
    nm = normal_from(gu * strength, gv * strength)
    lo, hi = height_range if height_range else (np.percentile(h, 0.4), np.percentile(h, 99.6))
    orm = np.stack([down(ao, n), down(rough, n), np.clip((h - lo) / (hi - lo), 0, 1)], -1)
    a8, n8, o8 = to8(c, rng), to8(nm * 0.5 + 0.5), to8(orm)
    sizes = [
        webp(a8, os.path.join(OUT, f'{name}_albedo.webp'), q[0]),
        webp(n8, os.path.join(OUT, f'{name}_normal.webp'), q[1]),
        webp(o8, os.path.join(OUT, f'{name}_orm.webp'), q[2]),
    ]
    mean = (c.reshape(-1, 3).mean(0) * 255).round().astype(int)
    m = srgb(down(albedo, n).reshape(-1, 3).mean(0)) * 255
    print('%-12s %d px  albedo %s (linear mean #%02x%02x%02x)  slope rms %.3f  rough %.2f  ao %.2f  height span %.1f mm  files %s kB' % (
        name, n, mean, *[int(round(x)) for x in m], float(np.sqrt((gu * gu + gv * gv).mean()) * strength), float(rough.mean()), float(ao.mean()),
        (hi - lo) * 1000, [s // 1024 for s in sizes]))
    preview(name, c, nm, orm, size)


def preview(name, c_srgb, nm, orm, size, sun=(0.75, 0.35, 0.5)):
    """Lit picture (1:1 crop) and a 3 x 3 repeat, the right way up."""
    from PIL import Image
    n = c_srgb.shape[0]
    s = np.asarray(sun, dtype=F)
    s = s / np.linalg.norm(s)
    v = np.asarray([0, -0.5, 0.86], dtype=F)
    hv = (s + v) / np.linalg.norm(s + v)
    alb = lin(c_srgb)
    ndl = np.clip(nm @ s, 0, 1)
    r = np.clip(orm[..., 1], 0.05, 1)
    a2 = r ** 4
    ndh = np.clip(nm @ hv, 0, 1)
    spec = 0.04 * a2 / (np.pi * (ndh * ndh * (a2 - 1) + 1) ** 2) / 4
    lit = (alb / np.pi * ndl[..., None] + (spec * ndl)[..., None]) * 6.5 + alb * orm[..., :1] * 0.75
    lit = lit * min(1, 0.42 / float(luma(lit).mean()))                # pale sets would be nothing but white
    pic = np.flipud(to8(srgb(lit)))
    k = min(n, 1000)
    crop = Image.fromarray(pic[-k:, :k])
    crop.save(os.path.join(SCRATCH, f'{name}_crop.png'))
    z = max(120, k // 3)
    crop.crop((0, k - z, z, k)).resize((z * 3, z * 3), Image.BICUBIC).save(os.path.join(SCRATCH, f'{name}_zoom.png'))
    small = Image.fromarray(pic).resize((420, 420), Image.LANCZOS)
    sheet = Image.new('RGB', (1260, 1260))
    for y in range(3):
        for x in range(3):
            sheet.paste(small, (x * 420, y * 420))
    sheet.save(os.path.join(SCRATCH, f'{name}_tiled.png'))


# ---------------------------------------------------------------- building blocks

def raster_stones(N, size, pos, rad, rng, sides=6, reach=(0.68, 1.04), aspect=(0.66, 1.0), z0=0.0, tilt=0.075,
                  shoulder=0.42, drop=0.42, power=2.2, dome=0.0, skip=None, turn=None):
    """Convex, slightly tilted stones seen from above, resolved like a depth buffer.
    Returns top height (-1 where there is none), owner index (-1) and `inner` (0 at the rim, 1 on the plateau)."""
    px = size / N
    count = len(pos)
    z0 = np.broadcast_to(np.asarray(z0, dtype=float), (count,))
    slope = rng.normal(0, 1, (count, 2)) * np.broadcast_to(np.asarray(tilt, dtype=float), (count,))[:, None]
    turn = rng.random(count) * 2 * np.pi if turn is None else turn
    shoulder = np.broadcast_to(np.asarray(shoulder, dtype=float), (count,))
    drop = np.broadcast_to(np.asarray(drop, dtype=float), (count,))
    asp = aspect[0] + (aspect[1] - aspect[0]) * rng.random(count)
    theta = 2 * np.pi * (np.arange(sides) + rng.random((count, sides)) * 0.85) / sides
    arm = reach[0] + (reach[1] - reach[0]) * rng.random((count, sides))
    top = np.full(N * N, -1.0, F)
    owner = np.full(N * N, -1, np.int32)
    inner_map = np.zeros(N * N, F)
    order = np.argsort(rad)
    if skip is not None:
        order = order[~skip[order]]
    budget = 6_000_000
    start = 0
    while start < len(order):
        # as many stones of similar size as fit the memory budget
        end = start + 1
        while end < len(order):
            w = int(np.ceil(1.12 * rad[order[min(end + 255, len(order) - 1)]] / px)) * 2 + 1
            if (end - start + 256) * w * w > budget:
                break
            end = min(end + 256, len(order))
        chunk = order[start:end]
        start = end
        r = rad[chunk]
        w = int(np.ceil(1.12 * r.max() / px)) * 2 + 1
        o = np.arange(w) - w // 2
        cx, cy = pos[chunk, 0] / px, pos[chunk, 1] / px
        ix, iy = np.floor(cx).astype(int), np.floor(cy).astype(int)
        e = lambda a: a[:, None, None]
        dx = (e(ix) + o[None, None, :] + 0.5 - e(cx)) * px
        dy = (e(iy) + o[None, :, None] + 0.5 - e(cy)) * px
        ca, sa = e(np.cos(turn[chunk])), e(np.sin(turn[chunk]))
        lx = (dx * ca + dy * sa) / e(r)
        ly = (-dx * sa + dy * ca) / e(r * asp[chunk])
        sd = np.full(lx.shape, -9.0)
        for k in range(sides):
            a = e(theta[chunk, k])
            np.maximum(sd, lx * np.cos(a) + ly * np.sin(a) - e(arm[chunk, k]), out=sd)
        inner = np.clip(-sd / e(shoulder[chunk]), 0, 1)
        z = e(z0[chunk]) + e(slope[chunk, 0]) * dx + e(slope[chunk, 1]) * dy - (1 - inner) ** power * e(drop[chunk]) * e(r)
        if dome:
            z = z - dome * e(r) * (lx * lx + ly * ly)
        flat = ((e(iy) + o[None, :, None]) % N) * N + ((e(ix) + o[None, None, :]) % N)
        flat = np.broadcast_to(flat, sd.shape)
        m = sd < 0
        f, zz, own = flat[m], z[m].astype(F), np.broadcast_to(e(chunk), sd.shape)[m]
        better = zz > top[f]
        f = f[better]
        top[f], owner[f], inner_map[f] = zz[better], own[better], inner[m][better]
    return top.reshape(N, N), owner.reshape(N, N), inner_map.reshape(N, N)


def jittered(size, cell, rng, stretch=1.0, amount=0.8):
    """Evenly spread random points on the torus."""
    nu = max(2, int(round(size / (cell * np.sqrt(stretch)))))
    nv = max(2, int(round(size / (cell / np.sqrt(stretch)))))
    i, j = np.meshgrid(np.arange(nu), np.arange(nv))
    u = (i + 0.5 * (j % 2) + 0.5 + (rng.random(i.shape) - 0.5) * amount) / nu
    v = (j + 0.5 + (rng.random(i.shape) - 0.5) * amount) / nv
    return np.mod(np.stack([u.ravel(), v.ravel()], 1), 1) * size


def facets(n, size, cell, rng, tilt=0.3, k=7, stretch=1.0, du=None, dv=None, sign=1):
    """Fracture surface in metres around zero: shallow scallops of random tilt that meet in ridges (sign 1) or
    grooves (sign -1). `stretch` > 1 makes them longer along u."""
    pts = jittered(size, cell, rng, stretch)
    count = len(pts)
    d, i = nearest(pts, size, n, k, du, dv)
    u, v = grid(n, size)
    if du is not None:
        u, v = u + du, v + dv
    g = np.clip(rng.normal(0, tilt, (count, 2)), -1.4 * tilt, 1.4 * tilt).astype(F)
    z = np.clip(rng.normal(0, 0.12 * tilt * cell, count), -0.2 * tilt * cell, 0.2 * tilt * cell).astype(F)
    bowl = 1.25 * tilt / cell
    best = None
    for j in range(k):
        c = i[..., j]
        p = z[c] + g[c, 0] * wrapped(u - pts[c, 0].astype(F), size) + g[c, 1] * wrapped(v - pts[c, 1].astype(F), size) + bowl * d[..., j] ** 2
        best = p if best is None else np.minimum(best, p)
    return (sign * (best - best.mean())).astype(F)


def cracks(n, size, rng, count, length, angles, spread=0.12, wander=0.05, kink=0.01):
    """Random broken lines on the torus. Returns distance to the nearest one (metres), its strength 0..1
    (tapering towards the ends) and its number."""
    px = size / n
    mask = np.zeros((n, n), bool)
    power = np.zeros((n, n), F)
    who = np.zeros((n, n), np.int32)
    for c in range(count):
        steps = int((length[0] + (length[1] - length[0]) * rng.random() ** 1.5) / px)
        home = angles[rng.integers(len(angles))] + rng.normal(0, spread)
        turn = np.cumsum(rng.normal(0, wander, steps) * (1 + 8 * (rng.random(steps) < kink)))
        drift = turn - np.linspace(0, turn[-1], steps) * 0.6
        ang = home + drift * 0.5
        u = rng.random() * n + np.cumsum(np.cos(ang))
        v = rng.random() * n + np.cumsum(np.sin(ang))
        t = np.linspace(-1, 1, steps)
        r, q = np.mod(v, n).astype(int) % n, np.mod(u, n).astype(int) % n
        mask[r, q] = True
        power[r, q] = (1 - np.abs(t) ** 3) * (0.35 + 0.65 * rng.random())
        who[r, q] = c
    pad = n // 8
    d, idx = ndimage.distance_transform_edt(~np.pad(mask, pad, mode='wrap'), return_indices=True)
    cut = slice(pad, -pad)
    ir, ic = (idx[0][cut, cut] - pad) % n, (idx[1][cut, cut] - pad) % n
    return (d[cut, cut] * px).astype(F), power[ir, ic], who[ir, ic]


def region_distance(mask, size, reach=0.5):
    """Euclidean distance in metres from every texel of `mask` to the nearest texel outside it, on the torus."""
    n = mask.shape[0]
    pad = min(n // 2, int(reach / size * n))
    big = np.pad(mask, pad, mode='wrap')
    d = ndimage.distance_transform_edt(big)
    return (d[pad:-pad, pad:-pad] * (size / n)).astype(F)


def rounded(mask, size, radius, reach=0.5):
    """Signed distance (positive inside) of a region whose outward corners are rounded by `radius`."""
    core = region_distance(mask, size, reach) > radius
    inside = region_distance(core, size, reach)
    outside = region_distance(~core, size, reach)
    return np.where(core, radius + inside, radius - outside).astype(F)


def trickle(h, size, rng, count, length, source=None, pull=0.9, jitter=0.25, smooth_m=0.012, fade=True):
    """Water running down the face (towards lower rows), steered by the relief. Returns how often each texel was wetted,
    scaled so that 1 is a well-used track."""
    n = h.shape[0]
    px = size / n
    gu, _ = slopes(blur(h, smooth_m, size), px)
    if source is None:
        u, v = rng.random(count) * n, rng.random(count) * n
    else:
        w = np.cumsum(source.ravel().astype(np.float64))
        at = np.searchsorted(w, rng.random(count) * w[-1])
        v, u = (at // n).astype(float), (at % n).astype(float) + rng.random(count)
    life = length * (0.25 + 0.75 * rng.random(count) ** 0.7) / px
    speed = np.zeros(count)
    acc = np.zeros(n * n)
    steps = int(life.max())
    strength = 0.5 + rng.random(count)
    idx, wts = [], []
    for s in range(steps):
        alive = s < life
        if not alive.any():
            break
        r, c = np.mod(v, n).astype(int) % n, np.mod(u, n).astype(int) % n
        speed = np.clip(speed * 0.86 - pull * gu[r, c] + rng.normal(0, jitter, count), -1.6, 1.6)
        idx.append((r * n + c)[alive])
        wts.append((strength * (np.minimum(1, (life - s) / (0.4 * life)) if fade else 1.0))[alive])
        u, v = u + speed, v - 1
        if len(idx) == 256:
            acc += np.bincount(np.concatenate(idx), np.concatenate(wts), n * n)
            idx, wts = [], []
    if idx:
        acc += np.bincount(np.concatenate(idx), np.concatenate(wts), n * n)
    acc = blur(acc.reshape(n, n).astype(F), 1.2 * px, size)
    return acc / (np.percentile(acc, 98) + 1e-9)


def spots(n, size, rng, count, r0, r1, ragged=0.35):
    """Lichen-like discs with ragged rims. Returns coverage 0..1 and a random value per disc."""
    pos, rad = scatter(rng, size, [(count, r0, r1)], spacing=0.8, rounds=4)
    u, v = grid(n, size)
    d, i = nearest(pos, size, n, 3)
    wob = noise(n, size, rng, r0 * 0.25, r1 * 1.2, 1.0)
    e = (d / rad[i].astype(F)).min(-1)
    pick = np.argmin(d / rad[i], -1)
    who = np.take_along_axis(i, pick[..., None], -1)[..., 0]
    cover = 1 - smooth(0.75, 1.0, e + ragged * 0.5 * wob)
    return cover, rng.random(len(pos)).astype(F)[who], e
