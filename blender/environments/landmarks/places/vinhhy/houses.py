"""
Houses of the fishing village: twelve for the row along the road, six simple ones for the rows behind, the public
building with its flagpole.    blender/environments/landmarks/build.sh places/vinhhy/houses.py
Front towards -Y, origin on the ground in the middle of the front wall. The base reaches 1 m into the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from hulls import *  # noqa: E402,F403

book = Book('houses', place='vinhhy')
# Limewash with a little paint in it: pale enough to stay light on the side the sun does not reach.
WHITE_, CREAM, PALEBLUE, MINT, CORAL, OCHRE = (srgb(c) * 1.12 + .22 for c in ('#efebe0', '#ecdcb4', '#9fcbdb', '#abd6bb', '#efbda2', '#e8bd70'))
BROWN, TEAL, TILE_, GALV = srgb('#9a5840') * 1.7, srgb('#4f8a90') * 1.6, np.array([1, .93, .84]), srgb('#e2e6e8')
SLAB = St('render', srgb('#aaa498'))
BARE = St('render', srgb('#d9d2c4') * 1.12 + .1)


def washed(wall, k=.55):
    """Side walls get what was left of the paint, thinned with lime."""
    return BARE.but(tint=BARE.tint * (1 - k) + np.asarray(wall) * k)

TIMBER_ = St('wood', srgb('#8f6d49'))


def front(p, x0, x1, z0, z1, y, wall, holes, lod, depth=.20):
    """Front wall with real reveals round its openings. holes: (at, sill, w, h, picture, tint)."""
    if lod == 0:
        loops = [[(a - w / 2, y, z), (a - w / 2, y, z + h), (a + w / 2, y, z + h), (a + w / 2, y, z)] for a, z, w, h, *_ in holes]
        p.poly([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], wall, holes=loops)
        for (a, z, w, h, n, t), l in zip(holes, loops):
            back = [(q[0], y + depth, q[2]) for q in l]
            picture(p, 'facade', n, [back[0], back[3], back[2], back[1]], t)
            for i in range(4):
                j = (i + 1) % 4
                p.add([back[i], back[j], l[j], l[i]], wall.but(tint=wall.tint * .8))
            if z > z0 + .4:
                p.box((a, y - .04, z - .07), (w + .16, .14, .07), TRIM)
    else:
        p.add([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], wall)
        for a, z, w, h, n, t in holes:
            if lod == 2 and w * h < 2.0:
                continue
            picture(p, 'facade', n, [(a - w / 2, y - .03, z), (a + w / 2, y - .03, z), (a + w / 2, y - .03, z + h), (a - w / 2, y - .03, z + h)], t)


def shell_(p, X, D, z0, z1, side, lod, floors=1, seed=1, back=True):
    """Side and back walls in the bare grey-white render that neighbours hide; a few openings."""
    g = np.random.default_rng(seed)
    p.box((0, D / 2, -1.0), (2 * X + .12, D + .12, 1.0 + z0), SLAB, skip='B' if lod < 2 else 'BTN')
    for s in (-1, 1):
        q = [(s * X, 0, z0), (s * X, D, z0), (s * X, D, z1), (s * X, 0, z1)]
        p.add(q if s > 0 else q[::-1], side)
        if lod < 2:
            for f in range(floors):
                for y in ((D * .3, D * .72) if lod == 0 else (D * .5,)):
                    if g.random() < .7:
                        opening(p, 'E' if s > 0 else 'W', y, z0 + f * 3.4 + 1.3, .9, 1.0, 'casement' if g.random() < .6 else 'vents', s * X)
    if back:
        p.add([(X, D, z0), (-X, D, z0), (-X, D, z1), (X, D, z1)], side)


def awning(p, x0, x1, y0, z0, y1, z1, st, lod, posts=False, valance=True):
    """Slanted awning from the wall (y1, z1) out to (y0, z0)."""
    p.add([(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], st)
    if lod < 2:
        p.add([(x0, y1, z1 - .02), (x1, y1, z1 - .02), (x1, y0, z0 - .02), (x0, y0, z0 - .02)], st.but(tint=st.tint * .5))
    if lod == 0:
        if valance and st.surf == 'cloth':
            p.add([(x0, y0, z0 - .22), (x1, y0, z0 - .22), (x1, y0, z0), (x0, y0, z0)], st.but(tint=st.tint * .85))
        for x in np.linspace(x0 + .1, x1 - .1, 2 if x1 - x0 < 4 else 3):
            if posts:
                p.cyl((x, y0 + .06, .1), (x, y0 + .06, z0), .032, n=5, st=ZINC)
            else:
                p.cyl((x, y1, z0 + .02), (x, y0 + .05, z0 + .01), .018, n=3, st=ZINC)
    elif lod == 1 and posts:
        for x in (x0 + .1, x1 - .1):
            p.cyl((x, y0 + .06, .1), (x, y0 + .06, z0), .04, n=3, st=ZINC)


def sign(p, name, x0, x1, y, z, h, lod, frame=True):
    printed(p, name, [(x0, y, z), (x1, y, z), (x1, y, z + h), (x0, y, z + h)])
    if lod == 0 and frame:
        p.box(((x0 + x1) / 2, y + .05, z - .03), (x1 - x0 + .06, .08, h + .06), ZINC, skip='')


def pots(p, items, lod):
    """Plants in pots and old foam boxes beside the door."""
    for x, y, c, s in items:
        if lod == 0:
            p.frustum((x, y, .12), (.26, .26), (.38, .38), .32, St('paint', srgb(c)), skip='B')
            sprig(p, 'shrub', (x, y, .42), s, turn=x * 70)
        elif lod == 1 and s > .8:
            sprig(p, 'shrub', (x, y, .2), s * 1.1, turn=30, cards=1)


def tin_back(p, X, D, z, rise, st, lod, over=.35, y0=0.0):
    """Low gable roof over the depth of the house, seen from above and from the side."""
    gable(p, -X, X, y0, D, z, rise, st, BARE, over if lod < 2 else .3, 'y', max(lod, 1))
    if lod == 0:                                                 # dark underside of the overhang and the ridge cap
        k = rise / X
        for s in (-1, 1):
            q = [(s * (X + over), y0, z - over * k - .03), (s * (X + over), D + over, z - over * k - .03), (s * X, D + over, z - .03), (s * X, y0, z - .03)]
            p.add(q if s < 0 else q[::-1], st.but(tint=st.tint * .4))
        p.box((0, (y0 + D) / 2, z + rise - .03), (.34, D - y0 + .3, .07), st.but(tint=st.tint * .8), skip='B')


def pave(p, x0, x1, y0, lod, z=.10):
    """Step in front of the house."""
    p.box(((x0 + x1) / 2, y0 / 2, -1.0), (x1 - x0, -y0, 1.0 + z), St('render', (.66, .63, .56)), skip='BN')


# ------------------------------------------------------------------------------------------------ one storey

def parapet_shop(lod, wall, trim, roof, cloth_, board, w=4.6, d=11.0, stepped=True, pic='shop', seed=1):
    """A front taller than the house with a stepped or round top, the shop open to the street under a cloth awning."""
    p = Part()
    X, z0, zt = w / 2, .22, 4.15
    W, T = St('render', wall), St('render', trim)
    shell_(p, X, d, z0, 3.25, washed(wall), lod, 1, seed)
    holes = [(-.05, z0, w - 1.0, 2.55, pic, (1, 1, 1))]
    front(p, -X - .04, X + .04, z0, 3.6, 0, W, holes, lod)
    top = [(-X - .04, 3.6), (X + .04, 3.6), (X + .04, zt)] + ([(X * .55, zt), (X * .55, zt + .45), (-X * .55, zt + .45), (-X * .55, zt)] if stepped else [(X * np.cos(a) * .8, zt + .75 * np.sin(a)) for a in np.linspace(0, np.pi, 7 if lod == 0 else 4)]) + [(-X - .04, zt)]
    p.poly([(x, 0, z) for x, z in top], W)
    p.poly([(x, .16, z) for x, z in top[::-1]], BARE)
    if lod < 2:
        for a, b in zip(top[2:-1], top[3:]):                      # coping
            q = [(a[0], -.06, a[1]), (b[0], -.06, b[1]), (b[0], .20, b[1]), (a[0], .20, a[1])]
            if abs(a[0] - b[0]) > .05:
                p.add(q[::-1] if a[0] < b[0] else [q[1], q[0], q[3], q[2]], T)
                p.add([(b[0], -.06, b[1] - .10), (a[0], -.06, a[1] - .10), (a[0], -.06, a[1]), (b[0], -.06, b[1])], T)
        p.box((0, -.05, 3.52), (w + .1, .12, .12), T)
        for s in (-1, 1):
            p.box((s * (X - .12), -.03, z0), (.26, .08, 3.3), T, skip='BN')
    tin_back(p, X, d, 3.25, .75, St('tin', roof), lod, .3, .16)
    awning(p, -X + .1, X - .1, -1.9, 2.35, -.02, 2.95, St('cloth', srgb(cloth_), smooth=20), lod)
    sign(p, board, -X * .78, X * .78, -.13, 3.02, .82, lod)
    pave(p, -X, X, -1.6, lod)
    if lod == 0:
        crate(p, -X + .55, -.7, .12, '#e8e4d8', 6); crate(p, -X + .55, -.7, .42, '#3f8fcf', -4); crate(p, -X + 1.25, -.62, .12, '#d8412f', 2)
        stool(p, .9, -1.1, .1, srgb('#c8322a'), 10); stool(p, 1.35, -.75, .1, srgb('#2f6fc0'), 40)
    pots(p, [(X - .35, -.45, '#a2512f', .85), (X - .8, -.35, '#dfe4e2', .6)], lod)
    if seed % 2 == 0: tank(p, .3, d * .72, 3.75, min(lod, 1)) if lod < 2 else None
    return p


def porch_house(lod, wall, roof, tilework='#6f8fa0', w=5.4, d=10.5, tiled=False, seed=3):
    """One storey, ridge along the street, a deep porch on square columns with a low railing, door between two windows."""
    p = Part()
    X, z0, h = w / 2, .36, 3.4
    W = St('render', wall)
    shell_(p, X, d, z0, h, W.but(tint=wall * .82), lod, 1, seed)
    y = 1.55
    front(p, -X, X, z0, h, y, W, [(0, z0, 1.15, 2.25, 'door', srgb('#8f6a4a')), (-X + .95, 1.15, 1.1, 1.35, 'shutters', srgb('#6fa0b0')), (X - .95, 1.15, 1.1, 1.35, 'shutters', srgb('#6fa0b0'))], lod)
    st = St('tile', roof, smooth=30) if tiled else St('tin', roof)
    k = .42 if tiled else .24
    ridge = h + k * (d * .5 + .55)
    ym = d * .5
    over = .45
    q = [[(-X - over, -.55, h + .0), (X + over, -.55, h + .0), (X + over, ym, ridge), (-X - over, ym, ridge)], [(X + over, d + .4, h - .1), (-X - over, d + .4, h - .1), (-X - over, ym, ridge), (X + over, ym, ridge)]]
    for f in q:
        l = np.linalg.norm(np.subtract(f[3], f[0]))
        uv = np.array([(f[0][0], 0), (f[1][0], 0), (f[2][0], l), (f[3][0], l)])
        p.add(f, st, uv=uv)
        if lod == 0:
            p.add([(a, b, c - .07) for a, b, c in f][::-1], St('plank', (.35, .30, .26)))
    if lod == 0:
        p.add([(-X - over, -.55, h - .12), (X + over, -.55, h - .12), (X + over, -.55, h), (-X - over, -.55, h)], TRIM)
        p.cyl((-X - over, ym, ridge), (X + over, ym, ridge), .11, n=6, st=st.but(tint=st.tint * .85))
    for s in (-1, 1):
        t = [(s * X, 0, h), (s * X, d, h - .06), (s * X, ym, ridge - .06)]
        p.add(t if s > 0 else t[::-1], W.but(tint=wall * .82))
        if lod < 2:
            r = [(s * X, 0, z0), (s * X, y, z0), (s * X, y, h), (s * X, 0, h)]
            p.add(r[::-1] if s > 0 else r, W)                    # inner side of the porch wall
    p.box((0, y / 2, z0 - .02), (2 * X, y, .03), St('render', srgb(tilework)), skip='B')
    if lod < 2:
        for x in (-X + .14, -X * .36, X * .36, X - .14) if lod == 0 else (-X + .14, X - .14):
            p.box((x, .12, z0), (.22, .22, h - z0), TRIM, skip='TB')
        for s in (-1, 1):
            x0, x1 = sorted((s * (X - .2), s * X * .42))
            p.box(((x0 + x1) / 2, .12, z0 + .72), (x1 - x0, .14, .09), TRIM, skip='B' if lod else '')
            if lod == 0:
                for x in np.arange(x0 + .12, x1, .24):
                    p.box((x, .12, z0), (.09, .09, .72), TRIM, skip='TB')
            else:
                p.box(((x0 + x1) / 2, .12, z0), (x1 - x0, .06, .72), TRIM.but(tint=TRIM.tint * .75), skip='TB')
        p.box((0, -.32, -.8), (1.5, .64, .98), SLAB, skip='BN')
    if lod == 0:
        # Hammock across one bay, washing on a line in the other.
        q = [(-X * .9, .75, z0 + 1.5), (-X * .62, .75, z0 + .75), (-X * .4, .75, z0 + .62), (-X * .1, .75, z0 + .82), (X * .12, .75, z0 + 1.5)]
        for a, b in zip(q[:-1], q[1:]):
            w0, w1 = (.03, .34) if a is q[0] else (.34, .34) if b is not q[-1] else (.34, .03)
            printed(p, 'stripes', [(a[0], a[1] - w0, a[2]), (b[0], b[1] - w1, b[2]), (b[0], b[1] + w1, b[2]), (a[0], a[1] + w0, a[2])], tint=(.8, .85, .9))
        for x, t in ((X * .45, (.85, .85, .82)), (X * .62, tuple(srgb('#5b8fc0'))), (X * .80, tuple(srgb('#d2604a')))):
            printed(p, 'stripes', [(x, .10, 1.95), (x + .4, .10, 1.95), (x + .4, .10, 2.6), (x, .10, 2.6)], tint=t, crop=(0, .14, 1, .24), wind=np.array([(.05, x, 1, 0), (.05, x + .1, 1, 0), (0, x, 1, 0), (0, x, 1, 0)]))
    pots(p, [(-X + .2, -.55, '#a2512f', 1.0), (X - .2, -.5, '#3c5f86', .7), (X - .7, -.55, '#dfe4e2', .5)], lod)
    return p


def cafe(lod, wall, roof, board, cloth_, w=6.0, d=11.5, seed=5):
    """An open hall towards the street under one large sheet, plastic tables on a tiled floor, the kitchen behind."""
    p = Part()
    X, z0, y = w / 2, .18, 4.4
    W = St('render', wall)
    p.box((0, d / 2, -1.0), (w + .1, d + .1, 1.0 + z0), SLAB, skip='B' if lod < 2 else 'BN', top=St('render', srgb('#c9b9a4')))
    for s in (-1, 1):
        q = [(s * X, y, z0), (s * X, d, z0), (s * X, d, 3.2), (s * X, y, 3.2)]
        p.add(q if s > 0 else q[::-1], W.but(tint=wall * .8))
        if lod < 2:                                             # half-height side walls of the hall
            p.box((s * (X - .07), y / 2, z0), (.14, y, 1.0), W, skip='B')
    p.add([(X, d, z0), (-X, d, z0), (-X, d, 3.0), (X, d, 3.0)], W.but(tint=wall * .8))
    front(p, -X, X, z0, 3.35, y, W, [(-1.3, z0 + .85, 2.4, 1.45, 'shop', (1.2, 1.2, 1.2)), (1.6, z0, .95, 2.1, 'door', srgb('#9cc4e0'))], min(lod, 1) if lod < 2 else 2)
    st = St('tin', roof)
    yf, zf, zb = -1.2, 2.75, 3.75
    ys = [(yf, zf), (y * .9, zb), (d + .3, 3.05)]
    for (a, za), (b, zb_) in zip(ys[:-1], ys[1:]):
        if lod < 2: sheet(p, -X - .3, X + .3, a, za, b, zb_, st)
        else: p.add([(-X - .3, a, za), (X + .3, a, za), (X + .3, b, zb_), (-X - .3, b, zb_)], st)
    if lod < 2:
        for x in (-X + .1, 0, X - .1) if lod == 0 else (-X + .1, X - .1):
            for yy in (-.9, 1.8) if lod == 0 else (-.9,):
                p.box((x, yy, z0 - .1), (.10, .10, zf + (yy - yf) * .19 - z0 + .06), St('steel', srgb('#7fa0b8')), skip='TB')
        for x, yy, c in ((-1.7, .3, '#c8322a'), (1.5, .6, '#2f6fc0'), (-1.4, 2.7, '#2f6fc0'), (1.6, 2.9, '#c8322a')):
            if lod == 0:
                table(p, x, yy, z0, srgb(c))
                for dx, dy in ((-.62, 0), (.62, .05), (0, .62), (.05, -.6)):
                    stool(p, x + dx, yy + dy, z0, srgb(c), dx * 40, 1)
            else:
                p.box((x, yy, z0), (1.2, 1.2, .42), St('paint', srgb(c) * .7), skip='B')
        if lod == 0:                                            # strips of lamps, fan, menu board on the pavement
            q = Part().box((0, 0, 0), (.62, .04, .95), St('paint', srgb('#1d2c28')), side=TIMBER_).tilt('x', 10).move(X - .5, -1.5, .06)
            p += q
            for yy in (.6, 2.8):
                p.box((0, yy, 3.0), (1.2, .06, .05), St('paint', srgb('#f4f4ec')))
    sign(p, board, -X * .72, X * .72, yf - .04, zf - .02, .86, lod)
    p.box((0, yf + .06, zf - .10), (w + .5, .08, .10), ZINC) if lod == 0 else None
    pots(p, [(-X + .1, -1.2, '#a2512f', 1.1), (X - .1, -.9, '#dfe4e2', .8), (-X + .1, 1.2, '#3c5f86', .9)], lod)
    return p


def workshop(lod, wall, roof, board, w=5.6, d=12.0, seed=7):
    """Repair shop for boat engines: gable of sheet over a wide door half rolled up, dark inside, engines and a propeller on the floor."""
    p = Part()
    X, z0, h, rise = w / 2, .15, 3.7, 1.15
    W, st = St('render', wall), St('tin', roof)
    shell_(p, X, d, z0, h, washed(wall), lod, 1, seed)
    front(p, -X, X, z0, h, 0, W, [(-.45, z0, 3.3, 2.9, 'dark', (2.2, 2.1, 2.0)), (X - .58, z0, .85, 2.05, 'door', srgb('#5f86a0'))], lod, .5)
    p.add([(-X, 0, h), (X, 0, h), (0, 0, h + rise)], St('tin', roof * .8, rot=True))
    gable(p, -X, X, 0, d, h, rise, st, BARE, .4, 'y', max(lod, 1))
    if lod == 0:
        k = rise / X
        for s in (-1, 1):
            a = [(s * (X + .4), -.4, h - .4 * k - .03), (0, -.4, h + rise - .03), (0, 0, h + rise - .03), (s * (X + .4), 0, h - .4 * k - .03)]
            p.add(a if s > 0 else a[::-1], st.but(tint=st.tint * .4))
        picture(p, 'facade', 'roller', [(-2.1, .1, 2.35), (1.2, .1, 2.35), (1.2, .1, z0 + 2.9), (-2.1, .1, z0 + 2.9)], (1, 1, 1), (0, .6, 1, 1))
    sign(p, board, -X * .8, X * .62, -.08, 3.08, .72, lod)
    pave(p, -X, X, -2.0, lod, .08)
    if lod < 2:
        steel = St('steel', (.5, .48, .45))
        p.box((-1.5, -.9, .08), (.7, 1.1, .62), St('paint', srgb('#4f7f5c')))                    # diesel engine
        p.box((-1.5, -.85, .70), (.42, .8, .28), steel)
        p.cyl((-1.5, -1.5, .42), (-1.5, -1.62, .42), .32, n=10 if lod == 0 else 5, st=steel, caps='01')
        drum(p, X - .4, -.6, .08, '#2f6fc0', lod); drum(p, X - .5, -1.25, .08, '#b8402f', lod)
        for i, x in enumerate((-.4, -.1, .2)):
            p.cyl((x, -.35, .08), (x + .05, .03, 2.6 - i * .3), .025, n=4 if lod == 0 else 3, st=steel)
    if lod == 0:
        for k in range(3):                                      # propeller leaning on the wall
            a = k * 2 * np.pi / 3 + .4
            c, s = np.cos(a), np.sin(a)
            p.add([(1.55, -.12, .55), (1.55 + .42 * c - .14 * s, -.16, .55 + .42 * s + .14 * c), (1.55 + .46 * c + .05 * s, -.10, .55 + .46 * s - .05 * c), (1.55 + .2 * c + .12 * s, -.08, .55 + .2 * s - .12 * c)], St('paint', srgb('#c79a3f')))
            p.add([(1.55, -.11, .55), (1.55 + .42 * c - .14 * s, -.15, .55 + .42 * s + .14 * c), (1.55 + .46 * c + .05 * s, -.09, .55 + .46 * s - .05 * c), (1.55 + .2 * c + .12 * s, -.07, .55 + .2 * s - .12 * c)][::-1], St('paint', srgb('#c79a3f')))
        coil(p, .7, -1.2, .08, .34, TIMBER_, 0)
    return p


# ------------------------------------------------------------------------------------------------ two storeys

def tube(lod, wall, trim, roof, board, w=4.4, d=12.5, ground='shop', upper='glassdoor', cap='sheet', seed=11):
    """Two storeys, narrow and deep: painted front, bare sides with the edge of the slab showing, balcony, terrace on the roof with tank and sheet."""
    p = Part()
    X, z0, f, H = w / 2, .22, 3.55, 6.8
    W, T = St('render', wall), St('render', trim)
    side = washed(wall, .5)
    shell_(p, X, d, z0, H, side, lod, 2, seed)
    front(p, -X - .03, X + .03, z0, H + .8, 0, W, [(0, z0, w - .8, 2.7, ground, (1, 1, 1)), (-.55, f + .1, 1.7, 2.35, upper, (1, 1, 1)), (X - .75, f + .85, .85, 1.35, 'casement', (1, 1, 1))], lod)
    p.add([(X + .03, .15, H - .2), (-X - .03, .15, H - .2), (-X - .03, .15, H + .8), (X + .03, .15, H + .8)], side)
    if lod < 2:
        p.box((0, .07, H + .8), (w + .16, .26, .08), T)
        p.box((0, -.55, f - .14), (w + .08, 1.1, .16), T)
        if lod == 0:
            for x in np.linspace(-X + .06, X - .06, 15):
                p.box((x, -1.03, f), (.03, .03, .92), PALE, skip='TB')
            for zz in (.45, .92):
                p.box((0, -1.03, f + zz), (w, .05, .05), PALE)
                for s in (-1, 1): p.box((s * X, -.52, f + zz), (.05, 1.0, .05), PALE)
            for s in (-1, 1):
                p.box((s * (X - .09), -.04, z0), (.2, .1, H + .5), T, skip='BN')
        else:
            p.box((0, -1.03, f), (w, .05, .92), PALE.but(tint=PALE.tint * .55), skip='B')
        for s in (-1, 1):
            e = [(s * (X + .012), .1, f - .14), (s * (X + .012), d, f - .14), (s * (X + .012), d, f + .04), (s * (X + .012), .1, f + .04)]
            p.add(e if s > 0 else e[::-1], side.but(tint=side.tint * .72))
    p.add([(-X, 0, H - .02), (X, 0, H - .02), (X, d, H - .02), (-X, d, H - .02)], St('render', (.58, .55, .49)))
    if lod < 2:
        for s in (-1, 1):
            p.box((s * (X - .06), d / 2, H - .02), (.12, d, .75), side, skip='B')
        p.box((0, d - .06, H - .02), (w, .12, .75), side, skip='B')
    st = St('tin', roof)
    if cap == 'sheet':
        y0, y1 = d * .34, d + .2
        p.box((.3, d - 1.9, H), (w - .8, 3.2, 2.2), side, skip='BT')
        if lod < 2:
            sheet(p, -X - .2, X + .2, y0, H + 2.15, y1, H + 2.6, st)
            for x in (-X + .1, X - .1):
                p.box((x, y0 + .15, H), (.07, .07, 2.15), ZINC, skip='TB')
        else:
            p.add([(-X - .2, y0, H + 2.15), (X + .2, y0, H + 2.15), (X + .2, y1, H + 2.6), (-X - .2, y1, H + 2.6)], st)
        if lod < 2:
            tank(p, -.4, d * .22, H, lod)
            if lod == 0:
                rope(p, (-X + .1, d * .36, H + 1.7), (X - .1, d * .36, H + 1.7), .012, IRON, .06, 2)
                for x, t in ((-1.5, (.85, .85, .82)), (-.8, tuple(srgb('#d2604a'))), (.2, tuple(srgb('#5b8fc0'))), (.9, tuple(srgb('#e2c98a')))):
                    printed(p, 'stripes', [(x, d * .355, H + .95), (x + .5, d * .355, H + .95), (x + .5, d * .355, H + 1.64), (x, d * .355, H + 1.64)], tint=t, crop=(0, .14, 1, .24), wind=np.array([(.07, x, 1, 0), (.07, x + .1, 1, 0), (0, x, 1, 0), (0, x, 1, 0)]))
    else:
        gable(p, -X, X, 1.6, d, H + .4, 1.25, St('tile', roof, smooth=30), side, .35, 'y', max(lod, 1))
        p.box((0, (1.6 + d) / 2, H - .3), (w, d - 1.6, .7), side, skip='BT')
    if board:
        sign(p, board, -X * .82, X * .82, -1.12, f - .72, .82, lod, False)
        if lod == 0: p.box((0, -1.06, f - .74), (w * .84, .05, .86), ZINC)
        awning(p, -X, X, -2.3, 2.25, -.02, 2.7, St('cloth', srgb('#2f7fb8' if seed % 2 else '#b8402f'), smooth=20), lod)
    pave(p, -X, X, -1.5, lod)
    pots(p, [(-X + .35, -.5, '#3c5f86', .9), (X - .3, -.6, '#a2512f', .7)], lod)
    if lod == 0: stool(p, .6, -.9, .1, srgb('#c8322a'), 15)
    return p


# ------------------------------------------------------------------------------------------------ rows behind

def simple(lod, wall, roof, w, d, h, rise, along, tiled=False, floors=1, tank_=False, yard=True, seed=1):
    """A plain house of the back rows: right in outline, roof and colour, openings as pictures."""
    p = Part()
    X = w / 2
    W = St('render', wall)
    H = h * floors + (.2 if floors > 1 else 0)
    p.box((0, d / 2, -1.0), (w + .1, d + .1, 1.2), SLAB, skip='BT')
    p.box((0, d / 2, .2), (w, d, H - .2), W, skip='BT', side=W)
    st = St('tile', roof, smooth=30) if tiled else St('tin', roof)
    gable(p, -X, X, 0, d, H, rise, st, W, .4, along, max(lod, 1))
    if lod < 2:
        for f in range(floors):
            z = f * h + .2
            opening(p, 'S', -.1 if f else -.4, z, 1.3 if not f else 1.7, 2.1, 'door' if not f else 'glassdoor', 0, srgb('#8fb0b8') if not f else (1, 1, 1))
            opening(p, 'S', X - .85, z + .95, 1.0, 1.2, 'shutters', 0, srgb('#7fa8b0'))
            if w > 5: opening(p, 'S', -X + .75, z + .95, .95, 1.2, 'casement', 0)
            for s in (-1, 1):
                opening(p, 'E' if s > 0 else 'W', d * .5, z + 1.1, .9, 1.0, 'vents' if s > 0 else 'casement', s * X)
        opening(p, 'N', .4, .2, .9, 2.0, 'door', d, srgb('#a89070')); opening(p, 'N', -1.3, 1.2, 1.0, 1.0, 'casement', d)
        if along == 'x':                                        # lean-to over the door
            awning(p, -X, X, -1.7, 2.25, 0, 2.75, St('tin', GALV if tiled else roof * .85), lod, True)
        if tank_: tank(p, 0 if along == 'x' else .1, d * .75, H + (rise * .4 if along == 'x' else rise * .8), 1)
        if yard and lod == 0:
            p.box((-X - .9, d * .45, -.3), (1.6, d * .5, 2.3), W.but(tint=wall * .8), skip='BT')                       # kitchen or wash house at the side
            sheet(p, -X - 1.85, -X, d * .2 - .1, 2.05, d * .7 + .1, 2.35, St('tin', GALV * .8))
            drum(p, X + .35, .5, -.05, '#2f6fc0', 1); drum(p, X + .3, 1.2, -.05, '#d8d4c8', 1)
    elif floors == 1:
        p.add([(-X, -1.5, 2.3), (X, -1.5, 2.3), (X, 0, 2.75), (-X, 0, 2.75)], St('tin', GALV * .8))
    return p


# ------------------------------------------------------------------------------------------------ the public building

def public(lod):
    """Low and long, cream with blue bands: health post or people's committee, nobody can read which. Gallery on columns, tiled hip roof, a yard with a flagpole in front."""
    p = Part()
    X, z0, h, d = 8.5, .5, 3.6, 7.5
    W, T = St('render', srgb('#f0e3bd') * 1.15), St('render', srgb('#5f9cc0') * 1.1)
    p.box((0, d / 2 + .1, -1.0), (2 * X + .2, d + .2, 1.0 + z0), SLAB, skip='B')
    y = 1.9
    for s in (-1, 1):
        q = [(s * X, y, z0), (s * X, d, z0), (s * X, d, h), (s * X, y, h)]
        p.add(q if s > 0 else q[::-1], W)
    p.add([(X, d, z0), (-X, d, z0), (-X, d, h), (X, d, h)], W)
    holes = [(0, z0, 1.9, 2.4, 'glassdoor', (1, 1, 1))] + [(s * a, z0 + (0 if a in (3.2, 7.1) else .9), 1.0 if a in (3.2, 7.1) else 1.25, 2.3 if a in (3.2, 7.1) else 1.4, 'door' if a in (3.2, 7.1) else 'casement', srgb('#8fc0dc') if a in (3.2, 7.1) else (1, 1, 1)) for s in (-1, 1) for a in (3.2, 5.1, 7.1)]
    front(p, -X, X, z0, h, y, W, holes, lod)
    hip(p, -X, X, -.2, d, h, 2.0, St('tile', TILE_, smooth=30), .6, min(lod, 1) if lod else 0)
    # Raised middle with a gable front and a round window.
    p.box((0, .9, h - .35), (5.2, 2.2, 1.35), W, skip='B' if lod < 2 else 'BN')
    gable(p, -2.6, 2.6, -.2, 3.6, h + 1.0, 1.05, St('tile', TILE_, smooth=30), W, .3, 'y', max(lod, 1))
    if lod < 2:
        printed(p, 'flag_vn', [(-.6, -.225, h + .05), (.6, -.225, h + .05), (.6, -.225, h + .85), (-.6, -.225, h + .85)])
        xs = (-8.2, -5.9, -3.6, -1.5, 1.5, 3.6, 5.9, 8.2) if lod == 0 else (-8.2, -4.2, -1.5, 1.5, 4.2, 8.2)
        for x in xs:
            p.box((x, .15, z0), (.30, .30, h - z0), W, skip='TB')
            if lod == 0:
                p.box((x, .15, z0), (.40, .40, .28), T, skip='B'); p.box((x, .15, h - .3), (.40, .40, .16), T)
        p.box((0, .12, h - .42), (2 * X, .22, .16), T)
        p.box((0, y - .03, z0), (2 * X, .06, .75), T, skip='BN')
        for k in range(3 if lod == 0 else 1):
            p.box((0, -.25 - .3 * k, -.6), (3.0, .32, 1.0 - .16 * k), SLAB, skip='BN')
        # Yard wall with a gate, notice boards, flowerbed.
        for s in (-1, 1):
            p.box((s * 6.1, -7.2, -.6), (6.2, .18, 1.7), W, skip='B')
            p.box((s * 6.1, -7.2, 1.10), (6.3, .28, .10), T)
            p.box((s * 2.85, -7.2, -.6), (.5, .5, 2.7), W, skip='B')
            p.box((s * 2.85, -7.2, 2.1), (.66, .66, .14), T)
        p.box((5.6, -6.2, .0), (2.2, .10, 1.7), St('paint', srgb('#8f2f24'))); p.box((5.6, -6.27, .55), (2.0, .04, 1.0), PALE)
    # Flagpole on a stepped foot.
    n = 7 if lod == 0 else 4 if lod == 1 else 3
    p.box((0, -4.2, -.6), (1.5, 1.5, .85), SLAB, skip='B')
    if lod < 2: p.box((0, -4.2, .25), (.9, .9, .3), W, skip='B')
    p.cyl((0, -4.2, .2), (0, -4.2, 9.2), .065, .035, n=n, st=St('steel', (1.4, 1.4, 1.4)))
    cloth(p, 'flag_vn', (.03, -4.2, 7.5), (2.1, 0, -.12), (0, 0, 1.4), 6 if lod == 0 else 2 if lod == 1 else 1, 2 if lod == 0 else 1, .22)
    return p


# The sand round the houses throws the light back, so their walls darken only a little towards the ground.
BRIGHT = dict(power=.5)
ONE = dict(rays=20, reach=2.0, **BRIGHT)
warm = lambda *a: {'lamps': [lamp(*q) for q in a]}
FRONTS = {
    'shop_a': (parapet_shop, dict(wall=PALEBLUE, trim=WHITE_, roof=BROWN, cloth_='#c8402f', board='shop2', seed=1), [(0, -1.2, 2.35, 'tube', .9)]),
    'shop_b': (parapet_shop, dict(wall=CORAL, trim=CREAM, roof=TEAL, cloth_='#2f7fb8', board='shop4', w=5.0, d=12.0, stepped=False, seed=2), [(0, -1.2, 2.35, 'tube', .9)]),
    'shop_c': (parapet_shop, dict(wall=CREAM, trim=srgb('#7fa8a0'), roof=GALV, cloth_='#3f8a5c', board='shop', w=4.8, d=10.0, seed=4), [(0, -1.2, 2.35, 'warm', .9)]),
    'porch_a': (porch_house, dict(wall=MINT, roof=TILE_, tiled=True, seed=3), [(0, .8, 3.0, 'warm', .7)]),
    'porch_b': (porch_house, dict(wall=WHITE_, roof=BROWN, tilework='#a8715c', w=5.8, d=11.5, seed=6), [(0, .8, 3.0, 'tube', .7)]),
    'porch_c': (porch_house, dict(wall=OCHRE, roof=TEAL, w=5.0, d=10.0, seed=9), [(0, .8, 3.0, 'warm', .7)]),
    'cafe_a': (cafe, dict(wall=PALEBLUE, roof=TEAL, board='shop3', cloth_='', seed=5), [(-1, 1.0, 2.9, 'tube', 1.0), (1.5, 2.6, 3.0, 'tube', .8)]),
    'cafe_b': (cafe, dict(wall=CREAM, roof=BROWN, board='shop5', cloth_='', w=5.6, d=10.5, seed=8), [(-1, 1.0, 2.9, 'warm', 1.0), (1.5, 2.6, 3.0, 'tube', .8)]),
    'workshop': (workshop, dict(wall=WHITE_, roof=GALV, board='shop6'), [(-.4, -.4, 3.2, 'tube', .9)]),
    'tube_a': (tube, dict(wall=OCHRE, trim=WHITE_, roof=BROWN, board='shop', seed=11), [(0, -1.4, 2.4, 'tube', .9), (-.5, -.6, 6.0, 'warm', .6)]),
    'tube_b': (tube, dict(wall=MINT, trim=WHITE_, roof=TILE_, board='', w=4.8, d=11.0, ground='roller', upper='sliding', cap='tile', seed=12), [(0, -.7, 3.2, 'warm', .7)]),
    'tube_c': (tube, dict(wall=WHITE_, trim=srgb('#5f9cc0'), roof=TEAL, board='shop2', w=4.6, d=13.0, seed=14), [(0, -1.4, 2.4, 'warm', .9)]),
}
for name, (make, k, lamps) in FRONTS.items():
    book.put(name, *(make(i, **k) for i in range(3)), extras=warm(*lamps), **ONE)
BACK = {
    'back_a': dict(wall=CREAM, roof=BROWN, w=5.4, d=9.0, h=3.3, rise=1.3, along='x', seed=1),
    'back_b': dict(wall=PALEBLUE, roof=TILE_, w=5.8, d=8.5, h=3.3, rise=2.0, along='x', tiled=True, seed=2),
    'back_c': dict(wall=WHITE_, roof=TEAL, w=4.8, d=10.5, h=3.3, rise=1.0, along='y', tank_=True, seed=3),
    'back_d': dict(wall=CORAL, roof=GALV, w=5.2, d=9.5, h=3.3, rise=1.1, along='y', seed=4),
    'back_e': dict(wall=MINT, roof=BROWN, w=4.8, d=10.0, h=3.2, rise=1.1, along='y', floors=2, tank_=True, yard=False, seed=5),
    'back_f': dict(wall=OCHRE, roof=TILE_, w=5.6, d=8.5, h=3.2, rise=1.9, along='x', tiled=True, floors=2, yard=False, seed=6),
}
for name, k in BACK.items():
    book.put(name, *(simple(i, **k) for i in range(3)), rays=16, reach=2.0, **BRIGHT)
book.put('public', *(public(i) for i in range(3)), extras=warm((0, 1.0, 3.2, 'tube', 1.0), (-5, 1.0, 3.2, 'tube', .8), (5, 1.0, 3.2, 'tube', .8)), rays=16, reach=2.0, **BRIGHT)
book.save()
