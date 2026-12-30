"""
Poles for villages: concrete pole of the coast with its many cables, wooden pole of the highlands, old street lamp.
  blender/environments/landmarks/build.sh poles.py
Origin on the ground, the line runs along Y, lamps reach out towards -X: over the road for a pole on the right.
`wires` are the points where wires hang, in the order of `groups` (how many, sag per square metre of span, thickness).
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

book = Book('poles', named=True)
CAST = St('concrete', (1.0, .97, .90), smooth=0)
BLACK = St('paint', '#17181a', smooth=60)
GREY = St('paint', '#9b9d98')
RUST = St('steel', srgb('#8a5a3c'))


def wires_of(points):
    return [[x, z, -y] for x, y, z in points]


def coil(p, c, r, loops, lod, turn=0):
    """Spare cable wound up and hung on the pole, as everywhere in the country."""
    n = (12, 7)[lod]
    g = np.random.default_rng(int(abs(c[2]) * 100))
    for k in range(loops):
        rr, dx, dz, off = r * g.uniform(.82, 1.08), g.uniform(-.03, .03), g.uniform(-.05, .02), k * .022
        an = np.linspace(0, 2 * np.pi, n + 1)
        a = np.stack([rr * np.cos(an) + dx, np.full(n + 1, -off), rr * 1.18 * np.sin(an) + dz], 1)
        q = Part().sweep(a, [(.013, -.011), (0, .013), (-.013, -.011)] if lod == 0 else [(.02, -.02), (0, .02), (-.02, -.02)], BLACK, up=np.array([0, 1., 0]))
        p += q.turn(turn).move(*c)


def coast(kind, lod):
    """Square pole with openings, 8.4 m: four bare wires on spools, one thick bundle, and a crowd of telephone cables."""
    p = Part()
    h = 8.4
    wide = lambda z: .30 - .13 * max(z, 0) / h
    deep = lambda z: .24 - .09 * max(z, 0) / h
    if lod == 0:
        lv = [-.6, .9] + list(np.arange(1.45, h - .4, .62)) + [h]
        for z0, z1 in zip(lv[:-1], lv[1:]):
            for s in (-1, 1):
                a, b = wide(z0), wide(z1)
                q = Part().frustum((0, 0, z0), (a * .27, deep(z0)), (b * .27, deep(z1)), z1 - z0, CAST.but(moss=.35 if z0 < 0 else .06), skip='B' if z1 == h else 'BT', shift=(0, 0))
                p += q.map(lambda v, s=s, a=a, b=b, z0=z0, z1=z1: v + np.stack([s * .365 * (a + (b - a) * (v[:, 2] - z0) / (z1 - z0)), 0 * v[:, 0], 0 * v[:, 0]], 1))
            solid = z0 < 0
            t = (z1 - z0) if solid else .17
            p.box((0, 0, z0), (wide(z0) * .5, deep(z0) * .62, t), CAST.but(tint=CAST.tint * .82, moss=.35 if solid else .05), skip='EW' + ('B' if solid else ''))
    else:
        p.frustum((0, 0, -.4), (wide(0), deep(0)), (wide(h), deep(h)), h + .4, CAST.but(tint=CAST.tint * .86, moss=.05), skip='B')
    pts = []
    y = -deep(h) / 2 - .10
    # Upright rack with four white spools.
    p.box((0, y + .05, h - 1.02), (.06, .05, .98), ZINC, skip='B')
    for i in range(4):
        z = h - .18 - i * .235
        if lod < 2:
            p.cyl((-.055, y - .02, z), (.055, y - .02, z), .042, n=8 if lod == 0 else 4, st=St('paint', '#e6e2d6', smooth=60), caps='01')
        if lod == 0:
            p.box((0, y - .01, z - .055), (.03, .10, .012), ZINC); p.box((0, y - .01, z + .045), (.03, .10, .012), ZINC)
        pts.append((.0, y - .02, z))
    zb = h - 1.55
    if lod < 2:
        p.box((0, -deep(zb) / 2 - .07, zb - .03), (.05, .16, .06), ZINC)
    pts.append((.0, -deep(zb) / 2 - .13, zb))
    zt = 5.75                                            # telephone, television, internet: every company brought its own
    arm = [(-.30, zt), (-.12, zt - .02), (.10, zt + .01), (.28, zt - .03), (-.22, zt - .34), (.16, zt - .36)]
    if lod < 2:
        p.box((0, -deep(zt) / 2 - .04, zt), (.72, .05, .06), RUST)
        p.box((0, -deep(zt) / 2 - .04, zt - .36), (.52, .05, .05), RUST)
    pts += [(x, -deep(zt) / 2 - .08, z) for x, z in arm]
    if lod < 2:
        coil(p, (-.17, -.20, zt - .62), .24, 5 if lod == 0 else 2, lod)
        coil(p, (.20, -.19, zt - .92), .19, 4 if lod == 0 else 1, lod, 14)
        for x, w, zz in ((.02, .18, zt - .55), (-.09, .12, zt - .22)):          # closures
            p.cyl((x, -.24, zz), (x + .02, -.25, zz - w * 2.2), .05, n=8 if lod == 0 else 4, st=BLACK, caps='01')
    # Meters in plastic boxes with their cables, and the numbers of the pole in red.
    boxes = ((-.11, 2.75), (.13, 2.78), (-.12, 2.32), (.12, 2.30)) if kind != 'lamp' else ((-.02, 2.5),)
    for x, z in (boxes if lod < 2 else ()):
        p.rbox((x, -.24, z), (.20, .15, .36), GREY, r=.02) if lod == 0 else p.box((x, -.24, z), (.20, .15, .36), GREY, skip='N')
        if lod == 0:
            p.box((x, -.318, z + .16), (.13, .006, .13), St('mirror', (.30, .33, .33)))
            p.sweep([(x, -.22, z + .36), (x * .7, -.19, z + .7), (x * .5, -.17, 5.0)], [(.012, -.012), (.012, .012), (-.012, .012), (-.012, -.012)], BLACK)
    if lod == 0:
        p.box((.0, -deep(1.6) / 2 - .012, 1.45), (.17, .008, .26), St('paint', '#d9d4c4'))
        p.box((.0, -deep(1.6) / 2 - .018, 1.60), (.12, .004, .035), St('paint', '#b0301e'))
        p.box((.0, -deep(1.6) / 2 - .018, 1.50), (.09, .004, .05), St('paint', '#b0301e'))
        for x, z, w in ((.155, 1.1, 12), (-.15, 1.75, -9)):                      # what is left of old posters
            q = Part().box((0, 0, 0), (.004, .15, .21), St('paint', ('#c9c2ae', '#93a7ad')[int(z > 1.5)]))
            p += q.tilt('x', w).move(x, 0, z)
        p.frustum((0, 0, -.25), (.62, .56), (.5, .44), .30, CONC.but(moss=.5), skip='B')
    if kind == 'b':                                      # loudspeakers of the commune, a cable box
        for s in (-1, 1):
            a = np.array([s * .16, -.05, 7.0])
            d = np.array([s * .85, -.52, -.10]); d /= np.linalg.norm(d)
            if lod < 2:
                p.cyl(a, a + d * .18, .06, n=8 if lod == 0 else 4, st=GREY, caps='0')
                p.cyl(a + d * .18, a + d * .48, .07, .23, n=14 if lod == 0 else 6, st=GREY)
            o = a + d * .48
            i = Part().cyl(o, a + d * .20, .225, .05, n=14 if lod == 0 else 5, st=St('paint', '#5a5c59', smooth=60))
            for f in i.f:
                f.p, f.uv, f.tint, f.mix, f.moss = f.p[::-1], f.uv[::-1], f.tint[::-1], f.mix[::-1], f.moss[::-1]
            p += Part().cyl(o, a + d * .30, .225, .05, n=14 if lod == 0 else 5, st=St('paint', '#5a5c59', smooth=60))
            p += i if lod < 2 else Part()
        if lod < 2:
            p.box((0, -.22, 4.1), (.38, .20, .5), St('paint', '#8f9c94'))
            p.cyl((-.30, -.02, 7.0), (.30, -.02, 7.0), .02, n=4, st=RUST)
    if kind == 'lamp':
        lamp_head(p, h - 1.75, 1.8, .06, lod, up=.55)
    if lod == 0:
        p.shade(lambda q: 1 - .30 * ramp(.45, .8, fbm(q * (3, 3, .4), 1.0, 4)))
    return p, pts


def lamp_head(p, z, reach, x0, lod, up=.5):
    """Curved arm towards -X with an old enamelled hood."""
    n = (7, 4, 2)[lod]
    a = [(-x0 - reach * t, 0, z + up * np.sin(t * np.pi / 2) ** .8 if t else z) for t in np.linspace(0, 1, n)]
    for q0, q1 in zip(a[:-1], a[1:]):
        p.cyl(q0, q1, .028, n=(8, 4, 3)[lod], st=RUST)
    x, _, zz = a[-1]
    s = St('paint', '#7f8f86', smooth=40)
    if lod == 0:
        q = Part().lathe([(.05, .10), (.07, .06), (.20, -.02), (.215, -.05)][::-1], 14, s, (0, 0, 0))
        q.lathe([(.07, .05), (.205, -.05)], 14, St('paint', '#d8d5c8', smooth=40), (0, 0, 0))
        q.lathe([(.0, -.17), (.06, -.15), (.085, -.08), (.05, .0)], 10, St('mirror', (1.1, 1.0, .82), smooth=70), (0, 0, 0))
        q.box((0, 0, .08), (.13, .10, .09), s)
        p += q.size(1.25, 1, 1).tilt('y', -8).move(x - .12, 0, zz)
    else:
        p.frustum((x - .12, 0, zz - .06), (.48, .36), (.16, .14), .15, s)
        p.box((x - .12, 0, zz - .15), (.17, .15, .10), St('mirror', (1.1, 1.0, .82)), skip='T')
    return x - .12, zz - .1


GROUPS = [{'count': 4, 'sag': .00050, 'widths': [.014]}, {'count': 1, 'sag': .00062, 'widths': [.05]}, {'count': 6, 'sag': .00092, 'widths': [.032, .018, .026, .016, .036, .02]}]
for k in ('a', 'b', 'lamp'):
    parts = [coast(k, i) for i in range(3)]
    book.put(f'pole_coast_{k}', *(a for a, _ in parts), rays=28, extras={'wires': wires_of(parts[0][1]), 'groups': GROUPS, 'lamps': [lamp(-1.98, 0, 7.05, 'sodium', 1.5)] if k == 'lamp' else []})


# ------------------------------------------------------------------------------------------------ highlands

def wooden(kind, lod):
    """A trunk from the forest, 7 m, never quite straight: a timber arm with two insulators, a telephone wire below."""
    p = Part()
    h = 7.0
    n = (9, 5, 3)[lod]
    g = np.random.default_rng(ord(kind))
    bend = g.uniform(-.10, .10, 2)
    axis = lambda z: np.array([bend[0] * np.sin(max(z, 0) / h * 2.6), bend[1] * np.sin(max(z, 0) / h * 2.0), z])
    lv = ([-.5, .35, 1.4, 2.9, 4.3, 5.7, h], [-.4, 2.2, 4.6, h], [-.3, h])[lod]
    st = St('wood', srgb('#8f8577'), rot=True, smooth=70)
    for z0, z1 in zip(lv[:-1], lv[1:]):
        r = lambda z: .125 - .045 * max(z, 0) / h
        p.cyl(axis(z0), axis(z1), r(z0), r(z1), n=n, st=st.but(moss=.4 if z0 < 0 else .12 if z0 < 1.5 else 0), caps='1' if z1 == h else '')
    x, y, _ = axis(h - .4)
    arm = St('wood', srgb('#7a6b58'))
    p.box((x, y - .13, h - .5), (1.35, .10, .12), arm)
    pts = []
    for s in (-1, 1):
        if lod < 2:
            insulator(p, (x + s * .56, y - .13, h - .39), lod)
        if lod == 0:
            bar(p, (x + s * .46, y - .15, h - .42), (x + s * .06, y - .10, h - .95), .035, arm)
        pts.append((x + s * .56, y - .13, h - .2))
    x1, y1, _ = axis(5.4)
    if lod == 0:
        p.cyl((x1, y1 - .10, 5.4), (x1, y1 - .20, 5.43), .012, n=4, st=ZINC)
        for zz in (h - .43, 5.4):
            xx, yy, _ = axis(zz)
            p.cyl((xx, yy, zz - .02), (xx, yy, zz + .02), .105, n=9, st=ZINC)
        p.frustum((0, 0, -.25), (.8, .75), (.5, .45), .34, St('fieldstone', moss=.5), skip='B')
        g2 = np.random.default_rng(3)
        for i in range(5):                               # stones wedged in round the foot
            an = i * 1.3 + ord(kind)
            q = Part().lathe([(.0, 0), (.13, .02), (.12, .11), (.0, .16)], 6, St('masonry', (.85, .83, .8), moss=.35, smooth=30))
            p += q.size(1, g2.uniform(.7, 1.1), 1).turn(an * 50).move(.27 * np.cos(an), .25 * np.sin(an), .02)
        for x, y, k in ((.36, -.2, .5), (-.4, .1, .42)):
            sprig(p, 'grass', (x, y, 0), k, turn=x * 90)
    pts.append((x1, y1 - .20, 5.43))
    if kind == 'b':                                      # a strut where the ground is soft
        p.cyl((.0, 1.9, -.3), axis(4.9) + (0, .06, 0), .085, .065, n=max(3, n - 2), st=st)
    if kind == 'c':                                      # the end of the line: a stay, a lamp under a tin shade
        p.cyl(axis(h - .8), (0, 2.8, -.1), .012, n=4 if lod == 0 else 3, st=ZINC)
        a = axis(5.0)
        q0, q1 = a + (-.08, 0, 0), a + (-1.15, 0, .38)
        p.cyl(q0, q1, .022, n=(6, 4, 3)[lod], st=RUST)
        if lod < 2:
            q = Part().lathe([(.20, -.10), (.05, .04), (.03, .10)], (12, 6)[lod], St('tin', srgb('#8d6a52'), smooth=50))
            q.lathe([(.04, .03), (.19, -.10)], (12, 6)[lod], St('paint', '#d8d5c8', smooth=50))
            q.lathe([(.0, -.13), (.045, -.09), (.03, .0)], 8 if lod == 0 else 4, St('mirror', (1.1, 1.0, .8), smooth=60))
            p += q.move(*(q1 + (-.05, 0, -.06)))
        else:
            p.frustum((q1[0] - .05, q1[1], q1[2] - .16), (.36, .36), (.08, .08), .18, St('tin', srgb('#8d6a52')))
    if lod == 0:
        p.shade(lambda q: 1 - .35 * ramp(.45, .8, fbm(q * (4, 4, .5), .8, 6)))
    return p, pts


THIN = [{'count': 2, 'sag': .00060, 'widths': [.014]}, {'count': 1, 'sag': .00105, 'widths': [.02]}]
for k in 'abc':
    parts = [wooden(k, i) for i in range(3)]
    book.put(f'pole_wood_{k}', *(a for a, _ in parts), rays=28, extras={'wires': wires_of(parts[0][1]), 'groups': THIN, 'lamps': [lamp(-1.2, 0, 5.2, 'warm', 1.1)] if k == 'c' else []})


# ------------------------------------------------------------------------------------------------ street lamp

def street_lamp(lod):
    """Steel tube of the eighties, 6 m, painted more than once, with a hood on a curved arm."""
    p = Part()
    n = (10, 5, 3)[lod]
    old = St('steel+paint', srgb('#76897f'), mix=.55, smooth=60)
    lv = [(-.3, .075), (1.1, .075), (1.12, .055), (3.6, .055), (3.62, .042), (5.6, .042)]
    for (z0, r0), (z1, r1) in zip(lv[:-1], lv[1:]):
        if lod == 2 and z1 - z0 < .1:
            continue
        p.cyl((0, 0, z0), (0, 0, z1), r0, r1, n=n, st=old, caps='1' if z1 == 5.6 else '')
    lamp_head(p, 5.52, 1.75, .02, lod, up=.62)
    if lod == 0:
        p.frustum((0, 0, -.3), (.62, .62), (.5, .5), .42, CONC.but(moss=.5), skip='B')
        for s in (-1, 1):
            for t in (-1, 1):
                p.cyl((s * .16, t * .16, .12), (s * .16, t * .16, .17), .014, n=5, st=RUST, caps='1')
        p.box((0, 0, .12), (.40, .40, .02), RUST)
        p.box((0, -.082, .55), (.10, .02, .30), St('paint', '#5f6e66'))
        bar(p, (-.03, 0, 5.05), (-.75, 0, 5.98), .022, RUST)
    elif lod == 1:
        p.box((0, 0, -.3), (.55, .55, .42), CONC.but(moss=.5), skip='B')
    p.wear(lambda q, f: -.45 * ramp(.42, .62, fbm(q * (2, 2, .8), .6, 12)) - .5 * ramp(.9, .1, q[:, 2]) if '+' in f.surf else np.zeros(len(q)), 'mix')
    p.shade(lambda q: np.stack([1 - .2 * ramp(.5, .7, fbm(q, .5, 8)), 1 - .32 * ramp(.5, .7, fbm(q, .5, 8)), 1 - .42 * ramp(.5, .7, fbm(q, .5, 8))], 1))
    return p


book.put('lamp_old', *(street_lamp(i) for i in range(3)), rays=28, extras={'overRoad': True, 'lamps': [lamp(-1.89, 0, 5.98, 'sodium', 1.5)]})
book.save()
