"""
Painters of the layers that only Khau Phạ has (HARVEST in src/tracks/khaupha/surfaces.ts).
  uv run --with numpy --with scipy --with pillow python blender/environments/landmarks/surfaces.py --set khaupha [--sheet out.png]
"""
import numpy as np
from scipy import ndimage as nd
from paint import *          # noqa: F401,F403
from surfaces import result
from country import strands


def shingle():
    """Roof of split pơ mu boards, 2.4 m: three courses, each board 20 to 45 cm wide and more than a metre long, weathered to silver. v grows up the slope."""
    r = np.random.default_rng(501)
    rows = 3
    fine, mid = spectral(502, .9, 30), spectral(503, 1.8, 4, 100)
    wob = (spectral(504, 2.0, 2, 40) - .5)
    course = N / rows
    low = np.zeros((N, N), np.float32)                   # distance above the lower edge of the board on top, in pixels
    ids = np.zeros((N, N), np.int64)
    side = np.zeros((N, N), np.float32)
    xx = (X + wob * 7) % N
    for k in range(rows):
        e = random_edges(r, N, 84, 190)
        c = np.clip(np.searchsorted(e, xx, side='right') - 1, 0, len(e) - 2)
        edge = (k + 1) * course + r.uniform(-24, 24, len(e))[c] + (spectral(510 + k, 1.2, 14, 160) - .5) * 14
        up = (edge - Y) % N                               # rows grow downwards in the picture
        near = (up >= 0) & (up < course * 1.35)
        d = np.minimum(xx - e[c], e[c + 1] - xx)
        # A board covers what lies under it from its lower edge upwards, until the next course covers it in turn.
        take = near & ((low == 0) | (up < low))
        low = np.where(take, up + .01, low); ids = np.where(take, c + 40 * k + 1, ids); side = np.where(take, d, side)
    tone, kind, off = hashed(ids, 505), hashed(ids, 506), (hashed(ids, 507) * N).astype(int)
    g = nd.gaussian_filter1d(spectral(508, .5, 46), 52, axis=0, mode='wrap')
    g = np.clip((g - g.mean()) / g.std() * .22 + .5, 0, 1)
    bend = (spectral(509, 2.2, 2, 12) - .5) * 24
    grain = g[(Y.astype(int) + off) % N, (X + bend + off).astype(int) % N]
    a = mix(full('#a9a59a'), '#7f7a70', tone)
    a = mix(a, '#8f7358', step(.80, .90, kind) * .75)     # one that was put in later is still brown
    a = mix(a, '#5e594f', (1 - step(.10, .18, kind)) * .7)
    a *= (.62 + .62 * grain)[..., None] * (.90 + .2 * fine)[..., None] * (.88 + .22 * mid)[..., None]
    crack = (1 - step(.13, .24, grain)) * step(.4, .7, hashed(ids, 511))
    a = mix(a, '#2c2822', crack * .75)
    gap = 1 - step(1.5, 5.5, side + (fine - .5) * 3)
    end = 1 - step(2, 9, low)                             # the sawn lower end, dark with rain
    a = mix(a, '#4b453b', (1 - step(8, 90, low + mid * 40)) * .42)
    a = mix(a, '#b9b8ab', step(.62, .80, spectral(512, 1.5, 7, 110)) * .40)
    a = mix(a, '#5d6440', step(.64, .86, spectral(513, 2.0, 2) + (1 - step(0, 120, low)) * .10) * .5)
    under = step(course * .93, course * 1.0, low)         # shade of the board above
    a = mix(a, '#16130f', np.clip(np.maximum(gap * .92, under * .85), 0, 1))
    a = mix(a, '#c9c4b6', end * (1 - gap) * .25)
    h = (1 - low / (course * 1.35)) * 34 + grain * 4 + tone * 8 - gap * 14 - crack * 5
    return result(a, h, .90 + .07 * fine, k=.30, cav=.04, cav_r=10)


def hide():
    """Skin of a water buffalo, 1.2 m: slate grey with brown, folds and pores, sparse black hair lying backwards."""
    d, i = worley(900, 521, 3)
    fold = step(1, 11, d[..., 1] - d[..., 0] + (spectral(522, 1.6, 8, 160) - .5) * 9)
    fine, mid, big = spectral(523, .8, 40), spectral(524, 1.8, 5, 120), spectral(525, 2.4, 1)
    a = mix(full('#4a4541'), '#5c524a', big)
    a = mix(a, '#38332f', step(.5, .8, mid) * .6)
    a *= (.80 + .36 * fine)[..., None] * (.90 + .12 * fold)[..., None]
    hair, hh = strands(526, 1500, 46, 1.2, .10, .30, ['#1d1a18', '#2a2521', '#3b332c', '#6a5c4c'], layers=1, dark='#000000', shade=(1, 1))
    m = step(.02, .10, hair.max(-1)) * step(.30, .62, spectral(527, 1.8, 3, 90))
    a = mix(a, hair, m[..., None] * .22)
    a = mix(a, '#86745c', step(.60, .88, spectral(528, 2.0, 2)) * .34)       # dust and dried mud
    return result(a, fold * 3 + mid * 6 + fine * 2 + m * .8, .70 + .22 * fine, k=.34, cav=.05, cav_r=9)


def grain():
    """Paddy spread to dry, 1.2 m, drawn into furrows with a wooden rake. The furrows run along v."""
    n = 15
    wob = (spectral(541, 2.2, 1, 7) - .5) * 26
    f = .5 + .5 * np.cos((X + wob) / N * n * 2 * np.pi)
    a, h = strands(542, 5200, 15, 3.0, np.pi / 2, .9, ['#d8b265', '#c79d4c', '#e4c680', '#b58a3f', '#cfae6d', '#9d7734'], layers=3, dark='#6d4f22', shade=(.62, 1.05))
    straw, hs = strands(543, 90, 120, 1.7, np.pi / 2, .7, ['#e2cb8c', '#c8ab62'], layers=1, dark='#000000', shade=(1, 1))
    m = step(.02, .1, straw.max(-1))
    a = mix(a, straw, m[..., None] * .8)
    a *= (.74 + .34 * f)[..., None] * (.90 + .22 * spectral(544, 2.2, 1))[..., None]
    return result(a, f * 26 + h * .45 + m * 5, .95, k=.30, cav=.035, cav_r=12)


PAINTERS = dict(shingle=shingle, hide=hide, grain=grain)
