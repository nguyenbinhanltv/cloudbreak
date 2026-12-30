"""
What floats on the Nho Quế.
  blender/environments/landmarks/build.sh places/mapileng/river.py

tour_boat    11 x 2.6 m, open steel hull painted blue over white, flat canopy on eight posts, fourteen passengers and the helmsman (plain shapes in
             life jackets), outboard motor. Bow along +Y, z = 0 is the waterline.
tour_boat_m  the same, empty, for the moorings
kayak_a, _b  two-seater, 4.1 m; b has other colours
jetty        24 x 4 m along X, floats of plastic cubes, planks, rail on the bank side (+Y), shelter for people waiting, gangway to the bank;
             z = 0 is the waterline, the boats lie on the -Y side
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import *                    # noqa: E402,F403
from parts import *                  # noqa: E402,F403

book = Book('river', place='mapileng')
HULL, RIM, INSIDE = St('paint', srgb('#1f5f8f'), smooth=40), St('paint', srgb('#e2ded2')), St('paint', srgb('#7c8a90'), smooth=40)
STEEL = St('steel', srgb('#aeb4b6'))
CANVAS = St('cloth', srgb('#d9dccf') * 1.15)
VEST = ('#d8571e', '#e06a22', '#cf4a1a', '#d9741f')


def person(p, x, y, z, turn, lod, g, stand=False):
    """Someone in a life jacket: a silhouette, no face."""
    vest, dark = srgb(VEST[int(g.integers(4))]), srgb(('#2b3040', '#3d3a36', '#545a5e', '#22262a')[int(g.integers(4))])
    skin = srgb('#a87a5c')
    k = g.uniform(.92, 1.06)
    q = Part()
    if lod == 2:
        q.box((0, 0, .0), (.42, .30, .62), St('paint', vest), skip='B')
        q.box((0, 0, .62), (.20, .20, .24), St('paint', srgb('#3a2c22')), skip='B')
    else:
        n = 7 if lod == 0 else 4
        h = .42 if stand else 0
        q.lathe([(.15, h), (.21, h + .10), (.23, h + .38), (.17, h + .56), (.06, h + .62)], n, St('paint', vest, smooth=60))
        q.lathe([(.05, h + .60), (.095, h + .68), (.105, h + .78), (.07, h + .87), (.0, h + .89)], n, St('paint', srgb('#2c211b') if g.random() < .7 else srgb('#c9b27a'), smooth=70))
        if lod == 0:
            q.box((0, -.075, h + .70), (.12, .06, .10), St('paint', skin))
            for s in (-1, 1):                                # arms on the knees, legs
                a, b, c = np.array([s * .22, 0, h + .50]), np.array([s * .28, -.10, h + .24]), np.array([s * .16, -.34, h + .16])
                q.cyl(a, b, .055, .045, n=4, st=St('paint', dark)); q.cyl(b, c, .042, .035, n=4, st=St('paint', skin))
                if stand:
                    q.cyl((s * .09, 0, -.4), (s * .10, 0, h + .08), .06, .085, n=5, st=St('paint', dark))
                else:
                    q.cyl((s * .10, -.02, .07), (s * .13, -.44, .10), .085, .07, n=4, st=St('paint', dark)); q.cyl((s * .13, -.44, .12), (s * .13, -.42, -.32), .065, .05, n=4, st=St('paint', dark))
    p += q.size(k).turn(turn).move(x, y, z)


def tour_boat(lod, full=True):
    p, g = Part(), np.random.default_rng(6)
    L, B = 11.0, 2.6
    n = (12, 6, 3)[lod]
    ys = np.linspace(-L / 2, L / 2, n + 1)
    half = lambda y: B / 2 * (1 - np.clip((y - .5) / (L / 2 - .5), 0, 1) ** 2.4 * .86) * (1 - .06 * np.clip((-y - 3) / 2.5, 0, 1))
    top = lambda y: .62 + .34 * np.clip((y - 1.0) / 4.5, 0, 1) ** 2
    low = lambda y: -.38 + .46 * np.clip((y - 2.4) / 3.1, 0, 1) ** 2
    for s in (-1, 1):
        rows = [[(s * half(y) * k, y, low(y) + (top(y) - low(y)) * t) for y in ys] for t, k in ((0, .62), (.36, .90), (.80, .99), (1, 1.0))]
        for a in range(3):
            p.grid([rows[a], rows[a + 1]], (HULL, HULL, RIM)[a], flip=s < 0)
        if lod < 2:                                          # inner skin and rail
            inn = [[(s * (half(y) - .06), y, z) for y in ys] for z in (.10,)] + [[(s * (half(y) - .05), y, top(y)) for y in ys]]
            p.grid(inn, INSIDE, flip=s > 0)
            p.grid([rows[3], inn[1]], RIM, flip=s < 0)
    y = ys[0]                                                # transom: the section of the hull at the stern
    side = [(half(y) * k, y, low(y) + (top(y) - low(y)) * q) for q, k in ((0, .62), (.36, .90), (.80, .99), (1, 1.0))]
    p.poly([(-a, b, c) for a, b, c in side[:1]] + side + [(-a, b, c) for a, b, c in side[:0:-1]], HULL)
    p.grid([[(-(half(y) - .05), y, .10) for y in ys], [(half(y) - .05, y, .10) for y in ys]], St('plank', (.62, .58, .54)) if lod < 2 else INSIDE, flip=True)
    if lod < 2:                                              # fore deck
        q = [y for y in ys if y >= 3.4] if lod == 0 else [ys[-2], ys[-1]]
        p.grid([[(-half(y) + .04, y, top(y) - .03) for y in q], [(half(y) - .04, y, top(y) - .03) for y in q]], RIM.but(tint=srgb('#8fa0a6')), flip=True)
    # Canopy: tight canvas on a frame, a little hollow between the hoops.
    y0, y1, z = -4.4, 3.0, 2.28
    m = (6, 3, 1)[lod]
    rows = [[(x, y, z + .10 * (1 - (x / 1.32) ** 2) - (.03 * abs(math.sin((y - y0) / (y1 - y0) * m * math.pi)) if lod == 0 else 0)) for x in ((-1.32, -.66, 0, .66, 1.32) if lod == 0 else (-1.32, 0, 1.32))] for y in np.linspace(y0, y1, m * 2 + 1 if lod == 0 else m + 1)]
    p.grid(rows, CANVAS.but(smooth=50)); p.grid([[(a, b, c - .02) for a, b, c in r] for r in rows], CANVAS.but(tint=CANVAS.tint * .6), flip=True)
    for s in (-1, 1):                                        # valance
        e = [r[0 if s < 0 else -1] for r in rows]
        p.grid([[(a * 1.005, b, c - .16) for a, b, c in e], e], CANVAS.but(tint=srgb('#2a6a98')), flip=s < 0)
        if lod < 2:
            for y in np.linspace(y0 + .1, y1 - .1, 4 if lod == 0 else 2):
                p.cyl((s * 1.22, y, .55), (s * 1.24, y, z), .022, n=5 if lod == 0 else 3, st=STEEL)
    for y, s in ((y0, 1), (y1, -1)):
        e = rows[0] if s > 0 else rows[-1]
        p.grid([[(a, b, c - .16) for a, b, c in e], e], CANVAS.but(tint=srgb('#2a6a98')), flip=s < 0)
    if lod == 0:                                             # benches, motor, buoys
        for s in (-1, 1):
            p.box((s * .92, -.5, .44), (.42, 6.6, .05), St('plank', (.80, .72, .64)))
            for y in (-3.4, -1.4, .6, 2.4):
                p.box((s * .92, y, .10), (.36, .05, .34), STEEL, skip='TB')
        p.rbox((0, -5.72, .35), (.40, .46, .52), St('paint', srgb('#23272b')), r=.06)
        p.cyl((0, -5.75, .40), (0, -5.78, -.55), .07, n=6, st=St('paint', srgb('#23272b')))
        for s, y in ((-1, 3.7), (1, -4.9)):
            p.lathe([(.20, 0), (.30, .04), (.32, .10), (.24, .14), (.20, .08)], 10, St('paint', srgb('#d8571e'), smooth=50), (s * .7, y, .60 if y > 0 else .55))
        for y in (-3.4, -1.0, 1.4):                          # old tyres as fenders
            for s in (-1, 1):
                t = Part().lathe([(.13, -.06), (.24, -.07), (.27, 0), (.24, .07), (.13, .06)], 9, St('paint', (.018, .018, .018), smooth=50)).tilt('y', 90)
                p += t.move(s * (half(y) + .05), y, .28)
    elif lod == 1:
        p.box((0, -5.72, .0), (.36, .42, .85), St('paint', srgb('#23272b')), skip='B')
    if full:
        seats = [(s, y) for y in np.linspace(-3.5, 2.5, 7) for s in (-1, 1)]
        for s, y in seats:
            person(p, s * .92, y + g.uniform(-.14, .14), .50, (-90 if s > 0 else 90) + g.uniform(-28, 28), lod, g)
        person(p, .25, -4.7, .50 if lod else .52, 180 + 6, lod, g, stand=lod < 2)
    return p


def kayak(lod, a, b):
    p, g = Part(), np.random.default_rng(3)
    L, n = 4.1, (10, 5, 2)[lod]
    ys = np.linspace(-L / 2, L / 2, n + 1)
    e = lambda y: np.clip(1 - np.abs(y / (L / 2)) ** 2.6, .02, 1)
    sec = ((0, -.10), (.75, -.04), (1, .10), (.72, .24), (0, .28))
    for s in (-1, 1):
        rows = [[(s * .43 * e(y) * k, y, z * (.55 + .45 * e(y)) + .16 * (1 - e(y))) for y in ys] for k, z in sec]
        for i in range(len(sec) - 1):
            p.grid([rows[i], rows[i + 1]], St('paint', srgb(a if i < 2 else b), smooth=60), flip=s < 0)
    if lod < 2:
        for y in (-.75, .55):                                # cockpits
            p.lathe([(.30, .27), (.27, .30), (.24, .26), (.0, .10)], 10 if lod == 0 else 6, St('paint', srgb('#22262a'), smooth=50), (0, y, 0))
    if lod == 0:
        w = St('paint', srgb('#22262a'))
        p.cyl((-.36, -1.2, .31), (.30, 1.0, .34), .016, n=5, st=w)
        for c, d in (((-.36, -1.2, .31), (-.42, -1.4, .31)), ((.30, 1.0, .34), (.36, 1.2, .34))):
            p.box(((c[0] + d[0]) / 2, (c[1] + d[1]) / 2, .30), (.16, .38, .025), St('paint', srgb('#e2b13a')))
    return p


def jetty(lod):
    p, g = Part(), np.random.default_rng(9)
    L, W = 24.0, 4.0
    # Floats: cubes of 0.5 m, blue and faded grey.
    if lod == 0:
        for i in range(24):
            c = srgb('#2a5f8e') if g.random() < .72 else srgb('#8f969a')
            for y in (-W / 2 + .26, W / 2 - .26):
                p.box((-L / 2 + .5 + i, y, -.22), (.96, .50, .52), St('paint', c * g.uniform(.8, 1.15)), skip='BT')
        for x in (-L / 2 + .02, L / 2 - .02):
            p.box((x, 0, -.22), (.30, W, .52), St('paint', srgb('#2a5f8e')), skip='BT')
        for i in range(12):                                  # deck in panels of planks
            t = g.uniform(.86, 1.12)
            p.box((-L / 2 + 1 + i * 2, 0, .30), (1.97, W + .05, .07), St('plank', np.array([.98, .92, .84]) * t, off=(g.uniform(0, 2), g.uniform(0, 2)), rot=True), skip='B')
    else:
        p.box((0, 0, -.22), (L, W, .52), St('paint', srgb('#33648c')), skip='BT')
        p.box((0, 0, .30), (L, W + .05, .07), St('plank', (.98, .92, .84), rot=True), skip='B')
    rail = St('steel', srgb('#a9b2b6'))
    zz = .37
    for x in np.linspace(-L / 2 + .1, L / 2 - .1, (13, 5, 0)[lod]):
        if not -3.4 < x < -1.2:
            p.cyl((x, W / 2 - .06, zz), (x, W / 2 - .06, zz + 1.0), .024, n=5 if lod == 0 else 3, st=rail)
    if lod < 2:
        for a, b in ((-L / 2 + .1, -3.5), (-1.1, L / 2 - .1)):
            for z in (.55, 1.0) if lod == 0 else (1.0,):
                p.cyl((a, W / 2 - .06, zz + z), (b, W / 2 - .06, zz + z), .022, n=5 if lod == 0 else 3, st=rail)
        for x in np.linspace(-L / 2 + .6, L / 2 - .6, 7):    # bollards
            p.lathe([(.05, 0), (.05, .16), (.09, .18), (.09, .23), (.0, .24)], 7 if lod == 0 else 4, St('steel', srgb('#6a5a4c')), (x, -W / 2 + .18, zz))
    # Shelter: 9 x 3 m on steel posts, blue sheets faded by the sun.
    x0, x1 = 1.6, 10.6
    for x in np.linspace(x0 + .15, x1 - .15, 4 if lod < 2 else 2):
        for y, z in ((-1.1, 2.75), (1.55, 2.45)):
            p.box((x, y, zz), (.08, .08, z - zz + .02), rail, skip='TB')
    tin = St('tin', srgb('#5f87a6'), smooth=20)
    sheet(p, x0 - .3, x1 + .3, -1.55, 2.92, 1.95, 2.50, tin)
    if lod < 2:
        for y, z in ((-1.1, 2.74), (1.55, 2.45)):
            bar(p, (x0, y, z), (x1, y, z), .08, rail)
        p.box(((x0 + x1) / 2, 1.42, zz + .40), (8.0, .40, .05), St('plank', (.8, .72, .64)))
        for x in (2.6, 6.1, 9.6):
            p.box((x, 1.42, zz), (.06, .34, .40), rail, skip='TB')
    if lod == 0:                                             # life jackets on a line, some buoys
        for i in range(11):
            x = x0 + .7 + i * .33
            printed_ = srgb(VEST[i % 4]) * 1.0
            q = [(x - .14, 1.50, 1.30), (x + .14, 1.50, 1.30), (x + .13, 1.50, 1.86), (x - .13, 1.50, 1.86)]
            p.add(q, St('cloth', printed_)); p.add(q[::-1], St('cloth', printed_ * .8))
    # Gangway to the bank: steel frame with planks, rising 1.6 m over 7 m.
    a, b = np.array([-2.3, W / 2 - .1, zz + .02]), np.array([-2.3, W / 2 + 7.0, 1.95])
    w = np.array([.75, 0, 0])
    p.add([a - w, a + w, b + w, b - w], St('plank', (.98, .92, .84)))
    p.add([b - w, b + w, a + w, a - w], St('plank', (.4, .38, .35)))
    for s in (-1, 1):
        o = w * s
        if lod < 2:
            bar(p, a + o - (0, 0, .08), b + o - (0, 0, .08), .14, rail)
            for t in np.linspace(.02, .98, 5 if lod == 0 else 2):
                c = a + (b - a) * t + o
                p.cyl(c, c + (0, 0, 1.0), .022, n=4 if lod == 0 else 3, st=rail)
            p.cyl(a + o + (0, 0, 1.0), b + o + (0, 0, 1.0), .022, n=4 if lod == 0 else 3, st=rail)
    return p


book.put('tour_boat', *[tour_boat(k) for k in range(3)], rays=28, reach=1.6, ground=None)
book.put('tour_boat_m', *[tour_boat(k, False) for k in range(3)], rays=28, reach=1.6, ground=None)
book.put('kayak_a', *[kayak(k, '#c2401f', '#d9661f') for k in range(3)], rays=24, reach=.6, ground=None)
book.put('kayak_b', *[kayak(k, '#1f6f86', '#d9b23a') for k in range(3)], rays=24, reach=.6, ground=None)
book.put('jetty', *[jetty(k) for k in range(3)], rays=28, reach=2.0, ground=None)
book.save()
