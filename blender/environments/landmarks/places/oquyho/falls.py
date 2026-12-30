"""
What is built round the Silver Falls: both faces of Cầu Thác Bạc, the white footbridge, culvert heads of stone, baskets of stone.
  blender/environments/landmarks/build.sh places/oquyho/falls.py

The two bridge faces are straight here. The game bends them along the edge of the road and lets their upper edge follow its
fall (src/tracks/oquyho/falls.ts), so they are cut into short pieces: x along the road, -Y away from it, z = 0 the edge of the road.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from bits import *  # noqa: E402,F403

book = Book('falls', place='oquyho')
BLOCK = St('dressed', (1.04, 1.02, 1.0), moss=.12)
RING = GRANITE.but(tint=np.array([1.02, 1.01, .98]), moss=.08)
VOID = St('granite', (.03, .032, .035))
WET = GRANITE.but(tint=np.array([.50, .52, .52]), moss=.45)


def wall_face(p, xs, zs, st, y=0., inside=None):
    """A face of the plane y in cells; inside(x0, x1, z0, z1) -> True leaves a cell out."""
    for x0, x1 in zip(xs[:-1], xs[1:]):
        for z0, z1 in zip(zs[:-1], zs[1:]):
            if inside and inside(x0, x1, z0, z1):
                continue
            p.add([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], st)


def coping(p, x0, x1, y, w, z, h, lod, g, st=None, long=1.35):
    """Slabs laid end to end, no two of a length."""
    st = st or RING.but(moss=.3)
    if lod == 2:
        n = max(1, int((x1 - x0) / 5))
        for i in range(n):
            a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            p.box(((a + b) / 2, y, z), (b - a, w, h), st, skip='BEW')
        return
    x = x0
    while x < x1 - .02:
        l = min(g.uniform(.75, 1.25) * long * (1 if lod == 0 else 1.7), x1 - x)
        if x1 - x - l < .4:
            l = x1 - x
        s = st.but(off=(g.uniform(0, 3), g.uniform(0, 3)), tint=st.tint * g.uniform(.86, 1.08))
        if lod == 0:
            p.rbox((x + l / 2, y + g.uniform(-.012, .012), z + g.uniform(-.006, .006)), (l - .014, w, h), s, r=.022)
        else:
            p.box((x + l / 2, y, z), (l, w, h), s, skip='B' if h < .3 else '')
        x += l


def parapet(p, x0, x1, y, z, lod, g, h=.86, t=.42):
    """Low wall with piers every 4 m or so; y is its outer face."""
    n = max(1, int(round((x1 - x0) / 4.4)))
    zs = [z, z + h]
    xs = np.linspace(x0, x1, int((x1 - x0) / (1.1 if lod == 0 else 2.2 if lod == 1 else 5)) + 1)
    wall_face(p, xs, zs, BLOCK, y)
    for a, b in zip(xs[:-1], xs[1:]):
        p.add([(b, y + t, z), (a, y + t, z), (a, y + t, z + h), (b, y + t, z + h)], BLOCK)
    coping(p, x0 - .1, x1 + .1, y + t / 2, t + .16, z + h, .15, lod, g)
    if lod < 2:
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            p.box((x, y + t / 2, z - .02), (.62, t + .20, h + .22), BLOCK, skip='B')
            p.frustum((x, y + t / 2, z + h + .20), (.76, t + .34), (.40, t * .5), .20, RING.but(moss=.35), skip='')


def arch(lod):
    """Valley face, 26 m: a round arch of 7 m, 4.8 m high, a ring of 25 wedge stones, two buttresses, a string course, a parapet."""
    p = Part()
    g = np.random.default_rng(61)
    L, R, floor, spring, deep = 13.0, 3.5, -6.3, -5.0, -10.5
    crown = spring + R
    n = (25, 13, 9)[lod]
    an = np.linspace(np.pi, 0, n + 1)
    inner = [(R * math.cos(a), spring + R * math.sin(a)) for a in an]
    t = .58
    # The face: a panel over the arch and cells to both sides.
    step = (1.0, 2.0, 4.0)[lod]
    outer_x = R + t
    side = np.linspace(outer_x, L, int(round((L - outer_x) / step)) + 1)
    zs = {0: [deep, -8.4, floor, -4.7, -3.2, -1.7, -.78, -.18], 1: [deep, floor, -3.2, -.9, -.18], 2: [deep, -4.5, -.18]}[lod]
    for s in (-1, 1):
        xs = np.sort(side * s)
        wall_face(p, xs, zs, BLOCK)
    # Between the ring and the string course, and the piers below the springing.
    out = [((R + t) * math.cos(a), spring + (R + t) * math.sin(a)) for a in an]
    for (x0, z0), (x1, z1) in zip(out[:-1], out[1:]):
        mid = [(x0, 0, z0), (x1, 0, z1), (x1, 0, -.18), (x0, 0, -.18)]
        if lod == 0 and min(z0, z1) < -2.4:
            m = max(z0, z1) + .5
            p.add([(x0, 0, z0), (x1, 0, z1), (x1, 0, m), (x0, 0, m)], BLOCK); p.add([(x0, 0, m), (x1, 0, m), (x1, 0, -.18), (x0, 0, -.18)], BLOCK)
        else:
            p.add(mid, BLOCK)
    # Ring: every stone a wedge that stands out by its own few centimetres; the keystone is longer.
    for i in range(n):
        a0, a1 = an[i], an[i + 1]
        key = i == n // 2
        r0, r1 = R - (.05 if key else 0), R + t + (.20 if key else g.uniform(-.03, .05) if lod == 0 else 0)
        o = -(.14 if key else .07 + (g.uniform(-.015, .02) if lod == 0 else 0))
        gap = .004 if lod == 0 else 0
        c = [(r * math.cos(a), spring + r * math.sin(a)) for r, a in ((r0, a0 - gap), (r0, a1 + gap), (r1, a1 + gap), (r1, a0 - gap))]
        st = RING.but(off=(g.uniform(0, 3), g.uniform(0, 3)), tint=RING.tint * g.uniform(.84, 1.10))
        f = [(x, o, z) for x, z in c]
        b = [(x, .02, z) for x, z in c]
        p.add(f, st)
        if lod < 2:
            p.add([f[3], f[2], b[2], b[3]], st); p.add([f[1], f[0], b[0], b[1]], st)
            if lod == 0:
                p.add([f[2], f[1], b[1], b[2]], st.but(tint=st.tint * .6)); p.add([f[0], f[3], b[3], b[0]], st.but(tint=st.tint * .6))
    for s in (-1, 1):                                          # jambs below the springing in long and short work
        z = floor - 1.6
        k = 0
        while z < spring - .02:
            h = min((.52, 1.3, 3)[lod] * g.uniform(.9, 1.1), spring - z)
            w = t + (.26 if k % 2 else 0) * (lod == 0)
            p.box((s * (R + w / 2), -.03, z), (w, .10, h - (.01 if lod == 0 else 0)), RING.but(off=(g.uniform(0, 3), z), tint=RING.tint * g.uniform(.82, 1.05), moss=.25), skip='N' if lod == 0 else 'NTB')
            z += h; k += 1
    # Inside: the barrel goes 1.7 m deep into the dark. The road itself lies on solid ground behind it.
    prof = [(-R, floor - 1.5)] + inner + [(R, floor - 1.5)]
    dark = np.array([1., 1., .06, .06])
    for (x0, z0), (x1, z1) in zip(prof[:-1], prof[1:]):
        for y0, y1, k0, k1 in (((-.05, .75, 1, .42), (.75, 1.7, .42, .05)) if lod < 2 else ((-.05, 1.7, 1, .05),)):
            q = [(x0, y0, z0), (x1, y0, z1), (x1, y1, z1), (x0, y1, z0)][::-1]
            tint = np.array([BLOCK.tint * k1, BLOCK.tint * k1, BLOCK.tint * k0, BLOCK.tint * k0]) * .7
            p.add(q, BLOCK.but(smooth=30, moss=.35), tint=tint)
    p.poly([(x, 1.7, z) for x, z in prof], VOID)
    p.add([(-R, -1.3, floor - .28), (R, -1.3, floor - .28), (R, 1.7, floor), (-R, 1.7, floor)], WET)
    if lod < 2:
        p.box((0, -1.45, floor - 1.4), (2 * R + .8, .5, 1.14), WET, skip='B')
    # Buttresses with weathered caps.
    for x in (-6.4, 6.4):
        w = 1.25
        p.add([(x - w / 2, -.85, deep), (x + w / 2, -.85, deep), (x + w / 2, -.42, -2.1), (x - w / 2, -.42, -2.1)], BLOCK)
        p.add([(x - w / 2, -.42, -2.1), (x + w / 2, -.42, -2.1), (x + w / 2, 0, -1.35), (x - w / 2, 0, -1.35)], RING.but(moss=.5))
        for s in (-1, 1):
            q = [(x + s * w / 2, -.85, deep), (x + s * w / 2, 0, deep), (x + s * w / 2, 0, -1.35), (x + s * w / 2, -.42, -2.1)]
            p.poly(q if s > 0 else q[::-1], BLOCK)
    # String course, parapet, the ends turned back into the bank.
    coping(p, -L, L, .12, .62, -.18, .20, lod, g, RING.but(moss=.32), 1.7)
    parapet(p, -L + .1, L - .1, -.02, .02, lod, g)
    for s in (-1, 1):
        q = [(s * L, 0, deep), (s * L, 3.2, deep), (s * L, 3.2, 0), (s * L, 0, 0)]
        p.add(q if s > 0 else q[::-1], BLOCK)
    if lod == 0:
        for x, z in ((-9.6, -2.6), (-8.0, -4.9), (8.3, -2.5), (9.9, -4.7), (-4.9, -2.3), (4.9, -2.3), (11.6, -2.9), (-11.6, -3.0)):
            p.box((x, -.05, z), (.20, .16, .05), RING, skip='N'); p.box((x, -.02, z - .16), (.15, .04, .16), VOID, skip='N')
            p.add([(x - .16, -.006, z - 1.7), (x + .13, -.006, z - 1.7), (x + .09, -.006, z - .15), (x - .09, -.006, z - .15)], WET.but(moss=.8))
        for x, z, k, nme in ((-6.9, -1.6, .8, 'fern'), (6.2, -1.55, .9, 'fern'), (-3.0, -.5, .7, 'fern'), (2.4, -.6, .6, 'vine'), (-10.4, -.4, .9, 'vine'), (9.0, -.35, .8, 'fern'), (-5.1, -3.9, .6, 'fern'), (12.1, -1.4, .9, 'vine'), (4.6, -5.2, .7, 'fern'), (-3.9, -6.1, .8, 'fern'), (-8.6, -1.9, .6, 'fern')):
            sprig(p, nme, (x, -.16, z), k, turn=x * 40, tilt=16, hang=nme == 'vine')
        p.wear(lambda q, f: .5 * ramp(-4.6, -7.5, q[:, 2]) + .55 * ramp(.52, .80, fbm(q, 1.7, 3)) + .25 * ramp(-1.2, -.3, q[:, 2]) if f.surf in ('dressed', 'granite') else np.zeros(len(q)))
        p.shade(lambda q: 1 - .38 * ramp(.45, .8, fbm(q * (1.3, 1.3, .22), 1.6, 9)) * ramp(.1, -.7, q[:, 2]))
    else:
        p.wear(lambda q, f: .42 * ramp(-3.5, -7.5, q[:, 2]) + .20 if f.surf in ('dressed', 'granite') else np.zeros(len(q)))
        p.shade(lambda q: np.full(len(q), .90))
    return p


book.put('bridge_arch', *(arch(i) for i in range(3)), ground=None, reach=1.8, extras={'length': 26, 'bed': -6.3})


def inlet(lod):
    """Pool face, 15 m: two flat openings of 2.4 m under slabs, a pier with a cutwater between them, side walls into the banks."""
    p = Part()
    g = np.random.default_rng(71)
    L, top, bed, deep = 7.5, -.62, -2.6, -5.0
    xs = {0: [-L, -6.2, -5, -3.9, -2.85], 1: [-L, -5, -2.85], 2: [-L, -2.85]}[lod]
    zs = {0: [deep, bed, -1.6, top, -.18], 1: [deep, -1.6, -.18], 2: [deep, -.18]}[lod]
    wall_face(p, xs, zs, BLOCK); wall_face(p, [-x for x in xs[::-1]], zs, BLOCK)
    for s in (-1, 1):
        for w, x in ((2.7, s * 1.5),):                         # lintels
            p.box((x, .16, top), (w + .3, .60, .42), RING.but(off=(x, .3), tint=RING.tint * g.uniform(.85, 1.02), moss=.3))
        x0, x1 = (s * .42, s * 2.85)
        a, b = min(x0, x1), max(x0, x1)
        q = [(a, .1, bed), (b, .1, bed), (b, .1, top), (a, .1, top)]
        dk = lambda k: np.array([BLOCK.tint * .55, BLOCK.tint * .55, BLOCK.tint * k, BLOCK.tint * k])
        p.add([(a, 0, deep), (a, 1.6, deep), (a, 1.6, top), (a, 0, top)], BLOCK, tint=np.array([BLOCK.tint * k for k in (.6, .05, .05, .6)]))
        p.add([(b, 1.6, deep), (b, 0, deep), (b, 0, top), (b, 1.6, top)], BLOCK, tint=np.array([BLOCK.tint * k for k in (.05, .6, .6, .05)]))
        p.add([(a, 1.6, deep), (b, 1.6, deep), (b, 1.6, top), (a, 1.6, top)], VOID)
        p.add([(a, 1.6, top), (b, 1.6, top), (b, .4, top), (a, .4, top)][::-1], VOID)
    # Pier: a nose of three stones against the stream.
    zz = np.linspace(-3.4, top, (5, 3, 2)[lod])
    for z0, z1 in zip(zz[:-1], zz[1:]):
        st = RING.but(off=(z0, 1), tint=RING.tint * g.uniform(.8, 1.0), moss=.5)
        k = g.uniform(-.02, .02) if lod == 0 else 0
        c = [(-.42, .3), (-.42, -.25 + k), (0, -.72 + k), (.42, -.25 + k), (.42, .3)]
        for a, b in zip(c[:-1], c[1:]):
            p.add([(*a, z0), (*b, z0), (*b, z1), (*a, z1)], st)
    p.poly([(-.42, .3, top), (-.42, -.25, top), (0, -.72, top), (.42, -.25, top), (.42, .3, top)], RING.but(moss=.6))
    coping(p, -L, L, .16, .66, -.18, .20, lod, g, RING.but(moss=.35), 1.6)
    parapet(p, -L + .1, L - .1, .0, .02, lod, g, h=.70)
    for s in (-1, 1):
        q = [(s * L, 0, deep), (s * L, 2.4, deep), (s * L, 2.4, 0), (s * L, 0, 0)]
        p.add(q if s > 0 else q[::-1], BLOCK)
    if lod == 0:
        for x, z, k, nme in ((-3.6, -.5, .6, 'fern'), (3.4, -.45, .7, 'fern'), (-5.8, -.3, .7, 'vine'), (6.1, -1.2, .7, 'fern'), (.0, -.6, .5, 'fern'), (5.0, -.2, .6, 'vine')):
            sprig(p, nme, (x, -.12, z), k, turn=x * 40, tilt=14, hang=nme == 'vine')
        for i in range(7):
            boulder(p, (g.uniform(-6.5, 6.5), g.uniform(-1.6, -.5), -2.3), g.uniform(.5, 1.0), 200 + i, STONE.but(moss=.55))
        p.wear(lambda q, f: .7 * ramp(-1.0, -1.9, q[:, 2]) + .4 * ramp(.52, .80, fbm(q, 1.3, 5)) if f.surf in ('dressed', 'granite') else np.zeros(len(q)))
        p.shade(lambda q: 1 - .45 * ramp(-1.1, -1.8, q[:, 2]))
    else:
        p.wear(lambda q, f: .6 * ramp(-1.0, -1.9, q[:, 2]) + .2 if f.surf in ('dressed', 'granite') else np.zeros(len(q)))
        p.shade(lambda q: 1 - .42 * ramp(-1.1, -1.8, q[:, 2]))
    return p


book.put('bridge_inlet', *(inlet(i) for i in range(3)), ground=None, reach=1.5, extras={'length': 15})


# ------------------------------------------------------------------------------------------------ footbridge

def footbridge(lod):
    """
    Fourteen metres of thin white steel over the middle ledge: two arched ribs with a rise of 2 m, struts, a cambered deck of
    chequer plate, rails of tube and rope. x along it, z = 0 the deck at the abutments.
    """
    p = Part()
    WHITE_ = St('paint', srgb('#eceae2'), moss=.02, smooth=60)
    under = WHITE_.but(tint=WHITE_.tint * .8)
    L, half, camber = 7.0, .80, .85
    deck = lambda x: camber * (1 - (x / L) ** 2)
    rib = lambda x: -1.28 + (camber - .20 + 1.28) * (1 - (x / 6.75) ** 2)
    m = (16, 8, 5)[lod]
    xr = np.linspace(-6.75, 6.75, m + 1)
    xd = np.linspace(-L, L, (15, 8, 5)[lod])
    sec = lambda w, h: [(w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2), (-w / 2, -h / 2)]
    for s in (-1, 1):
        y = s * (half - .06)
        p.sweep([(x, y, rib(x)) for x in xr], sec(.13, .20) if lod < 2 else sec(.16, .26), WHITE_.but(smooth=0))
        p.sweep([(x, y + s * .05, deck(x) - .10) for x in xd], sec(.07, .20), WHITE_.but(smooth=0))
        # Struts between rib and deck.
        for x in np.arange(-6, 6.1, 1.0 if lod == 0 else 2.0) if lod < 2 else ():
            if deck(x) - .18 - rib(x) > .16:
                p.cyl((x, y, rib(x) + .05), (x, y, deck(x) - .14), .032 if lod == 0 else .045, n=6 if lod == 0 else 4, st=WHITE_)
        # Rail: posts lean out a little, a tube on top, three ropes.
        hgt = 1.06
        px = np.linspace(-L + .12, L - .12, 15 if lod == 0 else 8 if lod == 1 else 5)
        rail = lambda x, h: (x, s * (half + .02 + .05 * h), deck(x) + h)
        for x in px:
            if lod == 0:
                p.box(tuple(np.array(rail(x, 0)) - (0, 0, .16)), (.045, .035, .10), WHITE_, skip='')
            p.cyl(rail(x, -.12), rail(x, hgt), (.022, .030, .05)[lod], n=(6, 4, 3)[lod], st=WHITE_)
        for h, r in (((hgt, .030), (.74, .010), (.46, .010), (.18, .010)) if lod == 0 else ((hgt, .036), (.5, .018)) if lod == 1 else ((hgt, .055),)):
            xs = np.linspace(-L + .12, L - .12, (29 if h == hgt else 15) if lod == 0 else 8 if lod == 1 else 5)
            for a, b in zip(xs[:-1], xs[1:]):
                p.cyl(rail(a, h), rail(b, h), r, n=(7 if r > .02 else 3) if lod == 0 else 3, st=WHITE_ if r > .012 else ZINC)
    plate = St('steel', (.62, .64, .66), moss=.12, smooth=20)
    for a, b in zip(xd[:-1], xd[1:]):
        k = 0 if lod == 0 else 0
        p.add([(a, -half, deck(a)), (b, -half, deck(b)), (b, half, deck(b)), (a, half, deck(a))], plate)
        p.add([(a, half, deck(a) - .03), (b, half, deck(b) - .03), (b, -half, deck(b) - .03), (a, -half, deck(a) - .03)], under)
        if lod < 2:
            for s in (-1, 1):
                q = [(a, s * half, deck(a) - .05), (b, s * half, deck(b) - .05), (b, s * half, deck(b) + .02), (a, s * half, deck(a) + .02)]
                p.add(q if s < 0 else q[::-1], WHITE_.but(smooth=0))
    if lod == 0:
        for x in np.arange(-6, 6.1, 1.0):                      # cross beams, and braces between the ribs
            p.box((x, 0, deck(x) - .17), (.07, 2 * half - .1, .12), under, skip='')
        for i, x in enumerate(np.arange(-6, 5.1, 2.0)):
            a, b = (x, -.7, rib(x)), (x + 2, .7, rib(x + 2))
            p.cyl(a, b, .022, n=4, st=under); p.cyl((x, .7, rib(x)), (x + 2, -.7, rib(x + 2)), .022, n=4, st=under)
            p.cyl((x, -.7, rib(x)), (x, .7, rib(x)), .030, n=5, st=under)
        for x in np.arange(-6.6, 6.7, .44):                    # ribs of the plate, so that shoes hold in the wet
            p.box((x, 0, deck(x) - .002), (.02, 1.5, .012), plate.but(tint=np.array([.8, .8, .8])), skip='B')
    # Abutments: blocks set on the rock, with a niche for the springing.
    for s in (-1, 1):
        b = Part()
        st = BLOCK.but(moss=.45)
        b.box((s * 7.75, 0, -4.2), (1.7, 2.5, 3.0), st, skip='B')
        b.box((s * 7.95, 0, -1.2), (1.3, 2.5, 1.02), st, skip='B')
        if lod == 0:
            for x, w in ((7.62, .62), (8.28, .66)):
                b.rbox((s * x, 0, -.20), (w - .01, 2.66, .20), RING.but(moss=.45, off=(x, s)), r=.02)
            b.rbox((s * 7.05, 0, -1.34), (.62, 2.3, .16), RING.but(moss=.6), r=.02)
            for y in (-1.16, 1.16):
                b.box((s * 7.45, y, 0), (.30, .30, 1.12), RING.but(moss=.3), skip='B'); b.frustum((s * 7.45, y, 1.12), (.38, .38), (.16, .16), .14, RING.but(moss=.45))
            sprig(b, 'fern', (s * 8.3, -1.1, -.9), .8, turn=20 * s, tilt=20); sprig(b, 'fern', (s * 6.95, 1.2, -1.3), .7, turn=70 * s, tilt=14); sprig(b, 'fern', (s * 8.5, 1.3, -.8), .9, turn=130 * s, tilt=14)
        else:
            b.box((s * 7.95, 0, -.20), (1.34, 2.66, .20), RING.but(moss=.45), skip='B')
        p += b
    if lod == 0:                                               # rust runs down from the joints
        p.shade(lambda q: np.stack([1 - .10 * (v := ramp(.62, .86, fbm(q * (3, 3, .6), .6, 4))), 1 - .34 * v, 1 - .50 * v], 1))
        p.wear(lambda q, f: .5 * ramp(-.6, -2.6, q[:, 2]) + .4 * ramp(.5, .8, fbm(q, .9, 2)) if f.surf in ('dressed', 'granite') else np.zeros(len(q)))
    return p


book.put('footbridge', *(footbridge(i) for i in range(3)), ground=None, reach=1.2, extras={'half': 8.6})


# ------------------------------------------------------------------------------------------------ culverts

def culvert(lod):
    """Head of a stone culvert, mouth 2 x 1.8 m under a lintel; wings fall away to both sides, slabs below the mouth. Origin: top of the coping."""
    p = Part()
    g = np.random.default_rng(81)
    W, H, t = 1.0, 1.8, .55
    top = -.62                                                  # underside of the lintel
    bed = top - H
    deep = bed - 1.0
    for s in (-1, 1):
        z, k = deep, 0
        while z < top - .02:
            h = min((.42, 1.0, 4)[lod] * g.uniform(.88, 1.12), top - z)
            if top - z - h < .15:
                h = top - z
            w = t + (.22 if k % 2 else 0) * (lod == 0) + .35
            x0, x1 = s * W, s * (W + w)
            p.box(((x0 + x1) / 2, .02, z), (w, .24, h - (.008 if lod == 0 else 0)), RING.but(off=(g.uniform(0, 3), z), tint=RING.tint * g.uniform(.80, 1.04), moss=.35), skip='N' if lod == 0 else 'NTB')
            z += h; k += 1
        # Wing: a wall that turns out by 40 degrees and falls to the ground.
        a, b = np.array([s * (W + t), 0, 0]), np.array([s * (W + t + 1.75), -1.55, 0])
        d = (b - a) / np.linalg.norm(b - a)
        nrm = np.array([d[1], -d[0], 0]) * s
        if nrm[1] > 0:
            nrm = -nrm
        m = (4, 2, 1)[lod]
        for i in range(m):
            q0, q1 = a + (b - a) * i / m, a + (b - a) * (i + 1) / m
            z0, z1 = -.14 - 1.55 * i / m, -.14 - 1.55 * (i + 1) / m
            if lod == 0:                                        # stepped like the courses
                z1 = z0
            f = [q0 + (0, 0, deep), q1 + (0, 0, deep), q1 + (0, 0, z1), q0 + (0, 0, z0)]
            p.add(f if s > 0 else f[::-1], BLOCK.but(moss=.3))
            r = [v - nrm * .42 for v in f]
            p.add(r[::-1] if s > 0 else r, BLOCK.but(moss=.3))
            c = [f[3], f[2], r[2], r[3]]
            if lod == 0:
                u = [v + (0, 0, .13) for v in c]
                st = RING.but(moss=.5, off=(i, s), tint=RING.tint * g.uniform(.85, 1.05))
                for face in (u if s > 0 else u[::-1], [c[0], c[1], u[1], u[0]] if s > 0 else [c[1], c[0], u[0], u[1]], [c[1], c[2], u[2], u[1]] if s > 0 else [c[2], c[1], u[1], u[2]]):
                    p.add(face, st)
                p.add([f[1], r[1], r[2] + (0, 0, .0), f[2]] if s > 0 else [r[1], f[1], f[2], r[2]], BLOCK.but(moss=.3))
            else:
                p.add(c if s > 0 else c[::-1], RING.but(moss=.5))
        q = [b + (0, 0, deep), b - nrm * .42 + (0, 0, deep), b - nrm * .42 + (0, 0, -1.69), b + (0, 0, -1.69)]
        p.add(q if s > 0 else q[::-1], BLOCK.but(moss=.4))
    p.box((0, .04, top), (2 * W + 1.1, .34, .46), RING.but(off=(1, 2), moss=.35))
    coping(p, -W - t - .30, W + t + .30, .10, .66, -.17, .17, lod, g, RING.but(moss=.45), 1.2)
    # The mouth.
    k0, k1 = .62, .04
    tint = lambda *k: np.array([BLOCK.tint * v for v in k])
    p.add([(-W, 0, deep), (-W, 1.5, deep), (-W, 1.5, top), (-W, 0, top)], BLOCK, tint=tint(k0, k1, k1, k0))
    p.add([(W, 1.5, deep), (W, 0, deep), (W, 0, top), (W, 1.5, top)], BLOCK, tint=tint(k1, k0, k0, k1))
    p.add([(-W, 1.5, top), (W, 1.5, top), (W, .15, top), (-W, .15, top)][::-1], VOID)
    p.add([(-W, 1.5, deep), (W, 1.5, deep), (W, 1.5, top), (-W, 1.5, top)], VOID)
    p.add([(-W - .1, -1.75, bed - .30), (W + .1, -1.75, bed - .30), (W + .1, 0, bed - .06), (-W - .1, 0, bed - .06)], WET)
    p.add([(-W, 0, bed - .06), (W, 0, bed - .06), (W, 1.5, bed), (-W, 1.5, bed)], WET, tint=np.array([WET.tint, WET.tint, WET.tint * .1, WET.tint * .1]))
    if lod < 2:
        p.box((0, -1.85, bed - 1.0), (2 * W + .9, .26, .72), WET, skip='B')
    if lod == 0:
        for i in range(8):
            boulder(p, (g.uniform(-1.5, 1.5), g.uniform(-2.6, -1.2), bed - .45), g.uniform(.25, .60), 300 + i, STONE.but(moss=.6))
        for x, y, z, k, nme in ((-1.7, -.5, -.9, .8, 'fern'), (1.9, -.7, -1.1, .9, 'fern'), (-1.2, .05, -.2, .5, 'fern'), (1.0, -.1, -.2, .55, 'vine'), (2.9, -1.4, -2.0, .8, 'fern'), (-2.8, -1.3, -1.9, .7, 'grass')):
            sprig(p, nme, (x, y, z), k, turn=x * 60, tilt=14, hang=nme == 'vine')
        p.wear(lambda q, f: .45 * ramp(bed + .9, bed - .2, q[:, 2]) + .4 * ramp(.5, .8, fbm(q, .9, 5)) if f.surf in ('dressed', 'granite') else np.zeros(len(q)))
        p.shade(lambda q: 1 - .30 * ramp(.45, .8, fbm(q * (2, 2, .4), 1.0, 9)) * ramp(-.05, -.6, q[:, 2]))
    return p


book.put('culvert_stone', *(culvert(i) for i in range(3)), ground=None, reach=1.4)


def spout(lod):
    """Where a rill comes through a retaining wall: a frame of four stones, black behind, a wet tongue below. The wall stands at y = 0."""
    p = Part()
    a, h = .45, .62
    st = RING.but(moss=.55, tint=RING.tint * .85)
    p.box((0, -.02, h), (1.5, .24, .26), st); p.box((0, -.05, -.12), (1.36, .32, .14), WET)
    for s in (-1, 1):
        p.box((s * (a + .16), -.02, 0), (.32, .22, h), st.but(off=(s, 0)), skip='TBN')
    p.add([(-a, -.02, 0), (a, -.02, 0), (a, -.02, h), (-a, -.02, h)], VOID)
    if lod == 0:
        sprig(p, 'fern', (-.6, -.12, .85), .6, turn=20, tilt=10); sprig(p, 'fern', (.55, -.12, .4), .5, turn=70, tilt=16); sprig(p, 'vine', (.2, -.13, .7), .5, turn=0, hang=True)
    return p


book.put('wall_spout', *(spout(i) for i in range(3)), ground=None, reach=.6)


# ------------------------------------------------------------------------------------------------ gabions, slab

def gabion(lod):
    """Two baskets of broken stone, 3 x 1 x 1 m together, bulging under their load."""
    p = Part()
    st = St('gabion', (1, .98, .95), moss=.10, smooth=70)
    n, m = ((6, 3), (3, 1), (1, 1))[lod]
    L, D, H = 1.5, .5, 1.0
    fx, fz = np.linspace(-L, L, n + 1), np.linspace(0, H, m + 1)
    push = lambda u, v: (.075 * math.sin(math.pi * v) * (.45 + .55 * abs(math.sin(math.pi * u * 1.5))) + .02 * math.sin(u * 17 + v * 5)) if lod < 2 else 0
    face = lambda s: [[(x, s * (D + push((x + L) / 3, z / H)), z - (.03 * (z / H) * math.sin(x * 2.1) if lod == 0 else 0)) for x in fx] for z in fz]
    uv = np.array([[(x + L, z) for x in fx] for z in fz])
    p.grid(face(-1), st, uv=uv)
    p.grid(face(1), st, uv=uv + (1, 0), flip=True)
    for s in (-1, 1):
        q = [(s * L, -D, 0), (s * L, D, 0), (s * L, D, H), (s * L, -D, H)]
        p.add(q if s > 0 else q[::-1], st, uv=np.array([(0, 0), (1, 0), (1, 1), (0, 1)] if s > 0 else [(0, 1), (1, 1), (1, 0), (0, 0)], float))
    f, b = face(-1)[-1], face(1)[-1]
    p.grid([f, [((a[0]), 0, H - (.05 if lod == 0 else 0)) for a in f], b], st, uv=np.array([[(x + L, y) for x in fx] for y in (0, .5, 1)]))
    if lod == 0:
        g = np.random.default_rng(91)
        for i in range(5):
            boulder(p, (g.uniform(-1.4, 1.4), -D - g.uniform(.05, .35), -.10), g.uniform(.16, .30), 400 + i, STONE.but(moss=.2))
        for x, k in ((-1.2, .5), (.4, .4), (1.45, .55)):
            sprig(p, 'grass', (x, -D + .06, H - .05), k, turn=x * 70, tilt=20)
    return p


book.put('gabion', *(gabion(i) for i in range(3)), reach=.9)


def slab(lod):
    """Two long slabs side by side over a stream, split from one block, on a low pier at each end. 4.6 x 1.45 m; x along the path, z = 0 the top."""
    p = Part()
    g = np.random.default_rng(95)
    for y, w in ((-.37, .70), (.37, .72)):
        st = GRANITE.but(moss=.35, off=(y, 1), tint=np.array([.85, .87, .88]))
        if lod == 0:
            xs = np.linspace(-2.3, 2.3, 8)
            e = g.uniform(-.035, .035, (4, 8))
            up = [[(x, y - w / 2 + e[0][i], -.02 + .012 * math.sin(i)) for i, x in enumerate(xs)], [(x, y, .012 * math.sin(i * 1.7)) for i, x in enumerate(xs)], [(x, y + w / 2 + e[1][i], -.02) for i, x in enumerate(xs)]]
            p.grid(up, st)
            p.grid([[(a, b + e[2][i], -.30 + e[3][i]) for i, (a, b, c) in enumerate(up[0])], up[0]], st.but(moss=.5))
            p.grid([up[2], [(a, b, -.30) for a, b, c in up[2]]], st.but(moss=.5))
            for s, i in ((-1, 0), (1, -1)):
                q = [(s * 2.3, y - w / 2, -.30), (s * 2.3, y + w / 2, -.30), (s * 2.3, y + w / 2, -.02), (s * 2.3, y - w / 2, -.02)]
                p.add(q if s > 0 else q[::-1], st)
        else:
            p.box((0, y, -.30), (4.6, w + .02, .30), st, skip='')
    for s in (-1, 1):
        p.box((s * 2.0, 0, -2.4), (.75, 1.7, 2.1), BLOCK.but(moss=.55), skip='B')
    if lod == 0:
        for i, (x, y) in enumerate(((-2.5, -.95), (2.45, .9), (-2.3, 1.0), (2.6, -.8))):
            boulder(p, (x, y, -.45), g.uniform(.5, .8), 500 + i, STONE.but(moss=.65))
            sprig(p, 'fern', (x * .97, y * 1.15, -.35), .55, turn=x * 50, tilt=10)
    return p


book.put('stone_slab', *(slab(i) for i in range(3)), ground=None, reach=1.0)
book.save()
