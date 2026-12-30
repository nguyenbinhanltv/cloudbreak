"""
The harbour: ice house, heaps of net, drums, foam boxes, anchovy racks, bollards, the bays of the pier.
  blender/environments/landmarks/build.sh places/vinhhy/quay.py
Front towards -Y, origin on the ground; the pier has z = 0 at the water and runs along Y.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from hulls import *  # noqa: E402,F403

book = Book('quay', place='vinhhy')
CONCRETE = St('render', (.70, .66, .58))
WET = St('concrete', (.8, .76, .66))
GREENNET, BLUENET, RUSTNET = (St('weave', c) for c in ((.42, 1, .66), (.34, .72, 1), (1, .62, .32)))
SILVER = St('cloth', (.52, .58, .64))


def bollard(lod):
    """Cast iron mushroom on a concrete block, a turn of rope left on it."""
    p = Part()
    n = 10 if lod == 0 else 5
    p.box((0, 0, -.3), (.62, .62, .38), CONCRETE, skip='B')
    st = St('paint', srgb('#33363a'), smooth=60)
    p.lathe([(.17, .08), (.13, .18), (.125, .38), (.21, .46), (.22, .52), (.14, .57), (.0, .58)] if lod == 0 else [(.17, .08), (.13, .38), (.21, .48), (.0, .57)], n, st)
    if lod == 0:
        rp = St('wood', srgb('#cdbf98'))
        for k in range(3):
            q = [((.155 + .012 * (k % 2)) * np.cos(a), (.155 + .012 * (k % 2)) * np.sin(a), .20 + .035 * k) for a in np.linspace(0, 2 * np.pi, 11)]
            p.sweep(q, [(.018, -.017), (.02, .017), (-.018, .017), (-.018, -.017)], rp)
        coil(p, .55, .25, 0, .30, rp)
    return p


def ice_house(lod):
    """6 x 10 m, lime white with blue doors, a sheet roof, the chute that sends crushed ice down to the boats, pipes and a cooler."""
    p = Part()
    X, D, h, z0 = 3.0, 10.0, 3.35, .15
    W, B_ = St('render', srgb('#f1eee4') * 1.1), St('paint', srgb('#2f7fc0'))
    p.box((0, 0, -1.0), (2 * X + .3, D + .3, 1.15), CONCRETE, skip='B')
    p.box((0, 0, z0), (2 * X, D, h - z0), W, skip='BT')
    p.box((0, 0, z0), (2 * X + .03, D + .03, .55), St('render', srgb('#5f9cc0')), skip='BT')
    gable(p, -X, X, -D / 2, D / 2, h, .95, St('fibro', (1.15, 1.15, 1.12)), W, .35, 'y', max(lod, 1))
    # Doors of the store: wide, thick, on long hinges.
    for x, w in ((-1.3, 2.0), (1.55, 1.1)):
        p.box((x, -D / 2 - .05, z0 + .02), (w, .12, 2.3), B_, skip='BN')
        if lod == 0:
            for z in (.55, 1.8):
                p.box((x, -D / 2 - .13, z0 + z), (w * .96, .04, .09), ZINC, skip='N')
            p.box((x + w * .36, -D / 2 - .16, z0 + 1.1), (.07, .1, .34), ZINC)
    if lod < 2:
        printed(p, 'wall_ice', [(-2.6, -D / 2 - .03, 2.62), (.2, -D / 2 - .03, 2.62), (.2, -D / 2 - .03, 3.28), (-2.6, -D / 2 - .03, 3.28)])
        printed(p, 'wall_ice', [(X + .03, -2.6, 1.55), (X + .03, 1.2, 1.55), (X + .03, 1.2, 2.5), (X + .03, -2.6, 2.5)])
        opening(p, 'E', 3.4, 1.4, 1.1, .9, 'vents', X); opening(p, 'W', 2.0, 1.4, 1.1, .9, 'vents', -X); opening(p, 'W', -2.4, 1.4, 1.1, .9, 'casement', -X)
        # Chute from a hatch high on the water side.
        for a, b, c in ((-.32, -.26, .30), (.26, .32, .30), (-.32, .32, .05)):
            q = [(a, -D / 2 - .05, 2.05), (b, -D / 2 - .05, 2.05), (b, -D / 2 - 3.0, .95), (a, -D / 2 - 3.0, .95)]
            q = [(x + .45, y, z) for x, y, z in q]
            up = [(x, y, z + c) for x, y, z in q]
            st = St('steel', (1.2, 1.25, 1.3))
            p.add(up, st); p.add([up[3], up[2], q[2], q[3]], st); p.add([q[1], q[0], q[3], q[2]], st)
            p.add([q[0], up[0], up[3], q[3]], st); p.add([up[1], q[1], q[2], up[2]], st)
        for s in (.2, .7):
            p.cyl((s, -D / 2 - 2.8, 0), (s, -D / 2 - 2.8, 1.0), .03, n=4, st=ZINC)
        # Cooler and pipes on the side.
        p.box((X + .55, -3.9, 0), (.9, 1.3, 1.25), St('steel', (.9, .92, .92)), skip='B')
        p.cyl((X + .55, -3.9, 1.25), (X + .55, -3.9, 1.32), .42, n=10 if lod == 0 else 6, st=St('steel', (.35, .35, .36)), caps='1')
    if lod == 0:
        for z in (.7, .85):
            p.cyl((X + .06, -3.3, z + 1.8), (X + .06, 4.6, z + 1.8), .035, n=5, st=St('steel', (.8, .5, .35)))
        p.cyl((X + .06, -3.6, 1.0), (X + .06, -3.6, 2.6), .035, n=5, st=St('steel', (.8, .5, .35)))
        crate(p, -2.4, -D / 2 - .8, .15, '#3f8fcf', 10); crate(p, -2.35, -D / 2 - .82, .45, '#d8412f', -6); crate(p, -1.6, -D / 2 - .7, .15, '#3f8fcf', 80)
        for x, y in ((2.5, -5.7), (2.6, -6.3)): p.rbox((x, y, .0), (.62, .42, .42), St('paint', srgb('#f4f4ee')), .03, 'B')
    return p


def nets(lod, seed, mix):
    """Seine nets thrown down in heaps, the line of floats on top, one end drawn out to be mended."""
    p = Part()
    g = np.random.default_rng(seed)
    for k, (x, y, r, h) in enumerate(((0, 0, 1.45, .78), (1.75, .55, 1.0, .50), (-1.45, .85, .85, .40))):
        heap(p, x, y, -.05, r, h, mix[k % len(mix)], seed + k, min(lod, 1))
        if lod == 0:
            a = g.uniform(0, 6.28)
            line = [(x + r * q * np.cos(a + q * 3.2), y + r * q * np.sin(a + q * 3.2), -.05 + h * max(.10, .98 - .95 * q) + .05) for q in np.linspace(.15, .95, 9)]
            for u in line:
                p.lathe([(.0, -.05), (.05, -.03), (.055, .03), (.0, .05)], 5, St('paint', srgb('#f0b23a' if k % 2 else '#e8e4d8'), smooth=60), u)
    if lod < 2:                                                  # the end that is being mended, drawn out along the ground
        heap(p, 1.5, -1.05, -.05, .62, .20, mix[0], seed + 7, min(lod, 1), flat=2.3)
    return p


def drums(lod, seed=1):
    """Blue plastic drums waiting for a new raft, some lying."""
    p = Part()
    g = np.random.default_rng(seed)
    spots = [(0, 0), (.64, .08), (.30, .60), (-.62, .12), (-.30, .66), (1.25, .25)]
    for k, (x, y) in enumerate(spots):
        if lod == 2: p.box((x, y, 0), (.5, .5, .88), St('paint', srgb('#2f78d0' if k != 4 else '#d8d4c8')), skip='B')
        else: drum(p, x, y, 0, '#2f78d0' if k != 4 else '#d8d4c8', lod)
    for x, y, a in ((.05, 1.35, 12), (.10, 1.98, 6), (-1.4, -.4, 70)) if lod < 2 else ():
        drum(p, x, y, 0, '#2f78d0', lod, lying=a)
    if lod == 2: p.box((.07, 1.66, 0), (.9, 1.1, .5), St('paint', srgb('#2f78d0')), skip='B')
    if lod < 2: drum(p, .08, 1.66, .50, '#2f78d0', lod, lying=9)
    return p


def boxes(lod):
    """White foam boxes and fish crates in uneven stacks, a trolley with two wheels."""
    p = Part()
    g = np.random.default_rng(4)
    foam = St('paint', srgb('#f3f3ec'))
    for i, (x, y, n) in enumerate(((0, 0, 4), (.75, .05, 3), (1.5, -.03, 2), (.35, .62, 3), (-.72, .15, 2))):
        if lod == 2:
            p.box((x, y, 0), (.72, .5, n * .365), foam, skip='B')
            continue
        for k in range(n):
            q = Part()
            if lod == 0:
                q.rbox((0, 0, 0), (.68, .46, .30), foam, .02, 'B'); q.box((0, 0, .30), (.70, .48, .06), foam.but(tint=foam.tint * .92), skip='B')
            else:
                q.box((0, 0, 0), (.69, .47, .36), foam, skip='B')
            p += q.turn(g.uniform(-9, 9)).move(x + g.uniform(-.04, .04), y, k * .365)
    for x, y, z, c, t in ((-1.5, -.4, 0, '#d8412f', 12), (-1.48, -.4, .3, '#3f8fcf', 4), (-1.52, -.38, .6, '#d8412f', -8), (-2.2, -.2, 0, '#3f8fcf', -20), (-2.2, -.2, .3, '#e8c23a', -14)) if lod < 2 else ():
        crate(p, x, y, z, c, t)
    if lod == 2:
        p.box((-1.5, -.4, 0), (.62, .44, .9), St('paint', srgb('#c8483a')), skip='B'); p.box((-2.2, -.2, 0), (.62, .44, .6), St('paint', srgb('#4f8fc0')), skip='B')
    if lod < 2:
        a = St('steel', srgb('#3f7fae'))
        p.box((1.9, .85, .22), (.75, 1.3, .05), a)
        for s in (-.32, .32):
            p.cyl((1.9 + s, .85 - .1, .20), (1.9 + s + .06, .85 - .1, .20), .2, n=9 if lod == 0 else 5, st=RUBBER, caps='01')
            p.cyl((1.9 + s, 1.5, .24), (1.9 + s, 2.0, .95), .02, n=4 if lod == 0 else 3, st=a)
        p.cyl((1.58, 2.0, .95), (2.22, 2.0, .95), .02, n=4 if lod == 0 else 3, st=a)
        crate(p, 1.9, .7, .27, '#3f8fcf', 88)
    return p


def rack(lod, full=1.0, seed=1):
    """Drying rack, 1.2 x 2.4 m: a frame of bamboo on crossed legs, net over it, anchovies spread thin and silver."""
    p = Part()
    g = np.random.default_rng(seed)
    X, Y, z = .6, 1.2, .74
    bb = St('bamboo', (1, .95, .85), smooth=60)
    if lod == 2:
        p.add([(-X, -Y, z), (X, -Y, z), (X, Y, z + .10), (-X, Y, z + .10)], SILVER)
        for y in (-Y * .8, Y * .8):
            p.box((0, y, 0), (1.0, .04, z), St('bamboo', (1.5, 1.4, 1.2)), skip='BTEW')
        return p
    n = 5 if lod == 0 else 3
    zz = lambda y: z + .05 * (y + Y) / 1.2
    for s in (-1, 1):
        p.cyl((s * X, -Y - .12, zz(-Y)), (s * X, Y + .12, zz(Y)), .024, n=n, st=bb)
        p.cyl((-X - .06, s * Y, zz(s * Y) + .02), (X + .06, s * Y, zz(s * Y) + .02), .022, n=n, st=bb)
        for y in (-Y * .8, Y * .8):
            p.cyl((s * X * 1.05, y, 0), (-s * X * .85, y, zz(y)), .022, n=n, st=bb)
    p.add([(-X, -Y, zz(-Y) - .01), (-X, Y, zz(Y) - .01), (X, Y, zz(Y) - .01), (X, -Y, zz(-Y) - .01)], St('weave', (.35, .5, .45)))
    # The fish lie in drifts: a few shades of silver, thin at the edges.
    ys, xs = np.linspace(-Y + .05, Y - .05, 9 if lod == 0 else 2), np.linspace(-X + .04, X - .04, 5 if lod == 0 else 2)
    P = np.array([[(x, y, zz(y) + .012 + (g.uniform(0, .02) if lod == 0 else 0)) for x in xs] for y in ys])
    T = np.array([[np.array([.46, .52, .58]) * g.uniform(.55, 1.35) for _ in xs] for _ in ys])
    p.grid(P, St('cloth', smooth=50), tint=T)
    if lod == 0 and full < 1:
        crate(p, X + .45, -.5, 0, '#3f8fcf', 85)
    return p


def pier_bay(lod, end=False):
    """Six metres of the pier: slab with kerbs on a cross-head and two square piles, dark and shelled below the tide mark. Deck at z = 2.0."""
    p = Part()
    L, w, zt = 6.0, 4.0, 2.0
    p.box((0, 0, zt - .32), (w, L, .32), CONCRETE, skip='NS' if not end else 'S', top=St('render', (.78, .74, .65)))
    for s in (-1, 1):
        if lod < 2: p.box((s * (w / 2 - .11), 0, zt), (.22, L, .16), CONCRETE, skip='BNS' if not end else 'B')
    p.box((0, -1.5, zt - .92), (w + .1, .62, .62), CONCRETE.but(tint=CONCRETE.tint * .9), skip='T')
    for s in (-1, 1):
        p.box((s * 1.45, -1.5, .55), (.42, .42, .6), CONCRETE.but(tint=CONCRETE.tint * .85), skip='TB')
        p.box((s * 1.45, -1.5, -5.5), (.44, .44, 6.05), WET, skip='TB')
    if lod < 2:
        for s in (-1, 1):                                      # tyres on chains for the tour boats
            for y in (-1.6, 1.3):
                if lod == 0:
                    ring = [(s * (w / 2 + .10), y + .30 * np.cos(a), 1.25 + .30 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 9)]
                    p.sweep(ring, [(.06, -.08), (.08, 0), (.06, .08), (-.07, .07), (-.07, -.07)], RUBBER, up=np.array([1., 0, 0]))
                    rope(p, (s * (w / 2 + .10), y, 1.5), (s * (w / 2 - .02), y, zt + .1), .014)
                else:
                    p.box((s * (w / 2 + .09), y, .95), (.16, .6, .6), RUBBER)
        b = Part()
        n = 8 if lod == 0 else 4
        b.lathe([(.12, 0), (.10, .26), (.17, .34), (.0, .42)], n, St('paint', srgb('#33363a'), smooth=60))
        p += b.copy().move(-w / 2 + .42, 2.2, zt); p += b.move(w / 2 - .42, 2.2, zt)
    if end:
        z = 6.2
        p.box((0, 2.3, zt), (.7, .7, .45), CONCRETE, skip='B')
        p.cyl((0, 2.3, zt), (0, 2.3, zt + z - 2), .09, .06, n=8 if lod == 0 else 4, st=St('paint', srgb('#e9e4d8')))
        if lod < 2:
            p.cyl((0, 2.3, zt + 1.3), (0, 2.3, zt + 2.3), .10, .095, n=8 if lod == 0 else 4, st=St('paint', srgb('#c8322a')))
            p.lathe([(.10, 0), (.14, .05), (.14, .28), (.05, .40), (.0, .40)], 7, St('paint', srgb('#c8322a')), (0, 2.3, zt + z - 2))
            for s in (-.22, .22):                              # ladder down to the water
                p.cyl((s + 1.0, L / 2 + .06, .1), (s + 1.0, L / 2 + .06, zt + .8), .025, n=4, st=ZINC)
            for z1 in np.arange(.3, 2.0, .32) if lod == 0 else (): p.cyl((.78, L / 2 + .06, z1), (1.22, L / 2 + .06, z1), .016, n=3, st=ZINC)
    return p


B = dict(rays=24, reach=1.6)
book.put('bollard', *(bollard(i) for i in range(2)), **B)
book.put('ice_house', *(ice_house(i) for i in range(3)), extras={'lamps': [lamp(-.2, -5.4, 3.0, 'tube', 1.0)]}, **B)
book.put('nets_a', *(nets(i, 3, (GREENNET, BLUENET, GREENNET)) for i in range(3)), **B)
book.put('nets_b', *(nets(i, 8, (BLUENET, GREENNET, RUSTNET)) for i in range(3)), **B)
book.put('drums', *(drums(i) for i in range(3)), **B)
book.put('boxes', *(boxes(i) for i in range(3)), **B)
book.put('rack_a', *(rack(i, 1.0, 1) for i in range(3)), **B)
book.put('rack_b', *(rack(i, .6, 2) for i in range(3)), **B)
book.put('pier_bay', *(pier_bay(i) for i in range(3)), rays=24, reach=1.6, ground=None)
book.put('pier_end', *(pier_bay(i, True) for i in range(3)), rays=24, reach=1.6, ground=None)
book.save()
