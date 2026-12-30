"""
The old gate on the saddle: gate house, ramparts and terrace, watch pavilion, two war-time bunkers.
  tools/heavy.sh blender -b -t 3 --factory-startup --python blender/environments/landmarks/fort.py
Origin = middle of the levelled ground (28 x 22 m), z = 0 its height. South (-Y) looks at the arriving driver.
Proportions follow the restored gate of 1826 (low, wide, no upper storey), about a fifth larger.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403

book = Book('gate')
rng = np.random.default_rng(1826)
CHAR = St('render', srgb('#5a5a60'), moss=.24)            # charcoal lime render of every parapet
CHARTOP = CHAR.but(tint=srgb('#6e6e70'), moss=.42)
BRICK = St('brick+plaster', (1, 1, 1))
STONE = St('dressed', (.82, .80, .76), moss=.22)
FIELD = St('fieldstone', (.95, .94, .9), moss=.34)
PAVE = St('paving', srgb('#f1ebdf'), moss=.26)
TIMBER = St('wood', srgb('#57443c'))
W, D, H = 9.4, 7.0, 7.5                                    # gate house to the top of the cornice
R, SPR = 1.95, 3.35                                        # arch radius, height of the springing
Y0 = 3.2                                                   # centre of the gate house on the pad


def weather(p, seed, base=0.0, plaster=0.35):
    """Plaster in patches, more of it high up and under ledges; moss from the ground and on whatever faces the sky."""
    def mix(q, f):
        n = fbm(q, 2.2, seed)
        return ramp(.38, .66, n + .16 * ramp(3.0, 6.5, q[:, 2]) - .08) * plaster * 2.2
    def moss(q, f):
        n = newell(f.p)
        up = n[2] / (np.linalg.norm(n) + 1e-9)
        return .34 * ramp(1.5, 0, q[:, 2] - base) + .16 * max(0.0, up) + .5 * ramp(.5, .85, fbm(q, 3.1, seed + 5)) - .10
    keep = [f for f in p.f if '+' in f.surf]
    sub = Part(); sub.f = keep
    sub.wear(mix, 'mix')
    p.wear(moss)
    return p


# ------------------------------------------------------------------------------------------------ gate house

def arch(n, r=R, z=SPR):
    a = np.linspace(np.pi, 0, n + 1)
    return np.stack([r * np.cos(a), z + r * np.sin(a)], 1)


def merlon(p, x, y, z, w, h, d, face, lod):
    """Stepped battlement, three stairs up each side, with a pale plaque."""
    steps = 3 if lod == 0 else 2
    for k in range(steps):
        ww = w * (1 - .26 * k)
        p.box((x, y, z + h * k / steps), (ww, d, h / steps), CHAR, skip='B', top=CHARTOP)
    if lod == 0:
        s = .34
        yy = y + face * (d / 2 + .012)
        q = [(x - s / 2, yy, z + h * .30), (x + s / 2, yy, z + h * .30), (x + s / 2, yy, z + h * .30 + s), (x - s / 2, yy, z + h * .30 + s)]
        p.add(q if face < 0 else [q[1], q[0], q[3], q[2]], St('render', srgb('#b9b6ae')))


def finial(p, x, y, z, k=1.0, lod=0):
    """Lotus bud on a square post."""
    p.box((x, y, z), (.62 * k, .62 * k, .95 * k), CHAR, skip='B', top=CHARTOP)
    p.box((x, y, z + .95 * k), (.78 * k, .78 * k, .10 * k), CHARTOP)
    prof = [(.20, 0), (.24, .06), (.13, .13), (.25, .27), (.27, .40), (.20, .56), (.08, .70), (.0, .80)]
    p.lathe([(a * k, b * k) for a, b in prof], 12 if lod == 0 else 5, CHAR.but(smooth=60), (x, y, z + 1.05 * k))


def gatehouse(lod=0):
    p = Part()
    n = 18 if lod == 0 else 10 if lod == 1 else 6
    w0, d0 = W, D
    A = arch(n)
    zc = H - .55                                           # underside of the cornice
    pil = 1.45                                             # corner pilasters
    rec = .16                                              # recess of the middle bay
    for face in (-1, 1):
        y = Y0 + face * D / 2
        yr = y - face * rec
        mir = (lambda q: q) if face < 0 else (lambda q: [(-a, b) for a, b in q][::-1])
        put = lambda q, yy, st: p.poly([(a, yy, b) for a, b in mir(q)], st)
        # Middle bay round the arch, up to the frieze.
        zf = 5.62
        bay = W / 2 - pil
        left = [(-bay, .5), (-R, .5), (-R, SPR)] + [tuple(a) for a in A[1:-1]] + [(R, SPR), (R, .5), (bay, .5), (bay, zf), (-bay, zf)]
        put(left, yr, BRICK)
        # Frieze: three sunk plaster panels, the name stone in the middle.
        put([(-bay, zf), (bay, zf), (bay, zc), (-bay, zc)], yr, St('plaster', (.86, .84, .78)))
        for x in (-W / 2 + pil / 2, W / 2 - pil / 2):
            put([(x - pil / 2, .5), (x + pil / 2, .5), (x + pil / 2, zc), (x - pil / 2, zc)], y, BRICK)
            s = np.sign(x) * bay
            q = [(s, yr, .5), (s, y, .5), (s, y, zc), (s, yr, zc)]
            p.add(q if (s < 0) == (face > 0) else q[::-1], BRICK)
        if lod < 2:
            for (a, b), st in (((zf - .16, .12), STONE), ((zf + .02 + 1.05, .10), STONE)):
                p.box((0, yr + face * .04, a), (2 * bay, .10, b), CHAR)
            for x0, x1 in ((-bay + .12, -.98), (.98, bay - .12)):
                for q in ((x0, zf + .14, x1, zf + .20), (x0, zc - .14, x1, zc - .08), (x0, zf + .14, x0 + .06, zc - .08), (x1 - .06, zf + .14, x1, zc - .08)):
                    p.box(((q[0] + q[2]) / 2, yr + face * .03, q[1]), (q[2] - q[0], .08, q[3] - q[1]), St('render', srgb('#a9a294')))
            printed(p, 'inscription', [(face * .86 * s2, yr + face * .112, z2) for s2, z2 in ((1, zf + .15), (-1, zf + .15), (-1, zf + .83), (1, zf + .83))])
            p.box((0, yr + face * .04, zf + .07), (1.94, .10, .84), CHAR.but(tint=srgb('#77736b')))
        # Rings of the arch from the inside out: dark cut stone, bricks on end, a flat course, bricks on end twice.
        rr = [(.0, .22, .075, 'stone'), (.22, .37, .05, 'brick'), (.37, .43, .065, 'flat'), (.43, .72, .035, 'brick')] if lod == 0 else [(.0, .25, .07, 'stone'), (.25, .72, .04, 'brick')]
        for r0, r1, out, kind in rr:
            an = np.linspace(0, np.pi, n + 1)
            st = St('dressed', (.52, .50, .47)) if kind == 'stone' else St('brick', (1.05, 1.0, .95))
            yy = yr + face * out
            pts = lambda r: [(r * np.cos(a), SPR + r * np.sin(a)) for a in an]
            lo, hi = pts(R + r0), pts(R + r1)
            # The legs of the ring run down to the plinth.
            lo, hi = [(R + r0, .5)] + lo + [(-R - r0, .5)], [(R + r1, .5)] + hi + [(-R - r1, .5)]
            run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(hi), axis=0).T))])
            for i in range(len(lo) - 1):
                q = [(lo[i][0], yy, lo[i][1]), (lo[i + 1][0], yy, lo[i + 1][1]), (hi[i + 1][0], yy, hi[i + 1][1]), (hi[i][0], yy, hi[i][1])]
                if kind == 'brick': uv = [(0, run[i]), (0, run[i + 1]), (r1 - r0, run[i + 1]), (r1 - r0, run[i])]
                elif kind == 'flat': uv = [(run[i], 0), (run[i + 1], 0), (run[i + 1], .08), (run[i], .08)]
                else: uv = [(run[i], .02), (run[i + 1], .02), (run[i + 1], .60), (run[i], .60)]
                q, uv = np.array(q), np.array(uv, float)
                if face < 0: q, uv = q[::-1], uv[::-1]
                p.add(q, st, uv=uv)
                # The step down to the wall.
                e = np.array([(hi[i][0], yy, hi[i][1]), (hi[i + 1][0], yy, hi[i + 1][1]), (hi[i + 1][0], yr, hi[i + 1][1]), (hi[i][0], yr, hi[i][1])])
                if lod == 0 and kind != 'brick' or r1 == .72:
                    p.add(e if face > 0 else e[::-1], st.but(smooth=40))
    # Vault and passage walls. Bricks run along the passage.
    prof = [(R, .0), (R, SPR)] + [tuple(a) for a in A[::-1][1:-1]] + [(-R, SPR), (-R, .0)]
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(prof), axis=0).T))])
    ys = np.linspace(Y0 - D / 2 + rec, Y0 + D / 2 - rec, 5 if lod == 0 else 2)
    for i in range(len(prof) - 1):
        for a, b in zip(ys[:-1], ys[1:]):
            q = [(prof[i][0], b, prof[i][1]), (prof[i][0], a, prof[i][1]), (prof[i + 1][0], a, prof[i + 1][1]), (prof[i + 1][0], b, prof[i + 1][1])]
            p.add(q, BRICK.but(smooth=40), uv=np.array([(b, run[i]), (a, run[i]), (a, run[i + 1]), (b, run[i + 1])]))
    # Flanks, a little battered by the plinth.
    for s in (-1, 1):
        x = s * W / 2
        q = [(x, Y0 - D / 2, .5), (x, Y0 + D / 2, .5), (x, Y0 + D / 2, zc), (x, Y0 - D / 2, zc)]
        p.add(q if s > 0 else q[::-1], BRICK)
    # Plinth of big cut stones, left and right of the passage.
    for s in (-1, 1):
        cx, ww = s * (R + (W / 2 + .14 - R) / 2), W / 2 + .14 - R
        p.frustum((cx, Y0, -.6), (ww, D + .28), (ww - (.06 if lod == 0 else 0), D + .2), 1.1, STONE, skip='B')
    # Cornice: three bands, then the terrace and its battlements.
    for z, h, o in ((zc, .16, .10), (zc + .16, .13, .22), (zc + .29, .26, .34)):
        p.box((0, Y0, z), (W + 2 * o, D + 2 * o, h), CHAR, skip='' if lod == 0 else 'B', top=CHARTOP)
    p.poly([(-W / 2, Y0 - D / 2, H + .004), (W / 2, Y0 - D / 2, H + .004), (W / 2, Y0 + D / 2, H + .004), (-W / 2, Y0 + D / 2, H + .004)], St('paving', srgb('#c7a99c'), moss=.40))
    for y, f in ((Y0 - D / 2 + .12, -1), (Y0 + D / 2 - .12, 1)):
        p.box((0, y, H), (W - .2, .42, .34), CHAR, skip='B', top=CHARTOP)
        for x in (-2.95, -1.475, 0, 1.475, 2.95):
            merlon(p, x, y, H + .34, 1.16, .86, .40, f, lod)
        for x in (-W / 2 + .2, W / 2 - .2):
            finial(p, x, y, H, 1.0, lod)
    for x in (-W / 2 + .12, W / 2 - .12):
        p.box((x, Y0, H), (.36, D - .9, .62), CHAR, skip='B', top=CHARTOP)
        if lod == 0:
            for k in range(4):
                p.box((x, Y0 - 2.25 + k * 1.5, H + .1), (.42, 1.12, .40), CHAR.but(tint=srgb('#6b6a6c')))
            p.box((x, Y0, H + .62), (.46, D - .9, .09), CHARTOP)
    # Timber doors, folded back against the passage walls, with studs in rows.
    for s in (-1, 1):
        if lod < 2:
            x = s * (R - .10)
            p.box((x, Y0 + D / 2 - 1.35, .06), (.11, 1.75, 4.5), TIMBER.but(rot=True), skip='B')
            if lod == 0:
                for z in (.6, 1.7, 2.8, 3.9):
                    p.box((x - s * .075, Y0 + D / 2 - 1.35, z), (.05, 1.75, .13), St('steel', (.35, .3, .26)))
    if lod == 0:
        p.cut(2, [.95, 1.7, 2.6, 3.6, 4.6, 5.3, 6.3]).cut(0, [-3.9, -2.75, -1, 0, 1, 2.75, 3.9], keep=lambda f: '+' in f.surf).cut(1, [Y0 - 1.8, Y0, Y0 + 1.8], keep=lambda f: '+' in f.surf)
    elif lod == 1:
        p.cut(2, [1.6, 4.0], keep=lambda f: '+' in f.surf)
    weather(p, 3)
    if lod < 2:
        for x, y, z, k, name in ((-3.7, Y0 - D / 2 - .15, H + .25, 1.1, 'shrub'), (2.2, Y0 - D / 2 - .2, H - .2, .9, 'fern'), (4.4, Y0 + .6, H + .55, 1.3, 'grass'), (-4.6, Y0 + 2.3, H + .5, 1.2, 'shrub'),
                                 (-1.0, Y0 + D / 2, H + 1.0, .8, 'grass'), (3.4, Y0 + D / 2, H + .4, 1.0, 'fern')):
            sprig(p, name, (x, y, z), k, turn=x * 40, cards=2 if lod == 0 else 1)
        for x, y, k in ((-4.25, Y0 - D / 2 - .36, 1.9), (3.7, Y0 - D / 2 - .36, 1.4)):
            sprig(p, 'vine', (x, y, H - .02), k, turn=0, cards=1, hang=True)
        sprig(p, 'vine', (W / 2 + .36, Y0 + 1.2, H - .02), 2.4, turn=90, cards=1, hang=True)
    # Flagpole on the terrace.
    p.cyl((-1.2, Y0 + 1.0, H), (-1.2, Y0 + 1.0, H + 6.4), .055, .035, n=8 if lod == 0 else 4, st=St('steel', (1.1, 1.1, 1.1)))
    cloth(p, 'flag_vn', (-1.2, Y0 + 1.0, H + 4.3), (2.9, 0, -.18), (0, 0, 1.93), 7 if lod == 0 else 3, 3 if lod == 0 else 1, .32)
    return p


# ------------------------------------------------------------------------------------------------ ramparts, terrace, stairs

def curtain(p, x0, x1, y, h0, h1, thick, lod, foot=-3.0):
    """Leaning fieldstone wall along X with a charcoal parapet to the south; its top steps down from h0 to h1."""
    k = 3 if lod < 2 else 1
    xs = np.linspace(x0, x1, k + 1)
    for i in range(k):
        a, b = xs[i], xs[i + 1]
        h = h0 + (h1 - h0) * (i / max(1, k - 1) if k > 1 else .5)
        lean = .11
        m, w = (a + b) / 2, abs(b - a)
        yb, yt = thick / 2 + (h - foot) * lean, thick / 2
        x_lo, x_hi = min(a, b), max(a, b)
        p.add([(x_lo, y - yb, foot), (x_hi, y - yb, foot), (x_hi, y - yt, h), (x_lo, y - yt, h)], FIELD)
        p.add([(x_hi, y + yb, foot), (x_lo, y + yb, foot), (x_lo, y + yt, h), (x_hi, y + yt, h)], FIELD)
        for x, s in ((x_hi, 1), (x_lo, -1)):
            q = [(x, y - yb, foot), (x, y + yb, foot), (x, y + yt, h), (x, y - yt, h)]
            p.add(q if s > 0 else q[::-1], FIELD)
        p.add([(x_lo, y - yt, h), (x_hi, y - yt, h), (x_hi, y + yt, h), (x_lo, y + yt, h)], St('paving', srgb('#c9b6a4'), moss=.55))
        p.box((m, y - yt + .2, h), (w, .44, .72), CHAR, skip='B', top=CHARTOP)
        if lod == 0:
            p.box((m, y - yt + .2, h + .72), (w + .06, .56, .10), CHARTOP)


def terrace(lod=0):
    p = Part()
    F = -2.6                                               # foot of the walls, well under the hillside
    # Ground of the fort, a cream and ochre court; the edge is a leaning retaining wall.
    X, S, N = 13.2, -10.2, 10.0
    gap = 3.0                                              # half width of the great stairs
    top = [(-X, S), (X, S), (X, N), (-X, N)]
    p.poly([(x, y, .05) for x, y in top], PAVE)
    L = .9                                                 # how far the walls lean out at the foot
    bot = [(-X - L, S - L), (X + L, S - L), (X + L, N + L), (-X - L, N + L)]
    for i in range(4):
        j = (i + 1) % 4
        a, b, c, d = bot[i], bot[j], top[j], top[i]
        p.add([(*a, F * 2.2), (*b, F * 2.2), (*c, .05), (*d, .05)], FIELD)
    # Parapet round the court, open at the stairs and broken at one corner.
    runs = [((-X, S), (-gap - .45, S)), ((gap + .45, S), (X, S)), ((X, S), (X, 1.0)), ((-X, S), (-X, -4.2)), ((-X, -2.4), (-X, .8))]
    for (x0, y0), (x1, y1) in runs:
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        sx, sy = max(abs(x1 - x0), .46), max(abs(y1 - y0), .46)
        p.box((cx, cy, .05), (sx, sy, .82), CHAR, skip='B', top=CHARTOP)
        if lod == 0:
            p.box((cx, cy, .87), (sx + .1, sy + .1, .10), CHARTOP)
    for x, y in ((-gap - .3, S), (gap + .3, S), (X, S), (-X, S)):
        finial(p, x, y, .05, .95, lod)
    # Curtain walls left and right of the gate house. The west one carries a flight of steps, the east one ends in a bastion.
    curtain(p, -W / 2 - .02, -X, Y0 + .6, 4.4, 3.2, 2.3, lod, F)
    curtain(p, W / 2 + .02, 8.6, Y0 + .6, 4.4, 4.0, 2.3, lod, F)
    b = 5.4
    bx, by, bz = 10.6, Y0 + .9, 4.0
    p.frustum((bx, by, F), (b + 1.5, b + 1.5), (b, b), bz - F, FIELD, skip='BT')
    p.box((bx, by, bz - .02), (b + .24, b + .24, .30), CHAR, top=St('paving', srgb('#d4b5a4'), moss=.35))
    for s in (-1, 1):
        for q, a in (((bx + s * (b / 2 - .1), by, bz + .28), (.34, b - .2, .58)), ((bx, by + s * (b / 2 - .1), bz + .28), (b - .2, .34, .58))):
            if q == (bx - (b / 2 - .1), by, bz + .28): continue
            p.box(q, a, CHAR, skip='B', top=CHARTOP)
    # Scrolls where the parapets climb to the gate house.
    if lod < 2:
        for s in (-1, 1):
            for k, (r, dx, dz) in enumerate(((.62, .55, .62), (.46, 1.45, .40), (.32, 2.1, .22))):
                p.cyl((s * (W / 2 + dx), Y0 - .75, 4.4 + .72 + dz), (s * (W / 2 + dx), Y0 - .30, 4.4 + .72 + dz), r, n=14 if lod == 0 else 8, st=CHAR, caps='01')
    # Steps up to the wall walk, along the inner (south) side of the west curtain.
    n = 15 if lod == 0 else 5
    for i in range(n):
        z = 3.7 * (i + 1) / n
        x = -12.2 + (i + .5) * 6.6 / n
        p.box((x, Y0 - 1.45, -.2), (6.6 / n + .02, 1.5, z + .2), St('dressed', (.80, .78, .74), moss=.35), skip='BN')
    p.poly([(-12.4, Y0 - 2.3, .0), (-5.6, Y0 - 2.3, .0), (-5.6, Y0 - 2.3, 4.5), (-12.4, Y0 - 2.3, .95)], St('render', srgb('#a9a093'), moss=.4))
    p.poly([(-5.6, Y0 - 2.12, .0), (-12.4, Y0 - 2.12, .0), (-12.4, Y0 - 2.12, .95), (-5.6, Y0 - 2.12, 4.5)], St('render', srgb('#a9a093'), moss=.4))
    p.add([(-12.4, Y0 - 2.3, .95), (-5.6, Y0 - 2.3, 4.5), (-5.6, Y0 - 2.12, 4.5), (-12.4, Y0 - 2.12, .95)], CHARTOP)
    # A raised strip of darker flags leads through the gate; two stone stele beside it.
    p.box((0, -3.6, .05), (3.5, 13.0, .06), St('paving', srgb('#cfc2ad'), moss=.2), skip='B')
    if lod < 2:
        for s in (-1, 1):
            p.box((s * 5.6, -1.5, .05), (1.5, .9, .38), STONE, skip='B')
            p.box((s * 5.6, -1.5, .43), (.95, .26, 1.75), St('dressed', (.62, .6, .57), moss=.4), skip='B')
            p.cyl((s * 5.6, -1.63, 2.18), (s * 5.6, -1.37, 2.18), .475, n=14, st=St('dressed', (.62, .6, .57), moss=.4), caps='01')
    if lod == 0:
        p.refine(2.4, keep=lambda f: f.surf in ('fieldstone', 'paving') and len(f.p) == 4)
    p.wear(lambda q, f: .5 * ramp(.35, .8, fbm(q, 3.4, 11)) - .12 + .25 * ramp(.6, -1.2, q[:, 2]))
    r = np.random.default_rng(5)
    if lod < 2:
        spots = [(x, S - .28, .02) for x in r.uniform(-12, -4, 5)] + [(x, S - .28, .02) for x in r.uniform(4, 12, 5)] + [(X + .28, y, .02) for y in r.uniform(-9, 0, 5)]
        for i, (x, y, z) in enumerate(spots):
            if i % 2 == 0:
                sprig(p, 'vine', (x, y, z + .2), r.uniform(1.4, 2.6), turn=90 if x > X else 0, cards=1, hang=True, tilt=-5)
            else:
                sprig(p, ('fern', 'grass')[i % 4 // 2], (x, y - .15, z - r.uniform(.2, 1.6)), r.uniform(.8, 1.3), turn=r.uniform(0, 180), cards=2, tilt=12)
        for x, y, z, k in ((-12.6, Y0 + .4, 3.2, 1.6), (-9.0, Y0 + 1.5, 3.8, 1.2), (7.6, Y0 + 1.6, 4.2, 1.4), (12.9, Y0 + 3.3, 4.0, 1.5), (-13.0, S + .4, .9, 1.0), (4.9, Y0 - 3.7, .05, 1.1), (-4.9, Y0 - 3.8, .05, .9)):
            sprig(p, 'shrub' if k > 1.3 else 'fern', (x, y, z), k, turn=x * 31, cards=2)
    return p


# ------------------------------------------------------------------------------------------------ watch pavilion

def pavilion(lod=0):
    """Open timber frame with a low tiled roof and turned-up corners. Origin on the bastion."""
    p = Part()
    a, h = 1.55, 2.75                                      # half distance of the columns, height of the eaves beam
    n = 12 if lod == 0 else 6
    wood = TIMBER.but(tint=srgb('#4a3630'))
    for x in (-a, a):
        for y in (-a, a):
            p.cyl((x, y, .12), (x, y, h), .16, .145, n=n, st=wood.but(rot=True))
            p.lathe([(.28, 0), (.30, .06), (.22, .16)], n, STONE.but(moss=.1), (x, y, 0))
    for s in (-1, 1):
        p.box((0, s * a, h - .32), (2 * a + .7, .15, .26), wood)
        p.box((s * a, 0, h - .32), (.15, 2 * a + .7, .26), wood)
        if lod == 0:
            p.box((0, s * a, h - .72), (2 * a, .07, .16), wood)
            p.box((s * a, 0, h - .72), (.07, 2 * a, .16), wood)
    # Hip-and-gable roof: a skirt with rising corners, then a gable whose ends are pale ochre.
    e, zt, m = 2.55, h + .95, 1.35                         # eaves half size, height of the skirt's top, half size there
    k = 6 if lod == 0 else 2
    tile = St('tile', srgb('#c4a596'), smooth=30, moss=.28)
    under = St('wood', srgb('#5b463b'))
    lift = lambda t: .42 * abs(t) ** 3.2
    for r in range(4):
        rows = []
        for j, (hh, zz, f) in enumerate(((e, h - .18, 1.0), ((e + m) / 2, h + .28, .35), (m, zt, 0.0))):
            rows.append([(hh * (1 + .05 * abs(t) ** 4 * f) * t, -hh, zz + lift(t) * f) for t in np.linspace(-1, 1, k + 1)])
        q = Part().grid(rows, tile, uv=np.array([[(x, 0 if j == 0 else .66 if j == 1 else 1.35) for (x, y, z) in row] for j, row in enumerate(rows)]))
        q.grid([[(x * .995, y * .995, z - .09) for x, y, z in row] for row in rows], under, flip=True)
        edge = [rows[0], [(x * .995, y * .995, z - .09) for x, y, z in rows[0]]]
        q.grid(edge, St('render', srgb('#6b6660')), flip=True)
        p += q.turn(90 * r)
    g, zr = 1.62, zt + .95                                 # half length of the ridge, its height
    for s in (-1, 1):
        q = [(-g, s * m * 1.03, zt - .03), (g, s * m * 1.03, zt - .03), (g, 0, zr), (-g, 0, zr)]
        p.add(q if s < 0 else q[::-1], tile)
        tri = [(s * (g - .22), -m, zt - .05), (s * (g - .22), m, zt - .05), (s * (g - .22), 0, zr - .06)]
        p.add(tri if s > 0 else tri[::-1], St('render', srgb('#d9c0a2')))
    band = St('render', srgb('#8f8c88'), moss=.25)
    p.box((0, 0, zr - .06), (2 * g + .1, .24, .30), band)
    for s in (-1, 1):
        # Verges and hips as thick grey bands, dragon-like curls at the ends of the ridge.
        for t in (-1, 1):
            p.sweep([(s * (g - .04), t * m * 1.04, zt - .04), (s * (g - .04), 0, zr + .06)], [(.1, -.02), (.1, .16), (-.1, .16), (-.1, -.02)], band, caps=True)
            c = [(s * m, t * m, zt - .02), (s * (e + m) / 2, t * (e + m) / 2, h + .28 + .16), (s * e * 1.05, t * e * 1.05, h - .18 + .46)]
            p.sweep(c, [(.09, -.04), (.09, .13), (-.09, .13), (-.09, -.04)], band, caps=True)
        if lod == 0:
            curl = [(s * (g + .05 + .34 * np.sin(q)), 0, zr + .14 + .62 * q / 2.4) for q in np.linspace(0, 2.4, 6)]
            p.sweep(curl, [(.05, -.11), (.05, .11), (-.05, .11), (-.05, -.11)], band, caps=True, up=np.array([0, 1.0, 0]))
    p.wear(lambda q, f: .35 * ramp(.5, .85, fbm(q, 1.6, 21)))
    return p


# ------------------------------------------------------------------------------------------------ bunkers

def bunker_hex(lod=0):
    """Six-sided pillbox, nearly black with weather, thick slab, small round lookout on top."""
    p = Part()
    con = St('concrete', srgb('#9a958a'), moss=.18)
    n, r, h = 6, 2.75, 2.45
    an = np.arange(n) * 2 * np.pi / n + np.pi / 6
    P = lambda q, z, k: (q * np.cos(an[k % n]), q * np.sin(an[k % n]), z)
    for k in range(n):
        a, b = np.array(P(r, -1.2, k)), np.array(P(r, -1.2, k + 1))
        up = np.array([0, 0, 1.2 + h])
        out = np.array([np.cos(an[k] + np.pi / n), np.sin(an[k] + np.pi / n), 0])
        L = np.linalg.norm(b - a)
        t = (b - a) / L
        at = lambda u, z, d=0.0: a + t * u + np.array([0, 0, z + 1.2]) + out * d
        # Splayed firing slit.
        u0, u1, z0, z1 = L / 2 - .62, L / 2 + .62, 1.15, 1.52
        if lod < 2:
            p.poly([at(0, -1.2), at(L, -1.2), at(L, h), at(0, h)], con, holes=[[at(u0, z0), at(u0, z1), at(u1, z1), at(u1, z0)]])
            i = .42
            q = [at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)]
            w = [at(u0 + .34, z0 + .12, -i), at(u1 - .34, z0 + .12, -i), at(u1 - .34, z1 - .10, -i), at(u0 + .34, z1 - .10, -i)]
            for m in range(4):
                j = (m + 1) % 4
                p.add([q[m], q[j], w[j], w[m]], con.but(tint=srgb('#77726a')))
            p.add(w, St('concrete', (.01, .01, .01)))
        else:
            p.add([at(0, -1.2), at(L, -1.2), at(L, h), at(0, h)], con)
    R2 = r + .42
    for q0, q1, z0, z1, st in ((R2, R2, h, h + .34, con), (R2, R2 - .30, h + .34, h + .52, con)):
        for k in range(n):
            p.add([P(q0, z0, k), P(q0, z0, k + 1), P(q1, z1, k + 1), P(q1, z1, k)], st)
    p.poly([P(R2, h, k) for k in range(n)][::-1], con)
    p.poly([P(R2 - .30, h + .52, k) for k in range(n)], con.but(tint=srgb('#c9c2b4'), moss=.36))
    # Lookout: ring of short posts under a disc.
    m = 14 if lod == 0 else 8
    p.cyl((0, 0, h + .5), (0, 0, h + .95), .85, n=m, st=con, caps='1')
    for k in range(6 if lod < 2 else 3):
        a = k * np.pi / 3
        p.box((.68 * np.cos(a), .68 * np.sin(a), h + .95), (.2, .2, .42), con, skip='BT')
    p.cyl((0, 0, h + 1.37), (0, 0, h + 1.60), 1.12, 1.02, n=m, st=con, caps='01')
    if lod == 0:
        p.cut(2, [0, .6, 1.8])
    p.wear(lambda q, f: .5 * ramp(.45, .8, fbm(q, 1.8, 31)) + .3 * ramp(.7, 0, q[:, 2]) - .05)
    if lod < 2:
        for x, y, z, k, nme in ((1.6, -1.4, h + .5, 1.2, 'fern'), (-1.9, .6, h + .5, 1.0, 'grass'), (.4, 2.0, h + .5, 1.4, 'shrub')):
            sprig(p, nme, (x, y, z), k, turn=x * 60, cards=2 if lod == 0 else 1)
        sprig(p, 'vine', (1.2, -r - .15, h + .3), 1.6, cards=1, hang=True)
    return p


def bunker_brick(lod=0):
    """Square guard post of brick on a concrete base, its corner shot away, under a cracked slab."""
    p = Part()
    con = St('concrete', srgb('#a8a296'), moss=.2)
    w, d, h = 5.2, 4.2, 3.0
    p.frustum((0, 0, -1.6), (w + .8, d + .8), (w + .3, d + .3), 2.3, con, skip='B')
    walls = [((-w / 2, -d / 2), (w / 2, -d / 2)), ((w / 2, -d / 2), (w / 2, d / 2)), ((w / 2, d / 2), (-w / 2, d / 2)), ((-w / 2, d / 2), (-w / 2, -d / 2))]
    t = .42
    for i, (a, b) in enumerate(walls):
        a, b = np.array([*a, 0.]), np.array([*b, 0.])
        L = np.linalg.norm(b - a)
        u = (b - a) / L
        nrm = np.cross(u, Z)
        at = lambda q, z, o=0.0: a + u * q + Z * z + nrm * o
        hole = [(L / 2 - .5, 1.5, L / 2 + .5, 1.95)] if i != 2 else [(L / 2 - .55, .72, L / 2 + .55, 2.6)]
        # Ragged top at the broken corner between walls 0 and 1.
        if lod < 2 and i in (0, 1):
            zig = [(L, 1.55), (L - .35, 1.7), (L - .4, 2.05), (L - .85, 2.15), (L - .95, 2.6), (L - 1.4, 2.7), (L - 1.5, h), (0, h)]
            if i == 1:
                zig = [(L, h), (1.3, h), (1.2, 2.5), (.8, 2.4), (.7, 1.95), (.3, 1.85), (0, 1.55)]
        else:
            zig = [(L, h), (0, h)]
        out = [(0, .7), (L, .7)] + zig
        holes = [[at(x0, z0), at(x0, z1), at(x1, z1), at(x1, z0)] for x0, z0, x1, z1 in hole] if lod < 2 else []
        p.poly([at(x, z) for x, z in out], BRICK, holes=holes)
        if lod < 2:
            p.poly([at(x, z, -t) for x, z in out][::-1], St('concrete', (.35, .34, .32)))
            for x0, z0, x1, z1 in hole:
                q = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
                for m in range(4):
                    j = (m + 1) % 4
                    p.add([at(*q[m]), at(*q[j]), at(*q[j], -t), at(*q[m], -t)], BRICK)
                p.box(tuple(at((x0 + x1) / 2, z1 + .0, -.05)), ((x1 - x0) + .5 if i % 2 == 0 else .52, .52 if i % 2 == 0 else (x1 - x0) + .5, .20), con)
            for m in range(len(zig) - 1):
                q0, q1 = zig[m], zig[m + 1]
                p.add([at(*q0), at(*q1), at(*q1, -t), at(*q0, -t)], St('brick', (.9, .85, .8), moss=.5))
    # Slab with one corner missing, its reinforcement hanging out.
    s = .45
    slab = [(-w / 2 - s, -d / 2 - s), (w / 2 - 1.3, -d / 2 - s), (w / 2 - .9, -d / 2 + .5), (w / 2 - .2, -d / 2 + .8), (w / 2 + .1, -d / 2 + 1.6), (w / 2 + s, -d / 2 + 1.9), (w / 2 + s, d / 2 + s), (-w / 2 - s, d / 2 + s)]
    if lod == 2: slab = [(-w / 2 - s, -d / 2 - s), (w / 2 + s, -d / 2 - s), (w / 2 + s, d / 2 + s), (-w / 2 - s, d / 2 + s)]
    for m in range(len(slab)):
        a, b = slab[m], slab[(m + 1) % len(slab)]
        p.add([(*a, h), (*b, h), (*b, h + .36), (*a, h + .36)], con)
    p.poly([(x, y, h + .36) for x, y in slab], con.but(moss=.36))
    p.poly([(x, y, h) for x, y in slab][::-1], con)
    if lod == 0:
        for x, y, dx, dy in ((w / 2 - 1.0, -d / 2 + .2, .5, -.4), (w / 2 - .5, -d / 2 + .7, .6, -.3), (w / 2, -d / 2 + 1.3, .7, -.1)):
            p.sweep([(x, y, h + .16), (x + dx * .6, y + dy * .6, h + .10), (x + dx, y + dy, h - .22)], [(.018, -.018), (.018, .018), (-.018, .018), (-.018, -.018)], St('steel', (.4, .22, .14)))
        p.cut(2, [1.3, 2.2], keep=lambda f: '+' in f.surf)
    weather(p, 41, 0, .55)
    if lod < 2:
        for x, y, z, k, nme in ((-2.2, -1.9, h + .3, 1.3, 'shrub'), (.2, 1.4, h + .34, 1.1, 'grass'), (2.6, -2.2, .3, 1.2, 'fern'), (-2.7, 2.0, .2, 1.1, 'fern')):
            sprig(p, nme, (x, y, z), k, turn=x * 60, cards=2 if lod == 0 else 1)
        sprig(p, 'vine', (-1.2, -d / 2 - .47, h + .3), 1.9, cards=1, hang=True)
    return p


book.put('gate', gatehouse(), gatehouse(1), gatehouse(2), rays=36, reach=3.0)
book.put('rampart', terrace(), terrace(1), terrace(2), rays=36, reach=3.0, ground=None)
book.put('pavilion', pavilion(), pavilion(1), rays=36, reach=2.4)
book.put('bunker_hex', bunker_hex(), bunker_hex(1), bunker_hex(2), rays=36, reach=2.0)
book.put('bunker_brick', bunker_brick(), bunker_brick(1), bunker_brick(2), rays=36, reach=2.0)


# ------------------------------------------------------------------------------------------------ stairs to the road, laid out at run time

def steps(n=4):
    """Four steps, 5.2 m wide with rendered cheeks, rise 0.6 m over 1.6 m; the origin is the lower front edge."""
    p = Part()
    w, rise, run = 5.2, .15, .40
    st = St('dressed', (.92, .90, .85), moss=.34)
    for i in range(n):
        p.box((0, run * (i + .5), -.9 + 0), (w, run + .01, .9 + rise * (i + 1)), st, skip='BN')
    for s in (-1, 1):
        x = s * (w / 2 + .2)
        lo, hi = .32, rise * n + .32
        a, b = 0.0, run * n
        for q, k in (([(x + .2, a, -1.4), (x + .2, b, -1.0), (x + .2, b, hi), (x + .2, a, lo)], 1), ([(x - .2, a, -1.4), (x - .2, b, -1.0), (x - .2, b, hi), (x - .2, a, lo)], -1)):
            p.add(q if k > 0 else q[::-1], St('render', srgb('#b5ada0'), moss=.42))
        p.add([(x - .2, a, lo), (x + .2, a, lo), (x + .2, b, hi), (x - .2, b, hi)], St('render', srgb('#a39c92'), moss=.6))
        p.add([(x - .2, a, -1.4), (x + .2, a, -1.4), (x + .2, a, lo), (x - .2, a, lo)], St('render', srgb('#b5ada0'), moss=.4))
    return p


def steps_far():
    p = Part()
    w, rise, run = 5.2, .60, 1.6
    st = St('dressed', (.80, .78, .73), moss=.34)
    p.add([(-w / 2, 0, .0), (w / 2, 0, 0), (w / 2, run, rise), (-w / 2, run, rise)], st)
    for s in (-1, 1):
        p.box((s * (w / 2 + .2), run / 2, -.8), (.4, run, .8 + rise + .1), St('render', srgb('#b5ada0'), moss=.4), skip='BNS')
    return p


book.put('steps', steps(), steps_far(), rays=30, reach=1.2, ground=None)
book.save()
