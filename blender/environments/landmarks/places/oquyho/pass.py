"""
What stands along the road over Ô Quy Hồ: stele, lookout pavilion, ranger house, stalls, boards and reflectors for the fog.
  blender/environments/landmarks/build.sh places/oquyho/pass.py
Front towards -Y, origin on the ground in the middle of the footprint.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from bits import *  # noqa: E402,F403

book = Book('pass', place='oquyho')


# ------------------------------------------------------------------------------------------------ stele

def stele(lod):
    """A granite slab of 2.4 m, split from the rock: the face rubbed smooth for the letters, the rest as the wedges left it."""
    p = Part()
    g = np.random.default_rng(3)
    H, base = 2.4, .50
    st = GRANITE.but(tint=np.array([.90, .92, .95]), smooth=28)
    rough = st.but(tint=st.tint * .86, moss=.22)
    # Outline of the face, from the lower left corner round to the lower right one.
    left = [(-.82, 0), (-.86, .55), (-.84, 1.2), (-.80, 1.75), (-.70, 2.12)]
    top = [(-.46, 2.32), (-.10, 2.40), (.26, 2.36), (.55, 2.20)]
    right = [(.74, 1.86), (.84, 1.30), (.85, .62), (.80, 0)]
    line = left + top + right
    if lod == 2:
        line = [line[i] for i in (0, 2, 4, 6, 8, 10, 12)]
    line = np.array(line)
    def ring(y, grow, wild, seed):
        r = np.random.default_rng(seed)
        c = np.array([0, 1.15])
        q = c + (line - c) * (1 + grow)
        q[1:-1] += r.uniform(-wild, wild, (len(line) - 2, 2)) if lod < 2 else 0
        q[0, 1] = q[-1, 1] = 0
        return np.array([(x, y + r.uniform(-wild, wild) * .5, z + base) for x, z in q])
    face = ring(-.17, -.045, 0, 1)
    face[:, 1] = -.17 + (face[:, 2] - base) * .02                                                 # leans back a little
    p.poly(face[::-1], st)
    rings = [face, ring(-.145, .0, .012, 4), ring(-.02, .035, .035, 5), ring(.12, .02, .04, 6), ring(.19, -.10, .05, 7)] if lod == 0 else [face, ring(-.12, .02, 0, 4), ring(.17, -.03, 0, 6)] if lod == 1 else [face, ring(.17, 0, 0, 6)]
    for a, b in zip(rings[:-1], rings[1:]):
        for i in range(len(line) - 1):
            p.add([a[i], a[i + 1], b[i + 1], b[i]], rough)
    p.poly(rings[-1], rough)
    y = lambda z: -.17 + z * .02 - .006
    printed(p, 'stele', [(-.66, y(.66), base + .52), (.64, y(.66), base + .52), (.64, y(2.1), base + 2.13), (-.66, y(2.1), base + 2.13)], (.92, .92, .92))
    # Two courses below it, the lower one half in the ground.
    d = GRANITE.but(surf='dressed', moss=.35)
    if lod == 0:
        for x, w in ((-.72, .86), (.02, .60), (.70, .74)):
            p.rbox((x, 0, .22), (w - .012, .84, .28), GRANITE.but(moss=.12, off=(x, 0)), r=.022, skip='B')
        for x, w in ((-.95, .98), (.02, .94), (.98, .96)):
            p.rbox((x, -.02, -.7), (w - .014, 1.28, .92), GRANITE.but(moss=.25, off=(x, .7), tint=np.array([.82, .83, .84])), r=.03, skip='B')
        p.rbox((0, 0, .20), (2.0, .60, .295), BLACK, r=.01, skip='B')
        # Joss sticks in a bowl, a slab to kneel on, moss and ferns in the joints.
        p.lathe([(.05, 0), (.10, .02), (.12, .10), (.105, .10), (.09, .05), (.0, .05)], 10, St('render', srgb('#7b8f9a'), smooth=50), (.42, -.50, .22))
        for i in range(7):
            a, r = i * 2.4, .05
            p.cyl((.42 + r * math.cos(a), -.50 + r * math.sin(a), .27), (.42 + 1.6 * r * math.cos(a), -.50 + 1.6 * r * math.sin(a), .27 + g.uniform(.12, .26)), .004, n=3, st=St('paint', '#8f2a20'))
        for x, yy, k, n in ((-1.35, -.45, .55, 'fern'), (1.42, -.3, .62, 'fern'), (-1.1, .5, .7, 'fern'), (1.15, .55, .5, 'grass'), (-.4, -.72, .3, 'grass'), (.95, -.74, .34, 'fern')):
            sprig(p, n, (x, yy, -.02), k, turn=x * 70, tilt=14)
        p.refine(.6, lambda f: f.surf == 'granite' and np.ptp(f.p[:, 2]) > .5)
        p.wear(lambda q, f: .30 * ramp(base + .5, base, q[:, 2]) + .28 * ramp(.55, .8, fbm(q, .5, 3)) if f.surf == 'granite' else np.zeros(len(q)))
    else:
        p.box((0, 0, .22), (2.10, .84, .28), GRANITE.but(moss=.3), skip='B')
        p.box((0, -.02, -.7), (2.88, 1.28, .92), GRANITE.but(moss=.45, tint=np.array([.82, .83, .84])), skip='B')
    return p


book.put('stele', *(stele(i) for i in range(3)))


# ------------------------------------------------------------------------------------------------ pavilion

def pavilion(lod):
    """Open lookout, 4 x 4 m under a pyramid of split boards: four corner posts, benches on three sides, a plinth of field stone."""
    p = Part()
    W, F, E = 1.72, .36, 2.52                                 # posts from the middle, floor, underside of the plates
    wood = St('wood', srgb('#6f5a45'), rot=True)
    beam = St('wood', srgb('#665340'))
    n = SIDES[lod]
    p.box((0, 0, -1.6), (4.3, 4.3, 1.6 + F - .10), STONE.but(moss=.35), skip='B', top=St('paving', (.9, .9, .88), moss=.3))
    if lod == 0:
        for s in range(4):                                    # kerb of long slabs
            q = Part()
            for x, w in ((-1.45, 1.40), (.05, 1.56), (1.50, 1.30)):
                q.rbox((x, -2.02, F - .12), (w - .012, .40, .13), GRANITE.but(moss=.3, off=(x * 3, s)), r=.016)
            p += q.turn(90 * s)
        p.box((0, 0, F - .11), (3.66, 3.66, .11), St('paving', (.92, .92, .90), moss=.25), skip='BNSEW')
        for i, (w, y) in enumerate(((1.7, -2.38), (2.0, -2.72))):
            p.rbox((0, y, -.5), (w, .38, .5 + F - .14 - .13 * i), GRANITE.but(moss=.35), r=.02, skip='B')
    else:
        p.box((0, 0, F - .11), (4.42, 4.42, .11), GRANITE.but(moss=.25), skip='B')
        p.box((0, -2.55, -.5), (1.85, .72, .5 + F - .2), GRANITE.but(moss=.35), skip='B')
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.box((sx * W, sy * W, F), (.19, .19, E - F + .16), wood, skip='TB') if lod else p.rbox((sx * W, sy * W, F + .10), (.19, .19, E - F + .06), wood, r=.018, skip='TB')
            if lod == 0:
                p.frustum((sx * W, sy * W, F), (.40, .40), (.30, .30), .13, GRANITE.but(moss=.2), skip='B')
                for a in (0, 1):                              # braces to the plates
                    d = np.array([-sx, 0, 0]) if a else np.array([0, -sy, 0])
                    c = np.array([sx * W, sy * W, E])
                    bar(p, c + d * .09 + (0, 0, -.52), c + d * .60 + (0, 0, .0), .08, beam)
    for s in range(4):
        q = Part()
        q.box((0, -W, E), (2 * W + .62, .15, .19), beam, skip='' if lod == 0 else 'NEW')
        if lod == 0:
            q.box((0, -W, E - .42), (2 * W, .07, .11), beam)
            for x in np.linspace(-1.35, 1.35, 7):
                q.box((x, -W, E - .31), (.045, .045, .31), wood, skip='TB')
            for x in np.linspace(-1.9, 1.9, 7):               # rafters below the eaves
                bar(q, (x, -2.58, 2.50), (x * .55, -1.0, 3.18), .07, beam.but(tint=beam.tint * .7))
        p += q.turn(90 * s)
    for s in (1, 2, 3):                                       # benches with a back rail
        q = Part()
        z = F + .44
        if lod < 2:
            for y in ((-W + .02, -W + .17, -W + .32) if lod == 0 else (-W + .17,)):
                q.box((0, y, z), (2 * W - .18, .135 if lod == 0 else .42, .045), wood.but(rot=False, off=(s, y * 3)))
            q.box((0, -W - .02, z + .50), (2 * W, .09, .07), wood.but(rot=False))
        if lod == 0:
            for x in (-1.1, 0, 1.1):
                q.box((x, -W + .17, F), (.09, .36, .44), wood, skip='T')
            for x in np.linspace(-1.45, 1.45, 11):
                q.box((x, -W - .02, z), (.05, .04, .50), wood, skip='TB')
        if lod == 2:
            q.box((0, -W, F), (2 * W, .08, .92), wood.but(rot=False), skip='B')
        p += q.turn(90 * s)
    pyramid(p, 2.62, E + .02, 1.52, SHINGLE, .05, lod, seed=5)
    if lod == 0:
        shingles_loose(p, lambda g: (g.uniform(-1.1, 1.1), -(v := g.uniform(1.1, 2.2)), E + .02 + 1.52 * ((t := 1 - v / 2.62) - .16 * math.sin(math.pi * t)) + .01, 26), 8, 9)
    p.cyl((0, 0, E + 1.40), (0, 0, E + 1.82), .10, .05, n=n + 1, st=wood, caps='1')
    if lod < 2:
        p.lathe([(.06, 0), (.12, .07), (.05, .16), (.0, .24)], n, wood.but(smooth=60), (0, 0, E + 1.80))
    if lod == 0:
        for x, y, k, nme in ((-2.35, -1.6, .7, 'fern'), (2.4, -.9, .6, 'grass'), (2.3, 1.9, .8, 'fern'), (-2.3, 1.5, .55, 'grass'), (-1.1, -2.9, .4, 'grass'), (1.2, -2.75, .5, 'fern')):
            sprig(p, nme, (x, y, -.05), k, turn=x * 50, tilt=10)
        p.wear(lambda q, f: .5 * ramp(F, -.6, q[:, 2]))
    return p


book.put('pavilion', *(pavilion(i) for i in range(3)), reach=2.2, extras={'lamps': [lamp(0, 0, 2.3, 'warm', .8)]})


def wind_mast(lod):
    """Bamboo pole of 4.6 m with three frayed flags one below the other, stones round its foot; a string of small ones to the ground."""
    p = Part()
    g = np.random.default_rng(8)
    n = SIDES[lod]
    top = np.array([.22, .05, 4.6])
    pts = [np.array([0, 0, -.4]), np.array([.02, .0, 1.4]), np.array([.08, .02, 3.0]), top] if lod == 0 else [np.array([0, 0, -.4]), top]
    for i, (a, b) in enumerate(zip(pts[:-1], pts[1:])):
        p.cyl(a, b, .038 - .008 * i, .032 - .008 * i, n=n, st=CANE, caps='1' if i == len(pts) - 2 else '')
    for i, (name, z, w, h) in enumerate((('wind_red', 3.72, 1.10, .74), ('wind_yellow', 2.92, .98, .66), ('wind_faded', 2.2, .86, .58))):
        x = .02 + .2 * (z / 4.6) ** 1.5
        cloth(p, name, (x, 0, z), (w, .10, -.06 - .04 * i), (.02, 0, h), *((7, 3) if lod == 0 else (3, 1) if lod == 1 else (1, 1)), .30 - .04 * i, tint=(.9, .88, .86), glow=0)
    end = np.array([-3.0, -1.1, .15])
    cord = lambda t: top * .97 * (1 - t) + end * t - np.array([0, 0, .55 * math.sin(math.pi * t)])
    if lod < 2:
        m = 10 if lod == 0 else 4
        for i in range(m):
            p.cyl(cord(i / m), cord((i + 1) / m), .006 if lod == 0 else .010, n=3, st=St('cloth', srgb('#8d8877')))
        for i in range(9):
            a, b = cord((i + .6) / 10), cord((i + 1.15) / 10)
            name = ('wind_red', 'wind_yellow', 'wind_faded')[i % 3]
            w = [(0, i * .2, .8, 0)] * 2 + [(.09, i * .2 + .1, .8, 0)] * 2
            drop = g.uniform(.24, .36)
            p.add([b, a, a + (0, 0, -drop), b + (0, .02, -drop)], St('paint', (.9, .88, .86)), uv=print_uv(name)[[3, 0, 1, 2]], wind=np.array(w))
        boulder(p, tuple(end - (0, 0, .15)), .34, 2, STONE.but(moss=.4), n=7 if lod == 0 else 4)
    for i in range(6 if lod == 0 else 3 if lod == 1 else 0):
        a = i * (1.05 if lod == 0 else 2.1)
        boulder(p, (.24 * math.cos(a), .24 * math.sin(a), -.06), g.uniform(.26, .38), i + 20, STONE.but(moss=.35), n=7 if lod == 0 else 4)
    return p


book.put('wind_mast', *(wind_mast(i) for i in range(3)), reach=.8)


# ------------------------------------------------------------------------------------------------ ranger house

GREEN = (.40, .58, .46)
RANGER = House(w=9, d=5.5, h=2.62, wall='render', paint=srgb('#cdab70'), roof='tile', roof_tint=srgb('#b9775c'), rise=1.55, eaves=(.75, .65, .45), floor=.42, gallery=1.35, posts=4, seed=31,
               holes=[Hole('S', -.35, 'door', w=1.0, h=2.05, tint=(.45, .62, .50)), Hole('S', -2.75, 'shutters', w=1.35, h=1.35, tint=GREEN), Hole('S', 3.7, 'shutters', w=.95, h=1.35, tint=GREEN),
                      Hole('E', .9, 'shutters', w=1.15, h=1.25, tint=GREEN), Hole('W', .9, 'shutters', w=1.15, h=1.25, tint=GREEN), Hole('N', -2, 'vents'), Hole('N', 2, 'vents')])


def ranger(lod):
    p = RANGER.build(lod)
    p.wear(lambda q, f: .22 * ramp(.40, .85, fbm(q, .8, 4)) + .12 if f.surf == 'tile' else np.zeros(len(q)))
    F, yg = .42, -2.75
    # Name over the gallery, on the plate that carries the eaves.
    z = 2.17
    printed(p, 'post_name', [(-1.35, yg - .02, z - .20), (.85, yg - .02, z - .20), (.85, yg - .02, z + .31), (-1.35, yg - .02, z + .31)])
    opening(p, 'S', 2.1, F + .82, 1.35, 1.38, 'open', yg + 1.35, (1.25, 1.1, .9))
    if lod < 2:
        p.box((-.25, yg + .02, z - .22), (2.26, .05, .55), BEAM, skip='S')
        # Kitchen under a lean-to at the west end, stacked wood along it, stove pipe.
        tin = St('tin', srgb('#9a6a53'), moss=.12)
        q = Part()
        sheet(q, -1.05, 1.95, 0, 1.98, 1.75, 2.62, tin)
        p += q.turn(-90).move(-4.5 - 1.72, .55, 0)
        for y in (-.32, 1.45):
            p.cyl((-6.1, y, -.8), (-6.1, y, 2.05), .055, n=SIDES[lod], st=POST)
        p.box((-5.35, 1.0, 0), (1.5, .06, 1.9), SPLIT.but(rot=False), skip='B')
        p.cyl((-5.1, .75, 1.9), (-5.1, .75, 3.55), .06, n=SIDES[lod], st=St('steel', (.55, .48, .42)))
        p.lathe([(.15, 0), (.02, .10)], SIDES[lod], St('steel', (.5, .42, .36)), (-5.1, .75, 3.60))
    p.box((-5.35, .1, -1.0), (1.9, 2.9, 1.03), STONE, top=St('concrete', (.8, .8, .76), moss=.4), skip='B')
    if lod == 0:
        g = np.random.default_rng(12)
        # Steps in front of the door, as wide as three people.
        for i in range(2):
            p.rbox((-.35, yg - 1.02 - .30 * i, -.4), (1.9 + .2 * i, .34, .4 + .28 - .14 * i), GRANITE.but(moss=.35), r=.02, skip='B')
        for i in range(40):                                   # split wood
            r = g.uniform(.05, .08)
            c = (-5.95 + (i % 10) * .155, 1.0 - .30, .08 + (i // 10) * .15)
            p.cyl((c[0], c[1] - .27, c[2] + r * .3), (c[0], c[1] + .27, c[2] + r * .3), r, n=5, st=St('bark', (.8, .72, .62)), caps='0')
        # Barrel below the eaves, bench, brooms, boots in a row, a helmet on its hook, the meter, a mast for the radio.
        p.cyl((4.9, -2.7, 0), (4.9, -2.7, .92), .29, n=14, st=St('paint', srgb('#24518a')), caps='1')
        for zz in (.3, .62):
            torus(p, (4.9, -2.7, zz), .292, .014, 14, 4, St('paint', srgb('#1f4778')))
        p.box((2.15, yg + 1.15, F + .40), (1.7, .30, .05), SPLIT.but(rot=False)); [p.box((x, yg + 1.15, F), (.06, .26, .40), SPLIT, skip='TB') for x in (1.5, 2.8)]
        for i, x in enumerate((-1.25, -1.12, -1.55, -1.42)):
            p.box((x, yg + 1.18, F), (.09, .26, .07), St('paint', '#2c3a2a')); p.box((x, yg + 1.26, F + .07), (.09, .10, .24), St('paint', '#2c3a2a'))
        p.cyl((-3.9, yg + 1.24, F), (-3.98, yg + 1.32, F + 1.5), .014, n=5, st=CANE); p.frustum((-3.9, yg + 1.23, F), (.34, .06), (.08, .05), .42, St('straw', (.8, .75, .6)))
        p.rbox((.72, yg + 1.30, F + 1.35), (.24, .12, .34), St('paint', '#8f938f'), r=.012)
        p.lathe([(.12, 0), (.13, .02), (.10, .10), (.0, .14)], 10, St('paint', '#5d6b3c', smooth=70), (-1.9, yg + 1.26, F + 1.62))
        for a, b in (((3.4, 1.9, 4.0), (3.4, 1.9, 7.2)),):
            p.cyl(a, b, .022, .014, n=5, st=ZINC)
            for k in range(4):
                p.cyl((3.4 - .34 + .04 * k, 1.9, 7.1 - k * .18), (3.4 + .34 - .04 * k, 1.9, 7.1 - k * .18), .007, n=3, st=ZINC)
        bulb(p, 1.0, yg + .55, 2.42, lod)
        for x, y, k, nme in ((4.7, 2.2, .7, 'fern'), (-4.0, -3.3, .5, 'grass'), (3.6, -3.35, .6, 'fern'), (2.4, -3.4, .4, 'grass'), (-6.3, -1.2, .7, 'fern'), (-2.6, -3.4, .45, 'fern')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60, tilt=12)
    return p


book.put('ranger', *(ranger(i) for i in range(3)), reach=2.2, extras={'lamps': [lamp(1.0, -2.2, 2.4, 'warm', .9)], 'smoke': [-5.1, 3.75, -.75]})


def flagpole(lod):
    """Steel pole of 7 m on a stepped foot, the flag a little faded."""
    p = Part()
    n = SIDES[lod]
    p.box((0, 0, -.6), (1.3, 1.3, .75), CONC.but(moss=.4), skip='B')
    p.box((0, 0, .15), (.8, .8, .16), CONC.but(moss=.3), skip='B')
    p.cyl((0, 0, .3), (0, 0, 7.0), .045, .028, n=n, st=St('paint', '#d9d7ce'), caps='1')
    if lod == 0:
        p.lathe([(.0, .0), (.05, .03), (.05, .07), (.0, .10)], 8, St('paint', '#c9a23a', smooth=70), (0, 0, 6.99))
        p.cyl((.05, 0, 1.0), (.04, 0, 6.8), .004, n=3, st=St('cloth', '#d0ccbf'))
    cloth(p, 'flag_vn', (.05, 0, 5.75), (1.5, 0, -.10), (0, 0, 1.0), *((9, 4) if lod == 0 else (4, 2) if lod == 1 else (2, 1)), .26, tint=(.92, .9, .88))
    return p


book.put('flagpole', *(flagpole(i) for i in range(3)), reach=.8)
book.save()
