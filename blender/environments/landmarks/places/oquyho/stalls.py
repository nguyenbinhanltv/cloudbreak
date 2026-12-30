"""
The three stalls of the pass, 4 x 3 m each: one grills, one pours tea behind a half lowered tarpaulin, one is still laced up.
  blender/environments/landmarks/build.sh places/oquyho/stalls.py
Front towards -Y, origin on the ground in the middle of the footprint.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from bits import *  # noqa: E402,F403

book = Book('stalls', place='oquyho')
W, D = 1.95, 1.4                                              # posts from the middle
BLUE, ORANGE, GREEN, SACK = (St('cloth', srgb(c), moss=.06) for c in ('#3a78a8', '#c0602c', '#3f6f52', '#a59a80'))
TIN = St('tin', srgb('#9c7a69'), moss=.10)


def roof_at(y):
    """Height of the roof: 2.45 m in front, falling to the back."""
    return 2.30 - (y + D) * .16


def frame(p, lod, seed, props=True):
    """Bamboo posts lashed to rails, a roof of old corrugated sheets that do not match, weighed down with stones, a tyre and a pole."""
    g = np.random.default_rng(seed)
    n = SIDES[lod]
    for x in ((-W, 0, W) if lod == 0 else (-W, W)):
        for y in (-D, D):
            if x == 0 and y < 0:
                continue
            a = (x + g.uniform(-.03, .03), y + g.uniform(-.03, .03), -.7)
            p.cyl(a, (x, y, roof_at(y) - .02), .045, .038, n=n, st=CANE, caps='1')
            if lod == 0:                                       # knots of the lashing
                p.cyl((x, y, roof_at(y) - .16), (x, y, roof_at(y) - .06), .055, n=6, st=St('weave', (.35, .30, .24)))
    if lod < 2:
        for y in (-D, 0, D):
            p.cyl((-W - .32, y, roof_at(y) - .06), (W + .30, y, roof_at(y) - .05), .034, .030, n=n, st=CANE, caps='01')
        for x in (-W, W) if lod else np.linspace(-W, W, 5):
            p.cyl((x, -D - .42, roof_at(-D - .42) - .01), (x, D + .30, roof_at(D + .30) - .01), .026, .024, n=n - 1, st=CANE, caps='01')
    if lod == 2:
        a, b = -D - .5, D + .38
        sheet(p, -W - .4, W + .4, a, roof_at(a) + .02, b, roof_at(b) + .02, TIN)
        return
    xs = [-W - .42, -W + .62, -.42, .60, W - .12, W + .44]
    for i in range(5 if lod == 0 else 3):
        x0, x1 = (xs[i], xs[i + 1] + .10) if lod == 0 else (-W - .42 + i * 1.58, -W - .42 + (i + 1) * 1.6)
        a, b = -D - .5 + g.uniform(-.08, .06), D + .38 + g.uniform(-.06, .10)
        t = np.array([1, 1, 1]) * g.uniform(.72, 1.18) * ((1, 1, 1), (1.12, .86, .72), (.9, 1.0, 1.08), (1.05, .92, .84), (.95, .98, 1))[i]
        k = .03 + .016 * (i % 2)
        tilt = g.uniform(-.02, .02)
        st = TIN.but(tint=TIN.tint * t, off=(g.uniform(0, 2), g.uniform(0, 2)))
        za, zb = roof_at(a) + k, roof_at(b) + k
        l = math.hypot(b - a, zb - za)
        uv = np.array([(x0, 0), (x1, 0), (x1, l), (x0, l)])
        q = [(x0, a, za - tilt), (x1, a + g.uniform(-.03, .03), za + tilt), (x1, b, zb + tilt), (x0, b, zb - tilt)]
        p.add(q, st, uv=uv)
        p.add([(u, v, w - .012) for u, v, w in q][::-1], st.but(tint=st.tint * .55), uv=uv[::-1])
        if lod == 0:                                           # the waves show at the edge
            m = 13
            e = np.linspace(x0, x1, m)
            for j in range(m - 1):
                h0, h1 = .016 * (j % 2), .016 * ((j + 1) % 2)
                y0 = a - .004
                p.add([(e[j], y0, za - .014), (e[j + 1], y0, za - .014), (e[j + 1], y0, za + h1), (e[j], y0, za + h0)], st.but(tint=st.tint * .8))
    if props and lod == 0:
        z = lambda y: roof_at(y) + .055
        torus(p, (-1.1, .35, z(.35) + .10), .24, .095, 14, 7, St('paint', (.030, .030, .032), smooth=70))
        for i, (x, y) in enumerate(((.35, 1.1), (1.55, .1), (-1.9, 1.2), (.9, -1.2), (-.4, -.9))):
            boulder(p, (x, y, z(y) - .01), g.uniform(.17, .25), seed * 9 + i, STONE.but(moss=.35))
        p.cyl((-W - .2, .95, z(.95) + .04), (W + .35, .82, z(.8) + .05), .035, .028, n=6, st=CANE, caps='01')


def lashed(p, a, b, lod, c='#6f6a58'):
    if lod == 0:
        p.cyl(a, b, .006, n=3, st=St('cloth', srgb(c)))


def bench(p, x, y, l, turn=0, h=.36, lod=0):
    q = Part()
    q.box((0, 0, h), (l, .26, .04), SPLIT.but(rot=True))
    for s in (-1, 1):
        q.box((s * (l / 2 - .16), 0, 0), (.05, .22, h), SPLIT, skip='TB')
    if lod == 0:
        q.box((0, 0, h * .4), (l - .3, .04, .05), SPLIT.but(rot=True))
    p += q.turn(turn).move(x, y, 0)


def mat_wall(p, a, b, z0, z1, lod, st=None):
    """Split bamboo woven into a wall, light through it nowhere, framed with two laths."""
    a, b = np.array([*a, 0.]), np.array([*b, 0.])
    st = st or St('bamboo', (.86, .80, .70), moss=.14)
    q = [a + (0, 0, z0), b + (0, 0, z0), b + (0, 0, z1), a + (0, 0, z1)]
    p.add(q, st)
    p.add(q[::-1], st.but(tint=st.tint * .55))
    if lod == 0:
        for z in (z0 + .04, (z0 + z1) / 2, z1 - .04):
            p.cyl(a + (0, 0, z), b + (0, 0, z), .018, n=4, st=CANE)


def pot(p, c, r, h, st, lod, lid=True):
    m = (12, 6, 4)[lod]
    p.lathe([(r * .82, 0), (r, h * .12), (r, h * .92), (r * 1.05, h)] + ([(r * .9, h * 1.05), (.0, h * 1.22)] if lid else [(r * .9, h * .96), (.0, h * .9)]), m, st.but(smooth=50), c)


def grill(lod):
    """Skewers, maize, sweet potatoes and eggs over charcoal; the front and the lee side stand open."""
    p = Part()
    g = np.random.default_rng(21)
    frame(p, lod, 5)
    mat_wall(p, (W, D - .02), (-W, D - .02), .12, 1.95, lod)
    drape(p, [(-W - .02, D, .25), (-W - .02, -D + .1, .25), (-W - .02, -D + .1, 2.18), (-W - .02, D, 1.84)], ORANGE, *((10, 6) if lod == 0 else (3, 2) if lod == 1 else (1, 1)), folds=.035, seed=2)
    printed(p, 'board=shop', [(-1.55, -D - .10, 1.98), (.55, -D - .10, 1.96), (.55, -D - .10, 2.44), (-1.55, -D - .10, 2.46)])
    p.add([(.55, -D - .085, 1.96), (-1.55, -D - .085, 1.98), (-1.55, -D - .085, 2.46), (.55, -D - .085, 2.44)], SPLIT)
    # The long grill: a gutter of sheet metal on four legs, embers, a wire grid.
    steel = St('steel', (.30, .27, .25))
    gx0, gx1, gy, gz = -1.45, .55, -1.02, .62
    p.box(((gx0 + gx1) / 2, gy, gz), (gx1 - gx0, .36, .17), steel, skip='T')
    p.box(((gx0 + gx1) / 2, gy, gz + .11), (gx1 - gx0 - .03, .33, .03), St('paint', (.05, .042, .04)), skip='BNSEW')
    if lod < 2:
        for x in (gx0 + .08, gx1 - .08):
            for y in (gy - .15, gy + .15):
                p.box((x, y, 0), (.035, .035, gz), steel, skip='TB')
        for i in range(26 if lod == 0 else 0):                # charcoal, red inside, ashes on top
            x, y = g.uniform(gx0 + .06, gx1 - .06), g.uniform(gy - .13, gy + .13)
            hot = g.random() < .6
            boulder(p, (x, y, gz + .125), g.uniform(.05, .085), 100 + i, St('paint', srgb('#ff5a1e') * 1.5 if hot else np.array([.16, .15, .145])), n=5)
        for i in range(13 if lod == 0 else 5):                # maize and skewers
            x = gx0 + .12 + i * (.145 if lod == 0 else .4)
            if x > gx1 - .1:
                break
            if i % 3 != 2:
                a = np.array([x, gy - .15, gz + .205]); b = np.array([x + g.uniform(-.03, .03), gy + .13, gz + .205])
                p.cyl(a, b, .028, .020, n=6 if lod == 0 else 4, st=St('straw', srgb('#e2b23c') * g.uniform(.9, 1.5), smooth=70), caps='01')
                if lod == 0:
                    p.cyl(a, a + (0, -.10, .0), .012, .006, n=4, st=St('straw', (.9, .9, .6)))
            else:
                for k in range(3 if lod == 0 else 1):
                    xx = x - .03 + k * .035
                    p.cyl((xx, gy - .30, gz + .20), (xx, gy + .15, gz + .20), .003, n=3, st=CANE)
                    p.box((xx, gy, gz + .186), (.024, .22, .026), St('paint', srgb('#7a3a1e') * g.uniform(.8, 1.3)))
    # Table with the raw things: eggs, sweet potatoes, greens, bamboo tubes with rice.
    tx, ty, tz = -.25, -.30, .72
    p.box((tx, ty, tz), (2.5, .62, .04), SPLIT.but(rot=True))
    for x in (tx - 1.15, tx + 1.15):
        p.box((x, ty, 0), (.06, .56, tz), SPLIT, skip='TB')
    if lod == 0:
        p.box((tx, ty + .1, .25), (2.3, .40, .03), SPLIT.but(rot=True))
        for x, c, m, r in ((-1.25, '#efe4d2', 14, .026), (-.72, '#a34b3e', 12, .034), (-.20, '#d8a23a', 9, .036), (.32, '#e9dcc4', 12, .026)):
            q = Part()
            q.frustum((0, 0, 0), (.36, .34), (.44, .42), .09, St('weave', (.95, .8, .55)), skip='B')
            for j in range(m):
                a, rr = j * 2.4, .048 * math.sqrt(j)
                q.lathe([(.0, 0), (r, r * .5), (r * 1.05, r * 1.1), (.0, r * 2.2)], 6, St('paint', srgb(c) * g.uniform(.8, 1.12), smooth=70), (rr * math.cos(a), rr * math.sin(a), .075 + .02 * (m - j) / m))
            p += q.turn(g.uniform(-10, 10)).move(x, ty, tz + .04)
        for i in range(11):
            x = .60 + (i % 6) * .062
            p.cyl((x, ty - .22, tz + .075 + (i // 6) * .058), (x + .004, ty + .22, tz + .075 + (i // 6) * .058), .03, n=7, st=St('bamboo', srgb('#7f8a52') * (1.2 if i % 3 else .8), smooth=70, scale=.5), caps='01')
        pot(p, (.35, ty + .16, .28), .17, .24, St('steel', (1.2, 1.2, 1.2)), lod)
        for x, c in ((-.9, '#c23a24'), (-.35, '#38699c')):
            p.box((x, ty + .1, .28), (.42, .32, .26), St('paint', c))
        for i, x in enumerate(np.linspace(-1.5, 1.4, 8)):     # bags on the rail
            l = g.uniform(.2, .36)
            p.box((x, -D + .04, 2.14 - l), (.13, .035, l * .82), St('paint', ('#c9482a', '#e0ad38', '#44824a', '#d3ccbc', '#3d6f9f')[i % 5]))
        fan = Part().cyl((0, 0, 0), (.0, 0, .02), .13, n=9, st=St('weave', (1, .9, .7)), caps='01'); p += fan.tilt('x', 70).move(.72, -1.05, .72)
    for i, (x, y, c, t) in enumerate(((-1.0, -1.85, '#b8281c', 10), (-.2, -1.95, '#b8281c', 40), (.65, -1.75, '#a92318', 70), (1.35, -1.35, '#b8281c', 20), (1.45, -.65, '#c23020', 55))):
        if lod < 2:
            stool(p, x, y, 0, c, t, lod)
        else:
            p.box((x, y, 0), (.24, .24, .3), St('paint', c), skip='B')
    bench(p, 1.45, .45, 1.25, 90, lod=min(lod, 1))
    if lod == 0:
        pot(p, (1.42, .15, .40), .10, .2, St('paint', srgb('#8f1f1a')), 0)
        pot(p, (1.45, .72, .40), .07, .22, St('steel', (1.1, 1.1, 1.1)), 0)
        p.box((-1.35, .75, 0), (.9, .55, .42), St('paint', '#d8d5ca')); p.box((-1.35, .75, .42), (.94, .59, .07), St('paint', '#2d6d9e'))
        for x, y, k, nme in ((-2.3, 1.5, .5, 'grass'), (2.3, 1.55, .6, 'fern'), (2.25, -.4, .35, 'grass')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60)
    bulb(p, -.3, -.55, 1.86, lod)
    return p


book.put('stall_grill', *(grill(i) for i in range(3)), reach=1.8, extras={'lamps': [lamp(-.3, -.55, 1.86, 'warm', .8)]})


def tea(lod):
    """Ginger tea and noodles: the tarpaulin on the windward side is down, the one in front is propped up as a second roof."""
    p = Part()
    g = np.random.default_rng(33)
    frame(p, lod, 11)
    n = SIDES[lod]
    many = (10, 6) if lod == 0 else (3, 2) if lod == 1 else (1, 1)
    drape(p, [(W, D, .15), (-W, D, .15), (-W, D, 1.84), (W, D, 1.84)], BLUE, *many, folds=.05, seed=4)
    drape(p, [(-W - .02, D, .12), (-W - .02, -D, .12), (-W - .02, -D, 2.26), (-W - .02, D, 1.84)], BLUE.but(tint=BLUE.tint * .85), *many, folds=.05, seed=5)
    drape(p, [(W + .02, .1, .5), (W + .02, D, .5), (W + .02, D, 1.84), (W + .02, .1, 2.05)], SACK, *((5, 4) if lod == 0 else (2, 1) if lod == 1 else (1, 1)), folds=.03, seed=6)
    a, b = -D - .45, -D - 1.55                                 # the awning
    drape(p, [(-W - .1, b, 1.98), (W + .1, b, 1.92), (W + .1, a, 2.34), (-W - .1, a, 2.34)], GREEN, *((9, 4) if lod == 0 else (3, 2) if lod == 1 else (1, 1)), folds=.012, sag=.13, seed=7)
    for x in (-W - .05, W + .05):
        p.cyl((x * 1.03, b - .12, -.2), (x, b + .02, 2.0), .032, .026, n=n, st=CANE, caps='1')
        lashed(p, (x, b + .02, 1.96), (x * 1.22, b - .95, .0), lod)
    if lod < 2:
        p.cyl((-W - .2, b, 1.96), (W + .2, b, 1.91), .026, n=n, st=CANE, caps='01')
    printed(p, 'board=shop_tea', [(-.75, -D - .10, 1.76), (1.25, -D - .10, 1.78), (1.25, -D - .10, 2.24), (-.75, -D - .10, 2.22)])
    p.add([(1.25, -D - .085, 1.78), (-.75, -D - .085, 1.76), (-.75, -D - .085, 2.22), (1.25, -D - .085, 2.24)], SPLIT)
    # Two low tables under oilcloth, benches, a counter with the clay stoves behind.
    for x, c in ((-.95, '#b0322a'), (.95, '#2d6a63')):
        p.box((x, -1.15, .42), (1.15, .62, .035), St('cloth', srgb(c)), side=St('cloth', srgb(c) * .7))
        if lod < 2:
            for sx in (-.5, .5):
                p.box((x + sx, -1.15, 0), (.05, .5, .42), SPLIT, skip='TB')
        bench(p, x, -1.72, 1.2, h=.28, lod=min(lod, 1)); bench(p, x, -.62, 1.2, h=.28, lod=min(lod, 1))
        if lod == 0:
            for i in range(3):
                p.cyl((x - .35 + i * .3, -1.15 + .1 * (i % 2), .455), (x - .35 + i * .3, -1.15 + .1 * (i % 2), .54), .030, .036, n=7, st=St('paint', '#dcd8cc' if i else '#6d3a1c'), caps='1')
            p.cyl((x + .4, -1.05, .455), (x + .4, -1.05, .62), .035, n=7, st=St('paint', '#c9b98a'), caps='1')
    p.box((-.2, .55, .78), (2.9, .55, .04), SPLIT.but(rot=True))
    p.box((-.2, .30, .04), (2.9, .03, .74), St('bamboo', (.8, .72, .6)))
    if lod < 2:
        for x, col in ((-1.2, '#8a4a2c'), (.75, '#8a4a2c')):   # clay stove with a pot, always on the boil
            p.lathe([(.17, 0), (.20, .05), (.17, .20), (.19, .24), (.13, .235)], (11, 6)[lod], St('render', srgb(col), smooth=40), (x, .55, .82))
            pot(p, (x, .55, 1.05), .17 if x < 0 else .14, .24 if x < 0 else .20, St('steel', (1.05, 1.03, 1.0)), lod)
    if lod == 0:
        p.sweep([(.88, .55, 1.17), (.98, .55, 1.22), (1.03, .55, 1.30)], [(.016, -.016), (.016, .016), (-.016, .016), (-.016, -.016)], St('steel', (1, 1, 1)))
        p.sweep([(.75 + .13 * math.cos(t), .55, 1.27 + .14 * math.sin(t)) for t in np.linspace(.2, 2.95, 7)], [(.008, -.008), (.008, .008), (-.008, .008), (-.008, -.008)], BLACK)
        for i in range(6):                                     # jars, noodles in a row, eggs
            c = ('#8b5a2a', '#c9a24a', '#5a6a3a', '#a33a2a', '#d8cfb8', '#6a4a2a')[i]
            p.cyl((-.62 + i * .17, .50, .82), (-.62 + i * .17, .50, 1.02), .06, n=8, st=St('paint', c)); p.cyl((-.62 + i * .17, .50, 1.02), (-.62 + i * .17, .50, 1.06), .05, n=8, st=St('paint', '#b0261c' if i % 2 else '#d6d2c4'), caps='1')
        printed(p, 'goods', [(-1.7, 1.30, 1.10), (1.4, 1.30, 1.10), (1.4, 1.30, 1.72), (-1.7, 1.30, 1.72)])
        p.box((-.15, 1.28, 1.06), (3.2, .20, .04), SPLIT.but(rot=True))
        for x, l in ((-1.4, .3), (-1.1, .42), (.2, .28), (1.5, .34)):
            p.box((x, -D + .05, 2.12 - l), (.14, .05, l * .8), St('weave', (.9, .78, .5)))
        p.box((1.6, .85, 0), (.45, .45, .62), St('paint', '#c0b9a8'))
        torus(p, (2.35, -.9, .09), .22, .08, 12, 6, St('paint', (.03, .03, .032), smooth=70))
        for x, y, k, nme in ((-2.4, 1.3, .55, 'fern'), (2.4, 1.2, .5, 'grass'), (-2.35, -1.0, .35, 'grass')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60)
    bulb(p, .1, -.35, 1.88, lod)
    return p


book.put('stall_tea', *(tea(i) for i in range(3)), reach=1.8, extras={'lamps': [lamp(.1, -.35, 1.88, 'warm', .8)]})


def shut(lod):
    """Not open yet: tarpaulins let down all round and laced to the posts, stools stacked under them, stones on the hem."""
    p = Part()
    g = np.random.default_rng(44)
    frame(p, lod, 17)
    many = (12, 7) if lod == 0 else (4, 2) if lod == 1 else (1, 1)
    side = (9, 7) if lod == 0 else (3, 2) if lod == 1 else (1, 1)
    # Bulges where the goods stand behind it.
    belly = lambda u, v: .16 * math.exp(-((u - .3) / .16) ** 2 - ((v - .22) / .22) ** 2) + .11 * math.exp(-((u - .72) / .12) ** 2 - ((v - .3) / .25) ** 2)
    drape(p, [(-W, -D - .03, .05), (.35, -D - .03, .05), (.35, -D - .03, 2.28), (-W, -D - .03, 2.28)], BLUE.but(tint=BLUE.tint * .9), *many, folds=.055, seed=8, pin=belly if lod < 2 else None)
    drape(p, [(.22, -D - .07, .08), (W + .03, -D - .07, .05), (W + .03, -D - .07, 2.28), (.22, -D - .07, 2.28)], ORANGE.but(tint=ORANGE.tint * .8), *((7, 7) if lod == 0 else (3, 2) if lod == 1 else (1, 1)), folds=.05, seed=9)
    drape(p, [(W + .03, -D, .08), (W + .03, D, .08), (W + .03, D, 1.85), (W + .03, -D, 2.26)], GREEN, *side, folds=.05, seed=10)
    drape(p, [(-W - .03, D, .08), (-W - .03, -D, .08), (-W - .03, -D, 2.26), (-W - .03, D, 1.85)], GREEN.but(tint=GREEN.tint * 1.2), *side, folds=.05, seed=12)
    mat_wall(p, (W, D), (-W, D), .05, 1.85, lod)
    if lod < 2:
        for x in (-.9, .9):                                    # a pole across, tied to the posts
            pass
        p.cyl((-W - .15, -D - .16, 1.02), (W + .18, -D - .15, 1.08), .032, .027, n=SIDES[lod], st=CANE, caps='01')
    if lod == 0:
        for i in range(8):                                     # laces
            z = .35 + i * .24
            lashed(p, (-W - .06, -D - .06, z), (-W + .12, -D - .12, z + .11), 0, '#c9c2a8'); lashed(p, (W + .06, -D - .06, z), (W - .14, -D - .13, z + .10), 0, '#c9c2a8')
        for x in (-W, W):
            lashed(p, (x, -D - .42, 2.38), (x * 1.32, -D - 1.05, .02), 0)
            boulder(p, (x * 1.34, -D - 1.08, -.05), .30, 5 + int(x), STONE.but(moss=.35))
        for i, x in enumerate((-1.7, -1.1, -.35, .4, 1.0, 1.65)):
            boulder(p, (x, -D - .16, -.04), g.uniform(.20, .30), 60 + i, STONE.but(moss=.3))
        # Outside: two stacks of stools, a table on its side, crates of bottles, the bin.
        for k in range(5):
            stool(p, 1.35 + g.uniform(-.015, .015), -1.95, k * .075, '#b8281c', 8 + k * 3, 1)
        for k in range(3):
            stool(p, .95, -2.05, k * .075, '#2f62a8', 40 + k * 3, 1)
        q = Part().box((0, 0, 0), (1.0, .05, .62), SPLIT.but(rot=True)); q.box((-.4, .25, .05), (.05, .5, .05), SPLIT); q.box((.4, .25, .05), (.05, .5, .05), SPLIT); q.box((-.4, .25, .5), (.05, .5, .05), SPLIT); q.box((.4, .25, .5), (.05, .5, .05), SPLIT)
        p += q.tilt('x', 8).turn(6).move(-.75, -1.92, 0)
        for x, z, c in ((-1.62, 0, '#b8922c'), (-1.60, .29, '#a83424')):
            p.box((x, -1.80, z), (.42, .32, .28), St('paint', c)); p.box((x, -1.80, z + .281), (.36, .26, .004), BLACK)
        for x, y, k, nme in ((-2.4, 1.1, .5, 'grass'), (2.4, 1.0, .55, 'fern'), (-2.3, -1.5, .3, 'grass')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60)
    return p


book.put('stall_shut', *(shut(i) for i in range(3)), reach=1.6)
book.save()
