"""
Lăng Cô and the far shore: ten houses, church, pagoda, road bridge, jetty, oyster racks, stilt hut, mast, lighthouse.
  tools/heavy.sh blender -b -t 3 --factory-startup --python blender/environments/landmarks/village.py
Front towards -Y, origin on the ground in the middle of the footprint. Seen from 800 m and more: shapes and colour first.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

book = Book('village')
ORANGE, MAROON, OLD, SLATE = srgb('#e0b8a4'), srgb('#a98586'), srgb('#b3aca4'), srgb('#8f9aa3')
RUSTY, GREY, TEAL = srgb('#b8886c'), srgb('#cfcfca'), srgb('#7fb0b5')
CONC = St('concrete', (1.05, 1.03, .99), moss=.12)


def balcony(p, x0, x1, y0, y1, z, posts, lod, col=TRIM):
    p.box(((x0 + x1) / 2, (y0 + y1) / 2, z - .16), (x1 - x0, y1 - y0, .16), col)
    if lod == 0:
        for x in posts:
            p.box((x, y0 + .14, 0), (.24, .24, z), col, skip='TB')
        p.box(((x0 + x1) / 2, y0 + .06, z + .82), (x1 - x0, .10, .09), col)
        for x in np.arange(x0 + .12, x1, .42):
            p.box((x, y0 + .06, z), (.10, .08, .82), col, skip='TBN')
    else:
        p.box(((x0 + x1) / 2, y0 + .06, z), (x1 - x0, .08, .9), col.but(tint=col.tint * .85), skip='B')


# ------------------------------------------------------------------------------------------------ houses

def beach_house(wall, roof, shut, lod):
    """Two storeys, tiled hip roof, deep veranda upstairs with square columns, a dormer."""
    p = Part()
    w = St('render', wall)
    body(p, -4, 4, -3, 5, 0, 6.4, w)
    st = St('tile', roof)
    hip(p, -4, 4, -4.6, 5, 6.4, 2.7, st, .7, lod)
    balcony(p, -4, 4, -4.6, -3, 3.4, (-3.8, -1.3, 1.3, 3.8), lod)
    if lod == 0:
        for x in (-3.8, -1.3, 1.3, 3.8):
            p.box((x, -4.45, 3.4), (.24, .24, 2.8), TRIM, skip='TB')
        for x in (-2.6, 2.6):
            opening(p, 'S', x, .75, 1.3, 1.7, 'casement', -3, shut)
        for x in (-2.6, 0, 2.6):
            opening(p, 'S', x, 3.5, 1.25, 2.2, 'open', -3, shut)
        opening(p, 'S', 0, .1, 1.7, 2.5, 'door', -3, shut)
        for y in (-1, 2.5):
            for z in (.9, 4.0):
                opening(p, 'E', y, z, 1.2, 1.5, 'shutters', 4, shut); opening(p, 'W', y, z, 1.2, 1.5, 'shutters', -4, shut)
        q = Part()
        gable(q, -.8, .8, -1.2, 1.6, 0, .75, st, w, .2, 'y', 1)
        q.box((0, .2, -1.2), (1.6, 2.8, 1.2), w, skip='B')
        opening(q, 'S', 0, -.55, .9, .9, 'arch', -1.2)
        p += q.move(0, -2.6, 8.0)
    else:
        for x in (-2.6, 0, 2.6):
            opening(p, 'S', x, 3.5, 1.4, 2.1, 'open', -3, shut)
        opening(p, 'S', 0, .3, 6.5, 2.1, 'flats', -3)
        for y in (-1, 2.5):
            for z in (.9, 4.0):
                opening(p, 'E', y, z, 1.2, 1.5, 'shutters', 4, shut); opening(p, 'W', y, z, 1.2, 1.5, 'shutters', -4, shut)
    return p


def tube_house(wall, floors, lod, top='tin'):
    """Narrow and deep, bare side walls, a coloured front with balconies, roof terrace with tank."""
    p = Part()
    front = St('render', wall)
    w = St('render', .45 * np.array(srgb('#c4bfb5')) + .5 * np.array(wall), moss=.05)
    h = 3.35
    H = h * floors
    X, Y0, Y1 = 2.3, -6.5, 6.5
    body(p, -X, X, Y0, Y1, 0, H, w)
    p.box((0, Y0 - .04, .5), (2 * X + .06, .12, H - .5 + .7), front)
    for f in range(floors):
        z = f * h
        if f == 0:
            opening(p, 'S', 0, .12, 3.6, 2.7, 'roller' if floors % 2 else 'shop', Y0 - .1)
        else:
            if lod == 0:
                balcony(p, -X, X, Y0 - 1.1, Y0, z, (), lod, front)
            opening(p, 'S', -.55, z + .1, 2.2, 2.5, 'glassdoor' if f % 2 else 'sliding', Y0 - .1)
        for y in (-3.4, .2, 3.8):                               # small windows on the side lanes, none quite regular
            if (f + int(y > 0) + int(y > 2)) % 2:
                opening(p, 'E', y, z + 1.2, .95, 1.15, 'casement', X)
                opening(p, 'W', -y + .5, z + 1.2, .95, 1.15, 'vents' if f == 0 else 'casement', -X)
        if f:                                                   # the edge of the floor slab shows in the render
            for s in (-1, 1):
                y = s * (X + .02)
                q = [(y, s * Y0, z - .1), (y, s * Y1, z - .1), (y, s * Y1, z + .12), (y, s * Y0, z + .12)]
                p.add(q, w.but(tint=np.array(w.tint) * .8))
    if lod == 0:                                              # parapet, stair hut and sheet roof on the terrace
        for s in (-1, 1):
            p.box((s * (X - .07), 0, H), (.14, 2 * Y1, .9), w, skip='B')
        p.box((0, Y1 - .07, H), (2 * X, .14, .9), w, skip='B')
    p.box((.2, 3.6, H), (3.2, 3.4, 2.4), w, skip='B')
    if top == 'tin':
        c = St('tin', RUSTY if floors % 2 else TEAL)
        p.add([(-X - .2, -2.5, H + 2.35), (X + .2, -2.5, H + 2.35), (X + .2, 5.7, H + 2.8), (-X - .2, 5.7, H + 2.8)], c)
        if lod == 0:
            p.add([(-X - .2, 5.7, H + 2.76), (X + .2, 5.7, H + 2.76), (X + .2, -2.5, H + 2.31), (-X - .2, -2.5, H + 2.31)], St('tin', (.3, .3, .3)))
            for s in (-1, 1): p.box((s * (X - .1), -2.3, H), (.09, .09, 2.35), St('steel'), skip='TB')
    tank(p, 0, 4.2 if top == 'tin' else 3.6, H + (2.75 if top == 'tin' else 2.4), lod)
    return p


def cottage(wall, roof, lod, tile=True):
    """One storey, ridge parallel to the lane, a low lean-to over the porch."""
    p = Part()
    w = St('render', wall, moss=.1)
    body(p, -4.6, 4.6, -2.4, 3.2, 0, 3.0, w)
    st = St('tile' if tile else 'tin', roof)
    gable(p, -4.6, 4.6, -2.4, 3.2, 3.0, 1.75, st, w, .5, 'x', lod)
    lean = St('tin', RUSTY)
    p.add([(-4.9, -4.5, 2.25), (4.9, -4.5, 2.25), (4.9, -2.3, 2.85), (-4.9, -2.3, 2.85)], lean)
    if lod == 0:
        p.add([(-4.9, -2.3, 2.80), (4.9, -2.3, 2.80), (4.9, -4.5, 2.20), (-4.9, -4.5, 2.20)], St('tin', (.3, .3, .3)))
        for x in (-4.6, -1.6, 1.6, 4.6):
            p.box((x, -4.3, 0), (.14, .14, 2.3), St('render', srgb('#d9d4c8')), skip='TB')
        p.box((0, -3.5, -1.0), (9.6, 2.2, 1.12), St('render', srgb('#a49f95'), moss=.2), skip='B')
        opening(p, 'S', 0, .15, 1.7, 2.3, 'door', -2.4, (.55, .75, .72))
        for x in (-2.9, 2.9):
            opening(p, 'S', x, .9, 1.4, 1.4, 'shutters', -2.4, (.45, .66, .78))
            opening(p, 'N', x, .9, 1.2, 1.2, 'casement', 3.2)
        opening(p, 'E', .6, 1.0, 1.1, 1.2, 'vents', 4.6); opening(p, 'W', .6, 1.0, 1.1, 1.2, 'vents', -4.6)
    else:
        opening(p, 'S', 0, .4, 7.6, 1.8, 'flats', -2.4, (.6, .7, .72))
        opening(p, 'E', .6, 1.0, 1.1, 1.2, 'vents', 4.6); opening(p, 'W', .6, 1.0, 1.1, 1.2, 'vents', -4.6)
    return p


def hut(roof, lod):
    """Fishermen's shed: timber or sheet walls under a flat pitch of rusty sheets."""
    p = Part()
    w = St('wood', srgb('#8f8578'), moss=.1)
    p.box((0, 0, -1.0), (6.4, 4.6, 3.3), w, skip='BT')
    st = St('tin', roof)
    p.add([(-3.7, -2.9, 2.15), (3.7, -2.9, 2.15), (3.7, 2.8, 2.95), (-3.7, 2.8, 2.95)], st)
    if lod == 0:
        p.add([(-3.7, 2.8, 2.9), (3.7, 2.8, 2.9), (3.7, -2.9, 2.1), (-3.7, -2.9, 2.1)], St('tin', (.3, .3, .3)))
        opening(p, 'S', -1.2, .1, 1.5, 1.9, 'dark', -2.3)
        opening(p, 'S', 1.6, .8, 1.2, .9, 'shutters', -2.3, (.5, .5, .45))
        for x, y, c in ((3.6, -1.4, '#2f62a8'), (3.7, -.4, '#3b8f7a')):
            p.cyl((x, y, 0), (x, y, .85), .29, n=8, st=St('paint', c), caps='1')
    return p


def villa(lod):
    """Pale yellow, two-tier maroon hipped roof, on the lagoon side of the tip."""
    p = Part()
    w = St('render', srgb('#e3d3a2'))
    st = St('tile', MAROON)
    body(p, -6, 6, -5, 5, 0, 3.7, w)
    hip(p, -6, 6, -5, 5, 3.7, 3.4, st, .9, lod)
    p.box((0, 0, 4.6), (6.6, 5.4, 2.7), w, skip='B')
    hip(p, -3.3, 3.3, -2.7, 2.7, 7.3, 2.1, st, .8, lod)
    for x in (-4, -1.4, 1.4, 4):
        opening(p, 'S', x, .5, 1.5, 2.3, 'arch', -5)
    for x in (-2, 0, 2):
        opening(p, 'S', x, 5.4, 1.2, 1.5, 'shutters', -2.7, (.5, .66, .62))
    if lod == 0:
        for y in (-2.5, .5, 3.2):
            opening(p, 'E', y, .8, 1.2, 1.6, 'shutters', 6, (.5, .66, .62)); opening(p, 'W', y, .8, 1.2, 1.6, 'shutters', -6, (.5, .66, .62))
        for x in (-2.4, 2.4):
            p.box((x, -6.6, 0), (.34, .34, 3.2), TRIM, skip='TB')
        p.box((0, -6.0, 3.1), (5.6, 2.2, .30), TRIM)
    return p


def eatery(lod):
    """Seafood place on posts over the edge of the lagoon: long thatch-coloured roof, open sides, blue rail."""
    p = Part()
    th = St('weave', (1.15, 1.32, 1.7))
    deck = St('wood', srgb('#8d8072'))
    p.box((0, 0, 1.0), (18, 8, .22), deck)
    for x in np.linspace(-8.4, 8.4, 5 if lod == 0 else 3):
        for y in (-3.6, 3.6):
            p.box((x, y, -4), (.2, .2, 7.4), deck, skip='TB')
    gable(p, -9, 9, -4, 4, 3.6, 2.6, th, th, .9, 'x', lod)
    if lod == 0:
        for y in (-3.9, 3.9):
            for z in (1.7, 2.1):
                p.box((0, y, z), (18, .07, .09), St('paint', '#2f6f9f'))
        for x in np.linspace(-7, 7, 6):
            p.box((x, 0, 1.22), (1.1, 2.6, .72), St('paint', '#2f62a8' if int(x) % 2 else '#c8c2b4'), skip='B')
        opening(p, 'N', 5.5, 1.3, 4.5, 1.9, 'shop', 2.0)
        p.box((5.5, 2.6, 1.2), (5, 1.6, 2.2), St('render', srgb('#b9c9c4')), skip='B')
    return p


H = {
    'house_a': lambda l: beach_house(srgb('#e6e0d2'), ORANGE, (.45, .62, .80), l),
    'house_b': lambda l: beach_house(srgb('#c3cdd2'), MAROON, (.85, .85, .82), l),
    'house_c': lambda l: tube_house(srgb('#8fb9cf'), 3, l),
    'house_d': lambda l: tube_house(srgb('#e2cd96'), 2, l),
    'house_e': lambda l: tube_house(srgb('#cfe0c8'), 4, l, 'flat'),
    'house_f': lambda l: cottage(srgb('#ded2b4'), OLD, l),
    'house_g': lambda l: cottage(srgb('#8fc0dd'), ORANGE, l),
    'house_h': lambda l: cottage(srgb('#cfc7b8'), GREY, l, False),
    'house_i': lambda l: hut(RUSTY, l),
    'house_j': lambda l: hut(GREY, l),
}
for n, f in H.items():
    a = f(0)
    a.wear(lambda q, g: .16 * ramp(.6, .9, fbm(q, 2.5, 3)) if g.surf in ('tile', 'tin') else np.zeros(len(q)))
    book.put(n, a, f(1), rays=24, reach=2.4)
book.put('villa', villa(0), villa(1), rays=24, reach=2.4)
book.put('eatery', eatery(0), eatery(1), rays=24, reach=2.4, ground=None)


def garden(kind, lod=0):
    """What lies between the houses: a wall with a gate, hedge, vegetable beds, banana clumps, nets on a line."""
    p = Part()
    r = np.random.default_rng(kind)
    wall = St('render', srgb('#d5cfc2'), moss=.3)
    for a, b in (((-5, -4), (-1, -4)), ((1, -4), (5, -4)), ((5, -4), (5, 4)), ((-5, 4), (-5, -4))):
        a, b = np.array([*a, 0.]), np.array([*b, 0.])
        c, sz = (a + b) / 2, np.abs(b - a) + .14
        if kind % 2 == 0:
            p.box((c[0], c[1], -.8), (sz[0], sz[1], 1.9), wall, skip='B')
        else:
            p.box((c[0], c[1], -.8), (sz[0] + .5, sz[1] + .5, 1.8), St('hedge', (.55, .58, .5)), skip='B')
    for s in (-1, 1):
        p.box((s * 1.15, -4, -.8), (.34, .34, 2.9), wall, skip='B')
    for i in range(4):
        p.box((-3 + i * 1.5, 1.6, -.1), (.8, 3.2, .34), St('hedge', (.75 + .1 * (i % 2), .8, .5)), skip='B')
    if lod == 0:
        for _ in range(5):
            x, y = r.uniform(-4.3, 4.3), r.uniform(-3, 3.6)
            sprig(p, ('banana', 'banana', 'shrub')[_ % 3], (x, y, 0), r.uniform(1.6, 2.5), turn=r.uniform(0, 180), cards=2, tilt=10)
        p.cyl((-4.2, 3.3, 0), (-4.2, 3.3, 2.1), .04, n=4, st=St('wood', '#8d8072')); p.cyl((3.8, 3.3, 0), (3.8, 3.3, 2.1), .04, n=4, st=St('wood', '#8d8072'))
    return p


book.put('garden_a', garden(2), garden(2, 1), rays=16, reach=1.5)
book.put('garden_b', garden(3), garden(3, 1), rays=16, reach=1.5)


# ------------------------------------------------------------------------------------------------ church and pagoda

def church(lod=0):
    """One slim square tower with a steep pale-yellow spire, the long tiled nave behind it."""
    p = Part()
    cream, spire = St('render', srgb('#eae2d0')), St('render', srgb('#e2d5b4'))
    w = 2.3
    body(p, -w, w, -2, 2.6, 0, 15.2, cream, .9)
    for z in (5.2, 10.2, 15.0):
        p.box((0, .3, z), (2 * w + .5, 5.1, .34), TRIM)
    for sx in (-1, 1):
        for sy in (-1.95, 2.55):
            p.box((sx * (w - .12), sy, .8), (.62, .62, 14.4), TRIM, skip='TB')
    b = [(-w - .1, -2.1, 15.3), (w + .1, -2.1, 15.3), (w + .1, 2.7, 15.3), (-w - .1, 2.7, 15.3)]
    for i in range(4):
        p.add([b[i], b[(i + 1) % 4], (0, .3, 22.6)], spire)
    p.box((0, .3, 22.4), (.13, .13, 1.9), St('paint', '#f4f2ea')); p.box((0, .3, 23.5), (.95, .13, .13), St('paint', '#f4f2ea'))
    if lod == 0:
        for sx in (-1, 1):
            for sy in (-1.95, 2.55):
                p.frustum((sx * (w - .1), sy, 15.3), (.55, .55), (.05, .05), 1.9, spire, skip='B')
    opening(p, 'S', 0, .9, 1.9, 3.3, 'arch', -2)
    opening(p, 'S', 0, 6.2, 2.1, 2.1, 'rose', -2)
    for f, pl, c in (('S', -2, 0), ('N', 2.6, 0), ('E', w, .3), ('W', -w, .3)):
        opening(p, f, c, 11.3, 1.5, 2.8, 'shutters', pl, (.5, .48, .42))
    body(p, -5, 5, 2.6, 27, 0, 6.4, cream)
    q = Part()
    gable(q, -12.2, 12.2, -5, 5, 6.4, 3.9, St('tile', srgb('#c49c8c')), cream, .5, 'x', lod)
    p += q.turn(90).move(0, 14.8, 0)
    for y in np.linspace(5, 25, 6 if lod == 0 else 3):
        opening(p, 'E', y, 1.6, 1.4 if lod == 0 else 2.6, 3.2, 'arch', 5); opening(p, 'W', y, 1.6, 1.4 if lod == 0 else 2.6, 3.2, 'arch', -5)
        if lod == 0:
            for s in (-1, 1):
                p.box((s * 5.15, y + 2.0, -.5), (.5, .6, 6.2), TRIM, skip='B')
    return p


book.put('church', church(), church(1), rays=30, reach=3.0)


def curved_roof(p, e, d, z, h, m, st, trim, lod, lift=.5):
    """Skirt of a temple roof: eaves e x d, narrowing to m, corners swept up."""
    k = 6 if lod == 0 else 2
    rise = lambda t: lift * abs(t) ** 3
    for r in range(4):
        a, b = (e, d) if r % 2 == 0 else (d, e)
        ma, mb = (m[0], m[1]) if r % 2 == 0 else (m[1], m[0])
        T = np.linspace(-1, 1, k + 1)
        rows = [[(a * t, -b, z + rise(t)) for t in T], [((a * .5 + ma * .5) * t, -(b * .5 + mb * .5), z + h * .40 + rise(t) * .35) for t in T], [(ma * t, -mb, z + h) for t in T]]
        q = Part().grid(rows, st)
        if lod == 0:
            q.grid([rows[0], [(x, y, zz - .16) for x, y, zz in rows[0]]], trim, flip=True)
            q.grid([[(x, y, zz - .16) for x, y, zz in row] for row in rows[:2]], trim.but(tint=trim.tint * .5), flip=True)
        p += q.turn(90 * r)


def pagoda(lod=0):
    """Small temple: yellow walls, red columns, two tiers of curved tile roof with dragons, a three-door gate in front."""
    p = Part()
    yel, red, tile = St('render', srgb('#d6b978')), St('paint', '#9c2a1d'), St('tile', srgb('#d69a86'), smooth=30)
    rim = St('render', srgb('#8f8a80'))
    p.box((0, 0, -1.5), (15, 12.5, 2.4), St('dressed', moss=.2), top=St('paving'), skip='B')
    body(p, -5, 5, -3, 4.4, .9, 4.6, yel, .2)
    n = 6 if lod == 0 else 2
    for x in np.linspace(-6, 6, n):
        for y in (-4.7, 5.2):
            p.cyl((x, y, .9), (x, y, 4.4), .20, n=7 if lod == 0 else 4, st=red)
    curved_roof(p, 7.6, 6.6, 4.3, 1.9, (3.7, 2.7), tile, rim, lod, .7)
    p.box((0, 0, 6.0), (7.2, 5.2, 1.0), yel, skip='B')
    curved_roof(p, 5.0, 4.0, 6.7, 1.3, (3.0, 1.4), tile, rim, lod, .6)
    g = Part()
    gable(g, -3.0, 3.0, -1.4, 1.4, 7.95, 1.35, tile, yel, .15, 'x', lod)
    p += g
    p.box((0, 0, 9.25), (6.2, .34, .34), rim)
    for s in (-1, 1):
        c = [(s * (3.05 + .5 * np.sin(q)), 0, 9.45 + .85 * q / 2.4) for q in np.linspace(0, 2.4, 6 if lod == 0 else 3)]
        p.sweep(c, [(.09, -.16), (.09, .16), (-.09, .16), (-.09, -.16)], rim, caps=True, up=np.array([0, 1., 0]))
    for x in (-3.2, 0, 3.2):
        opening(p, 'S', x, 1.1, 2.5, 2.9, 'temple', -3)
    # Gate with three openings.
    for x, w, h in ((0, 3.0, 4.6), (-3.1, 2.0, 3.3), (3.1, 2.0, 3.3)):
        y = -11.5
        for s in (-1, 1):
            p.box((x + s * w / 2, y, -1), (.55, .9, h + 1), yel, skip='B')
        p.box((x, y, h - .7), (w, .8, .7), yel)
        q = Part()
        curved_roof(q, w / 2 + .75, .95, h, .75, (w / 2 - .2, .12), tile, rim, lod, .28)
        p += q.move(x, y, 0)
    if lod == 0:
        for s in (-1, 1):
            p.box((s * 7.2, -11.5, -1), (6, .3, 2.6), yel, skip='B')
        for x, y, k in ((-6.6, -8, 1.9), (6.4, -7.6, 2.2)):
            sprig(p, 'shrub', (x, y, 0), k, turn=x * 40, cards=3)
    p.wear(lambda q, f: .2 * ramp(.55, .85, fbm(q, 2.0, 15)) if f.surf in ('tile', 'dressed') else np.zeros(len(q)))
    return p


book.put('pagoda', pagoda(), pagoda(1), rays=30, reach=2.6)


# ------------------------------------------------------------------------------------------------ bridge

def span(lod=0):
    """30 m of the road bridge along X, z = 0 on the road surface."""
    p = Part()
    con = St('render', srgb('#b4b2ac'))
    ln = 30.0
    p.box((0, 0, -.32), (ln, 10.6, .30), con, top=St('render', srgb('#5c5b59')), skip='EW')
    for y in ((-3.9, -1.3, 1.3, 3.9) if lod == 0 else (-3.4, 3.4)):
        p.box((0, y, -1.85), (ln - .25, .62 if lod == 0 else 1.6, 1.55), con, skip='T')
    for s in (-1, 1):
        p.box((0, s * 5.2, -.05), (ln, .30, .72), con, skip='EWB')
        if lod == 0:
            p.box((0, s * 5.2, .92), (ln, .09, .09), St('steel', (1.2, 1.2, 1.2)), skip='EW')
            for x in np.arange(-14, 15, 2.8):
                p.box((x, s * 5.2, .66), (.08, .08, .3), St('steel'), skip='TB')
    if lod == 0:
        for z, w in ((.0, .14),):
            for x in np.arange(-13.5, 15, 6.0):
                p.box((x, 0, -.018), (2.4, w, .02), St('paint', '#e8e4d8'), skip='B')
    st = St('steel', (1.1, 1.1, 1.1))
    for s, x in ((-1, -7.5), (1, 7.5)):
        p.cyl((x, s * 5.2, .6), (x, s * 5.2, 8.2), .10, .06, n=5 if lod == 0 else 3, st=st)
        p.box((x, s * 4.35, 8.15), (.12, 1.9, .10), st)
        picture(p, 'train', 'lamp', [(x - .22, s * 3.6 - .3, 8.14), (x - .22, s * 3.6 + .3, 8.14), (x + .22, s * 3.6 + .3, 8.14), (x + .22, s * 3.6 - .3, 8.14)])
    return p


def bridge_pier(lod=0):
    p = Part()
    con = St('render', srgb('#a9a7a0'), moss=.10)
    n = 14 if lod == 0 else 6
    p.frustum((0, 0, -3.05), (1.5, 4.0), (1.7, 9.4), 1.2, con, top=con)
    p.cyl((0, 0, -30), (0, 0, -3.0), 1.05, n=n, st=con)
    return p


book.put('bridge_span', span(), span(1), rays=16, reach=2.0, ground=None)
book.put('bridge_pier', bridge_pier(), bridge_pier(1), rays=16, reach=2.0, ground=None)


# ------------------------------------------------------------------------------------------------ on the water

def jetty(lod=0):
    """8 m of plank walk along Y, z = 0 is the water."""
    p = Part()
    wd = St('wood', srgb('#8f8475'))
    p.box((0, 0, 1.0), (1.7, 8, .12), wd.but(rot=True))
    for y in (-3, 0, 3):
        for x in (-.8, .8):
            p.cyl((x, y, -4), (x + .03, y, 1.0 + (.9 if (y != 0) else .15)), .08, n=5 if lod == 0 else 3, st=wd.but(tint=wd.tint * .6))
        if lod == 0:
            p.box((0, y, .84), (1.9, .14, .16), wd)
    return p


def rack(lod=0):
    """A field of oyster frames, 16 x 11 m: posts in rows with rails just above the water."""
    p = Part()
    st = St('wood', srgb('#5d544a'))
    r = np.random.default_rng(4)
    for j, y in enumerate(np.linspace(-5, 5, 5 if lod == 0 else 3)):
        z = .34 + r.uniform(-.05, .05)
        p.box((0, y, z), (16, .10, .09), st, skip='B')
        for x in np.linspace(-7.8, 7.8, 9 if lod == 0 else 4):
            t = r.uniform(-.12, .12)
            p.cyl((x, y, -2.5), (x + t, y + r.uniform(-.1, .1), z + r.uniform(.1, .75)), .05 if lod == 0 else .08, n=4 if lod == 0 else 3, st=st)
    for x in (-5.2, 0, 5.2):
        p.box((x, 0, .42), (.09, 10.4, .08), st, skip='B')
    return p


def stilt(lod=0):
    """Watch hut on stilts in the lagoon."""
    p = Part()
    wd, th = St('wood', srgb('#7c7063')), St('weave', (1.05, 1.2, 1.5))
    p.box((0, 0, 1.5), (4.6, 3.8, .14), wd)
    for x in (-2, 2):
        for y in (-1.6, 1.6):
            p.cyl((x, y, -4), (x, y, 3.6), .08, n=5 if lod == 0 else 3, st=wd)
    p.box((.4, .3, 1.64), (3.0, 2.6, 1.7), St('wood', srgb('#8b7d6b')), skip='B')
    gable(p, -2.3, 2.3, -1.9, 1.9, 3.35, 1.15, th if lod == 0 else th, wd, .45, 'x', lod)
    if lod == 0:
        opening(p, 'S', .4, 1.7, 1.0, 1.4, 'dark', -1.0)
        p.sweep([(-2.4, -1.0, -.8), (-2.1, -1.0, 1.6)], [(.04, -.3), (.04, .3), (-.04, .3), (-.04, -.3)], wd, up=np.array([0, 1., 0]))
    return p


book.put('jetty', jetty(), jetty(1), rays=12, reach=1.5, ground=None)
book.put('rack', rack(), rack(1), bake=False)
book.put('stilt', stilt(), stilt(1), rays=16, reach=1.5, ground=None)


def mast(lod=0):
    """Phone mast, 52 m, red and white."""
    p = Part()
    H_ = 52
    n = 9 if lod == 0 else 4
    zs = np.linspace(0, H_, n + 1)
    hw = lambda z: 1.7 - 1.35 * z / H_
    for i in range(n):
        st = St('paint', '#b8382a' if i % 2 == 0 else '#e6e2d8')
        a, b = hw(zs[i]), hw(zs[i + 1])
        c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for j in range(4):
            k = (j + 1) % 4
            P, Q = (c[j][0] * a, c[j][1] * a, zs[i]), (c[j][0] * b, c[j][1] * b, zs[i + 1])
            R_, S_ = (c[k][0] * a, c[k][1] * a, zs[i]), (c[k][0] * b, c[k][1] * b, zs[i + 1])
            for u, v, w in ((P, Q, .16), (P, S_, .08), (R_, Q, .08)):
                u, v = np.array(u), np.array(v)
                t = np.array([c[k][0] - c[j][0], c[k][1] - c[j][1], 0.]) / 2
                if lod and w < .1: w = .12
                p.add([u - t * w, u + t * w, v + t * w, v - t * w], st); p.add([v - t * w, v + t * w, u + t * w, u - t * w], st)
    for k in range(3):
        a = k * 2.1
        p.box((.8 * np.cos(a), .8 * np.sin(a), H_ - 4), (.35, .35, 2.4), St('paint', '#e6e2d8'))
    p.cyl((0, 0, H_), (0, 0, H_ + 3), .05, n=4, st=St('steel'))
    p.box((0, 0, -1.5), (4.4, 4.4, 1.6), CONC, skip='B')
    return p


book.put('mast', mast(), mast(1), bake=False)


# ------------------------------------------------------------------------------------------------ lighthouse

def lighthouse(lod=0):
    """White tower with a red lantern on the headland, the keeper's house at its foot."""
    p = Part()
    n = 20 if lod == 0 else 8
    wh, red = St('render', srgb('#ece8dd'), smooth=40), St('paint', '#b8301f', smooth=40)
    p.cyl((0, 0, -4), (0, 0, .8), 3.4, 3.1, n=n, st=St('dressed', moss=.25), caps='1')
    for z0, z1, st in ((.8, 6.0, wh), (6.0, 8.2, red), (8.2, 12.6, wh)):
        r = lambda z: 2.35 - .062 * z
        p.cyl((0, 0, z0), (0, 0, z1), r(z0), r(z1), n=n, st=st)
    p.lathe([(1.6, 12.4), (2.35, 12.9), (2.45, 13.15), (2.45, 13.3), (1.2, 13.32)], n, wh)
    if lod == 0:
        for k in range(16):
            a = k * np.pi / 8
            p.cyl((2.32 * np.cos(a), 2.32 * np.sin(a), 13.3), (2.32 * np.cos(a), 2.32 * np.sin(a), 14.25), .03, n=3, st=red)
    p.lathe([(2.29, 14.2), (2.36, 14.2), (2.36, 14.28), (2.29, 14.28), (2.29, 14.2)], n, red)
    p.cyl((0, 0, 13.3), (0, 0, 14.0), 1.15, n=n, st=red)
    glass = Part()
    for k in range(8):
        a0, a1 = k * np.pi / 4, (k + 1) * np.pi / 4
        c = lambda a, z: (1.08 * np.cos(a), 1.08 * np.sin(a), z)
        picture(glass, 'train', 'lamp', [c(a0, 14.0), c(a1, 14.0), c(a1, 15.7), c(a0, 15.7)], (1, .95, .8), (.3, .3, .7, .7))
        glass.box((1.12 * np.cos(a0), 1.12 * np.sin(a0), 14.0), (.09, .09, 1.7), red, skip='TB')
    p += glass
    p.lathe([(1.45, 15.65), (1.5, 15.8), (.9, 16.5), (.16, 16.95), (.14, 17.3), (0, 17.45)], n, red)
    for z in (3.2, 9.4):
        q = Part()
        opening(q, 'S', 0, z, .8, 1.5, 'arch', -(2.35 - .062 * z) + .04)
        p += q
    # Keeper's house.
    q = Part()
    w = St('render', srgb('#e2d6b8'))
    body(q, -4, 4, -2.6, 2.6, 0, 3.1, w)
    gable(q, -4, 4, -2.6, 2.6, 3.1, 1.6, St('tile', ORANGE), w, .5, 'x', lod)
    opening(q, 'S', 0, .2, 1.2, 2.2, 'door', -2.6, (.5, .7, .75))
    for x in (-2.4, 2.4): opening(q, 'S', x, .9, 1.2, 1.4, 'shutters', -2.6, (.5, .7, .75))
    p += q.turn(-24).move(8.4, 4.2, 0)
    p.wear(lambda q, f: .14 * ramp(.6, .9, fbm(q, 2.4, 19)) if f.surf in ('render', 'tile') else np.zeros(len(q)))
    return p


book.put('lighthouse', lighthouse(), lighthouse(1), rays=24, reach=2.4)
book.save()
