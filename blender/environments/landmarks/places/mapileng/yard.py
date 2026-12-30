"""
What stands in the plots of the H'Mông village: gate, pigsty with the maize store, water jars, washing, hens, mill.
  blender/environments/landmarks/build.sh places/mapileng/yard.py

gate_plot    2.2 x 2.6 m, two hewn posts, plank leaves (one ajar), a small roof of the same tiles, red paper
pigsty       3.6 x 2.4 m, low dry stone pen, slabs for a roof over half of it; above it on posts the store with maize cobs
jars         two water jars and a trough of hollowed limestone under a bamboo pipe
washing      4.6 m line with indigo skirts and dark cloth
hens         cock and three hens
mill         stone mill for maize on its block
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import *                    # noqa: E402,F403
from parts import *                  # noqa: E402,F403
from stone import DRY, ROCK, rock    # noqa: E402

book = Book('yard', place='mapileng')
HEWN = St('wood', srgb('#66543f'), rot=True, smooth=40)
FLAT = St('wood', srgb('#66543f'))
BOARD = St('plank', (.84, .77, .70))
TILES = St('yinyang', (1, 1, 1), moss=.08, smooth=40)
CANE = St('bamboo', (.86, .78, .66), rot=True, smooth=60)


def small_roof(p, w, d, z, rise, lod, seed, over=.28, st=TILES, tn=None):
    """Two slopes of tiles over a gate or a store, with an uneven edge."""
    nx = (5, 2, 1)[lod]
    ex, ye = w / 2 + over, d / 2
    at = lambda x, y: z + rise * (1 - abs(y) / ye) ** 1.12 + (0 if lod else .035 * (fbm(np.array([[x, y, 0.]]), .8, seed)[0] - .5)) - (0 if lod else .05 * math.cos(x / ex * 1.57) ** 2)
    ys = np.linspace(-ye, 0, 3 if lod == 0 else 2)
    for s in (-1, 1):
        rows = [[(x, y * -s, at(x, y)) for x in np.linspace(-ex, ex, nx + 1)[::(1 if s < 0 else -1)]] for y in ys]
        uv = np.array([[(x, y * 1.2) for x, _, _ in r] for r, y in zip(rows, ys)])
        rows = [[(x, -abs(y) if s < 0 else abs(y), q) for x, y, q in r] for r in rows]
        p.grid(rows, st, uv=uv)
        if lod < 2:
            low = [[(x, y, q - .07) for x, y, q in r] for r in rows]
            p.grid(low, FLAT.but(tint=FLAT.tint * .5), flip=True)
            p.grid([low[0], rows[0]], st.but(tint=st.tint * .6, smooth=0))
            for j in (0, -1):
                p.grid([[r[j] for r in low], [r[j] for r in rows]], st.but(tint=st.tint * .6, smooth=0), flip=j == 0)
    if lod < 2:
        path = [(x, 0, at(x, 0) - .02) for x in np.linspace(-ex, ex, nx + 1)]
        p.sweep(path, [(.10, -.05), (.07, .07), (-.07, .07), (-.10, -.05)], St('render', srgb('#7f7b72'), moss=.25, smooth=40), closed=False)


def gate(lod):
    p, g = Part(), np.random.default_rng(3)
    for s in (-1, 1):
        if lod == 0:
            p.cyl((s * .98, 0, -.6), (s * .95, 0, 2.22), .12, .10, n=8, st=HEWN)
            rock(p, (s * 1.0, 0, -.12), (.46, .42, .26), g, n=6, rings=2)
        else:
            p.box((s * .97, 0, -.6), (.20, .20, 2.8), HEWN, skip='TB')
    if lod < 2:
        bar(p, (-1.25, 0, 2.10), (1.25, 0, 2.12), .16, FLAT)
        bar(p, (-1.05, .0, 2.36), (1.05, .0, 2.36), .10, FLAT)
        for s in (-1, 1):
            bar(p, (s * .96, -.52, 2.20), (s * .96, .52, 2.20), .10, FLAT)
    small_roof(p, 2.1, 1.25, 2.20, .42, lod, 5)
    # Leaves: planks with two battens, the left one stands open into the yard (+Y).
    def leaf(q, w):
        n = 4 if lod == 0 else 1
        for i in range(n):
            a, b = w * i / n + .006, w * (i + 1) / n - .006
            top = 1.86 + (g.uniform(-.05, .05) if lod == 0 else 0)
            q.box(((a + b) / 2, 0, .10), (b - a, .035, top), BOARD.but(tint=BOARD.tint * g.uniform(.82, 1.1), off=(g.uniform(0, 2), 0)), skip='B' if lod == 0 else 'BT')
        if lod == 0:
            for z in (.42, 1.52):
                bar(q, (.02, -.045, z), (w - .02, -.045, z), .07, FLAT)
        return q
    p += leaf(Part(), .84).turn(68).move(-.86, .02, 0)
    p += leaf(Part(), .84).move(.01, .02, 0)
    if lod < 2:
        for i in range(3):
            x = (i - 1) * .26
            p.add([(x - .055, -.10, 1.80), (x + .055, -.10, 1.80), (x + .055, -.10, 2.08), (x - .055, -.10, 2.08)], St('cloth', srgb('#b8402c') * (1 - .15 * i)))
    if lod == 0:
        rock(p, (0, -.02, -.10), (1.7, .5, .17), g, n=8, rings=2, turn=0)
    return p


def cob_wall(p, x0, x1, y0, y1, z0, z1, lod, seed):
    """Maize cobs stacked behind the poles of the store."""
    g = np.random.default_rng(seed)
    st = St('straw', srgb('#c98f32') * 1.15)
    p.box(((x0 + x1) / 2, (y0 + y1) / 2, z0), (x1 - x0, y1 - y0, z1 - z0), st.but(tint=st.tint * (np.array([.42, .36, .28]) if lod == 0 else np.array([.92, .90, .85]))), skip='B')
    if lod:
        return
    colours = [srgb('#d99a2c'), srgb('#c47a26'), srgb('#e6b850'), srgb('#d8c08a'), srgb('#a9632a')]
    r = .055
    for face in ('S', 'E'):
        n = int(((x1 - x0) if face == 'S' else (y1 - y0)) / (2.15 * r))
        for k in range(int((z1 - z0) / (1.95 * r))):
            for i in range(n):
                if g.random() < .07:
                    continue
                u = (i + .5 + .5 * (k % 2)) * 2.15 * r
                z = z0 + r + k * 1.95 * r
                c = (x0 + u, y0 - .02, z) if face == 'S' else (x1 + .02, y0 + u, z)
                d = np.array([0, -1, 0.]) if face == 'S' else np.array([1., 0, 0])
                t = np.array([1., 0, 0]) if face == 'S' else np.array([0, 1., 0])
                o = np.asarray(c) + d * g.uniform(0, .04)
                q = [o + r * (t * math.cos(a) + np.array([0, 0, 1]) * math.sin(a)) for a in np.arange(5) * 2 * np.pi / 5 + g.uniform(0, 1)]
                m = o + d * .035
                s = St('straw', colours[g.integers(5)] * 1.35, smooth=60)
                for j in range(5):
                    p.add([q[j], q[(j + 1) % 5], m], s)


def pigsty(lod):
    p, g = Part(), np.random.default_rng(8)
    w, d, h = 3.6, 2.4, 1.05
    t = .34
    for (a, b) in (((-w / 2, -d / 2), (-.55, -d / 2)), ((.25, -d / 2), (w / 2, -d / 2)), ((w / 2, -d / 2), (w / 2, d / 2)), ((w / 2, d / 2), (-w / 2, d / 2)), ((-w / 2, d / 2), (-w / 2, -d / 2))):
        a, b = np.array(a), np.array(b)
        l = np.linalg.norm(b - a)
        an = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        q = Part().frustum((l / 2, 0, -.6), (l + t, t + .10), (l + t * .7, t - .06), .6 + h, DRY.but(off=(g.uniform(0, 2), 0)), skip='B', top=ROCK)
        if lod == 0:
            x = 0
            while x < l:
                s = g.uniform(.26, .5)
                rock(q, (x + s / 2, 0, h - .06), (s * 1.12, .40, g.uniform(.10, .17)), g, n=6, rings=2, turn=g.uniform(-.1, .1))
                x += s
        p += q.turn(an).move(a[0], a[1], 0)
    # Gate of poles, trough, mud.
    for z in (.25, .5, .75) if lod < 2 else ():
        bar(p, (-.70, -d / 2 - .05, z), (.40, -d / 2 - .05, z + .03), .07, FLAT)
    if lod == 0:
        rock(p, (.9, -.4, -.05), (.9, .4, .30), g, n=8, rings=2, turn=.2)
    # The store on four posts over the back half.
    posts = [(-1.45, .0), (.95, .0), (-1.45, 1.05), (.95, 1.05)]
    for x, y in posts:
        if lod == 0:
            p.cyl((x, y, -.4), (x, y, 2.75), .085, .07, n=7, st=HEWN)
        else:
            p.box((x, y, -.4), (.14, .14, 3.15), HEWN, skip='TB')
    p.box((-.25, .52, 1.42), (2.75, 1.35, .09), BOARD.but(rot=False))
    cob_wall(p, -1.35, .85, .02, 1.02, 1.51, 2.42, lod, 5)
    if lod == 0:
        for x in np.linspace(-1.1, .6, 5):
            bar(p, (x, -.06, 1.45), (x, -.06, 2.6), .045, HEWN)
        for z in (1.75, 2.2):
            bar(p, (-1.5, -.09, z), (1.0, -.09, z), .05, FLAT)
    q = Part()
    small_roof(q, 2.6, 1.9, 2.55, .52, lod, 9, over=.22, st=TILES)
    p += q.move(-.25, .52, 0)
    return p


def jar(p, x, y, r, h, lod, tint):
    prof = np.array([(.52, 0), (.80, .16), (1.0, .46), (.92, .74), (.66, .90), (.70, .96), (.74, 1.0)]) * (r, h)
    prof = prof if lod == 0 else prof[[0, 2, 4, 6]] if lod == 1 else prof[[0, 2, 6]]
    n = (14, 7, 5)[lod]
    p.lathe(prof, n, St('paint', srgb(tint), smooth=70), (x, y, 0))
    if lod == 0:
        p.lathe([(prof[-1][0], h), (prof[-1][0] - .035, h - .01), (prof[-1][0] - .05, h - .14)], n, St('paint', srgb(tint, .5), smooth=70), (x, y, 0))
    p.lathe([(r * .67, h * .93), (.0, h * .931)], n, St('mirror', (.10, .12, .12)) if lod == 0 else St('paint', (.02, .02, .02)), (x, y, 0))


def jars(lod):
    p, g = Part(), np.random.default_rng(12)
    jar(p, -.45, .05, .40, .86, lod, '#5b3a26')
    jar(p, .48, .18, .33, .70, lod, '#6e4a30')
    if lod < 2:
        rock(p, (0, .1, -.42), (2.1, 1.3, .44), g, n=8, rings=2, turn=0)
        # Lid of planks on the second one, dipper of gourd.
        p.lathe([(.0, .70), (.30, .70), (.30, .735), (.0, .74)], 9 if lod == 0 else 6, BOARD, (.48, .18, 0))
    if lod == 0:
        p.cyl((-.62, .75, .5), (-.50, .22, .98), .035, .032, n=6, st=CANE, caps='01')
        p.cyl((-.62, .75, -.1), (-.62, .75, .54), .03, n=5, st=HEWN)
        p.lathe([(.0, 0), (.06, .02), (.085, .07), (.075, .10)], 8, St('wood', srgb('#a8823f'), smooth=70), (.50, .16, .742))
        p.cyl((.55, .12, .82), (.75, -.02, .86), .014, .010, n=4, st=St('wood', srgb('#a8823f')))
    return p


def washing(lod):
    p, n = Part(), (7, 4, 3)[lod]
    z = 1.95
    for s in (-1, 1):
        p.cyl((s * 2.2, 0, -.4), (s * 2.24, 0, z + .14), .045, .035, n=n, st=HEWN, caps='1')
        if lod == 0:
            p.cyl((s * 2.2, .0, -.1), (s * 2.2, .9, -.2), .02, n=3, st=HEWN)
    p.cyl((-2.4, 0, z + .03), (2.4, .01, z + .0), .022, .018, n=n, st=CANE)
    m = 5 if lod == 0 else 2 if lod == 1 else 1
    k = 4 if lod == 0 else 1
    wave = lambda x: (lambda a, b: .05 * np.sin(a * 13 + x * 5) * (1 - .55 * b)) if lod == 0 else None
    for x, w, h in ((-1.45, .98, .74), (.95, 1.04, .78)):
        # A skirt hangs by its waistband and spreads towards the hem.
        cloth(p, 'skirt', (x - w / 2, 0, z - h), (w, 0, 0), (0, 0, h), m, k, .07, tint=(1.0, 1.0, 1.05), pinned='top', bulge=wave(x))
    for x, w, h, c in ((-.42, .62, .70, '#1f2947'), (.12, .36, 1.05, '#26262c'), (1.78, .30, .92, '#7d2a2c')):
        cloth(p, 'stripes', (x - w / 2, .01, z - h), (w, 0, 0), (0, 0, h), 2 if lod == 0 else 1, 3 if lod == 0 else 1, .09, tint=np.asarray(srgb(c)) * 1.25, pinned='top', crop=(.05, .77, .95, .86), bulge=wave(x))
    return p


def hen(p, x, y, turn, c, lod, k=1.0, peck=False):
    q = Part()
    st = St('paint', c, smooth=70)
    n = 6 if lod == 0 else 4
    q.cyl((0, -.13, .20), (0, .12, .23), .055, .085, n=n, st=st, caps='0')
    q.cyl((0, .12, .23), (0, .26, .37 if k > 1.1 else .32), .085, .02, n=n, st=st.but(tint=st.tint * .5))
    head = np.array((0, -.25, .10) if peck else (0, -.18, .36))
    q.cyl((0, -.11, .22), tuple(head), .05, .026, n=n, st=st, caps='1')
    if lod == 0:
        q.box(tuple(head + (0, 0, .015)), (.010, .05, .035 * k), St('paint', '#b8281c'), skip='B')
        q.cyl(tuple(head + (0, -.02, -.01)), tuple(head + (0, -.06, -.025)), .011, .003, n=3, st=St('paint', '#c99a3a'))
        for s in (-1, 1):
            q.cyl((s * .03, 0, 0), (s * .03, .01, .18), .007, n=3, st=St('paint', '#b98a35'))
    p += q.size(k).turn(turn).move(x, y, 0)


def hens(lod):
    p = Part()
    if lod == 2:
        for x, y in ((-.5, 0), (.4, .3), (.7, -.5)):
            p.box((x, y, .1), (.14, .3, .2), St('paint', '#5d3a22'), skip='B')
        return p
    for x, y, t, c, k, peck in ((-.62, .05, 40, '#8a3f1c', 1.25, False), (.35, .30, 200, '#2e2622', 1.0, True), (.75, -.45, 120, '#9a6a38', 1.0, False), (-.1, -.62, 300, '#cdbb9a', .95, True)):
        hen(p, x, y, t, c, lod, k, peck)
    return p


def mill(lod):
    p, g = Part(), np.random.default_rng(17)
    n = (16, 8, 5)[lod]
    st = St('limestone', (.88, .87, .84), smooth=40)
    p.lathe([(.44, -.3), (.42, .34), (.0, .345)], n, DRY)
    p.lathe([(.52, .34), (.54, .40), (.52, .46), (.44, .47), (.42, .42), (.0, .42)], n, st)
    p.lathe([(.34, .42), (.35, .60), (.31, .635), (.07, .60), (.0, .58)], n, st.but(tint=st.tint * 1.08))
    if lod < 2:
        bar(p, (.28, .05, .57), (.62, .10, .57), .06, FLAT)
        p.cyl((.60, .10, .57), (.60, .10, .80), .022, n=5, st=HEWN, caps='1')
    return p


for name, fn, reach in (('gate_plot', gate, 1.4), ('pigsty', pigsty, 1.6), ('jars', jars, .9), ('washing', washing, .8), ('hens', hens, .4), ('mill', mill, .8)):
    book.put(name, *[fn(k) for k in range(3)], rays=32, reach=reach, ground=0.0)
book.save()
