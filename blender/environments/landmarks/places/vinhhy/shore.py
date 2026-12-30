"""
Single things along the road of Vĩnh Hy: the shrine on the knoll, heads of the culvert, viewpoint, cove, goats, the poles
of the open coast.    blender/environments/landmarks/build.sh places/vinhhy/shore.py
Front towards -Y, origin on the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from hulls import *  # noqa: E402,F403

book = Book('shore', place='vinhhy')
CONCRETE = St('render', (.68, .64, .56))
YELLOW, REDCOL = St('render', srgb('#e3b84e') * 1.2), St('paint', srgb('#b5301f'), smooth=60)
RTILE, GOLD = St('tile', (1, .80, .66), smooth=30), St('paint', srgb('#e0a93a'), smooth=50)
RIDGE = St('render', srgb('#e8dcc0'))
POLEWOOD = St('wood', srgb('#a08a6a'), smooth=60)
THATCH = St('thatch', (1.0, .93, .80), smooth=60)


# ------------------------------------------------------------------------------------------------ the shrine

def sweeping_roof(p, e, d, z, h, m, lod, lift=.55):
    """Four tiled slopes, hollow like a sail, corners swept up; m = half sizes of the ridge box on top."""
    k = 8 if lod == 0 else 4 if lod == 1 else 2
    rise = lambda t: lift * abs(t) ** 3.2
    for r in range(4):
        a, b = (e, d) if r % 2 == 0 else (d, e)
        ma, mb = (m[0], m[1]) if r % 2 == 0 else (m[1], m[0])
        T = np.linspace(-1, 1, k + 1)
        lv = (0, .45, 1) if lod else (0, .25, .55, 1)
        rows = [[((a + (ma - a) * v) * t, -(b + (mb - b) * v), z + h * (.72 * v + .28 * v * v) + rise(t) * (1 - v) ** 1.6) for t in T] for v in lv]
        uv = np.array([[(x, v * np.hypot(b - mb, h)) for x, *_ in row] for v, row in zip(lv, rows)])
        q = Part().grid(rows, RTILE, uv=uv)
        if lod < 2:
            q.grid([[(x, y, zz - .15) for x, y, zz in rows[0]], rows[0]], RIDGE)
            q.grid([[(x, y, zz - .15) for x, y, zz in row] for row in rows[:2]], REDCOL.but(tint=srgb('#8a3a2a'), smooth=0), flip=True)
        p += q.turn(90 * r)
        if lod < 2:                                             # hips: a thick white rib that ends in a curl
            c = [np.array([-(a + (ma - a) * v), -(b + (mb - b) * v), z + h * (.72 * v + .28 * v * v) + lift * (1 - v) ** 1.6 + .05]) for v in np.linspace(0, 1, 5 if lod == 0 else 3)]
            tip = c[0] + (c[0] - c[1]) * (.10, .10, 0) + (0, 0, .30)
            q = Part().sweep([tip] + c if lod == 0 else c, [(.09, -.06), (.09, .12), (-.09, .12), (-.09, -.06)], RIDGE, caps=True)
            p += q.turn(90 * r)


def dragon(p, s, z, lod, X=2.6):
    """One of the pair on the ridge: a body in three waves, mane, head with open mouth turned to the pearl in the middle."""
    n = 14 if lod == 0 else 6
    t = np.linspace(0, 1, n)
    path = np.stack([s * (X - (X - .62) * t), np.zeros(n), z + .24 + .20 * np.sin(t * 3 * np.pi + 2.2) * (1 - .3 * t) + .42 * np.clip((t - .72) / .28, 0, 1) ** 1.5 + .35 * np.clip((.16 - t) / .16, 0, 1)], 1)
    r = .035 + .085 * np.sin(np.clip(t * 1.25, 0, 1) * np.pi / 2)
    green = St('paint', srgb('#3f9a6a'), smooth=60)
    m = 6 if lod == 0 else 4
    for i in range(n - 1):
        p.cyl(path[i], path[i + 1], r[i], r[i + 1], n=m, st=green if i % 2 else green.but(tint=srgb('#58b07a')))
    if lod == 0:
        for i in range(1, n - 1):                              # crest
            a, b = path[i] + (0, 0, r[i] * .8), path[i + 1] + (0, 0, r[i + 1] * .8)
            q = [a, b, (a + b) / 2 + (s * .05, 0, .13)]
            p.add(q, GOLD); p.add(q[::-1], GOLD)
        for i in (4, 9):                                       # legs with claws
            for y in (-1, 1):
                p.cyl(path[i], path[i] + (s * .10, y * .16, -.17), .035, .02, n=4, st=green)
        for y in (-1, 1):
            p.cyl(path[-1] + (0, y * .05, .06), path[-1] + (s * .20, y * .12, .26), .022, .006, n=4, st=GOLD)      # horns
            p.cyl(path[-1] + (-s * .16, y * .04, .0), path[-1] + (-s * .06, y * .22, .12), .010, .004, n=3, st=GOLD)
    h = path[-1]
    p.sweep([h + (s * .06, 0, -.02), h + (-s * .09, 0, .05), h + (-s * .25, 0, .02)], [(.08, -.05), (.08, .08), (-.08, .08), (-.08, -.05)], green, caps=True)
    p.sweep([h + (s * .02, 0, -.06), h + (-s * .18, 0, -.12)], [(.055, -.025), (.055, .025), (-.055, .025), (-.055, -.025)], REDCOL, caps=True)


def shrine(lod):
    """Open hall 6 x 7 m on a terrace: yellow walls at the back and sides, red columns with gold feet, one sweeping roof and a small one above it, two dragons and the pearl."""
    p = Part()
    X, Y, z0, ze = 3.0, 3.5, .75, 3.55
    n = 10 if lod == 0 else 6 if lod == 1 else 4
    # Terrace with a balustrade, steps in front.
    p.box((0, -.2, -2.4), (9.4, 10.2, 2.4 + z0 - .35), St('fieldstone', (1.0, .96, .88)), skip='B', top=St('paving', (1.15, 1.1, 1.0)))
    p.box((0, .3, z0 - .35), (7.6, 8.4, .35), St('dressed', (1.1, 1.05, .95)), skip='B', top=St('render', srgb('#b5654a')))
    if lod < 2:
        for k in range(6 if lod == 0 else 3):
            q = k if lod == 0 else k * 2
            p.box((0, -5.3 - .33 * q - .165, -2.4), (3.0, .34 if lod == 0 else .66, 2.4 + .40 - .17 * (q + 1 if lod == 0 else q + 1)), CONCRETE, skip='BN')
        for s in (-1, 1):                                      # low walls beside the steps, lions reduced to stone balls
            p.box((s * 1.72, -6.3, -2.4), (.28, 2.3, 2.75), YELLOW, skip='B'); p.box((s * 1.72, -6.3, .35), (.36, 2.4, .08), RIDGE)
            p.lathe([(.16, .43), (.20, .50), (.24, .64), (.16, .82), (.0, .88)], n, RIDGE, (s * 1.72, -7.2, 0))
            for x0, x1 in (((1.75, 4.6),) if s > 0 else ((-4.6, -1.75),)):
                p.box(((x0 + x1) / 2, -5.2, .40), (x1 - x0, .16, .5), YELLOW, skip='B'); p.box(((x0 + x1) / 2, -5.2, .90), (x1 - x0, .24, .08), RIDGE)
            p.box((s * 4.6, -.2, .40), (.16, 10.0, .5), YELLOW, skip='B'); p.box((s * 4.6, -.2, .90), (.24, 10.1, .08), RIDGE)
        p.box((0, 4.85, .40), (9.2, .16, .5), YELLOW, skip='B')
    # Hall: walls on three sides, open front between columns.
    t = .22
    p.box((0, Y - t / 2, z0), (2 * X, t, ze - z0), YELLOW, skip='BT')
    for s in (-1, 1):
        p.box((s * (X - t / 2), .7, z0), (t, 2 * Y - 1.4 - t, ze - z0), YELLOW, skip='BTN' if lod else 'BT')
        if lod < 2:                                            # round window in the side walls
            f = 'E' if s > 0 else 'W'
            opening(p, f, .9, z0 + .85, 1.25, 1.25, 'rose', s * X)
    for x in (-X + .1, -1.05, 1.05, X - .1) if lod < 2 else (-X + .1, X - .1):
        for y in (-Y + .1, -Y + 2.1) if lod == 0 else (-Y + .1,):
            p.cyl((x, y, z0), (x, y, ze + .1), .15, .135, n=n, st=REDCOL)
            if lod == 0:
                p.lathe([(.23, 0), (.23, .10), (.17, .17), (.155, .20)], n, RIDGE, (x, y, z0))
                p.lathe([(.15, 0), (.19, .04), (.15, .10)], n, GOLD, (x, y, z0 + .3))
    if lod < 2:
        for y in (-Y + .1,):                                   # carved beam between the columns
            p.box((0, y, ze - .42), (2 * X, .16, .30), REDCOL.but(smooth=0)); p.box((0, y - .09, ze - .33), (2 * X - .3, .03, .10), GOLD)
        # Altar in the dusk of the hall.
        p.box((0, 2.5, z0), (2.6, 1.0, 1.05), REDCOL.but(smooth=0, tint=srgb('#8f2418')), skip='B')
        printed(p, 'altar', [(-1.0, 3.20, z0 + 1.1), (1.0, 3.20, z0 + 1.1), (1.0, 3.20, z0 + 2.6), (-1.0, 3.20, z0 + 2.6)], wind=(0, 0, 0, .25))
        if lod == 0:
            for x in (-.95, -.5, .5, .95):
                p.lathe([(.05, 0), (.07, .10), (.03, .22), (.05, .30)], 6, GOLD, (x, 2.3, z0 + 1.05))
            for x in (-1.5, 1.5):
                p.lathe([(.0, 0), (.10, .03), (.16, .16), (.10, .30), (.0, .33)], 8, St('paint', srgb('#d8412f'), smooth=60), (x, -Y - .15, ze - .75))
    # Roofs.
    sweeping_roof(p, X + 1.05, Y + 1.05, ze - .05, 1.15, (2.35, 1.75), lod)
    p.box((0, 0, ze + .95), (4.4, 3.2, .62), YELLOW, skip='BT')
    if lod < 2:
        for x in (-1.5, -.5, .5, 1.5) if lod == 0 else ():
            printed(p, 'altar', [(x - .22, -1.63, ze + 1.17), (x + .22, -1.63, ze + 1.17), (x + .22, -1.63, ze + 1.55), (x - .22, -1.63, ze + 1.55)])
    sweeping_roof(p, 2.85, 2.2, ze + 1.42, .85, (2.35, .10), lod, .40)
    zr = ze + 2.27
    p.box((0, 0, zr - .08), (4.9, .26, .34), RIDGE)
    if lod < 2:
        for s in (-1, 1):
            dragon(p, s, zr + .16, lod)
        p.lathe([(.05, 0), (.06, .10), (.17, .22), (.19, .34), (.13, .47), (.0, .52)], n, St('paint', srgb('#e2532f'), smooth=60), (0, 0, zr + .22))
    else:
        for s in (-1, 1):
            p.add([(s * 2.4, 0, zr + .2), (s * .5, 0, zr + .2), (s * .6, 0, zr + .85), (s * 2.3, 0, zr + .55)], St('paint', srgb('#4f8a5c'))); p.add([(s * 2.4, 0, zr + .2), (s * .5, 0, zr + .2), (s * .6, 0, zr + .85), (s * 2.3, 0, zr + .55)][::-1], St('paint', srgb('#4f8a5c')))
    return p


def urn(lod):
    """Bronze incense urn on three feet, two ears, sand and a bundle of burnt sticks, on a stone block."""
    p = Part()
    n = 14 if lod == 0 else 7
    br = St('paint', srgb('#6f5a3a'), smooth=60)
    p.box((0, 0, -.4), (1.0, 1.0, .75), St('dressed', (1.1, 1.05, .95)), skip='B')
    p.lathe([(.22, .52), (.38, .60), (.43, .78), (.36, .94), (.42, 1.0), (.42, 1.05), (.35, 1.05), (.33, .97), (.0, .97)], n, br)
    for k in range(3):
        a = k * 2.094 + .5
        p.cyl((.30 * np.cos(a), .30 * np.sin(a), .35), (.24 * np.cos(a), .24 * np.sin(a), .60), .05, .07, n=5, st=br)
    if lod == 0:
        for s in (-1, 1):
            p.sweep([(s * .38, 0, .95), (s * .56, 0, 1.05), (s * .56, 0, 1.25), (s * .42, 0, 1.28)], [(.05, -.03), (.05, .03), (-.05, .03), (-.05, -.03)], br, up=np.array([0, 1., 0]), caps=True)
        g = np.random.default_rng(2)
        for _ in range(12):
            x, y = g.uniform(-.2, .2, 2)
            p.cyl((x, y, .95), (x * 1.15, y * 1.15, 1.05 + g.uniform(.15, .3)), .006, n=3, st=St('paint', srgb('#c8402f')))
    return p


# ------------------------------------------------------------------------------------------------ culvert

def culvert_head(lod):
    """Head of a box culvert: two cells 3.5 x 3 m with a wall between, coping, wing walls of rubble that open like a funnel, an apron with stones. z = 0 is the bed of the stream; the barrel runs to +Y."""
    p = Part()
    w, h, m, L = 3.5, 3.0, .45, 7.0
    X = w + m / 2 + .5
    wall = CONCRETE.but(tint=CONCRETE.tint * .92)
    out = [(-X, 0, -1.2), (X, 0, -1.2), (X, 0, h + .85), (-X, 0, h + .85)]
    cells = [(-w - m / 2, -m / 2), (m / 2, w + m / 2)]
    c = .35                                                    # haunches in the corners
    holes = [[(a, 0, -.35), (a, 0, h - c), (a + c, 0, h), (b - c, 0, h), (b, 0, h - c), (b, 0, -.35)] for a, b in cells]
    if lod < 2:
        p.poly(out, wall, holes=holes)
    else:
        p.add(out, wall)
        for a, b in cells:
            p.add([(a, -.03, -.35), (b, -.03, -.35), (b, -.03, h), (a, -.03, h)], St('paint', (.03, .03, .028)))
    if lod < 2:
        for hole in holes:
            for i in range(6):
                j = (i + 1) % 6
                a, b = np.array(hole[i]), np.array(hole[j])
                dark = [1, 1, .16, .16]
                q = [a, b, b + (0, L, 0), a + (0, L, 0)]
                s = St('render', (.55, .52, .46))
                p.add(q[::-1], s, tint=np.array([s.tint * k for k in dark[::-1]]))
            p.add([(hole[0][0], L, -.35), (hole[5][0], L, -.35), (hole[5][0], L, h), (hole[0][0], L, h)], St('paint', (.012, .012, .012)))
    p.box((0, .12, h + .85), (2 * X + .3, .62, .28), CONCRETE)
    p.add([(X, .5, h + .85), (-X, .5, h + .85), (-X, .5, -1.2), (X, .5, -1.2)], wall)
    if lod == 0:
        for a, b in cells:                                     # tide marks and rust run down from the coping
            p.box(((a + b) / 2, -.03, h + .28), (w - .3, .05, .08), wall)
        p.box((0, -1.0, -.6), (m, 2.0, 1.9), wall, skip='BN')      # nose of the middle wall
        p.cyl((0, -2.0, -.6), (0, -2.0, 1.3), m / 2, n=8, st=wall, caps='1')
    # Wing walls, 45 degrees, falling to the bed.
    st = St('masonry', (1.15, 1.10, 1.0))
    for s in (-1, 1):
        a, b = np.array([s * X, 0.]), np.array([s * (X + 4.6), -5.2])
        d = (b - a) / np.linalg.norm(b - a)
        nrm = np.array([-d[1], d[0]]) * -s                       # towards the stream
        th = .5
        f = lambda q, off, z: (q[0] + nrm[0] * off, q[1] + nrm[1] * off, z)
        za, zb = h + .85, 1.1
        face = [f(a, 0, -1.2), f(b, 0, -1.2), f(b, 0, zb), f(a, 0, za)]
        p.add(face if s > 0 else face[::-1], st)
        if np.dot(newell(np.array(face if s > 0 else face[::-1]))[:2], nrm) < 0:
            p.f[-1].p, p.f[-1].uv, p.f[-1].tint, p.f[-1].mix, p.f[-1].moss = (v[::-1] for v in (p.f[-1].p, p.f[-1].uv, p.f[-1].tint, p.f[-1].mix, p.f[-1].moss))
        top = [f(a, .06, za + .02), f(b, .06, zb + .02), f(b, -th, zb + .02), f(a, -th, za + .02)]
        q = np.array(top)
        p.add(q if newell(q)[2] > 0 else q[::-1], CONCRETE)
        end = np.array([f(b, .0, -1.2), f(b, -th, -1.2), f(b, -th, zb), f(b, 0, zb)])
        p.add(end if np.dot(newell(end)[:2], d) > 0 else end[::-1], st)
        back = np.array([f(a, -th, -1.2), f(b, -th, -1.2), f(b, -th, zb), f(a, -th, za)])
        p.add(back if np.dot(newell(back)[:2], -nrm) > 0 else back[::-1], st)
    # Apron and what the stream has left on it.
    p.box((0, -2.8, -1.2), (2 * X + 3.0, 5.6, .72), wall, skip='B')
    if lod == 0:
        g = np.random.default_rng(11)
        for _ in range(16):
            x, y, r = g.uniform(-X - 1, X + 1), g.uniform(-6.0, -1.2), g.uniform(.14, .42)
            p.lathe([(r * .8, -.55), (r, -.35 + r * .1), (r * .7, -.4 + r * .7), (0, -.4 + r * .8)], 5, St('fieldstone', (1.0, .94, .85), smooth=70), (x, y, 0), g.uniform(0, 1), 6.283 + g.uniform(0, 1))
    return p


# ------------------------------------------------------------------------------------------------ viewpoint and cove

def bench(lod):
    p = Part()
    c = CONCRETE.but(tint=srgb('#d8d2c4') * 1.2)
    if lod == 0:
        p.rbox((0, 0, .40), (1.8, .46, .09), c, .02)
        for s in (-1, 1):
            p.frustum((s * .62, 0, -.3), (.22, .42), (.18, .36), .70, c, skip='BT')
        q = Part().rbox((0, 0, 0), (1.8, .08, .40), c, .02).tilt('x', -10).move(0, .20, .52)
        p += q
    else:
        p.box((0, 0, .40), (1.8, .46, .09), c)
        p.box((0, 0, -.3), (1.4, .34, .7), c.but(tint=c.tint * .5), skip='BT')
        p.box((0, .22, .52), (1.8, .08, .40), c, skip='B')
    return p


def round_table(lod):
    """Terrazzo table with four drum stools."""
    p = Part()
    n = 18 if lod == 0 else 8
    c = CONCRETE.but(tint=srgb('#dcd6c8') * 1.15)
    p.lathe([(.26, -.2), (.16, .1), (.16, .62), (.30, .68)], n // 2, c)
    p.lathe([(.30, .68), (.60, .69), (.62, .72), (.62, .76), (.60, .78), (.0, .78)], n, c)
    for k in range(4):
        a = k * np.pi / 2 + .5
        p.lathe([(.20, -.2), (.15, .12), (.17, .36), (.19, .42), (.18, .44), (.0, .44)] if lod == 0 else [(.18, -.2), (.18, .44), (.0, .44)], n // 2, c, (1.02 * np.cos(a), 1.02 * np.sin(a), 0))
    return p


def map_board(lod):
    """The map of the coast under a little roof of planks, the name of the cape above it, on two squared posts."""
    p = Part()
    st = St('wood', srgb('#7d6248'), smooth=0)
    for s in (-1, 1):
        p.box((s * 1.18, 0, -.6), (.14, .14, 2.85), st, skip='B')
    p.box((0, .02, .78), (2.24, .06, 1.52), st)
    printed(p, 'map', [(-1.05, -.025, .83), (1.05, -.025, .83), (1.05, -.025, 2.25), (-1.05, -.025, 2.25)])
    if lod < 2:
        for s in (-1, 1):
            q = [(-1.45, -.38 if s < 0 else .38, 2.25), (1.45, -.38 if s < 0 else .38, 2.25), (1.45, 0, 2.62), (-1.45, 0, 2.62)]
            p.add(q if s < 0 else [q[1], q[0], q[3], q[2]], St('plank', (1.2, 1.0, .85)))
            p.add([(x, y, z - .03) for x, y, z in (q if s > 0 else [q[1], q[0], q[3], q[2]])], St('plank', (.5, .42, .36)))
    if lod == 0:
        printed(p, 'name_view', [(-.62, -.40, 2.20), (.62, -.40, 2.20), (.62, -.385, 2.64), (-.62, -.385, 2.64)])
        p.box((0, -.36, 2.18), (1.28, .04, .48), st)
        for s in (-1, 1): p.box((s * 1.18, 0, .12), (.22, .22, .12), CONCRETE, skip='B')
    return p


def parasol(lod, seed=1):
    """Thatched shade of the beach: a post, bent ribs, palm leaf in two rings with a ragged edge; two deck chairs and a small table under it."""
    p = Part()
    g = np.random.default_rng(seed)
    n = 18 if lod == 0 else 9 if lod == 1 else 6
    R, zt = 1.55, 2.75
    p.cyl((0, 0, -.5), (.03, .02, zt), .055, .045, n=7 if lod == 0 else 4, st=POLEWOOD)
    an = np.arange(n) * 2 * np.pi / n
    jag = g.uniform(.90, 1.10, n)
    ring = lambda r, z, j: [(r * (jag[i] if j else 1) * np.cos(a), r * (jag[i] if j else 1) * np.sin(a), z - (.12 * (jag[i] - 1) * 4 if j else 0)) for i, a in enumerate(an)]
    rows = [ring(R, zt - .78, 1), ring(R * .62, zt - .36, 0), ring(.05, zt + .12, 0)]
    p.grid(rows, THATCH, closed_u=True)
    if lod < 2:
        p.grid([ring(R * .98, zt - .84, 1), ring(R * .6, zt - .42, 0), ring(.05, zt + .02, 0)], THATCH.but(tint=THATCH.tint * .5), closed_u=True, flip=True)
        p.grid([ring(.52, zt - .14, 1), ring(.05, zt + .24, 0)], THATCH.but(tint=THATCH.tint * 1.1), closed_u=True)
    if lod < 2:
        wood, cl = St('wood', srgb('#b08a5c')), St('cloth', srgb('#2f8fc8' if seed % 2 else '#e8e2d0'))
        for s in (-1, 1):
            q = Part()
            q.box((0, 0, .26), (.62, 1.25, .05), wood if lod else cl, skip='B')
            for x in (-.28, .28):
                q.box((x, 0, .22), (.05, 1.3, .06), wood)
                for y in (-.55, .5):
                    q.box((x, y, -.1), (.05, .05, .34), wood, skip='TB')
            b = Part().box((0, .34, 0), (.62, .72, .05), cl).tilt('x', 42).move(0, .60, .28)
            q += b
            p += q.turn(12 * s).move(s * .78, .25, 0)
        p.cyl((0, -.1, .42), (0, -.1, .46), .26, n=n // 2, st=wood, caps='1')
    return p


def kiosk(lod):
    """Hut on the beach, 3 x 4 m: blue boards, a hatch propped open over the counter, palm thatch, drinks and swimming rings."""
    p = Part()
    X, Y0, Y1, z0, h = 2.0, -1.5, 1.5, .25, 2.35
    W = St('wood', srgb('#4f9ccc') * 1.15, rot=True)
    wood = St('wood', srgb('#9c7a55'))
    p.box((0, -.4, -.6), (4.4, 4.2, .85), wood, skip='B')
    hole = [[(-1.7, Y0, z0 + .95), (-1.7, Y0, z0 + 1.95), (1.0, Y0, z0 + 1.95), (1.0, Y0, z0 + .95)]]
    if lod < 2:
        p.poly([(-X, Y0, z0), (X, Y0, z0), (X, Y0, h), (-X, Y0, h)], W, holes=hole if lod == 0 else ())
    else:
        p.add([(-X, Y0, z0), (X, Y0, z0), (X, Y0, h), (-X, Y0, h)], W)
    p.add([(X, Y1, z0), (-X, Y1, z0), (-X, Y1, h), (X, Y1, h)], W)
    for s in (-1, 1):
        q = [(s * X, Y0, z0), (s * X, Y1, z0), (s * X, Y1, h), (s * X, 0, h + 1.0), (s * X, Y0, h)]
        p.poly(q if s > 0 else q[::-1], W)
    printed(p, 'goods', [(-1.7, Y0 + (.45 if lod == 0 else -.03), z0 + .95), (1.0, Y0 + (.45 if lod == 0 else -.03), z0 + .95), (1.0, Y0 + (.45 if lod == 0 else -.03), z0 + 1.95), (-1.7, Y0 + (.45 if lod == 0 else -.03), z0 + 1.95)], tint=(.8, .8, .8))
    if lod == 0:
        p.box((-.35, Y0 - .12, z0 + .88), (2.8, .46, .06), wood)
        f = Part().box((0, 0, 0), (2.7, .03, 1.0), W).tilt('x', 72).move(-.35, Y0 - .98, z0 + 2.28)
        p += f
        for x in (-1.5, .8): p.cyl((x, Y0 - .05, z0 + 1.3), (x, Y0 - .9, z0 + 2.27), .015, n=3, st=wood)
        p.box((1.5, Y0 - .02, z0), (.75, .05, 1.85), wood, skip='N')
        for x in (-X, X): p.box((x, Y0, z0), (.10, .10, h - z0), wood, skip='TB')
        for k, (x, c) in enumerate(((-1.95, '#f0653f'), (1.95, '#f2c94c'), (2.05, '#2f8fc8'))):          # swimming rings
            y = Y0 - .1 + k * .02
            q = [(x + .33 * np.cos(a), y - k * .1, 1.35 + .33 * np.sin(a) + (.0 if k < 2 else -.35)) for a in np.linspace(0, 2 * np.pi, 13)]
            p.sweep(q, [(.09, -.07), (.10, 0), (.09, .07), (-.06, .09), (-.09, 0), (-.06, -.09)], St('paint', srgb(c), smooth=60), up=np.array([0, 1., 0]))
        crate(p, -1.4, -2.2, .25, '#d8412f', 8); crate(p, -1.4, -2.2, .55, '#d8412f', -4)
        stool(p, .2, -2.3, .25, srgb('#2f6fc0'), 20); stool(p, .85, -2.25, .25, srgb('#2f6fc0'), 50)
    # Thatch in two thick slopes, ragged below.
    g = np.random.default_rng(5)
    k = 9 if lod == 0 else 3 if lod == 1 else 1
    xs = np.linspace(-X - .55, X + .55, k + 1)
    for s in (-1, 1):
        e = Y1 + .75
        low = [(x, s * e, h - .52 + (g.uniform(-.07, .07) if lod == 0 else 0)) for x in xs]
        mid = [(x, s * e * .5, h + .36) for x in xs]
        top = [(x, 0, h + 1.12) for x in xs]
        p.grid([low, mid, top], THATCH, flip=s > 0)
        if lod < 2:
            p.grid([[(x, y * .98, z - .16) for x, y, z in low], low], THATCH.but(tint=THATCH.tint * .8), flip=s > 0)
            p.grid([[(x, y * .98, z - .16) for x, y, z in low], [(x, 0, h + .94) for x in xs]], THATCH.but(tint=THATCH.tint * .45), flip=s < 0)
    if lod < 2: p.cyl((-X - .6, 0, h + 1.12), (X + .6, 0, h + 1.12), .13, n=6 if lod == 0 else 4, st=THATCH.but(tint=THATCH.tint * .9), caps='01')
    return p


def ring_post(lod):
    p = Part()
    p.box((0, 0, -.5), (.10, .10, 2.4), PALE, skip='B')
    p.box((0, -.07, 1.0), (.72, .04, .86), St('paint', srgb('#1677b3')))
    n = 13 if lod == 0 else 7
    q = [(.27 * np.cos(a), -.15, 1.43 + .27 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, n)]
    sec = [(.075, -.055), (.085, 0), (.075, .055), (-.05, .07), (-.075, 0), (-.05, -.07)] if lod == 0 else [(.07, -.06), (.07, .06), (-.07, .06), (-.07, -.06)]
    p.sweep(q, sec, St('paint', srgb('#f0653f'), smooth=60), up=np.array([0, 1., 0]))
    if lod == 0:
        for a in (.8, 2.35, 3.9, 5.5):
            c = np.array([.27 * np.cos(a), -.15, 1.43 + .27 * np.sin(a)])
            p.sweep([c + (-.05 * np.sin(a), 0, .05 * np.cos(a)), c - (-.05 * np.sin(a), 0, .05 * np.cos(a))], [(.088, -.068), (.096, 0), (.088, .068), (-.063, .083), (-.088, 0), (-.063, -.083)], PALE, up=np.array([0, 1., 0]))
        for k in range(3): rope(p, (-.2, -.16, 1.1 - .02 * k), (.22, -.16, 1.08 - .02 * k), .010, St('wood', srgb('#d9cfae')), .22 + .03 * k, 5)
    return p


# ------------------------------------------------------------------------------------------------ goats

def oval(p, path, radii, n, tints, up=Z, surf='cloth'):
    """A body: ellipses (half width, half height) along a path, smooth all round, closed at the ends."""
    path = np.asarray(path, float)
    tan = np.gradient(path, axis=0)
    rows = []
    for c, t, (w, h) in zip(path, tan, radii):
        t = t / np.linalg.norm(t)
        r = np.cross(t, up); r /= np.linalg.norm(r)
        v = np.cross(r, t)
        an = np.arange(n) * 2 * np.pi / n
        rows.append(c + np.cos(an)[:, None] * r * w + np.sin(an)[:, None] * v * h)
    T = np.array([np.tile(np.asarray(k, float), (n, 1)) for k in tints])
    st = St(surf, smooth=75)
    p.grid(np.array(rows), st, closed_u=True, tint=T, flip=True)
    p.poly(rows[0], st.but(tint=tints[0])); p.poly(rows[-1][::-1], st.but(tint=tints[-1]))


def goat(lod, pose='stand', coat='#e9e0cf', dark='#4a3626', horned=True):
    """Goat, 0.68 m at the withers, facing -Y: barrel body, thin legs with dark knees, ears that hang sideways, horns swept back."""
    p = Part()
    c, d = srgb(coat), srgb(dark)
    n = 9 if lod == 0 else 5 if lod == 1 else 4
    lie = pose == 'lie'
    z = .20 if lie else .56
    spine = [(0, .44, z + .02), (0, .30, z + .03), (0, .05, z), (0, -.20, z + .01), (0, -.36, z + .07)]
    oval(p, spine, [(.06, .08), (.125, .145), (.15, .175), (.125, .165), (.075, .11)], n, [c, c, c * .95, d if pose == 'graze' else c, c])
    if pose == 'graze':
        neck = [(0, -.32, z + .07), (0, -.50, z - .06), (0, -.62, z - .30)]
        head = [(0, -.61, z - .28), (0, -.665, z - .37), (0, -.70, z - .50)]
    else:
        neck = [(0, -.30, z + .08), (0, -.44, z + .22), (0, -.50, z + .38)]
        head = [(0, -.46, z + .42), (0, -.55, z + .42), (0, -.72, z + .33)]
    oval(p, neck, [(.075, .11), (.06, .085), (.055, .07)], n - 1, [c, c, d])
    oval(p, head, [(.055, .065), (.062, .07), (.035, .04)], n - 1, [d, d, c])
    e = np.array(head[0]) + (0, -.02, .02)
    if lod < 2:
        for s in (-1, 1):                                        # ears
            q = [e + (s * .045, 0, .03), e + (s * .06, -.045, .02), e + (s * .20, -.03, -.05), e + (s * .19, .02, -.03)]
            st = St('cloth', d)
            p.add(q, st); p.add(q[::-1], st)
        if horned:
            for s in (-1, 1):
                b = e + (s * .03, .0, .05)
                k = np.array([(0, 0, 0), (s * .02, .05, .10), (s * .05, .13, .15)]) if pose != 'graze' else np.array([(0, 0, 0), (s * .02, .09, .07), (s * .05, .16, .02)])
                p.cyl(b + k[0], b + k[1], .018, .013, n=5 if lod == 0 else 3, st=St('horn' if False else 'paint', srgb('#5a4c3c')))
                p.cyl(b + k[1], b + k[2], .013, .004, n=5 if lod == 0 else 3, st=St('paint', srgb('#5a4c3c')))
        h = np.array(head[-1])
        p.cyl(h + (0, .05, -.02), h + (0, .07, -.12), .018, .003, n=4, st=St('cloth', d))                      # beard
        p.cyl((0, .45, z + .07), (0, .52, z + .15), .025, .008, n=4, st=St('cloth', d))                       # tail
    # Legs.
    k = 5 if lod == 0 else 3
    for x, y, f in ((-.075, -.26, 0), (.075, -.28, .05 if pose == 'graze' else -.03), (-.08, .28, .04), (.08, .32, -.03)):
        if lie:
            p.cyl((x * 1.4, y, .13), (x * 2.2, y - .16, .04), .04, .022, n=k, st=St('cloth', c, smooth=60))
            p.cyl((x * 2.2, y - .16, .04), (x * 1.6, y + .05, .03), .022, .016, n=k, st=St('cloth', d, smooth=60))
        else:
            back = y > 0
            hip_, knee, foot = (x, y, z - .02), (x, y + (.05 if back else -.01) + f * .4, .28), (x, y + f, .0)
            p.cyl(hip_, knee, .065 if back else .05, .024, n=k, st=St('cloth', c, smooth=60))
            if lod < 2:
                p.cyl(knee, foot, .023, .018, n=k, st=St('cloth', d, smooth=60))
                p.cyl((foot[0], foot[1] - .01, .045), (foot[0], foot[1] - .015, 0), .022, .026, n=k, st=St('paint', srgb('#2a241e')))
            else:
                p.cyl(knee, foot, .022, n=3, st=St('cloth', d))
    return p


# ------------------------------------------------------------------------------------------------ poles of the open coast

def pole(lod, corner=False):
    """Square concrete pole of 8.5 m for three wires: cross-arm of angle iron, porcelain insulators, a number in red."""
    p = Part()
    h = 8.5
    cast = St('render', (.74, .70, .62))
    w0, w1 = .30, .16
    p.frustum((0, 0, -1.0), (w0, w0), (w1, w1), h + 1.0, cast, skip='B')
    if lod == 0:                                                # the faces are hollow between the edges, with ribs
        for a in range(4):
            q = Part()
            for k in range(7):
                z0 = .9 + k * 1.02
                wa, wb = w0 + (w1 - w0) * (z0 + 1) / (h + 1), w0 + (w1 - w0) * (z0 + 1.8) / (h + 1)
                q.add([(-wa * .28, -wa / 2 - .004, z0), (wa * .28, -wa / 2 - .004, z0), (wb * .28, -wb / 2 - .004, z0 + .8), (-wb * .28, -wb / 2 - .004, z0 + .8)], cast.but(tint=cast.tint * .55))
            if a % 2 == 0: p += q.turn(90 * a)
    pts = [(-.85, 0, h - .28), (.85, 0, h - .28), (0, 0, h + .10)]
    if lod < 2:
        p.box((0, -.10, h - .62), (1.95, .07, .08), ZINC)
        for s in (-1, 1): bar(p, (s * .08, -.10, h - 1.15), (s * .62, -.10, h - .58), .04, ZINC)
        for x, y, z in pts:
            insulator(p, (x, -.10 if x else 0, z - .26), lod)
    else:
        p.box((0, -.10, h - .62), (1.95, .06, .10), ZINC)
    if corner and lod < 2:
        rope(p, (0, .05, h - .9), (0, 4.6, -.1), .012)
    if lod == 0:
        p.box((0, -.15, 1.75), (.17, .012, .22), PALE)
        p.box((0, -.158, 1.80), (.10, .006, .035), St('paint', srgb('#c8322a'))); p.box((0, -.158, 1.87), (.10, .006, .035), St('paint', srgb('#c8322a')))
    return p, [[x, z, (.10 if x else 0)] for x, y, z in pts]


B = dict(rays=24, reach=1.6)
book.put('sea_shrine', *(shrine(i) for i in range(3)), extras={'lamps': [lamp(0, -2.6, 3.0, 'red', .9), lamp(0, 2.0, 2.3, 'warm', 1.1)]}, rays=24, reach=2.2)
book.put('urn', *(urn(i) for i in range(2)), **B)
book.put('culvert_head', *(culvert_head(i) for i in range(3)), rays=24, reach=2.4, ground=-.5)
book.put('seat', bench(0), bench(1), **B)
book.put('round_table', round_table(0), round_table(1), **B)
book.put('map_board', *(map_board(i) for i in range(3)), **B)
book.put('parasol_a', *(parasol(i, 1) for i in range(3)), **B)
book.put('parasol_b', *(parasol(i, 2) for i in range(3)), **B)
book.put('kiosk', *(kiosk(i) for i in range(3)), extras={'lamps': [lamp(-.4, -1.2, 2.1, 'warm', .8)]}, **B)
book.put('ring_post', ring_post(0), ring_post(1), **B)
for name, a in (('goat_a', ('stand', '#ece4d4', '#8a6a4a')), ('goat_b', ('graze', '#a87850', '#2f241c')), ('goat_c', ('lie', '#e4dccb', '#3a2c22', False)), ('goat_d', ('stand', '#5a4434', '#1f1813'))):
    book.put(name, *(goat(i, *a) for i in range(3)), rays=20, reach=.7)
for name, corner in (('pole_line', False), ('pole_stay', True)):
    parts = [pole(i, corner) for i in range(3)]
    book.put(name, *(a for a, _ in parts), rays=16, reach=1.2, extras={'wires': parts[0][1], 'groups': [{'count': 3, 'sag': .00042, 'widths': [.017, .017, .017]}]})
book.save()
