"""
What stands in front of the houses of a village: parked motorbikes, plastic chairs, a stall under a tarpaulin.
  blender/environments/landmarks/build.sh street.py
Origin on the ground in the middle; the front looks towards -Y. Motorbikes lean on their side stand.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

book = Book('street', named=True)
RUBBER = St('paint', '#1b1b1c', smooth=60)
CHROME = St('steel', (1.5, 1.5, 1.52), smooth=60)
IRON = St('steel', (.55, .55, .56), smooth=50)
BLACK = St('paint', '#202123', smooth=50)


# ------------------------------------------------------------------------------------------------ motorbikes

def wheel(p, y, lod, r=.285, w=.036):
    """Thin tyre on a spoked rim, axle along X."""
    n = (18, 9, 6)[lod]
    q = Part()
    if lod == 0:
        q.lathe([(r - .055, -w * .8), (r - .02, -w), (r, 0), (r - .02, w), (r - .055, w * .8), (r - .055, -w * .8)], n, RUBBER)
        q.lathe([(r - .055, w * .55), (r - .075, .0), (r - .055, -w * .55)], n, CHROME)
        q.lathe([(.0, -.06), (.05, -.06), (.05, .06), (.0, .06)], 8, IRON)
        for i in range(12):                              # spokes, both ways
            a = i * np.pi / 6
            for s in (-1, 1):
                b = a + s * .35
                u, v = np.array([.045 * math.cos(a), .045 * math.sin(a), s * .045]), np.array([(r - .065) * math.cos(b), (r - .065) * math.sin(b), 0])
                t = np.array([-math.sin(b), math.cos(b), 0]) * .0035
                f = [u - t, v - t, v + t, u + t]
                q.add(f, CHROME.but(smooth=0)); q.add(f[::-1], CHROME.but(smooth=0))
    else:
        q.lathe([(r - .06, -w * .8), (r, -w * .5), (r, w * .5), (r - .06, w * .8)], n, RUBBER)
        if lod == 1:
            q.lathe([(.0, .012), (r - .06, .012)][::-1], n, IRON.but(tint=(.3, .3, .3)))
            q.lathe([(.0, -.012), (r - .06, -.012)], n, IRON.but(tint=(.3, .3, .3)))
    p += q.map(lambda v: np.stack([v[:, 2], y + v[:, 0], r + v[:, 1]], 1))


def loft(p, rows, st, both=False, caps=False):
    """Skin over cross sections [(y, z, half width at the bottom, half width at the top, height)], open below."""
    g = []
    for y, z, a, b, h in rows:
        g.append([(-a, y, z), (-b * 1.02, y, z + h * .72), (-b * .6, y, z + h), (b * .6, y, z + h), (b * 1.02, y, z + h * .72), (a, y, z)])
    g = np.array(g)[:, ::-1]
    p.grid(g, st, flip=True)
    if both:
        p.grid(g, st.but(tint=st.tint * .5), flip=False)
    if caps:
        p.poly(g[0][::-1], st)
        p.poly(g[-1], st)


def arch(p, y, z, r, a0, a1, w, n, st):
    """Mudguard: a strip round the wheel, seen from above and below."""
    an = np.radians(np.linspace(a0, a1, n + 1))
    rows = [[(x * w, y + (r - d) * math.cos(a), z + (r - d) * math.sin(a)) for x, d in ((-1, .035), (-.6, 0), (.6, 0), (1, .035))] for a in an]
    p.grid(rows, st, flip=a1 > a0)
    p.grid(rows, st.but(tint=st.tint * .4), flip=a1 < a0)


def motorbike(color, shield, lod, basket=False, old=False):
    """Small four-stroke with a step-through frame, 1.9 m, as it carries whole families."""
    p = Part()
    c = St('paint', color, smooth=50)
    leg = St('paint', shield, smooth=50)
    yf, yr, r = -.62, .60, .285
    wheel(p, yf, lod)
    wheel(p, yr, lod)
    n = (8, 5, 3)[lod]
    if lod == 2:
        p.box((0, .33, .52), (.24, .95, .22), c, skip='B')
        p.box((0, .30, .73), (.22, .66, .09), BLACK, skip='B')
        p.box((0, .02, .22), (.24, .36, .26), IRON)
        p.add([(-.2, -.28, .35), (.2, -.28, .35), (.12, -.46, .95), (-.12, -.46, .95)], leg)
        p.add([(.2, -.27, .35), (-.2, -.27, .35), (-.12, -.45, .95), (.12, -.45, .95)], leg)
        p.box((0, -.46, .92), (.20, .22, .18), c)
        p.box((0, -.40, 1.03), (.64, .04, .03), BLACK)
        for s in (-1, 1):
            p.box((s * .06, -.58, .30), (.03, .06, .56), IRON, skip='TB')
        return p.tilt('y', 8)
    # Fork, mudguards, handlebar.
    for s in (-1, 1):
        p.cyl((s * .072, yf, r), (s * .066, -.47, .86), .021, n=n, st=IRON)
        if lod == 0:
            p.cyl((s * .072, yf + .02, r + .02), (s * .069, -.555, .56), .030, n=n, st=c)
    arch(p, yf, r, r + .045, 25, 165, .058, 8 if lod == 0 else 3, c)
    p.cyl((0, -.50, .72), (0, -.41, 1.0), .035, n=n, st=IRON)
    head = Part()
    if lod == 0:
        head.lathe([(.085, -.10), (.105, -.03), (.10, .05), (.06, .12), (.0, .14)], 12, c, (0, 0, 0))
        head.lathe([(.0, -.112), (.07, -.108), (.085, -.10)], 12, St('mirror', (1.0, 1.0, .95), smooth=70))
        head.lathe([(.082, -.112), (.092, -.10), (.105, -.03)], 12, CHROME)
        head.map(lambda v: np.stack([v[:, 0] * 1.15, v[:, 2], v[:, 1]], 1)).tilt('x', 8)
        for s in (-1, 1):                                # indicators
            head.box((s * .15, -.03, -.03), (.09, .06, .05), St('paint', '#e07a1c'))
        head.move(0, -.50, .955)
        for f in head.f:
            f.p, f.uv, f.tint, f.mix, f.moss = f.p[::-1], f.uv[::-1], f.tint[::-1], f.mix[::-1], f.moss[::-1]
        p += head
    else:
        p.frustum((0, -.50, .87), (.20, .20), (.16, .12), .17, c)
        p.box((0, -.606, .90), (.15, .012, .11), St('mirror'), skip='N')
    bars = [(-.33, -.30, 1.0), (-.26, -.35, 1.04), (-.08, -.40, 1.02), (.08, -.40, 1.02), (.26, -.35, 1.04), (.33, -.30, 1.0)]
    if lod == 0:
        for a, b in zip(bars[:-1], bars[1:]):
            p.cyl(a, b, .012, n=6, st=CHROME)
        p.box((0, -.43, 1.005), (.17, .13, .035), BLACK)
        for s in (-1, 1):
            p.cyl((s * .24, -.365, 1.04), (s * .35, -.285, .995), .019, n=7, st=RUBBER, caps='01')
            bar(p, (s * .24, -.40, 1.03), (s * .34, -.36, .985), .010, CHROME)
            p.cyl((s * .20, -.37, 1.04), (s * .27, -.36, 1.20), .006, n=4, st=CHROME)
            q = Part().lathe([(.0, 0), (.048, .004), (.05, .012), (.04, .025), (.0, .032)], 10, BLACK)
            q.lathe([(.0, -.001), (.046, .003)][::-1], 10, St('mirror', smooth=0))
            p += q.map(lambda v, s=s: np.stack([s * .28 + v[:, 0] * 1.25, -.35 - v[:, 2] + .02, 1.225 + v[:, 1]], 1))
    else:
        p.cyl(bars[0], bars[-1], .014, n=4, st=BLACK)
    # Leg shield: wraps round the knees, open in the middle for the frame.
    rows = [(1.0 - .03, .085, -.465, .02), (.86, .16, -.42, .06), (.68, .215, -.35, .085), (.50, .225, -.285, .085), (.36, .19, -.22, .06), (.30, .15, -.17, .04)]
    rows = rows if lod == 0 else [rows[i] for i in (0, 2, 5)]
    g = [[(-w, y + d, z), (-w * .55, y + d * .15, z), (0, y, z), (w * .55, y + d * .15, z), (w, y + d, z)] for z, w, y, d in rows]
    p.grid(g[::-1], leg)
    p.grid([[(a, b + .012, z) for a, b, z in q] for q in g[::-1]], leg.but(tint=leg.tint * .55), flip=True)
    # Body: from the steering head down under the knees and up to the tail.
    loft(p, [(-.40, .66, .035, .045, .16), (-.26, .47, .05, .055, .16), (-.08, .42, .06, .065, .15), (.06, .45, .075, .085, .24), (.30, .50, .10, .105, .25), (.62, .57, .085, .10, .19), (.88, .66, .04, .06, .11)][:: 1 if lod == 0 else 2], c, caps=True)
    if lod == 0 and not old:                             # a stripe in a second colour along the side
        for s in (-1, 1):
            q = [(s * .1115, .10, .60), (s * .1115, .60, .66), (s * .1115, .74, .71), (s * .1115, .16, .645)]
            p.add(q if s > 0 else q[::-1], St('paint', '#e8e4da'))
    loft(p, [(-.02, .70, .10, .085, .055), (.10, .725, .125, .11, .075), (.38, .735, .125, .12, .085), (.62, .765, .115, .11, .085), (.76, .785, .08, .075, .06)][:: 1 if lod == 0 else 2], BLACK.but(smooth=70), caps=True)
    # Engine, gearbox, exhaust.
    q = Part()
    m = (14, 6)[lod]
    q.cyl((-.125, .02, .315), (.125, .02, .315), .105, n=m, st=IRON.but(tint=(.75, .75, .76)), caps='01')
    q.cyl((-.115, .17, .30), (.115, .17, .30), .080, n=m, st=IRON.but(tint=(.7, .7, .7)), caps='01')
    if lod == 0:
        q.cyl((-.14, .02, .315), (.14, .02, .315), .06, n=10, st=CHROME, caps='01')
        for i in range(6):
            q.box((0, -.10 - i * .026, .285), (.145, .012, .12), IRON)
        q.box((0, -.17, .305), (.105, .18, .085), IRON.but(tint=(.4, .4, .4)))
        q.box((0, -.28, .29), (.12, .05, .11), IRON.but(tint=(.8, .8, .8)))
    else:
        q.box((0, -.17, .285), (.14, .26, .12), IRON)
    p += q
    ex = [(.05, -.26, .27), (.10, -.18, .19), (.125, .10, .175), (.135, .30, .20)]
    for a, b in zip(ex[:-1], ex[1:]) if lod == 0 else [(ex[1], ex[3])]:
        p.cyl(a, b, .014, n=6 if lod == 0 else 3, st=CHROME)
    p.cyl((.135, .28, .20), (.145, .92, .30), .036, .044, n=9 if lod == 0 else 5, st=CHROME, caps='01')
    if lod == 0:
        q = [(.187, .42, .20), (.187, .78, .255), (.187, .78, .31), (.187, .42, .255)]
        p.add(q, BLACK)
    # Swing arm, chain cover, shocks, rear mudguard, lamp, plate, rack.
    for s in (-1, 1):
        p.cyl((s * .10, .16, .33), (s * .09, yr, r), .016, n=5 if lod == 0 else 3, st=IRON)
        p.cyl((s * .105, yr - .02, r + .02), (s * .10, .50, .63), .021 if lod == 0 else .024, n=7 if lod == 0 else 3, st=CHROME)
        if lod == 0:
            for i in range(7):
                z = .36 + i * .03
                p.cyl((s * .1035, yr - .034 - i * .0085, z), (s * .1035, yr - .037 - i * .0085, z + .012), .031, n=7, st=IRON)
    if lod == 0:
        p.sweep([(-.085, .14, .33), (-.085, yr, .30)], [(.012, -.045), (.012, .045), (-.012, .045), (-.012, -.045)], BLACK, caps=True)
    arch(p, yr, r, r + .055, -18, 130, .062, 8 if lod == 0 else 3, BLACK)
    p.box((0, .925, .66), (.12, .06, .07), St('paint', srgb('#c5180f') * 1.4))
    q = [(-.095, .965, .47), (.095, .965, .47), (.095, .945, .60), (-.095, .945, .60)]
    p.add(q[::-1], St('paint', '#e9e6dc'))
    p.add([(a, b - .004, z) for a, b, z in q], IRON)
    if lod == 0:
        for x in (-.05, .0, .05):
            p.box((x, .957, .515), (.03, .012, .022), BLACK); p.box((x, .953, .555), (.03, .012, .022), BLACK)
        for s in (-1, 1):
            p.cyl((s * .09, .66, .80), (s * .09, .96, .815), .009, n=4, st=CHROME)
            p.cyl((s * .08, .62, .66), (s * .09, .70, .80), .009, n=4, st=CHROME)
            p.cyl((s * .10, .06, .235), (s * .27, .05, .23), .017, n=6, st=RUBBER, caps='01')
        for y in (.74, .85, .96):
            p.cyl((-.09, y, .81), (.09, y, .81), .008, n=4, st=CHROME)
        p.cyl((-.08, .10, .25), (-.24, .20, .045), .011, n=5, st=IRON, caps='1')
    if basket:
        q = Part()
        w = St('steel', (.8, .8, .8))
        k = 5 if lod == 0 else 1
        for z in np.linspace(0, .20, k):
            e = .11 + z * .16
            for a, b in (((-e * 1.35, -e, z), (e * 1.35, -e, z)), ((e * 1.35, -e, z), (e * 1.35, e, z)), ((e * 1.35, e, z), (-e * 1.35, e, z)), ((-e * 1.35, e, z), (-e * 1.35, -e, z))):
                if lod == 0:
                    bar(q, a, b, .006, w)
        if lod == 0:
            for t in np.linspace(-1, 1, 6):
                for s in (-1, 1):
                    bar(q, (t * .148, s * .11, 0), (t * .19, s * .142, .20), .005, w); bar(q, (s * .148, t * .11, 0), (s * .19, t * .142, .20), .005, w)
            q.box((.0, 0, .01), (.24, .16, .13), St('cloth', '#b8412e'))
        else:
            q.frustum((0, 0, 0), (.29, .22), (.38, .28), .20, w.but(tint=(.4, .4, .4)))
        p += q.move(0, -.74, .74)
    return p.tilt('y', 8)


BIKES = (('a', '#b3261c', '#25272a', {}), ('b', '#23508c', '#23508c', {'basket': True}), ('c', '#202326', '#d8d3c4', {'old': True}), ('d', '#d9d6cc', '#9aa0a4', {}), ('e', '#2c6a55', '#ddd8c8', {'old': True, 'basket': True}))
for k, color, shield, o in BIKES:
    book.put(f'motorbike_{k}', *(motorbike(color, shield, i, **o) for i in range(3)), reach=.7)


# ------------------------------------------------------------------------------------------------ chairs

def chair(p, x, y, turn, color, lod):
    """Stackable plastic chair with arms, legs spread, slits in the back."""
    q = Part()
    c = St('paint', color, smooth=45)
    if lod == 2:
        q.box((0, 0, .38), (.44, .42, .05), c)
        q.box((0, .20, .43), (.42, .04, .38), c, skip='B')
        for s in (-1, 1):
            q.box((s * .2, 0, 0), (.04, .38, .38), c, skip='TB')
        p += q.turn(turn).move(x, y, 0)
        return
    q.frustum((0, 0, .395), (.42, .42), (.44, .44), .03, c)
    for sx in (-1, 1):
        for sy in (-1, 1):
            q.frustum((sx * .225, sy * .22, 0), (.05, .05), (.065, .065), .40, c, skip='TB', shift=(-sx * .035, -sy * .035))
        a = [(sx * .225, -.17, .42), (sx * .235, -.19, .62), (sx * .235, .10, .64), (sx * .21, .22, .66)]
        for u, v in zip(a[:-1], a[1:]):
            bar(q, u, v, .042, c)
    top = [(.21, .425, 0), (.225, .60, .03), (.215, .76, .07), (.15, .82, .085)]
    if lod == 0:
        for x0, x1 in ((-1, -.72), (-.58, -.42), (-.28, -.12), (.02 - .10, .08), (.12, .28), (.42, .58), (.72, 1)):
            for (w0, z0, b0), (w1, z1, b1) in zip(top[:-2], top[1:-1]):
                f = [(x0 * w0, .20 + b0, z0), (x1 * w0, .20 + b0, z0), (x1 * w1, .20 + b1, z1), (x0 * w1, .20 + b1, z1)]
                q.add(f, c); q.add([(a, b + .018, d) for a, b, d in f[::-1]], c)
        (w0, z0, b0), (w1, z1, b1) = top[-2:]
        f = [(-w0, .20 + b0, z0 - .02), (w0, .20 + b0, z0 - .02), (w1, .20 + b1, z1), (-w1, .20 + b1, z1)]
        q.add(f, c); q.add([(a, b + .018, d) for a, b, d in f[::-1]], c)
        q.box((0, .215, .425), (.42, .02, .05), c)
    else:
        f = [(-.21, .20, .42), (.21, .20, .42), (.18, .285, .82), (-.18, .285, .82)]
        q.add(f, c); q.add([(a, b + .018, d) for a, b, d in f[::-1]], c)
    p += q.turn(turn).move(x, y, 0)


def chairs(lod):
    """Table and four chairs in front of a coffee house, with what a long afternoon leaves on it."""
    p = Part()
    t = St('paint', '#c4312a', smooth=30)
    p.frustum((0, 0, .70), (.78, .78), (.80, .80), .035, t)
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.frustum((sx * .34, sy * .34, 0), (.045, .045), (.06, .06), .70, t, skip='TB', shift=(-sx * .02, -sy * .02))
    for i, (x, y, a, c) in enumerate(((-.05, -.68, 172, '#c4312a'), (.70, .05, -84, '#2a5fa6'), (-.72, .12, 78, '#2a5fa6'), (.12, .78, -12, '#c4312a'))):
        chair(p, x, y, a, c, lod)
    if lod == 0:
        glass = St('mirror', (.75, .8, .8), smooth=60)
        for x, y, c in ((-.16, -.2, '#3a2012'), (.2, .05, '#7a3a14'), (-.08, .22, '#3a2012')):
            p.cyl((x, y, .735), (x, y, .80), .028, .032, n=8, st=St('paint', c))
            p.cyl((x, y, .80), (x, y, .83), .032, .034, n=8, st=glass, caps='1')
        p.lathe([(.05, 0), (.075, .03), (.07, .09), (.03, .12), (.0, .13)], 10, St('paint', '#dcd7c8', smooth=60), (.02, -.02, .735))
        p.cyl((.08, -.02, .80), (.15, -.02, .84), .014, .008, n=5, st=St('paint', '#dcd7c8'))
        p.box((-.24, .08, .735), (.10, .07, .025), St('paint', '#d9a83a'))
    elif lod == 1:
        p.box((0, 0, .735), (.3, .3, .07), St('paint', '#8a7a68'), skip='B')
    return p


book.put('chairs_table', *(chairs(i) for i in range(3)), reach=.8)


# ------------------------------------------------------------------------------------------------ tarpaulin stall

def tarp(p, x0, x1, ys, zs, st, n, sag, seed=0):
    g = np.random.default_rng(seed)
    xs = np.linspace(x0, x1, n + 1)
    off = g.uniform(-.02, .02, (len(ys), n + 1))
    rows = [[(x, y, z - sag * np.sin(np.pi * i / n) - .03 * np.sin(x * 4 + y * 3) + off[j][i]) for i, x in enumerate(xs)] for j, (y, z) in enumerate(zip(ys, zs))]
    p.grid(rows, st)
    p.grid([[(a, b, c - .012) for a, b, c in r] for r in rows], st.but(tint=st.tint * .62), flip=True)
    return rows


def stall(lod):
    """A trader's place on the verge: tarpaulins on bamboo, a counter of planks, crates, a cool box, a board with a name."""
    p = Part()
    cane = St('bamboo', srgb('#cbb98c'), smooth=70, scale=.5)
    plank = St('plank', (.95, .88, .80), rot=True)
    n = (7, 4, 3)[lod]
    W = 1.75
    for x, y, h in ((-W, -1.15, 2.12), (W, -1.2, 2.06), (-W, 1.2, 2.56), (W, 1.2, 2.50)):
        p.cyl((x * 1.02, y * 1.03, -.25), (x, y, h + .08), .035, .028, n=n, st=cane, caps='1')
    if lod < 2:
        p.cyl((-W - .2, -1.17, 2.13), (W + .2, -1.18, 2.07), .028, .024, n=n, st=cane, caps='01')
        p.cyl((-W - .2, 1.2, 2.57), (W + .2, 1.2, 2.51), .028, .024, n=n, st=cane, caps='01')
    blue, stripe = St('cloth', srgb('#3f86b8'), smooth=70), St('cloth', srgb('#c9682f'), smooth=70)
    m = (8, 4, 2)[lod]
    ys, zs = ((-1.55, -.6, .4, 1.35), (2.03, 2.27, 2.43, 2.62)) if lod < 2 else ((-1.55, 1.35), (2.03, 2.62))
    tarp(p, -2.1, 1.0, ys, zs, blue, m, .10, 1)
    tarp(p, .72, 2.15, ys, [z + .035 for z in zs], stripe, max(1, m // 2), .06, 2)
    if lod < 2:                                          # a windbreak at the back, brown sacking
        rows = [[(x, 1.24 + .03 * np.sin(x * 5 + z), z) for x in np.linspace(-W, W, m + 1)] for z in (.35, 1.4, 2.5)]
        p.grid(rows, St('weave', (.75, .68, .52), smooth=70))
        p.grid([[(a, b + .01, c) for a, b, c in r] for r in rows], St('weave', (.5, .45, .35), smooth=70), flip=True)
    else:
        p.add([(-W, 1.24, .35), (W, 1.24, .35), (W, 1.24, 2.5), (-W, 1.24, 2.5)], St('weave', (.75, .68, .52)))
        p.add([(W, 1.25, .35), (-W, 1.25, .35), (-W, 1.25, 2.5), (W, 1.25, 2.5)], St('weave', (.5, .45, .35)))
    # Counter with goods, a shelf behind.
    p.box((-.45, -.25, .70), (2.2, .72, .045), plank)
    for x in (-1.45, .55):
        p.box((x, -.25, 0), (.06, .62, .70), plank.but(rot=False), skip='TB')
    printed(p, 'goods', [(-1.5, -.58, .12), (.6, -.58, .12), (.6, -.58, .68), (-1.5, -.58, .68)])
    if lod < 2:
        p.box((-.45, -.565, .10), (2.1, .03, .60), plank, skip='S')
    printed(p, 'goods', [(-1.6, 1.02, 1.0), (1.5, 1.02, 1.0), (1.5, 1.02, 1.86), (-1.6, 1.02, 1.86)])
    p.box((0, 1.12, .95), (3.2, .18, .05), plank)
    # Name of the place on the front edge.
    q = [(-1.5, -1.62, 2.02), (.74, -1.62, 2.0), (.74, -1.60, 2.52), (-1.5, -1.60, 2.54)]
    printed(p, 'board=stall', q)
    p.add([(a, b + .02, c) for a, b, c in q][::-1], plank)
    p.rbox((1.25, -.35, 0), (.70, .48, .50), St('paint', '#d8d5ca'), r=.04 if lod == 0 else .02, skip='B')
    p.rbox((1.25, -.35, .50), (.74, .52, .08), St('paint', '#c23424'), r=.03 if lod == 0 else .015)
    if lod < 2:
        g = np.random.default_rng(11)
        for i, (x, y, z, c, k) in enumerate(((-1.2, -.3, .745, '#d98a2b', 9), (-.72, -.28, .745, '#7d9b46', 9), (-.22, -.3, .745, '#c8412f', 9), (.25, -.25, .745, '#e4c04a', 7))):
            p.frustum((x, y, z), (.34, .30), (.40, .36), .09, St('weave', (.9, .75, .5)), skip='B')
            for j in range(k if lod == 0 else 0):        # fruit in baskets
                a = j * 2.4
                rr = .035 * math.sqrt(j) + .01
                p.lathe([(.0, 0), (.045, .015), (.052, .045), (.03, .08), (.0, .085)], 6, St('paint', srgb(c) * g.uniform(.8, 1.1), smooth=70), (x + rr * math.cos(a) * 1.2, y + rr * math.sin(a), z + .07 + .025 * (k - j) / k))
            if lod == 1:
                p.frustum((x, y, z + .08), (.34, .30), (.16, .14), .08, St('paint', c), skip='B')
    if lod == 0:
        for i, x in enumerate(np.linspace(-1.5, 1.6, 9)):   # bags of crisps and ears of corn on strings
            l = g.uniform(.22, .42)
            p.box((x, -1.12, 2.05 - l), (.13, .04, l * .8), St('paint', ('#d8552f', '#e9b63b', '#4d8f4a', '#d9d2c2', '#3f73ad')[i % 5]))
            p.box((x, -1.12, 2.05 - l * .2), (.008, .008, l * .2), cane)
        for x, y, c, t in ((-.9, -1.0, '#c8321f', 10), (.1, -1.1, '#2f62a8', 35), (1.75, -.95, '#c8321f', 60)):
            stool(p, x, y, 0, c, t)
        p.box((-1.2, .75, 0), (.5, .36, .30), St('paint', '#c23a24')); p.box((-1.15, .76, .31), (.5, .36, .28), St('paint', '#3a7a4a')); p.box((-.55, .72, 0), (.44, .34, .30), plank)
        for x, y, z in ((-2.05, -1.9, 0), (2.1, -1.95, 0)):
            sx = -1 if x < 0 else 1
            p.cyl((x, y, z), (sx * W, -1.17, 2.13), .006, n=3, st=BLACK)
    return p


book.put('stall_tarp', *(stall(i) for i in range(3)), reach=1.8, extras={'lamps': [lamp(-.8, -.5, 2.0, 'tube', .8), lamp(1.3, .3, 2.05, 'warm', .7)]})
book.save()
