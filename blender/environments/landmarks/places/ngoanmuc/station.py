"""
The power station: valve house at the head of the pipes, machine hall with its tower, tailrace, switchyard.
  blender/environments/landmarks/build.sh places/ngoanmuc/station.py
Front towards -Y. Valve house: z = 0 is the axis of the pipes at the wall. Machine hall: z = 0 is the yard, +Y is the mountain.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from line import *  # noqa: E402,F403

book = Book('station', place='ngoanmuc')
CREAM = St('render', srgb('#e9dcc0'))
CREAM2 = St('render', srgb('#d6c6a6'))
GREY = St('render', srgb('#a89f8d'))
FELT = St('render', srgb('#8f8676'))
GLASS = St('paint', (.030, .038, .040))
PANE = St('paint', (.085, .095, .088))
FRAME = St('paint+steel', srgb('#5d6c66'), mix=.25)


def soiled(p, seed, top, low=-1.0, keep=('render',), k=.34):
    """Rain has washed soot down from every ledge, dust has crept up from the ground."""
    def tone(q):
        u = q[:, 0] + q[:, 1] * .83
        run = ramp(.45, .75, fbm(np.stack([u, u * 0 + seed, q[:, 2] * .10], 1), 1.5, seed, 3)) * ramp(low, top, q[:, 2])
        dust = ramp(low + 2.6, low, q[:, 2])[:, None]
        return (1.06 - k * run)[:, None] * (1 - dust * np.array([[.10, .22, .38]]))
    for f in p.f:
        if f.surf in keep:
            f.tint = f.tint * tone(f.p)
    return p


def strip_wall(p, x0, x1, z0, z1, y, holes, depth, st, reveal, s=-1):
    """A wall in the plane y with upright openings [(x0, x1, z0, z1)], cut deep. s = -1 looks to -Y."""
    def q(a, b, c, d, yy=y):
        f = [(a, yy, c), (b, yy, c), (b, yy, d), (a, yy, d)]
        p.add(f if s < 0 else f[::-1], st)
    x = x0
    for a, b, c, d in holes:
        q(x, a, z0, z1)
        q(a, b, z0, c)
        q(a, b, d, z1)
        yi = y - s * depth
        for f in ([(a, y, c), (a, yi, c), (a, yi, d), (a, y, d)], [(b, yi, c), (b, y, c), (b, y, d), (b, yi, d)], [(a, y, c), (b, y, c), (b, yi, c), (a, yi, c)], [(a, yi, d), (b, yi, d), (b, y, d), (a, y, d)]):
            f = np.array(f)
            mid = np.array([(a + b) / 2, y, (c + d) / 2])
            p.add(f if newell(f) @ (mid - f.mean(0)) > 0 else f[::-1], reveal)
        x = b
    q(x, x1, z0, z1)


def glazing(p, a, b, c, d, y, nx, nz, lod, s=-1, tone=None):
    """Steel window: dark panes, some of them duller, bars in front."""
    f = lambda x0, x1, z0, z1, yy, st: p.add([(x0, yy, z0), (x1, yy, z0), (x1, yy, z1), (x0, yy, z1)][:: 1 if s < 0 else -1], st)
    if lod == 2:
        f(a, b, c, d, y, PANE)
        return
    r = np.random.default_rng(int(abs(a * 7 + c * 3)) + 5)
    zs = np.linspace(c, d, nz + 1)
    if lod == 0:
        for z0, z1 in zip(zs[:-1], zs[1:]):
            f(a, b, z0, z1, y, GLASS.but(tint=GLASS.tint * r.uniform(.6, 2.4) + np.array([.012, .012, .008]) * r.uniform(0, 2)))
    else:
        f(a, b, c, d, y, GLASS)
    yb = y + s * .04
    w = .055 if lod == 0 else .08
    for x in np.linspace(a, b, nx + 1):
        f(max(a, x - w), min(b, x + w), c, d, yb, FRAME)
    for z in zs if lod == 0 else zs[::2]:
        f(a, b, max(c, z - w), min(d, z + w), yb + s * .004, FRAME)


def rail(p, pts, z, h, lod, st=FRAME, gap=1.5):
    """Iron railing along points (x, y)."""
    pts = [np.array([*q, z]) for q in pts]
    for a, b in zip(pts[:-1], pts[1:]):
        l = np.linalg.norm(b - a)
        for k in ((1.0, .52) if lod == 0 else (1.0,)):
            if lod == 0:
                bar(p, a + (0, 0, h * k), b + (0, 0, h * k), .045, st)
            else:
                q = [a + (0, 0, h * k - .04), b + (0, 0, h * k - .04), b + (0, 0, h * k + .03), a + (0, 0, h * k + .03)]
                p.add(q, st); p.add(q[::-1], st)
        if lod == 0:
            for t in np.linspace(0, 1, max(2, int(l / gap) + 1)):
                c = a + (b - a) * t
                p.box(tuple(c), (.045, .045, h), st, skip='TB')


# ------------------------------------------------------------------------------------------------ valve house

def valve_house(lod):
    """14 x 9 m, 8 m high; stands on a plinth that follows the pipes down. The front wall is at y = 0, both pipes come out of it at z = 0."""
    p = Part()
    W, D, H, F = 7.0, 9.0, 8.0, -.0
    base = -5.0
    n = (20, 14, 8)[lod]
    # Front wall with two round openings, a deep ring of dressed concrete round each.
    outline = [(-W, 0, base), (W, 0, base), (W, 0, 2.05), (-W, 0, 2.05)]
    ro = R + .28
    holes = []
    for s in (-1, 1):
        an = np.linspace(0, 2 * np.pi, n, endpoint=False)
        holes.append([(s * APART + ro * math.sin(t), 0, ro * math.cos(t)) for t in an])
    p.poly(outline, GREY.but(tint=srgb('#b5a88f')), holes=holes if lod < 2 else ())
    for s in (-1, 1):
        for i in range(n if lod < 2 else 0):
            a, b = i * 2 * np.pi / n, (i + 1) * 2 * np.pi / n
            c = lambda t, r, y: (s * APART + r * math.sin(t), y, r * math.cos(t))
            p.add([c(a, ro + .24, -.10), c(b, ro + .24, -.10), c(b, ro, -.10), c(a, ro, -.10)][::-1], CAP.but(smooth=30))
            p.add([c(a, ro + .24, 0), c(b, ro + .24, 0), c(b, ro + .24, -.10), c(a, ro + .24, -.10)][::-1], CAP.but(smooth=40))
            p.add([c(a, ro, -.10), c(b, ro, -.10), c(b, ro, .9), c(a, ro, .9)][::-1], GREY.but(tint=srgb('#6d6557'), smooth=40))
        if lod < 2:
            p.add([(s * APART - ro, .9, -ro), (s * APART + ro, .9, -ro), (s * APART + ro, .9, ro), (s * APART - ro, .9, ro)], St('concrete', (.02, .02, .02)))
    for x0, sg in ((-W, -1), (W, 1)):
        q = [(x0, D, base), (x0, 0, base), (x0, 0, 2.05), (x0, D, 2.05)]
        p.add(q if sg < 0 else q[::-1], GREY.but(tint=srgb('#b5a88f')))
    p.add([(W, D, base), (-W, D, base), (-W, D, 2.05), (W, D, 2.05)], GREY)
    # Chamber in front of the wall: the slope covers the pipes for the first metres, here they come out of it. Its roof runs down with them.
    fall, reach = 59 / 115, 8.6
    w2, z2 = 4.35, -59 / 115 * 8.6
    top = lambda y: 1.62 + fall * y                                     # y runs from 0 to -reach
    WALL = GREY.but(tint=srgb('#b5a88f'))
    holes = []
    for s in (-1, 1):
        holes.append([(s * APART + ro * math.sin(q), -reach, z2 + ro * math.cos(q)) for q in np.linspace(0, 2 * np.pi, n, endpoint=False)])
    p.poly([(-w2, -reach, z2 - 3.6), (w2, -reach, z2 - 3.6), (w2, -reach, top(-reach)), (-w2, -reach, top(-reach))], WALL, holes=holes if lod < 2 else ())
    if lod < 2:
        for s in (-1, 1):
            for i in range(n):
                a, b = i * 2 * np.pi / n, (i + 1) * 2 * np.pi / n
                c = lambda q, r, y: (s * APART + r * math.sin(q), y, z2 + r * math.cos(q))
                p.add([c(a, ro + .24, -reach - .1), c(b, ro + .24, -reach - .1), c(b, ro, -reach - .1), c(a, ro, -reach - .1)][::-1], CAP.but(smooth=30))
                p.add([c(a, ro + .24, -reach), c(b, ro + .24, -reach), c(b, ro + .24, -reach - .1), c(a, ro + .24, -reach - .1)][::-1], CAP.but(smooth=40))
                p.add([c(a, ro, -reach - .1), c(b, ro, -reach - .1), c(b, ro, -reach + .7), c(a, ro, -reach + .7)][::-1], GREY.but(tint=srgb('#6d6557'), smooth=40))
            p.add([(s * APART - ro, -reach + .7, z2 - ro), (s * APART + ro, -reach + .7, z2 - ro), (s * APART + ro, -reach + .7, z2 + ro), (s * APART - ro, -reach + .7, z2 + ro)], St('concrete', (.02, .02, .02)))
    for sg in (-1, 1):
        q = [(sg * w2, 0, base), (sg * w2, -reach, z2 - 3.6), (sg * w2, -reach, top(-reach)), (sg * w2, 0, top(0))]
        p.add(q if sg > 0 else q[::-1], WALL)
        q = q[::-1]
    o, h = w2 + .16, .24                                                  # roof slab with a drip edge
    a0, a1, b0, b1 = top(0), top(-reach - .2), top(0) + h, top(-reach - .2) + h
    p.add([(-o, -reach - .2, b1), (o, -reach - .2, b1), (o, 0, b0), (-o, 0, b0)], CAP)
    p.add([(-o, -reach - .2, a1), (o, -reach - .2, a1), (o, -reach - .2, b1), (-o, -reach - .2, b1)], CAP)
    p.add([(o, -reach - .2, a1), (o, 0, a0), (o, 0, b0), (o, -reach - .2, b1)], CAP)
    p.add([(-o, 0, a0), (-o, -reach - .2, a1), (-o, -reach - .2, b1), (-o, 0, b0)], CAP)
    # Gallery over the pipes, on brackets, with a railing.
    p.box((0, -.75, 1.86), (2 * W + .5, 1.7, .22), CAP)
    if lod < 2:
        for x in np.linspace(-W + .3, W - .3, 6):
            p.poly([(x - .14, -1.35, 1.86), (x - .14, 0, 1.86), (x - .14, 0, .9)][::-1], CAP)
            p.poly([(x + .14, -1.35, 1.86), (x + .14, 0, 1.86), (x + .14, 0, .9)], CAP)
            p.add([(x - .14, -1.35, 1.86), (x - .14, 0, .9), (x + .14, 0, .9), (x + .14, -1.35, 1.86)], CAP)
        rail(p, [(-W - .2, .0), (-W - .2, -1.52), (W + .2, -1.52), (W + .2, 0)], 2.08, 1.0, lod)
    # Upper storey: plain cream, pilasters at the corners, one long narrow band of windows on three sides.
    z0, z1 = 2.05, H - .5
    bays = np.linspace(-W + 1.1, W - 1.1, 6)
    win = [(a + .12, b - .12, 5.0, 6.35) for a, b in zip(bays[:-1], bays[1:])]
    door = (-.55, .55, 2.1, 4.35)
    if lod < 2:
        lower = [w for w in win]
        strip_wall(p, -W, W, 4.6, z1, 0, lower, .28, CREAM, CREAM2)
        strip_wall(p, -W, W, z0, 4.6, 0, [door], .25, CREAM, CREAM2)
        p.add([(-.55, .25, 2.1), (.55, .25, 2.1), (.55, .25, 4.35), (-.55, .25, 4.35)], St('paint', srgb('#4f6259')))
        for w in win:
            glazing(p, *w, .28, 3, 2, lod)
    else:
        p.add([(-W, 0, z0), (W, 0, z0), (W, 0, z1), (-W, 0, z1)], CREAM)
        p.add([(-W + 1.2, -.05, 5.0), (W - 1.2, -.05, 5.0), (W - 1.2, -.05, 6.35), (-W + 1.2, -.05, 6.35)], PANE)
    for sg in (-1, 1):
        x = sg * W
        q = [(x, D, z0), (x, 0, z0), (x, 0, z1), (x, D, z1)]
        p.add(q if sg < 0 else q[::-1], CREAM)
        for a, b in ((1.4, 4.2), (4.6, 7.4)):
            f = [(x + sg * .02, b, 5.0), (x + sg * .02, a, 5.0), (x + sg * .02, a, 6.35), (x + sg * .02, b, 6.35)]
            p.add(f if sg < 0 else f[::-1], PANE)
            if lod == 0:
                for t in np.linspace(a, b, 5):
                    p.box((x + sg * .03, t, 5.0), (.05, .07, 1.35), FRAME, skip='TB')
                p.box((x + sg * .03, (a + b) / 2, 5.64), (.05, b - a, .07), FRAME, skip='NS')
                p.box((x + sg * .09, (a + b) / 2, 4.86), (.26, b - a + .3, .13), CAP)
    p.add([(W, D, z0), (-W, D, z0), (-W, D, z1), (W, D, z1)], CREAM)
    if lod < 2:
        for x in (-W + .35, W - .35):
            p.box((x, -.06, z0), (.7, .16, z1 - z0), CREAM.but(tint=CREAM.tint * 1.04), skip='TBN')
        p.box((0, -.08, 4.82), (2 * W - 1.6, .24, .13), CAP)
        p.box((0, -.10, 6.42), (2 * W - 1.6, .34, .12), CAP)
        # Steel door on the west side with a flight of steps.
        p.add([(-W - .03, 3.4, 2.15), (-W - .03, 2.0, 2.15), (-W - .03, 2.0, 4.6), (-W - .03, 3.4, 4.6)], St('paint', srgb('#4f6259')))
    # Flat hipped roof with a deep eave, a platform with a railing on top.
    e = .95
    p.box((0, D / 2, z1), (2 * W + 2 * e, D + 2 * e, .30), CREAM2, skip='T')
    x1, y0, y1 = W + e, -e, D + e
    t = 2.6
    zr, zt = z1 + .30, z1 + 1.12
    a = [(-x1, y0, zr), (x1, y0, zr), (x1, y1, zr), (-x1, y1, zr)]
    b = [(-x1 + t * 1.7, y0 + t, zt), (x1 - t * 1.7, y0 + t, zt), (x1 - t * 1.7, y1 - t, zt), (-x1 + t * 1.7, y1 - t, zt)]
    for i in range(4):
        j = (i + 1) % 4
        p.add([a[i], a[j], b[j], b[i]], FELT)
    p.add(b, FELT.but(tint=FELT.tint * 1.1))
    if lod < 2:
        rail(p, [(q[0] * .96, q[1]) for q in b] + [(b[0][0] * .96, b[0][1])], zt, 1.0, lod)
        # Breather pipes behind the house: they let air into the pipes when the valves close.
        for s in (-1, 1):
            m = (10, 6)[lod]
            p.cyl((s * APART, D + .9, base), (s * APART, D + .9, H + 3.4), .30, n=m, st=St('paint+steel', srgb('#cfc7b4'), mix=.3, smooth=60))
            p.lathe([(.30, 0), (.52, .05), (.52, .14), (.1, .5), (0, .52)], m, FRAME.but(smooth=40), (s * APART, D + .9, H + 3.4))
        p.box((3.4, 6.6, zt), (1.6, 1.4, 1.1), CREAM2, skip='B')
    if lod == 0:
        p.cut(2, [-3.4, -1.7, 3.0, 5.8, 7.0], keep=lambda f: f.surf == 'render').cut(0, [-4.6, -2.3, 0, 2.3, 4.6], keep=lambda f: f.surf == 'render')
    soiled(p, 3, H, -4.5)
    return p


book.put('valve_house', *(valve_house(i) for i in range(3)), ground=-1.95, reach=3.4, rays=32)


# ------------------------------------------------------------------------------------------------ machine hall

L, WD, HALL = 54.0, 18.0, 15.0


def hall(lod):
    """54 x 18 m, 15 m to the parapet; eleven windows 8 m tall between pilasters on both long sides; a square tower of 23 m at the east end."""
    p = Part()
    n = 11
    x0, x1 = -L / 2, L / 2
    pitch = (L - 2.4) / n
    y0, y1 = -WD / 2, WD / 2
    wins = [(x0 + 1.2 + pitch * i + .95, x0 + 1.2 + pitch * (i + 1) - .95, 3.0, 11.4) for i in range(n)]
    for s, y in ((-1, y0), (1, y1)):
        if lod < 2:
            strip_wall(p, x0, x1, -1.5, HALL, y, wins, .55, CREAM, CREAM2, s)
            for w in wins:
                glazing(p, *w, y - s * .55, 3, 9 if lod == 0 else 6, lod, s)
                if lod == 0:
                    p.box(((w[0] + w[1]) / 2, y + s * .10, 2.82), (w[1] - w[0] + .3, .30, .18), CAP)
        else:
            q = [(x0, y, -1.5), (x1, y, -1.5), (x1, y, HALL), (x0, y, HALL)]
            p.add(q if s < 0 else q[::-1], CREAM)
            for w in wins:
                q = [(w[0], y + s * .06, 3.0), (w[1], y + s * .06, 3.0), (w[1], y + s * .06, 11.4), (w[0], y + s * .06, 11.4)]
                p.add(q if s < 0 else q[::-1], PANE.but(tint=PANE.tint * .8))
        # Pilasters, a lintel band and the cornice.
        if lod < 2:
            for i in range(n + 1):
                x = x0 + 1.2 + pitch * i
                p.box((x, y + s * .14, -1.5), (1.0, .34, 14.0), CREAM.but(tint=CREAM.tint * 1.05), skip='TB' + ('N' if s < 0 else 'S'))
        p.box((0, y + s * .16, 12.5), (L + .4, .42, .40), CAP if lod else CREAM.but(tint=CREAM.tint * 1.06), skip='N' if s < 0 else 'S')
        p.box((0, y + s * .28, 13.7), (L + .9, .80, .32), CREAM.but(tint=CREAM.tint * 1.06), skip='N' if s < 0 else 'S')
        p.box((0, y + s * .06, -1.5), (L + .2, .30, 2.6), GREY, skip='B' + ('N' if s < 0 else 'S'))
    for s, x in ((-1, x0), (1, x1)):
        q = [(x, y1, -1.5), (x, y0, -1.5), (x, y0, HALL), (x, y1, HALL)]
        p.add(q if s < 0 else q[::-1], CREAM)
    # West end: the great door through which a turbine fits, a crane beam over it.
    p.add([(x0 - .04, 2.6, .0), (x0 - .04, -2.6, .0), (x0 - .04, -2.6, 6.4), (x0 - .04, 2.6, 6.4)], St('tin', srgb('#7e8d84')))
    if lod < 2:
        for y in (-2.75, 2.75):
            p.box((x0 - .12, y, 0), (.26, .3, 6.7), CREAM2, skip='B')
        p.box((x0 - .12, 0, 6.4), (.30, 5.8, .4), CREAM2)
        for a, b in ((-7.0, -4.2), (4.2, 7.0)):
            p.add([(x0 - .04, b, 7.4), (x0 - .04, a, 7.4), (x0 - .04, a, 11.4), (x0 - .04, b, 11.4)], PANE)
        p.box((x0 - 1.0, 0, 8.0), (2.2, .35, .5), GREENS)
    # Roof behind a low parapet: felt, a raised lantern along the middle, ventilators.
    p.add([(x0, y0, HALL - .7), (x1, y0, HALL - .7), (x1, y1, HALL - .7), (x0, y1, HALL - .7)], FELT)
    if lod < 2:
        for y, s in ((y0 + .3, 1), (y1 - .3, -1)):
            q = [(x0, y, HALL - .7), (x1, y, HALL - .7), (x1, y, HALL), (x0, y, HALL)]
            p.add(q[::-1] if s > 0 else q, CREAM2)
        for (cx, cy, w, d) in ((0, y0 + .15, L + .2, .5), (0, y1 - .15, L + .2, .5), (x0 + .15, 0, .5, WD), (x1 - .15, 0, .5, WD)):
            p.box((cx, cy, HALL), (w, d, .14), CAP, skip='B')
    p.box((-3, 0, HALL - .7), (40, 4.2, 1.7), CREAM2, skip='B', top=FELT.but(tint=FELT.tint * 1.15))
    if lod < 2:
        for s in (-1, 1):
            q = [(-22.6, s * 2.13, HALL - .35), (16.6, s * 2.13, HALL - .35), (16.6, s * 2.13, HALL + .75), (-22.6, s * 2.13, HALL + .75)]
            p.add(q if s < 0 else q[::-1], PANE)
        for i, x in enumerate(np.linspace(-20, 14, 6)):
            m = 8 if lod == 0 else 5
            p.lathe([(.55, 0), (.55, .7), (.95, .75), (.95, .95), (.3, 1.35), (0, 1.38)], m, St('steel', (.8, .78, .72), smooth=35), (x, 0, HALL + 1.0))
    # Tower at the east end, half sunk into the hall.
    tx, ty, tw, th = x1 + 3.2, 1.0, 4.5, 23.0
    p.box((tx, ty, -1.5), (2 * tw, 2 * tw, th + 1.5), CREAM, skip='B', top=FELT)
    p.box((tx, ty, th - .1), (2 * tw + .7, 2 * tw + .7, .35), CREAM.but(tint=CREAM.tint * 1.06))
    p.box((tx, ty, th - 4.4), (2 * tw + .5, 2 * tw + .5, .22), CAP)
    for s, nx, ny in ((0, 0, -1), (1, 1, 0), (2, 0, 1), (3, -1, 0)):
        c = np.array([tx + nx * (tw + .05), ty + ny * (tw + .05)])
        t = np.array([-ny, nx])
        def face(u0, u1, za, zb, st, o=0.0):
            a, b = c + t * u0 + np.array([nx, ny]) * o, c + t * u1 + np.array([nx, ny]) * o
            p.add([(*a, za), (*b, za), (*b, zb), (*a, zb)], st)
        # One slit of glass over the full height and a row of three below the top.
        face(-.75, .75, 3.2, th - 5.4, PANE if lod else GLASS.but(tint=GLASS.tint * 1.3))
        for u in (-2.6, 0, 2.6):
            face(u - .9, u + .9, th - 3.5, th - 1.2, PANE)
        if lod == 0:
            for z in np.linspace(3.2, th - 5.4, 11):
                face(-.8, .8, z - .06, z + .06, FRAME, .04)
            for u in (-.75, 0, .75):
                face(u - .05, u + .05, 3.2, th - 5.4, FRAME, .045)
            for u in (-2.6, 0, 2.6):
                for k in (-.9, 0, .9):
                    face(u + k - .05, u + k + .05, th - 3.5, th - 1.2, FRAME, .04)
                face(u - .9, u + .9, th - 2.4, th - 2.3, FRAME, .045)
    if lod < 2:
        rail(p, [(tx - tw, ty - tw), (tx + tw, ty - tw), (tx + tw, ty + tw), (tx - tw, ty + tw), (tx - tw, ty - tw)], th + .25, 1.1, lod, gap=2.2)
        p.box((tx + 1.2, ty + 1.2, th + .2), (3.4, 3.0, 2.5), CREAM2, skip='B', top=FELT)
        bar(p, (tx - 1.8, ty - 1.2, th), (tx - 1.8, ty - 1.2, th + 8.5), .13, FRAME)
        for z in (3.4, 5.6, 7.4):
            bar(p, (tx - 2.5, ty - 1.2, th + z), (tx - 1.1, ty - 1.2, th + z), .07, FRAME)
    # Annex with offices on the mountain side, beside it the block in which the two pipes end.
    ax = x0 + 9.4
    p.box((ax, y1 + 3.4, -1.5), (17, 6.8, 6.3), CREAM, skip='BS', top=FELT)
    p.box((ax, y1 + 3.4, 4.8), (17.8, 7.5, .28), CREAM.but(tint=CREAM.tint * 1.06), top=FELT)
    for i in range(5):
        x = ax - 6.4 + i * 3.2
        yy = y1 + 6.84
        p.add([(x + 1, yy, 1.0), (x - 1, yy, 1.0), (x - 1, yy, 3.4), (x + 1, yy, 3.4)], PANE)
        if lod == 0:
            for t in (x - 1, x, x + 1):
                p.box((t, yy + .03, 1.0), (.08, .06, 2.4), FRAME, skip='TBS')
            p.box((x, yy + .12, 3.5), (2.5, .5, .12), CAP)
    p.frustum((0, y1 + .9, -1.5), (9.6, 2.6), (9.2, 1.9), 6.0, CRETE, skip='BS', top=CAP)
    if lod == 0:
        keep = lambda f: f.surf == 'render' and np.ptp(f.p[:, 2]) > 3
        p.cut(2, [.8, 3.0, 9.5, 12.6], keep=keep).cut(0, np.linspace(x0 + 4, x1 - 4, 8), keep=lambda f: f.surf == 'render' and np.ptp(f.p[:, 0]) > 8)
    soiled(p, 9, HALL, -.8, k=.30)
    return p


book.put('machine_hall', *(hall(i) for i in range(3)), ground=0.0, reach=5.0, rays=28, extras={'lamps': [lamp(-27.6, 0, 7.2, 'warm', 1.6), lamp(-15, -16.3, 4.4, 'warm', 1.2), lamp(30.2, 1, 24.6, 'red', .8), lamp(6, -9.6, 5.0, 'sodium', 1.8), lamp(20, -9.6, 5.0, 'sodium', 1.8)]})


def tailrace(lod):
    """
    Basin in front of the south wall, 40 x 12 m, its walls a metre above the yard: five mouths in the wall, boiling water, a weir in the east from which a
    stepped chute leads down to the canal. y = 0 is the wall of the hall, z = 0 the yard.
    """
    p = Part()
    w, d, z, top = 20.0, 12.0, .45, 1.15
    calm, foam = np.array([.115, .125, .085]), np.array([.62, .62, .56])
    ny, nx = ((9, 20), (5, 10), (1, 5))[lod]
    g = np.array([[(x, y, z) for x in np.linspace(-w, w, nx + 1)] for y in np.linspace(-d, 0, ny + 1)])
    a = np.abs((g[..., 0] + 18) % 7.2 - 3.6)
    fz = lambda s, k: fbm(g.reshape(-1, 3), s, k, 3).reshape(g.shape[:2])
    k = np.clip(ramp(-7.5, 0, g[..., 1]) * ramp(3.4, .8, a) * 1.1 * (.45 + fz(1.7, 5)) + ramp(16.5, 20, g[..., 0]) * .5 * fz(1.3, 7), 0, 1)
    p.grid(g, St('mirror+paint', (1, 1, 1)), tint=np.array([.34, .36, .27]) * (1 - k[..., None]) + foam * k[..., None], mix=k)
    # Walls round it, open in the east where the water leaves.
    def ring(x0, y0, x1, y1):
        p.box(((x0 + x1) / 2, (y0 + y1) / 2, -1.2), (abs(x1 - x0), abs(y1 - y0), top + 1.0), CRETE, skip='B')
        p.box(((x0 + x1) / 2, (y0 + y1) / 2, top - .2), (abs(x1 - x0) + .16, abs(y1 - y0) + .16, .2), CAP, skip='B')
    ring(-w - .6, -d - .6, w + .6, -d)
    ring(-w - .6, -d, -w, 0)
    ring(w, -2.2, w + .6, 0)
    ring(w, -d, w + .6, -5.8)
    p.box((w + .3, -4, -1.2), (.6, 3.6, 1.2 + z - .06), CRETE, skip='B')
    # Flume across the yard, 36 m, hardly falling; where the ground ends it drops into the canal in steps of white water.
    a0, a1, a2, yc = w + .6, w + 36.6, w + 42.6, -4.0
    water = lambda x: np.interp(x, [a0, a1, a2], [z - .1, z - .3, -4.1])
    n1, n2 = (9, 6) if lod == 0 else (3, 3) if lod == 1 else (1, 1)
    xs = np.concatenate([np.linspace(a0, a1, n1 + 1), np.linspace(a1, a2, n2 + 1)[1:]])
    for x0, x1 in zip(xs[:-1], xs[1:]):
        steep = x0 > a1 - .01
        z0, z1 = float(water(x0)), float(water(x1))
        zt = (z0 + z1) / 2 + (.75 if steep else .5)
        for s in (-1, 1):
            p.box(((x0 + x1) / 2, yc + s * 2.0, zt - 2.6), (x1 - x0, .4, 2.6), CRETE, skip='B', top=CAP)
        zs = z0 - (.45 if steep else 0)
        p.add([(x0, yc - 1.8, zs), (x1, yc - 1.8, z1), (x1, yc + 1.8, z1), (x0, yc + 1.8, zs)], St('paint', calm * 1.6 + foam * (.7 if steep else .22)))
        if steep:
            p.add([(x0, yc - 1.8, zs), (x0, yc + 1.8, zs), (x0, yc + 1.8, z0), (x0, yc - 1.8, z0)][::-1], St('paint', foam))
    # Mouths: low arches of dark in the foot of the hall.
    for i in range(5):
        c = -14.4 + i * 7.2
        m = 8 if lod == 0 else 4
        an = np.linspace(np.pi, 0, m + 1)
        q = [(c - 2.3, -.42, z)] + [(c + 2.3, -.42, z)] + [(c + 2.3 * math.cos(t), -.42, 1.3 + 1.0 * math.sin(t)) for t in an[::-1]]
        p.poly(q, St('concrete', (.012, .012, .012)))
        if lod < 2:
            for a, b in zip(an[:-1], an[1:]):
                f = lambda t, k, y: (c + 2.3 * k * math.cos(t), y, 1.3 + (1.0 + 2.3 * (k - 1)) * math.sin(t))
                p.add([f(a, 1.0, -.52), f(b, 1.0, -.52), f(b, 1.16, -.52), f(a, 1.16, -.52)], CAP)
                p.add([f(a, 1.16, -.52), f(b, 1.16, -.52), f(b, 1.16, -.3), f(a, 1.16, -.3)], CAP)
            for s in (-1, 1):
                p.box((c + s * 2.48, -.42, z - .1), (.36, .2, .95), CAP, skip='BN')
    if lod < 2:
        yel = St('paint+steel', srgb('#c79a2e'), mix=.22)
        rail(p, [(-w - .3, -.4), (-w - .3, -d - .3), (w + .3, -d - .3), (w + .3, -6.0)], top, 1.0, lod, gap=2.5)
        for x in (3.0, 7.4):                                             # gantry for the stop logs
            for y in (-1.9, -.6):
                bar(p, (x, y, top - 1.2), (x, y, 5.0), .26, yel)
        for y in (-1.9, -.6):
            bar(p, (2.6, y, 5.0), (7.8, y, 5.0), .34, yel)
        p.box((5.2, -1.25, 5.1), (1.6, 1.4, 1.0), yel)
    return p


book.put('tailrace', *(tailrace(i) for i in range(3)), ground=-.2, reach=3.0, rays=24)


# ------------------------------------------------------------------------------------------------ switchyard

LATT = St('steel', (.72, .72, .70))


def mast(p, a, b, w0, w1, n, lod, up=np.array([0, 1., 0])):
    """Lattice member seen from far away: four chords and webs as single strips."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = (b - a) / np.linalg.norm(b - a)
    r = np.cross(t, up); r /= np.linalg.norm(r)
    v = np.cross(r, t)
    c = lambda k, j: a + (b - a) * k + (r * (1 if j in (0, 1) else -1) + v * (1 if j in (1, 2) else -1)) * (w0 + (w1 - w0) * k) / 2
    for j in range(4):
        if lod == 2 and j % 2:
            continue
        bar(p, c(0, j), c(1, j), .10 if lod < 2 else .2, LATT)
    if lod == 2:
        return
    n = n if lod == 0 else max(2, n // 2)
    for i in range(n):
        for j in range(4):
            k = (j + 1) % 4
            q0, q1 = c(i / n, j if i % 2 else k), c((i + 1) / n, k if i % 2 else j)
            d = np.cross(q1 - q0, (r if j % 2 else v)); d = d / np.linalg.norm(d) * .035
            f = [q0 - d, q1 - d, q1 + d, q0 + d]
            p.add(f, LATT); p.add(f[::-1], LATT)


def portal(lod):
    """Gantry of a switchyard: two lattice posts of 14 m, 12 m apart, a lattice beam at 11 m, strings of insulators."""
    p = Part()
    for x in (-6, 6):
        mast(p, (x, 0, 0), (x, 0, 14), 1.3, .5, 7, lod)
        p.frustum((x, 0, -.8), (2.0, 2.0), (1.7, 1.7), 1.0, CRETE, skip='B')
        bar(p, (x, 0, 14), (x, 0, 16.4), .06, LATT)
    mast(p, (-6, 0, 11), (6, 0, 11), .9, .9, 8, lod, up=Z)
    if lod < 2:
        for x in (-3.6, 0, 3.6):
            for s in (-1, 1):
                a = np.array([x, s * .45, 10.6]); b = a + np.array([0, s * 1.5, -.45])
                p.cyl(a, b, .11, n=6 if lod == 0 else 4, st=St('paint', srgb('#6a3a26'), smooth=60))
    return p


book.put('yard_gantry', *(portal(i) for i in range(3)), bake=False, extras={'wires': [[x, 10.1, s * 2.0] for s in (-1, 1) for x in (-3.6, 0, 3.6)]})


def transformer(lod):
    """Oil transformer: grey tank with cooling ribs, conservator on top, three tall bushings, on a gravel pit with a blast wall behind."""
    p = Part()
    st = St('paint+steel', srgb('#8b918c'), mix=.2)
    p.box((0, 0, -.5), (6.4, 4.6, .75), CRETE, skip='B', top=St('concrete', (.8, .76, .68)))
    p.box((0, 0, .45), (3.6, 2.0, 2.8), st)
    p.box((0, 0, 3.25), (3.8, 2.2, .14), st)
    if lod < 2:
        for s in (-1, 1):
            for x in np.linspace(-1.55, 1.55, 11 if lod == 0 else 5):
                p.box((x, s * 1.45, .8), (.07 if lod == 0 else .16, .8, 2.1), st, skip='B')
        p.cyl((-1.7, .5, 4.25), (1.5, .5, 4.25), .42, n=10 if lod == 0 else 6, st=st, caps='01')
        for x in (-1.2, 1.0):
            p.box((x, .5, 3.35), (.14, .3, .6), st)
        for x in (-1.1, 0, 1.1):
            p.lathe([(.16, 0), (.20, .3), (.13, .4), (.19, .7), (.12, .8), (.17, 1.1), (.10, 1.2), (.14, 1.5), (.03, 1.7), (0, 2.0)] if lod == 0 else [(.18, 0), (.12, 1.5), (0, 2.0)], 8 if lod == 0 else 5, St('paint', srgb('#6a3a26'), smooth=40), (x, -.45, 3.3))
        printed(p, 'danger', [(-.35, -1.02, 1.7), (.35, -1.02, 1.7), (.35, -1.02, 2.3), (-.35, -1.02, 2.3)] if lod else [(-.35, -1.88, 1.7), (.35, -1.88, 1.7), (.35, -1.88, 2.3), (-.35, -1.88, 2.3)])
    p.box((0, 2.7, -.5), (6.8, .35, 6.0), CRETE, skip='B', top=CAP)
    return p


book.put('transformer', *(transformer(i) for i in range(3)), reach=2.0, rays=28)


def breakers(lod):
    """A row of three breakers on steel stands."""
    p = Part()
    st = St('steel', (.6, .6, .58))
    for x in (-3.6, 0, 3.6):
        p.box((x, 0, -.5), (1.2, 1.2, .7), CRETE, skip='B')
        if lod == 2:
            p.box((x, 0, .2), (.4, .4, 4.6), st, skip='B')
            continue
        for a in (-.4, .4):
            for b in (-.4, .4):
                bar(p, (x + a, b, .2), (x + a, b, 2.4), .09, st)
        p.box((x, 0, 2.4), (1.0, 1.0, .2), st)
        for y in (-.35, .35):
            p.lathe([(.14, 0), (.20, .2), (.12, .32), (.20, .6), (.12, .72), (.20, 1.0), (.12, 1.1), (.18, 1.4), (.06, 1.6), (0, 1.62)] if lod == 0 else [(.17, 0), (.15, 1.5), (0, 1.6)], 8 if lod == 0 else 4, St('paint', srgb('#6a3a26'), smooth=40), (x, y, 2.6))
        bar(p, (x, -.35, 4.2), (x, .35, 4.2), .07, st)
    return p


book.put('breakers', *(breakers(i) for i in range(3)), reach=1.4, rays=24)


def hut(lod):
    """Control hut, 9 x 5 m, flat roof."""
    p = Part()
    p.box((0, 0, -1.0), (9, 5, 4.6), CREAM, skip='B', top=FELT)
    p.box((0, 0, 3.4), (9.9, 5.9, .24), CREAM.but(tint=CREAM.tint * 1.06), top=FELT)
    for x, w in ((-3.0, 1.6), (-.6, 1.6), (3.2, 1.6)):
        p.add([(x - w / 2, -2.53, 1.1), (x + w / 2, -2.53, 1.1), (x + w / 2, -2.53, 2.6), (x - w / 2, -2.53, 2.6)], PANE)
        if lod == 0:
            p.box((x, -2.58, 1.0), (w + .2, .18, .1), CAP)
            for t in (-w / 2, 0, w / 2):
                p.box((x + t, -2.56, 1.1), (.07, .05, 1.5), FRAME, skip='TBN')
    p.add([(1.0, -2.53, 0), (1.9, -2.53, 0), (1.9, -2.53, 2.3), (1.0, -2.53, 2.3)], St('paint', srgb('#4f6259')))
    return soiled(p, 5, 3.4, -.5)


book.put('yard_hut', *(hut(i) for i in range(3)), reach=1.6)


def fence(lod):
    """6 m of wire fence on concrete posts, 2.1 m high, along X."""
    p = Part()
    for x in (-3,):
        p.box((x, 0, -.6), (.14, .14, 2.9), CRETE, skip='B')
        if lod == 0:
            bar(p, (x, 0, 2.25), (x, -.35, 2.6), .08, CRETE)
    st = St('steel', (.55, .53, .48))
    for z in ((.12, .55, 1.0, 1.45, 1.9, 2.2) if lod == 0 else (.12, 1.1, 2.1)):
        w = .012 if lod == 0 else .02
        f = [(-3, 0, z - w), (3, 0, z - w), (3, 0, z + w), (-3, 0, z + w)]
        p.add(f, st); p.add(f[::-1], st)
    if lod == 0:
        for x in np.arange(-2.8, 3, .2):
            f = [(x - .005, 0, .12), (x + .005, 0, .12), (x + .005, 0, 2.2), (x - .005, 0, 2.2)]
            p.add(f, st); p.add(f[::-1], st)
    return p


book.put('yard_fence', fence(0), fence(1), bake=False)
book.save()
