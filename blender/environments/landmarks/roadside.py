"""
Start and finish gantry, bunting, the drinks stall on the pass and a small shrine.
  tools/heavy.sh blender -b -t 3 --factory-startup --python blender/environments/landmarks/roadside.py
Gantries: origin on the centreline at road level, banner towards the arriving driver (-Y).
Stall and shrine: origin on the ground in the middle of the front edge, front towards -Y.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

book = Book('gantry')
GRAPH, VERM, WARM, AMBER = (St('paint', c) for c in ('#2a2e33', '#cf3b22', '#efe7d6', '#efa030'))


def gantry(kind, lod=0):
    p = Part()
    X, zb, zt = 9.35, 6.05, 7.95                             # legs, underside and top of the banner
    fin = kind == 'finish'
    for s in (-1, 1):
        lattice(p, ((s * X, 0, -.2), (s * X, 0, zt + .35)), .62, .62, .85, GRAPH, ZINC, lod, up=np.array([0, 1., 0]))
        p.box((s * X, 0, -5.0), (.75, .75, 4.85), St('concrete', moss=.4), skip='B')          # footing, also down a slope
        p.box((s * X, 0, -.15), (1.0, 1.0, .12), GRAPH)
        if lod == 0:
            p.box((s * X, 0, zt + .35), (.86, .86, .08), VERM)
            p.cyl((s * X, 0, zt + .4), (s * X, 0, zt + 2.0), .03, .015, n=6, st=ZINC)
        cloth(p, 'festival', (s * X, 0, zt + .95), (1.0, 0, 0), (0, 0, 1.0), 3 if lod == 0 else 1, 1, .12)
    # Beam: a shallow lattice arch behind the banner.
    k = 6 if lod == 0 else 3
    arch = lambda x: zt - .15 + .95 * (1 - (x / X) ** 2)
    xs = np.linspace(-X, X, k * 2 + 1)
    for z0, d in ((lambda x: zb - .1, .0), (arch, .0)):
        for a, b in zip(xs[:-1], xs[1:]):
            for y in (-.26, .26):
                bar(p, (a, y, z0(a)), (b, y, z0(b)), .08, GRAPH)
    for i, (a, b) in enumerate(zip(xs[:-1], xs[1:])):
        for y in (-.26, .26):
            bar(p, (a, y, zb - .1), (a, y, arch(a)), .05, ZINC)
            q = ((a, y, zb - .1), (b, y, arch(b))) if i % 2 else ((a, y, arch(a)), (b, y, zb - .1))
            bar(p, *q, .04, ZINC)
        if lod == 0:
            bar(p, (a, -.26, zb - .1), (a, .26, zb - .1), .04, ZINC)
            bar(p, (a, -.26, arch(a)), (a, .26, arch(a)), .04, ZINC)
    # Main banner, taut between the chords; a chequered band under it; the name of the game on the arch.
    w, h = 11.4, 1.86
    cloth(p, kind, (-w / 2, -.34, zb + .02), (w, 0, 0), (0, 0, h), 12 if lod == 0 else 3, 3 if lod == 0 else 1, .035, pinned='topbottom')
    for x0, x1 in ((-X + .4, 0), (0, X - .4)):
        cloth(p, 'check', (x0, -.33, zb - .56), (x1 - x0, 0, 0), (0, 0, .52), 6 if lod == 0 else 2, 1, .03, pinned='top', crop=(0, 0, 1, 1))
    bw = 5.6
    cloth(p, 'brand', (-bw / 2, -.36, zt + .02), (bw, 0, 0), (0, 0, .82), 6 if lod == 0 else 2, 1, .02, pinned='topbottom')
    cloth(p, 'place' if not fin else 'brand', (w / 2 - .5, .34, zb + .10), (-w + 1, 0, 0), (0, 0, 1.6 if fin else 1.7), 8 if lod == 0 else 2, 2 if lod == 0 else 1, .03, pinned='topbottom')
    for s in (-1, 1):
        x = s * (w / 2 + (X - .35 - w / 2) / 2)
        ww = X - .35 - w / 2 - .12
        if fin:
            for j in range(3):                                    # squares as large as those of the banner
                cloth(p, 'check', (x - ww / 2, -.34, zb + .02 + j * .62), (ww, 0, 0), (0, 0, .62), 3 if lod == 0 else 1, 1, .02, pinned='left', crop=(0, 0, .625, 1))
        # Tall cloth on each leg.
        cloth(p, 'feather_dark' if fin else 'feather_white', (s * X - .48, -.40, .9), (.96, 0, 0), (0, 0, 3.9), 2 if lod == 0 else 1, 6 if lod == 0 else 2, .05, pinned='top')
    # Lamps on arms in front of the arch, beside the name, that light the banner from above.
    if lod == 0:
        for x in (-7.4, -4.4, 4.4, 7.4):
            z = arch(x) + .06
            bar(p, (x, -.26, z - .06), (x, -1.02, z + .05), .04, GRAPH)
            p.rbox((x, -1.12, z - .03), (.44, .30, .12), GRAPH, r=.03)
            picture(p, 'train', 'lamp', [(x - .17, -.98, z - .045), (x - .17, -1.26, z - .045), (x + .17, -1.26, z - .045), (x + .17, -.98, z - .045)][::-1])
    return p


book.put('gantry_start', gantry('start'), gantry('start', 1), rays=20, reach=1.0, ground=None)
book.put('gantry_finish', gantry('finish'), gantry('finish', 1), rays=20, reach=1.0, ground=None)


def bunting(lod=0):
    """Eight metres of pennants with one post, along +X."""
    p = Part()
    p.cyl((0, 0, -.6), (0, 0, 2.55), .03, .025, n=6 if lod == 0 else 4, st=St('wood', '#a58a4c'))
    sag = lambda x: 2.5 - .42 * (1 - (2 * x / 8 - 1) ** 2)
    c = print_uv('bunting')
    for i in range(2):
        n = 5 if lod == 0 else 2
        rows, uv, wind = [[], []], [[], []], [[], []]
        for j in range(n + 1):
            x = 4 * i + 4 * j / n
            for r, dz in ((0, -.72), (1, .02)):
                rows[r].append((x, 0, sag(x) + dz))
                q = c[0] + (c[1] - c[0]) * j / n
                uv[r].append((q[0], c[0][1] if r == 0 else c[3][1]))
                wind[r].append((.09 if r == 0 else .0, x * .3, 1, 0))
        p.grid(rows, St('paint', smooth=80), uv=np.array(uv), wind=np.array(wind))
    return p


book.put('bunting', bunting(), bunting(1))


# ------------------------------------------------------------------------------------------------ the stall

def stall(lod=0):
    p = Part()
    W, D = 7.6, 4.0
    slab = St('render', '#a09b90', moss=.18)
    p.box((0, D / 2 - .25, -4.4), (W + .5, D + .9, 4.52), St('fieldstone', moss=.35), top=slab, skip='B')
    z = .12
    post = St('wood', srgb('#8d6f4e'), rot=True)
    wash = St('render', srgb('#cfdcd2'), moss=.16)
    # Back room of rendered blocks with a painted dado.
    for a, b, h in (((-W / 2, D), (W / 2, D), 2.75), ((-W / 2, 1.9), (-W / 2, D), 2.6), ((W / 2, D), (W / 2, 1.9), 2.6)):
        a, b = np.array([*a, 0.]), np.array([*b, 0.])
        c, sz = (a + b) / 2, np.abs(b - a) + .16
        p.box((c[0], c[1], z), (sz[0], sz[1], 1.0), St('render', srgb('#5fa39a'), moss=.2), skip='B')
        p.box((c[0], c[1], z + 1.0), (sz[0], sz[1], h - 1.0), wash, skip='B')
    # Front posts, eaves beam.
    for x in (-W / 2 + .1, -1.2, 1.35, W / 2 - .1):
        p.cyl((x, .18, z), (x, .18, 2.62), .055, .05, n=7 if lod == 0 else 4, st=post)
    p.box((0, .18, 2.52), (W + .3, .09, .11), post.but(rot=False))
    # Two roofs patched together from old and new sheets, weights on top.
    rust, grey, green = St('tin', srgb('#b58468')), St('tin', srgb('#d3d3ce')), St('tin', srgb('#93aea0'))
    for x0, x1, st, dz in ((-W / 2 - .45, -2.1, rust, 0), (-2.2, .35, grey, .035), (.25, 2.6, rust.but(tint=srgb('#a5745c')), .01), (2.5, W / 2 + .5, green, .045)):
        sheet(p, x0, x1, -.55, 2.50 + dz, D + .35, 3.42 + dz, st)
    if lod == 0:
        for x, y in ((-3.2, .6), (-.9, 2.2), (1.4, .4), (3.3, 1.7), (-2.4, 3.2)):
            t = (y + .55) / (D + .9)
            p.rbox((x, y, 2.55 + .92 * t), (.34, .2, .12), St('concrete', (.8, .78, .74), moss=.4), r=.02)
        p.cyl((-3.6, 1.0, 2.88), (-.6, 1.3, 2.96), .03, n=5, st=post)
    # Blue tarpaulin in front, tied to two leaning bamboo poles.
    tarp = St('cloth', srgb('#4b9abe'), smooth=60)
    n = 6 if lod == 0 else 2
    rows = [[(x, y, zz - .16 * np.sin(np.pi * i / n) * (1 - j * .0) - .05 * np.sin(x * 2.1)) for i, x in enumerate(np.linspace(-3.7, .6, n + 1))] for j, (y, zz) in enumerate(((-2.05, 2.18), (-1.2, 2.36), (-.35, 2.56)))]
    p.grid(rows, tarp)
    p.grid([[(a, b, c - .012) for a, b, c in r] for r in rows], tarp.but(tint=tarp.tint * .75), flip=True)
    for x in (-3.65, .55):
        p.cyl((x * 1.02, -2.25, z - .2), (x, -2.05, 2.30), .03, .025, n=6 if lod == 0 else 4, st=St('wood', srgb('#a58a4c')))
    # Counter, glass case, shelves full of drinks and snacks, ice box.
    p.box((-1.3, 1.25, z), (2.5, .62, .92), St('wood', srgb('#4f7f8d')), top=St('paint', '#d9d6cb'), skip='B')
    p.box((-1.75, 1.25, z + .92), (1.1, .5, .52), St('mirror', (.35, .42, .42)), top=ZINC, skip='B')
    printed(p, 'goods', [(-2.45, .93, z + .08), (-.15, .93, z + .08), (-.15, .93, z + .78), (-2.45, .93, z + .78)])
    for x0, x1, z0, crop in ((-3.55, -.4, 1.15, (0, 0, 1, 1)), (-.2, 3.2, 1.15, (0, 0, 1, 1)), (.2, 3.3, .30, (0, 0, .95, 1))):
        q = [(x0, D - .10, z + z0), (x1, D - .10, z + z0), (x1, D - .10, z + z0 + .86), (x0, D - .10, z + z0 + .86)]
        printed(p, 'goods', q, crop=crop)
        p.box(((x0 + x1) / 2, D - .2, z + z0 - .05), (x1 - x0 + .1, .22, .05), post.but(rot=False))
    p.rbox((2.9, 1.1, z), (.95, .62, .72), St('paint', '#c23424'), r=.05 if lod == 0 else .02, skip='B')
    p.rbox((2.9, 1.1, z + .72), (.99, .66, .10), WARM, r=.03 if lod == 0 else .02)
    if lod == 0:                                              # green coconuts, crates, bunches hanging from the beam
        r = np.random.default_rng(8)
        for i in range(11):
            x, y = 1.9 + r.uniform(-.42, .42), .55 + r.uniform(-.25, .3)
            p.lathe([(.02, 0), (.10, .03), (.125, .12), (.09, .20), (.02, .235)], 7, St('paint', ('#5f8a3a', '#7d9b46')[i % 2], smooth=60), (x, y, z + (.0 if i < 7 else .19)))
        for x, c in ((-.45, '#c23a24'), (-.45, '#e0b43a')):
            p.box((x + (.0 if c == '#c23a24' else .02), .42, z + (.0 if c == '#c23a24' else .27)), (.42, .32, .26), St('paint', c))
        for i, x in enumerate(np.linspace(-3.4, 3.4, 15)):
            c = ('#d8552f', '#e9b63b', '#4d8f4a', '#d9d2c2', '#3f73ad')[i % 5]
            l = r.uniform(.28, .5)
            p.box((x, .12, 2.5 - l), (.16, .05, l * .82), St('paint', c))
            p.box((x, .12, 2.5 - l * .2), (.01, .01, l * .2), post)
    # Sign over the eaves, board for sugar-cane juice, lamp.
    printed(p, 'stall', [(-3.5, -.62, 2.98), (.1, -.62, 2.98), (.1, -.62, 3.81), (-3.5, -.62, 3.81)])
    p.box((-1.7, -.60, 2.98), (3.6, .03, .83), GRAPH, skip='S')
    for x in (-3.2, -.2):
        p.box((x, -.56, 2.50), (.05, .05, 1.2), post.but(rot=False))
    q = [(1.45, -1.05, z), (2.11, -1.05, z), (2.11, -.80, z + .98), (1.45, -.80, z + .98)]
    printed(p, 'juice', q)
    p.add([(b[0], b[1] + .02, b[2]) for b in (q[1], q[0], q[3], q[2])], St('wood', '#8d6f4e'))
    # Stools and tables under the tarpaulin; a hammock on the sunny side.
    for i, (tx, ty) in enumerate(((-2.75, -1.05), (-.75, -1.15))):
        table(p, tx, ty, z, ('#c9503a', '#3f73ad')[i])
        for k, (dx, dy) in enumerate(((-.62, .05), (.60, -.08), (.05, -.62))):
            stool(p, tx + dx, ty + dy, z, ('#c8321f', '#2f62a8', '#c8321f', '#2f8a6a')[(i + k) % 4], turn=i * 30 + k * 25, lod=lod)
    p.poly([(-W / 2 - .3, -2.4, .11), (W / 2 + .3, -2.4, .11), (W / 2 + .3, -.4, .11), (-W / 2 - .3, -.4, .11)], slab)
    p.box((0, -1.42, -4.4), (W + .6, 1.96, 4.50), St('fieldstone', moss=.35), skip='BTN')
    a, b = np.array([1.35, .10, 1.55]), np.array([3.7, .10, 1.62])
    m = 10 if lod == 0 else 4
    rows, uv = [], []
    cu = print_uv('stripes')
    for j, v in enumerate((0, .5, 1)):
        row, ru = [], []
        for i in range(m + 1):
            t = i / m
            c = a + (b - a) * t
            open_ = np.sin(np.pi * t) ** .7
            row.append((c[0], c[1] + (v - .5) * .95 * open_, c[2] - .72 * np.sin(np.pi * t) + (.24 * abs(v - .5) * 2) * open_ * 1.2))
            ru.append(cu[0] + (cu[3] - cu[0]) * v + (cu[1] - cu[0]) * t)
        rows.append(row); uv.append(ru)
    p.grid(rows, St('paint', smooth=80), uv=np.array(uv), wind=np.array([[(.02 * np.sin(np.pi * i / m), .2, 1, 0) for i in range(m + 1)] for _ in range(3)]))
    # Parasol in the colours of a drinks brand that does not exist.
    n = 10 if lod == 0 else 6
    px, py, pz = 3.3, -1.45, 2.15
    p.cyl((px, py, z), (px, py, pz + .42), .022, n=5, st=ZINC)
    for i in range(n):
        t0, t1 = i * 2 * np.pi / n, (i + 1) * 2 * np.pi / n
        st = VERM if i % 2 else AMBER
        q = [(px + 1.25 * np.cos(t0), py + 1.25 * np.sin(t0), pz), (px + 1.25 * np.cos(t1), py + 1.25 * np.sin(t1), pz), (px, py, pz + .5)]
        p.add(q, st.but(surf='cloth'))
        p.add(q[::-1], st.but(surf='cloth', tint=st.tint * .7))
    p.cyl((px, py, z), (px, py, z + .10), .24, n=10, st=slab, caps='1')
    stool(p, 2.75, -1.9, z, '#2f62a8', 12, lod); stool(p, 3.75, -1.8, z, '#c8321f', 40, lod); stool(p, 2.9, -.95, z, '#c8321f', 70, lod)
    if lod == 0:
        for x, y, k, nme in ((-4.3, .4, 1.2, 'banana'), (-4.5, .9, 1.4, 'banana'), (-4.2, 1.2, 1.1, 'banana'), (4.4, .9, 1.0, 'shrub'), (4.3, -.6, .7, 'fern')):
            sprig(p, nme, (x, y, .1), k, turn=x * 70 + y * 90, tilt=14)
    p.wear(lambda q, f: .3 * ramp(.55, .85, fbm(q, 1.8, 77)) if f.surf in ('tin', 'fieldstone', 'concrete', 'render') else np.zeros(len(q)))
    return p


book.put('stall', stall(), stall(1), rays=30, reach=2.0, ground=None)


# ------------------------------------------------------------------------------------------------ shrine

def shrine(lod=0):
    """Roadside spirit house: plinth, yellow body with a red niche, two-tier tiled roof with curled ends."""
    p = Part()
    con = St('render', '#98938a', moss=.26)
    p.box((0, .75, -1.6), (2.3, 2.1, 1.72), con, skip='B')
    p.box((0, -.42, -1.6), (1.1, .34, 1.66), con, skip='B')
    yel, red = St('render', srgb('#cfa450'), moss=.12), St('paint', '#a92a1c')
    p.frustum((0, .85, .12), (1.36, 1.16), (1.26, 1.06), .62, St('brick+plaster', mix=.55, moss=.2), skip='B')
    p.box((0, .85, .74), (1.42, 1.22, .08), yel)
    x, y0, y1, z0, z1 = .55, .40, 1.30, .82, 1.70
    for s in (-1, 1):
        p.box((s * (x - .05), (y0 + y1) / 2, z0), (.10, y1 - y0, z1 - z0), yel, skip='B')
    p.box((0, y1 - .05, z0), (2 * x, .10, z1 - z0), yel, skip='B')
    printed(p, 'altar', [(-x + .1, y1 - .105, z0), (x - .1, y1 - .105, z0), (x - .1, y1 - .105, z1), (-x + .1, y1 - .105, z1)], wind=(0, 0, 0, .8))
    p.add([(-x, y0, z0 + .005), (x, y0, z0 + .005), (x, y1, z0 + .005), (-x, y1, z0 + .005)], red)
    for s in (-1, 1):
        p.cyl((s * (x - .06), y0 - .02, z0), (s * (x - .06), y0 - .02, z1), .055, n=8 if lod == 0 else 4, st=red)
    tile = St('tile', srgb('#c98e78'), smooth=30, moss=.2)
    k = 6 if lod == 0 else 2
    for (e, d, z, h, m) in ((.92, .82, z1 - .02, .34, .50), (.60, .54, z1 + .42, .40, .06)):
        rise = lambda t: .16 * abs(t) ** 2.6
        cy = .85
        for r in range(4):
            a, b = (e, d) if r % 2 == 0 else (d, e)
            rows = [[(a * t, -b, z + rise(t)) for t in np.linspace(-1, 1, k + 1)], [((a * .5 + m * .5) * t, -(b * .5 + m * .5), z + h * .42 + rise(t) * .4) for t in np.linspace(-1, 1, k + 1)], [(m * t, -m * .9, z + h) for t in np.linspace(-1, 1, k + 1)]]
            q = Part().grid(rows, tile)
            q.grid([[(px * .98, py * .98, pz - .05) for px, py, pz in row] for row in rows[:2]], red, flip=True)
            q.grid([rows[0], [(px * .98, py * .98, pz - .05) for px, py, pz in rows[0]]], red, flip=True)
            p += q.turn(90 * r).move(0, cy, 0)
        if m > .3:
            p.box((0, cy, z + h - .02), (.86, .76, .12), yel)
    for s in (-1, 1):
        if lod == 0:
            p.sweep([(s * .08, .85, z1 + .82), (s * .26, .85, z1 + .86), (s * .36, .85, z1 + 1.0)], [(.03, -.035), (.03, .035), (-.03, .035), (-.03, -.035)], yel, caps=True)
        p.cyl((s * .34, .32, z0 - .08), (s * .34, .32, z0 + .12), .05, .07, n=8, st=St('paint', '#2f62a8'))
        if lod == 0:
            sprig(p, 'fern', (s * .34, .32, z0 + .12), .34, turn=s * 40, tint=(1.0, .75, .3))
    p.lathe([(.09, 0), (.12, .05), (.11, .13), (.13, .15)], 10 if lod == 0 else 5, St('paint', '#b08a3a'), (0, .34, z0 - .06))
    if lod == 0:
        for i in range(7):
            a = i * .9
            p.cyl((.05 * np.cos(a), .34 + .05 * np.sin(a), z0 + .05), (.09 * np.cos(a), .34 + .09 * np.sin(a), z0 + .34), .006, n=3, st=St('paint', '#b0301e'))
        for x, z, c in ((-.14, 0, '#d9862c'), (-.02, 0, '#d9862c'), (.10, 0, '#c9b13a'), (-.07, .09, '#d9862c')):
            p.lathe([(.01, 0), (.055, .04), (.045, .09), (.0, .11)], 7, St('paint', c, smooth=60), (x, .62, z0 + z))
    p.wear(lambda q, f: .35 * ramp(.5, .85, fbm(q, .9, 5)) if f.surf in ('concrete', 'render', 'tile') else np.zeros(len(q)))
    if lod == 0:
        for x, y, kk, nme in ((-1.25, .2, .8, 'fern'), (1.3, .9, .9, 'shrub'), (1.2, -.1, .6, 'grass'), (-1.2, 1.5, 1.0, 'shrub')):
            sprig(p, nme, (x, y, .0), kk, turn=x * 60)
    return p


book.put('shrine', shrine(), shrine(1), rays=36, reach=1.2, ground=None)


def bench(lod=0):
    """Stone bench with a back, as in every Vietnamese park."""
    p = Part()
    st = St('render', '#b3aea3', moss=.2)
    p.box((0, 0, .38), (1.5, .42, .08), st)
    for x in (-.55, .55):
        p.box((x, 0, -.3), (.14, .36, .69), st, skip='B')
    q = Part().box((0, 0, 0), (1.5, .07, .42), st)
    p += q.tilt('x', -10).move(0, .20, .46)
    return p


book.put('bench', bench(), rays=20, reach=.8)
book.save()
