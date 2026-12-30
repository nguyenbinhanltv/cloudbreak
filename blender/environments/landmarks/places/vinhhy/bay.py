"""
What floats and stands in the bay: fish farms put together from modules of 4 x 4 m cells, huts of the farmers, the raft
restaurant, a small beacon.   blender/environments/landmarks/build.sh places/vinhhy/bay.py
z = 0 is the water. A module is centred on its own middle; cells are 4.2 m apart, walkways lie on their borders.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from hulls import *  # noqa: E402,F403

book = Book('bay', place='vinhhy')
CELL = 4.2
PLANK = St('wood', srgb('#d3c9b4') * 1.35)
PLANKX = PLANK.but(rot=True)
BEAMS = St('wood', srgb('#a8967a') * 1.2)
DRUM = St('paint', srgb('#2f78d0'), smooth=60)
NETGREEN = St('weave', srgb('#3f7f62') * 1.4)
DECK = .42


def float_drum(p, x, y, along, lod, c=DRUM):
    """Lies half in the water under a walkway. along: 0 = along x, 1 = along y."""
    d = np.array([.46, 0, 0]) if along == 0 else np.array([0, .46, 0])
    o = np.array([x, y, .07])
    if lod == 0:
        p.cyl(o - d, o + d, .29, n=8, st=c, caps='01')
    else:
        p.cyl(o - d, o + d, .29, n=4, st=c, turn=np.pi / 4)


def walkway(p, x0, y0, x1, y1, lod, w=.55, dz=0.0):
    """Planks on two beams."""
    along = 0 if abs(x1 - x0) > abs(y1 - y0) else 1
    cx, cy, l = (x0 + x1) / 2, (y0 + y1) / 2, abs(x1 - x0) + abs(y1 - y0) + w
    size = (l, w) if along == 0 else (w, l)
    st = PLANK if along else PLANKX
    p.box((cx, cy, DECK - .05 + dz), (*size, .05), st, skip='B')
    if lod == 0:
        for s in (-1, 1):
            q = (cx, cy + s * (w / 2 - .08), DECK - .17) if along == 0 else (cx + s * (w / 2 - .08), cy, DECK - .17)
            p.box(q, (l - .1, .08, .12) if along == 0 else (.08, l - .1, .12), BEAMS, skip='T')


def cells(nx, ny, covers, lod, seed, extras=''):
    p = Part()
    g = np.random.default_rng(seed)
    X, Y = nx * CELL / 2, ny * CELL / 2
    xs, ys = np.linspace(-X, X, nx + 1), np.linspace(-Y, Y, ny + 1)
    if lod == 2:
        # From afar: a pale grid over a blue line.
        PLANK, PLANKX = (St('wood', srgb('#d3c9b4') * 1.9, rot=r) for r in (False, True))
        for y in ys:
            p.box((0, y, .02), (2 * X + .55, .5, DECK - .02), St('paint', srgb('#4f9ad8') * 1.2), top=PLANKX, skip='B' if y in (ys[0], ys[-1]) else 'BNS')
        for x in xs:
            p.box((x, 0, .02), (.5, 2 * Y - .5, DECK - .02), St('paint', srgb('#4f9ad8') * 1.2), top=PLANK, skip='BNS' if x in (xs[0], xs[-1]) else 'BNSEW')
        for i, j in covers:
            x, y = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            p.add([(x - 1.85, y - 1.85, .52), (x + 1.85, y - 1.85, .52), (x + 1.85, y + 1.85, .52), (x - 1.85, y + 1.85, .52)], St('cloth', srgb(covers[(i, j)])))
        return p
    for k, y in enumerate(ys):
        walkway(p, -X, y, X, y, lod, .62 if k == ny // 2 else .5, .012)
        for i in range(nx):
            float_drum(p, (xs[i] + xs[i + 1]) / 2 + g.uniform(-.5, .5), y, 0, lod, DRUM if g.random() < .85 else St('paint', srgb('#5fa0c0'), smooth=60))
    for x in xs:
        walkway(p, x, -Y + .3, x, Y - .3, lod, .5)
        for j in range(ny):
            float_drum(p, x, (ys[j] + ys[j + 1]) / 2 + g.uniform(-.5, .5), 1, lod)
    for i in range(nx):
        for j in range(ny):
            x, y = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            k = CELL / 2 - .30
            c = [(x - k, y - k), (x + k, y - k), (x + k, y + k), (x - k, y + k)]
            for a, b in zip(c, c[1:] + c[:1]):               # the net goes down from the beams
                p.add([(*b, -.35), (*a, -.35), (*a, DECK - .06), (*b, DECK - .06)], NETGREEN)
            if (i, j) in covers:                              # shade cloth, it hangs through in the middle
                st = St('cloth', srgb(covers[(i, j)]), smooth=60)
                n = 4 if lod == 0 else 2
                u = np.linspace(-1, 1, n + 1)
                rows = [[(x + a * (k + .12), y + b * (k + .12), DECK + .10 - .26 * (1 - a * a) * (1 - b * b)) for a in u] for b in u]
                p.grid(rows, st)
    # Poles with a line between them, and what lies about.
    if lod == 0 or 'poles' in extras:
        tops = []
        for x, y in ((-X, Y), (-X / 3, Y), (X / 3, Y), (X, Y)):
            p.cyl((x, y + .18, -.1), (x + .04, y + .18, 1.75), .035, n=4 if lod == 0 else 3, st=BEAMS)
            tops.append((x + .04, y + .18, 1.62))
        for a, b in zip(tops[:-1], tops[1:]):
            rope(p, a, b, .012, IRON, .12, 3 if lod == 0 else 1)
            if lod == 0:                                      # net hung up to dry
                m = sag(a, b, 4, .12)
                if g.random() < .7:
                    drop = np.array([.75, .95, .85, 1.0, .7]) * g.uniform(.7, 1.0)
                    low = m - np.stack([np.zeros(5), np.full(5, .05), drop], 1)
                    p.grid([low, m], St('weave', (.55, 1, .78))); p.grid([low, m], St('weave', (.45, .85, .65)), flip=True)
    drum(p, -X + .05, -Y + .7, DECK, '#2f78d0', lod)
    drum(p, X - .02, Y - 1.3, DECK, '#d8d4c8', lod)
    crate(p, 0, .05, DECK + .01, '#e8e4d8', 12)
    if lod == 0:
        crate(p, .72, -.02, DECK + .01, '#d8412f', -8)
        coil(p, X - .05, -Y + .4, DECK, .24, BEAMS.but(tint=srgb('#d9c79a')))
        heap(p, -X + .02, .1, DECK, .33, .36, St('weave', srgb('#2f8f63') * 3), seed)
    return p


def hut(wall, roof, lod, tarpaulin=False, seed=1):
    """3 x 4 m on a floating platform as wide as a cell: plank walls, a porch, a sheet or a tarpaulin with tyres on it as roof."""
    p = Part()
    g = np.random.default_rng(seed)
    P = CELL / 2 + .25
    if lod < 2:
        p.box((0, 0, DECK - .06), (2 * P, 2 * P + .7, .08), PLANK, skip='B')
        for y in (-1.7, 0, 1.7):
            for x in (-1.55, 0, 1.55):
                float_drum(p, x, y, 0, lod)
        if lod == 0:
            for s in (-1, 1):
                p.box((0, s * (P + .25), DECK - .20), (2 * P, .1, .14), BEAMS, skip='T')
    else:
        p.box((0, 0, .02), (2 * P, 2 * P + .7, DECK), St('paint', srgb('#4f9ad8') * 1.2), top=PLANK, skip='B')
    z, h, hf = DECK + .02, 1.95, 2.35
    x0, x1, y0, y1 = -1.5, 1.5, -1.15, 2.3
    w = St('wood', srgb(wall) * (1.7 if lod < 2 else 2.1), rot=True)
    if lod < 2:
        p.poly([(x0, y0, z), (x1, y0, z), (x1, y0, z + hf), (x0, y0, z + hf)], w, holes=[[(-.95, y0, z + .02), (-.95, y0, z + 1.85), (-.15, y0, z + 1.85), (-.15, y0, z + .02)], [(.35, y0, z + .85), (.35, y0, z + 1.65), (1.15, y0, z + 1.65), (1.15, y0, z + .85)]] if lod == 0 else ())
    else:
        p.add([(x0, y0, z), (x1, y0, z), (x1, y0, z + hf), (x0, y0, z + hf)], w)
    p.add([(x1, y1, z), (x0, y1, z), (x0, y1, z + h), (x1, y1, z + h)], w)
    p.add([(x1, y0, z), (x1, y1, z), (x1, y1, z + h), (x1, y0, z + hf)], w)
    p.add([(x0, y1, z), (x0, y0, z), (x0, y0, z + hf), (x0, y1, z + h)], w)
    dark = St('paint', (.03, .028, .026))
    if lod == 0:                                              # dark room behind door and window
        p.add([(x0 + .06, y0 + .5, z), (x1 - .06, y0 + .5, z), (x1 - .06, y0 + .5, z + 2.1), (x0 + .06, y0 + .5, z + 2.1)], dark)
        p.box((.75, y0 - .22, z + .80), (.95, .06, .04), BEAMS)
        q = Part().box((0, 0, 0), (.86, .03, .82), w).tilt('x', 62).move(.75, y0 - .32, z + 1.75)       # shutter propped open
        p += q
        for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
            p.box((x, y, z), (.10, .10, h), BEAMS, skip='TB')
    elif lod == 1:
        p.add([(-.95, y0 - .015, z), (-.15, y0 - .015, z), (-.15, y0 - .015, z + 1.85), (-.95, y0 - .015, z + 1.85)], dark)
        p.add([(.35, y0 - .015, z + .85), (1.15, y0 - .015, z + .85), (1.15, y0 - .015, z + 1.65), (.35, y0 - .015, z + 1.65)], dark)
    # Roof falls to the back; a porch roof in front of the same piece.
    yf, yb = y0 - 1.15, y1 + .3
    k = (hf - h) / (y1 - y0)
    zt = lambda y: z + hf + .06 - (y - y0) * k
    if tarpaulin:
        st = St('cloth', srgb(roof), smooth=50)
        n = 5 if lod == 0 else 2 if lod == 1 else 1
        ys, xs = np.linspace(yf, yb, n + 1), np.linspace(x0 - .3, x1 + .3, n + 1)
        rows = [[(x, y, zt(y) + (0 if lod else g.uniform(-.05, .06)) - (.22 if abs(x) > 1.7 else 0)) for x in xs] for y in ys]
        p.grid(rows, st)
        if lod < 2: p.grid(np.array(rows) - (0, 0, .02), st.but(tint=st.tint * .5), flip=True)
        if lod == 0:
            for x, y in ((-.8, .4), (.7, 1.3), (.9, -.6)):
                q = [(x + .26 * np.cos(a), y + .26 * np.sin(a), zt(y) + .06) for a in np.linspace(0, 2 * np.pi, 9)]
                p.sweep(q, [(.07, -.05), (.07, .05), (-.07, .05), (-.07, -.05)], RUBBER)
    else:
        st = St('tin', srgb(roof) * 1.35)
        if lod < 2:
            sheet(p, x0 - .3, x1 + .3, yf, zt(yf), yb, zt(yb), st)
        else:
            p.add([(x0 - .3, yf, zt(yf)), (x1 + .3, yf, zt(yf)), (x1 + .3, yb, zt(yb)), (x0 - .3, yb, zt(yb))], st)
        if lod == 0:                                          # solar panel and stones against the wind
            q = Part().box((0, 0, 0), (1.15, .75, .04), St('paint', srgb('#16243c')), side=ZINC).tilt('x', 8).move(.3, .6, zt(.6) + .12)
            p += q
            for x, y in ((-1.2, 1.8), (1.3, 1.9), (-1.3, -.4)):
                p.box((x, y, zt(y)), (.28, .2, .14), St('render', (.5, .48, .44)), skip='B')
    if lod < 2:
        for x in (-1.45, 1.45):
            p.cyl((x, yf + .15, DECK), (x, yf + .15, zt(yf) - .02), .045, n=5 if lod == 0 else 3, st=BEAMS)
        drum(p, 1.75, -1.7, DECK, '#2f78d0', lod); drum(p, 1.80, 1.2, DECK, '#2f78d0', lod)
    if lod == 0:
        drum(p, 1.62, .55, DECK, '#c9d6da', 0, .7, .25)
        stool(p, -.4, -1.75, DECK + .02, srgb('#c8322a'), 20); stool(p, .35, -1.95, DECK + .02, srgb('#2f6fc0'), 60)
        rope(p, (-1.45, yf + .15, z + 1.75), (1.45, yf + .15, z + 1.72), .01, IRON, .08, 4)
        for x, w_, c in ((-1.05, .42, (.85, .85, .82)), (-.45, .5, tuple(srgb('#5b8fc0'))), (.25, .40, tuple(srgb('#c9583f'))), (.85, .46, tuple(srgb('#e2c98a')))):
            printed(p, 'stripes', [(x, yf + .14, z + 1.12), (x + w_, yf + .14, z + 1.12), (x + w_, yf + .14, z + 1.68), (x, yf + .14, z + 1.68)], tint=c, crop=(0, .14, 1, .24), wind=np.array([(.05, x, 1, 0), (.05, x + .1, 1, 0), (0, x, 1, 0), (0, x, 1, 0)]))
    return p


def restaurant(lod):
    """Floating restaurant, 14 x 26 m: open hall on posts under a red hip roof with a raised middle, kitchen at the back, basins for the fish in front."""
    p = Part()
    X, Y = 7.0, 13.0
    if lod < 2:
        p.box((0, 0, DECK - .04), (2 * X, 2 * Y, .10), PLANK, side=BEAMS, skip='B')
        for y in np.linspace(-Y + .7, Y - .7, 13 if lod == 0 else 9):
            for s in (-1, 1):
                float_drum(p, s * (X - .42), y, 1, lod)
        for x in np.linspace(-X + 1.6, X - 1.6, 7 if lod == 0 else 5):
            for s in (-1, 1):
                float_drum(p, x, s * (Y - .42), 0, lod)
    else:
        p.box((0, 0, 0), (2 * X, 2 * Y, DECK + .06), St('paint', srgb('#4f9ad8') * 1.2), top=PLANK, skip='B')
    z = DECK + .06
    RT = St('tin', srgb('#c4412e'), smooth=0)
    x0, x1, y0, y1, ze = -5.4, 5.4, -8.2, 9.6, z + 2.65
    hip(p, x0, x1, y0, y1, ze, 1.75, RT, .75, 1)
    # Raised vent roof on the ridge.
    p.box((0, .7, ze + 1.05), (3.2, 9.4, .85), St('plank', srgb('#c9b28c')), skip='BT')
    gable(p, -1.6, 1.6, -4.0, 5.4, ze + 1.85, .55, RT, St('plank', srgb('#c9b28c')), .45, 'y', 1)
    wood = St('wood', srgb('#8f6d49'))
    if lod < 2:
        if lod == 0:
            p.add([(x0 - .7, y1 + .7, ze - .40), (x1 + .7, y1 + .7, ze - .40), (x1 + .7, y0 - .7, ze - .40), (x0 - .7, y0 - .7, ze - .40)], St('plank', srgb('#8f7a5c')))
        for y in np.linspace(y0, y1, 7 if lod == 0 else 4):
            for x in (x0, 0, x1) if lod == 0 else (x0, x1):
                p.box((x, y, z), (.18, .18, 2.72), wood, skip='TB')
        # Rail round the deck, blue and white.
        for s in (-1, 1):
            for zz in (.95, .5) if lod == 0 else (.8,):
                p.box((s * (X - .12), 0, z + zz), (.06, 2 * Y - .2, .07 if lod == 0 else .3), PALE)
            p.box((0, -Y + .12, z + .95 if lod == 0 else z + .8), (2 * X - 5.0, .06, .07), PALE)
            if lod == 0:
                for y in np.arange(-Y + .2, Y, 1.96):
                    p.box((s * (X - .12), y, z), (.07, .07, 1.0), St('paint', srgb('#2a86c8')), skip='B')
        # Kitchen.
        kw = St('render', srgb('#a9cbd6') * 1.15)
        p.box((0, 7.6, z), (10.4, 3.8, 2.5), kw, skip='BT')
        opening(p, 'S', -2.6, z + .9, 3.0, 1.2, 'shop', 5.7); opening(p, 'S', 1.2, z, .95, 2.0, 'door', 5.7, srgb('#9cc4e0')); opening(p, 'S', 3.6, z + .9, 1.4, 1.1, 'open', 5.7)
        for s in (-1, 1):
            opening(p, 'E' if s > 0 else 'W', 7.6, z + 1.0, 1.3, 1.1, 'casement', s * 5.2)
        # Tables in two rows with stools round them.
        for i, y in enumerate((-6.4, -3.6, -.8, 2.0)):
            for s in (-1, 1):
                x = s * 2.7
                if lod == 0:
                    p.box((x, y, z + .70), (1.5, .85, .04), St('steel', (1.5, 1.5, 1.5)))
                    p.box((x, y, z), (.5, .4, .70), St('steel', (.6, .6, .6)), skip='TB')
                    for k, (dx, dy) in enumerate(((-.5, -.75), (.5, -.75), (-.5, .75), (.5, .75))):
                        c = srgb('#c8322a' if (i + k) % 3 else '#2f6fc0')
                        p.frustum((x + dx, y + dy, z), (.34, .34), (.26, .26), .45, St('paint', c), skip='B')
                else:
                    p.box((x, y, z + .3), (1.5, 1.7, .42), St('paint', srgb('#a45a4c')), skip='B')
        # Fish basins in the front deck, boards with the menu, plants in pots, a board with the name.
        for x in (-3.4, 3.4):
            p.box((x, -10.9, z), (3.2, 2.2, .55), St('paint', srgb('#2a86c8')), skip='B', top=St('paint', srgb('#123c48')))
        printed(p, 'raft_name', [(-2.6, y0 - .72, ze - .34), (2.6, y0 - .72, ze - .34), (2.6, y0 - .72, ze + .50), (-2.6, y0 - .72, ze + .50)])
        p.box((0, y0 - .66, ze - .38), (5.6, .06, .94), St('paint', srgb('#1a5f8f')))
        drum(p, -6.0, 10.4, z, '#2f78d0', lod); drum(p, -6.1, 11.1, z, '#2f78d0', lod); drum(p, 6.0, 10.9, z, '#2f78d0', lod)
        if lod == 0:
            for s in (-1, 1):
                p.cyl((s * (X - .3), -Y + .3, z), (s * (X - .3), -Y + .3, z + 4.2), .035, n=5, st=ZINC)
                cloth(p, 'festival', (s * (X - .3), -Y + .3, z + 3.1), (1.0 * (1 if s > 0 else -1), 0, 0), (0, 0, 1.0), 3, 1, .14)
            for x in np.linspace(-4.6, 4.6, 6):
                p.lathe([(.0, 0), (.06, .02), (.10, .10), (.06, .18), (.0, .20)], 6, St('paint', srgb('#d8412f'), smooth=60), (x, y0 - .3, ze - .60))
    else:
        for s in (-1, 1):
            p.box((s * (X - .12), 0, z + .5), (.05, 2 * Y - .2, .5), PALE.but(tint=srgb('#a8c4d4')), skip='TB')
            for y in (y0, y1):
                p.box((s * 5.4, y, z), (.25, .25, 2.6), wood, skip='TB')
        p.box((0, 7.6, z), (10.4, 3.8, 2.5), St('render', srgb('#a9cbd6')), skip='BT')
        p.box((0, -2.2, z), (6.6, 10, .7), St('paint', srgb('#8a5a50')), skip='B')
    return p


def beacon(lod):
    """Small light on a rock: concrete foot, tapered steel tower banded red and white, lantern with a gallery."""
    p = Part()
    c = St('render', (.70, .67, .60))
    n = 12 if lod == 0 else 8 if lod == 1 else 6
    p.lathe([(1.9, -1.6), (1.75, .7), (1.55, .75), (.0, .75)], n, c)
    r = lambda z: 1.05 - .055 * z
    for k in range(5):
        p.cyl((0, 0, .7 + k * 1.15), (0, 0, .7 + (k + 1) * 1.15), r(k * 1.15), r((k + 1) * 1.15), n=n, st=St('paint', srgb('#c8322a' if k % 2 == 0 else '#f0ece0')))
    z = .7 + 5 * 1.15
    p.lathe([(.7, z), (1.25, z + .02), (1.25, z + .16), (.0, z + .16)], n, c)
    p.lathe([(.42, z + .16), (.42, z + 1.05)], n, St('paint', srgb('#bfe0df')))
    p.lathe([(.62, z + 1.03), (.55, z + 1.18), (.08, z + 1.42), (.0, z + 1.45)], n, St('paint', srgb('#c8322a')))
    if lod < 2:
        for a in np.arange(8 if lod == 0 else 4) * 2 * np.pi / (8 if lod == 0 else 4):
            p.cyl((1.18 * np.cos(a), 1.18 * np.sin(a), z + .16), (1.18 * np.cos(a), 1.18 * np.sin(a), z + .95), .022, n=3, st=ZINC)
        for zz in (.55, .95) if lod == 0 else (.95,):
            p.lathe([(1.16, z + zz), (1.20, z + zz + .03), (1.16, z + zz + .05)], n, ZINC)
    if lod == 0:
        for s in (-1, 1):
            p.cyl((s * .2, -1.12, .7), (s * .2, -.85, z), .022, n=4, st=ZINC)
        for k in range(14):
            t = k / 14
            p.cyl((-.2, -1.12 + .27 * t, .9 + (z - .9) * t), (.2, -1.12 + .27 * t, .9 + (z - .9) * t), .014, n=3, st=ZINC)
        p.box((0, -1.06, .72), (.8, .06, 1.7), St('paint', srgb('#4d5a55')))
        p.box((.9, .75, .75), (.6, .5, .5), c, skip='B')
        q = Part().box((0, 0, 0), (1.0, .7, .04), St('paint', srgb('#16243c')), side=ZINC).tilt('x', 25).move(.9, .75, 1.45)
        p += q
    return p


B = dict(rays=22, reach=1.8, ground=None, power=.7)
BLACKNET, GREENNET = '#3c5a58', '#56a67c'
three = {(0, 1): GREENNET, (2, 0): BLACKNET}
book.put('cage_a', cells(3, 2, three, 0, 1, 'poles'), cells(3, 2, three, 1, 1, 'poles'), cells(3, 2, three, 2, 1), **B)
four = {(1, 1): GREENNET, (1, 0): GREENNET, (0, 0): BLACKNET}
book.put('cage_b', cells(3, 2, four, 0, 5), cells(3, 2, four, 1, 5), cells(3, 2, four, 2, 5), **B)
two = {(0, 0): BLACKNET}
book.put('cage_c', cells(2, 2, two, 0, 9, 'poles'), cells(2, 2, two, 1, 9), cells(2, 2, two, 2, 9), **B)
for name, a in (('hut_a', ('#7fb4da', '#c8573a', False, 1)), ('hut_b', ('#dcc6a4', '#3f8fdc', True, 2)), ('hut_c', ('#a9d3b6', '#5fb4b8', False, 3)), ('hut_d', ('#d6c09e', '#e08a3a', True, 4))):
    book.put(name, *(hut(a[0], a[1], i, a[2], a[3]) for i in range(3)), extras={'lamps': [lamp(-.55, -1.6, 2.3, 'warm', .8)]}, **B)
book.put('raft_restaurant', *(restaurant(i) for i in range(3)), extras={'lamps': [lamp(-3, -4, 2.7, 'warm', 1.1), lamp(3, 0, 2.7, 'warm', 1.1), lamp(-3, 4, 2.7, 'warm', 1.1), lamp(0, -8.9, 3.7, 'tube', 1.0)]}, **B)
book.put('beacon', *(beacon(i) for i in range(3)), rays=22, reach=1.8, ground=0.)
book.save()
