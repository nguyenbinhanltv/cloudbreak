"""
Road signs without a picture of their own, name boards, kilometre stone, reflector post, culvert head. For every place.
  blender/environments/landmarks/build.sh signs.py
The game puts the pictures on: slots `face`, `plate`, `km`, `back`. A slot without a default is blank until then.
Origin on the ground; the face looks at the arriving driver (Blender -Y, glTF +Z).
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

book = Book('signs', named=True)
RIM, BACK = St('steel', (.9, .9, .9)), St('steel', (.72, .72, .72))
WASH, OXIDE = St('render', '#eeebe2', moss=.12), St('render', '#b0341f')


def post(p, z, lod, x=0.0, r=.045):
    banded(p, x, 0, -.3, z, r, n=(10, 5, 3)[lod], band=.3 if lod < 2 else .9)
    if lod == 0:
        footing(p, x)


def sheet_metal(p, pts, y, lod):
    """Rim and back of a plate whose front lies at y."""
    pts = np.asarray(pts, float)
    if lod < 2:
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]
            p.add([b, a, a + (0, .018, 0), b + (0, .018, 0)], RIM)
    p.poly((pts + (0, .018, 0))[::-1], BACK)


def plate(p, z, lod, w=1.0, h=.4):
    """The white plate below a sign, its upper edge at z."""
    y = -.055
    q = [(-w / 2, y, z - h), (w / 2, y, z - h), (w / 2, y, z), (-w / 2, y, z)]
    printed(p, 'plate=', q)
    sheet_metal(p, q, y, lod)
    if lod == 0:
        p.box((0, y + .022, z - h * .5 - .02), (w * .9, .03, .04), ZINC)


def triangle(lod, below=False, side=1.0):
    p = Part()
    h, y = side * .866, -.055
    z = 2.22 if below else 1.8
    c = [np.array(q) for q in ((-side / 2, 0.), (side / 2, 0.), (0., h))]
    pts = []
    for i in range(3):
        b = c[i]
        u, v = (c[i - 1] - b) / side, (c[(i + 1) % 3] - b) / side
        r = .045 * side
        m = b + (u + v) / np.linalg.norm(u + v) * r
        pts += [b + u * r * 1.73, m, b + v * r * 1.73] if lod == 0 else [m]
    front = np.array([(a, y, z + b) for a, b in pts])
    k = side / 288.0                                     # the picture shows the plate with a margin of 10 px in 308 x 276
    printed_poly(p, 'face=w201a', front, ((-154 * k, y, z - 9 * k), (308 * k, 0, 0), (0, 0, 276 * k)))
    sheet_metal(p, front, y, lod)
    if lod == 0:
        back_frame(p, side, h, z, y, point=True)
    if below:
        plate(p, z - .04, lod)
    post(p, z + h * .84, lod)
    return p


def round_sign(lod, below=False, r=.44):
    p = Part()
    y, z = -.055, 2.72 if below else 2.35
    an = np.arange((28, 14, 8)[lod]) * 2 * np.pi / (28, 14, 8)[lod]
    front = np.stack([r * np.cos(an), np.full(len(an), y), z + r * np.sin(an)], 1)
    k = r / 146.0 * 150.0
    printed_poly(p, 'face=', front, ((-k, y, z - k), (2 * k, 0, 0), (0, 0, 2 * k)))
    sheet_metal(p, front, y, lod)
    if lod == 0:
        for q in (-.35, .35):
            p.box((0, y + .022, z + r * q - .02), (r * 1.7, .03, .04), ZINC)
    if below:
        plate(p, z - r - .04, lod, .88, .352)
    post(p, z + r * .8, lod)
    return p


def board(lod, below=False, w=1.2, h=.8):
    p = Part()
    y, z = -.055, 2.2 if below else 1.8
    q = [(-w / 2, y, z), (w / 2, y, z), (w / 2, y, z + h), (-w / 2, y, z + h)]
    printed(p, 'face=', q)
    sheet_metal(p, q, y, lod)
    if lod == 0:
        back_frame(p, w * .95, h, z, y)
    if below:
        plate(p, z - .04, lod)
    post(p, z + h * .92, lod)
    return p


for n, f in (('triangle', triangle), ('round', round_sign), ('board', board)):
    book.put(f'sign_{n}', *(f(i) for i in range(3)))
    book.put(f'sign_{n}_plate', *(f(i, True) for i in range(3)))


# ------------------------------------------------------------------------------------------------ name boards

def name_board(lod):
    """Large board at a pass or a view, 3.6 x 1.35 m, on two steel posts."""
    p = Part()
    w, h, z, y = 3.6, 1.35, 1.55, -.07
    q = [(-w / 2, y, z), (w / 2, y, z), (w / 2, y, z + h), (-w / 2, y, z + h)]
    printed(p, 'face=place', q)
    sheet_metal(p, q, y, lod)
    for x in (-1.25, 1.25):
        p.cyl((x, 0, -.3), (x, 0, z + h * .96), .055, n=(10, 5, 3)[lod], st=St('steel', (1.05, 1.05, 1.05)), caps='1' if lod < 2 else '')
        if lod == 0:
            footing(p, x, 0, .42)
            for zz in (z + .22, z + h - .24):
                p.box((x, -.03, zz - .03), (.17, .05, .06), ZINC)
    if lod == 0:
        for zz in (z + .22, z + h - .24):
            p.box((0, y + .032, zz - .025), (w * .96, .03, .05), ZINC)
    return p


def timber_board(lod):
    """The same board carved in planks, between two logs with a small plank roof: viewpoints and villages."""
    p = Part()
    w, h, z, y = 3.2, 1.2, 1.25, -.06
    log = St('bark', (.95, .9, .85), smooth=60)
    plank = St('plank', (.9, .82, .74))
    n = (10, 6, 4)[lod]
    for x in (-1.75, 1.75):
        p.cyl((x, 0, -.4), (x + .02, .01, z + h + .32), .12, .10, n=n, st=log, caps='1')
        if lod < 2:
            p.frustum((x, 0, -.2), (.7, .6), (.36, .34), .36, St('fieldstone', moss=.4), skip='B')
    q = [(-w / 2, y, z), (w / 2, y, z), (w / 2, y, z + h), (-w / 2, y, z + h)]
    printed(p, 'face=place', q)
    p.box((0, y + .035, z), (w, .06, h), plank.but(rot=True), skip='S')
    for zz in ((z - .06, z + h - .02) if lod < 2 else ()):
        p.cyl((-1.72, -.02, zz + .04), (1.72, -.02, zz + .04), .045, n=max(4, n - 3), st=log)
    zr = z + h + .34
    for s in (-1, 1):
        a = [(-2.15, s * .52, zr), (2.15, s * .52, zr), (2.15, 0, zr + .30), (-2.15, 0, zr + .30)]
        a = a if s < 0 else [a[1], a[0], a[3], a[2]]
        p.add(a, plank.but(moss=.35))
        p.add([(q[0], q[1], q[2] - .05) for q in a][::-1], plank.but(tint=(.4, .36, .32)))
        if lod == 0:
            p.add([(a[0][0], a[0][1], a[0][2] - .05), (a[1][0], a[1][1], a[1][2] - .05), a[1], a[0]], plank)
    if lod == 0:
        p.box((0, 0, zr + .27), (4.35, .16, .07), plank)
        for x, k, nme in ((-1.95, .55, 'grass'), (1.5, .6, 'fern'), (1.98, .5, 'grass')):
            sprig(p, nme, (x, -.28, 0), k, turn=x * 70)
    return p


book.put('sign_name', *(name_board(i) for i in range(3)))
book.put('sign_timber', *(timber_board(i) for i in range(3)))


# ------------------------------------------------------------------------------------------------ stones and posts

def milestone(lod):
    """Kilometre stone after QCVN 41, 40 x 20 cm, a third larger so that it reads at speed. The numbers come from the print sheet."""
    p = Part()
    k = 1.35
    w, d, hb, top = .40 * k, .20 * k, .53 * k, .20 * k
    an = np.linspace(0, np.pi, (13, 6, 4)[lod])
    out = np.array([(w / 2, 0)] + [(w / 2 * np.cos(a), hb + top * np.sin(a)) for a in an] + [(-w / 2, 0)])
    c = .014 if lod == 0 else 0
    cen = np.array([0, hb * .6])
    inn = out - (out - cen) / np.linalg.norm(out - cen, axis=1)[:, None] * c * 1.3
    for s, slot in ((-1, 'km='), (1, 'back=km_back')):
        pts = np.stack([inn[:, 0] * -s, np.full(len(inn), s * d / 2), inn[:, 1]], 1)
        printed_poly(p, slot, pts, ((s * w / 2, s * d / 2, 0), (-s * w, 0, 0), (0, 0, hb + top)))
    e = d / 2 - c
    for i in range(len(out) - 1):
        a, b, ia, ib = out[i], out[i + 1], inn[i], inn[i + 1]
        st = St('render', OXIDE.tint if min(a[1], b[1]) > hb - .01 else WASH.tint, moss=.18, smooth=50)
        p.add([(a[0], -e, a[1]), (a[0], e, a[1]), (b[0], e, b[1]), (b[0], -e, b[1])], st)
        if c:
            p.add([(ia[0], -d / 2, ia[1]), (a[0], -e, a[1]), (b[0], -e, b[1]), (ib[0], -d / 2, ib[1])], st)
            p.add([(a[0], e, a[1]), (ia[0], d / 2, ia[1]), (ib[0], d / 2, ib[1]), (b[0], e, b[1])], st)
    p.move(0, 0, .10)
    if lod < 2:
        p.frustum((0, 0, -.35), (w + .2, d + .2), (w + .12, d + .12), .45, CONC.but(moss=.5), skip='B')
    return p


def reflector(lod):
    """Slim post with a red reflector to both sides: where blocks, a stone wall or a fence are all there is."""
    p = Part()
    w, t, h = .12, .10, .95
    if lod == 0:
        p.rbox((0, 0, -.3), (w, t, .3 + h - .26), WASH, r=.014, skip='BT')
        p.rbox((0, 0, h - .26), (w + .004, t + .004, .20), St('paint', '#26282a'), r=.014, skip='BT')
        p.frustum((0, 0, h - .06), (w, t), (w * .62, t * .4), .06, WASH, skip='B')
        for s in (-1, 1):
            y = s * (t / 2 + .002)
            p.box((0, y, h - .235), (.082, .014, .15), ZINC)
            p.box((0, y + s * .006, h - .225), (.066, .012, .13), St('paint', srgb('#e02818') * 1.5, smooth=0))
            for k in range(4):                          # the ribs of the reflector catch the light
                p.box((0, y + s * .013, h - .218 + k * .031), (.062, .004, .012), St('paint', srgb('#ff5238') * 1.5), skip='B')
        p.frustum((0, 0, -.2), (.34, .32), (.24, .22), .22, CONC.but(moss=.5), skip='B')
    else:
        p.box((0, 0, -.2), (w, t, h - .06), WASH, skip='BT' if lod == 1 else 'BTN')
        p.box((0, 0, h - .26), (w + .004, t + .004, .24), St('paint', '#26282a'), skip='B')
        for s in (-1, 1):
            p.box((0, s * (t / 2 + .004), h - .225), (.07, .012, .13), St('paint', srgb('#e02818') * 1.5), skip='BT')
    return p


book.put('milestone', *(milestone(i) for i in range(3)))
book.put('reflector', *(reflector(i) for i in range(3)))


# ------------------------------------------------------------------------------------------------ culvert

def culvert(lod):
    """
    Head of a culvert under the road: wall with a coping, round pipe of 80 cm, two wings, a floor with silt.
    Origin in the middle of the coping, whose top is at z = 0; the pipe opens towards -Y and lies 1.9 m deep.
    """
    p = Part()
    con = St('concrete', (.96, .95, .90), moss=.28, smooth=0)
    H, W, r, zc = 2.35, 2.7, .42, -1.42
    n = (24, 12, 6)[lod]
    an = np.arange(n) * 2 * np.pi / n
    ring = np.stack([r * np.cos(an), np.full(n, -.16), zc + r * np.sin(an)], 1)
    q = [(-W / 2, -.16, -H), (W / 2, -.16, -H), (W / 2, -.16, -.16), (-W / 2, -.16, -.16)]
    p.poly(q, con, holes=[ring[::-1]])
    p.box((0, 0, -.16), (W + .16, .44, .16), con, skip='')
    p.add([(W / 2, .16, -H), (-W / 2, .16, -H), (-W / 2, .16, -.16), (W / 2, .16, -.16)], con)
    for s in (-1, 1):
        a = [(s * W / 2, s * -.16, -H), (s * W / 2, s * .16, -H), (s * W / 2, s * .16, -.16), (s * W / 2, s * -.16, -.16)]
        p.add(a, con)
    dark = St('concrete', (.34, .33, .30), moss=.2, smooth=60)
    back = ring + (0, 1.5, 0)
    for i in range(n):
        j = (i + 1) % n
        p.add([ring[i], ring[j], back[j], back[i]], dark, tint=np.array([dark.tint, dark.tint, dark.tint * .12, dark.tint * .12]))
    p.poly(back, St('concrete', (.03, .03, .03)))
    if lod < 2:                                          # collar of the pipe
        o = np.stack([(r + .09) * np.cos(an), np.full(n, -.22), zc + (r + .09) * np.sin(an)], 1)
        i0 = ring + (0, -.06, 0)
        for i in range(n):
            j = (i + 1) % n
            p.add([i0[i], o[i], o[j], i0[j]], con.but(smooth=30))
            p.add([o[i], o[i] + (0, .06, 0), o[j] + (0, .06, 0), o[j]], con.but(smooth=50))
            p.add([i0[j], ring[j], ring[i], i0[i]], con.but(smooth=50))
    for s in (-1, 1):                                    # wings, falling outwards
        x0, x1 = s * (W / 2 - .02), s * (W / 2 + .75)
        a0, a1 = np.array([x0, -.16, 0]), np.array([x1, -1.55, 0])
        t = np.array([s * .16, .09, 0])
        top0, top1 = -.05, -1.35
        for off, sg in ((np.zeros(3), 1), (t, -1)):
            f = [a0 + off + (0, 0, -H), a1 + off + (0, 0, -H), a1 + off + (0, 0, top1), a0 + off + (0, 0, top0)]
            p.add(f if s * sg > 0 else f[::-1], con)
        f = [a0 + (0, 0, top0), a1 + (0, 0, top1), a1 + t + (0, 0, top1), a0 + t + (0, 0, top0)]
        p.add(f if s > 0 else f[::-1], con.but(moss=.45))
        f = [a1 + (0, 0, -H), a1 + t + (0, 0, -H), a1 + t + (0, 0, top1), a1 + (0, 0, top1)]
        p.add(f if s > 0 else f[::-1], con)
    z = zc - r - .05
    p.add([(-W / 2 - .7, -1.6, z - .12), (W / 2 + .7, -1.6, z - .12), (W / 2, -.16, z), (-W / 2, -.16, z)], St('masonry', (.62, .58, .5), moss=.5))
    p.add([(-r * .8, -1.62, z - .10), (r * .8, -1.62, z - .10), (r * .8, .6, z + .10), (-r * .8, .6, z + .10)], St('earth', (.42, .38, .34)))
    if lod == 0:
        p.refine(.5, lambda f: f.surf == 'concrete' and np.ptp(f.p[:, 2]) > .3)
        g = np.random.default_rng(5)
        for i in range(12):                              # stones washed out below the pipe
            x, y, s = g.uniform(-1.1, 1.1), g.uniform(-1.6, -.5), g.uniform(.07, .19)
            q = Part()
            q.lathe([(.0, 0), (s, .1 * s), (s * .9, s * .6), (.0, s * .85)], 6, St('masonry', (.8, .78, .74), moss=.3, smooth=30))
            p += q.size(1, g.uniform(.7, 1.2), 1).turn(g.uniform(0, 90)).move(x, y, z - .06)
        for x, y, k, nme in ((-1.7, -1.0, .8, 'fern'), (1.75, -.9, .7, 'grass'), (1.5, -.35, .6, 'fern'), (-1.35, .1, .5, 'grass'), (-.9, -.3, .35, 'fern')):
            sprig(p, nme, (x, y, -1.2 if abs(x) > 1.4 else -.02 if y > 0 else -.9), k, turn=x * 60, tilt=12)
        p.wear(lambda q, f: .5 * ramp(-1.2, -2.2, q[:, 2]) + .35 * ramp(.5, .8, fbm(q, .7, 3)) if f.surf == 'concrete' else np.zeros(len(q)))
        p.shade(lambda q: 1 - .45 * ramp(.45, .8, fbm(q * (2.5, 2.5, .5), .8, 9)) * ramp(-.05, -.6, q[:, 2]))
    return p


book.put('culvert', *(culvert(i) for i in range(3)), ground=None)
book.save()
