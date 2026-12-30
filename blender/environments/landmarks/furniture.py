"""
Road furniture: warning signs, chevrons, ramp boards, km stones, guide posts, mirrors, utility poles, a lattice pylon, drain grates, feather flags.
  tools/heavy.sh blender -b -t 3 --factory-startup --python blender/environments/landmarks/furniture.py
Origin on the ground; the face looks at the arriving driver (Blender -Y, glTF +Z).
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

WASH, OXIDE = St('render', '#eeebe2', moss=.12), St('render', '#b0341f')
ORANGE = srgb('#e0701f')
book = Book('furniture')


def triangle_sign(name, lod=0, side=1.0):
    p = Part()
    h = side * 0.866
    z, y = 1.8, -0.055
    r = 0.045 * side
    # Plate outline with rounded corners.
    c = [(-side / 2, 0), (side / 2, 0), (0, h)]
    pts = []
    for i in range(3):
        a, b, d = np.array(c[i - 1]), np.array(c[i]), np.array(c[(i + 1) % 3])
        u, v = (a - b) / np.linalg.norm(a - b), (d - b) / np.linalg.norm(d - b)
        k = r * 1.73
        s, e = b + u * k, b + v * k
        m = b + (u + v) / np.linalg.norm(u + v) * r
        pts += [s, m, e] if lod == 0 else [m]
    pts = np.array(pts)
    front = np.stack([pts[:, 0], np.full(len(pts), y), z + pts[:, 1]], 1)
    x0, y0, w0, h0 = PRINTS[name]
    # The picture shows the plate with a margin of 4 px in 308 (drawn 276 px high for 253 px of plate).
    k = side / 288.0
    printed_poly(p, name, front, ((-154 * k, y, z - 9 * k), (308 * k, 0, 0), (0, 0, 276 * k)))
    rim = St('steel', (.9, .9, .9))
    for i in range(len(front)):
        a, b = front[i], front[(i + 1) % len(front)]
        p.add([b, a, a + (0, .018, 0), b + (0, .018, 0)], rim)
    p.poly((front + (0, .018, 0))[::-1], St('steel', (.72, .72, .72)))
    if lod == 0:
        back_frame(p, side, h, z, y, point=True)
        footing(p)
    banded(p, 0, 0, -.3, z + h * .84, .045, n=10 if lod == 0 else 4)
    return p


for n in ('w201a', 'w201b', 'w202', 'w219', 'w228'):
    book.put(n, triangle_sign(n), triangle_sign(n, 1))


def board(name, w, h, z, posts, lod=0, flip=False, first=RED, n=8, r=.04):
    p = Part()
    y = -0.05
    q = [(-w / 2, y, z), (w / 2, y, z), (w / 2, y, z + h), (-w / 2, y, z + h)]
    printed(p, name, q, crop=(1, 0, 0, 1) if flip else (0, 0, 1, 1))
    rim = St('steel', (.9, .9, .9))
    p.box((0, y + .012, z), (w, .02, h), rim, skip='S')
    if lod == 0:
        back_frame(p, w * .95, h, z, y)
    for x in posts:
        banded(p, x, 0.02, -.3, z + h * .92, r, n=n if lod == 0 else 4, first=first)
        if lod == 0:
            footing(p, x, 0.02, .28)
    return p


for n, tag in (('chevron', 'chevron'), ('chevron_red', 'chevron_red')):
    for d in ('r', 'l'):
        book.put(f'{tag}_{d}', board(n, .66, .99, 1.05, [0], flip=d == 'l'), board(n, .66, .99, 1.05, [0], 1, d == 'l'))


def wall_board(name, flip):
    """The same chevron on two brackets, for retaining walls: origin on the wall line at road level."""
    p = Part()
    w, h, z, y = .66, .99, 1.0, 0.0
    printed(p, name, [(-w / 2, y - .035, z), (w / 2, y - .035, z), (w / 2, y - .035, z + h), (-w / 2, y - .035, z + h)], crop=(1, 0, 0, 1) if flip else (0, 0, 1, 1))
    p.box((0, y - .022, z), (w, .02, h), St('steel', (.9, .9, .9)), skip='S')
    for q in (.2, .72):
        p.box((0, y + .25, z + h * q), (.05, .52, .05), ZINC, skip='N')
    return p


for n in ('chevron', 'chevron_red'):
    for d in ('r', 'l'):
        book.put(f'wall_{n}_{d}', wall_board(n, d == 'l'))

for m in (150, 100, 50):
    book.put(f'ramp{m}', board(f'ramp{m}', 1.75, 1.70, 1.35, [-.55, .55], first=srgb('#23262a'), n=10, r=.05), board(f'ramp{m}', 1.75, 1.70, 1.35, [-.55, .55], 1, first=srgb('#23262a')))


# ------------------------------------------------------------------------------------------------ stones and posts

def km_stone(front, back, lod=0):
    """Low slab with a half-round top, 40 x 20 cm in reality; a third larger here so that it reads at speed."""
    p = Part()
    k = 1.35
    w, d, hb = .40 * k, .20 * k, .53 * k
    n = 12 if lod == 0 else 5
    an = np.linspace(0, np.pi, n + 1)
    out = [(w / 2, 0)] + [(w / 2 * np.cos(a), hb + .20 * k * np.sin(a)) for a in an] + [(-w / 2, 0)]
    out = np.array(out)
    c = .014 if lod == 0 else 0
    cen = np.array([0, hb * .6])
    inn = out - (out - cen) / np.linalg.norm(out - cen, axis=1)[:, None] * c * 1.3
    zed = hb + .20 * k
    for sgn, img in ((-1, front), (1, back)):
        pts = np.stack([inn[:, 0] * -sgn, np.full(len(inn), sgn * d / 2), inn[:, 1]], 1)
        printed_poly(p, img, pts, ((sgn * w / 2, sgn * d / 2, 0), (-sgn * w, 0, 0), (0, 0, zed)))
    body = St('render', smooth=50)
    for i in range(len(out) - 1):
        a, b = out[i], out[i + 1]
        ia, ib = inn[i], inn[i + 1]
        e = d / 2 - c
        s = body.but(tint=OXIDE.tint if min(a[1], b[1]) > hb - .01 else WASH.tint, moss=.18)
        p.add([(a[0], -e, a[1]), (a[0], e, a[1]), (b[0], e, b[1]), (b[0], -e, b[1])], s)
        if c:
            p.add([(ia[0], -d / 2, ia[1]), (a[0], -e, a[1]), (b[0], -e, b[1]), (ib[0], -d / 2, ib[1])], s)
            p.add([(a[0], e, a[1]), (ia[0], d / 2, ia[1]), (ib[0], d / 2, ib[1]), (b[0], e, b[1])], s)
    p.move(0, 0, .10)
    p.frustum((0, 0, -.35), (w + .2, d + .2), (w + .12, d + .12), .45, CONC.but(moss=.5), skip='B')
    return p


for k, b in ((905, 'km_back'), (904, 'km_back'), (903, 'km_back'), (902, 'km_back')):
    book.put(f'km{k}', km_stone(f'km{k}', b), km_stone(f'km{k}', b, 1))


def h_post(name, lod=0):
    p = Part()
    w, h = .20, .50
    p.box((0, 0, -.3), (w, w, .3 + h * .78), WASH, skip='BT')
    p.frustum((0, 0, h * .78), (w, w), (w * .55, w * .55), h * .22, OXIDE, skip='B')
    e = w / 2 + .002
    printed(p, name, [(-e, -e, .04), (e, -e, .04), (e, -e, h * .78), (-e, -e, h * .78)])
    printed(p, name, [(e, e, .04), (-e, e, .04), (-e, e, h * .78), (e, e, h * .78)])
    return p


for i in range(1, 10):
    book.put(f'h{i}', h_post(f'h{i}'))


def guide_post(lod=0):
    p = Part()
    w, h = .15, .86
    st, top = WASH, OXIDE
    if lod == 0:
        p.rbox((0, 0, -.3), (w, w, .3 + h - .16), st, r=.012, skip='BT')
        p.rbox((0, 0, h - .16), (w, w, .12), top, r=.012, skip='B')
        p.frustum((0, 0, h - .04), (w - .024, w - .024), (.05, .05), .04, top, skip='B')
        for s in (-1, 1):
            p.box((0, s * (w / 2 + .003), h - .13), (.07, .006, .05), St('paint', srgb('#f0a637') * 1.3), skip='B')
    else:
        p.box((0, 0, -.3), (w, w, .3 + h - .16), st, skip='BT')
        p.frustum((0, 0, h - .16), (w, w), (w * .7, w * .7), .16, top, skip='B')
    return p


book.put('guidepost', guide_post(), guide_post(1))


# ------------------------------------------------------------------------------------------------ convex mirror

def mirror(lod=0):
    p = Part()
    z, r = 2.55, .48
    n = 28 if lod == 0 else 10
    # The glass sits in front of the post and looks a little down.
    f = Part()
    dome(f, (0, -.085, z), r, .10, n, 3 if lod == 0 else 2, St('paint', '#2c3034', smooth=60), sgn=1)
    q = Part()
    q.lathe([(r + .035, -.02), (r + .05, .0), (r + .05, .045), (r + .03, .06), (r - .005, .05)], n, St('paint', ORANGE * 1.25))
    q.map(lambda c: np.stack([c[:, 0], -.085 - c[:, 2], z + c[:, 1]], 1))
    f += q
    dome(f, (0, -.10, z), r, .085, n, 5 if lod == 0 else 2, St('mirror', smooth=80), sgn=-1)
    if lod == 0:                                        # sun hood
        an = np.linspace(np.pi * .12, np.pi * .88, 15)
        for i in range(14):
            a, b = an[i], an[i + 1]
            da, db = .16 * np.sin((a - an[0]) / (an[-1] - an[0]) * np.pi) ** .6 + .03, .16 * np.sin((b - an[0]) / (an[-1] - an[0]) * np.pi) ** .6 + .03
            R = r + .052
            A, B = (R * np.cos(a), z + R * np.sin(a)), (R * np.cos(b), z + R * np.sin(b))
            quad = [(A[0], -.13, A[1]), (B[0], -.13, B[1]), (B[0], -.13 - db, B[1]), (A[0], -.13 - da, A[1])]
            s = St('paint', ORANGE * 1.25, smooth=60)
            f.add(quad, s)
            f.add(quad[::-1], s.but(tint=ORANGE * .8))
        f.box((0, -.02, z - .05), (.09, .12, .10), ZINC)
    f.tilt('x', 4, (0, 0, z))
    p += f
    banded(p, 0, .05, -.3, z + .16, .045, n=10 if lod == 0 else 4)
    if lod == 0:
        footing(p, 0, .05)
    return p


book.put('mirror', mirror(), mirror(1))


# ------------------------------------------------------------------------------------------------ poles

def pole(kind, lod=0):
    """Spun-concrete pole, 8.4 m above ground, wires run along Y. Sockets are the wire points."""
    p = Part()
    h = 8.4
    n = 12 if lod == 0 else 5
    st = St('render', '#a19d94', moss=.0)
    for z0, z1 in ((-.6, .5), (.5, 2.2), (2.2, h)):
        r = lambda z: .165 - .07 * max(z, 0) / h
        p.cyl((0, 0, z0), (0, 0, z1), r(z0), r(z1), n=n, st=st.but(moss=.34 if z0 < 0 else .1 if z0 < 1 else 0), caps='1' if z1 == h else '')
    wires = []
    arm = 1.7
    p.box((0, -.13, h - .42), (arm, .075, .075), ZINC)
    if lod == 0:
        for s in (-1, 1):
            p.cyl((s * .52, -.13, h - .38), (s * .1, -.13, h - .95), .014, n=4, st=ZINC)
        for a, zz in ((0.0, .5), (0.5, 1.6)):
            p.cyl((0, 0, h - zz - .03), (0, 0, h - zz + .03), .125, n=12, st=ZINC)
    for x in (-.74, .0 if kind != 'b' else -.28, .74):
        insulator(p, (x, -.13, h - .345), lod)
        wires.append((x, -.13, h - .15))
    # Low cables: telephone and light, thick and slack.
    p.box((0, -.12, h - 1.62), (.34, .05, .05), ZINC)
    wires += [(-.14, -.13, h - 1.6), (.15, -.13, h - 1.66)]
    if kind == 'b':                                     # transformer drum
        g = St('paint', '#8d9390', smooth=40)
        p.cyl((0, .34, h - 2.75), (0, .34, h - 1.85), .27, n=n + 2, st=g, caps='01')
        if lod == 0:
            for k in range(8):
                a = np.pi * (.08 + k * .12)
                p.box((.31 * np.cos(a), .34 + .31 * np.sin(a), h - 2.65), (.02, .02, .66), g)
            for x in (-.12, .12):
                insulator(p, (x, .34, h - 1.87), 0)
            p.box((0, .16, h - 2.5), (.10, .26, .08), ZINC)
            p.box((0, -.2, 1.35), (.30, .16, .42), St('paint', '#9aa09c'))
    if kind == 'c' and lod == 0:                        # stay wire and a lamp arm
        p.cyl((0, 0, h - .9), (0, 2.6, -.1), .012, n=4, st=ZINC)
        p.cyl((0, 0, h - 1.15), (-1.25, 0, h - .75), .028, n=6, st=ZINC)
        p.box((-1.42, 0, h - .76), (.46, .17, .09), St('paint', '#c9ccca'))
    return p, wires


for k in 'abc':
    a, w = pole(k)
    b, _ = pole(k, 1)
    book.put(f'pole_{k}', a, b, rays=28, extras={'wires': [[x, z, -y] for x, y, z in w]})


def pylon(lod=0):
    """Lattice tower for the ridges, 30 m, two arms each side."""
    p = Part()
    st = St('steel', (.82, .84, .86))
    t = .13 if lod == 0 else .2
    prof = [(0, 5.0), (9, 3.2), (17, 1.9), (22, 1.5), (30, .5)]
    half = lambda z: np.interp(z, [a for a, _ in prof], [b / 2 for _, b in prof])
    zs = [0, 4.6, 8.6, 12, 15, 17.6, 19.8, 22, 24.2, 26.2, 28.2, 30] if lod == 0 else [0, 8.6, 15, 22, 30]

    def bar(a, b, w):
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = (b - a) / np.linalg.norm(b - a)
        s = np.cross(d, Z)
        s = np.array([1., 0, 0]) if np.linalg.norm(s) < .05 else s / np.linalg.norm(s)
        u = np.cross(s, d)
        # An L section seen from anywhere: two crossed strips.
        for v in ((s, u) if lod == 0 else (s,)):
            q = [a - v * w / 2, a + v * w / 2, b + v * w / 2, b - v * w / 2]
            p.add(q, st)
            p.add(q[::-1], st)

    c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for z0, z1 in zip(zs[:-1], zs[1:]):
        a, b = half(z0), half(z1)
        for i in range(4):
            j = (i + 1) % 4
            P = lambda k, z, h: (c[k][0] * h, c[k][1] * h, z)
            bar(P(i, z0, a), P(i, z1, b), t)
            bar(P(i, z0, a), P(j, z1, b), t * .6)
            bar(P(j, z0, a), P(i, z1, b), t * .6)
            if lod == 0:
                bar(P(i, z1, b), P(j, z1, b), t * .6)
    wires = []
    for z, w in ((20.4, 4.2), (24.6, 3.4)):
        for s in (-1, 1):
            tip = (s * w, 0, z + .5)
            for y in (-1, 1):
                bar((s * half(z), y * half(z), z), tip, t * .8)
                bar((s * half(z + 1.8), y * half(z + 1.8), z + 1.8), tip, t * .8)
            p.cyl((s * w, 0, z - 1.0), (s * w, 0, z + .45), .10, n=5, st=St('paint', '#5d3324'))
            wires.append((s * w, 0, z - 1.05))
    wires.append((0, 0, 30.0))
    return p, wires


a, w = pylon()
b, _ = pylon(1)
book.put('pylon', a, b, bake=False, extras={'wires': [[x, z, -y] for x, y, z in w]})


# ------------------------------------------------------------------------------------------------ drain grate, flags

def grate():
    """Cast-iron grate in a concrete frame, laid over the gutter. Top at 0."""
    p = Part()
    w, l = .56, 1.1
    fr = St('concrete', (.9, .9, .88))
    for s in (-1, 1):
        p.box((0, s * (l / 2 + .05), -.14), (w + .2, .10, .14), fr, skip='B')
        p.box((s * (w / 2 + .05), 0, -.14), (.10, l, .14), fr, skip='BNS')
    iron = St('steel', (.42, .40, .38))
    for i in range(14):
        p.box((0, -l / 2 + (i + .5) * l / 14, -.04), (w, .036, .035), iron, skip='B')
    p.box((0, 0, -.045), (.04, l, .038), iron, skip='B')
    p.add([(-w / 2, -l / 2, -.12), (w / 2, -l / 2, -.12), (w / 2, l / 2, -.12), (-w / 2, l / 2, -.12)], St('concrete', (.05, .05, .045)))
    return p


book.put('grate', grate(), ground=None)


def feather(name, lod=0):
    """Tall curved race flag on a glass-fibre rod with a foot plate."""
    p = Part()
    h, w = 4.2, .95
    n = 9 if lod == 0 else 4
    # The rod runs up the edge of the cloth and bends over with it.
    P0, P1, P2 = np.array([.03, 0, 3.27]), np.array([.08, 0, 4.08]), np.array([.80, 0, 4.20])
    bend = [(1 - t) ** 2 * P0 + 2 * t * (1 - t) * P1 + t * t * P2 for t in np.linspace(0, 1, 7)]
    if lod == 0:
        p.sweep([(.03, 0, -.2), (.03, 0, 1.6)] + bend, [(.017, -.017), (.017, .017), (-.017, .017), (-.017, -.017)], St('paint', '#d9d7d0'), up=np.array([0, 1.0, 0]))
        p.lathe([(.34, 0), (.34, .03), (.05, .07), (.03, .25)], 10, St('steel', (.5, .5, .5)))
    cloth(p, name, (.03, 0, .72), (w, 0, 0), (0, 0, h - .74), 3 if lod == 0 else 2, n, .16)
    return p


for k in ('red', 'dark', 'white'):
    book.put(f'feather_{k}', feather(f'feather_{k}'), feather(f'feather_{k}', 1))


def festival(lod=0):
    """Five-colour festival flag hung from a bamboo pole."""
    p = Part()
    st = St('wood', '#a58a4c')
    h = 5.2
    p.cyl((0, 0, -.4), (.05, 0, h), .038, .022, n=6 if lod == 0 else 4, st=st)
    if lod == 0:
        for k in range(1, 12):
            z = k * h / 12
            p.cyl((.05 * z / h, 0, z - .012), (.05 * z / h, 0, z + .012), .043 - .016 * z / h, n=6, st=st.but(tint=srgb('#7f6a38')))
    cloth(p, 'festival', (.05, 0, h - 1.5), (1.45, 0, -.12), (0, 0, 1.45), 5 if lod == 0 else 2, 3 if lod == 0 else 1, .22)
    return p


book.put('festival', festival(), festival(1))
book.save()
