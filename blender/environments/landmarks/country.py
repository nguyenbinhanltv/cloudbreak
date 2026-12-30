"""
Painters of the layers that villages and farms in the hills are made of (COUNTRY in src/world/landmarks/surfaces.ts).
  uv run --with numpy --with scipy --with pillow python blender/environments/landmarks/surfaces.py --set country [--sheet out.png]
"""
import numpy as np
from scipy import ndimage as nd
from paint import *          # noqa: F401,F403
from surfaces import result


def strands(seed, n, length, width, angle, spread, hues, layers=3, dark='#20180d', shade=(.5, 1.05)):
    """Heaps of dry stalks lying over each other. angle and spread in radians, sizes in pixels."""
    r = np.random.default_rng(seed)
    a = full(dark)
    h = np.zeros((N, N), np.float32)
    for layer in range(layers):
        k = shade[0] + (shade[1] - shade[0]) * layer / max(1, layers - 1)
        for _ in range(n):
            cx, cy = r.random(2) * N
            ln, wd, an = length * r.uniform(.6, 1.3) / 2, width * r.uniform(.7, 1.4), angle + r.normal(0, spread)
            c, s = np.cos(an), np.sin(an)
            hx, hy = int(abs(c) * ln + wd + 2), int(abs(s) * ln + wd + 2)
            gy, gx = np.mgrid[-hy:hy + 1, -hx:hx + 1].astype(np.float32)
            bend = r.uniform(-.10, .10) / ln
            p = gx * c + gy * s
            q = -gx * s + gy * c + bend * p * p
            m = (1 - step(wd - .9, wd + .5, np.abs(q))) * (np.abs(p) < ln)
            lit = 1 - .45 * np.clip(np.abs(q) / wd, 0, 1) ** 2
            col = rgb(hues[r.integers(len(hues))]) * k * r.uniform(.82, 1.14)
            ix = np.ix_((int(cy) + np.arange(-hy, hy + 1)) % N, (int(cx) + np.arange(-hx, hx + 1)) % N)
            a[ix] = a[ix] * (1 - m[..., None]) + col * lit[..., None] * m[..., None]
            h[ix] = h[ix] * (1 - m) + (layer * 9 + r.uniform(0, 6) + 4 * lit) * m
    return a, h


def earth():
    """Rammed earth wall, 3 m: lifts of about 37 cm, each with its own tone, pebbles, washed edges, cracks where it dried."""
    r = np.random.default_rng(301)
    big, mid, fine = spectral(302, 2.4, 1), spectral(303, 1.7, 6, 180), spectral(304, .9, 30)
    rows = np.linspace(0, N, 9) + np.concatenate([[0], r.uniform(-9, 9, 7), [0]])
    yy = (Y + (spectral(305, 2.4, 1, 12) - .5) * 22) % N
    row = np.clip(np.searchsorted(rows, yy, side='right') - 1, 0, 7)
    v = (yy - rows[row]) / (rows[row + 1] - rows[row])
    seam = np.minimum(v, 1 - v) * 128
    joint = (1 - step(1.0, 9.0, seam + (mid - .5) * 14)) * step(.30, .62, spectral(313, 1.8, 2, 40))
    # Fine layers inside every lift: the earth was poured and rammed again and again.
    thin = nd.gaussian_filter1d(spectral(306, .9, 10, 220), 44, axis=1, mode='wrap')
    thin = np.clip((thin - thin.mean()) / thin.std() * .2 + .5, 0, 1)
    tone = hashed(row, 307)
    a = mix(full('#a5794f'), '#b58d62', tone)
    a = mix(a, '#8c6747', step(.5, .9, big) * .45)
    a *= (.84 + .30 * thin)[..., None] * (.88 + .24 * fine)[..., None] * (.90 + .2 * mid)[..., None]
    pebbles = scatter(520, 308, 1.6, 6.5) * step(.32, .6, mid)
    a = mix(a, mix(full('#8e8472'), '#6c6152', fine), pebbles * .75)
    straw = np.zeros((N, N), np.float32)
    for x, y, an, ln in zip(r.random(420) * N, r.random(420) * N, r.normal(0, .5, 420), r.uniform(8, 26, 420)):
        for t in np.linspace(0, 1, int(ln)):
            straw[int(y + np.sin(an) * ln * t) % N, int(x + np.cos(an) * ln * t) % N] = 1
    straw = np.clip(blur(straw, .7) * 2.0, 0, 1)
    a = mix(a, '#c9a568', straw * .5)
    d, _ = worley(26, 309)
    crack = (1 - step(.3, 2.2, d[..., 1] - d[..., 0] + (mid - .5) * 9 + 1.2)) * step(.52, .64, spectral(310, 2.2, 2))
    a = mix(a, '#4a3220', np.maximum(crack * .85, joint * .42))
    wash = streaks(311, 70, .35)
    a = mix(a, '#6f4c30', wash * .35)
    a = mix(a, '#c8a274', step(.62, .9, spectral(312, 2.2, 2)) * .35)
    holes = np.zeros((N, N), np.float32)
    for x, j in ((N * .31, 2), (N * .83, 5)):    # putlog holes of the formwork
        holes = np.maximum(holes, 1 - step(8, 12, np.hypot((X - x + N / 2) % N - N / 2, Y - rows[j] - 6)))
    a = mix(a, '#4a3322', holes * .85)
    h = big * 9 + mid * 5 + thin * 3 + fine * 1.5 + pebbles * 3 - joint * 6 - crack * 4 - holes * 11 + tone * 3
    return result(a, h, .95 + .04 * fine, k=.36, cav=.075, cav_r=10)


def plank():
    """Old wall of upright planks, 2 m, eleven boards: rain-grey pohmu and pine, brown where it stays dry, gaps, knots, nail rows."""
    r = np.random.default_rng(321)
    edges = random_edges(r, N, 74, 116)
    col = np.clip(np.searchsorted(edges, X, side='right') - 1, 0, len(edges) - 2)
    d = np.minimum(X - edges[col], edges[col + 1] - X)
    gap = 1 - step(1.4, 4.6, d + (spectral(322, 1.8, 3, 30) - .5) * 3)
    rnd = hashed(col, 323)
    off = (rnd * N).astype(int)
    g = nd.gaussian_filter1d(spectral(324, .55, 50), 46, axis=0, mode='wrap')
    g = np.clip((g - g.mean()) / g.std() * .2 + .5, 0, 1)
    wave = spectral(325, 2.2, 2, 14)
    xx = (X * 1.0 + (wave - .5) * 26).astype(int) % N
    grain = g[(Y.astype(int) + off) % N, xx]
    ring = .5 + .5 * np.sin((X + (wave - .5) * 90 + rnd * 300) * .28)
    fine, mid = spectral(326, 1.0, 26), spectral(327, 1.8, 4, 90)
    knots = np.zeros((N, N), np.float32)
    for c in range(len(edges) - 1):
        for _ in range(r.integers(1, 4)):
            x, y, q = r.uniform(edges[c] + 16, edges[c + 1] - 16), r.random() * N, r.uniform(4, 9)
            dy = (Y - y + N / 2) % N - N / 2
            knots = np.maximum(knots, 1 - step(q * .6, q * 1.5, np.hypot(X - x, dy * .62)))
    dry = step(.50, .92, nd.gaussian_filter1d(spectral(328, 2.0, 1, 30), 60, axis=0, mode='wrap') * .55 + rnd * .55)
    a = mix(full('#877c6d'), '#6f6457', hashed(col, 332))
    a = mix(a, mix(full('#7d5f45'), '#654a35', hashed(col, 329)), dry * .75)
    a *= (.66 + .52 * grain)[..., None] * (.92 + .12 * ring)[..., None] * (.90 + .2 * fine)[..., None]
    a = mix(a, '#30231a', knots * .75)
    a = mix(a, '#3b3329', streaks(330, 90, .5) * .5)
    a = mix(a, '#5d6146', step(.66, .88, spectral(331, 2.1, 2)) * .35)
    nails = np.zeros((N, N), np.float32)
    for c in range(len(edges) - 1):
        for y in (N * .12, N * .62):
            nails = np.maximum(nails, 1 - step(1.6, 3.4, np.hypot(X - (edges[c] + edges[c + 1]) / 2 - 12, Y - y)))
    run = np.clip(nd.gaussian_filter1d(nails, 20, axis=0, mode='wrap') * 9, 0, 1)
    a = mix(a, '#5a3520', np.maximum(nails, run * .45))
    a = mix(a, '#120d09', gap)
    h = grain * 3.4 + ring * .8 - gap * 11 + (rnd - .5) * 7 + mid * 1.4 - knots * 1.5
    return result(a, h, .84 + .10 * fine, k=.42, cav=.075, cav_r=8)


def greytile():
    """Yin-yang roof tiles, 1.6 m: eight columns of small half-round tiles, two layers, dark as old slate, lichen and moss. v grows up the slope."""
    n, m = 8, 14
    cw, rh = N / n, N / m
    u = (X / cw) % 1
    col = (X // cw).astype(int)
    up = np.abs(u - .5) < .27                                                     # the covering tile; the channel lies between
    wob = (hashed(col, 341) - .5) * .5
    vv = (Y / rh + np.where(up, wob, wob + .5)) % m
    row = np.floor(vv).astype(int)
    v = vv - row
    ids = col * 40 + row + np.where(up, 0, 5000)
    jit = (hashed(ids, 342) - .5)
    q = np.where(up, (u - .5) / .27 + jit * .10, ((u + .5) % 1 - .5) / .23)
    q = np.clip(q, -1, 1)
    arch = np.sqrt(np.clip(1 - q * q, 0, 1))
    lip = step(.90 + jit * .06, .97 + jit * .06, v)
    fine, mid = spectral(343, 1.0, 26), spectral(344, 1.8, 5, 110)
    h = np.where(up, 12 + arch * 38, 14 - arch * 14) + v * 9 - lip * 10 + jit * 5 + fine * 1.2
    a = mix(full('#4f4d48'), '#605d57', hashed(ids, 345))
    a = mix(a, '#6b5d4f', step(.84, .92, hashed(ids, 346)) * .45)
    a = mix(a, '#3c3b38', step(0, .2, .2 - hashed(ids, 347)) * .6)
    a *= (.80 + .40 * fine)[..., None] * (.84 + .3 * mid)[..., None]
    a = mix(a, '#8f8f81', step(.64, .84, spectral(348, 1.5, 8, 110) * .8 + arch * up * .14) * .38)     # lichen on the crowns
    a = mix(a, '#4a5128', step(.52, .80, spectral(349, 2.0, 2) * .62 + np.where(up, 0, .22) + lip * .10) * .62)
    a = a * np.where(up, .46 + .66 * arch, .62 - .30 * arch)[..., None]
    a = mix(a, '#141311', np.maximum(lip * .75, (1 - step(0, .05, np.abs(np.abs(u - .5) - .27))) * .7))
    return result(a, h, .90 + .06 * fine, k=.26, cav=.035, cav_r=11)


def fibro():
    """Fibre-cement roofing, 2 m: eleven waves, laps of the sheets, black algae in the valleys, pale crests, moss at the laps. v grows up the slope."""
    w = .5 + .5 * np.cos(X / N * 11 * 2 * np.pi)
    fine, mid = spectral(361, .9, 30), spectral(362, 1.8, 4, 120)
    lap = np.exp(-(((Y - 250) / 2.6) ** 2))
    below = step(0, 130, 130 - ((Y - 250) % N))
    side = np.exp(-((X - 420) / 2.4) ** 2)
    a = mix(full('#a5a29a'), '#8d8a82', spectral(363, 2.2, 1))
    a *= (.90 + .2 * fine)[..., None] * (.90 + .2 * mid)[..., None]
    algae = step(.40, .80, spectral(364, 2.1, 2) * .55 + (1 - w) * .22 + streaks(365, 110, .5) * .30 + below * .10)
    a = mix(a, '#35332e', algae * .72)
    a = mix(a, '#575b38', step(.60, .84, spectral(366, 2.0, 3) * .7 + below * .22 + (1 - w) * .08) * .6)
    a = mix(a, '#b9b7ad', step(.72, .84, spectral(367, 1.4, 10, 130)) * .4 * w)
    hooks = np.zeros((N, N), np.float32)
    for i in range(0, 11, 2):
        hooks = np.maximum(hooks, 1 - step(3, 6, np.hypot((X - i * N / 11 + N / 2) % N - N / 2, Y - 205)))
    run = np.clip(nd.gaussian_filter1d(hooks, 26, axis=0, mode='wrap') * 9, 0, 1)
    a = mix(a, '#6e4328', np.maximum(hooks * .9, run * .4))
    a = mix(a, '#1e1c19', np.clip(lap * .85 + side * .6, 0, 1))
    a = a * (.70 + .36 * w)[..., None]
    h = w * 30 + hooks * 5 - lap * 6 - side * 5 + mid * 1.6 + fine * .8
    return result(a, h, .90 + .06 * fine, k=.46, cav=.022, cav_r=18)


def thatch():
    """Thatch of palm leaf and grass, 2 m: five courses of stalks hanging down the slope, frayed lower edges, grey on top, moss. v grows up the slope."""
    a, h = strands(371, 5200, 190, 2.4, np.pi / 2, .10, ['#a08a62', '#8c7650', '#7a6a50', '#9c927c', '#b09a6c', '#6a5a42'], layers=3, dark='#1c150d', shade=(.55, 1.0))
    n = 5
    ragged = nd.gaussian_filter1d(spectral(372, .6, 30), 5, axis=0, mode='wrap')
    ragged = (ragged - ragged.mean()) / ragged.std() * .05
    v = (Y / N * n + ragged[(np.zeros_like(Y).astype(int) + 7), X.astype(int)] * 1.6 + (spectral(373, 2.2, 1, 9) - .5) * .3) % 1
    lip = step(.90, .985, v)
    a = a * (.58 + .52 * v)[..., None]
    a = mix(a, '#100c07', lip * .8)
    a = mix(a, '#6c6a5e', step(.45, .85, spectral(374, 2.2, 1)) * .45)
    a = mix(a, '#474d26', step(.62, .85, spectral(375, 2.1, 2)) * .5)
    return result(a, h * .5 + v * 22 - lip * 20, .95, k=.34, cav=.04, cav_r=10)


def straw():
    """Rice straw, 1.5 m, heaped and combed by the rain."""
    a, h = strands(381, 4200, 230, 2.2, np.pi / 2, .42, ['#d6b56c', '#c49f55', '#e2c688', '#b38c46', '#cdb27a', '#a07a3a'], layers=3, dark='#3a2a12', shade=(.52, 1.06))
    tone = spectral(382, 2.2, 1)
    a = a * (.80 + .36 * tone)[..., None]
    a = mix(a, '#7d6a4a', step(.6, .9, spectral(383, 2.2, 2)) * .4)
    return result(a, h * .6 + tone * 10, .92, k=.36, cav=.05, cav_r=9)


def bark():
    """Bark of forest wood, 1 m, grain along v: long plates and deep furrows, grey lichen, the red-brown inner bark."""
    wx = (spectral(391, 2.2, 2, 24) - .5) * 60
    d, i = worley(150, 392, 2)
    # Cells drawn out along the trunk.
    src_y, src_x = (Y * .30) % N, (X + wx) % N
    r = np.random.default_rng(393)
    n = 26
    pts = np.stack([(np.arange(n * 3) % n + r.random(n * 3) * .8) * N / n, r.random(n * 3) * N * .5], -1)
    from scipy.spatial import cKDTree
    q = np.concatenate([pts + np.array([a, b]) * np.array([N, N * .5]) for a in (-1, 0, 1) for b in (-1, 0, 1)])
    dd, ii = cKDTree(q).query(np.stack([src_x, (Y * .5) % (N * .5)], -1).reshape(-1, 2), k=2, workers=3)
    edge = (dd[:, 1] - dd[:, 0]).reshape(N, N).astype(np.float32)
    ids = (ii[:, 0] % len(pts)).reshape(N, N)
    fine, mid = spectral(394, .9, 30), spectral(395, 1.7, 6, 130)
    fibre = nd.gaussian_filter1d(spectral(396, .5, 40), 16, axis=0, mode='wrap')
    fibre = np.clip((fibre - fibre.mean()) / fibre.std() * .2 + .5, 0, 1)
    plate = step(2, 15, edge + (mid - .5) * 10)
    a = mix(full('#75685a'), '#5e5146', hashed(ids, 397))
    a *= (.72 + .5 * fibre)[..., None] * (.86 + .28 * fine)[..., None]
    a = mix(mix(full('#2a1c14'), '#5a3522', mid), a, plate)
    a = mix(a, '#a3a392', step(.62, .78, spectral(398, 1.6, 7, 110)) * .55 * plate)
    a = mix(a, '#4b5228', step(.66, .86, spectral(399, 2.0, 2)) * .45)
    h = plate * 16 + fibre * 4 + mid * 4 + fine * 1.2 + hashed(ids, 400) * 5
    return result(a, h, .93, k=.36, cav=.05, cav_r=9)


def bamboo():
    """Wall of flattened bamboo, 1.2 m: strips of 4 cm woven in twill, two over two under, bleached and smoked."""
    n = 30
    u, v = X / N * n, Y / N * n
    iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
    over = ((iu + iv) % 4) < 2
    fu, fv = u % 1 - .5, v % 1 - .5
    phase = np.where(over, (u - iv) % 4, (v - iu) % 4)
    rise = np.sin(np.clip(phase / 2, 0, 1) * np.pi)
    acr = np.where(over, fv, fu)
    ids = np.where(over, iv * 97 + 5, iu * 89 + 3001)
    strip = 1 - step(.39, .485, np.abs(acr))
    fibre_u = nd.gaussian_filter1d(spectral(411, .4, 70), 14, axis=1, mode='wrap')
    fibre_v = nd.gaussian_filter1d(spectral(412, .4, 70), 14, axis=0, mode='wrap')
    f = np.where(over, fibre_u, fibre_v)
    f = np.clip((f - f.mean()) / f.std() * .2 + .5, 0, 1)
    fine = spectral(413, 1.0, 30)
    a = mix(full('#b89a63'), '#cdb482', hashed(ids, 414))
    a = mix(a, '#93703f', step(.7, .85, hashed(ids, 415)) * .7)
    a = mix(a, '#8d8a74', step(.75, .9, hashed(ids, 416)) * .6)
    a *= (.74 + .42 * f)[..., None] * (.92 + .14 * fine)[..., None] * (.78 + .24 * rise)[..., None]
    node = np.where(over, (u + hashed(ids, 417) * 9) % 9, (v + hashed(ids, 417) * 9) % 9)
    a = mix(a, '#6e5330', (1 - step(.05, .16, np.abs(node - 4.5))) * .7)
    a = mix(full('#20160c'), a, strip)
    a = mix(a, '#4c3d2a', streaks(418, 80, .5) * .5)
    a = mix(a, '#6b6250', step(.55, .9, spectral(419, 2.2, 1)) * .4)
    return result(a, strip * (6 + 6 * rise) + f * 1.6, .72 + .16 * fine, k=.40, cav=.09, cav_r=7)


PAINTERS = dict(earth=earth, plank=plank, greytile=greytile, fibro=fibro, thatch=thatch, straw=straw, bark=bark, bamboo=bamboo)
