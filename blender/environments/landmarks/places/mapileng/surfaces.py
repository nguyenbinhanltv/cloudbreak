"""
Painters of the four layers of Mã Pì Lèng (KARST_VILLAGE in src/tracks/mapileng/surfaces.ts).
  tools/heavy.sh uv run --with numpy --with scipy --with pillow python blender/environments/landmarks/surfaces.py --set mapileng [--sheet out.png] [layer ...]
"""
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from paint import *          # noqa: F401,F403
from surfaces import result

PALE, FACE, DARK, RUST, CREAM = '#b6b4ac', '#8f9294', '#4d5154', '#9a7454', '#c6b69c'


def rubble(rows, seed, flat=1.75, jitter=.62, small=.16):
    """Flat stones laid on each other: cells of an uneven staggered grid, wider than high. Returns distance to the joint, stone number, and the place in the stone."""
    r = np.random.default_rng(seed)
    edges = random_edges(r, N, N / rows * .72, N / rows * 1.34)
    p, w = [], []
    for k in range(len(edges) - 1):
        h = edges[k + 1] - edges[k]
        x, end = r.uniform(0, 80), None
        xs = random_edges(r, N, h * .95, h * 3.0)
        for a, b in zip(xs[:-1], xs[1:]):
            m = r.random()
            if m < small:                                    # two small ones where a big one would lie
                p += [((a + b) / 2 + x, edges[k] + h * .27), ((a + b) / 2 + x + r.uniform(-14, 14), edges[k] + h * .77)]
                w += [r.uniform(.2, .5), r.uniform(.2, .5)]
            else:
                p.append(((a + b) / 2 + x + r.uniform(-.5, .5) * jitter * (b - a) * .4, edges[k] + h * (.5 + r.uniform(-.5, .5) * jitter * .55)))
                w.append((b - a) / h)
    p = np.array(p) % N
    q = np.concatenate([p + np.array([i, j]) * N for i in (-1, 0, 1) for j in (-1, 0, 1)])
    s = np.array([1 / flat, 1.0])
    wx, wy = (spectral(seed + 1, 2.2, 3, 60) - .5) * 26, (spectral(seed + 2, 2.2, 3, 60) - .5) * 18
    at = np.stack([X + wx, Y + wy], -1).reshape(-1, 2)
    d, i = cKDTree(q * s).query(at * s, k=2, workers=3)
    # Metres to the joint: half the difference of the distances over the distance of the two middles.
    a, b = q[i[:, 0]] * s, q[i[:, 1]] * s
    gap = (d[:, 1] ** 2 - d[:, 0] ** 2) / (2 * np.linalg.norm(a - b, axis=1) + 1e-6)
    rel = (at - q[i[:, 0]]) / 90
    return gap.reshape(N, N).astype(np.float32), (i[:, 0] % len(p)).reshape(N, N), rel[:, 0].reshape(N, N).astype(np.float32), rel[:, 1].reshape(N, N).astype(np.float32)


def drystone():
    """Dry wall of field limestone, 2.6 m: stones laid flat without mortar, black gaps, chinks, every face tilted its own way, white and yellow lichen."""
    fine, mid, big = spectral(401, .9, 26), spectral(402, 1.7, 6, 130), spectral(403, 2.3, 1, 14)
    gap, ids, u, v = rubble(11, 404)
    wide = 2.5 + 6 * hashed(ids, 405) * step(.35, .8, mid)
    e = gap - wide - (fine - .5) * 5
    body = step(-1.5, 5, e)
    dome = np.clip(e / 34, 0, 1) ** .55
    tx, ty = hashed(ids, 406) - .5, hashed(ids, 407) - .5
    # Flat breaks: every stone has two or three planes.
    facet = np.abs(tx * u * 1.6 + ty * v * 1.4 + (hashed(ids, 408) - .5) * .5)
    grain = nd.gaussian_filter(spectral(409, .8, 18), (2.6, 14), mode='wrap')
    grain = np.clip((grain - grain.mean()) / grain.std() * .2 + .5, 0, 1)
    h = body * (20 + 12 * hashed(ids, 410)) + dome * 13 + (tx * u + ty * v) * 26 * body - facet * 16 * body + mid * 5 + fine * 2.2 + grain * 2.5
    # Small stones wedged into the gaps.
    d, j = worley(900, 411, 2, jitter=.9)
    chink = step(3, 8, d[..., 1] - d[..., 0] - 2) * (1 - step(-6, 1, e)) * (hashed(j[..., 0], 412) > .30)
    h += chink * 9
    t, k = hashed(ids, 413), hashed(ids, 414)
    a = mix(full(FACE), PALE, t * .75)
    a = mix(a, '#74787b', step(.60, .74, k) * .8)
    a = mix(a, RUST, step(.90, .95, k) * .42)
    a = mix(a, CREAM, step(.86, .90, hashed(ids, 415)) * .5)
    a *= (.80 + .40 * fine)[..., None] * (.80 + .40 * mid)[..., None] * (.90 + .2 * grain)[..., None]
    a = mix(a, '#cbcabf', step(.62, .80, spectral(416, 1.4, 9, 120)) * .50 * body)
    a = mix(a, '#a99a54', step(.78, .88, spectral(417, 1.5, 10, 90)) * .45 * body)
    a = mix(a, DARK, step(.50, .85, big) * .25)
    a = np.clip(a * 1.10, 0, 1)
    a = mix(a, '#50533a', step(.60, .86, spectral(419, 2.1, 2) * .72 + (1 - dome) * .22) * .45)
    a = a * (.80 + .20 * dome)[..., None]
    a = mix(mix(full('#3a3833'), '#6d6c66', chink * .8), a, body)
    return result(a, h, .92 + .05 * fine, k=.30, cav=.040, cav_r=14)


def limestone():
    """Face of a single block, 2 m: rain-worn grey limestone with shallow flutes, pits, hair cracks, lichen, a few fresh scars."""
    fine, mid, big = spectral(431, .9, 24), spectral(432, 1.6, 5, 120), spectral(433, 2.3, 1, 9)
    flute = nd.gaussian_filter(spectral(434, 1.6, 3, 60), (20, 5), mode='wrap')
    flute = np.clip((flute - flute.mean()) / flute.std() * .2 + .5, 0, 1)
    d, _ = worley(34, 435)
    crack = 1 - step(.4, 2.6, d[..., 1] - d[..., 0] + (mid - .5) * 16 + 1.0)
    crack *= step(.44, .60, spectral(436, 2.2, 2))
    pits = scatter(620, 437, 2, 7) * step(.45, .65, mid)
    a = mix(full(FACE), PALE, step(.25, .8, big * .6 + mid * .4))
    a = mix(a, '#70757a', step(.52, .82, 1 - flute) * .55)
    a *= (.80 + .40 * fine)[..., None] * (.84 + .32 * mid)[..., None]
    a = mix(a, '#cccabf', step(.62, .78, spectral(438, 1.4, 10, 130)) * .5)
    a = mix(a, '#a79a5c', step(.80, .9, spectral(439, 1.5, 12, 110)) * .4)
    a = mix(a, CREAM, step(.74, .84, spectral(440, 2.2, 3)) * .4)
    a = mix(a, DARK, np.clip(crack * .8 + pits * .5, 0, 1))
    a = mix(a, '#4c4f45', step(.62, .95, blur(streaks(441, 80, .5), 4)) * .28)
    h = big * 22 + flute * 9 + mid * 12 + fine * 2.4 - crack * 9 - pits * 7
    return result(a, h, .90 + .06 * fine, k=.36, cav=.060, cav_r=11)


def rammed():
    """Rammed earth of the plateau, 3.15 m: seven lifts of 45 cm cast in boxes of 1.6 m, marks of the boards, stones in the earth, washed and cracked."""
    r = np.random.default_rng(451)
    big, mid, fine = spectral(452, 2.4, 1), spectral(453, 1.7, 6, 180), spectral(454, .9, 30)
    n = 7
    edge = np.linspace(0, N, n + 1)
    yy = (Y + (spectral(455, 2.4, 1, 10) - .5) * 14) % N
    row = np.clip(np.searchsorted(edge, yy, side='right') - 1, 0, n - 1)
    v = (yy - edge[row]) / (N / n)
    seam = np.minimum(v, 1 - v) * N / n
    ragged = spectral(456, 1.6, 8, 160)
    joint = (1 - step(1.5, 11, seam + (ragged - .5) * 17)) * step(.18, .50, spectral(457, 1.8, 2, 40))
    # The boxes: a plumb joint every half tile, shifted from lift to lift.
    off = np.array([.10, .52, .26, .74, .40, .02, .62])[row] * N
    bx = ((X + off + (spectral(458, 2.0, 2, 20) - .5) * 8) % (N / 2))
    box = np.minimum(bx, N / 2 - bx)
    plumb = (1 - step(1.0, 7, box + (ragged - .5) * 11)) * step(.30, .55, spectral(459, 1.9, 2, 30))
    ids = row * 7 + ((X + off) // (N / 2)).astype(int) % 2
    # Three boards on each side of the box leave faint lines.
    vb = (v * 3) % 1
    board = np.exp(-((np.minimum(vb, 1 - vb) * N / n / 3) / 2.2) ** 2) * step(.42, .66, spectral(460, 1.8, 3, 50)) * (1 - joint)
    thin = nd.gaussian_filter(spectral(461, .9, 12, 230), (2.2, 34), mode='wrap')
    thin = np.clip((thin - thin.mean()) / thin.std() * .2 + .5, 0, 1)
    tone = hashed(ids, 462)
    a = mix(full('#a88a63'), '#94744f', tone)
    a = mix(a, '#b8a27e', step(.66, 1, hashed(ids, 463)) * .55)
    a = mix(a, '#80664a', step(.45, .9, big) * .5)
    a *= (.85 + .28 * thin)[..., None] * (.86 + .28 * fine)[..., None] * (.88 + .24 * mid)[..., None]
    # Every lift is darker at its foot, where the earth was rammed hardest and the water stands.
    a *= (.90 + .14 * step(0, .8, 1 - v))[..., None]
    stones = np.maximum(scatter(300, 464, 2.5, 9) * step(.36, .6, mid), scatter(46, 465, 9, 20, 3) * .9)
    a = mix(a, mix(full('#a09a8c'), '#75736c', fine), stones * .8)
    straw = np.zeros((N, N), np.float32)
    for x, y, an, ln in zip(r.random(380) * N, r.random(380) * N, r.normal(0, .5, 380), r.uniform(8, 24, 380)):
        for t in np.linspace(0, 1, int(ln)):
            straw[int(y + np.sin(an) * ln * t) % N, int(x + np.cos(an) * ln * t) % N] = 1
    straw = np.clip(blur(straw, .7) * 2, 0, 1)
    a = mix(a, '#c4ab7a', straw * .45)
    d, _ = worley(20, 466)
    crack = (1 - step(.3, 2.4, d[..., 1] - d[..., 0] + (mid - .5) * 10 + 1.2)) * step(.52, .66, spectral(467, 2.2, 2))
    run = nd.gaussian_filter1d(joint, 26, axis=0, mode='wrap')
    a = mix(a, '#5d4733', np.clip(joint * .55 + plumb * .42 + crack * .8 + board * .22, 0, 1))
    a = mix(a, '#6b523a', np.clip(blur(streaks(468, 80, .4), 3) * .42 + run * .16, 0, 1))
    a = mix(a, '#c9b48e', step(.64, .92, spectral(469, 2.2, 2)) * .35)
    holes = np.zeros((N, N), np.float32)
    for j in range(n):                                       # putlog holes left by the bars of the box
        for q in ((.25, .75) if j % 2 else (.0, .5)):
            x = (q * N - off[int(edge[j]) + 3, 0] + N) % N
            holes = np.maximum(holes, 1 - step(7, 11, np.hypot((X - x + N / 2) % N - N / 2, (Y - edge[j] - 10 + N / 2) % N - N / 2)))
    holes *= step(.40, .50, spectral(470, 2, 2, 20))
    a = mix(a, '#3b2c1f', holes * .85)
    h = big * 10 + mid * 6 + thin * 3 + fine * 1.6 + stones * 5 - joint * 9 - plumb * 6 - board * 2.5 - crack * 5 - holes * 14 + tone * 6 + (1 - v) * 5
    return result(a, h, .95 + .04 * fine, k=.40, cav=.070, cav_r=11)


def yinyang():
    """Grey yin-yang tiles, 1.6 m: eight rows of small arched tiles over channels, fired grey, lichen and dust on the crowns, moss and leaves in the channels, slipped tiles. v grows up the slope."""
    n, m = 8, 13
    cw, rh = N / n, N / m
    u = ((X + (spectral(481, 2.2, 1, 6) - .5) * 12) / cw) % 1
    col = ((X + (spectral(481, 2.2, 1, 6) - .5) * 12) // cw).astype(int) % n
    up = np.abs(u - .5) < .29
    wob = hashed(col, 482)
    vv = (Y / rh + np.where(up, wob, wob + .5)) % m
    row = np.floor(vv).astype(int)
    v = vv - row
    ids = col * 40 + row + np.where(up, 0, 5000)
    jit = hashed(ids, 483) - .5
    q = np.clip(np.where(up, (u - .5) / .29 + jit * .16, ((u + .5) % 1 - .5) / .21), -1, 1)
    arch = np.sqrt(np.clip(1 - q * q, 0, 1))
    # Row 0 is the top of the picture and v grows downwards here: the lower end of a tile lies on the next one.
    edge = .92 + jit * .10
    lip = step(edge - .05, edge, v)
    lit = np.exp(-((v - edge + .07) / .035) ** 2)
    fine, mid = spectral(484, 1.0, 26), spectral(485, 1.8, 5, 110)
    h = np.where(up, 12 + arch * 40, 14 - arch * 14) + v * 10 - lip * 12 + jit * 7 + fine * 1.4
    a = mix(full('#6b6d6e'), '#828382', hashed(ids, 486))
    a = mix(a, '#8a7a6a', step(.86, .93, hashed(ids, 487)) * .5)
    a = mix(a, '#4c4e50', step(.74, .86, hashed(ids, 488)) * .7)
    a = mix(a, '#a3a199', step(.93, .96, hashed(ids, 489)) * .6)
    a *= (.82 + .36 * fine)[..., None] * (.84 + .3 * mid)[..., None]
    a = mix(a, '#b3b2a4', step(.56, .80, spectral(490, 1.5, 8, 110) * .8 + arch * up * .16) * .50)
    a = mix(a, '#8d8a55', step(.76, .88, spectral(491, 1.5, 9, 80)) * .4 * up)
    a = mix(a, '#4e5333', step(.54, .82, spectral(492, 2.0, 2) * .62 + np.where(up, 0, .22) + lip * .10) * .60)
    a = mix(a, '#6b5238', step(.62, .8, spectral(493, 1.7, 5, 60)) * np.where(up, 0, .55))
    a = a * np.where(up, .54 + .52 * arch, .78 - .24 * arch)[..., None] * (1 + .22 * lit * up)[..., None]
    a = mix(a, '#161614', np.maximum(lip * .72, (1 - step(0, .05, np.abs(np.abs(u - .5) - .29))) * .66))
    return result(a, h, .90 + .06 * fine, k=.27, cav=.035, cav_r=11)


PAINTERS = dict(drystone=drystone, limestone=limestone, rammed=rammed, yinyang=yinyang)
