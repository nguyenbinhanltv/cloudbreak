"""
Single places along the pass.
  blender/environments/landmarks/build.sh places/mapileng/sites.py

memorial     for the people who built the road: a rough slab of limestone, 1.8 x 2.4 m, a rope and a chisel left standing in the stone,
             "1959 – 1965", a bowl for incense on a shelf in front. No figure, no slogan.
altar        0.8 m high, three field stones and a flat one, bowl, cups; stands under an old tree
slab_bench   1.9 m, a slab on two blocks
stall_honey  4 x 3 m: crooked poles, tin roof with stones on it, honey in bottles, maize cobs, grill, stools, a painted board
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import *                    # noqa: E402,F403
from parts import *                  # noqa: E402,F403
from stone import DRY, ROCK, rock    # noqa: E402

book = Book('sites', place='mapileng')
FACE = St('limestone', (.96, .96, .95), smooth=35)
HEWN = St('wood', srgb('#75624d'), rot=True, smooth=50)
FLAT = St('wood', srgb('#75624d'))
BOARD = St('plank', (.95, .87, .78))


def bowl(p, x, y, z, lod, sticks=9, seed=1, r=.13):
    g = np.random.default_rng(seed)
    p.lathe([(r * .55, 0), (r * .92, r * .5), (r, r * 1.0), (r * 1.06, r * 1.1)], (12, 6, 4)[lod], St('paint', srgb('#5e6f7c'), smooth=60), (x, y, z))
    p.lathe([(r * .98, r * .98), (.0, r * 1.02)], (12, 6, 4)[lod], St('render', srgb('#8c8679')), (x, y, z))
    if lod == 0:                                             # burnt down incense: red ends of bamboo
        for _ in range(sticks):
            a, q, h = g.uniform(0, 6.28), g.uniform(0, r * .6), g.uniform(.07, .20)
            b = np.array([x + math.cos(a) * q, y + math.sin(a) * q, z + r])
            p.cyl(b, b + (math.cos(a) * .03, math.sin(a) * .03, h), .0035, n=3, st=St('paint', '#a5342a'))


def slab(lod, w=1.8, h=2.4, t=.36, seed=6):
    """The stone as it was split from the wall: straight on no side, tooled in front only."""
    p, g = Part(), np.random.default_rng(seed)
    side = [(-.90, -.5), (-.94, .35), (-.86, 1.05), (-.89, 1.66), (-.66, 2.12), (-.20, 2.40), (.26, 2.33), (.62, 2.16), (.84, 1.70), (.80, 1.05), (.91, .45), (.88, -.5)]
    if lod == 2:
        side = [side[i] for i in (0, 3, 5, 7, 11)]
    n = len(side)
    front = np.array([(x * w / 1.8, -t / 2, z * h / 2.4) for x, z in side])[::-1]     # counter-clockwise seen from the front
    back = front * (.94, 1, .985) + (0, t, 0)
    chip = front * (1.045, 1, 1.018) + (0, .09, 0)
    if lod < 2:
        for f in (chip, back):
            f[:, 0] += g.uniform(-.03, .03, n); f[:, 1] += g.uniform(-.03, .03, n)
    # Front as a fan of rings, so that light finds corners.
    c = np.array([0, -t / 2, 1.05 * h / 2.4])
    st = FACE
    rings = (.0, .5, 1.0) if lod == 0 else (.0, 1.0)
    pts = [c + (front - c) * k for k in rings]
    for a, b in zip(pts[1:], pts[:-1]):
        for j in range(n):
            k = (j + 1) % n
            q = [a[j], a[k], b[k], b[j]] if not np.allclose(b[0], c) else [a[j], a[k], c]
            p.add(q, st)
    for a, b in ((front, chip), (chip, back)):
        for j in range(n):
            k = (j + 1) % n
            p.add([a[k], a[j], b[j], b[k]], st.but(tint=st.tint * .86, smooth=25))
    p.poly(back[::-1], st.but(tint=st.tint * .8))
    return p


def strand(p, pts, r, st, n=7):
    """A rope in relief: half of it stands out of the face, turned lay by lay."""
    pts = np.asarray(pts, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    m = int(d[-1] / .035)
    path = np.stack([np.interp(np.linspace(0, d[-1], m), d, pts[:, k]) for k in range(3)], 1)
    for _ in range(3):
        path[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
    rows, up = [], np.array([0, -1., 0])
    for i in range(m):
        t = path[min(i + 1, m - 1)] - path[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        s = np.cross(t, up)
        a = np.linspace(0, np.pi, n)
        rr = r * (1 + .16 * np.cos(2 * a + i * 1.25))
        rows.append(path[i] + (np.cos(a) * rr)[:, None] * s + (np.sin(a) * rr)[:, None] * up)
    p.grid(rows, st, flip=True)
    return path


def memorial(lod):
    p, g = slab(lod), np.random.default_rng(2)
    y = -.18
    cut = FACE.but(tint=FACE.tint * .80, smooth=60, scale=1.4)
    # A field left lower by the chisel; rope and tool stand in it.
    if lod < 2:
        loop = [(-.52, y, 2.02), (-.50, y, 1.75), (-.44, y, 1.45), (-.28, y, 1.18), (-.02, y, 1.06), (.24, y, 1.14), (.36, y, 1.36), (.28, y, 1.60), (.04, y, 1.70), (-.20, y, 1.60), (-.30, y, 1.38), (-.20, y, 1.12), (.10, y, 1.00), (.31, y, .955)]
        if lod == 0:
            strand(p, loop, .036, cut)
            for k, q in enumerate(((.30, .985), (.335, .955), (.31, .93))):          # knot at its end
                p.lathe([(.0, -.05), (.045, -.02), (.048, .02), (.0, .05)], 7, cut, (q[0], y, q[1]))
        else:
            for a, b in zip(loop[:-1:2], loop[2::2]):
                bar(p, a, b, .055, cut)
        # The chisel: eight-sided shank, beaten head, flat edge.
        a, b = np.array([.60, y - .005, 1.92]), np.array([-.04, y - .005, 1.30])
        d = (b - a) / np.linalg.norm(b - a)
        p.cyl(a, a + d * .06, .052, .044, n=8 if lod == 0 else 5, st=cut, caps='0')
        p.cyl(a + d * .06, b, .038, .034, n=8 if lod == 0 else 5, st=cut)
        s = np.cross(d, (0, -1., 0))
        e = b + d * .17
        q = [b + s * .034, b - s * .034, e - s * .058, e + s * .058]
        f = [v + (0, -.034, 0) for v in q[:2]] + [v + (0, -.008, 0) for v in q[2:]]
        p.add(f if newell(np.array(f))[1] < 0 else f[::-1], cut)
        for u, v in ((q[0], q[3]), (q[1], q[2])):
            m = [u, v, v + (0, -.008, 0), u + (0, -.034, 0)]
            p.add(m, cut); p.add(m[::-1], cut)
    if lod < 2:
        printed(p, 'years', [(-.50, y - .006, .60), (.50, y - .006, .60), (.50, y - .006, .847), (-.50, y - .006, .847)])
    # Footing: field stones packed round it, a shelf with the bowl.
    if lod == 2:
        p.box((0, -.30, -.5), (2.3, 1.1, .62), DRY, skip='B', top=ROCK)
        return p
    p.box((0, -.20, -.6), (2.5, 1.35, .70), DRY, skip='B', top=ROCK.but(tint=ROCK.tint * .9))
    if lod == 0:
        for x in np.arange(-1.15, 1.3, .36):
            rock(p, (x, -.86, -.12), (.42, .30, .26), g, n=6, rings=2, turn=g.uniform(-.1, .1))
    rock(p, (0, -.50, .10), (.95, .44, .17), g, n=8, rings=2, turn=0)
    bowl(p, 0, -.50, .265, lod, 11, r=.12)
    if lod == 0:
        for x in (-.30, .30):
            p.lathe([(.022, 0), (.035, .05), (.036, .055), (.0, .045)], 7, St('paint', '#d9d4c6', smooth=60), (x, -.48, .265))
    return p


def altar(lod):
    p, g = Part(), np.random.default_rng(9)
    n = 7
    for x, y, w in ((-.36, .02, .42), (.34, .06, .46), (.02, .22, .40)):
        rock(p, (x, y, -.35), (w, .42, 1.02), g, n=6, rings=3 if lod == 0 else 2)
    rock(p, (0, .05, .62), (1.25, .78, .18), g, n=8 if lod < 2 else 5, rings=3 if lod == 0 else 2, turn=0)
    bowl(p, 0, -.02, .79, lod, 14, seed=4)
    if lod < 2:
        for x in (-.32, -.20, .24):
            p.lathe([(.022, 0), (.036, .05), (.037, .055), (.0, .045)], 7 if lod == 0 else 4, St('paint', '#d9d4c6', smooth=60), (x, -.10, .79))
        for x, y in ((-.95, .1), (.92, .25), (-.7, -.35)) if lod == 0 else ():
            rock(p, (x, y, -.12), (.46, .36, .34), g, n=6, rings=3)
        p.add([(.10, -.385, .50), (.22, -.385, .50), (.22, -.375, .77), (.10, -.375, .77)], St('cloth', srgb('#b8402c')))
    return p


def slab_bench(lod):
    p, g = Part(), np.random.default_rng(15)
    k = 3 if lod == 0 else 2
    for x in (-.62, .62):
        rock(p, (x, 0, -.3), (.40, .42, .66), g, n=6 if lod < 2 else 5, rings=k, turn=0)
    rock(p, (0, 0, .33), (1.95, .52, .15), g, n=8 if lod < 2 else 5, rings=k, turn=0)
    return p


def bottle(p, x, y, z, h, lod, honey):
    r = h * .17
    st = St('mirror', srgb(honey), smooth=70) if False else St('paint', srgb(honey), smooth=70)
    if lod:
        p.box((x, y, z), (r * 1.8, r * 1.8, h), st, skip='B')
        return
    p.lathe([(r * .96, 0), (r, h * .55), (r * .8, h * .68), (r * .34, h * .80), (r * .34, h * .94)], 6, st, (x, y, z))
    p.cyl((x, y, z + h * .92), (x, y, z + h), r * .42, n=5, st=St('paint', '#c93a2c'), caps='1')


def stall(lod):
    p, g = Part(), np.random.default_rng(28)
    W, D = 4.0, 3.0
    zf, zb = 2.52, 2.12
    for x in (-W / 2 + .15, 0, W / 2 - .15):
        for y, z in ((-D / 2 + .1, zf), (D / 2 - .1, zb)):
            if x == 0 and lod == 2:
                continue
            if lod == 0:
                k = g.uniform(-.05, .05, 2)
                p.cyl((x, y, -.6), (x + k[0], y + k[1] * .5, 1.2), .065, .060, n=7, st=HEWN)
                p.cyl((x + k[0], y + k[1] * .5, 1.2), (x, y, z), .060, .050, n=7, st=HEWN)
            else:
                p.box((x, y, -.6), (.11, .11, z + .6), HEWN, skip='TB')
    if lod < 2:
        for y, z in ((-D / 2 + .1, zf), (D / 2 - .1, zb)):
            bar(p, (-W / 2 - .1, y, z - .02), (W / 2 + .1, y, z + .01), .085, FLAT)
        if lod == 0:
            for x in np.linspace(-W / 2, W / 2, 5):
                bar(p, (x, -D / 2 - .3, zf + .10), (x, D / 2 + .25, zb + .02), .06, FLAT)
    # Two sheets of old tin, one lapped over the other.
    tin = St('tin', srgb('#a9826c'), smooth=20)
    sheet(p, -W / 2 - .28, .10, -D / 2 - .45, zf + .20, D / 2 + .35, zb + .07, tin)
    sheet(p, .04, W / 2 + .25, -D / 2 - .38, zf + .215, D / 2 + .30, zb + .09, tin.but(tint=tin.tint * (.80, .86, .98)))
    if lod < 2:
        for x, y in ((-1.7, -1.2), (-.5, 1.0), (.8, -1.35), (1.75, .7), (.1, -.1)):
            t = (y + D / 2 + .4) / (D + .75)
            rock(p, (x, y, zf + .215 + (zb - zf - .13) * t), (.30, .24, .15), g, n=6 if lod == 0 else 5, rings=2)
    # Back and west side closed with woven bamboo.
    mat = St('bamboo', (.80, .72, .60))
    def two(q):
        p.add(q, mat); p.add(q[::-1], mat.but(tint=mat.tint * .75))
    two([(-W / 2 + .1, D / 2 - .06, .05), (W / 2 - .1, D / 2 - .06, .05), (W / 2 - .1, D / 2 - .06, 1.85), (-W / 2 + .1, D / 2 - .06, 1.85)])
    two([(-W / 2 + .1, D / 2 - .1, .05), (-W / 2 + .1, -.35, .05), (-W / 2 + .1, -.35, 1.75), (-W / 2 + .1, D / 2 - .1, 1.75)])
    # Counter of planks on two trestles, the honey on it.
    p.box((-.35, -.72, .72), (2.6, .62, .05), BOARD)
    if lod < 2:
        for x in (-1.45, .75):
            for y in (-.95, -.50):
                bar(p, (x, y, -.02), (x, y, .72), .06, HEWN)
        p.box((-.35, D / 2 - .30, 1.15), (3.0, .32, .04), BOARD)
        tones = ('#7a3d10', '#9a5a16', '#b8791f', '#5c2c0e', '#c58d2c')
        for i in range(13 if lod == 0 else 5):
            x = -1.45 + i * (.145 if lod == 0 else .38)
            bottle(p, x, -.84 + g.uniform(-.03, .03), .77, (.30, .24)[i % 3 == 1], lod, tones[int(g.integers(5))])
            if lod == 0 and i % 2:
                bottle(p, x + .03, -.60 + g.uniform(-.03, .03), .77, .26, lod, tones[int(g.integers(5))])
        for i in range(9 if lod == 0 else 3):
            bottle(p, -1.6 + i * (.28 if lod == 0 else .9), D / 2 - .30, 1.19, .27, lod, tones[int(g.integers(5))])
    if lod == 0:
        cob = lambda a, d, k: p.lathe([(.012, 0), (.030, .03), (.032, .12), (.010, .20)], 6, St('straw', srgb('#e0a63a') * k, smooth=60)) if False else None
        def corn(x, y, z, turn, k, husk=False):
            q = Part().lathe([(.012, 0), (.030, .03), (.032, .12), (.010, .20)], 6, St('straw', srgb('#dca43a') * k * 1.3, smooth=60))
            if husk:
                q.lathe([(.034, -.02), (.036, .06), (.05, .10)], 5, St('straw', srgb('#9fa35c'), smooth=60))
            p.__iadd__(q.tilt('x', 90).turn(turn).move(x, y, z))
        # A flat basket of cobs, and the grill: half a drum on legs with embers.
        p.lathe([(.20, 0), (.30, .06), (.31, .065), (.29, .06), (.0, .02)], 12, St('weave', (1.5, 1.3, 1.05), smooth=50), (.62, -.72, .77))
        for k in range(9):
            corn(.62 + g.uniform(-.16, .10), -.72 + g.uniform(-.06, .16), .81 + .035 * (k > 4), g.uniform(-35, 35), g.uniform(.85, 1.1), k % 3 == 0)
        p.box((1.45, -.75, .42), (.62, .34, .20), St('steel', (.20, .18, .17)))
        p.box((1.45, -.75, .60), (.54, .26, .025), St('paint', (.28, .05, .02)))
        for x in (1.18, 1.72):
            for y in (-.90, -.60):
                p.box((x, y, 0), (.03, .03, .44), St('steel', (.25, .22, .20)), skip='TB')
        for k in range(5):
            corn(1.24 + k * .10, -.66, .655, g.uniform(-6, 6), .8 if k % 2 else 1.0)
        for x in np.linspace(-1.6, -.6, 5):                  # cobs tied to the front beam
            for s in (-.03, .03):
                p.lathe([(.012, -.24), (.034, -.20), (.034, -.07), (.012, 0)], 5, St('straw', srgb('#d9993a') * g.uniform(1.1, 1.4), smooth=60), (x + s, -D / 2 + .1, zf - .10))
        for x, y, c, t in ((-1.2, -1.55, '#b33426', 10), (-.35, -1.75, '#2c57a0', 40), (.55, -1.5, '#b33426', 70), (1.35, .35, '#2c57a0', 20)):
            stool(p, x, y, 0, c, t, 0)
        p.cyl((1.55, .95, 0), (1.55, .95, .46), .17, .19, n=12, st=St('paint', '#3d6a8c'), caps='1')
    if lod == 1:
        for x, y, c in ((-1.2, -1.55, '#b33426'), (-.35, -1.75, '#2c57a0'), (.55, -1.5, '#b33426')):
            p.frustum((x, y, 0), (.30, .30), (.25, .25), .29, St('paint', c), skip='B')
        p.box((1.45, -.75, .42), (.62, .34, .20), St('steel', (.20, .18, .17)), skip='')
        p.box((-1.1, -D / 2 + .1, zf - .34), (1.05, .08, .22), St('straw', srgb('#d9993a')), skip='T')
        p.lathe([(.20, 0), (.30, .06), (.0, .13)], 6, St('straw', srgb('#d9a33a')), (.62, -.72, .77))
    if lod < 2:
        printed(p, 'board_honey', [(.30, -D / 2 - .02, 1.88), (1.75, -D / 2 - .02, 1.90), (1.75, -D / 2 - .02, 2.41), (.30, -D / 2 - .02, 2.39)])
        p.box((1.025, -D / 2 + .015, 1.88), (1.45, .02, .52), BOARD, skip='')
    else:
        printed(p, 'board_honey', [(.30, -D / 2 - .02, 1.88), (1.75, -D / 2 - .02, 1.90), (1.75, -D / 2 - .02, 2.41), (.30, -D / 2 - .02, 2.39)])
        p.box((-.4, -.72, .77), (1.9, .3, .25), St('paint', srgb('#8a4c14')), skip='B')
    return p


for name, fn, reach in (('memorial', memorial, 1.0), ('altar', altar, .9), ('slab_bench', slab_bench, .8), ('stall_honey', stall, 1.6)):
    book.put(name, *[fn(k) for k in range(3)], rays=32, reach=reach, ground=0.0)
book.save()
