"""
What is left of the rack railway: five piers without girders, the west abutment, the mouth of tunnel no. 2, the station at the foot.
  blender/environments/landmarks/build.sh places/ngoanmuc/railway.py
Piers: X across the line, Y along it, z = 0 at the foot of the document; they reach 4.5 m into the ground. The tunnel faces -Y, z = 0 is the bed of the line.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from line import *  # noqa: E402,F403

book = Book('railway', place='ngoanmuc')
#: How far below its foot height each pier goes down: the ravine is deeper than the heights of the document (measured in the baked land).
BASES = {1: -4.5, 2: -10.0, 3: -20.0, 4: -28.0, 5: -4.5}
STRAW = (.92, .78, .48)
SHRUB = (.60, .58, .40)


def stone_tone(p, seed, h, keep=('rubble',)):
    """Sun-bleached above, soot of the engines and rain below the ledges, a darker damp foot, iron in long runs."""
    def tone(q):
        u = q[:, 0] + q[:, 1] * .8
        col = fbm(np.stack([u, u * 0 + seed, q[:, 2] * .08], 1), 1.3, seed, 3)
        run = ramp(.50, .76, col) * ramp(h * .25, h - 1.2, q[:, 2])
        big = fbm(q, 4.5, seed + 5)
        foot = ramp(3.0, -.5, q[:, 2])
        k = 1.0 + .26 * (big - .5) - .40 * run - .24 * foot
        iron = ramp(.66, .84, fbm(np.stack([u * 1.3, u * 0 + 7, q[:, 2] * .07], 1), 1.6, seed + 9, 2)) * .22
        return np.stack([k * (1 + .05 * iron), k * (1 - .5 * iron), k * (1 - 1.1 * iron)], 1)
    for f in p.f:
        if f.surf in keep:
            f.tint = f.tint * tone(f.p)
    return p


def face_grid(p, w0, w1, d0, d1, z0, z1, side, nu, nv, st, rough, seed, top=None):
    """One leaning face of a pier with the unevenness of its courses. side: 0 S, 1 E, 2 N, 3 W. top(u) -> height of a broken edge, u in -1..1."""
    nx, ny = ((0, -1), (1, 0), (0, 1), (-1, 0))[side]
    tx, ty = -ny, nx
    rows = []
    for i in range(nv + 1):
        t = i / nv
        row = []
        for j in range(nu + 1):
            u = 2 * j / nu - 1
            zt = z1 if top is None else top(u)
            z = z0 + (zt - z0) * t
            k = (z - z0) / (z1 - z0)
            w, d = w0 + (w1 - w0) * k, d0 + (d1 - d0) * k
            half, out = (w / 2, d / 2) if side % 2 == 0 else (d / 2, w / 2)
            row.append((tx * u * half + nx * out, ty * u * half + ny * out, z))
        rows.append(row)
    q = np.array(rows)
    if rough:
        n = np.array([nx, ny, 0.])
        inner = np.ones(q.shape[:2]); inner[:, 0] = inner[:, -1] = 0
        q = q + n * ((fbm(q.reshape(-1, 3), 1.5, seed, 3).reshape(q.shape[:2]) - .5) * rough * inner)[..., None]
    p.grid(q, st)


def pier(k, h, lod, broken=None):
    """Pier of squared rubble, 4.6 x 2.4 m on top, tapering 1:24. broken = height at which the ragged part begins."""
    p = Part()
    BASE = BASES[k]
    st = RUBBLE.but(off=(k * 1.3, k * .7))
    size = lambda z: (4.6 + (h - z) / 12, 2.4 + (h - z) / 12)
    (w0, d0), (w1, d1) = size(BASE), size(h)
    top = None
    if broken:
        def edge(side):
            def f(u):
                a = np.array([[u * 2.3 + side * 3.1, side * 1.7 + u, 0.]])
                return float(broken + 2.6 * (fbm(a, 1.1, 40 + k, 3)[0] - .45) + (1.5 * u if side in (0,) else -1.5 * u if side == 2 else (1.4 if side == 1 else -1.4)))
            return f
        top = edge
    nv = max(3, int((h - BASE - 4) / (1.5 if lod == 0 else 4.0)))
    for s in range(4):
        long = s % 2 == 0
        nu = ((7 if long else 4), (3 if long else 2), 1)[lod] if broken or lod < 2 else 1
        face_grid(p, w0, w1, d0, d1, BASE, h, s, nu, nv if lod < 2 else 1, st, (.16, .10, 0)[lod], 11 * k + s, top(s) if top else None)
    # Dressed corners: long and short in turn, standing a few centimetres proud.
    if lod < 2:
        r = np.random.default_rng(k)
        step = .56 if lod == 0 else 1.68
        z = BASE + 3.2
        i = 0
        lim = broken - 1.1 if broken else h - 1.05
        while z < lim:
            hh = step * r.uniform(.9, 1.08) if lod == 0 else step
            w, d = size(z + hh / 2)
            for sx in (-1, 1):
                for sy in (-1, 1):
                    a, b = (.92, .52) if (i + (sx * sy > 0)) % 2 else (.52, .86)
                    a, b = a * r.uniform(.9, 1.1), b * r.uniform(.9, 1.1)
                    o = .045 + r.uniform(0, .025)
                    c = (sx * (w / 2 + o - a / 2), sy * (d / 2 + o - b / 2), z + .012)
                    tone = r.uniform(.80, 1.08)
                    p.box(c, (a, b, hh - .024 if lod == 0 else hh), CUT.but(tint=CUT.tint * tone, off=(r.uniform(0, 3), r.uniform(0, 3))), skip='TB' + ('E' if sx < 0 else 'W') + ('N' if sy < 0 else 'S') if lod else ('E' if sx < 0 else 'W') + ('N' if sy < 0 else 'S'))
            z += hh
            i += 1
    if broken:
        # Rough core that shows where the courses have gone.
        w, d = size(broken)
        n = 6 if lod == 0 else 3
        xs, ys = np.linspace(-1, 1, n + 1), np.linspace(-1, 1, max(2, n // 2) + 1)
        g = np.zeros((len(ys), len(xs), 3))
        for a, v in enumerate(ys):
            for b, u in enumerate(xs):
                sides = [(edge_h, wt) for edge_h, wt in ((top(0)(u), (1 - v) / 2), (top(2)(-u), (1 + v) / 2), (top(1)(v), (1 + u) / 2), (top(3)(-v), (1 - u) / 2))]
                ring = max(abs(u), abs(v)) > .99
                z = (top(0)(u) if v < -.99 else top(2)(-u) if v > .99 else top(1)(v) if u > .99 else top(3)(-v)) if ring else sum(e * t for e, t in sides) / 2 - .2 + .9 * (fbm(np.array([[u * 2, v * 2, k]]), .8, 5)[0] - .4)
                ww, dd = size(z)
                g[a, b] = (u * ww / 2, v * dd / 2, z)
        p.grid(g, RUBBLE.but(tint=RUBBLE.tint * .86, scale=.6))
        if lod == 0:
            r = np.random.default_rng(9)
            for i in range(16):                                         # loose stones on the edge
                u, v = r.uniform(-1, 1), r.choice([-1, 1]) * r.uniform(.6, 1)
                z = (top(0)(u) if v < 0 else top(2)(-u)) - .16
                q = Part(); q.box((0, 0, 0), tuple(r.uniform(.3, .75, 3) * (1, .8, .6)), CUT.but(tint=CUT.tint * r.uniform(.7, 1.05)), skip='B')
                q.turn(r.uniform(0, 90)).tilt('x', r.uniform(-16, 16)).move(u * w * .44, v * d * .42, z)
                p += q
    else:
        # String course a metre below the top, a plain frieze, the cap with two empty beds for the girders.
        w, d = size(h - 1)
        p.box((0, 0, h - 1.05), (w + .44, d + .44, .30), CUT, skip='')
        if lod < 2:
            p.frustum((0, 0, h - 1.22), (w + .10, d + .10), (w + .40, d + .40), .17, CUT.but(tint=CUT.tint * .84), skip='TB')
            p.box((0, 0, h - .75), (w + .12, d + .12, .47), CUT.but(tint=CUT.tint * .96), skip='TB')
        p.box((0, 0, h - .30), (w + .34, d + .34, .30), CUT.but(tint=CUT.tint * 1.06), top=RUBBLE.but(tint=RUBBLE.tint * .82))
        if lod < 2:
            for x in (-1.35, 1.35):
                p.box((x, 0, h), (.95, 1.3, .22), CUT.but(tint=CUT.tint * .92), skip='B')
                if lod == 0:
                    p.box((x, 0, h + .22), (.62, .82, .05), RUSTY, skip='B')
                    for a in (-.24, .24):
                        for b in (-.32, .32):
                            p.cyl((x + a, b, h + .2), (x + a * 1.1, b, h + .46), .022, n=5, st=RUSTY, caps='1')
    stone_tone(p, 3 + k, broken or h)
    # Dry grass in the joints of the top, one bush.
    if lod < 2:
        r = np.random.default_rng(20 + k)
        w, d = size(broken or h)
        n = 9 if lod == 0 else 4
        for i in range(n):
            u, v = r.uniform(-1, 1), r.uniform(-1, 1)
            z = h if not broken else (top(0)(u) * (1 - v) / 2 + top(2)(-u) * (1 + v) / 2) - .25
            sprig(p, 'grass', (u * w * .46, v * d * .44, z), r.uniform(.5, .95), r.uniform(0, 180), r.uniform(-14, 14), 2, .03, STRAW)
        u = (-.6, .5, -.3, .4, .62)[k - 1]
        sprig(p, 'shrub', (u * w * .4, .3, (h if not broken else broken - .6) - .05), 1.5 + .2 * k % .7, 30 * k, 4, 3 if lod == 0 else 2, .03, SHRUB)
        if lod == 0:
            for i in range(5):                                           # tufts that hang on to the ledge and the joints
                s = r.choice([-1, 1])
                zz = h - 1.0 + .25 if not broken and i < 3 else r.uniform(2, (broken or h) - 2)
                ww, dd = size(zz)
                sprig(p, 'grass', (r.uniform(-1, 1) * ww * .45, s * (dd / 2 + .08), zz - .1), r.uniform(.35, .6), r.uniform(-20, 20), -s * 18, 1, .03, STRAW)
    return p


for k, (h, broken) in enumerate(((15.2, None), (19.2, None), (25.1, None), (18.1, 11.4), (9.0, None)), 1):
    book.put(f'pier_{k}', *(pier(k, h, i, broken) for i in range(3)), ground={3: -9.5, 4: -13.0}.get(k, 0.0), reach=2.2, rays=28)


def wall(p, a, b, z0a, z0b, z1a, z1b, lean, st, seed, lod, thick=.7, cap=True):
    """Leaning retaining wall from a to b (x, y); its outside lies to the right hand of the direction; lean in metres per metre of height."""
    a, b = np.array([*a, 0.]), np.array([*b, 0.])
    t = (b - a) / np.linalg.norm(b - a)
    n = np.array([t[1], -t[0], 0.])
    l = np.linalg.norm(b - a)
    nu, nv = (max(2, int(l / 1.4)), 5) if lod == 0 else (1, 1)
    q = np.zeros((nv + 1, nu + 1, 3))
    for i in range(nv + 1):
        for j in range(nu + 1):
            u, v = j / nu, i / nv
            top, low = z1a + (z1b - z1a) * u, z0a + (z0b - z0a) * u
            z = low + (top - low) * v
            q[i, j] = a + (b - a) * u + n * (top - z) * lean + (0, 0, z)
    if lod == 0:
        q = q + n * ((fbm(q.reshape(-1, 3), 1.4, seed, 3).reshape(q.shape[:2]) - .5) * .15)[..., None]
    p.grid(q, st)
    if cap:
        up = lambda u: a + (b - a) * u + (0, 0, z1a + (z1b - z1a) * u)
        m = max(1, int(l / 1.1)) if lod == 0 else 1
        r = np.random.default_rng(seed)
        for i in range(m):
            c0, c1 = up(i / m), up((i + 1) / m)
            if lod == 0:
                c0, c1 = c0 + t * .012, c1 - t * .012
            o, hh = .10 + (r.uniform(-.02, .03) if lod == 0 else 0), .26
            low, high = [c0 + n * o, c1 + n * o, c1 - n * (thick - o), c0 - n * (thick - o)], None
            high = [c + (0, 0, hh) for c in low]
            s2 = CUT.but(tint=CUT.tint * r.uniform(.84, 1.1))
            p.add(high, s2)
            p.add([low[0], low[1], high[1], high[0]], s2)
            p.add([low[2], low[3], high[3], high[2]], s2)
            p.add([low[1], low[2], high[2], high[1]], s2); p.add([low[3], low[0], high[0], high[3]], s2)
            p.add(low[::-1], s2.but(tint=s2.tint * .6))
    return p


def abutment(lod):
    """West end: the face with its bed for the girders looks to -Y; behind it 12 m of bank between two walls that lose height; the top is earth and grass."""
    p = Part()
    w, h = 3.0, 7.0
    st = RUBBLE
    bed = h - 1.5
    # Front wall up to the bed, ballast wall behind it.
    q = Part()
    face_grid(q, 2 * w + 1.1, 2 * w, 2.2 + 1.1, 2.2, -6, bed, 0, 5 if lod == 0 else 1, 6 if lod == 0 else 1, st, .15 if lod == 0 else 0, 3)
    q.move(y=1.1)
    p += q
    p.box((0, 1.0, bed), (2 * w + .5, 2.4, .32), CUT)
    for x in (-1.35, 1.35):
        p.box((x, .7, bed + .32), (.95, 1.2, .2), CUT.but(tint=CUT.tint * .9), skip='B')
    p.box((0, 1.95, bed + .3), (2 * w, .8, h - bed - .3), st, skip='BN')
    p.box((0, 1.9, h), (2 * w + .3, 1.0, .26), CUT)
    for s in (-1, 1):
        a, b = (s * w, 0.), (s * (w + .1), 14.)
        if s < 0:
            wall(p, b, a, -3.4, -6, h - .1, h - .1, .09, st, 5, lod)
        else:
            wall(p, a, b, -6, -3.4, h - .1, h - .1, .09, st, 6, lod)
    # Earth between the walls, a little sunk, with a mound where the pine stands.
    n = (9, 4, 1)[lod]
    ys, xs = np.linspace(2.2, 14.6, n + 1), np.linspace(-w + .5, w - .5, 5 if lod == 0 else 3)
    g = np.array([[(x, y, h - .12 + .30 * fbm(np.array([[x, y, 0]]), 1.6, 4)[0] - .16) for x in xs] for y in ys])
    p.grid(g, St('earth', srgb('#b98f5e')))
    if lod == 0:
        p.cut(2, [-1.5, 1.0, 3.2], keep=lambda f: f.surf == 'rubble' and np.ptp(f.p[:, 2]) > 2)
    stone_tone(p, 31, h)
    r = np.random.default_rng(3)
    for i in range((16, 6, 0)[lod]):
        x, y = r.uniform(-w + .3, w - .3), r.uniform(1.8, 14)
        sprig(p, 'grass', (x, y, h - .1), r.uniform(.6, 1.1), r.uniform(0, 180), r.uniform(-12, 12), 2, .04, STRAW)
    return p


book.put('abutment', *(abutment(i) for i in range(3)), ground=0.0, reach=2.6, rays=28)


def tunnel(lod):
    """Mouth of tunnel no. 2: horseshoe of cut stone 4.4 m wide and 5.6 m high in a wall of rubble, its number painted above, a dark vault behind."""
    p = Part()
    n = (18, 10, 6)[lod]
    r, sp, top, w = 2.2, 3.4, 7.3, 4.9
    a = np.linspace(0, np.pi, n + 1)
    arc = [(r * math.cos(t), sp + r * math.sin(t)) for t in a]           # from the right (+X) over the crown
    out = [(-w, -2.5), (-r, -2.5)] + arc[::-1] + [(r, -2.5), (w, -2.5), (w, top), (-w, top)]
    p.poly([(x, 0, z) for x, z in out], RUBBLE)
    m = n if lod else 15
    b = np.linspace(0, np.pi, m + 1)
    ring = .62
    rnd = np.random.default_rng(2)
    for i in range(m):
        t0, t1 = b[i] + (.006 if lod == 0 else 0), b[i + 1] - (.006 if lod == 0 else 0)
        o = -.10 - (rnd.uniform(0, .035) if lod == 0 else 0)
        kk = ring * (1.25 if lod == 0 and i == m // 2 else 1.06 if i % 2 else .96)
        c = lambda t, q, y: (q * math.cos(t), y, sp + q * math.sin(t))
        st = CUT.but(tint=CUT.tint * rnd.uniform(.82, 1.1), off=(rnd.uniform(0, 3), rnd.uniform(0, 3)))
        for q in ([c(t1, r, o), c(t0, r, o), c(t0, r + kk, o), c(t1, r + kk, o)], [c(t0, r + kk, o), c(t0, r + kk, 0), c(t1, r + kk, 0), c(t1, r + kk, o)], [c(t1, r, .5), c(t0, r, .5), c(t0, r, o), c(t1, r, o)],
                  [c(t0, r, o), c(t0, r, 0), c(t0, r + kk, 0), c(t0, r + kk, o)], [c(t1, r + kk, o), c(t1, r + kk, 0), c(t1, r, 0), c(t1, r, o)]):
            q = np.array(q)
            mid = np.array([0, .2, sp]) if False else np.array(c((t0 + t1) / 2, r + kk / 2, .1))
            p.add(q if newell(q) @ (q.mean(0) - mid) > 0 else q[::-1], st)
    z, i = -.6, 0
    while z < sp - .02:                                                   # jambs
        hh = min(.56, sp - z)
        for s in (-1, 1):
            ln = .74 if (i + (s > 0)) % 2 else .52
            p.box((s * (r + ln / 2 - .02), .1, z + .01), (ln, .44 + rnd.uniform(0, .05), hh - .02), CUT.but(tint=CUT.tint * rnd.uniform(.8, 1.08)), skip='N')
        z += hh; i += 1
    p.box((0, -.02, top - .30), (2 * w + .1, .42, .30), CUT, skip='N')
    p.box((0, .30, top), (2 * w + .5, 1.25, .34), CUT.but(tint=CUT.tint * 1.04))
    # Panel with the name.
    zp = sp + r + .93
    p.box((0, -.03, zp - .05), (2.9, .16, .92), CUT.but(tint=CUT.tint * 1.12), skip='N')
    printed(p, 'tunnel', [(-1.32, -.125, zp), (1.32, -.125, zp), (1.32, -.125, zp + .82), (-1.32, -.125, zp + .82)])
    # Vault, blackened by the engines; ends in the dark.
    pro = [(r, -2.5)] + arc + [(-r, -2.5)]
    ys, ton = (.3, 1.5, 3.2, 6.2), (.42, .17, .05, .008)
    for i in range(len(pro) - 1):
        for j in range(3):
            q = [(pro[i][0], ys[j], pro[i][1]), (pro[i][0], ys[j + 1], pro[i][1]), (pro[i + 1][0], ys[j + 1], pro[i + 1][1]), (pro[i + 1][0], ys[j], pro[i + 1][1])]
            t = [np.ones(3) * ton[j], np.ones(3) * ton[j + 1], np.ones(3) * ton[j + 1], np.ones(3) * ton[j]]
            f = np.array(q)
            ok = newell(f) @ (np.array([0, f[:, 1].mean(), 2.0]) - f.mean(0)) > 0
            p.add(q if ok else q[::-1], St('rubble', smooth=40), tint=np.array(t if ok else t[::-1]))
    p.add([(-r, 6.2, -2.5), (r, 6.2, -2.5), (r, 6.2, 6), (-r, 6.2, 6)], St('concrete', (.003, .003, .003)))
    for y0, y1, k in ((-.2, 1.5, .6), (1.5, 3.2, .2), (3.2, 6.2, .03)):
        p.add([(-r, y0, .0), (r, y0, .0), (r, y1, .0), (-r, y1, .0)], St('earth', np.array([.62, .46, .30]) * k))
    # Wing walls fall away to both sides along the cutting.
    for s in (-1, 1):
        for k in range(2):
            x0, y0, x1, y1 = s * (w - .05 + k * 1.1), -.02 - k * 3.2, s * (w + 1.05 + k * 1.1), -.02 - (k + 1) * 3.2
            z0, z1 = top - .5 - k * 2.0, top - 1.6 - k * 2.0
            if s > 0:
                wall(p, (x1, y1), (x0, y0), -2.5, -2.5, z1, z0, .05, RUBBLE, 8 + k, lod)
            else:
                wall(p, (x0, y0), (x1, y1), -2.5, -2.5, z0, z1, .05, RUBBLE, 18 + k, lod)
    if lod == 0:
        p.cut(0, [-3.6, -2.8, 2.8, 3.6], keep=lambda f: f.surf == 'rubble' and np.ptp(f.p[:, 0]) > 1).cut(2, [.4, 3.4, 5.9], keep=lambda f: f.surf == 'rubble' and np.ptp(f.p[:, 2]) > 1)
    front = Part(); front.f = [f for f in p.f if f.p[:, 1].mean() < .4 and f.wind is None]
    stone_tone(front, 21, top)
    front.shade(lambda q: 1 - .42 * ramp(1.4, .2, np.abs(np.hypot(q[:, 0], np.maximum(q[:, 2] - sp, 0)) - r)) * ramp(sp - .5, sp + 1.6, q[:, 2]) * (q[:, 1] < .2))     # soot over the crown
    if lod < 2:
        g = np.random.default_rng(6)
        for x in g.uniform(-w, w, 9 if lod == 0 else 4):
            sprig(p, 'grass', (x, .4 + g.uniform(-.3, .4), top + .3), g.uniform(.5, 1.0), g.uniform(0, 180), g.uniform(-14, 14), 2, .04, STRAW)
        sprig(p, 'shrub', (2.9, .5, top + .28), 1.7, 20, 8, 3, .03, SHRUB)
        for x, z, l in ((-2.2, top + .1, 1.8), (1.2, top + .05, 1.2)):
            sprig(p, 'vine', (x, -.28, z), l, 0, 0, 1, .05, (.50, .44, .30), hang=True)
    return p


book.put('tunnel', *(tunnel(i) for i in range(3)), ground=0.0, reach=2.6, rays=30)


# ------------------------------------------------------------------------------------------------ station at the foot

OCHRE = St('brick+plaster', srgb('#dcae66', 1.0), mix=.30)


def station(lod):
    """Sông Pha, 26 x 9 m: ochre plaster flaking off the brick, half the steep roof fallen in, the east gable broken, trees of the yard look out of the windows."""
    p = Part()
    L2, D2, H, F = 13.0, 4.5, 4.6, .55
    p.box((0, -.6, -2.0), (2 * L2 + 1.0, 2 * D2 + 3.6, 2.0 + F), RUBBLE, skip='B', top=St('oldcrete', (1.0, .94, .84)))
    st = OCHRE
    inner = OCHRE.but(tint=OCHRE.tint * np.array([.62, .58, .52]), mix=.55)
    t = .42
    front = [(-11.6, -10.3, F + .02, F + 2.9), (-8.6, -7.3, F + .95, F + 2.9), (-5.8, -4.3, F + .02, F + 2.9), (-2.4, -1.1, F + .95, F + 2.9), (.6, 2.4, F + .02, F + 3.1), (4.4, 5.7, F + .95, F + 2.9), (7.4, 8.7, F + .02, F + 2.9), (10.2, 11.5, F + .95, F + 2.9)]
    ragged = lambda x: H - (1.7 * ramp(5.5, 12.5, x) * (.55 + .9 * fbm(np.array([[x, 0, 0]]), 1.3, 3)[0]))
    def run(y, s, holes, broken):
        """Front or back wall with real thickness; from x = 5 on the crown has gone."""
        xs = sorted({-L2, L2, *[v for h in holes for v in h[:2]], *(np.linspace(4, L2, 9) if lod == 0 else (4, 8.5, L2) if lod == 1 else (4, L2))})
        for a, b in zip(xs[:-1], xs[1:]):
            ha, hb = (float(ragged(a)), float(ragged(b))) if broken else (H, H)
            if lod == 0 and broken and a > 5:
                hb = ha + (hb - ha) * .35                                 # courses break off in steps
            gap = next((h for h in holes if h[0] <= a + 1e-6 and h[1] >= b - 1e-6), None)
            for yy, sg, m in ((y, s, st), (y - s * t, -s, inner)):
                def q(z0, za, zb):
                    f = [(a, yy, z0), (b, yy, z0), (b, yy, zb), (a, yy, za)]
                    p.add(f if sg < 0 else f[::-1], m)
                if gap:
                    if gap[2] > F + .1:
                        q(F, gap[2], gap[2])
                    q(gap[3], ha, hb)
                else:
                    q(F, ha, hb)
            p.add([(a, y, ha), (b, y, hb), (b, y - s * t, hb), (a, y - s * t, ha)][:: 1 if s < 0 else -1], St('brick', (.95, .8, .7)))
        for h in holes if lod < 2 else ():
            for x, sg in ((h[0], 1), (h[1], -1)):
                f = [(x, y, h[2]), (x, y - s * t, h[2]), (x, y - s * t, h[3]), (x, y, h[3])]
                f = np.array(f)
                p.add(f if newell(f)[0] * sg > 0 else f[::-1], inner)
            for z, sg in ((h[2], 1), (h[3], -1)):
                f = np.array([(h[0], y, z), (h[1], y, z), (h[1], y - s * t, z), (h[0], y - s * t, z)])
                p.add(f if newell(f)[2] * sg > 0 else f[::-1], inner)
            if lod == 0:                                                  # surrounds of lighter plaster, sills
                y1 = y + s * .05
                fr = St('render', srgb('#e6d3ac'))
                for x0, x1, z0, z1 in ((h[0] - .2, h[0], h[2], h[3] + .22), (h[1], h[1] + .2, h[2], h[3] + .22), (h[0], h[1], h[3], h[3] + .22)):
                    p.box(((x0 + x1) / 2, (y + y1) / 2, z0), (x1 - x0, .06, z1 - z0), fr, skip='N' if s < 0 else 'S')
                if h[2] > F + .1:
                    p.box(((h[0] + h[1]) / 2, y + s * .08, h[2] - .12), (h[1] - h[0] + .5, .3, .12), fr)
        # Plinth and cornice.
        p.box((-.0, y + s * .05, F), (2 * L2, .14, .55), St('render', srgb('#a2794a')), skip='B' + ('N' if s < 0 else 'S'))
        p.box((-4.2, y + s * .10, H - .22), (17.6, .30, .24), St('render', srgb('#e6d3ac')), skip='N' if s < 0 else 'S')
    run(-D2, -1, front, True)
    run(D2, 1, [(-9.6, -8.3, F + .95, F + 2.9), (-3.6, -2.3, F + .95, F + 2.9), (2.2, 3.5, F + .95, F + 2.9), (8.2, 9.5, F + .95, F + 2.9)], True)
    rise = 4.3
    for x, s, whole in ((-L2, -1, True), (L2, 1, False)):
        top = [(D2, H), (0, H + rise), (-D2, H)] if whole else [(D2, H - 1.6), (3.0, H - .6), (1.8, H + .5), (.5, H + 1.4), (-.4, H + .9), (-1.6, H + .3), (-2.7, H - .9), (-D2, H - 1.8)]
        for xx, sg, m in ((x, s, st), (x - s * t, -s, inner)):
            f = np.array([(xx, -D2, F), (xx, D2, F)] + [(xx, y, z) for y, z in top])
            hole = [] if lod == 2 else [np.array([(xx, -.6, F + 1.1), (xx, .6, F + 1.1), (xx, .6, F + 3.0), (xx, -.6, F + 3.0)])]
            if newell(f)[0] * sg < 0:
                f = f[::-1]; hole = [h[::-1] for h in hole]
            p.poly(f, m, holes=[h[::-1] for h in hole])
        for (ya, za), (yb, zb) in zip(top[:-1], top[1:]):
            f = np.array([(x, ya, za), (x, yb, zb), (x - s * t, yb, zb), (x - s * t, ya, za)])
            p.add(f if newell(f)[2] > 0 else f[::-1], St('brick', (.95, .8, .7)))
    # Two cross walls inside.
    for x in (-5.0, 3.2):
        for sg in (-1, 1):
            f = np.array([(x + sg * .15, -D2 + t, F), (x + sg * .15, D2 - t, F), (x + sg * .15, D2 - t, H - .2), (x + sg * .15, -D2 + t, H - .2 - (1.2 if x > 0 else 0))])
            p.add(f if newell(f)[0] * sg > 0 else f[::-1], inner)
        p.add([(x - .15, -D2, H - .2), (x + .15, -D2, H - .2), (x + .15, D2, H - .2), (x - .15, D2, H - .2)], St('brick', (.95, .8, .7)))
    # Roof: whole over the western half, then laths and rafters, then nothing.
    k = rise / D2
    tile = St('tile', srgb('#c78468'), moss=.0, smooth=30)
    rows = 1 if lod == 2 else 2 if lod == 1 else 5
    for s in (-1, 1):
        edge = 1.8 if s < 0 else .2
        xs = np.linspace(-L2 - .7, edge, (10, 4, 1)[lod] + 1)
        for a, b in zip(xs[:-1], xs[1:]):
            lim = lambda x: 1.0 if x < edge - 2.2 else None
            for i in range(rows):
                v0, v1 = i / rows, (i + 1) / rows
                if lod == 0 and b > edge - 2.5 and fbm(np.array([[b, v0 * 5, s]]), .9, 6)[0] > .52:
                    continue                                              # tiles have slid off
                def c(x, v):
                    y = (D2 + .75) * (1 - v)
                    sag = .16 * math.sin(math.pi * min(1, max(0, (x + L2) / (L2 + 2)))) if lod == 0 else 0
                    return (x, s * y, H + rise - k * y + .12 - sag)
                f = [c(a, v0), c(b, v0), c(b, v1), c(a, v1)]
                f = f if s < 0 else f[::-1]
                p.add(f, tile)
                g = [(x, y, z - .07) for x, y, z in f][::-1]
                p.add(g, St('wood', (.20, .15, .11)))
    if lod < 2:
        wood = St('wood', srgb('#6a5644'))
        for x in np.arange(-1.6, 9.5, 1.35 if lod == 0 else 2.7):
            for s in (-1, 1):
                if x > 5 and s > 0 or x > 7.5:
                    continue
                reach = 1.0 if x < 4 else .55
                bar(p, (x, s * (D2 + .6), H - k * .6), (x, s * (D2 + .6) * (1 - reach), H + rise * reach - k * .6 * (1 - reach)), .14, wood, flat=lod > 0)
        bar(p, (-3, 0, H + rise - .08), (4.2, 0, H + rise - .16), .16, wood, flat=lod > 0)
        for v in (.25, .5, .75) if lod == 0 else (.5,):
            for s in (-1, 1):
                y = (D2 + .75) * (1 - v)
                bar(p, (.0, s * y, H + rise - k * y + .05), (3.6 if s < 0 else 2.2, s * y, H + rise - k * y - .02), .06, wood, flat=lod > 0)
        p.box((-9.4, .4, H + rise * .62), (.9, .9, 2.6), St('brick', (1, .86, .76)), skip='B')
        p.box((-9.4, .4, H + rise * .62 + 2.6), (1.15, 1.15, .22), St('brick', (.9, .78, .7)))
        # Name of the station in the plaster of the front and on the gable.
        printed(p, 'station', [(-3.9, -D2 - .13, 3.62), (.4, -D2 - .13, 3.62), (.4, -D2 - .13, 4.32), (-3.9, -D2 - .13, 4.32)])
    if lod == 0:
        r = np.random.default_rng(4)
        for i in range(36):                                               # rubble of the fallen part
            x, y = r.uniform(4.6, 12), r.uniform(-3.6, 3.6)
            q = Part(); q.box((0, 0, 0), tuple(r.uniform(.25, .8, 3) * (1, .7, .5)), St('brick', np.array([.95, .8, .7]) * r.uniform(.7, 1.1)), skip='B')
            p += q.turn(r.uniform(0, 180)).tilt('y', r.uniform(-20, 20)).move(x, y, F + r.uniform(-.05, .35) * (1 - abs(y) / 5))
        for i in range(12):
            sprig(p, 'grass', (r.uniform(3.5, 12.4), r.uniform(-3.8, 3.8), F), r.uniform(.7, 1.3), r.uniform(0, 180), 0, 2, .04, STRAW)
        sprig(p, 'shrub', (8.4, 1.2, F + .2), 3.4, 10, 0, 3, .03, SHRUB)
        sprig(p, 'shrub', (-6.4, -6.0, F - .1), 1.3, 40, 0, 3, .03, SHRUB)
        for x in np.arange(-13, 13, 1.7):
            sprig(p, 'grass', (x + r.uniform(-.5, .5), -6.7 + r.uniform(-.2, .1), -.05), r.uniform(.6, 1.1), r.uniform(0, 180), 0, 2, .04, STRAW)
    elif lod == 1:
        sprig(p, 'shrub', (8.4, 1.2, F + .2), 3.4, 10, 0, 2, .03, SHRUB)
    p.shade(lambda q: 1 - .22 * ramp(2.4, .3, q[:, 2]) - .26 * ramp(.5, .75, fbm(np.stack([q[:, 0], q[:, 1] * .6, q[:, 2] * .12], 1), 1.2, 8, 3)) * ramp(1.5, 4.4, q[:, 2]))
    return p


book.put('station', *(station(i) for i in range(3)), ground=0.0, reach=3.0, rays=30)


def tower_foot(lod):
    """Stone foot of the water tower, 5 x 5 x 6 m, with an arched door; of the tank only the iron ring is left."""
    p = Part()
    h, w = 6.0, 5.0
    st = RUBBLE.but(off=(1.1, .3))
    for s in range(4):
        face_grid(p, w + .5, w, w + .5, w, -2.0, h, s, 4 if lod == 0 else 1, 5 if lod == 0 else 1, st, .14 if lod == 0 else 0, 60 + s)
    if lod < 2:
        r = np.random.default_rng(12)
        z, i = -.6, 0
        while z < h - .6:
            hh = .55 if lod == 0 else 1.1
            for sx in (-1, 1):
                for sy in (-1, 1):
                    a, b = (.9, .5) if (i + (sx * sy > 0)) % 2 else (.5, .9)
                    ww = w + .5 * (h - z) / 8 + .1
                    p.box((sx * (ww / 2 - a / 2), sy * (ww / 2 - b / 2), z), (a, b, hh - .02), CUT.but(tint=CUT.tint * r.uniform(.8, 1.08)), skip=('E' if sx < 0 else 'W') + ('N' if sy < 0 else 'S'))
            z += hh; i += 1
        p.add([(-.6, -w / 2 - .26, -.2), (.6, -w / 2 - .26, -.2), (.6, -w / 2 - .22, 1.9), (-.6, -w / 2 - .22, 1.9)], St('concrete', (.02, .018, .015)))
        p.box((0, -w / 2 - .18, 1.9), (1.8, .36, .4), CUT)
        for t in np.linspace(0, 2 * np.pi, 13 if lod == 0 else 7)[:-1]:
            t1 = t + 2 * np.pi / (12 if lod == 0 else 6)
            bar(p, (2.0 * math.cos(t), 2.0 * math.sin(t), h + .5), (2.0 * math.cos(t1), 2.0 * math.sin(t1), h + .5), .16, RUSTY, flat=lod > 0)
    p.box((0, 0, h - .3), (w + .45, w + .45, .5), CUT, top=RUBBLE.but(tint=RUBBLE.tint * .7))
    stone_tone(p, 41, h)
    if lod < 2:
        r = np.random.default_rng(5)
        for i in range(7):
            sprig(p, 'grass', (r.uniform(-2.2, 2.2), r.uniform(-2.2, 2.2), h + .15), r.uniform(.5, 1.0), r.uniform(0, 180), 0, 2, .04, STRAW)
        sprig(p, 'shrub', (1.2, .8, h + .1), 1.9, 10, 0, 2, .03, SHRUB)
    return p


book.put('tower_foot', *(tower_foot(i) for i in range(3)), ground=0.0, reach=2.0, rays=28)
book.save()
