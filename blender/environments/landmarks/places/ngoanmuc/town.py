"""
The foot of the pass: one-storey houses of the hamlet, fruit on a table, a tank; heads of culverts, gabions; groups of farmhouses for the plain.
  blender/environments/landmarks/build.sh places/ngoanmuc/town.py
Front towards -Y, origin on the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from line import *  # noqa: E402,F403
from housekit import House, Hole  # noqa: E402

book = Book('town', place='ngoanmuc')
CREAM, MINT, SAND, BLUE = (srgb(c) for c in ('#fbf4e4', '#d3e6d8', '#f0cfa0', '#bcd6e0'))
TIN, TIN2, TILE_ = srgb('#a27d69'), srgb('#8d8d88'), srgb('#c47a5f')


def dry(p, z0=.3):
    """It is dry here: ochre dust at the foot instead of moss."""
    for f in p.f:
        f.moss = f.moss * .15
    return dusty(p, z0, z0 + 1.0, .24)


def awning(p, w, y, z, out, st, lod, post=True):
    """Tin roof over the front, on two thin posts."""
    q = [(-w / 2, y - out, z - .35), (w / 2, y - out, z - .35), (w / 2, y, z), (-w / 2, y, z)]
    p.add(q, st)
    p.add([(a, b, c - .03) for a, b, c in q][::-1], st.but(tint=st.tint * .45))
    p.box((0, y - out + .02, z - .43), (w, .05, .10), GREENS if lod < 2 else st)
    if post and lod < 2:
        for x in (-w / 2 + .12, w / 2 - .12):
            p.box((x, y - out + .12, 0), (.07, .07, z - .38), St('steel', (.55, .5, .45)), skip='TB')


def home_a(lod):
    p = House(w=5, d=11, h=3.1, wall='render', paint=CREAM, roof='tin', roof_tint=TIN, rise=1.25, ridge='y', floor=.3, eaves=(.7, .4, .45), seed=3,
              holes=[Hole('S', -.6, 'glassdoor', tint=(.8, .9, .85)), Hole('S', 1.55, 'casement'), Hole('E', -2.4, 'casement'), Hole('E', 1.8, 'casement'), Hole('W', 0, 'vents'), Hole('N', .5, 'door')]).build(lod)
    awning(p, 5.2, -5.5, 3.1, 2.3, St('tin', TIN2, smooth=25), lod)
    if lod == 0:
        p.box((0, -6.4, -.6), (5.3, 2.2, .80), St('oldcrete', (1, .97, .9)), skip='B')
    return dry(p)


def home_b(lod):
    p = House(w=5.2, d=10.5, h=3.2, wall='render', paint=MINT, roof='tile', roof_tint=TILE_, rise=2.1, ridge='y', floor=.35, eaves=(.8, .4, .5), seed=7,
              holes=[Hole('S', 0, 'sliding', tint=(.9, .85, .75)), Hole('W', 2.0, 'shutters'), Hole('W', -2.0, 'shutters'), Hole('E', 2.6, 'casement'), Hole('N', 0, 'door')]).build(lod)
    if lod < 2:
        tank(p, 1.2, 4.4, 3.4, lod)
        p.box((0, -5.9, 3.25), (5.2, .9, .12), St('render', MINT * .9))
    return dry(p)


def home_c(lod):
    """Two parts: the old one of brick with tiles, the new kitchen under grey sheets."""
    p = House(w=6.4, d=6.2, h=2.9, wall='render', paint=SAND, roof='tile', roof_tint=TILE_ * .85, rise=2.2, ridge='x', floor=.35, eaves=(1.5, .4, .4), posts=4, seed=11,
              holes=[Hole('S', 0, 'shutters', h=2.2, z=.02), Hole('S', -2.1, 'casement'), Hole('S', 2.1, 'casement'), Hole('W', 0, 'casement'), Hole('E', 0, 'vents')]).build(lod)
    q = House(w=4.2, d=4.8, h=2.5, wall='brick', roof='fibro', rise=.8, ridge='y', floor=.25, eaves=(.4, .3, .3), seed=12, holes=[Hole('W', 0, 'bars'), Hole('N', .2, 'door')]).build(lod)
    p += q.move(x=1.0, y=5.4)
    return dry(p)


def shop(sign, wall, roof, seed, picture):
    def build(lod):
        p = House(w=5, d=9.5, h=3.3, wall='render', paint=wall, roof='tin', roof_tint=roof, rise=1.1, ridge='y', floor=.2, eaves=(.3, .4, .4), seed=seed,
                  holes=[Hole('S', -.4, picture), Hole('E', 1.0, 'casement'), Hole('W', -1.4, 'casement'), Hole('N', 0, 'door')]).build(lod)
        awning(p, 5.6, -4.75, 2.95, 3.0, St('tin', srgb('#7f98a0'), smooth=25), lod)
        w = 3.9
        h = w * 92 / 400
        p.box((0, -4.92, 3.18), (w + .1, .10, h + .1), St('paint', (.10, .09, .08)), skip='N')
        printed(p, sign, [(-w / 2, -4.98, 3.23), (w / 2, -4.98, 3.23), (w / 2, -4.98, 3.23 + h), (-w / 2, -4.98, 3.23 + h)])
        if lod < 2:
            tank(p, -1.0, 3.4, 3.9, lod)
        if lod == 0:                                                     # crates and sacks in front
            g = np.random.default_rng(seed)
            for x in (1.5, 1.95, 2.3):
                p.box((x, -5.3, .2), (.42, .34, .3), St('paint', srgb(('#b8452e', '#2f6a8c', '#c9a23a')[int(g.integers(3))])), skip='B')
            p.rbox((-2.1, -5.4, .2), (.5, .4, .6), St('cloth' if 'cloth' in SURF else 'render', srgb('#cbbd9c')), .12)
        return dry(p)
    return build


for n, f in (('home_a', home_a), ('home_b', home_b), ('home_c', home_c), ('shop_a', shop('grocer', BLUE, TIN, 21, 'shop')), ('shop_b', shop('shop', CREAM, TIN2, 22, 'roller'))):
    book.put(n, *(f(i) for i in range(3)), ground=0.0, reach=2.4, rays=28, extras={'lamps': [lamp(0, -6.4, 2.4, 'warm', 1.0)]})


def fruit(lod):
    """Low table with coconuts, pomelos and a scale under a parasol of blue canvas; the board with the prices of nothing in particular."""
    p = Part()
    wood = St('wood', srgb('#86694c'))
    p.box((0, 0, .62), (2.6, 1.1, .05), wood)
    for x in (-1.15, 1.15):
        for y in (-.42, .42):
            p.box((x, y, 0), (.06, .06, .62), wood, skip='TB')
    g = np.random.default_rng(2)
    if lod < 2:
        for i in range((34, 12)[lod]):
            x, y = g.uniform(-1.1, 1.1), g.uniform(-.4, .4)
            col = srgb('#5f7a2e') if x < -.3 else srgb('#c9b23a') if x < .5 else srgb('#a83c26')
            r = g.uniform(.09, .13) * (1 if x < .5 else .55) * (1 if lod == 0 else 1.7)
            z = .67 + r * .8 + (g.uniform(0, .10))
            p.lathe([(0, -r), (r * .8, -r * .6), (r, 0), (r * .8, r * .6), (0, r)], 6 if lod == 0 else 4, St('paint', col * g.uniform(.8, 1.2), smooth=60), (x, y, z))
        bar(p, (.1, .7, 0), (.1, .7, 2.7), .05, St('steel', (.8, .8, .8)))
        w = 1.45
        for i in range(8):
            a, b = i * np.pi / 4, (i + 1) * np.pi / 4
            c = lambda t: (.1 + w * math.cos(t), .7 + w * math.sin(t), 2.36)
            q = [c(a), c(b), (.1, .7, 2.85)]
            st = St('paint', srgb('#2f6fa0') if i % 2 else srgb('#d9d6cc'))
            p.add(q, st); p.add(q[::-1], st.but(tint=st.tint * .5))
    w, h = 1.7, 1.7 * 92 / 400
    printed(p, 'fruit', [(-w / 2, -.58, .16), (w / 2, -.58, .16), (w / 2, -.58, .16 + h), (-w / 2, -.58, .16 + h)])
    return p


book.put('fruit_table', *(fruit(i) for i in range(3)), reach=1.0, rays=24)


# ------------------------------------------------------------------------------------------------ along the road

def box_head(w, h, lod, st=CRETE):
    """Outlet of a box culvert: frame, dark inside, wings that open to 35 degrees, apron. Water or sand leaves towards -Y; z = 0 is its floor."""
    p = Part()
    t = .35
    p.add([(-w / 2, 1.6, 0), (w / 2, 1.6, 0), (w / 2, 1.6, h), (-w / 2, 1.6, h)], St('concrete', (.012, .012, .012)))
    dark = st.but(tint=st.tint * .35)
    for s in (-1, 1):
        q = [(s * w / 2, 0, 0), (s * w / 2, 1.6, 0), (s * w / 2, 1.6, h), (s * w / 2, 0, h)]
        p.add(q if s < 0 else q[::-1], dark)
        p.box((s * (w / 2 + t / 2), .25, -1.2), (t, .5, h + 1.2), st, skip='B')
        l = h + .9
        a, b = np.array([s * (w / 2 + t * .4), 0]), np.array([s * (w / 2 + t * .4 + l * .57), -l * .82])
        d = (b - a) / np.linalg.norm(b - a)
        n = np.array([d[1], -d[0]]) * .28 * (1 if s > 0 else -1)
        for u, k in ((a, 1), (a + n, -1)):
            v = u + (b - a)
            f = np.array([(*u, -1.5), (*v, -1.5), (*v, .45), (*u, h + .32)])
            p.add(f if newell(f)[0] * -s * k > 0 else f[::-1], st)
        f = np.array([(*a, h + .32), (*b, .45), (*(b + n), .45), (*(a + n), h + .32)])
        p.add(f if newell(f)[2] > 0 else f[::-1], CAP)
        f = np.array([(*b, -1.5), (*(b + n), -1.5), (*(b + n), .45), (*b, .45)])
        p.add(f if newell(f)[1] < 0 else f[::-1], st)
    p.add([(-w / 2, 1.6, h), (w / 2, 1.6, h), (w / 2, 0, h), (-w / 2, 0, h)][::-1], dark)
    p.box((0, .3, h), (w + 2 * t + .2, .72, .42), CAP)
    e = h + .9
    p.add([(-w / 2 - e * .5, -e * .82, .02), (w / 2 + e * .5, -e * .82, .02), (w / 2, 1.6, .06), (-w / 2, 1.6, .06)], St('oldcrete', (.80, .72, .60)))
    p.box((0, -e * .82 - .12, -1.6), (w + e + .3, .3, 1.64), st, skip='B')
    if lod == 0:
        p.shade(lambda q: 1 - .3 * ramp(h, .2, q[:, 2]) * ramp(.4, .7, fbm(q * (1, 1, .15), .8, 3)))
        g = np.random.default_rng(8)
        for i in range(7):                                               # stones the last flood left
            q = Part(); q.box((0, 0, 0), tuple(g.uniform(.2, .55, 3) * (1, .8, .7)), St('rubble', np.array([1.1, 1.0, .88]) * g.uniform(.7, 1.05)), skip='B')
            p += q.turn(g.uniform(0, 90)).tilt('x', g.uniform(-15, 15)).move(g.uniform(-w / 2, w / 2), g.uniform(-e * .8, .6), -.02)
    return p


book.put('culvert_box', *(box_head(2.5, 2.0, i) for i in range(3)), ground=0.0, reach=1.8, rays=28)
book.put('culvert_wide', *(box_head(3.6, 2.4, i) for i in range(3)), ground=0.0, reach=1.8, rays=28)


def arch_head(lod):
    """Stone arch of 3 m from the time of the first road; a wall of rubble above and 8 m of it below, where the water falls."""
    p = Part()
    n = (14, 8, 5)[lod]
    r, sp, w, top, low = 1.5, .7, 4.6, 3.3, -8.5
    a = np.linspace(0, np.pi, n + 1)
    arc = [(r * math.cos(t), sp + r * math.sin(t)) for t in a]
    p.poly([(x, 0, z) for x, z in [(-w, -.2), (-r, -.2)] + arc[::-1] + [(r, -.2), (w, -.2), (w, top), (-w, top)]], RUBBLE)
    rnd = np.random.default_rng(2)
    for i in range(n):
        c = lambda t, q, y: (q * math.cos(t), y, sp + q * math.sin(t))
        st = CUT.but(tint=CUT.tint * rnd.uniform(.8, 1.05), smooth=20)
        t0, t1 = a[i], a[i + 1]
        p.add([c(t1, r, -.08), c(t0, r, -.08), c(t0, r + .5, -.08), c(t1, r + .5, -.08)], st)
        p.add([c(t0, r + .5, -.08), c(t0, r + .5, 0), c(t1, r + .5, 0), c(t1, r + .5, -.08)][::-1], st)
        p.add([c(t0, r, 2.0), c(t1, r, 2.0), c(t1, r, -.08), c(t0, r, -.08)][::-1], RUBBLE.but(tint=RUBBLE.tint * .32))
    p.add([(-r, 2, -.2), (r, 2, -.2), (r, 2, sp + r), (-r, 2, sp + r)], St('concrete', (.012, .012, .012)))
    p.box((0, .25, top), (2 * w + .3, .8, .30), CUT)
    # Sill over which the water leaves, the leaning wall below.
    p.box((0, -.2, -.45), (2 * w + .1, 1.0, .35), CUT, skip='B')
    k = 6 if lod == 0 else 1
    g = np.array([[(x, -.35 - (-.3 - z) * .16, z) for x in np.linspace(-w, w, k + 1)] for z in np.linspace(low, -.3, k + 1)])
    if lod == 0:
        g[..., 1] += (fbm(g.reshape(-1, 3), 1.6, 9).reshape(g.shape[:2]) - .5) * .24
    p.grid(g, RUBBLE)
    wet = lambda q: 1 - .5 * ramp(1.3, .3, np.abs(q[:, 0] + .1 * q[:, 2])) * ramp(0, -.6, q[:, 2])
    p.shade(wet)
    return p


book.put('culvert_arch', *(arch_head(i) for i in range(3)), ground=None, reach=1.8, rays=28)


def gabion(lod, seed):
    """Two rows of wire baskets with stones, 3 m; the upper one set back."""
    p = Part()
    g = np.random.default_rng(seed)
    st = St('rubble', (1.12, 1.03, .90), scale=.55)
    for z, y in ((-.5, 0), (.5, .45)):
        n = (7, 3, 1)[lod]
        f = lambda q, m: q + (fbm(q.reshape(-1, 3), .42, seed, 2).reshape(q.shape[:2]) - .5)[..., None] * np.array(m) * (.22 if lod == 0 else .1)
        zz = 1.5 if z < 0 else 1.0
        z1 = z + zz - (.5 if z < 0 else 0) + (.0 if z < 0 else 0)
        a = np.array([[(x, y - .5, v) for x in np.linspace(-1.5, 1.5, n * 2 + 1)] for v in np.linspace(z, z1, n // 2 + 2)])
        p.grid(f(a, (0, -1, 0)), st)
        a = np.array([[(x, v, z1) for x in np.linspace(-1.5, 1.5, n * 2 + 1)] for v in np.linspace(y - .5, y + .5, 3)])
        p.grid(f(a, (0, 0, .6)), st)
        for x, s in ((-1.5, -1), (1.5, 1)):
            q = [(x, y - .5, z), (x, y + .5, z), (x, y + .5, z1), (x, y - .5, z1)]
            p.add(q if s > 0 else q[::-1], st)
        if lod == 0:
            wire = St('steel', (.30, .27, .22))
            for x in np.arange(-1.5, 1.51, .5):
                bar(p, (x, y - .60, z), (x, y - .60, z1 + .06), .02, wire, flat=True)
            for v in (z1 + .05, (z + z1) / 2):
                bar(p, (-1.5, y - .60, v), (1.5, y - .60, v), .02, wire, flat=True)
    return p


for s, n in ((5, 'gabion_a'), (6, 'gabion_b')):
    book.put(n, *(gabion(i, s) for i in range(3)), ground=0.0, reach=.7, rays=24)


# ------------------------------------------------------------------------------------------------ the bridge over the river

def bridge(lod):
    """Road bridge of five plain spans, 96 m along Y; z = 0 is the road on it, the piers stand 11 m down in the gravel."""
    p = Part()
    L2, W = 48.0, 3.9
    # In strips, or the shade below the railings would be spread over the whole roadway.
    xs, ys = (-3.74, -3.1, 0, 3.1, 3.74), np.linspace(-L2, L2, (9, 5, 3)[lod])
    for x0, x1 in zip(xs[:-1], xs[1:]):
        for y0, y1 in zip(ys[:-1], ys[1:]):
            p.add([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], St('concrete', srgb('#d8cdbb')))
    for s in (-1, 1):
        p.box((s * (W + .1), 0, -.42), (.5, 2 * L2, .62), CAP)
        if lod < 2:
            p.box((s * W * .55, 0, -1.75), (.55, 2 * L2, 1.4), CRETE, skip='TNS')
            n = 48 if lod == 0 else 16
            for i, y in enumerate(np.linspace(-L2 + .5, L2 - .5, n)):
                p.box((s * (W + .1), y, .2), (.16, .16 if lod == 0 else .3, .75), St('paint', srgb('#e4ded0')), skip='B')
            for z in (.55, .92):
                p.box((s * (W + .1), 0, z), (.09, 2 * L2, .10), St('paint', srgb('#e4ded0') if z < .8 else srgb('#b8402c')), skip='NS')
        else:
            p.box((s * (W + .1), 0, .2), (.12, 2 * L2, .8), St('paint', srgb('#cfc7b8')), skip='BNS')
    if lod == 2:
        p.box((0, 0, -1.75), (5.4, 2 * L2, 1.4), CRETE, skip='TNS')
    for y in (-28.8, -9.6, 9.6, 28.8):
        p.box((0, y, -2.6), (7.2, 1.5, .9), CRETE)
        for x in ((-2.2, 2.2) if lod < 2 else (0,)):
            p.box((x, y, -13), (1.1 if lod < 2 else 4, 1.1, 10.4), CRETE, skip='TB')
        p.box((0, y, -13), (6.6, 2.2, 3.4), CRETE, skip='B')
    for s in (-1, 1):                                                     # abutments and their approach
        p.frustum((0, s * (L2 + 6), -7), (17, 15), (8.4, 13), 6.96, RUBBLE, skip='B', top=St('concrete', srgb('#d8cdbb')))
    return p


book.put('river_bridge', *(bridge(i) for i in range(3)), ground=None, reach=2.0, rays=20)


# ------------------------------------------------------------------------------------------------ hamlets of the plain

def group(seed, lod):
    """Seven to nine farmhouses with sheds and a wall or two, about 90 x 60 m, only ever seen from more than half a kilometre."""
    p = Part()
    g = np.random.default_rng(seed)
    spots = []
    while len(spots) < 7 + seed % 3:
        x, y = g.uniform(-44, 44), g.uniform(-28, 28)
        if all(abs(x - a) > 13 or abs(y - b) > 11 for a, b in spots):
            spots.append((x, y))
    for i, (x, y) in enumerate(spots):
        w, d, h = g.uniform(8, 13), g.uniform(5.5, 7.5), g.uniform(3.0, 3.8)
        wall = St('render', (CREAM, MINT, SAND, BLUE, CREAM)[i % 5] * g.uniform(.9, 1.05))
        roof = St('tile', TILE_ * g.uniform(.8, 1.1)) if g.random() < .6 else St('tin', (TIN if g.random() < .5 else TIN2) * g.uniform(.85, 1.1))
        q = Part()
        q.box((0, 0, -3), (w, d, h + 3), wall, skip='TB')
        rise = d * g.uniform(.24, .40)
        o = .6
        for s in (-1, 1):
            f = [(-w / 2 - o, s * (d / 2 + o), h - .3), (w / 2 + o, s * (d / 2 + o), h - .3), (w / 2 + o, 0, h + rise), (-w / 2 - o, 0, h + rise)]
            q.add(f if s < 0 else f[::-1], roof)
            t = [(s * w / 2, -d / 2, h), (s * w / 2, d / 2, h), (s * w / 2, 0, h + rise - .2)]
            q.add(t if s > 0 else t[::-1], wall)
        if lod < 2:
            for a in (-w * .28, 0, w * .28):
                q.add([(a - .6, -d / 2 - .04, .2 if a == 0 else 1.0), (a + .6, -d / 2 - .04, .2 if a == 0 else 1.0), (a + .6, -d / 2 - .04, 2.4), (a - .6, -d / 2 - .04, 2.4)], St('paint', (.06, .065, .06)))
            q.box((w / 2 + 2.4, 1.0, -3), (3.6, 4.0, 5.2), wall.but(tint=wall.tint * .8), skip='B', top=St('tin', TIN2))
        q.turn(g.choice([0, 90, 0, 180]) + g.uniform(-14, 14)).move(x, y)
        p += q
    return p


for s in (1, 2, 3):
    book.put(f'hamlet_{s}', *(group(s, i) for i in range(3)), reach=3, rays=16, ground=0.0)
book.save()
