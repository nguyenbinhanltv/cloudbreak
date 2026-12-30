"""
Things that stand about on farms in the hills: buffalo gate and fence, haystack, firewood, chicken basket, clothes line.
  blender/environments/landmarks/build.sh farm.py
Origin on the ground in the middle; the front looks towards -Y, long things lie along X.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

book = Book('farm', named=True)
LOG = St('bark', (.92, .88, .84), smooth=70)
POLE = St('wood', srgb('#8d8069'), rot=True, smooth=70)
CANE = St('bamboo', srgb('#cbb98c'), smooth=70, scale=.5)


def crooked(p, a, b, r0, r1, n, st, k, g, caps='1', bend=.03):
    """A branch or trunk of k pieces that is not quite straight."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    pts = [a + (b - a) * t + (g.uniform(-bend, bend, 3) if 0 < t < 1 else 0) for t in np.linspace(0, 1, k + 1)]
    for i in range(k):
        p.cyl(pts[i], pts[i + 1], r0 + (r1 - r0) * i / k, r0 + (r1 - r0) * (i + 1) / k, n=n, st=st, caps=caps if i == k - 1 else '0' if i == 0 and '0' in caps else '')
    return p


# ------------------------------------------------------------------------------------------------ gate and fence

def wing(p, x0, x1, g, lod):
    """Stakes driven into the ground with two rails tied on."""
    n = int(abs(x1 - x0) / (.24 if lod == 0 else .48 if lod == 1 else 1.0))
    for i in range(n):
        x = x0 + (x1 - x0) * (i + .5) / n
        h = g.uniform(.95, 1.25)
        a, b = (x, g.uniform(-.03, .03), -.2), (x + g.uniform(-.06, .06), g.uniform(-.05, .05), h)
        if i % 3 == 1:
            crooked(p, a, b, .045, .035, (6, 4, 3)[lod], LOG, 1, g)
        else:                                            # split wood
            q = Part().box((0, 0, 0), (g.uniform(.08, .13), .03, h + .2), St('plank', (.95, .92, .88), off=(g.uniform(0, 2), g.uniform(0, 2)), moss=.15), skip='B')
            p += q.turn(g.uniform(-14, 14)).tilt('y', g.uniform(-4, 4)).move(x, a[1], -.2)
    for z in (.38, .84):
        crooked(p, (x0, -.055, z + g.uniform(-.04, .04)), (x1, -.055, z + g.uniform(-.04, .04)), .036, .03, (6, 4, 3)[lod], POLE, 2 if lod == 0 else 1, g, '01')
        if lod == 0:
            for i in range(0, n, 2):
                x = x0 + (x1 - x0) * (i + .5) / n
                p.box((x, -.04, z - .03), (.02, .13, .06), St('bamboo', srgb('#6a5a3a')))


def gate(lod):
    """Two posts with holes and four bars that slide through them: a buffalo cannot push them open. 3.1 m clear."""
    p = Part()
    g = np.random.default_rng(12)
    n = (10, 6, 4)[lod]
    for s in (-1, 1):
        for y in (-.13, .13):                            # the bars lie between a pair of posts
            crooked(p, (s * 1.62, y, -.4), (s * 1.62 + g.uniform(-.03, .03), y, 1.62 + g.uniform(-.08, .08)), .095, .08, n, LOG, 3 if lod == 0 else 1, g)
        for z in ((.33, .68, 1.03, 1.38) if lod < 2 else ()):
            p.box((s * 1.62, 0, z - .075), (.07, .40, .05), St('wood', srgb('#6f5f49')))
        if lod == 0:
            for z in (.72, 1.45):
                p.cyl((s * 1.62, 0, z), (s * 1.62, 0, z + .07), .235, n=8, st=St('bamboo', srgb('#5d4d33')))
        wing(p, s * 1.78, s * 3.4, g, lod)
    for i, z in enumerate((.33, .68, 1.03, 1.38)):
        o = g.uniform(-.25, .25)
        crooked(p, (-2.15 + o, .0, z), (2.1 + o, .0, z + g.uniform(-.03, .05)), .062, .045, (8, 5, 3)[lod], POLE.but(tint=POLE.tint * g.uniform(.8, 1.15)), 4 if lod == 0 else 1, g, '01', .02)
    if lod == 0:
        for x, y, k in ((-1.95, -.25, .55), (1.9, .2, .5), (3.0, -.2, .6), (-3.1, .15, .5), (.4, .3, .3)):
            sprig(p, 'grass', (x, y, 0), k, turn=x * 70)
    return p


def fence(lod):
    p = Part()
    wing(p, -1.5, 1.5, np.random.default_rng(31), lod)
    if lod == 0:
        for x, k in ((-1.1, .5), (.5, .45), (1.3, .55)):
            sprig(p, 'grass', (x, .1, 0), k, turn=x * 110)
    return p


book.put('gate_timber', *(gate(i) for i in range(3)))
book.put('fence_timber', *(fence(i) for i in range(3)))


# ------------------------------------------------------------------------------------------------ haystack

def haystack(lod, r=1.55, h=3.3, seed=4):
    """Rice straw stacked round a pole, combed by the rain, eaten away at the foot by the buffalo."""
    p = Part()
    n, m = ((22, 11), (12, 6), (7, 3))[lod]
    prof = lambda t: r * (np.interp(t, [0, .10, .30, .52, .76, .92, 1.0], [.74, .82, .98, 1.0, .70, .34, .07]))
    rows, uv = [], []
    ts = np.linspace(0, 1, m + 1)
    for i, t in enumerate(ts):
        an = np.linspace(0, 2 * np.pi, n + 1)
        an[-1] = an[0] + 2 * np.pi
        q = np.stack([np.cos(an), np.sin(an), np.full(n + 1, t * h)], 1)
        rr = prof(t) * (1 + (.16 * (fbm(q * (1.4, 1.4, 1), .8, seed) - .5) + .10 * (fbm(q * (5, 5, 1.2), .8, seed + 1) - .5) if lod < 2 else 0))
        q[:, 0] *= rr; q[:, 1] *= rr
        rows.append(q); uv.append(np.stack([an * r * .8, np.full(n + 1, t * h * 1.1)], 1))
    st = St('straw', smooth=80)
    p.grid(rows, st, uv=np.array(uv), tint=np.array([np.outer(np.interp(np.full(n + 1, t), [0, .15, .8, 1], [.55, .92, .82, .58]), np.array([1, .97, .92])) for t in ts]))
    p.cyl((0, 0, h * .96), (.05, .02, h + .62), .05, .035, n=(7, 4, 3)[lod], st=POLE, caps='1')
    g = np.random.default_rng(seed)
    if lod < 2:                                          # a twist of straw keeps the rain out at the pole
        p.lathe([(.22, h * .93), (.15, h + .02), (.07, h + .16)], (10, 5)[lod], St('straw', (.75, .70, .60), smooth=60))
    if lod == 0:
        def wisp(at, out, length, w):
            """A few loose stalks as one pointed blade, seen from both sides."""
            at, out = np.asarray(at, float), np.asarray(out, float)
            side = np.cross(out, Z + .3 * g.uniform(-1, 1, 3)); side *= w / (np.linalg.norm(side) + 1e-6)
            q = [at - side, at + side, at + out * length]
            c = st.but(tint=np.array([1, .95, .86]) * g.uniform(.75, 1.15), smooth=0, rot=bool(g.integers(2)))
            p.add(q, c); p.add(q[::-1], c.but(tint=c.tint * .7))
        for i in range(64):                              # what the buffalo left round the foot, and ends that hang out of the sides
            low = i < 38
            a, t = g.uniform(0, 2 * np.pi), 0 if low else g.uniform(.12, .82)
            q, d = prof(t) * (1.0 if low else .97), np.array([math.cos(a + g.uniform(-.8, .8)), math.sin(a + g.uniform(-.8, .8)), g.uniform(-.02, .25) if low else g.uniform(-1.3, -.5)])
            wisp((q * math.cos(a), q * math.sin(a), g.uniform(.0, .10) if low else t * h), d, g.uniform(.18, .5) if low else g.uniform(.10, .24), g.uniform(.012, .04))
    return p


book.put('haystack_a', *(haystack(i) for i in range(3)), reach=2.2)
book.put('haystack_b', *(haystack(i, 1.15, 2.35, 9) for i in range(3)), reach=2.2)


# ------------------------------------------------------------------------------------------------ firewood

def firewood(lod):
    """Split logs stacked between stakes for the winter, under a rusty sheet with stones on it. 2.5 x 0.55 x 1.35 m."""
    p = Part()
    g = np.random.default_rng(7)
    W, H, D = 2.4, 1.12, .52
    ends = ['#c9a06a', '#b98b57', '#a9865d', '#d2b07c', '#8f7355']
    if lod < 2:
        z, row = .06, 0
        r = .083 if lod == 0 else .125
        while z + r < H:
            x = -W / 2 + r + (row % 2) * r
            while x < W / 2 - r * .5:
                k = r * g.uniform(.86, 1.12)
                m = 6 if lod == 0 else 4
                an = g.uniform(0, 6.3) + np.sort(np.linspace(0, 2 * np.pi, m, endpoint=False) + g.uniform(-.28, .28, m))
                c = np.stack([x + k * np.cos(an) * g.uniform(.85, 1.1, m), np.zeros(m), z + k * np.sin(an) * g.uniform(.85, 1.1, m)], 1)
                y0, y1 = -D / 2 + g.uniform(-.035, .04), D / 2 + g.uniform(-.04, .035)
                f = St('wood', srgb(ends[g.integers(5)]) * g.uniform(.75, 1.1), off=(g.uniform(0, 2), g.uniform(0, 2)))
                p.poly(c + (0, y0, 0), f)
                p.poly((c + (0, y1, 0))[::-1], f)
                if lod == 0:
                    for i in range(m):
                        a, b = c[i], c[(i + 1) % m]
                        s = LOG if (i % 3) else f.but(rot=True, tint=f.tint * .8)
                        p.add([b + (0, y0, 0), a + (0, y0, 0), a + (0, y0 + .2, 0), b + (0, y0 + .2, 0)], s.but(rot=False), uv=np.array([(b[0], 0), (a[0], 0), (a[0], .2), (b[0], .2)]))
                x += 2 * r * g.uniform(.93, 1.0)
            z += r * 1.72
            row += 1
        p.box((0, 0, 0), (W - .06, D - (.12 if lod == 0 else .06), z - r * 1.1), St('bark', (.30, .25, .21)), skip='B')
    else:
        p.box((0, 0, 0), (W, D, H), St('wood', srgb('#8a6c48')), skip='B')
    for x in (-W / 2 - .06, W / 2 + .06):
        for y in (-.2, .2):
            crooked(p, (x, y, -.3), (x * 1.01, y, 1.32 + .3 * (y > 0) * .4), .045, .035, (6, 4, 3)[lod], POLE, 1, g)
    tin = St('tin', srgb('#a8745a'), moss=.15)
    sheet(p, -W / 2 - .28, W / 2 + .2, -.52, 1.24, .50, 1.46, tin)
    if lod == 0:
        for x, y in ((-.9, -.1), (.2, .25), (1.0, -.2)):
            q = Part().lathe([(.0, 0), (.13, .02), (.12, .10), (.0, .15)], 6, St('masonry', (.85, .83, .8), moss=.35, smooth=30))
            p += q.turn(x * 80).move(x, y, 1.35 + y * .215)
        for x, k, nme in ((-1.35, .5, 'fern'), (1.3, .45, 'grass')):
            sprig(p, nme, (x, -.3, 0), k, turn=x * 60)
    return p


book.put('firewood', *(firewood(i) for i in range(3)))


# ------------------------------------------------------------------------------------------------ chicken basket

def hen(p, x, y, turn, c):
    q = Part()
    st = St('paint', c, smooth=70)
    q.cyl((0, -.13, .20), (0, .12, .23), .055, .085, n=7, st=st, caps='0')
    q.cyl((0, .12, .23), (0, .25, .36), .085, .02, n=6, st=st.but(tint=st.tint * .5))
    q.cyl((0, -.11, .22), (0, -.18, .36), .05, .028, n=6, st=st, caps='1')
    q.box((0, -.18, .375), (.008, .05, .03), St('paint', '#c0281c'), skip='B')
    q.cyl((0, -.20, .345), (0, -.245, .335), .012, .003, n=4, st=St('paint', '#d9a23a'))
    for s in (-1, 1):
        q.cyl((s * .03, 0, 0), (s * .03, .01, .18), .007, n=3, st=St('paint', '#c99a35'))
    p += q.turn(turn).move(x, y, 0)


def coop(lod):
    """Woven dome over two hens, with a stone on the lid so that no dog lifts it. 1.15 m across."""
    p = Part()
    prof = np.array([(.575, 0), (.57, .16), (.53, .34), (.43, .52), (.28, .64), (.17, .68)])
    if lod == 0:
        n = 20
        cane = lambda k: CANE.but(tint=CANE.tint * k)
        def strip(a, b, w, out, k):
            q = [a - w, b - w, b + w, a + w]
            p.add(q, cane(k)); p.add([v - out for v in q[::-1]], cane(k * .7))
        ribs = [np.stack([prof[:, 0] * np.cos(a), prof[:, 0] * np.sin(a), prof[:, 1]], 1) for a in np.arange(n) * 2 * np.pi / n]
        for j, rib in enumerate(ribs):
            a = j * 2 * np.pi / n
            t, o = np.array([-np.sin(a), np.cos(a), 0]) * .012, np.array([np.cos(a), np.sin(a), .3]) * .008
            for i in range(len(prof) - 1):
                strip(rib[i] + o, rib[i + 1] + o, -t, o, 1.0 - .15 * (j % 3 == 0))
        for z in (.03, .12, .21, .30, .39, .47, .56, .64):
            r = np.interp(z, prof[:, 1], prof[:, 0]) - .003
            for j in range(n):
                a, b = j * 2 * np.pi / n, (j + 1) * 2 * np.pi / n
                A, B = np.array([r * np.cos(a), r * np.sin(a), z]), np.array([r * np.cos(b), r * np.sin(b), z])
                strip(A, B, np.array([0, 0, .011]), np.array([np.cos(a), np.sin(a), 0]) * .005, .82)
        hen(p, -.12, -.08, 30, '#9a5a2c')
        hen(p, .2, .15, 200, '#3a3029')
    else:
        q = prof if lod == 1 else prof[[0, 3, 5]]
        p.lathe(q, (10, 5)[lod - 1], St('bamboo', srgb('#a9966c'), smooth=70))
    p.lathe([(.0, .67), (.22, .675), (.22, .70), (.0, .705)], (12, 8, 5)[lod], St('plank', (.8, .75, .7)))
    if lod < 2:
        s = Part().lathe([(.0, 0), (.13, .02), (.12, .10), (.0, .15)], 7 if lod == 0 else 5, St('masonry', (.85, .83, .8), moss=.3, smooth=30))
        p += s.move(.02, 0, .70)
    if lod == 0:                                         # water dish cut from bamboo
        p.cyl((-.85, -.35, .06), (-.55, -.5, .06), .05, n=8, st=CANE, caps='01')
        p.box((-.70, -.425, .085), (.10, .05, .03), St('mirror', (.25, .3, .3)))
    return p


book.put('coop', *(coop(i) for i in range(3)))


# ------------------------------------------------------------------------------------------------ clothes line

#: A plain strip of the striped cloth on the print sheet.
CREAM = (.05, .77, .95, .86)


def cloth_piece(p, x, z, w, h, color, lod, y=0.0, sway=.10):
    """Plain cloth hanging from the line; its colour is the tint on a cream strip of the print sheet."""
    cloth(p, 'stripes', (x - w / 2, y, z - h), (w, 0, 0), (0, 0, h), 2 if lod == 0 else 1, 3 if lod == 0 else 1, sway, tint=np.asarray(srgb(color)) * 1.25, pinned='top', crop=CREAM,
          bulge=(lambda a, b: .035 * np.sin(a * 9 + x * 7) * (1 - b)) if lod == 0 else None)


def clothesline(lod):
    """Bamboo between two forked poles, 4.4 m, with a family's washing."""
    p = Part()
    n = (7, 4, 3)[lod]
    g = np.random.default_rng(3)
    z = 1.85
    for s in (-1, 1):
        for t in (-1, 1):
            p.cyl((s * 2.1 + t * .05, t * .42, -.1), (s * 2.1, -t * .06, z + .16), .028, .024, n=n, st=CANE, caps='1')
        if lod == 0:
            p.cyl((s * 2.1, 0, z - .03), (s * 2.1, 0, z + .02), .05, n=7, st=St('bamboo', srgb('#4d3f29')))
    p.cyl((-2.35, 0, z + .04), (2.3, .02, z + .05), .026, .022, n=n, st=CANE, caps='01')
    for x, w, h, c, kind in ((-1.65, .46, .62, '#c8412f', 'shirt'), (-1.05, .42, .58, '#e6e0d2', 'shirt'), (-.42, .36, .86, '#2f4a78', 'trousers'), (.14, .46, .64, '#3c8a78', 'shirt'), (.95, .95, .95, '#d98a3a', 'sheet'), (1.75, .34, .82, '#26282c', 'trousers')):
        zz = z + .03
        if kind == 'shirt':
            cloth_piece(p, x, zz, w, h, c, lod)
            if lod < 2:
                for s in (-1, 1):
                    a, b = x + s * w / 2, x + s * (w / 2 + .20)
                    q = [(a, .01, zz - .24), (b, .01, zz - .36), (b + s * .02, .01, zz - .20), (a, .01, zz)]
                    q = q if s > 0 else q[::-1]
                    printed(p, 'stripes', q, tint=np.asarray(srgb(c)) * 1.15, crop=CREAM, wind=np.array([(.05, .3, 1, 0)] * 4))
        elif kind == 'trousers':
            if lod == 2:
                cloth_piece(p, x, zz, w, h, c, lod)
            else:
                cloth_piece(p, x, zz, w, h * .3, c, lod)
                for s in (-1, 1):
                    cloth_piece(p, x + s * w * .27, zz - h * .3, w * .44, h * .7, c, lod, y=.01 * s)
        else:
            cloth_piece(p, x, zz, w, h, c, lod, sway=.16)
            if lod == 0:
                printed(p, 'stripes', [(x - w / 2, -.012, zz - .30), (x + w / 2, -.012, zz - .30), (x + w / 2, -.012, zz - .16), (x - w / 2, -.012, zz - .16)], tint=(.9, .85, .8), wind=np.array([(.02, .2, 1, 0)] * 4))
    if lod == 0:
        p.cyl((-.6, -.55, 0), (-.6, -.55, .16), .17, .22, n=12, st=St('paint', '#2f6aa8'), caps='0')
        p.cyl((-.6, -.55, .16), (-.6, -.55, .02), .205, .16, n=12, st=St('paint', '#9fb4c4'))
    return p


book.put('clothesline', *(clothesline(i) for i in range(3)))
book.save()
