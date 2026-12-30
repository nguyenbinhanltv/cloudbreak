"""
Paints the tileable surfaces of everything people built on the pass and packs them into three tall atlases
(one square per surface) that the renderer turns into a texture array.

  uv run --with numpy --with scipy --with pillow python blender/environments/landmarks/surfaces.py [--sheet out.png] [name ...]
  … surfaces.py --set country            the layers that villages and farms add (COUNTRY in surfaces.ts, painted by country.py)
  … surfaces.py --set <id>               the layers of one place: the SurfaceSet in src/tracks/<id>/surfaces.ts, painted by
                                         places/<id>/surfaces.py, which has a PAINTERS table like the one below

albedo.webp  sRGB colour
normal.webp  R,G = normal (OpenGL), B = roughness
mask.webp    R = cavity (1 open surface, 0 deep joint), G = metalness, or glow of windows in the picture layers

The order and the tile sizes are read from src/world/landmarks/surfaces.ts, which is the single source.
Names after the options paint only these layers again and keep the others of the set as they are.
"""
import re
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, str(Path(__file__).parent))
from paint import *            # noqa: E402,F403
import pictures               # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
SIZE = 512


def result(albedo, height, rough, metal=None, k=0.5, cav=0.10, cav_r=9):
    if np.ndim(rough) == 0:
        rough = np.full((N, N), rough, np.float32)
    if metal is None:
        metal = np.zeros((N, N), np.float32)
    return dict(albedo=np.clip(albedo, 0, 1), normal=normals(height, k), rough=np.clip(rough, 0.04, 1), cavity=cavity(height, cav_r, cav), aux=np.clip(metal, 0, 1))


# ------------------------------------------------------------------------------------------------ masonry

def brick():
    """Long flat hand-made bricks, 2 m: 25 courses of 8 cm, 28 cm long, now and then a header, thick pale lime joints."""
    r = np.random.default_rng(11)
    rows = np.linspace(0, N, 26)
    cols = []
    for i in range(25):
        w = []
        while sum(w) < N - 40:
            w.append(r.uniform(66, 84) if r.random() < 0.14 else r.uniform(138, 158))
        w = np.array(w) * N / sum(w)
        cols.append(np.concatenate([[0], np.cumsum(w)]) + r.uniform(0, 150))
    wob = (spectral(1, 2.2, 3, 60) - 0.5) * 12
    wob2 = (spectral(2, 2.2, 3, 60) - 0.5) * 12
    ids, d, lu, lv = courses(rows, cols, wob, wob2, 7)
    fine = spectral(3, 1.0, 24)
    mid = spectral(4, 1.6, 8, 160)
    worn = hashed(ids, 5)                            # some bricks are eaten back
    edge = d - 5.2 - (mid - 0.5) * 8
    body = step(-1.0, 3.6, edge)
    pits = step(0.68, 0.86, spectral(6, 0.8, 40)) * step(0.45, 0.7, mid)
    height = body * (6.0 - 6.5 * step(0.74, 1.0, worn)) + (hashed(ids, 7) - 0.5) * 2.2 * body - pits * 3.2 * body + fine * 2.0 + mid * 2.2
    t, q = hashed(ids, 8), hashed(ids, 14)
    a = mix(full('#855a48'), '#9c6c55', t)
    a = mix(a, '#775d55', step(0.62, 0.70, q) * 0.85)                               # purple-brown
    a = mix(a, '#7d746b', step(0.80, 0.84, q) * 0.85)                               # burnt grey
    a = mix(a, '#4e3d38', step(0.91, 0.93, q) * 0.8)
    a = mix(a, '#ad6640', step(0.0, 0.05, 0.05 - t) * 0.8)                          # a fresh one
    a *= (0.80 + 0.40 * fine)[..., None] * (0.86 + 0.28 * mid)[..., None]
    lime = mix(full('#b3aa98'), '#8d8472', spectral(9, 1.4, 6)) * (0.82 + 0.36 * fine)[..., None]
    a = mix(lime, a, body)
    smear = step(0.62, 0.84, spectral(10, 2.0, 3)) * step(0.35, 0.65, mid)          # mortar washed over the face
    a = mix(a, '#aca08c', smear * 0.42)
    soot = step(0.52, 0.82, spectral(12, 2.3, 2)) * (0.45 + 0.55 * step(0.3, 0.7, mid))
    a = mix(a, '#322c28', soot * 0.58)
    green = step(0.60, 0.86, spectral(13, 2.2, 2) * 0.72 + (1 - body) * 0.28)
    a = mix(a, '#4c4f2c', green * 0.5)
    rough = 0.88 + 0.1 * fine - 0.1 * soot
    return result(a, height, rough, k=0.42, cav=0.085, cav_r=9)


def plaster():
    """Lime plaster that has seen a century of rain, 4 m: stained cream, black mould, cracks, flaked spots."""
    big, mid, fine = spectral(21, 2.6, 1), spectral(22, 1.8, 6, 200), spectral(23, 0.9, 30)
    a = mix(full('#c2b69c'), '#a99b7f', big)
    a = mix(a, '#d2c9b4', step(0.55, 0.9, mid) * 0.6)
    a = mix(a, '#b48f5c', step(0.62, 0.86, spectral(24, 2.4, 2)) * 0.5)              # the old ochre wash
    d, _ = worley(46, 25)
    crack = 1 - step(0.4, 2.2, (d[..., 1] - d[..., 0]) + (mid - 0.5) * 7 + 1.5)
    crack *= step(0.48, 0.62, spectral(26, 2.2, 2))
    flake = step(0.735, 0.765, spectral(27, 2.0, 3) * 0.8 + mid * 0.2)
    a = mix(a, '#8d7f6c', flake * 0.8)
    drip = streaks(28, 90, 0.6)
    mould = step(0.42, 0.78, spectral(29, 2.0, 2, 90) * 0.62 + drip * 0.42 + fine * 0.10)
    a = mix(a, '#3a3630', mould * 0.80)
    a = mix(a, '#565a35', step(0.6, 0.85, spectral(30, 2.3, 2)) * 0.45)
    a *= (0.88 + 0.24 * fine)[..., None]
    a = mix(a, '#2d2822', crack * 0.8)
    height = mid * 3.0 + fine * 1.3 - flake * 4.5 - crack * 3.4 + big * 4
    return result(a, height, 0.9 - 0.08 * mould + 0.05 * fine, k=0.5, cav=0.11, cav_r=8)


def concrete():
    """Bunker concrete, 3 m: boards of the formwork, blow holes, lime runs, rust, black algae."""
    r = np.random.default_rng(31)
    big, mid, fine = spectral(32, 2.4, 1), spectral(33, 1.6, 8, 200), spectral(34, 0.8, 40)
    edges = random_edges(r, N, 52, 84)
    row = np.clip(np.searchsorted(edges, (Y + (spectral(35, 2.4, 1, 6) - 0.5) * 7) % N, side='right') - 1, 0, len(edges) - 2)
    lift = hashed(row, 36)
    dy = np.minimum(Y - edges[row], edges[row + 1] - Y)
    seam = 1 - step(0.5, 3.4, dy + (mid - 0.5) * 4)
    grain = nd.gaussian_filter1d(spectral(37, 0.8, 16), 26, axis=1, mode='wrap')
    grain = (grain - grain.mean()) / grain.std() * 0.18 + 0.5
    holes = scatter(420, 38, 1.0, 4.2) * step(0.35, 0.6, big)
    a = mix(full('#918d83'), '#7b776d', big)
    a = mix(a, '#a5a196', step(0.5, 0.85, mid) * 0.55)
    a *= (0.90 + 0.14 * lift)[..., None] * (0.90 + 0.2 * grain)[..., None] * (0.92 + 0.16 * fine)[..., None]
    drip = streaks(39, 100, 0.55)
    a = mix(a, '#33312c', drip * 0.62)
    a = mix(a, '#b9b4a6', streaks(41, 60, 0.25) * 0.42)
    rust = step(0.74, 0.9, spectral(43, 2.2, 3)) * step(0.4, 0.8, streaks(44, 50, 0.7) + 0.3)
    a = mix(a, '#7a4a2b', rust * 0.55)
    a = mix(a, '#474b2b', step(0.62, 0.86, spectral(45, 2.2, 2)) * 0.5)
    a = mix(a, '#25231f', np.maximum(holes * 0.8, seam * 0.45))
    height = lift * 2.0 + grain * 1.8 + mid * 1.8 + fine * 0.8 - holes * 4 - seam * 2.2
    return result(a, height, 0.9 - 0.16 * drip, k=0.5, cav=0.12, cav_r=7)


def masonry():
    """Viaduct walls, 6 m: granite blocks in uneven courses, rock-faced, dark joints, lime runs and moss."""
    r = np.random.default_rng(51)
    rows = random_edges(r, N, 78, 112)               # 0.46 to 0.66 m
    cols = [random_edges(r, N, 92, 215) + r.uniform(0, N) for _ in range(len(rows) - 1)]
    wx, wy = (spectral(52, 2.2, 3, 80) - 0.5) * 18, (spectral(53, 2.2, 3, 80) - 0.5) * 16
    ids, d, lu, lv = courses(rows, cols, wx, wy, 11)
    fine, mid = spectral(54, 1.1, 20), spectral(55, 1.7, 7, 120)
    chip = spectral(56, 1.5, 14, 160)
    edge = d - 5.0 - (chip - 0.5) * 10
    body = step(-1.0, 5.0, edge)
    pillow = step(0, 34, edge)
    height = body * 7 + pillow * (7 + 6 * hashed(ids, 57)) + mid * 8 * pillow + fine * 2.6
    t, q = hashed(ids, 58), hashed(ids, 59)
    a = mix(full('#8a8478'), '#a09a8c', t)
    a = mix(a, '#6f6c66', step(0.62, 0.72, q) * 0.8)
    a = mix(a, '#9b8468', step(0.86, 0.92, q) * 0.65)
    a = mix(a, '#575550', step(0.0, 0.12, 0.12 - t) * 0.8)
    a *= (0.76 + 0.48 * fine)[..., None] * (0.84 + 0.32 * mid)[..., None]
    joint = mix(full('#4b463c'), '#7d7667', spectral(60, 1.6, 5))
    a = mix(joint, a, body)
    lime = streaks(61, 80, 0.32) * step(0.3, 0.7, mid + 0.2)
    a = mix(a, '#b5b0a2', lime * 0.40)
    dark = step(0.44, 0.80, spectral(62, 2.2, 2) * 0.7 + streaks(63, 110, 0.5) * 0.42)
    a = mix(a, '#2e2c27', dark * 0.62)
    moss = step(0.56, 0.80, spectral(64, 2.0, 2) * 0.66 + (1 - body) * 0.26 + mid * 0.12)
    a = mix(a, '#474c25', moss * 0.62)
    return result(a, height, 0.92 - 0.12 * dark + 0.04 * fine, k=0.34, cav=0.06, cav_r=12)


def fieldstone():
    """Rampart of rounded mountain stones, 3 m: fitted without mortar, deep black joints, lichen."""
    fine, mid = spectral(211, 1.0, 20), spectral(212, 1.7, 6, 120)
    wx, wy = (spectral(213, 2.4, 2, 24) - 0.5) * 20, (spectral(214, 2.4, 2, 24) - 0.5) * 18
    d, i = worley(121, 215, 2, jitter=0.86)
    small, j = worley(484, 216, 2, jitter=0.9)
    big = hashed(i[..., 0], 217) > 0.24                                             # some stones are heaps of small ones
    edge = np.where(big, d[..., 1] - d[..., 0], np.minimum(small[..., 1] - small[..., 0], d[..., 1] - d[..., 0]))
    ids = np.where(big, i[..., 0], j[..., 0] + 1000)
    edge = warp(edge, wx, wy)
    ids = ids[((Y + wy) % N).astype(int) % N, ((X + wx) % N).astype(int) % N]
    e = edge - 6 - (mid - 0.5) * 8
    body = step(-1, 7, e)
    dome = np.sqrt(np.clip(e / 46, 0, 1))
    height = body * 6 + dome * (17 + 9 * hashed(ids, 218)) + mid * 6 + fine * 2
    t, q = hashed(ids, 219), hashed(ids, 220)
    a = mix(full('#77705f'), '#8b857a', t)
    a = mix(a, '#625e55', step(0.62, 0.72, q) * 0.8)
    a = mix(a, '#8d7759', step(0.85, 0.9, q) * 0.6)
    a *= (0.78 + 0.44 * fine)[..., None] * (0.84 + 0.32 * mid)[..., None]
    a = mix(a, '#a9a898', step(0.66, 0.84, spectral(221, 1.5, 7, 90)) * 0.55 * body)
    a = mix('#25291f', a, body)
    a = mix(a, '#494d28', step(0.56, 0.82, spectral(222, 2.1, 2) * 0.68 + (1 - dome) * 0.22) * 0.6)
    a = mix(a, '#35322c', step(0.55, 0.85, spectral(223, 2.2, 2)) * 0.45)
    return result(a, height, 0.92 + 0.04 * fine, k=0.30, cav=0.055, cav_r=13)


def dressed():
    """Cut stone, 2.4 m: four identical-height courses of 0.6 m with a joint every 0.6 to 0.9 m. One course = 1/4 of v."""
    r = np.random.default_rng(71)
    rows = np.linspace(0, N, 5)
    cols = []
    for i in range(4):
        e = np.linspace(0, N, 5) + np.concatenate([[0], r.uniform(-34, 34, 3), [0]])
        cols.append(e + (i % 2) * 128)
    wx = (spectral(72, 2.2, 3, 60) - 0.5) * 5
    ids, d, lu, lv = courses(rows, cols, wx, wx * 0, 6)
    fine, mid = spectral(73, 1.0, 26), spectral(74, 1.7, 6, 120)
    tool = nd.gaussian_filter1d(spectral(75, 0.6, 60), 9, axis=0, mode='wrap')
    tool = np.clip((tool - tool.mean()) / tool.std() * 0.2 + 0.5, 0, 1)
    edge = d - 2.6 - (mid - 0.5) * 6
    body = step(-0.8, 3.0, edge)
    height = body * 7 + step(0, 16, edge) * 3 + tool * 2.2 + mid * 2.4 + fine
    t = hashed(ids, 76)
    a = mix(full('#a19a8b'), '#87817a', t)
    a *= (0.84 + 0.32 * fine)[..., None] * (0.90 + 0.2 * tool)[..., None] * (0.86 + 0.28 * mid)[..., None]
    a = mix(full('#4d483e'), a, body)
    a = mix(a, '#393731', step(0.48, 0.82, spectral(77, 2.2, 2) * 0.7 + streaks(78, 60, 0.5) * 0.4) * 0.6)
    a = mix(a, '#50542c', step(0.6, 0.82, spectral(79, 2.1, 2) * 0.72 + (1 - body) * 0.22) * 0.55)
    return result(a, height, 0.88 + 0.06 * fine, k=0.42, cav=0.085, cav_r=9)


def paving():
    """Worn flagstones, 3 m, wet moss in the joints."""
    r = np.random.default_rng(81)
    rows = random_edges(r, N, 120, 190)
    cols = [random_edges(r, N, 130, 300) + r.uniform(0, N) for _ in range(len(rows) - 1)]
    wx, wy = (spectral(82, 2.2, 3, 60) - 0.5) * 16, (spectral(83, 2.2, 3, 60) - 0.5) * 16
    ids, d, _, _ = courses(rows, cols, wx, wy, 14)
    fine, mid = spectral(84, 1.0, 20), spectral(85, 1.7, 5, 120)
    edge = d - 5 - (mid - 0.5) * 9
    body = step(-1, 5, edge)
    height = body * (6 + 4 * hashed(ids, 86)) + step(0, 26, edge) * 2.4 + mid * 2.6 + fine * 1.2
    t = hashed(ids, 87)
    a = mix(full('#8d877b'), '#a39c8c', t)
    a = mix(a, '#726c64', step(0.7, 0.8, hashed(ids, 88)) * 0.7)
    a *= (0.82 + 0.36 * fine)[..., None] * (0.84 + 0.32 * mid)[..., None]
    a = mix(mix(full('#3f3b2f'), '#4c5226', step(0.35, 0.6, spectral(89, 1.8, 4))), a, body)
    a = mix(a, '#4b4f2b', step(0.58, 0.82, spectral(90, 2.2, 2) * 0.72 + (1 - body) * 0.2) * 0.55)
    a = mix(a, '#39352e', step(0.55, 0.85, spectral(91, 2.2, 2)) * 0.45)
    return result(a, height, 0.82 - 0.22 * (1 - body) + 0.08 * fine, k=0.42, cav=0.07, cav_r=10)


# ------------------------------------------------------------------------------------------------ roofs and walls

def tile():
    """Clay roof tiles, 2 m: ten columns by eight rows, each tile overlapping the one below. v grows up the slope."""
    cw, rh = N / 10, N / 8
    rowf = Y / rh
    row = np.floor(rowf).astype(int)
    col = np.floor((X + (row % 2) * cw * 0.5) / cw).astype(int) % 10
    ids = row * 10 + col
    u = ((X + (row % 2) * cw * 0.5) / cw) % 1
    v = rowf % 1                                       # 0 at the top of a row, 1 at the lower lip (row 0 is the picture top)
    prof = 0.5 - 0.5 * np.cos(u * 2 * np.pi * 2)
    prof = np.power(prof, 0.8) * (0.6 + 0.4 * (np.abs(u - 0.5) < 0.42))
    seam = 1 - step(0.0, 0.055, np.minimum(u, 1 - u))
    drop = (hashed(ids, 101) - 0.5) * 0.05
    lip = step(0.93 + drop, 0.985 + drop, v)
    fine, mid = spectral(102, 1.0, 22), spectral(103, 1.8, 4, 80)
    height = prof * 9 + v * 13 - lip * 17 - seam * 5 + (hashed(ids, 104) - 0.5) * 4 + fine * 1.0
    t = hashed(ids, 105)
    a = mix(full('#9c6250'), '#855346', t)
    a = mix(a, '#b98466', step(0.86, 0.93, t) * 0.7)
    a = mix(a, '#5d3a30', step(0.0, 0.14, 0.14 - t) * 0.75)
    a *= (0.82 + 0.36 * fine)[..., None] * (0.84 + 0.30 * mid)[..., None]
    a = mix(a, '#332a25', step(0.48, 0.82, spectral(106, 2.1, 2) * 0.72 + v * 0.16 + (1 - prof) * 0.16) * 0.70)
    a = mix(a, '#6a6b4a', step(0.66, 0.84, spectral(107, 1.9, 4)) * 0.40)
    a = mix(a, '#241c18', np.maximum(lip * 0.75, seam * 0.45))
    return result(a, height, 0.86 + 0.08 * fine, k=0.30, cav=0.055, cav_r=10)


def tin():
    """Corrugated sheet, 2 m: 26 waves, laps every metre with rows of nails, rust creeping from laps and nails. Neutral, to be tinted."""
    wave = 0.5 + 0.5 * np.cos(X / N * 26 * 2 * np.pi)
    fine, mid = spectral(111, 1.0, 24), spectral(112, 1.8, 5, 120)
    lap = np.exp(-(((Y % 512) - 256) / 2.2) ** 2)
    below = step(0, 90, 90 - ((Y - 256) % 512))
    nails = np.zeros((N, N), np.float32)
    for j in range(2):
        for i in range(13):
            cx, cy = (i * 2 + 0.5) * N / 26, 256 + 512 * j - 18
            nails = np.maximum(nails, 1 - step(2.5, 5.0, np.hypot((X - cx + 512) % N - 512, Y - cy)))
    side = np.exp(-((((X + 200) % N) - 512) / 2.0) ** 2)
    run = nd.gaussian_filter1d(nails, 24, axis=0, mode='wrap') * 9
    rust = step(0.52, 0.80, spectral(113, 2.1, 3) * 0.62 + below * 0.14 + run * 0.22 + (1 - wave) * 0.08 + side * 0.2)
    a = mix(full('#c9ccca'), '#b2b5b3', mid) * (0.9 + 0.2 * fine)[..., None]
    a = mix(a, '#8e8d88', step(0.5, 0.85, spectral(114, 2.2, 2)) * 0.6)
    a = mix(a, mix(full('#8a5433'), '#5a3524', fine), rust * 0.82)
    a = mix(a, '#4a4a40', streaks(115, 60, 0.4) * 0.4)
    a = mix(a, '#3a332c', np.clip(lap * 0.7 + side * 0.5, 0, 1))
    a = a * (0.66 + 0.40 * wave)[..., None]
    height = wave * 17 + nails * 4 - lap * 5 - side * 4 + mid * 1.0 + fine * 0.4
    return result(a, height, 0.52 + 0.36 * rust + 0.08 * fine, metal=0.12 * (1 - rust), k=0.55, cav=0.035, cav_r=12)


def render():
    """Painted render on houses, 4 m, near white so that the wall colour comes from the vertices."""
    big, mid, fine = spectral(121, 2.4, 1), spectral(122, 1.7, 6, 160), spectral(123, 0.8, 40)
    a = mix(full('#e9e6df'), '#d8d4ca', big)
    a *= (0.95 + 0.10 * fine)[..., None]
    a = mix(a, '#a8a49b', streaks(124, 90, 0.45) * 0.17)
    a = mix(a, '#8b8778', step(0.62, 0.92, spectral(125, 2.2, 2)) * 0.34)
    chip = step(0.76, 0.785, spectral(126, 2.0, 4) * 0.8 + mid * 0.2)
    a = mix(a, '#a59d8d', chip * 0.7)
    height = mid * 1.8 + fine * 1.0 - chip * 2.6
    return result(a, height, 0.86 + 0.08 * fine, k=0.5, cav=0.10, cav_r=8)


def wood():
    """Painted planks, 2 m: eleven boards running along u, scuffed to the grey wood. Neutral, to be tinted."""
    r = np.random.default_rng(131)
    n = 11
    v = Y / N * n
    row = np.floor(v).astype(int)
    off = r.random(n) * N
    xx = (X + off[row]) % N
    butt = np.exp(-((xx - 512) / 1.8) ** 2)
    ids = row * 2 + (xx > 512)
    f = v % 1
    seam = 1 - step(0.0, 0.075, np.minimum(f, 1 - f) + (spectral(132, 1.6, 8, 90) - 0.5) * 0.02)
    grain = nd.gaussian_filter1d(spectral(133, 0.5, 40), 30, axis=1, mode='wrap')
    grain = np.clip((grain - grain.mean()) / grain.std() * 0.2 + 0.5, 0, 1)
    fine, mid = spectral(134, 1.0, 24), spectral(135, 1.8, 5, 100)
    bare = step(0.60, 0.72, spectral(136, 1.9, 4) * 0.55 + grain * 0.30 + seam * 0.16 + mid * 0.1)
    a = mix(full('#e2dfd8'), '#cbc7be', hashed(ids, 137)) * (0.92 + 0.16 * mid)[..., None]
    a = mix(a, mix(full('#8b8071'), '#5d5449', grain), bare * 0.85)
    a = mix(a, '#6a6355', streaks(138, 30, 0.4) * 0.35)
    a = mix(a, '#231f1a', np.clip(seam * 0.85 + butt * 0.7, 0, 1))
    height = (1 - seam) * 6 + grain * 1.8 - bare * 1.6 - butt * 3 + (hashed(ids, 139) - 0.5) * 2 + step(0, .3, np.minimum(f, 1 - f)) * 2
    return result(a, height, 0.58 + 0.34 * bare + 0.05 * fine, k=0.40, cav=0.09, cav_r=8)


def paint():
    """Coated steel, 2 m: clean enamel with dust, faint runs and a few chips. Neutral, to be tinted."""
    big, mid, fine = spectral(141, 2.4, 1), spectral(142, 1.8, 6, 160), spectral(143, 0.8, 50)
    a = mix(full('#eceae5'), '#dedbd4', big) * (0.97 + 0.06 * fine)[..., None]
    a = mix(a, '#a39d90', streaks(144, 80, 0.26) * 0.26)
    chip = step(0.86, 0.875, spectral(145, 1.6, 8) * 0.8 + fine * 0.2)
    a = mix(a, '#6b4632', chip * 0.8)
    height = mid * 0.7 + fine * 0.25 - chip * 1.0
    return result(a, height, 0.36 + 0.16 * mid + 0.4 * chip, k=0.4, cav=0.12, cav_r=8)


def steel():
    """Galvanised steel, 2 m, dull grey with a spangle and rust at the edges."""
    d, i = worley(2600, 151)
    fine, mid = spectral(152, 0.9, 40), spectral(153, 1.9, 4, 100)
    t = hashed(i[..., 0], 154)
    a = mix(full('#8c9296'), '#a3a8aa', t) * (0.90 + 0.2 * mid)[..., None]
    rust = step(0.64, 0.84, spectral(155, 2.0, 3) * 0.7 + mid * 0.25)
    a = mix(a, mix(full('#7b4a2e'), '#503325', fine), rust * 0.75)
    a = mix(a, '#55544f', streaks(156, 60, 0.4) * 0.45)
    height = mid * 1.0 + fine * 0.5 + rust * fine * 2
    return result(a, height, 0.46 + 0.12 * t + 0.34 * rust, metal=0.85 * (1 - rust) * (1 - 0.5 * streaks(156, 60, 0.4)), k=0.4, cav=0.10, cav_r=7)


def mirror():
    """Road mirror, 1 m: polished metal with a film of dust and dried drops."""
    film = spectral(231, 2.0, 2, 40)
    drops = scatter(260, 232, 1.2, 4.5) * step(0.4, 0.7, film)
    a = mix(full('#dfe4e6'), '#b9bcb8', step(0.55, 0.9, film) * 0.5)
    a = mix(a, '#c2bfb2', drops * 0.5)
    rough = 0.045 + 0.10 * step(0.5, 0.9, film) + 0.25 * drops
    return result(a, film * 0.4, rough, metal=np.full((N, N), 1.0, np.float32), k=0.2, cav=0.0)


def track():
    """Railway track seen from above: 4.8 m across (u) by 2.4 m along (v), four concrete sleepers in granite ballast."""
    d, i = worley(5200, 161)
    fine = spectral(162, 1.0, 20)
    t = hashed(i[..., 0], 163)
    dome = np.clip(1 - d[..., 0] / 11, 0, 1)
    a = mix(full('#665341'), '#a08a72', t) * (0.42 + 0.75 * np.sqrt(dome))[..., None]
    a = mix(a, '#6e5238', step(0.55, 0.9, hashed(i[..., 0], 164)) * 0.35)
    height = dome * 9 + t * 4
    x = np.abs(X / N - 0.5) * 4.8                      # metres from the axis
    y = ((Y / N) * 4 % 1 - 0.5) * 0.6                  # metres from the sleeper axis
    jag = (fine - 0.5) * 0.03
    s = (1 - step(0.93, 0.97, x + jag)) * (1 - step(0.10, 0.125, np.abs(y) + jag))
    con = mix(full('#a39d92'), '#8a8478', spectral(165, 1.8, 4)) * (0.85 + 0.3 * fine)[..., None]
    a = mix(a, con, s)
    height = height * (1 - s) + s * (13 + fine)
    stain = np.exp(-((x - 0.53) / 0.16) ** 2)          # rust from the rails
    a = mix(a, '#5d3c27', stain * (0.35 + 0.3 * fine))
    oil = np.exp(-(x / 0.3) ** 2) * 0.4
    a = mix(a, '#2c2925', oil)
    a = mix(a, '#4f5430', step(1.35, 2.2, x) * step(0.45, 0.75, spectral(166, 1.8, 3)) * 0.75)
    return result(a, height, 0.92, k=0.40, cav=0.07, cav_r=9)


def weave():
    """Bamboo basket work sealed with dark resin, 1 m: strips of 2.6 cm, over and under."""
    n = 38
    u, v = X / N * n, Y / N * n
    iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
    over = ((iu + iv) % 2) == 0
    fu, fv = u % 1 - 0.5, v % 1 - 0.5
    along = np.where(over, fu, fv)
    across = np.where(over, fv, fu)
    ids = np.where(over, iv * 97 + 5, iu * 89 + 7)
    strip = 1 - step(0.36, 0.47, np.abs(across))
    height = strip * (5 + 5 * np.cos(along * np.pi)) + spectral(171, 0.9, 40) * 1.2
    fibre = nd.gaussian_filter1d(spectral(172, 0.4, 60), 9, axis=1, mode='wrap')
    fibre = np.clip((fibre - fibre.mean()) / fibre.std() * 0.2 + 0.5, 0, 1)
    a = mix(full('#8a6a45'), '#a78458', hashed(ids, 173)) * (0.8 + 0.4 * fibre)[..., None]
    a = mix(full('#2a1d14'), a, strip)
    pitch = step(0.40, 0.72, spectral(174, 2.0, 2))
    a = mix(a, '#33241a', pitch * 0.7)
    return result(a, height, 0.70 - 0.28 * pitch, k=0.36, cav=0.09, cav_r=8)


def cloth():
    """Woven cloth and tarpaulin, 1 m, soft creases. Neutral, to be tinted."""
    n = 170
    thread = 0.5 + 0.25 * np.cos(X / N * n * 2 * np.pi) + 0.25 * np.cos(Y / N * n * 2 * np.pi)
    d, _ = worley(26, 181)
    crease = 1 - step(0, 26, d[..., 1] - d[..., 0])
    fold = spectral(182, 2.6, 2, 14)
    a = mix(full('#e6e3dc'), '#d2cec5', fold) * (0.94 + 0.08 * thread)[..., None]
    a = mix(a, '#8d887b', step(0.6, 0.9, spectral(183, 2.2, 2)) * 0.35)
    height = fold * 34 + thread * 0.7 + crease * 3
    return result(a, height, 0.84, k=0.5, cav=0.03, cav_r=20)


def hedge():
    """Dense garden foliage, 2 m, for hedges, creepers on masonry and garden trees seen from far."""
    out_a = full('#141a0b')
    out_h = np.zeros((N, N), np.float32)
    r = np.random.default_rng(191)
    leaf = ['#4d6a26', '#5f7d2f', '#3c5620', '#73913f', '#8aa24e', '#2f451b']
    for layer in range(3):
        n = [900, 900, 700][layer]
        for _ in range(n):
            cx, cy = r.random(2) * N
            ln, wd, an = r.uniform(24, 46), r.uniform(9, 17), r.uniform(0, 2 * np.pi)
            k = int(ln)
            gy, gx = np.mgrid[-k:k + 1, -k:k + 1].astype(np.float32)
            p = (gx * np.cos(an) + gy * np.sin(an)) / ln
            q = (-gx * np.sin(an) + gy * np.cos(an)) / wd
            e = np.abs(q) - np.sqrt(np.clip(1 - p * p, 0, 1)) * (0.75 - 0.35 * p) * (np.abs(p) < 1)
            m = (1 - step(-0.10, 0.03, e)) * (np.abs(p) < 0.98)
            c = rgb(leaf[r.integers(len(leaf))]) * (0.45 + 0.30 * layer) * r.uniform(0.8, 1.15)
            shade = 1 - 0.22 * (1 - step(0.0, 0.09, np.abs(q))) + 0.18 * p
            ys, xs = (int(cy) + np.arange(-k, k + 1)) % N, (int(cx) + np.arange(-k, k + 1)) % N
            ix = np.ix_(ys, xs)
            out_a[ix] = out_a[ix] * (1 - m[..., None]) + c * shade[..., None] * m[..., None]
            out_h[ix] = out_h[ix] * (1 - m) + (layer * 12 + 10 + 5 * (1 - np.abs(q)) + 4 * p) * m
    return result(out_a, out_h, 0.62, k=0.20, cav=0.045, cav_r=14)


PAINTERS = dict(brick=brick, plaster=plaster, concrete=concrete, masonry=masonry, dressed=dressed, paving=paving, tile=tile, tin=tin,
                render=render, wood=wood, fieldstone=fieldstone, mirror=mirror, paint=paint, steel=steel, track=track, weave=weave, cloth=cloth, hedge=hedge,
                facade=pictures.facade, train=pictures.train)


def surface_set(which):
    """(layers, painters, folder of the pictures) of the common set, of `country`, or of a place."""
    if which == 'common':
        text, name = (ROOT / 'src/world/landmarks/surfaces.ts').read_text(), 'SURFACES'
        painters, folder = PAINTERS, 'landmarks'
    else:
        shared = which == 'country'
        text = (ROOT / ('src/world/landmarks/surfaces.ts' if shared else f'src/tracks/{which}/surfaces.ts')).read_text()
        name = 'COUNTRY' if shared else re.search(r'export const (\w+): SurfaceSet', text)[1]
        script = Path(__file__).parent / ('country.py' if shared else f'places/{which}/surfaces.py')
        import importlib.util
        spec = importlib.util.spec_from_file_location(f'surfaces_{which}', script)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        painters = module.PAINTERS
    text = text[text.index(f'const {name}'):]
    if which != 'common':
        folder = re.search(r"folder: '([\w/]+)'", text)[1]
    block = re.split(r'^ *\],?;?$', text, maxsplit=1, flags=re.M)[0]
    return re.findall(r"^\s*\{ name: '(\w+)', tile: ([\d.]+)", block, re.M), painters, ROOT / 'public/textures' / folder


def small(a):
    im = a.reshape(SIZE, N // SIZE, SIZE, N // SIZE, *a.shape[2:]).mean((1, 3))
    return im


def paint_layer(job):
    which, name = job
    p = surface_set(which)[1][name]()
    n = small(p['normal'].astype(np.float32))
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    lin = np.power(np.clip(p['albedo'], 0, 1), 2.2).astype(np.float32)
    albedo = np.power(small(lin), 1 / 2.2)
    third = small(p['rough'].astype(np.float32))
    normal = np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, third], -1)
    mask = np.stack([small(p['cavity'].astype(np.float32)), small(p['aux'].astype(np.float32)), np.zeros((SIZE, SIZE), np.float32)], -1)
    # Row 0 becomes v = 0, so that v grows upwards without flipping at upload time.
    return tuple((np.clip(q[::-1], 0, 1) * 255 + 0.5).astype(np.uint8) for q in (albedo, normal, mask))


def main():
    from concurrent.futures import ProcessPoolExecutor
    args = sys.argv[1:]
    sheet = None
    if '--sheet' in args:
        i = args.index('--sheet')
        sheet = args[i + 1]
        del args[i:i + 2]
    which = 'common'
    if '--set' in args:
        i = args.index('--set')
        which = args[i + 1]
        del args[i:i + 2]
    layers, painters, OUT = surface_set(which)
    names = [n for n, _ in layers]
    missing = [n for n in names if n not in painters]
    if missing:
        raise SystemExit(f'no painter for {missing}')
    todo = args or names
    with ProcessPoolExecutor(3) as pool:
        done = dict(zip(todo, pool.map(paint_layer, [(which, n) for n in todo])))
    OUT.mkdir(parents=True, exist_ok=True)
    for k, (file, quality) in enumerate((('albedo', 84), ('normal', 88), ('mask', 82))):
        path = OUT / f'{file}.webp'
        tall = np.zeros((SIZE * len(names), SIZE, 3), np.uint8)
        if args and path.exists():
            old = np.asarray(Image.open(path).convert('RGB'))
            tall[:min(len(old), len(tall))] = old[:len(tall)]
        for i, name in enumerate(names):
            if name in done:
                tall[i * SIZE:(i + 1) * SIZE] = done[name][k]
        Image.fromarray(tall).save(path, quality=quality, method=6)
        print(file, f'{path.stat().st_size / 1024:.0f} KB')
    if sheet:
        light = np.array([-0.55, 0.62, 0.56])
        light /= np.linalg.norm(light)
        cols = 6
        cells = []
        for name in todo:
            a, n, m = (q[::-1].astype(np.float32) / 255 for q in done[name])
            nn = np.dstack([n[..., 0] * 2 - 1, n[..., 1] * 2 - 1])
            nz = np.sqrt(np.clip(1 - (nn ** 2).sum(-1), 0.01, 1))
            lam = np.clip(nn[..., 0] * light[0] + nn[..., 1] * light[1] + nz * light[2], 0, 1)
            c = np.power(a, 2.2) * (lam * 1.5 + 0.35 * m[..., :1].squeeze(-1))[..., None]
            cells.append((np.clip(np.power(c, 1 / 2.2), 0, 1) * 255).astype(np.uint8))
        while len(cells) % cols:
            cells.append(np.zeros((SIZE, SIZE, 3), np.uint8))
        rows = [np.concatenate(cells[i:i + cols], 1) for i in range(0, len(cells), cols)]
        Image.fromarray(np.concatenate(rows, 0)).save(sheet)


if __name__ == '__main__':
    main()
