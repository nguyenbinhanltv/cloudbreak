"""
Painters of the layers that only Ngoạn Mục has (PIPEWORK in src/tracks/ngoanmuc/surfaces.ts).
  uv run --with numpy --with scipy --with pillow python blender/environments/landmarks/surfaces.py --set ngoanmuc [--sheet out.png]
"""
import numpy as np
from scipy import ndimage as nd
from paint import *          # noqa: F401,F403
from surfaces import result

# Row of the picture: 0 = crown of the pipe, 1 = its underside.
V = Y / N


def run_down(seeds, length, seed):
    """Lets `seeds` (0..1) run down the picture, fading over about `length` pixels, every column a little different. Does not wrap."""
    r = np.random.default_rng(seed)
    keep = np.clip(np.exp(-1.0 / (length * (0.45 + 1.1 * blur(np.tile(r.random(N).astype(np.float32), (N, 1)), 2)[0]))), 0, .9995)
    out = np.zeros((N, N), np.float32)
    row = np.zeros(N, np.float32)
    wob = (spectral(seed + 1, 2.0, 2, 30) - .5) * 1.6
    for y in range(N):
        row = np.maximum(row * keep, seeds[y])
        if y % 3 == 0:
            row = np.interp(np.arange(N) + wob[y], np.arange(N), row)
        out[y] = row
    return out


def plates(seed):
    """What both pipe layers share: one welded plate of 3 m, slightly buckled, its two seams and the noise of the paint."""
    fine, mid, big = spectral(seed, .8, 40), spectral(seed + 1, 1.6, 6, 140), spectral(seed + 2, 2.4, 1, 7)
    wob = (spectral(seed + 3, 2.0, 3, 40) - .5) * 3
    x = np.abs((X + wob + N / 2) % N - N / 2)                       # distance to the ring seam at u = 0
    y = np.abs(Y + wob - N * .34)                                   # the long seam, a third of the way down
    bead = np.maximum(1 - step(3.0, 7.5, x), 1 - step(3.0, 6.5, y))
    ripple = .5 + .5 * np.sin((Y + X * .4) / 2.1)
    height = big * 26 + mid * 3 + fine * .7 + bead * (5.5 + 1.4 * ripple)
    return fine, mid, big, x, y, bead, height


def pipe():
    """Cream white oil paint, thirty years old: chalky, dirt that the rain has drawn down the flanks, the first rust at the seams."""
    fine, mid, big, x, y, bead, h = plates(801)
    a = mix(full('#f1ede3'), '#e7e2d5', big)
    a = mix(a, '#f7f4ec', step(.55, .8, mid) * .5)
    # A band beside the ring seam was painted again after welding.
    a = mix(a, '#f6f3ec', (1 - step(56, 62, x + (mid - .5) * 6)) * .55)
    a *= (.975 + .05 * fine)[..., None]
    # Rain runs begin at the crown, get thinner on the flank, gather again below.
    source = step(.80, .93, spectral(811, .7, 30, 512, 1, .15)) * np.exp(-((V - .16) / .10) ** 2)
    dirt = run_down(source, 340, 812) * (.55 + .45 * step(.3, .7, big))
    a = mix(a, '#a1978a', dirt * .30)
    thin = run_down(step(.86, .96, spectral(813, .5, 60, 512, 1, .1)) * step(.08, .2, V) * (1 - step(.45, .6, V)), 120, 814)
    a = mix(a, '#b9b09f', thin * .34)
    # Rust: pinholes along the beads that weep.
    pin = step(.70, .84, spectral(815, 1.0, 20, 400)) * bead
    weep = run_down(pin * step(.45, .8, spectral(816, 1.8, 3, 40)), 130, 817)
    a = mix(a, '#b3764a', weep * .66)
    a = mix(a, '#6f4329', pin * step(.5, .7, mid) * .8)
    spots = scatter(70, 818, 1.0, 3.6) * step(.45, .7, spectral(819, 2.0, 2, 20))
    a = mix(a, '#7a4a2c', spots * .85)
    a = mix(a, '#b2875f', run_down(spots, 60, 820) * .4)
    return result(a, h - spots * 2.5, .40 + .16 * dirt + .08 * fine + .16 * weep, k=.20, cav=.05, cav_r=10)


def pipeworn():
    """The same plate where nobody has painted for longer: scale and bare rust round the seams, flakes, long brown runs, two patches of newer white."""
    fine, mid, big, x, y, bead, h = plates(801)
    a = mix(full('#e6dfcf'), '#d8cfbc', big)
    a *= (.955 + .09 * fine)[..., None]
    patch = (1 - step(-4, 2, np.maximum(np.abs(X - 690) - 120, np.abs(Y - 610) - 74) + (mid - .5) * 9)) + (1 - step(-4, 2, np.maximum(np.abs(X - 240) - 74, np.abs(Y - 250) - 96) + (mid - .5) * 9))
    a = mix(a, '#f5f2ea', np.clip(patch, 0, 1) * .8)
    near = np.minimum(x, y * 1.35)
    lost = step(.56, .65, spectral(831, 1.5, 5, 220) * .62 + (1 - step(4, 95, near)) * .34 + step(.62, 1, V) * .10 + spectral(832, 2.4, 1, 6) * .16 - .10)
    rim = np.clip(blur(lost, 3) * 1.6, 0, 1) * (1 - lost)
    rust = mix(full('#8f5b38'), '#6b3f27', spectral(833, 1.4, 8, 200))
    rust = mix(rust, '#b27a48', step(.62, .85, spectral(834, 1.2, 12, 260)) * .7)
    rust *= (.82 + .36 * fine)[..., None]
    a = mix(a, '#f0ebdf', rim * .35)                               # the broken edge of the paint
    a = mix(a, rust, lost)
    runs = run_down(lost * step(.62, .84, spectral(835, .8, 20, 300, 1, .3)), 190, 836)
    a = mix(a, '#a26f47', runs * (1 - lost) * .60)
    dirt = run_down(step(.82, .95, spectral(837, .7, 30, 512, 1, .15)) * np.exp(-((V - .2) / .12) ** 2), 330, 838)
    a = mix(a, '#8e8474', dirt * .34)
    h = h - lost * 3.2 + lost * spectral(839, 1.2, 14, 260) * 4
    return result(a, h, .42 + .44 * lost + .08 * runs + .06 * fine, k=.34, cav=.07, cav_r=9)


def rubble():
    """The stone of the rack railway, 3 m: squared rubble in rough courses, honey-coloured, dry, wide joints of old lime, some of them empty."""
    r = np.random.default_rng(841)
    rows = random_edges(r, N, 74, 128)
    cols = [random_edges(r, N, 92, 235) + r.uniform(0, N) for _ in range(len(rows) - 1)]
    wx, wy = (spectral(842, 2.2, 3, 70) - .5) * 20, (spectral(843, 2.2, 3, 70) - .5) * 20
    ids, d, lu, lv = courses(rows, cols, wx, wy, 12)
    fine, mid, chip = spectral(844, 1.0, 22), spectral(845, 1.7, 7, 130), spectral(846, 1.5, 14, 170)
    edge = d - 5 - (chip - .5) * 11
    body = step(-1, 5, edge)
    pillow = step(0, 36, edge)
    t, q = hashed(ids, 847), hashed(ids, 848)
    tilt = ((lu - .5) * (hashed(ids, 849) - .5) + (lv - .5) * (hashed(ids, 850) - .5)) * 14
    h = body * 7 + pillow * (6 + 8 * hashed(ids, 851)) + tilt * pillow + mid * 8 * pillow + fine * 2.6
    a = mix(full('#a08d6f'), '#b5a386', t)
    a = mix(a, '#8b7c66', step(.60, .70, q) * .75)
    a = mix(a, '#b08a5c', step(.84, .90, q) * .7)
    a = mix(a, '#c2b498', step(.0, .10, .10 - t) * .7)
    a *= (.78 + .44 * fine)[..., None] * (.84 + .32 * mid)[..., None]
    a = mix(a, '#9a6338', step(.68, .86, spectral(852, 1.9, 3, 60)) * .34)     # iron in the stone
    joint = mix(full('#5a4e3c'), '#a3957b', step(.40, .62, spectral(853, 1.6, 5)))
    a = mix(joint, a, body)
    dark = step(.50, .86, spectral(854, 2.2, 2) * .62 + streaks(855, 120, .5) * .46)
    a = mix(a, '#3b352b', dark * .5)
    a = mix(a, '#cbc1a8', streaks(856, 80, .22) * .36)                          # lime out of the joints
    lichen = step(.72, .82, spectral(857, 1.4, 9, 110) * .72 + spectral(858, 2.2, 1, 6) * .3)
    a = mix(a, '#a8a78f', lichen * .5)
    return result(a, h, .93 - .06 * dark, k=.34, cav=.06, cav_r=12)


def oldcrete():
    """Concrete of the engineers, 3 m: boards of 15 cm, tie holes, a joint of the day's pour, soot-dark rain runs, ochre dust; no moss, it is dry here."""
    r = np.random.default_rng(861)
    big, mid, fine = spectral(862, 2.4, 1), spectral(863, 1.6, 8, 200), spectral(864, .8, 40)
    edges = random_edges(r, N, 42, 62)
    row = np.clip(np.searchsorted(edges, (Y + (spectral(865, 2.4, 1, 6) - .5) * 5) % N, side='right') - 1, 0, len(edges) - 2)
    lift = hashed(row, 866)
    dy = np.minimum(Y - edges[row], edges[row + 1] - Y)
    seam = (1 - step(.5, 3.0, dy + (mid - .5) * 4)) * step(.30, .62, spectral(878, 1.8, 3, 40))
    grain = nd.gaussian_filter1d(spectral(867, .8, 16), 30, axis=1, mode='wrap')
    grain = (grain - grain.mean()) / grain.std() * .18 + .5
    pour = 1 - step(1.0, 5.0, np.abs(Y - 520 + (spectral(868, 2.2, 2, 20) - .5) * 26))
    holes = scatter(260, 869, 1.0, 3.8) * step(.35, .6, big)
    ties = np.zeros((N, N), np.float32)
    for x0 in (171, 512, 853):
        for y0 in (256, 768):
            ties = np.maximum(ties, 1 - step(7, 10, np.hypot(X - x0, Y - y0)))
    a = mix(full('#aba599'), '#969084', big)
    a = mix(a, '#c2bcae', step(.5, .85, mid) * .5)
    a *= (.955 + .06 * lift)[..., None] * (.955 + .09 * grain)[..., None] * (.93 + .14 * fine)[..., None]
    # Blotches as large as a man first, single runs of rain only here and there: an even weave of lines would look like cloth.
    blot = step(.42, .78, spectral(879, 2.1, 2, 26))
    a = mix(a, '#7d776b', blot * .42)
    drip = blur(streaks(871, 170, .5), 2) * step(.50, .82, spectral(880, 2.2, 1, 9))
    a = mix(a, '#56524a', drip * .46)
    a = mix(a, '#d3cbba', blur(streaks(873, 90, .22), 2) * step(.45, .8, spectral(881, 2.2, 1, 9)) * .34)
    a = mix(a, '#8a5b38', step(.80, .95, spectral(875, 2.0, 4)) * step(.4, .8, streaks(876, 60, .6) + .3) * .45)
    a = mix(a, '#b09468', step(.55, .85, spectral(877, 2.3, 1)) * .22)
    a = mix(a, '#2c2822', np.maximum(np.maximum(holes * .75, ties * .8), np.maximum(seam * .24, pour * .34)))
    h = lift * 2.0 + grain * 1.6 + mid * 1.6 + fine * .8 - holes * 4 - seam * 1.8 - pour * 2.4 - ties * 7
    return result(a, h, .91 - .08 * drip, k=.5, cav=.11, cav_r=7)


PAINTERS = {'pipe': pipe, 'pipeworn': pipeworn, 'rubble': rubble, 'oldcrete': oldcrete}
