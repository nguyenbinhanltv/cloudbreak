"""
The hamlet below the pass: three Mông houses of dark upright planks under split fokienia boards, their fences, maize and beds.
  blender/environments/landmarks/build.sh places/oquyho/hamlet.py
Front towards -Y, origin on the ground in the middle of the footprint. Low eaves against the wind, a loft for the maize,
no windows but two small shutters: it freezes here in January.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from bits import *  # noqa: E402,F403

book = Book('hamlet', place='oquyho')
OLD = St('plank', (.80, .74, .68), moss=.10)


def on_roof(house, z1):
    """(y -> height of the upper skin) of the front slope."""
    return house._slope(z1)[3]


def basket(p, x, y, z, lod, r=.21, h=.52):
    """The carrying basket of the uplands, narrow at the foot."""
    if lod == 2:
        return
    p.lathe([(r * .55, 0), (r * .62, h * .1), (r * .95, h * .8), (r, h), (r * .9, h * .97), (r * .5, h * .3)], (10, 5)[lod], St('weave', (1.0, .82, .56), smooth=60), (x, y, z))


def ladder(p, a, b, w, lod):
    a, b = np.array(a, float), np.array(b, float)
    for s in (-1, 1):
        p.cyl(a + (s * w / 2, 0, 0), b + (s * w / 2 * .85, 0, 0), .032, .026, n=SIDES[lod], st=CANE, caps='1')
    if lod == 0:
        for t in np.arange(.08, .97, .115):
            c = a + (b - a) * t
            p.cyl(c - (w / 2 + .04, 0, 0), c + (w / 2 + .04, 0, 0), .018, n=4, st=CANE)


def cobs(p, xs, y, z, lod, g, l0=.35, l1=.60):
    """Bundles of maize, husks turned back, hung from a pole."""
    tone = [srgb('#d99a2c'), srgb('#c9812a'), srgb('#e6b94e'), srgb('#d8c48a')]
    for x in xs:
        l = g.uniform(l0, l1)
        st = St('straw', tone[g.integers(4)] * g.uniform(1.0, 1.5), smooth=50, off=(g.uniform(0, 1), g.uniform(0, 1)))
        if lod == 0:
            p.lathe([(.015, z - l), (.060, z - l * .88), (.088, z - l * .45), (.055, z - .07), (.018, z)], 6, st, (x, y + g.uniform(-.05, .05), 0))
        elif lod == 1:
            p.box((x, y, z - l), (.30, .10, l), st, skip='BT')


def stones_on(p, roof, xs, ys, seed, lod):
    if lod:
        return
    g = np.random.default_rng(seed)
    for x in xs:
        y = g.choice(ys)
        boulder(p, (x + g.uniform(-.3, .3), y, roof(y) - .02), g.uniform(.20, .30), int(seed * 100 + x * 7), STONE.but(moss=.4))


# ------------------------------------------------------------------------------------------------ the large house

A = House(w=11, d=6.5, h=2.42, wall='plank', roof='tin', rise=2.05, eaves=(1.25, .9, .75), floor=.34, posts=5, seed=51,
          holes=[Hole('S', 0, 'open', w=1.25, h=1.86), Hole('S', -3.0, 'shutter', w=.75, h=.62, z=1.05), Hole('S', 3.0, 'bars', w=.75, h=.62, z=1.05), Hole('E', .6, 'door', w=.95, h=1.78), Hole('W', -.4, 'shutter', w=.6, h=.5, z=1.2)])


def house_a(lod):
    """11 x 6.5 m, ridge 4.8 m: door in the middle, the hearth behind it, maize under the eaves, tools along the wall."""
    p = A.build(lod)
    g = np.random.default_rng(52)
    F, y0 = .34, -3.25
    roof = on_roof(A, F + 2.42)
    if lod == 0:
        slope = math.degrees(math.atan(2.05 / 3.25))
        shingles_loose(p, lambda r: (r.uniform(-5.6, 5.6), (y := -r.uniform(.5, 4.0)), roof(y) + .02, slope * .92), 5, 16)
        for x, l in ((-3.6, 4.0), (2.2, 5.2)):                 # poles that hold the boards down
            p.cyl((x - l / 2, -2.6, roof(-2.6) + .06), (x + l / 2, -2.55, roof(-2.55) + .06), .045, .035, n=6, st=POLE, caps='01')
        # On the wall: hoes, a basket, a coil of rope, a winnowing tray; below it bench, block and axe, jars.
        for x, t in ((-4.6, 4), (-4.4, -3)):
            p.cyl((x, y0 - .12, F), (x + .03 * t, y0 - .06, F + 1.5), .016, n=5, st=POLE); p.box((x, y0 - .18, F), (.16, .10, .02), St('steel', (.4, .36, .33)))
        p.cyl((-1.75, y0 - .10, F + 1.45), (-1.75, y0 - .05, F + 1.45), .34, .34, n=14, st=St('weave', (1.0, .86, .6)), caps='01')
        p.box((1.75, y0 - .32, F + .34), (1.5, .28, .05), OLD.but(rot=True)); [p.box((x, y0 - .32, F), (.07, .24, .34), OLD, skip='TB') for x in (1.2, 2.3)]
        for x, r, h in ((4.6, .24, .52), (4.05, .19, .40)):
            p.lathe([(r * .6, 0), (r, h * .4), (r * .9, h * .8), (r * .55, h * .95), (r * .62, h), (r * .45, h * .93)], 11, St('render', srgb('#5d4232'), smooth=60), (x, y0 - .32, F))
        basket(p, -3.9, y0 - .34, F, 0); basket(p, -3.35, y0 - .30, F, 0, .18, .44)
        cobs(p, np.arange(-4.9, 5.0, .21), y0 - .62, F + 2.02, 0, g)
        for x in np.arange(-4.9, 5.0, .43):                     # a second row further in
            if g.random() < .7:
                cobs(p, (x,), y0 - .30, F + 2.16, 0, g, .3, .45)
        for x, y, k, nme in ((-5.9, -2.6, .7, 'fern'), (5.8, 2.6, .8, 'grass'), (-5.8, 2.9, .9, 'fern'), (5.9, -2.9, .5, 'grass'), (-2.6, -4.2, .35, 'grass'), (3.9, -4.3, .4, 'grass')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60, tilt=10)
        stones_on(p, roof, (-5.2, -1.6, .6, 4.7), (-1.0, -3.6, -2.1), 6, lod)
    elif lod == 1:
        cobs(p, np.arange(-4.7, 4.8, .5), y0 - .62, F + 2.02, 1, g)
    else:
        p.box((0, y0 - .6, F + 1.55), (9.4, .10, .42), St('straw', srgb('#d49a38') * 1.1), skip='BT')
    return p


book.put('mong_a', *(house_a(i) for i in range(3)), reach=2.2, extras={'lamps': [lamp(0, -2.6, 1.9, 'warm', .7)], 'smoke': [1.8, 4.25, 1.2]})


# ------------------------------------------------------------------------------------------------ grey sheets and a lean-to

B = House(w=10, d=6, h=2.38, wall='plank', roof='fibro', rise=1.92, eaves=(1.1, .8, .65), floor=.32, posts=4, seed=61,
          holes=[Hole('S', -.9, 'door', w=1.2, h=1.84), Hole('S', -3.4, 'bars', w=.7, h=.6, z=1.05), Hole('S', 2.4, 'shutter', w=.8, h=.65, z=1.02), Hole('W', .3, 'door', w=.9, h=1.75)])


def house_b(lod):
    """10 x 6 m under asbestos-cement sheets, one bay patched with tin, a kitchen under a lean-to at the east end, a dish on the wall."""
    p = B.build(lod)
    F, y0 = .32, -3.0
    roof = on_roof(B, F + 2.38)
    q = Part()                                                 # lean-to, falling to the east
    tin = St('tin', srgb('#8f7466'), moss=.14)
    sheet(q, -2.4, 2.1, 0, 1.72, 2.5, 2.62, tin)
    p += q.turn(90).move(5.0 + 2.5, .2, 0)
    for y in (-1.9, 2.1):
        p.cyl((7.25, y, -1.0), (7.25, y, 1.80), .06, n=SIDES[lod], st=POST)
    p.box((7.2, .1, -.6), (.06, 4.0, 2.38), OLD, skip='B')
    p.box((6.1, 2.15, -.6), (2.2, .06, 2.7), OLD, skip='B')
    p.box((6.1, .1, -1.2), (2.2, 4.0, 1.25), St('earth', (.62, .55, .48)), skip='B')
    if lod < 2:
        x0, x1 = 1.7, 3.5                                       # the patch
        ys = np.array([-4.0, -2.0, -.15])
        g0 = [[(x, y, roof(y) + .035) for x in (x0, x1)] for y in ys]
        p.grid(g0, St('tin', srgb('#a9664a'), smooth=30), uv=np.array([[(x, -y * 1.15) for x in (x0, x1)] for y in ys]))
    if lod == 0:
        g = np.random.default_rng(62)
        p.lathe([(.0, 0), (.20, .03), (.36, .11), (.37, .12), (.35, .115), (.18, .045), (.0, .02)], 14, St('paint', srgb('#c9c7bf'), smooth=70), (0, 0, 0)) if False else None
        d = Part().lathe([(.0, 0), (.20, .03), (.36, .11), (.37, .13), (.18, .055), (.0, .025)], 14, St('paint', srgb('#bdbbb2'), smooth=70)); d.cyl((0, 0, .03), (0, .02, .36), .008, n=4, st=ZINC)
        p += d.tilt('x', 52).move(4.4, y0 - .42, F + 2.0); p.cyl((4.4, y0 - .05, F + 1.7), (4.4, y0 - .36, F + 1.98), .02, n=5, st=ZINC)
        stones_on(p, roof, (-4.4, -2.7, -.6, 1.4, 4.4), (-3.5, -1.0, -2.2), 7, 0)
        p.cyl((-4.9, -1.5, roof(-1.5) + .07), (1.4, -1.62, roof(-1.62) + .07), .045, .035, n=6, st=POLE, caps='01')
        # Under the lean-to: hearth stones, pots, stacked wood; outside a water drum fed by a pipe, jerricans.
        for i in range(46):
            r = g.uniform(.045, .075)
            c = np.array([5.32 + (i // 8) * .0, -1.6 + (i % 8) * .15, .08 + (i // 8) * .14])
            p.cyl(c + (0, 0, r), c + (.62, 0, r), r, n=5, st=St('bark', (.78, .70, .60)), caps='1')
        p.cyl((-5.4, -2.7, -.1), (-5.4, -2.7, .80), .29, n=13, st=St('paint', srgb('#2c5c96')), caps='1')
        for x, y, c in ((-5.35, -2.1, '#c9b24a'), (-5.5, -1.75, '#3a7a58')):
            p.rbox((x, y, 0), (.20, .30, .40), St('paint', c), r=.03)
        cobs(p, np.arange(-4.4, -1.9, .22), y0 - .5, F + 2.02, 0, g); cobs(p, np.arange(.3, 1.6, .24), y0 - .5, F + 2.02, 0, g)
        basket(p, 1.1, y0 - .32, F, 0); basket(p, .62, y0 - .28, F, 0, .17, .42)
        for x, y, k, nme in ((-5.5, 2.4, .8, 'fern'), (7.6, -2.0, .6, 'grass'), (7.5, 2.5, .8, 'fern'), (-3.1, -4.0, .4, 'grass'), (3.2, -3.9, .45, 'grass')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60, tilt=10)
    elif lod == 1:
        cobs(p, np.arange(-4.3, -1.9, .5), y0 - .5, F + 2.02, 1, np.random.default_rng(1))
    return p


book.put('mong_b', *(house_b(i) for i in range(3)), reach=2.2, extras={'lamps': [lamp(-.9, -3.6, 2.0, 'tube', .7)], 'smoke': [6.4, 2.75, -.6]})


# ------------------------------------------------------------------------------------------------ the small one

C = House(w=8, d=5, h=2.3, wall='plank', roof='tin', rise=1.75, eaves=(1.0, .75, .6), floor=.26, seed=71,
          holes=[Hole('S', -1.7, 'door', w=1.1, h=1.8), Hole('E', 0, 'shutter', w=.6, h=.5, z=1.15)])


def house_c(lod):
    """8 x 5 m: a room and an open bay for the cart, the plough and the wood, a ladder to the loft."""
    p = C.build(lod)
    F, y0 = .26, -2.5
    roof = on_roof(C, F + 2.3)
    # The open bay: black behind the poles of the pen.
    p.add([(.7, y0 - .02, F + .02), (3.8, y0 - .02, F + .02), (3.8, y0 - .02, F + 2.0), (.7, y0 - .02, F + 2.0)], BLACK.but(tint=np.array([.014, .012, .011])))
    if lod < 2:
        for z in (.45, .85, 1.25):
            p.cyl((.55, y0 - .10, F + z), (3.95, y0 - .12, F + z + .03), .045, .038, n=SIDES[lod], st=POLE, caps='01')
        for x in (.72, 2.25, 3.80):
            p.box((x, y0 - .03, F), (.14, .14, 2.05), BEAM.but(rot=True), skip='TB')
    if lod == 0:
        g = np.random.default_rng(72)
        ladder(p, (-.15, y0 - 1.0, 0), (-.05, y0 - .12, 2.75), .42, 0)
        shingles_loose(p, lambda r: (r.uniform(-4.2, 4.2), (y := -r.uniform(.4, 3.2)), roof(y) + .02, 33), 9, 12)
        stones_on(p, roof, (-3.6, -.8, 2.6), (-.8, -2.6, -1.8), 8, 0)
        for i in range(30):                                    # split wood beside the door
            r = g.uniform(.05, .08)
            c = np.array([-3.75 + (i % 6) * .16 + .08 * ((i // 6) % 2), y0 - .06, F + .02 + (i // 6) * .145])
            p.cyl(c + (0, 0, r), c + (0, -.46, r), r, n=5, st=St('wood', srgb(('#a5835a', '#8f7355', '#b98b57')[i % 3])), caps='1')
        p.cyl((-.95, y0 - 1.5, -.05), (-.95, y0 - 1.5, .36), .21, .19, n=9, st=St('bark', (.8, .72, .62)), caps='1')
        p.cyl((-.97, y0 - 1.52, .36), (-.70, y0 - 1.95, .78), .015, n=5, st=POLE); p.box((-.96, y0 - 1.5, .34), (.03, .16, .12), St('steel', (.45, .43, .42)))
        basket(p, 4.25, y0 + .3, 0, 0)
        for x, y, k, nme in ((-4.3, 2.2, .8, 'fern'), (4.3, -2.4, .5, 'grass'), (4.4, 2.3, .8, 'fern'), (-4.2, -2.6, .4, 'grass')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60, tilt=10)
    return p


book.put('mong_c', *(house_c(i) for i in range(3)), reach=2.0, extras={'smoke': [-1.7, 4.2, 0]})


# ------------------------------------------------------------------------------------------------ round the houses

def fence(lod):
    """Three metres of split bamboo woven between stakes, 1.1 m high, every lath cut where the knife happened to fall."""
    p = Part()
    g = np.random.default_rng(81)
    n = (30, 9, 1)[lod]
    tone = ['#a99a78', '#8d8168', '#bba981', '#766c58']
    if lod == 2:
        q = [(-1.5, 0, 0), (1.5, 0, 0), (1.5, 0, 1.02), (-1.5, 0, 1.02)]
        s = St('bamboo', (.72, .66, .56), moss=.2)
        p.add(q, s); p.add(q[::-1], s)
        return p
    for i in range(n):
        x = -1.5 + 3 * (i + .5) / n
        w = 3 / n * g.uniform(.62, .95)
        h, y = g.uniform(.88, 1.18), .012 * (1 if i % 2 else -1)
        t = g.uniform(-.03, .03)
        st = St('bamboo', srgb(tone[g.integers(4)]) * g.uniform(.95, 1.35), scale=.5, moss=.14, off=(g.uniform(0, 1), g.uniform(0, 1)))
        q = [(x - w / 2, y, -.12), (x + w / 2, y, -.12), (x + w / 2 + t, y + g.uniform(-.02, .02), h + g.uniform(-.04, .04)), (x - w / 2 + t, y, h)]
        p.add(q, st); p.add(q[::-1], st)
    for x in (-1.46, 0, 1.46):
        p.cyl((x, .03, -.35), (x + g.uniform(-.03, .03), .05, 1.24), .036, .028, n=SIDES[lod], st=CANE, caps='1')
    for z in (.28, .68, .95):
        a, b = (-1.55, -.030, z + g.uniform(-.03, .03)), (1.55, -.030, z + g.uniform(-.03, .03))
        p.cyl(a, b, .018, n=4 if lod == 0 else 3, st=CANE, caps='')
        if lod == 0:
            p.cyl((a[0], .034, a[2] + .02), (b[0], .034, b[2] - .01), .018, n=4, st=CANE)
    if lod == 0:
        for x, k, nme in ((-1.2, .42, 'grass'), (.5, .34, 'grass'), (1.3, .5, 'fern')):
            sprig(p, nme, (x, -.12, -.03), k, turn=x * 60)
    return p


book.put('fence_split', *(fence(i) for i in range(3)), reach=.7)


def rack(lod):
    """Frame of logs with a little roof, hung full of maize: 2.6 m wide, 2.3 m high."""
    p = Part()
    g = np.random.default_rng(91)
    n = SIDES[lod]
    for x in (-1.25, 1.25):
        for s in (-1, 1):
            p.cyl((x + g.uniform(-.03, .03), s * .42, -.3), (x, s * .06, 2.12), .05, .04, n=n, st=POLE, caps='1')
    for z in (.78, 1.38, 1.98):
        p.cyl((-1.42, 0, z), (1.42, .01, z + .02), .038, .032, n=n, st=POLE, caps='01')
        if lod < 2:
            cobs(p, np.arange(-1.15, 1.2, .135 if lod == 0 else .36), 0, z - .02, lod, g, .36, .52)
    if lod == 2:
        p.box((0, 0, .32), (2.4, .16, 1.6), St('straw', srgb('#cf9836') * 1.2), skip='B')
    sheet_ = SHINGLE.but(moss=.3)
    for s in (-1, 1):
        q = [(-1.62, s * .72, 1.94), (1.62, s * .72, 1.94), (1.62, 0, 2.36), (-1.62, 0, 2.36)]
        q = q if s < 0 else [q[1], q[0], q[3], q[2]]
        p.add(q, sheet_); p.add([(a, b, c - .03) for a, b, c in q][::-1], BEAM.but(tint=BEAM.tint * .5))
    return p


book.put('maize_rack', *(rack(i) for i in range(3)), reach=1.0)


def bed(lod):
    """Vegetable bed 4 x 1.15 m of dark earth, two rows of mustard greens and a row of garlic, edged with stones; no two plants alike."""
    p = Part()
    g = np.random.default_rng(101)
    soil = St('earth', (.36, .30, .25), moss=.05)
    nx = (12, 5, 1)[lod]
    xs = np.linspace(-2, 2, nx + 1)
    prof = [(-.62, -.12), (-.48, .12), (.0, .16), (.48, .12), (.62, -.12)] if lod < 2 else [(-.62, -.12), (0, .16), (.62, -.12)]
    p.grid([[(x, y, z + (g.uniform(-.02, .02) if lod == 0 and abs(y) < .6 else 0)) for x in xs] for y, z in prof], soil.but(smooth=60))
    for s in (-1, 1):
        q = [(s * 2, y, z) for y, z in prof]
        p.poly(q if s > 0 else q[::-1], soil)
    if lod < 2:
        for i, x in enumerate(np.arange(-1.8, 1.85, .31 if lod == 0 else .62)):
            for y in (-.30, .05):
                if g.random() < .12:
                    continue
                k = g.uniform(.26, .42)
                c = np.array([.62, .74, .42]) * g.uniform(.7, 1.2)
                if lod == 0:                                    # broad leaves that open like a rosette
                    for j in range(6):
                        a = j * 1.05 + i
                        d, u = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
                        o = np.array([x + g.uniform(-.03, .03), y, .14])
                        l = k * g.uniform(.8, 1.1)
                        q = [o - u * .02, o + u * .02, o + d * l * .55 + u * l * .26 + (0, 0, l * .42), o + d * l + (0, 0, l * .34), o + d * l * .55 - u * l * .26 + (0, 0, l * .42)]
                        st = St('hedge', c * np.array([.9, 1.05, .8]), smooth=80, off=(g.uniform(0, 2), g.uniform(0, 2)), scale=.25)
                        p.poly(q, st); p.poly(q[::-1], st.but(tint=st.tint * .8))
                else:
                    sprig(p, 'shrub', (x, y, .10), k * 1.2, turn=i * 50, tint=(.7, .85, .5))
            if lod == 0:
                sprig(p, 'grass', (x + .1, .36, .10), g.uniform(.22, .32), turn=i * 40, tint=(.62, .72, .55), sway=.01)
    if lod == 0:
        for i in range(9):
            boulder(p, (-2.0 + i * .5, -.66 + g.uniform(-.04, .04), -.08), g.uniform(.18, .28), 600 + i, STONE.but(moss=.3), n=5)
    return p


book.put('veg_bed', *(bed(i) for i in range(3)), reach=.6)


def flume(lod):
    """Water for the houses: halved bamboo on forked sticks, 6 m, falling into a hollowed log."""
    p = Part()
    g = np.random.default_rng(111)
    n = SIDES[lod]
    z = lambda x: .92 - (x + 3) * .055
    for i, (a, b) in enumerate(((-3.0, .15), (-.05, 2.55))):
        sec = [(.055 * math.cos(t), .055 * math.sin(t)) for t in np.linspace(0, -np.pi, (6, 4, 3)[lod])]
        path = [(a, .02 * i, z(a) + .02 * i), (b, .02 * i - .01, z(b) + .02 * i)]
        p.sweep(path, sec[::-1], CANE.but(tint=CANE.tint * .8), closed=False); p.sweep(path, [(x * .8, y * .8) for x, y in sec], CANE.but(tint=CANE.tint * .45), closed=False)
        p.sweep(path, [(.035, -.022), (-.035, -.022)], St('mirror', (.35, .38, .40)), closed=False)
    for x in (-2.6, -.9, 1.0, 2.1):
        if lod == 2 and x in (-.9, 2.1):
            continue
        h = z(x) - .05
        p.cyl((x + g.uniform(-.05, .05), 0, -.35), (x, 0, h - .10), .032, .026, n=n, st=POLE)
        if lod == 0:
            for s in (-1, 1):
                p.cyl((x, 0, h - .12), (x, s * .10, h + .10), .020, .014, n=5, st=POLE, caps='1')
    log = St('bark', (.74, .68, .60), moss=.45, smooth=60)
    p.cyl((2.35, -.80, .22), (2.35, .80, .22), .26, .24, n=(11, 7, 5)[lod], st=log, caps='01')
    p.box((2.35, 0, .38), (.34, 1.24, .105), log.but(tint=log.tint * .7)); p.add([(2.20, -.58, .488), (2.50, -.58, .488), (2.50, .58, .488), (2.20, .58, .488)], St('mirror', (.20, .23, .24)))
    if lod == 0:
        for i in range(8):
            boulder(p, (2.35 + g.uniform(-.55, .55), g.uniform(-1.0, 1.0), -.08), g.uniform(.2, .36), 700 + i, STONE.but(moss=.6))
        for x, y, k, nme in ((1.9, .8, .5, 'fern'), (2.8, -.6, .45, 'fern'), (-1.6, .1, .4, 'grass'), (2.75, .7, .4, 'grass')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60)
    return p


book.put('flume', *(flume(i) for i in range(3)), reach=.7)
book.save()
