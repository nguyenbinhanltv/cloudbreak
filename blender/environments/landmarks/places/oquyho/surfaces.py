"""
Painters of the layers that only Ô Quy Hồ has (HOANG_LIEN in src/tracks/oquyho/surfaces.ts).
  uv run --with numpy --with scipy --with pillow python blender/environments/landmarks/surfaces.py --set oquyho [--sheet out.png]
"""
import numpy as np
from scipy import ndimage as nd
from paint import *          # noqa: F401,F403
from surfaces import result


def shingle():
    """Split pơ mu shingles, 2 m: six courses, boards of 14 to 26 cm, silver from the weather, brown where a course covers
    them, warped, cracked along the grain, some slipped, moss that starts at the butts. v grows up the slope."""
    r = np.random.default_rng(701)
    rows = np.linspace(0, N, 7)
    cols = [random_edges(r, N, 66, 132) + r.uniform(0, 100) for _ in range(6)]
    wob = (spectral(702, 2.4, 2, 12) - .5) * 5
    ids, _, lu, lv = courses(rows, cols, wob, 0, 0)
    slip = (hashed(ids, 703) - .5)
    late = step(.90, .97, hashed(ids, 704))                 # a board that has slid down
    low = .945 + slip * .10 + late * .05                      # where the board ends, 1 = the line of the course
    rag = (spectral(705, 1.4, 20, 300, 1, .25) - .5) * .035
    end = step(low - .010, low + .010, lv + rag + (lu - .5) * (hashed(ids, 720) - .5) * .09)             # beyond the butt one sees the board below
    side = np.minimum(lu, 1 - lu)
    w = 98.0
    tight = hashed(ids, 721)
    gap = 1 - step(.2 + 1.2 * tight, 1.8 + 3.0 * tight, side * w + (spectral(706, 1.8, 3, 40) - .5) * 2.4)
    off = (hashed(ids, 707) * N).astype(int)
    g = nd.gaussian_filter1d(spectral(708, .5, 60), 52, axis=0, mode='wrap')
    g = np.clip((g - g.mean()) / g.std() * .2 + .5, 0, 1)
    lean = (hashed(ids, 709) - .5) * .24
    grain = g[(Y.astype(int) + off) % N, (X + lean * (lv - .5) * 170 + (spectral(710, 2.2, 2, 14) - .5) * 20).astype(int) % N]
    split = step(.80, .93, grain) * step(.45, .7, hashed(ids, 711)) * step(.25, .75, lv)
    fine, mid = spectral(712, 1.0, 26), spectral(713, 1.8, 4, 100)
    t, q = hashed(ids, 714), hashed(ids, 715)
    a = mix(full('#8f897e'), '#5b554c', t)
    a = mix(a, '#a39c90', step(.80, .9, q) * .6)
    a = mix(a, '#6e5138', step(.0, .14, .14 - q) * .85)      # a new board
    a = mix(a, '#4a4037', step(.40, .02, lv) * .62)          # always wet below the course above
    a *= (.60 + .62 * grain)[..., None] * (.88 + .24 * fine)[..., None] * (.86 + .28 * mid)[..., None]
    a = mix(a, '#231c16', split * .8)
    a = mix(a, '#c0bbae', step(.72, .95, grain) * step(.5, .9, lv) * .24)
    lichen = step(.66, .80, spectral(716, 1.3, 9, 130) * .75 + spectral(717, 2.2, 1, 8) * .3)
    a = mix(a, '#a9ab98', lichen * .42)
    moss = step(.52, .78, spectral(718, 2.0, 2) * .66 + step(.62, 1, lv) * .22 + step(.10, 0, lv) * .12)
    a = mix(a, mix(full('#4f5627'), '#6a6a34', fine), moss * .72)
    dark = np.maximum(gap * .86, end * .84)
    a = mix(a, '#14100c', dark)
    curl = (lu - .5) ** 2 * 4 * (hashed(ids, 719) - .3) * 7
    h = lv * 22 * (1 - end) + curl + grain * 3 + (t - .5) * 5 - split * 5 - gap * 12 + moss * 3 + mid * 1.5
    return result(a, h, .86 + .10 * fine, k=.40, cav=.055, cav_r=9)


def granite():
    """Grey granite picked by hand, 2.4 m, without joints: crystals, rows of pick marks, rain runs, rust from the biotite, thin lichen."""
    r = np.random.default_rng(731)
    fine, mid, big = spectral(732, .6, 60), spectral(733, 1.6, 6, 160), spectral(734, 2.4, 1, 10)
    d, i = worley(46000, 735)
    grain = hashed(i[..., 0], 736)
    a = mix(full('#96928a'), '#a8a49b', big)
    a = mix(a, '#c5c1b8', step(.70, .86, grain) * .40)
    a = mix(a, '#4c4a47', step(.17, .06, grain) * .55)
    a = mix(a, '#a9907c', step(.955, .985, grain) * .5)
    # The pick strikes in rows that lean one way and then the other.
    pits = np.zeros((N, N), np.float32)
    yy = 0.0
    k = 0
    while yy < N - 6:
        x = r.uniform(0, 14)
        lean = .55 if k % 2 else -.55
        while x < N:
            ln = r.uniform(7, 17)
            for t in np.linspace(0, 1, 9):
                pits[int(yy + ln * t + r.normal(0, .6)) % N, int(x + lean * ln * t) % N] = 1 - abs(t - .5)
            x += r.uniform(7, 15)
        yy += r.uniform(14, 21)
        k += 1
    pits = np.clip(blur(pits, 1.5) * 6, 0, 1) * (.35 + .65 * step(.32, .6, mid))
    a *= (.86 + .22 * fine)[..., None] * (.88 + .24 * mid)[..., None] * (1 - .20 * pits)[..., None]
    a = mix(a, '#4b4a42', blur(streaks(737, 90, .36), 2) * .34)
    a = mix(a, '#8a6644', streaks(739, 60, .05) * .32)
    lichen = step(.70, .82, spectral(741, 1.4, 8, 90) * .7 + big * .32)
    a = mix(a, '#c3c4b2', lichen * .36)
    a = mix(a, '#59622f', step(.70, .92, spectral(742, 2.1, 2)) * .34)
    h = mid * 5 + big * 7 + fine * 1.3 - pits * 3.4 + grain * .8
    return result(a, h, .82 + .12 * fine, k=.24, cav=.07, cav_r=9)


def gabion():
    """Baskets of broken stone, 2 m: angular stones of 10 to 25 cm, black between them, twisted wire in hexagons, a doubled edge
    where two baskets meet (every metre), rust and a little grass."""
    r = np.random.default_rng(751)
    wx, wy = (spectral(752, 2.0, 2, 40) - .5) * 26, (spectral(753, 2.0, 2, 40) - .5) * 26
    d, i = worley(170, 754, k=3, jitter=None)
    d = np.stack([warp(d[..., k], wx, wy) for k in range(3)], -1)
    ids = warp(i[..., 0].astype(np.float32), wx, wy, order=0).astype(int) % 170
    edge = d[..., 1] - d[..., 0]
    fine, mid = spectral(755, 1.0, 24), spectral(756, 1.7, 4, 100)
    body = step(5, 20, edge + (mid - .5) * 10)
    tilt = ((hashed(ids, 757) - .5) * (X % 97) + (hashed(ids, 758) - .5) * (Y % 89)) * .06
    a = mix(full('#7d776b'), '#9a9384', hashed(ids, 759))
    a = mix(a, '#6b6a66', step(.72, .78, hashed(ids, 760)) * .7)
    a = mix(a, '#94795a', step(.88, .92, hashed(ids, 761)) * .6)
    a *= (.78 + .42 * fine)[..., None] * (.82 + .34 * mid)[..., None] * (.80 + .3 * hashed(ids, 762))[..., None]
    a = mix(full('#15130f'), a, body)
    a = mix(a, '#7a6647', step(.62, .86, spectral(763, 2.0, 2)) * .34)           # earth washed through
    a = mix(a, '#4f5c28', step(.66, .86, spectral(764, 1.9, 3) + (1 - body) * .10) * .5)
    # Hexagons of 10 x 12 cm: 20 columns, 16 rows of half cells.
    cw, ch = N / 20, N / 16
    wire = np.zeros((N, N), np.float32)
    sx, sy = X + (spectral(765, 2.2, 1, 14) - .5) * 14, Y + (spectral(766, 2.2, 1, 14) - .5) * 14
    row = np.floor(sy / ch)
    fy = sy / ch - row
    for shift in (0, 1):
        # From one row to the next the wires lean together, twist for a third of the height, and part again.
        fx = ((sx / cw + .5 * ((row + shift) % 2)) % 1) - .5
        reach = np.where(fy < .36, 0, np.clip((fy - .36) / .64, 0, 1) * .5)
        wire = np.maximum(wire, 1 - step(1.3, 2.7, np.abs(np.abs(fx) - reach) * cw * .92))
        break
    rim = np.minimum(np.minimum(X % (N / 2), N / 2 - X % (N / 2)), np.minimum(Y % (N / 2), N / 2 - Y % (N / 2)))
    lace = 1 - step(3.2, 5.2, np.abs(rim - 2) + (.5 + .5 * np.sin((X + Y) * .42)) * 1.6)
    wire = np.maximum(wire, lace)
    a = mix(a, mix(full('#74766f'), '#7d5638', step(.5, .74, spectral(767, 1.8, 3))), wire * .7)
    h = body * 15 + tilt * body + np.sqrt(np.clip(edge, 0, 60)) * 2 + mid * 5 + fine * 2
    h = h * (1 - wire) + wire * (blur(h, 6) + 12)
    return result(a, h, .90 + .06 * fine - wire * .35, metal=wire * .5, k=.40, cav=.045, cav_r=11)


PAINTERS = dict(shingle=shingle, granite=granite, gabion=gabion)
