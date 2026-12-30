"""
Nine houses of the country, put together from housekit.py: earth, planks, stilts and painted render.
  blender/environments/landmarks/build.sh houses.py
Front towards -Y, origin on the ground in the middle of the footprint; the base reaches 1.5 m into the ground.
Lamps come with the models. `board` is the shop sign of house_shop.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from housekit import *  # noqa: E402,F403

book = Book('houses', named=True)


def put(name, make, lamps):
    book.put(name, *(make(i) for i in range(3)), rays=32, reach=2.4, extras={'lamps': [lamp(*q) for q in lamps]})


# Rammed earth under grey tiles, deep eaves on posts, maize drying: the plateau of Đồng Văn.
A = House(w=10.4, d=6.2, h=2.9, wall='earth', gable='plank', roof='greytile', rise=2.3, eaves=(1.5, .8, .75), posts=5, floor=.45, maize=True, seed=3,
          holes=[Hole('S', 0, 'open'), Hole('S', -3.1, 'bars'), Hole('S', 3.1, 'bars'), Hole('E', .3, 'shutter'), Hole('N', -2, 'shutter')])
put('house_earth_a', A.build, [(0, -2.8, 2.2, 'warm', .8)])


def earth_small(lod):
    """The smaller one with fibre cement and a kitchen of planks leaning on it."""
    h = House(w=7.4, d=5.2, h=2.6, wall='earth', roof='fibro', rise=1.75, eaves=(.95, .6, .5), floor=.35, seed=8, holes=[Hole('S', .7, 'door'), Hole('S', -1.7, 'bars'), Hole('W', 0, 'shutter')])
    p = h.build(lod)
    k = Part()
    st = WALLS['plank']
    x0, x1, y0, y1 = 3.7, 6.3, -1.7, 2.3
    k.box(((x0 + x1) / 2, (y0 + y1) / 2, -1.5), (x1 - x0 + .3, y1 - y0 + .4, 1.7), STONE, top=St('render', srgb('#a39a8c'), moss=.15), skip='B')
    k.box(((x0 + x1) / 2, (y0 + y1) / 2, .2), (x1 - x0, y1 - y0, 1.85), st, skip='TBW')
    k.add([(x1, y0, 2.05), (x1, y1, 2.05), (x0, y1, 2.75), (x0, y1, 2.05)], st) if lod < 2 else None
    for y, s in ((y0, 1), (y1, -1)):
        t = [(x0, y, 2.05), (x1, y, 2.05), (x0, y, 2.72)]
        k.add(t if s > 0 else [t[1], t[0], t[2]], st)
    k.add([(4.4, y0 - .02, .22), (5.3, y0 - .02, .22), (5.3, y0 - .02, 1.9), (4.4, y0 - .02, 1.9)], DARK)
    r = Part()
    sheet(r, -(y1 + .4), -(y0 - .5), -(x1 + .5), 1.93, -(x0 - .1), 2.86, St('tin', srgb('#a1705a')))
    k += r.turn(90)
    if lod == 0:                                         # stones hold the sheets down
        for x, y in ((5.6, -1.2), (4.6, .4), (5.8, 1.7)):
            q = Part().lathe([(.0, 0), (.14, .02), (.13, .11), (.0, .16)], 6, St('masonry', (.85, .83, .8), moss=.35, smooth=30))
            k += q.move(x, y, 2.86 - (x - x0 + .1) / 3.1 * .93)
    p += k
    return p


put('house_earth_b', earth_small, [(.7, -3.0, 2.1, 'warm', .7)])

# Planks of cypress and pine under a wide low roof, for cold and wind: Mù Cang Chải, Sa Pa.
C = House(w=10.0, d=6.6, h=2.05, wall='plank', roof='fibro', roof_tint=(.72, .72, .70), rise=2.45, eaves=(1.0, .9, .7), floor=.30, seed=5,
          holes=[Hole('S', -.6, 'open', w=1.35, h=1.75), Hole('S', 3.2, 'bars', w=.7, h=.55, z=.95), Hole('E', 0, 'door', w=1.0, h=1.7), Hole('N', 2, 'shutter', w=.6, h=.55)])
put('house_plank', C.build, [(-.6, -3.5, 1.9, 'warm', .7)])


def stilt_big(lod):
    """House of the Thái: a long gallery in front, a high roof of thatch that comes round the ends, wood stacked below."""
    h = House(w=10.4, d=6.8, h=2.35, wall='plank', roof='thatch', rise=3.0, eaves=(.9, .9, .9), hip=1.9, floor=2.15, stilts=True, gallery=1.45, rail=True, posts=6, seed=12,
              holes=[Hole('S', -2.9, 'open', w=1.1), Hole('S', -.4, 'bars', w=1.5, h=1.0, z=.65), Hole('S', 2.4, 'bars', w=1.5, h=1.0, z=.65), Hole('E', .4, 'bars', w=1.2, h=.9, z=.7), Hole('W', .6, 'shutter')])
    p = h.build(lod)
    if lod < 2:
        g = np.random.default_rng(2)
        for x in (1.6, 3.4):                              # firewood in the shade below
            p.box((x, 1.6, 0), (1.5, .55, 1.1), St('bark', (.8, .72, .62)), skip='B')
        if lod == 0:
            for i in range(26):
                x, z = 1.0 + (i % 13) * .245, .12 + (i // 13) * .5 + g.uniform(0, .3)
                p.cyl((x, 1.28, z), (x, 1.40, z), .10, n=6, st=St('wood', srgb('#b38a58') * g.uniform(.7, 1.1)), caps='0')
    return p


put('house_stilt_a', stilt_big, [(-1.6, -2.4, 4.2, 'warm', .8), (2.6, -2.4, 4.2, 'warm', .6)])

E = House(w=7.2, d=5.4, h=2.3, wall='bamboo', gable='plank', roof='tin', rise=1.7, eaves=(.8, .6, .6), floor=1.65, stilts=True, gallery=1.2, rail=True, posts=4, stairs='', seed=21,
          holes=[Hole('S', 0, 'open', w=1.0), Hole('S', 2.1, 'bars', w=.9, h=.8), Hole('W', 0, 'bars', w=.9, h=.8), Hole('E', .3, 'shutter')])
put('house_stilt_b', E.build, [(.9, -2.0, 3.5, 'warm', .7)])


def coast(lod):
    """One storey of the coast, gable to the lane: a painted front that is higher than the roof, a porch of fibre cement on columns."""
    paint = srgb('#8fc3bb')
    h = House(w=5.4, d=9.0, h=3.2, wall='render', paint=srgb('#cfd3c2'), roof='tin', roof_tint=srgb('#8f9d9a'), rise=1.15, eaves=(.05, .05, .35), ridge='y', floor=.35, seed=31,
              holes=[Hole('E', -1.6, 'casement'), Hole('E', 2.2, 'casement'), Hole('W', 1.4, 'casement'), Hole('W', -2.4, 'vents')])
    p = h.build(lod)
    f, y = .35, -4.5
    q = Part()
    st = St('render', paint, moss=.04)
    out = [(-2.75, y - .10, f), (2.75, y - .10, f), (2.75, y - .10, 4.05), (1.5, y - .10, 4.05), (1.5, y - .10, 4.75), (-1.5, y - .10, 4.75), (-1.5, y - .10, 4.05), (-2.75, y - .10, 4.05)]
    q.poly(out, st)
    q.poly([(a, y + .08, c) for a, _, c in out[::-1]], st.but(tint=st.tint * .8))
    if lod < 2:
        for i in range(1, 8):
            a, b = np.array(out[i]), np.array(out[(i + 1) % 8])
            q.add([a, a + (0, .18, 0), b + (0, .18, 0), b][::-1], TRIM)
        q.box((0, y - .13, f), (5.55, .08, .75), St('render', srgb('#5b8f94'), moss=.2), skip='BN')
        for x0, x1, z in ((-2.85, -1.42, 4.02), (1.42, 2.85, 4.02), (-1.6, 1.6, 4.72)):
            q.box(((x0 + x1) / 2, y - .02, z), (x1 - x0, .34, .10), TRIM)
        for x in (-2.68, 2.68):
            q.box((x, y - .12, f), (.24, .12, 3.6), TRIM, skip='BN')
    opening(q, 'S', 0, f + .02, 1.9, 2.4, 'glassdoor', y - .13)
    opening(q, 'S', -1.85, f + .85, 1.0, 1.35, 'casement', y - .13, (.8, .95, 1))
    opening(q, 'S', 1.85, f + .85, 1.0, 1.35, 'casement', y - .13, (.8, .95, 1))
    if lod == 0:
        opening(q, 'S', 0, 3.75, .8, .8, 'rose', y - .11)
    # Porch.
    slab = St('render', srgb('#a8a297'), moss=.2)
    q.box((0, y - 1.3, -1.5), (5.8, 2.5, 1.5 + f * .8), slab, skip='BN')
    sheet(q, -2.95, 2.95, y - 2.55, 2.55, y - .10, 3.10, St('fibro', (1, 1, 1), moss=.1), t=.03)
    for x in (-2.6, 2.6):
        q.box((x, y - 2.3, f * .8), (.2, .2, 2.2), TRIM, skip='TB')
    q.box((0, y - 2.3, 2.44), (5.4, .14, .13), TRIM)
    if lod == 0:
        q.box((0, y - 2.62, 0), (1.8, .4, .16), slab, skip='B')
        for x, k in ((-2.3, '#a2512f'), (-1.75, '#3c5f86')):  # flower pots
            q.frustum((x, y - 2.0, f * .8), (.26, .26), (.36, .36), .3, St('paint', k), skip='B')
            sprig(q, 'shrub', (x, y - 2.0, f * .8 + .28), .7, turn=x * 60)
    p += q
    tank(p, 0, 3.4, 4.2, min(lod, 1)) if lod < 2 else None
    return p


put('house_coast', coast, [(0, -5.6, 2.35, 'tube', .8)])


def shop(lod):
    """Two storeys with a shop below and a balcony above, side walls bare, a shed roof and a tank on top."""
    p = Part()
    front, bare = St('render', srgb('#e3c07a'), moss=.05), St('render', srgb('#aaa598'), moss=.12)
    X, Y0, Y1, H = 2.6, -5.0, 5.0, 7.0
    p.box((0, 0, -1.5), (2 * X + .3, 2 * Y1 + .5, 1.65), St('render', srgb('#8f8c86'), moss=.3), skip='B')
    p.box((0, .05, .15), (2 * X, 2 * Y1 - .1, H - .15), bare, skip='BS')
    z = .15
    q = Part()
    pic = [('S', 0, .17, 4.2, 2.75, 'shop'), ('S', -.7, 3.72, 2.0, 2.4, 'glassdoor'), ('S', 1.55, 4.5, 1.1, 1.35, 'casement')]
    if lod == 0:
        holes = [[(at - w / 2, Y0, zz), (at - w / 2, Y0, zz + h), (at + w / 2, Y0, zz + h), (at + w / 2, Y0, zz)] for _, at, zz, w, h, _ in pic]
        q.poly([(-X - .05, Y0, z), (X + .05, Y0, z), (X + .05, Y0, H + .75), (-X - .05, Y0, H + .75)], front, holes=holes)
        for (_, at, zz, w, h, n), hole in zip(pic, holes):
            back = [(a, Y0 + .22, c) for a, _, c in hole]
            picture(q, 'facade', n, [back[0], back[3], back[2], back[1]])
            for i in range(4):
                j = (i + 1) % 4
                q.add([hole[i], hole[j], back[j], back[i]][::-1], front.but(tint=front.tint * .85))
            if zz > 1:
                q.box((at, Y0 - .03, zz + h), (w + .2, .1, .12), TRIM); q.box((at, Y0 - .03, zz - .1), (w + .2, .12, .1), TRIM)
    else:
        q.add([(-X - .05, Y0, z), (X + .05, Y0, z), (X + .05, Y0, H + .75), (-X - .05, Y0, H + .75)], front)
        for f, at, zz, w, h, n in pic:
            opening(q, f, at, zz, w, h, n, Y0)
    q.add([(X + .05, Y0 + .16, z), (-X - .05, Y0 + .16, z), (-X - .05, Y0 + .16, H + .75), (X + .05, Y0 + .16, H + .75)], bare)
    for s in (-1, 1):
        f = [(s * (X + .05), Y0, z), (s * (X + .05), Y0 + .16, z), (s * (X + .05), Y0 + .16, H + .75), (s * (X + .05), Y0, H + .75)]
        q.add(f if s > 0 else f[::-1], front)
    # Balcony with a rail of steel, the shop sign on its edge.
    q.box((0, Y0 - .55, 3.42), (2 * X + .1, 1.1, .20), TRIM)
    board = [(-2.0, Y0 - 1.13, 2.95), (2.0, Y0 - 1.13, 2.95), (2.0, Y0 - 1.13, 3.86), (-2.0, Y0 - 1.13, 3.86)]
    printed(q, 'board=stall', board)
    q.add([(a, b + .04, c) for a, b, c in board][::-1], St('steel', (.5, .5, .5)))
    if lod < 2:
        rail = St('paint', '#7d8a94')
        for zz in (.42, .95):
            q.box((0, Y0 - 1.06, 3.62 + zz), (2 * X, .04, .04), rail)
            for s in (-1, 1):
                q.box((s * X, Y0 - .55, 3.62 + zz), (.04, 1.05, .04), rail)
        if lod == 0:
            for x in np.linspace(-X, X, 23):
                q.box((x, Y0 - 1.06, 3.62), (.022, .022, .95), rail, skip='TB')
        # Awning over the pavement.
        c = St('cloth', srgb('#a8402f'), smooth=30)
        a = [(-2.5, Y0 - 2.3, 2.35), (2.5, Y0 - 2.3, 2.35), (2.5, Y0 - .02, 2.98), (-2.5, Y0 - .02, 2.98)]
        q.add(a, c); q.add([(x, y, zz - .02) for x, y, zz in a[::-1]], c.but(tint=c.tint * .5))
        for x in (-2.45, 2.45):
            q.cyl((x, Y0 - 2.25, 2.35), (x, Y0 - .02, 2.45), .018, n=4, st=ZINC)
    q.box((0, Y0 - 1.2, -1.5), (2 * X + .3, 2.4, 1.6), St('render', srgb('#9b968c'), moss=.2), skip='BN')
    # Roof: parapets, a shed roof over the stairs, the tank.
    for s in (-1, 1):
        q.box((s * (X - .07), .1, H), (.14, 2 * Y1 - .2, .75), bare, skip='B')
    q.box((0, Y1 - .07, H), (2 * X, .14, .75), bare, skip='B')
    if lod < 2:
        sheet(q, -X - .15, X + .15, -2.2, H + 2.0, 4.8, H + 2.5, St('tin', srgb('#a3705a')))
        for x in (-X + .1, X - .1):
            for y in (-2.0, 1.3, 4.6):
                q.box((x, y, H), (.08, .08, 2.0 + (y + 2.2) * .071), ZINC, skip='TB')
        q.box((.6, 3.3, H), (3.0, 2.8, 2.2), bare, skip='B')
        opening(q, 'E', -.8, 4.5, 1.0, 1.2, 'casement', X); opening(q, 'W', .8, 4.5, 1.0, 1.2, 'casement', -X)
        opening(q, 'E', 2.6, 1.9, .8, .5, 'vents', X)
    else:
        q.add([(-X - .15, -2.2, H + 2.0), (X + .15, -2.2, H + 2.0), (X + .15, 4.8, H + 2.5), (-X - .15, 4.8, H + 2.5)], St('tin', srgb('#a3705a')))
        q.box((0, 3.3, H), (2 * X, 2.8, 2.2), bare, skip='BT')
    tank(q, -1.2, -.2, H + .02, min(lod, 1))
    if lod == 0:
        q.cut(2, [1.2, 3.4, 5.6], lambda f: f.surf == 'render' and np.ptp(f.p[:, 2]) > 3)
        q.wear(lambda v, f: .4 * ramp(1.3, .1, v[:, 2]) if f.surf == 'render' else np.zeros(len(v)))
    p += q
    return p


put('house_shop', shop, [(0, -6.0, 2.3, 'tube', 1.0), (-.7, -5.6, 5.6, 'warm', .6)])

# The old country house of the lowlands: three bays under red tiles, a porch on round columns.
H = House(w=9.4, d=6.4, h=2.9, wall='render', paint=srgb('#dcc48e'), roof='tile', rise=2.3, eaves=(.7, .6, .4), floor=.5, gallery=1.5, posts=4, seed=17,
          holes=[Hole('S', 0, 'shutters', w=1.5, h=2.2, z=.05, tint=(.62, .8, .74)), Hole('S', -2.9, 'shutters', w=1.4, h=2.2, z=.05, tint=(.62, .8, .74)), Hole('S', 2.9, 'shutters', w=1.4, h=2.2, z=.05, tint=(.62, .8, .74)),
                 Hole('E', .8, 'shutters', w=1.1, h=1.3, tint=(.62, .8, .74)), Hole('W', .8, 'shutters', w=1.1, h=1.3, tint=(.62, .8, .74))])
put('house_tile', H.build, [(0, -2.3, 2.9, 'warm', .8)])


def hut(lod):
    """Shelter in the fields: a floor on legs, half walls of bamboo, a roof of thatch, for the nights before the harvest."""
    p = Part()
    g = np.random.default_rng(6)
    w, d, f = 3.0, 2.6, 1.05
    n = (7, 4, 3)[lod]
    for x in (-w / 2, w / 2):
        for y in (-d / 2, d / 2):
            p.cyl((x * 1.04, y * 1.04, -.8), (x, y, f + 1.75), .065, .05, n=n, st=POST)
    p.box((0, 0, f - .07), (w + .25, d + .25, .07), St('bamboo', (.8, .72, .6)))
    c = St('bamboo', (.9, .82, .7))
    for face, (a, b) in {'N': ((w / 2, d / 2), (-w / 2, d / 2)), 'W': ((-w / 2, d / 2), (-w / 2, -d / 2)), 'E': ((w / 2, -d / 2), (w / 2, d / 2))}.items():
        t = f + (.9 if face != 'N' else 1.7)
        q = [(*a, f), (*b, f), (*b, t), (*a, t)]
        p.add(q, c); p.add(q[::-1], c.but(tint=c.tint * .6))
    h = House(w=w, d=d, h=1.72, roof='thatch', rise=1.25, eaves=(.6, .55, .45), floor=f, seed=40)
    st, gg = h.build, g
    r = Part()
    h._roof(r, w, d, f + 1.72, lod, g, False)
    r.f = [q for q in r.f if q.surf != 'earth']            # open gables
    p += r
    if lod < 2:
        for i in range(4):
            p.box((-.7, -d / 2 - .55 + i * .14, .18 + i * .24), (.62, .07, .05), BEAM)
        for x in (-1.0, -.4):
            bar(p, (x, -d / 2 - .72, 0), (x, -d / 2 - .1, f), .06, BEAM)
    if lod == 0:
        p.cyl((.7, -.2, f), (.7, -.2, f + .3), .16, .13, n=9, st=St('weave', (.9, .8, .6)), caps='1')
        p.box((-.4, .7, f), (1.3, .7, .08), St('straw', (1, .95, .85)))
    return p


put('house_hut', hut, [])
book.save()
