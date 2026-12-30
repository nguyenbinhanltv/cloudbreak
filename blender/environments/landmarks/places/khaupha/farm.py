"""
The harvest and what stands about in the fields: threshing box, sheaves, drying mat, scarecrow, bamboo fence and pipes, two
footbridges, windsock and shelter of the flying meadow.
  blender/environments/landmarks/build.sh places/khaupha/farm.py
Origin on the ground in the middle; the front looks towards -Y, long things lie along X.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

book = Book('farm', place='khaupha')
STRAW = St('straw', (1, .95, .86), smooth=70)
GRAIN = St('grain', (1, 1, 1), smooth=60)
PLANK = St('plank', (.95, .86, .74), moss=.05)
CANE = St('bamboo', srgb('#cfc9b0'), smooth=70, scale=.5)
GREEN = St('bamboo', srgb('#8f9a5c'), smooth=70, scale=.5)
OLD = St('bamboo', srgb('#bfbfb4'), smooth=70, scale=.5)
LOG = St('bark', (.92, .88, .84), smooth=70)
MAT = St('weave', srgb('#d8d6c8') * 1.35)


def cane(p, a, b, r, n, st, g=None, k=1, bend=.02, joints=False):
    """A bamboo culm; `joints` puts the rings of its nodes on, every 32 cm."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    pts = [a + (b - a) * t + (g.uniform(-bend, bend, 3) if g is not None and 0 < t < 1 else 0) for t in np.linspace(0, 1, k + 1)]
    for i in range(k):
        p.cyl(pts[i], pts[i + 1], r, r * .93, n=n, st=st, caps='01' if k == 1 else '1' if i == k - 1 else '0' if i == 0 else '')
    if joints:
        l = np.linalg.norm(b - a)
        d = (b - a) / l
        for t in np.arange(.2, l - .05, .34):
            i = min(k - 1, int(t / l * k))
            c = pts[i] + (pts[i + 1] - pts[i]) * (t / l * k - i)
            p.cyl(c - d * .012, c + d * .012, r * 1.14, r * 1.14, n=n, st=st.but(tint=st.tint * .72))


def blades(p, g, n, at, out, length, width, st):
    """Loose stalks: pointed blades seen from both sides. at(i), out(i) give root and direction."""
    for i in range(n):
        a, o = np.asarray(at(i), float), np.asarray(out(i), float)
        o = o / np.linalg.norm(o)
        side = np.cross(o, Z + .4 * g.uniform(-1, 1, 3)); side *= g.uniform(.6, 1.3) * width / (np.linalg.norm(side) + 1e-6)
        q = [a - side, a + side, a + o * length * g.uniform(.6, 1.25)]
        c = st.but(tint=st.tint * g.uniform(.72, 1.18), smooth=0)
        p.add(q, c); p.add(q[::-1], c.but(tint=c.tint * .72))


def sheaf(p, at, lean, turn, lod, g, h=.82):
    """Rice bound a hand above the middle: a skirt of cut stalks below, heavy ears hanging out above."""
    q = Part()
    n, prof = ((9, [(.17, 0), (.105, .30 * h), (.075, .46 * h), (.13, .66 * h), (.20, .84 * h), (.13, .97 * h), (.02, h)]), (6, [(.16, 0), (.075, .46 * h), (.20, .82 * h), (.02, h)]), (4, [(.15, 0), (.08, .46 * h), (.19, .82 * h), (.02, h)]))[lod]
    ear, stalk = srgb('#cfb27c'), srgb('#d6cba6')
    for i in range(len(prof) - 1):
        z = (prof[i][1] + prof[i + 1][1]) / 2 / h
        q.lathe([prof[i], prof[i + 1]], n, STRAW.but(tint=(stalk if z < .5 else ear) * 1.5))
    if lod == 0:
        q.lathe([(.088, .43 * h), (.092, .46 * h), (.088, .50 * h)], n, STRAW.but(tint=srgb('#8f7a44')))
        blades(q, g, 16, lambda i: (.15 * math.cos(i * 2.4), .15 * math.sin(i * 2.4), .82 * h), lambda i: (math.cos(i * 2.4), math.sin(i * 2.4), -.55 - .5 * (i % 3)), .20, .016, STRAW.but(tint=ear * 1.5))
        blades(q, g, 8, lambda i: (.15 * math.cos(i * 2.4 + 1), .15 * math.sin(i * 2.4 + 1), .02), lambda i: (math.cos(i * 2.4 + 1), math.sin(i * 2.4 + 1), .5), .12, .012, STRAW.but(tint=stalk * 1.4))
    p += q.tilt('y', lean).turn(turn).move(*at)


def sheaves(lod, seed=1):
    """Three bundles leaning against each other on the stubble."""
    p = Part()
    g = np.random.default_rng(seed)
    for i in range(3):
        a = i * 120 + g.uniform(-12, 12)
        sheaf(p, (.21 * math.cos(math.radians(a)), .21 * math.sin(math.radians(a)), -.02), -17 + g.uniform(-3, 3), a, lod, g, .80 + g.uniform(-.04, .05))
    return p


book.put('sheaves_a', *(sheaves(i, 3) for i in range(3)), rays=24, reach=.8)
book.put('sheaves_b', *(sheaves(i, 8) for i in range(3)), rays=24, reach=.8)


def threshing(lod):
    """A box of planks, 1.5 x 1.2 x 0.9 m and wider at the top, dragged across the field. Ears are beaten against its end; a mat on canes keeps the grain in. Sacks, a heap of sheaves."""
    p = Part()
    g = np.random.default_rng(5)
    lo, hi, h, t = (1.32, 1.02), (1.56, 1.24), .86, .04
    a = [np.array([sx * lo[0] / 2, sy * lo[1] / 2, .08]) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    b = [np.array([sx * hi[0] / 2, sy * hi[1] / 2, h]) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    k = lambda v: v * (1 - 2 * t / hi[0], 1 - 2 * t / hi[1], 1)
    for i in range(4):
        j = (i + 1) % 4
        p.add([a[i], a[j], b[j], b[i]], PLANK.but(rot=False))
        p.add([k(a[j]), k(a[i]), k(b[i]), k(b[j])], PLANK.but(tint=PLANK.tint * .8))
        p.add([b[i], b[j], k(b[j]), k(b[i])], PLANK.but(tint=PLANK.tint * 1.15))
        if lod == 0:
            m = (a[i] + a[j]) / 2 * .0
            for z in (.30, .66):                         # battens nailed across the planks
                u = (z - .08) / (h - .08)
                c0, c1 = a[i] + (b[i] - a[i]) * u, a[j] + (b[j] - a[j]) * u
                n = np.cross(c1 - c0, Z); n /= np.linalg.norm(n)
                q = [c0 + n * .025 - (0, 0, .035), c1 + n * .025 - (0, 0, .035), c1 + n * .025 + (0, 0, .035), c0 + n * .025 + (0, 0, .035)]
                p.add(q, BEAMY); p.add([q[3], q[2], q[2] - n * .025, q[3] - n * .025], BEAMY)
    p.add([k(a[3] + (0, 0, .30)), k(a[0] + (0, 0, .30)), k(a[1] + (0, 0, .30)), k(a[2] + (0, 0, .30))], GRAIN)
    if lod < 2:
        for s in (-1, 1):                                # runners
            p.box((0, s * .42, 0), (1.62, .08, .09), PLANK.but(tint=PLANK.tint * .7), skip='B')
    # The screen, a mat bent round three sides on five canes.
    rows = []
    pts = [(.80, -.62), (.86, .30), (.70, .70), (-.62, .72), (-.86, .28), (-.80, -.56)]
    n = 1 if lod else 2
    fine = []
    for i in range(len(pts) - 1):
        for u in range(n):
            q = np.array(pts[i]) + (np.array(pts[i + 1]) - pts[i]) * u / n
            fine.append(q)
    fine.append(np.array(pts[-1]))
    for z in ((.55, 1.2, 1.85) if lod == 0 else (.55, 1.85)):
        rows.append([(x * (1 + .06 * (z - .5)), y * (1 + .10 * (z - .5)), z + (.05 * math.sin(i * 1.9) if z > 1.5 else 0)) for i, (x, y) in enumerate(fine)])
    p.grid(rows, MAT.but(smooth=50)); p.grid(rows, MAT.but(smooth=50, tint=MAT.tint * .85), flip=True)
    for i, (x, y) in enumerate(pts[1:-1]):
        cane(p, (x * 1.03, y * 1.03, -.1), (x * 1.13, y * 1.2, 2.0), .022, (6, 3, 3)[lod], CANE)
    # Sacks of grain, one open.
    for i, (x, y, tw, hh) in enumerate(((1.65, -.35, 20, .82), (2.02, .05, -35, .78), (1.62, .42, 70, .60))):
        q = Part()
        st = St('weave', srgb(('#dcdad0', '#d2cdba', '#dedcd6')[i]) * 1.5, smooth=70)
        prof = [(.20, 0), (.27, .10), (.28, .40), (.22, hh * .82), (.07, hh * .95), (.12, hh)] if i < 2 else [(.20, 0), (.27, .10), (.28, .42), (.25, hh)]
        if lod: prof = [prof[0], prof[2], prof[-2], prof[-1]]
        q.lathe(prof, (10, 6, 4)[lod], st)
        if i == 2:
            q.lathe([(.25, hh - .02), (.0, hh + .10)], (10, 6, 4)[lod], GRAIN)
        p += q.size(1, .74, 1).turn(tw).move(x, y)
    # Sheaves waiting on a heap, straw that has been beaten out.
    for i, (x, y, z, r) in enumerate(((-1.75, -.3, .16, 5), (-1.72, .05, .16, -8), (-1.8, .42, .16, 12), (-1.68, -.12, .44, -14), (-1.78, .25, .44, 6), (-1.7, .06, .70, -4))):
        if lod == 2 and i in (1, 4):
            continue
        q = Part()
        sheaf(q, (0, 0, 0), 0, 0, max(lod, 0 if i > 2 else 1), g, .95)
        p += q.tilt('y', 90).turn(r).move(x - .45, y, z)
    st = STRAW.but(tint=np.array([1.05, 1, .85]))
    m = (10, 6, 5)[lod]
    rows = [[(-.1 + r * 1.05 * math.cos(a) * (1 + .2 * math.sin(3 * a)), -1.45 + r * .62 * math.sin(a), (.34 * (1 - r * r) + .02 + (.10 * (fbm(np.array([[r * math.cos(a) * 3, r * math.sin(a) * 3, 0]]), .8, 2)[0] - .3) if r > .1 and r < 1 else 0)) if r < 1 else -.05) for a in np.linspace(0, 2 * np.pi, m + 1)] for r in ((1, .75, .4, .05) if lod == 0 else (1, .5, .05))]
    p.grid(rows, st)
    if lod == 0:
        blades(p, g, 46, lambda i: (g.uniform(-1.2, 1.0), -1.45 + g.uniform(-.6, .6), g.uniform(.02, .16)), lambda i: (g.uniform(-1, 1), g.uniform(-1, 1), g.uniform(.05, .6)), .34, .010, st)
    return p


BEAMY = St('wood', srgb('#7d6a50'))
book.put('threshing_box', *(threshing(i) for i in range(3)), reach=1.4)


def drying_mat(lod):
    """Two mats of split bamboo sewn together, 3 x 5 m, paddy raked into furrows on them, the rake, a basket."""
    p = Part()
    g = np.random.default_rng(9)
    nx, ny = ((10, 6), (4, 3), (1, 1))[lod]
    f = lambda x, y: .035 + (.03 * (fbm(np.array([[x, y, 0]]), .7, 4)[0] - .5) if lod == 0 else 0)
    rows = [[(-2.5 + 5 * i / nx, -1.5 + 3 * j / ny, f(-2.5 + 5 * i / nx, -1.5 + 3 * j / ny)) for i in range(nx + 1)] for j in range(ny + 1)]
    p.grid(rows, MAT.but(smooth=60))
    edge = [(-2.5, -1.5), (2.5, -1.5), (2.5, 1.5), (-2.5, 1.5)]
    for i in range(4):
        a, b = edge[i], edge[(i + 1) % 4]
        p.add([(*a, -.05), (*b, -.05), (*b, .035), (*a, .035)], MAT.but(tint=MAT.tint * .6))
    n = (22, 10, 6)[lod]
    rim = lambda t: (2.18 * np.sign(math.cos(t)) * abs(math.cos(t)) ** .42 * (1 + .03 * math.sin(5 * t)), 1.22 * np.sign(math.sin(t)) * abs(math.sin(t)) ** .42 * (1 + .05 * math.sin(4 * t + 1)))
    rings = ((1, .04), (.95, .085), (.5, .095), (.02, .10)) if lod < 2 else ((1, .06), (.02, .09))
    rows = [[(rim(t)[0] * r, rim(t)[1] * r, z) for t in np.linspace(0, 2 * np.pi, n + 1)] for r, z in rings]
    p.grid(rows, GRAIN, uv=np.array([[(q[1], q[0]) for q in r] for r in rows]))
    if lod < 2:                                          # wooden rake, a flat basket with the last of it
        cane(p, (-1.0, -.2, .12), (1.2, .75, .16), .018, (6, 3)[lod], CANE)
        p.box((-1.06, -.23, .10), (.10, .62, .05), BEAMY)
        p.lathe([(.05, .09), (.40, .12), (.46, .22), (.42, .20), (.05, .13)], (14, 7)[lod], St('weave', srgb('#b2935a'), smooth=50), (1.75, -.85, 0))
    return p


book.put('drying_mat', *(drying_mat(i) for i in range(3)), rays=24, reach=.6)


def scarecrow(lod):
    """Crossed canes in an old indigo jacket and a torn straw hat, strips of plastic at the hands."""
    p = Part()
    n = (6, 4, 3)[lod]
    cane(p, (0, 0, -.3), (.03, 0, 1.75), .024, n, OLD)
    cane(p, (-.72, 0, 1.28), (.72, .03, 1.34), .018, n, OLD)
    st = St('cloth', srgb('#2f3a5c') * 1.6, smooth=50)
    m = (8, 5, 4)[lod]
    ring = lambda z, a, b, dx=0: [(dx + a * math.cos(t), b * math.sin(t), z) for t in np.linspace(0, 2 * np.pi, m + 1)]
    rows = [ring(.74, .27, .13), ring(.95, .24, .11), ring(1.25, .23, .10), ring(1.40, .12, .07)] if lod == 0 else [ring(.74, .27, .13), ring(1.40, .13, .07)]
    p.grid(rows, st); p.grid(rows, st.but(tint=st.tint * .5), flip=True)
    for s in (-1, 1):
        q = [(s * .18, 0, 1.38), (s * .62, .02, 1.40), (s * .64, .02, 1.12), (s * .20, 0, 1.16)]
        for y in (-.06, .06):
            r = [(a, b + y * (1 if i in (2, 3) else .4), c) for i, (a, b, c) in enumerate(q)]
            r = r if (newell(np.array(r))[1] < 0) == (y < 0) else r[::-1]
            p.add(r, st); p.add(r[::-1], st.but(tint=st.tint * .5))
        cloth(p, 'brocade', (s * .68 - .04, .02, .86), (.08, 0, 0), (0, 0, .45), 1, 2 if lod == 0 else 1, .12, tint=(2.2, 2.0, 1.8), pinned='top', crop=(.1, .1, .3, .6))
    p.lathe([(.05, 1.44), (.10, 1.50), (.11, 1.60), (.07, 1.68)], m, St('cloth', srgb('#cbb68c'), smooth=70))
    p.lathe([(.27, 1.60), (.12, 1.70), (.01, 1.80)], m + 2, St('weave', srgb('#c9ac6c'), smooth=30)); p.lathe([(.01, 1.79), (.27, 1.595)], m + 2, St('weave', srgb('#8a7446')))
    return p


book.put('scarecrow', *(scarecrow(i) for i in range(3)), rays=24, reach=.8)


# ------------------------------------------------------------------------------------------------ fence and water

def bamboo_fence(lod, seed=2):
    """3 m of split bamboo woven upright between three rails, 1.2 m high, posts of whole culms. It reaches 0.5 m into the ground."""
    p = Part()
    g = np.random.default_rng(seed)
    for x in (-1.5, 0):
        cane(p, (x, 0, -.5), (x + g.uniform(-.03, .03), 0, 1.28), .042, (7, 4, 3)[lod], OLD, joints=lod == 0)
    n = (24, 10, 0)[lod]
    for i in range(n):
        x = -1.5 + 3 * (i + .5) / n
        w, h = 3 / n * g.uniform(.36, .46), g.uniform(1.02, 1.24)
        s = (-1 if i % 2 else 1) * .022
        lean = g.uniform(-.05, .05)
        q = [np.array(v, float) for v in ((x - w, s, -.5), (x + w, s, -.5), (x + w + lean, -s, h), (x - w + lean, -s, h - g.uniform(0, .06)))]
        c = OLD.but(tint=OLD.tint * g.uniform(.72, 1.22), smooth=0, off=(g.uniform(0, 2), g.uniform(0, 2)), scale=.6, rot=True)
        p.add(q, c); p.add(q[::-1], c.but(tint=c.tint * .8))
    if lod == 2:
        q = [(-1.5, 0, -.5), (1.5, 0, -.5), (1.5, 0, 1.13), (-1.5, 0, 1.13)]
        for f in (q, q[::-1]):
            p.add(f, OLD.but(tint=OLD.tint * .72, rot=True, smooth=0))
    for z in ((.18, .62, 1.0) if lod < 2 else ()):
        for s in ((-1, 1) if lod == 0 else (1,)):
            cane(p, (-1.55, s * .036, z + g.uniform(-.02, .02)), (1.55, s * .036, z + g.uniform(-.02, .02)), .016, (5, 3)[lod], OLD)
    return p


book.put('bamboo_fence', *(bamboo_fence(i) for i in range(3)), rays=20, reach=.7)


def bamboo_pipe(lod):
    """Half culms on crossed sticks lead water from one field to the next one below: 5 m, falling by 0.5 m towards +X. The model lies level at its middle."""
    p = Part()
    g = np.random.default_rng(4)
    n = (7, 4, 2)[lod]
    for k, (x0, x1, z0, z1) in enumerate(((-2.5, .25, 1.06, .80), (.02, 2.6, .74, .48))):
        r = .062 - .006 * k
        an = np.linspace(np.pi, 2 * np.pi, n + 1)
        L = np.array([x0, 0, z0]); R = np.array([x1, 0, z1])
        for rr, flip, st in ((r, False, GREEN if k else CANE), (r * .82, True, CANE.but(tint=CANE.tint * .75))):
            rows = [[c + (0, rr * math.cos(a), rr * math.sin(a)) for a in an] for c in (L, R)]
            p.grid(rows, st, flip=not flip)
        p.add([L + (.05, -r * .72, -r * .55), L + (.05, r * .72, -r * .55), R + (0, r * .72, -r * .55), R + (0, -r * .72, -r * .55)][::-1], St('steel', (.30, .33, .32)))
    if lod < 2:                                          # the thread of water that leaves the end
        w = St('steel', (.75, .80, .80), smooth=60)
        q = np.array([(2.58, 0, .45), (2.68, 0, .40), (2.75, 0, .22), (2.78, 0, -.08)])
        for i in range(3):
            for f in ([q[i] - (0, .016, 0), q[i + 1] - (0, .012, 0), q[i + 1] + (0, .012, 0), q[i] + (0, .016, 0)],):
                p.add(f, w); p.add(f[::-1], w)
    for x, z in ((-2.3, 1.0), (-.6, .84), (.15, .74), (1.9, .52)):
        for s in (-1, 1):
            cane(p, (x + s * .02, s * .28, -.5), (x + s * .02, -s * .10, z + .10), .018, (5, 3, 3)[lod], OLD)
    return p


book.put('bamboo_pipe', *(bamboo_pipe(i) for i in range(3)), rays=20, reach=.7)


def bamboo_bridge(lod):
    """9 m over the brook: four culms side by side on two trestles, a rail on one hand. Deck at 0, banks at the ends."""
    p = Part()
    g = np.random.default_rng(6)
    n = (7, 4, 3)[lod]
    sag = lambda x: -.10 * math.cos(x / 4.5 * np.pi / 2)
    m = (6, 2, 1)[lod]
    for i in range(4):
        y = -.165 + i * .11
        pts = [np.array([x, y + g.uniform(-.01, .01), sag(x) - .05]) for x in np.linspace(-4.75, 4.75, m + 1)]
        for a, b in zip(pts[:-1], pts[1:]):
            p.cyl(a, b, .052, .05, n=n, st=CANE.but(tint=CANE.tint * g.uniform(.85, 1.1)), caps='01' if m == 1 else '')
    for x in ((-2.1, 2.0) if lod < 2 else (-2.1, 2.0)):
        for s in (-1, 1):
            cane(p, (x, s * .75, -2.4), (x + .05, -s * .28, .95 if s > 0 else .12), .045, n, OLD, joints=False)
        cane(p, (x + .06, -.42, sag(x) - .13), (x + .06, .42, sag(x) - .13), .04, n, OLD)
    for x in (-4.4, 4.4):
        cane(p, (x, -.34, -.8), (x, -.30, .98), .035, n, OLD); 
        p.box((x, 0, -.55), (.5, .9, .42), LOG)
    pts = [np.array([x, -.30, .92 + sag(x) * 1.2]) for x in np.linspace(-4.6, 4.6, m + 1)]
    for a, b in zip(pts[:-1], pts[1:]):
        p.cyl(a, b, .028, .026, n=n, st=CANE, caps='')
    if lod == 0:
        for x in np.arange(-4.2, 4.3, .7):               # lashings
            p.box((x, 0, sag(x) - .115), (.03, .50, .012), LOG); p.box((x, 0, sag(x) + .004), (.03, .46, .008), LOG)
    return p


book.put('bamboo_bridge', *(bamboo_bridge(i) for i in range(3)), reach=1.0)


def suspension_bridge(lod):
    """
    32 m for people and one motorbike: two gates of concrete posts 5 m high, two main cables, hangers, planks on cross beams,
    netting as a parapet. Deck at 0 at the ends, 0.45 m lower in the middle.
    """
    p = Part()
    g = np.random.default_rng(7)
    wire = St('steel', (.42, .42, .42), smooth=60)
    conc = St('concrete', (1.25, 1.24, 1.2), moss=.12)
    L = 16.
    deck = lambda x: -.45 * (1 - (x / L) ** 2)
    top = lambda x: deck(x) + 1.05 + 2.95 * (x / L) ** 2
    m = (32, 12, 6)[lod]
    xs = np.linspace(-L, L, m + 1)
    for s in (-1, 1):
        for a, b in zip(xs[:-1], xs[1:]):
            for f, r in ((top, .034), (deck, .024)):
                p.cyl((a, s * .72, f(a) + (0 if f is top else -.05)), (b, s * .72, f(b) + (0 if f is top else -.05)), r, n=(5, 3, 3)[lod], st=wire)
        for x in xs[1:-1] if lod < 2 else ():
            p.box((x, s * .72, deck(x) - .05), (.018, .018, top(x) - deck(x) + .05), wire, skip='TB')
        if lod == 0:
            for a, b in zip(xs[:-1], xs[1:]):            # two wires between deck and cable
                for k in (.33, .66):
                    q = [np.array([a, s * .72, deck(a) + 1.05 * k]), np.array([b, s * .72, deck(b) + 1.05 * k])]
                    e = np.array([0, 0, .008])
                    f = [q[0] - e, q[1] - e, q[1] + e, q[0] + e]
                    p.add(f, wire); p.add(f[::-1], wire)
        for x in (-1, 1):                                # back stays down to their blocks
            p.cyl((x * L, s * .72, 4.0), (x * (L + 6.5), s * 1.1, -.35), .034, n=(5, 3, 3)[lod], st=wire)
            p.frustum((x * (L + 6.6), s * 1.1, -2.6), (1.1, .9), (.7, .5), 2.5, conc, skip='B')
    if lod == 0:
        for x in np.arange(-L + .12, L - .05, .30):      # planks, some newer, a few askew
            c = PLANK.but(tint=PLANK.tint * g.uniform(.65, 1.1), off=(g.uniform(0, 2), g.uniform(0, 2)), rot=True)
            q = Part().box((0, 0, -.045), (.255, 1.28 + g.uniform(-.04, .08), .04), c)
            p += q.turn(g.uniform(-1.5, 1.5)).tilt('y', math.degrees(-math.atan(.9 * x / L / L))).move(x, 0, deck(x))
        for x in xs[::2]:
            p.box((x, 0, deck(x) - .15), (.09, 1.56, .10), LOG)
    else:
        for a, b in zip(xs[:-1], xs[1:]):
            q = [(a, -.64, deck(a)), (b, -.64, deck(b)), (b, .64, deck(b)), (a, .64, deck(a))]
            p.add(q, PLANK.but(tint=PLANK.tint * .85, rot=True)); p.add([(x, y, z - .06) for x, y, z in q][::-1], PLANK.but(tint=PLANK.tint * .4))
            for s in (0, 1):
                i, j = (0, 1) if s == 0 else (2, 3)
                p.add([(q[i][0], q[i][1], q[i][2] - .09), (q[j][0], q[j][1], q[j][2] - .09), q[j], q[i]], PLANK.but(tint=PLANK.tint * .6))
    for x in (-1, 1):
        for s in (-1, 1):
            p.frustum((x * L, s * .92, -2.6), (.42, .36), (.34, .30), 6.9, conc, skip='B')
            if lod < 2:
                p.box((x * L, s * .82, 3.93), (.40, .30, .14), St('steel', (.4, .38, .36)))
        for z in (4.02, 2.75):
            p.box((x * L, 0, z), (.26, 1.7, .28), conc)
        p.box((x * (L + 1.0), 0, -2.0), (2.6, 2.4, 1.98), conc)
        p.box((x * (L + .1), 0, -2.6), (.8, 2.8, 2.45), conc)
    return p


book.put('suspension_bridge', *(suspension_bridge(i) for i in range(3)), reach=1.2)


# ------------------------------------------------------------------------------------------------ the flying meadow

def windsock(lod):
    """A cone of orange and white cloth on a ring, 5 m up on a steel pole with three stays. It points towards +X, away from the wind."""
    p = Part()
    n = (10, 5, 3)[lod]
    p.cyl((0, 0, -.3), (0, 0, 5.1), .038, .028, n=n, st=St('steel', (.75, .75, .74)), caps='1')
    if lod < 2:
        for i in range(3):
            a = i * 2.09 + .4
            p.cyl((0, 0, 3.4), (1.5 * math.cos(a), 1.5 * math.sin(a), -.05), .006, n=3, st=St('steel', (.4, .4, .4)))
        p.box((0, 0, -.1), (.5, .5, .14), St('concrete'))
    c = print_uv('windsock')
    m, k = (12, 7, 5)[lod], (7, 4, 2)[lod]
    P, U, W = [], [], []
    for i in range(k + 1):
        t = i / k
        r = .24 - .13 * t
        droop = -.42 * t ** 1.6
        P.append([(.10 + 1.42 * t, r * math.cos(a), 4.86 + droop + r * math.sin(a) * (1 - .25 * t)) for a in np.linspace(0, 2 * np.pi, m + 1)])
        U.append([c[0] + t * (c[1] - c[0]) + (j / m) * (c[3] - c[0]) for j in range(m + 1)])
        W.append([(.16 * t ** 1.4, t * .7, 1, 0)] * (m + 1))
    p.grid(np.array(P)[:, ::-1], St('paint', (1, 1, 1), smooth=80), uv=np.array(U)[:, ::-1], wind=np.array(W))
    if lod == 0:
        p.lathe([(.245, -.012), (.255, 0), (.245, .012), (.235, 0), (.245, -.012)], 14, St('steel', (.5, .5, .5)), (0, 0, 0)); ring = p.f[-14 * 4:]
        for f in ring:
            f.p = np.stack([.10 + f.p[:, 2], f.p[:, 0], 4.86 + f.p[:, 1]], 1)
        bar(p, (0, 0, 4.98), (.12, 0, 5.10), .02, St('steel', (.5, .5, .5)))
    return p


book.put('windsock', *(windsock(i) for i in range(3)), rays=16, reach=.6)


def shelter(lod):
    """Blue tarpaulin over six canes, a bench and rucksacks of the pilots under it. 4.5 x 3.2 m."""
    p = Part()
    n = (6, 4, 3)[lod]
    for x in (-2.2, 0, 2.2):
        for y, h in ((-1.55, 2.25), (1.55, 1.95)):
            cane(p, (x, y, -.4), (x + .03, y, h), .04, n, OLD)
    st = St('cloth', srgb('#2f6aa8') * 1.5, smooth=60)
    nx, ny = ((10, 5), (4, 2), (2, 1))[lod]
    hgt = lambda u, v: 2.25 - .30 * v - .16 * (math.sin(np.pi * ((u * 2) % 1)) * math.sin(np.pi * v)) - .05 * math.sin(np.pi * ((u * 2) % 1))
    rows = [[(-2.45 + 4.9 * i / nx, -1.75 + 3.5 * j / ny, hgt(i / nx, j / ny)) for i in range(nx + 1)] for j in range(ny + 1)]
    p.grid(rows, st); p.grid([[(x, y, z - .012) for x, y, z in r] for r in rows], st.but(tint=st.tint * .55), flip=True)
    p.box((-.2, .9, .40), (2.6, .32, .05), PLANK.but(rot=True)); p.box((-1.2, .9, 0), (.08, .28, .4), PLANK, skip='TB'); p.box((.8, .9, 0), (.08, .28, .4), PLANK, skip='TB')
    if lod < 2:
        for i, (x, y, c, tw) in enumerate(((1.6, .5, '#c8401f', 15), (1.95, -.2, '#23262a', -30), (-1.8, .1, '#3f8a4a', 40), (1.3, -.5, '#1c58b8', 80))):
            q = Part().lathe([(.20, 0), (.30, .12), (.30, .50), (.20, .74), (.02, .80)] if lod == 0 else [(.24, 0), (.29, .4), (.02, .8)], (10, 6)[lod], St('cloth', srgb(c) * 1.4, smooth=70))
            p += q.size(1, .8, 1).tilt('x', 14).turn(tw).move(x, y)
    return p


book.put('shelter', *(shelter(i) for i in range(3)), reach=2.0)

def bridge_plate(lod):
    """Name and kilometre of a bridge on a sheet of 1.0 x 0.5 m between two galvanised posts. Reads from the front (-Y)."""
    p = Part()
    steel = St('steel', (.80, .80, .78), smooth=60)
    n = (8, 5, 3)[lod]
    for x in (-.42, .42):
        p.cyl((x, .035, -.6), (x, .035, 1.74), .030, n=n, st=steel, caps='1')
    if lod < 2:
        p.box((0, .02, -.12), (1.1, .34, .16), St('concrete', (.95, .92, .86), moss=.3), skip='B')
        for z in (1.28, 1.58):
            p.box((0, .012, z), (.98, .02, .035), steel, skip='S')
    q = [(-.5, 0, 1.17), (.5, 0, 1.17), (.5, 0, 1.67), (-.5, 0, 1.67)]
    printed(p, 'face=bridge_1', q)
    p.add([(x, y + .004, z) for x, y, z in q][::-1], steel.but(tint=(.62, .62, .60)))
    if lod == 0:
        for z in (1.17, 1.67):
            p.box((0, .002, z - .004), (1.0, .008, .008), steel)
        for x in (-.42, .42):
            for z in (1.297, 1.597):
                p.cyl((x, -.006, z), (x, .0, z), .011, n=6, st=steel, caps='0')
    return p


book.put('bridge_plate', *(bridge_plate(i) for i in range(3)), rays=16, reach=.4)
book.save()
