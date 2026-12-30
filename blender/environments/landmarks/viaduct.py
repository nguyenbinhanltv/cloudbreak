"""
The stone railway viaduct: arch bays, piers, solid ends, tunnel portal.
  tools/heavy.sh blender -b -t 3 --factory-startup --python blender/environments/landmarks/viaduct.py
The track runs along X; z = 0 is the top of the rails. The game sets the bays along the curve and lets the piers down to the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403

book = Book('viaduct')
L, WID = 17.0, 4.7                                         # pitch of the arches, width between the faces
R, CROWN = 6.9, -2.0                                       # arch radius, underside of the crown
SPRING = CROWN - R
WALL = St('masonry', (.72, .76, .75), moss=.20)
RING = St('dressed', (.80, .79, .74), moss=.10)
SLAB = St('concrete', (.98, .96, .92), moss=.22)
RUST = St('steel', (.42, .27, .19))
BED = St('track', (1, 1, 1))


def stain(p, seed, base=0.0):
    """Rain runs black below the deck, lime white out of the joints of the arches, moss in the shade."""
    def tone(q):
        u = q[:, 0] + q[:, 1] * .7
        col = fbm(np.stack([u * 1.0, u * 0, q[:, 2] * .10], 1), 2.3, seed, 3)
        run = ramp(.50, .78, col) * ramp(-14, -1.5, q[:, 2])
        lime = ramp(.62, .82, fbm(np.stack([u * 1.4, u * 0 + 9, q[:, 2] * .12], 1), 1.7, seed + 3, 2)) * ramp(-1.2, -3.0, q[:, 2])
        k = 1.12 - .52 * run + .62 * lime
        return np.stack([k, k * (1 - .02 * run), k * (1 - .06 * lime)], 1)
    for f in p.f:
        if f.surf in ('masonry', 'dressed'):
            f.tint = f.tint * tone(f.p)
    p.wear(lambda q, f: (.55 * ramp(.48, .82, fbm(q, 4.0, seed + 9)) - .06) if f.surf in ('masonry', 'dressed', 'concrete') else np.zeros(len(q)))
    return p


def deck(p, x0, x1, lod):
    """Ballast, sleepers and rails, the thin projecting slab and its railing."""
    w = WID / 2
    n = 3 if lod == 0 else 1
    xs = np.linspace(x0, x1, n + 1)
    for a, b in zip(xs[:-1], xs[1:]):
        # u of the track picture runs across the line, v along it.
        p.add([(a, -w + .06, -.24), (b, -w + .06, -.24), (b, w - .06, -.24), (a, w - .06, -.24)], BED,
              uv=[(2.4 - w, a), (2.4 - w, b), (2.4 + w, b), (2.4 + w, a)])
    m, ln = (x0 + x1) / 2, x1 - x0
    for s in (-1, 1):
        p.box((m, s * (w + .12), -.52), (ln, .62, .20), SLAB, skip='EW')                      # slab edge
        p.box((m, s * (w + .02), -.32), (ln, .22, .16), SLAB, skip='EWB')                     # kerb that holds the ballast
        p.box((m, s * (w + .03), -.78), (ln, .30, .26), RING, skip='EWT')                     # string course below it
        p.box((m, s * .535, -.24), (ln, .07 if lod == 0 else .10, .24), St('steel', (.62, .52, .46)), skip='EWB')
        if lod == 0:
            p.box((m, s * .33, -.24), (ln, .06, .22), RUST, skip='EWB')                       # guard rail
            for x in np.arange(x0 + .95, x1, 1.9):
                p.sweep([(x, s * (w + .34), -.5), (x, s * (w + .40), .82)], [(.028, -.028), (.028, .028), (-.028, .028), (-.028, -.028)], RUST, up=np.array([0, 1., 0]))
            for z, y in ((.35, .378), (.80, .399)):
                p.box((m, s * (w + y), z), (ln, .035, .045), RUST, skip='EW')
        elif lod == 1:
            q = [(x0, s * (w + .39), .72), (x1, s * (w + .39), .72), (x1, s * (w + .39), .82), (x0, s * (w + .39), .82)]
            p.add(q, RUST); p.add(q[::-1], RUST)


def bay(lod=0, seed=1):
    p = Part()
    n = 20 if lod == 0 else 12 if lod == 1 else 7
    h, w = L / 2, WID / 2
    a = np.linspace(np.pi, 0, n + 1)
    arc = np.stack([R * np.cos(a), SPRING + R * np.sin(a)], 1)
    ztop = -.72
    for s in (-1, 1):
        y = s * w
        out = [(-h, SPRING), (-R, SPRING)] + [tuple(q) for q in arc[1:-1]] + [(R, SPRING), (h, SPRING), (h, ztop), (-h, ztop)]
        pts = [(x if s < 0 else -x, y, z) for x, z in out]
        p.poly(pts, WALL)
        # Arch ring of cut stones, slightly proud.
        r1, o = R + .72, .09
        for i in range(n):
            q = [(R * np.cos(a[i]), SPRING + R * np.sin(a[i])), (R * np.cos(a[i + 1]), SPRING + R * np.sin(a[i + 1])),
                 (r1 * np.cos(a[i + 1]), SPRING + r1 * np.sin(a[i + 1])), (r1 * np.cos(a[i]), SPRING + r1 * np.sin(a[i]))]
            u0, u1 = (np.pi - a[i]) * R, (np.pi - a[i + 1]) * R
            uv = np.array([(u0, 0), (u1, 0), (u1, .6), (u0, .6)])
            f = np.array([(x, y + s * o, z) for x, z in q])
            p.add(f if s < 0 else f[::-1], RING, uv=uv if s < 0 else uv[::-1])
            e = np.array([(q[3][0], y + s * o, q[3][1]), (q[2][0], y + s * o, q[2][1]), (q[2][0], y, q[2][1]), (q[3][0], y, q[3][1])])
            if lod < 2:
                p.add(e if s < 0 else e[::-1], RING.but(smooth=50))
        # Pilaster strips over the piers.
        if lod < 2:
            for x0, x1 in ((-h, -h + .62), (h - .62, h)):
                p.box(((x0 + x1) / 2, y + s * .06, SPRING), (x1 - x0, .22, ztop - SPRING), WALL, skip='TB')
    # Soffit.
    rows = [[(R * np.cos(t), y, SPRING + R * np.sin(t)) for y in (np.linspace(-w - .09, w + .09, 3 if lod == 0 else 2))] for t in a]
    uv = [[(y, (np.pi - t) * R) for y in np.linspace(-w - .09, w + .09, 3 if lod == 0 else 2)] for t in a]
    p.grid(rows, St('masonry', (.70, .73, .71), moss=.2, smooth=40), uv=np.array(uv), flip=True)
    deck(p, -h, h, lod)
    if lod == 0:
        p.cut(0, [-6, -4, -2, 0, 2, 4, 6], keep=lambda f: f.surf == 'masonry').cut(2, [-6.6, -4.3, -2.4], keep=lambda f: f.surf == 'masonry')
    elif lod == 1:
        p.cut(0, [-5, 0, 5], keep=lambda f: f.surf == 'masonry')
    stain(p, seed)
    if lod == 0:
        r = np.random.default_rng(seed)
        for s in (-1, 1):
            for x in r.uniform(-h + 1, h - 1, 2):
                sprig(p, 'vine', (x, s * (w + .40), -.35), r.uniform(1.8, 3.4), cards=1, hang=True)
    return p


def shaft(lod=0, deep=33.0):
    """One tall battered pier with half-round ends; its foot disappears in the ground wherever that is."""
    p = Part()
    m = 6 if lod == 0 else 4 if lod == 1 else 2
    t0, w0 = L - 2 * R, WID                                # thickness and width at the springing
    bat = .034

    def ring(z, grow=0.0):
        k = (SPRING - z) * bat + grow
        t, w = t0 / 2 + k, w0 / 2 + k * .8
        an = np.linspace(0, np.pi, m + 1)
        r = t
        top = [(r * np.cos(a), w + r * .55 * np.sin(a), z) for a in an]
        return np.array(top + [(-x, -y, z) for x, y, _ in top])

    zs = [SPRING - .62 - (deep - .62) * q for q in (np.linspace(0, 1, 8) if lod == 0 else np.linspace(0, 1, 4) if lod == 1 else (0, 1))]
    st = WALL.but(smooth=35)

    def band(z0, z1, g0, g1, s):
        a, b = ring(z0, g0), ring(z1, g1)
        per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([a, a[:1]]), axis=0), axis=1))])
        k = len(a)
        for j in range(k):
            i = (j + 1) % k
            p.add([a[j], a[i], b[i], b[j]], s, uv=[(per[j], z0), (per[j + 1], z0), (per[j + 1], z1), (per[j], z1)])

    for hi, lo in zip(zs[:-1], zs[1:]):
        band(lo, hi, 0, 0, st)
    # Moulded ring at the springing.
    ri = RING.but(smooth=30)
    if lod < 2:
        for z0, z1, g0, g1 in ((-.62, -.44, 0, .24), (-.44, -.16, .24, .24), (-.16, 0, .24, .06)):
            band(SPRING + z0, SPRING + z1, g0, g1, ri)
        p.poly(ring(SPRING, .06), ri)
    else:
        band(SPRING - .62, SPRING, .2, .2, ri)
    stain(p, 21)
    return p


def foot(lod=0):
    """Broader block of rough stone round the foot, set by the game at ground level. Scaled to the pier."""
    p = Part()
    st = St('fieldstone', (.85, .86, .82), moss=.45)
    p.frustum((0, 0, -4), (L - 2 * R + 3.0, WID + 5.0), (L - 2 * R + 1.5, WID + 3.4), 5.1, st, skip='B')
    p.box((0, 0, 1.1), (L - 2 * R + 1.7, WID + 3.6, .22), RING.but(moss=.5), skip='B')
    if lod == 0:
        p.refine(2.0)
    p.wear(lambda q, f: .4 * ramp(.45, .8, fbm(q, 2.2, 3)))
    return p


def solid(lod=0, seed=5, ln=8.5):
    """Where the ground is close: the same deck on leaning retaining walls."""
    p = Part()
    w, h = WID / 2, ln / 2
    for s in (-1, 1):
        z = -15.0
        q = [(-h, s * (w + (-z) * .09), z), (h, s * (w + (-z) * .09), z), (h, s * w, -.72), (-h, s * w, -.72)]
        p.add(q if s < 0 else [q[1], q[0], q[3], q[2]], WALL)
        if lod == 0:
            for x in (-h / 2, h / 2):                       # weep holes
                p.box((x, s * (w + .28), -2.9), (.24, .22, .3), St('concrete', (.05, .05, .05)))
    for x, s in ((-h, -1), (h, 1)):
        q = [(x, -w - 15 * .09, -15), (x, w + 15 * .09, -15), (x, w, -.72), (x, -w, -.72)]
        p.add(q if s > 0 else q[::-1], WALL)
    deck(p, -h, h, lod)
    if lod == 0:
        p.cut(0, [-2.6, 0, 2.6], keep=lambda f: f.surf == 'masonry').cut(2, [-8, -4.5, -2.4], keep=lambda f: f.surf == 'masonry')
    stain(p, seed)
    return p


def portal(lod=0):
    """Tunnel mouth. The track enters towards +X; the face of the wall is at x = 0."""
    p = Part()
    n = 16 if lod == 0 else 8
    r, sp, top = 2.35, 3.0, 7.4                            # half width, springing above the rails, top of the wall
    w = 5.6
    st = St('dressed', (.86, .83, .76), moss=.32)
    a = np.linspace(0, np.pi, n + 1)
    arc = [(r * np.cos(t), sp + r * np.sin(t)) for t in a]
    out = [(w, -1.2), (w, top), (-w, top), (-w, -1.2), (-r, -1.2)] + [(q[0], q[1]) for q in arc[::-1]] + [(r, -1.2)]
    # Seen from -X: +Y lies to the left.
    p.poly([(0, y, z) for y, z in out[::-1]], st)
    for i in range(n):
        q = [(r * np.cos(a[i]), sp + r * np.sin(a[i])), (r * np.cos(a[i + 1]), sp + r * np.sin(a[i + 1]))]
        k = (r + .62) / r
        o = [(q[1][0] * k, sp + (q[1][1] - sp) * k), (q[0][0] * k, sp + (q[0][1] - sp) * k)]
        u = r * a[i], r * a[i + 1]
        p.add([(-.12, *o[0]), (-.12, *o[1]), (-.12, *q[0]), (-.12, *q[1])], RING, uv=[(u[1], .6), (u[0], .6), (u[0], 0), (u[1], 0)])
        p.add([(0, *o[0]), (0, *o[1]), (-.12, *o[1]), (-.12, *o[0])], RING.but(smooth=40))
        p.add([(.0, *q[0]), (.0, *q[1]), (-.12, *q[1]), (-.12, *q[0])], RING.but(smooth=40))
    for y in (-r - .31, r + .31):
        p.box((-.06, y, -1.2), (.12, .62, sp + 1.2), RING, skip='BE')
    # Coping and a date stone.
    p.box((.18, 0, top), (.9, 2 * w + .3, .34), RING.but(moss=.5))
    p.box((.0, 0, top - .34), (.34, 2 * w, .34), RING, skip='T')
    p.box((-.05, 0, sp + r + .92), (.12, 1.7, .6), St('render', srgb('#c9c2b2')))
    # Short vault that fades into the dark.
    pro = [(r, -1.2)] + arc + [(-r, -1.2)]
    xs = (0, 1.6, 3.4, 5.6)
    ton = (.55, .22, .07, .012)
    for i in range(len(pro) - 1):
        for j in range(3):
            q = [(xs[j], *pro[i + 1]), (xs[j + 1], *pro[i + 1]), (xs[j + 1], *pro[i]), (xs[j], *pro[i])]
            t = [np.ones(3) * ton[j], np.ones(3) * ton[j + 1], np.ones(3) * ton[j + 1], np.ones(3) * ton[j]]
            p.add(q[::-1], St('masonry', smooth=40), tint=t[::-1])
    p.poly([(5.6, y, z) for y, z in ([(-r, -1.2), (r, -1.2)] + arc)[::-1]], St('concrete', (.004, .004, .004)))
    # Wing walls, stepping down and leaning away.
    for s in (-1, 1):
        for k in range(3):
            y0, y1 = s * (w - .02 + k * 2.6), s * (w + 2.6 + k * 2.6)
            z = top - .5 - 1.5 * (k + 1)
            x0, x1 = -.0 - k * 1.05, -.0 - (k + 1) * 1.05
            q = [(x0, y0, -6), (x1, y1, -6), (x1, y1, z), (x0, y0, z)]
            p.add(q if s < 0 else q[::-1], WALL.but(moss=.34))
            p.add([(x0, y0, z), (x1, y1, z), (x1 + .8, y1, z), (x0 + .8, y0, z)][:: -1 if s > 0 else 1], RING.but(moss=.5))
            e = [(x1, y1, z - 1.5 if k < 2 else -6), (x1 + .8, y1, z - 1.5 if k < 2 else -6), (x1 + .8, y1, z), (x1, y1, z)]
            p.add(e if s < 0 else e[::-1], WALL)
            if k == 0:
                e = [(0, y0, z), (.8, y0, z), (.8, y0, top), (0, y0, top)]
                p.add(e if s < 0 else e[::-1], WALL)
    if lod == 0:
        p.cut(1, [-4, -2.4, 0, 2.4, 4], keep=lambda f: f.surf in ('dressed', 'masonry')).cut(2, [.8, 3.0, 5.4], keep=lambda f: f.surf in ('dressed', 'masonry'))
    p.wear(lambda q, f: .5 * ramp(.45, .8, fbm(q, 2.6, 13)) + .2 * ramp(2, -1, q[:, 2]))
    if lod == 0:
        for y, k in ((-4.6, 2.6), (-2.2, 1.8), (.6, 2.2), (3.0, 1.7), (5.0, 2.9)):
            sprig(p, 'vine', (-.40, y, top + .2), k, turn=90, cards=1, hang=True)
        for y, k in ((-5.4, 1.4), (-3.2, 1.1), (1.7, 1.2), (4.2, 1.5)):
            sprig(p, ('fern', 'shrub')[int(k * 10) % 2], (.3, y, top + .3), k, turn=y * 50)
    return p


book.put('bay_a', bay(0, 1), bay(1, 1), bay(2, 1), rays=36, reach=4.0, ground=None)
book.put('bay_b', bay(0, 7), bay(1, 7), bay(2, 7), rays=36, reach=4.0, ground=None)
book.put('pier', shaft(), shaft(1), shaft(2), rays=24, reach=3.0, ground=None)
book.put('pier_foot', foot(), foot(1), rays=24, reach=3.0)
book.put('bay_solid', solid(), solid(1), rays=30, reach=3.0, ground=None)
book.put('portal', portal(), portal(1), rays=36, reach=3.0, ground=-.6)
book.save()
