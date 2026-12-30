"""
The two pipes of the power station and all that carries them.
  blender/environments/landmarks/build.sh places/ngoanmuc/pipes.py
Pieces of the pipe lie along Y in the slope of the pipe: +Y uphill, Z away from the ground, the axis of the pipe at x = z = 0. src/tracks/ngoanmuc/penstocks.ts
sets them along the line. What stands upright (blocks, piers, trestles, stairs) has Z up as usual; -Y looks downhill, -X west.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from line import *  # noqa: E402,F403

book = Book('pipes', place='ngoanmuc')
BAY = 12.0


def shell(p, y0, y1, r0, r1, n, st, mix=None, tint=None, along=0.0, flat=False):
    """A stretch of pipe wall. The picture of a plate runs from the crown to the underside on both flanks."""
    an = np.linspace(-np.pi, np.pi, n + 1)                           # 0 = crown, positive = east
    v = 3.0 * (.965 - .93 * np.abs(an) / np.pi)
    for j in range(n):
        a, b = an[j], an[j + 1]
        q = np.array([(r0 * math.sin(a), y0, r0 * math.cos(a)), (r0 * math.sin(b), y0, r0 * math.cos(b)), (r1 * math.sin(b), y1, r1 * math.cos(b)), (r1 * math.sin(a), y1, r1 * math.cos(a))])
        uv = np.array([(along + y0, v[j]), (along + y0, v[j + 1]), (along + y1, v[j + 1]), (along + y1, v[j])])
        if flat:
            uv = None
        p.add(q[::-1], st, uv=None if uv is None else uv[::-1], mix=None if mix is None else mix(q)[::-1], tint=None if tint is None else tint(q)[::-1])
    return p


def disc(p, y, r0, r1, n, st, up):
    """Flat ring, face towards +Y (up) or -Y."""
    an = np.linspace(-np.pi, np.pi, n + 1)
    for a, b in zip(an[:-1], an[1:]):
        q = [(r0 * math.sin(a), y, r0 * math.cos(a)), (r1 * math.sin(a), y, r1 * math.cos(a)), (r1 * math.sin(b), y, r1 * math.cos(b)), (r0 * math.sin(b), y, r0 * math.cos(b))]
        p.add(q[::-1] if up else q, st)


def collar(p, y0, y1, r0, r1, n, st):
    """A ring of rectangular section round the pipe."""
    shell(p, y0, y1, r1, r1, n, st, flat=True)
    disc(p, y0, r0, r1, n, st, False)
    disc(p, y1, r0, r1, n, st, True)


def weather(q):
    """Dust on the crown, soot and shade below."""
    c = q[:, 2] / (np.hypot(q[:, 0], q[:, 2]) + 1e-9)
    crown = ramp(.55, 1, c)[:, None]
    under = ramp(-.1, -1, c)[:, None]
    return (1 - crown * np.array([[.02, .05, .10]])) * (1 - under * np.array([[.05, .07, .08]]))


def pipe(lod, seed):
    """One bay of 12 m: four plates; a pair of bolted flanges at the lower end."""
    p = Part()
    n = SIDES[lod]
    worn = {1: .03, 2: .10, 3: .19, 4: .06}[seed]
    def mix(q):
        c = q[:, 2] / (np.hypot(q[:, 0], q[:, 2]) + 1e-9)
        s = np.where(q[:, 0] >= 0, 0, 40)
        f = fbm(np.stack([q[:, 1], s, c * 1.2], 1), 3.4, seed * 7, 3)
        return np.clip(worn + (f - .5) * .36 + {3: .15}.get(seed, .04) * ramp(1.0, .1, q[:, 1]) + .10 * ramp(.1, -.9, c), 0, .92)
    ys = {0: np.linspace(0, BAY, 9), 1: np.linspace(0, BAY, 3), 2: (0, BAY)}[lod]
    for a, b in zip(ys[:-1], ys[1:]):
        shell(p, a, b, R, R, n, SKIN, mix, weather, along=seed * 0.0)
    fl = SKIN.but(mix=.42, tint=np.array([.95, .93, .89]))
    if lod == 0:
        collar(p, .02, .07, R, R + .15, n, fl)
        collar(p, .10, .15, R, R + .15, n, fl)
        for i in range(20):
            a = (i + .5) * 2 * np.pi / 20
            c = np.array([math.sin(a), 0, math.cos(a)]) * (R + .085)
            t = np.array([math.cos(a), 0, -math.sin(a)]) * .026
            d = np.array([math.sin(a), 0, math.cos(a)]) * .026
            y0, y1 = np.array([0, -.035, 0]), np.array([0, .205, 0])
            k = [c + t, c + d, c - t, c - d]
            for u, w in zip(k, k[1:] + k[:1]):
                p.add([u + y0, w + y0, w + y1, u + y1], RUSTY)
            p.add([q + y0 for q in k][::-1], RUSTY)
            p.add([q + y1 for q in k], RUSTY)
    elif lod == 1:
        collar(p, .02, .15, R, R + .14, n, fl)
    return p


for s in (1, 2, 3, 4):
    book.put(f'pipe_{"abcd"[s - 1]}', *(pipe(i, s) for i in range(3)), ground=-1.9, reach=2.6, rays=40)


def sleeve(lod):
    """Expansion joint below an anchor block: the upper pipe slides in a wider sleeve; gland ring, tie bolts, grease."""
    p = Part()
    n = SIDES[lod]
    st = SKIN.but(tint=np.array([.97, .95, .91]), mix=.22)
    if lod == 2:
        collar(p, -.8, .8, R, R + .13, n, st)
        return p
    shell(p, -.95, .55, R + .10, R + .10, n, st, tint=weather)
    disc(p, -.95, R, R + .10, n, st, False)
    for y0, y1, r in ((-.95, -.86, .22), (-.10, -.02, .19), (.47, .56, .26), (.66, .76, .26)):
        collar(p, y0, y1, R, R + r, n, st.but(mix=.40))
    shell(p, .76, .92, R + .07, R + .02, n, IRON, flat=True)
    if lod == 0:
        for i in range(16):
            a = (i + .5) * 2 * np.pi / 16
            c = np.array([math.sin(a), 0, math.cos(a)]) * (R + .19)
            p.cyl(c + (0, .36, 0), c + (0, .90, 0), .022, n=4, st=RUSTY, caps='01')
        for s in (-1, 1):                                             # lugs with the long safety rods
            c = np.array([s * (R + .27), 0, 0])
            for y in (-.84, .98):
                p.box((c[0], y, -.09), (.24, .05, .18), GREENS)
            p.cyl(c + (0, -.95, 0), c + (0, 1.1, 0), .025, n=5, st=IRON, caps='01')
        # Old grease has run down from the gland.
        for f in p.f:
            if f.p[:, 1].mean() > .4 and f.p[:, 2].mean() < 0:
                f.tint = f.tint * np.array([.45, .40, .36])
    return p


book.put('sleeve', *(sleeve(i) for i in range(3)), ground=-1.9, reach=1.6)


#: Stiffeners of the elbows: white like the pipe, more rust.
HOOP = SKIN.but(mix=.38, tint=np.array([.93, .91, .86]))


def bend(k, lod):
    """The elbow over the first trestle, welded from mitred rings, with stiffeners. Vertical plane; z up, middle of the knee at the origin."""
    a, b = slopes(k)
    p = Part()
    n = SIDES[lod]
    m = 4 if lod == 0 else 3 if lod == 1 else 1
    L = 1.6
    # Middle line: from L above the knee to L below it, turning evenly.
    pts, ang = [np.array([0, L * math.cos(a), L * math.sin(a)])], [a]
    q0, q1 = pts[0], np.array([0, -L * math.cos(b), -L * math.sin(b)])
    for i in range(1, m + 1):
        t = i / (m + 1)
        c = q0 * (1 - t) ** 2 + q1 * t ** 2                            # knee itself at the origin
        pts.append(c); ang.append(a + (b - a) * t)
    pts.append(q1); ang.append(b)
    an = np.linspace(-np.pi, np.pi, n + 1)
    v = 3.0 * (.965 - .93 * np.abs(an) / np.pi)
    def ring(i, r):
        s = ang[i]
        up = np.array([0, math.sin(s), math.cos(s)])
        return np.array([pts[i] + np.array([math.sin(t) * r, 0, 0]) + up * math.cos(t) * r for t in an])
    run = 0.0
    for i in range(len(pts) - 1):
        l = np.linalg.norm(pts[i + 1] - pts[i])
        A, B = ring(i, R + (.004 if lod else 0)), ring(i + 1, R + (.004 if lod else 0))
        for j in range(n):
            q = np.array([A[j], A[j + 1], B[j + 1], B[j]])
            c = np.cos(np.array([an[j], an[j + 1], an[j + 1], an[j]]))
            w = weather(np.stack([np.sqrt(1 - c * c), c * 0, c], 1))
            p.add(q, SKIN, uv=np.array([(run, v[j]), (run, v[j + 1]), (run + l, v[j + 1]), (run + l, v[j])]), tint=w, mix=.34 + .25 * ramp(.2, -.8, c))
        run += l
    if lod < 2:
        for i in ((0, len(pts) - 1) if lod else range(len(pts))):
            s = ang[i]
            up, al = np.array([0, math.sin(s), math.cos(s)]), np.array([0, math.cos(s), -math.sin(s)]) * -.03
            r0, r1 = R, R + .14
            for t0, t1 in zip(an[:-1], an[1:]):
                pt = lambda t, r, d: pts[i] + np.array([math.sin(t) * r, 0, 0]) + up * math.cos(t) * r + al * d
                p.add([pt(t0, r1, -1), pt(t1, r1, -1), pt(t1, r1, 1), pt(t0, r1, 1)], HOOP)
                p.add([pt(t0, r0, -1), pt(t1, r0, -1), pt(t1, r1, -1), pt(t0, r1, -1)], HOOP)
                p.add([pt(t0, r0, 1), pt(t0, r1, 1), pt(t1, r1, 1), pt(t1, r0, 1)], HOOP)
    return p


for i, k in enumerate([i for i, q in enumerate(KNEES) if q[2] == 'bend']):
    book.put(f'bend_{i + 1}', *(bend(k, l) for l in range(3)), ground=None, reach=2.0)


FOOT = -1.42                                                          # underside of the shoes, below the axis


#: The rings got the white of the pipe on every second painting: pale grey-green, or they would stand as dark hoops round it.
RING = GREEN.but(tint=srgb('#cbd0c4'), mix=.10)


def saddle(lod):
    """Ring supports of both pipes: two flanges with a web round each pipe, posts on both sides, shoes on rockers. In the slope of the pipe."""
    p = Part()
    n = (20, 12, 8)[lod]
    for s in (-1, 1):
        q = Part()
        if lod == 2:
            shell(q, -.14, .14, R + .19, R + .19, n, RING, flat=True)
            for t in (-1, 1):
                q.box((t * 1.18, 0, FOOT), (.26, .26, 1.5), GREENS, skip='TB')
        else:
            for y in (-.13, .09):
                collar(q, y, y + .04, R, R + .23, n, RING)
            shell(q, -.09, .09, R + .10, R + .10, n, RING.but(tint=RING.tint * .94), flat=True)
            for t in (-1, 1):
                x = t * 1.20
                q.box((x, 0, FOOT + .16), (.05, .22, 1.36), GREENS, skip='TB')
                for y in (-.14, .14):
                    q.box((x, y, FOOT + .16), (.30, .04, 1.36), GREENS, skip='B')
                q.box((x, 0, FOOT + .10), (.44, .46, .06), GREENS)
                q.cyl((x - .19, 0, FOOT + .05), (x + .19, 0, FOOT + .05), .055, n=6 if lod == 0 else 4, st=IRON, caps='01')
                q.box((x, 0, FOOT - .04), (.52, .54, .05), IRON)
                if lod == 0:                                              # gussets
                    for z in (-.55, .1, .55):
                        q.box((x, 0, z), (.24, .24, .03), GREENS)
        p += q.move(x=s * APART)
    if lod < 2:
        p.box((0, 0, -.62), (2 * APART - 2.4 - .3, .10, .12), GREENS, skip='EW')     # strut between the two
    return p


book.put('saddle', *(saddle(i) for i in range(3)), ground=-1.9, reach=1.6, rays=32)


def sill(lod):
    """Concrete under one row of saddles: a cross wall with two raised beds. Upright; z = 0 is the top of the beds."""
    p = Part()
    st = CRETE.but(smooth=0)
    if lod == 2:
        p.box((0, 0, -3.0), (7.7, 1.0, 2.85), st, skip='B')
        return p
    p.frustum((0, 0, -3.4), (8.0, 1.35), (7.7, 1.05), 2.95, st, skip='B', top=CAP)
    for s in (-1, 1):
        for t in (-1, 1):
            p.frustum((s * APART + t * 1.2, 0, -.46), (.98, 1.0), (.84, .86), .46, st, skip='B', top=CAP)
    if lod == 0:
        p.cut(0, [-2.6, 0, 2.6]).cut(2, [-1.7, -1.1])
        p.shade(lambda q: 1 - .30 * ramp(-.4, -1.3, q[:, 2]) * ramp(.40, .7, fbm(q * (1, 0, .15), .7, 4)))
    dusty(p, -2.0, -.9, .3)
    return p


book.put('sill', *(sill(i) for i in range(3)), ground=-1.0, reach=1.4)


# ------------------------------------------------------------------------------------------------ anchor blocks

def block(k, lod):
    """Anchor block round both pipes where the slope changes. The top is level over the upper pipe and falls away with the lower one."""
    a, b = slopes(k)
    mn = KNEES[k][3]
    p = Part()
    W, D = 9.0, 5.0
    h = D / 2
    hi = max(2.0, math.tan(a) * h + R / math.cos(a) + .42)
    lo = max(-math.tan(b) * h + R / math.cos(b) + .62, -.4)
    lo = min(lo, hi - .35)
    y1 = -.2 + .5 * (hi - lo - .9)                                      # where the level top ends
    y1 = float(np.clip(y1, -h + .7, .9))
    base = -math.tan(b) * h - STAND - 2.6
    c = 0 if lod == 2 else .20
    st = CRETE.but(off=(mn * 1.7, mn * .9), smooth=30)
    # Profile seen from the west: uphill on the right.
    prof = [(h, base), (h, hi), (y1, hi), (-h, lo), (-h, base)]
    def inset(d):
        return [(h - d, base), (h - d, hi - d * .9), (y1 + d * .25, hi - d * .9), (-h + d, lo - d * .7), (-h + d, base)]
    x = W / 2
    for s in (-1, 1):
        # Side wall (inner outline), then the chamfer to the full outline.
        inn = [(s * x, y, z) for y, z in inset(c)]
        p.poly(inn if s > 0 else inn[::-1], st) if newell(np.array(inn))[0] * s > 0 else p.poly(inn[::-1], st)
        if c:
            out = [(s * (x - c), y, z) for y, z in prof]
            for i in range(4):
                q = [inn[i], inn[i + 1], out[i + 1], out[i]]
                q = np.array(q)
                nn = newell(q)
                mid = q.mean(0) - np.array([0, 0, (hi + base) / 2])
                p.add(q if nn @ mid > 0 else q[::-1], st)
    xs = (-x + c, x - c)
    for i in range(4):
        (ya, za), (yb, zb) = prof[i], prof[i + 1]
        q = np.array([(xs[0], ya, za), (xs[1], ya, za), (xs[1], yb, zb), (xs[0], yb, zb)])
        nn = newell(q)
        mid = q.mean(0) - np.array([0, 0, (hi + base) / 2 - .5])
        p.add(q if nn @ mid > 0 else q[::-1], CAP.but(off=(mn, 0), smooth=30) if i in (1, 2) else st)
    if lod < 2:
        p.cut(0, [-2.6, 0, 2.6] if lod else [-4.0, -2.6, -1.2, 0, 1.2, 2.6, 4.0]).cut(2, [-1.2] if lod else [-2.8, -1.2, .4, hi - 1.2])
        # Rain runs dark from the edge of the top, water and rust below each pipe on the lower face.
        def tone(q):
            u = q[:, 0] + q[:, 1] * 1.3
            run = ramp(.42, .72, fbm(np.stack([u, u * 0 + mn, q[:, 2] * .12], 1), 1.1, 3 + mn, 2)) * ramp(-3.4, hi - .2, q[:, 2])
            k = 1.08 - .40 * run
            low = (q[:, 1] < -h + .1) * ramp(1.7, .3, np.abs(np.abs(q[:, 0]) - APART)) * ramp(-math.tan(b) * h + .4, -math.tan(b) * h - .6, q[:, 2])
            return np.stack([k - .06 * low, k - .24 * low, k - .36 * low], 1)
        p.shade(tone)
    dusty(p, base + 2.2, base + 3.8, .32)
    # Steel sleeves where the pipes go in and come out.
    n = SIDES[lod]
    for s in (-1, 1):
        for sgn, ang in ((1, a), (-1, b)):
            if lod == 2:
                break
            q = Part()
            y = (h / math.cos(ang)) + (-.35 if sgn > 0 else -.35)
            if sgn > 0:
                collar(q, y, y + .62, R, R + .10, n, GREEN.but(mix=.5))
            else:
                collar(q, -y - .62, -y, R, R + .10, n, GREEN.but(mix=.5))
            p += q.tilt('x', math.degrees(ang)).move(x=s * APART)
    if lod == 0:
        for i in range(7):                                                # rungs on the east side
            z = hi - .35 - i * .33
            for y in (.0, .42):
                p.cyl((x - .03, y, z), (x + .15, y, z), .014, n=4, st=RUSTY)
            p.cyl((x + .15, -.02, z), (x + .15, .44, z), .014, n=4, st=RUSTY)
        p.box((0, .6, hi - .02), (.62, .62, .07), CAP)                     # lid of a shaft
        p.box((0, .6, hi + .04), (.26, .04, .05), RUSTY)
    # The number, stencilled black on the west side and once more on the lower face.
    zt = min(hi, 2.0) - 1.30
    printed(p, f'mn{mn}', [(-x - .012, 1.55, zt), (-x - .012, -.55, zt), (-x - .012, -.55, zt + .95), (-x - .012, 1.55, zt + .95)])
    return p


for k, q in enumerate(KNEES):
    if q[2] == 'block':
        book.put(f'mn{q[3]}', *(block(k, l) for l in range(3)), ground=None, reach=2.4, rays=32)


# ------------------------------------------------------------------------------------------------ trestles over the road's lower side

LEGX, LEGY, PANEL = 3.55, 1.25, 3.0


def angle(p, a, b, w, st):
    """An L-section between two points: two plates."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    d /= np.linalg.norm(d)
    r = np.cross(d, Z if abs(d[2]) < .9 else np.array([1., 0, 0])); r /= np.linalg.norm(r)
    v = np.cross(r, d)
    for e in (r, v):
        q = [a, b, b + e * w, a + e * w]
        p.add(q, st); p.add(q[::-1], st)


def trestle_head(lod):
    """Cross girders on four legs, bearings for the ring supports. Upright; z = 0 is the axis of the pipes, legs end at -2.6."""
    p = Part()
    st = GREENS
    zt = -1.62
    for y in (-LEGY, LEGY) if lod < 2 else (0,):
        p.box((0, y, zt - .46), (2 * LEGX + .5, .06 if lod < 2 else 2 * LEGY, .46), st)                   # web
        if lod < 2:
            for z in (zt - .48, zt - .02):
                p.box((0, y, z), (2 * LEGX + .6, .30, .035), st)
    if lod < 2:
        for s in (-1, 1):
            for t in (-1, 1):
                x = s * APART + t * 1.2
                p.box((x, 0, zt - .26), (.30, 2 * LEGY + .3, .26), st, skip='')
                p.box((x, 0, zt), (.56, .66, .12), IRON)
    if lod == 0:
        for y in (-LEGY, LEGY):
            for x in np.arange(-3.2, 3.3, .8):
                p.box((x, y - np.sign(y) * -.07, zt - .46), (.03, .12, .46), st, skip='TB')
        # Gangway with a rail across the trestle, for the man who greases the bearings.
        p.box((0, -LEGY - .55, zt - .10), (2 * LEGX + .6, .72, .04), IRON)
        for x in np.linspace(-LEGX - .2, LEGX + .2, 6):
            bar(p, (x, -LEGY - .88, zt - .08), (x, -LEGY - .88, zt + 1.0), .045, st)
        for z in (zt + .48, zt + 1.0):
            bar(p, (-LEGX - .22, -LEGY - .88, z), (LEGX + .22, -LEGY - .88, z), .042, st)
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(p, sx, sy, zt - .48, -2.6, lod)
    return p


def leg(p, sx, sy, z1, z0, lod):
    x, y = sx * LEGX, sy * LEGY
    if lod == 0:                                                          # H-section
        p.box((x, y, z0), (.022, .26, z1 - z0), GREENS, skip='TB')
        for s in (-1, 1):
            p.box((x + s * .12, y, z0), (.022, .26, z1 - z0), GREENS, skip='TB')
    else:
        p.box((x, y, z0), (.26, .26, z1 - z0), GREENS, skip='TB')


def trestle_panel(lod):
    """3 m of trestle, from z = 0 down: four legs, a ring of struts, crosses on all four sides."""
    p = Part()
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(p, sx, sy, 0, -PANEL, lod)
            if lod == 0:
                p.box((sx * (LEGX - .02), sy * (LEGY - .0), -PANEL - .02), (.34, .34, .05), GREENS)          # splice plates
    sides = [((-LEGX, s * LEGY), (LEGX, s * LEGY)) for s in (-1, 1)] + [((s * LEGX, -LEGY), (s * LEGX, LEGY)) for s in (-1, 1)]
    for i, (a, b) in enumerate(sides):
        A0, B0, A1, B1 = (*a, -.12), (*b, -.12), (*a, -PANEL + .08), (*b, -PANEL + .08)
        if lod == 0:
            for q, r in ((A0, B1), (B0, A1)):
                angle(p, q, r, .10, GREENS)
            bar(p, A1, B1, .12, GREENS)
        elif lod == 1:
            for q, r in ((A0, B1), (B0, A1), (A1, B1)):
                angle(p, q, r, .11, GREENS)
        elif i < 2:
            for q, r in ((A0, B1), (B0, A1)):
                q, r = np.array(q), np.array(r)
                w = np.array([0, 0, .14])
                f = [q - w / 2, r - w / 2, r + w / 2, q + w / 2]
                p.add(f, GREENS); p.add(f[::-1], GREENS)
    return p


book.put('trestle_head', *(trestle_head(i) for i in range(3)), ground=None, reach=1.6)
book.put('trestle_panel', *(trestle_panel(i) for i in range(3)), ground=None, reach=1.2, rays=24)


def trestle_foot(lod):
    """Concrete foot of one leg with its base plate; z = 0 is the ground."""
    p = Part()
    p.frustum((0, 0, -1.9), (1.7, 1.7), (1.15, 1.15), 2.45, CRETE, skip='B', top=CAP)
    if lod == 0:
        p.box((0, 0, .55), (.62, .62, .05), IRON)
        for x in (-.24, .24):
            for y in (-.24, .24):
                p.cyl((x, y, .6), (x, y, .72), .03, n=5, st=RUSTY, caps='1')
        p.cut(2, [0])
    dusty(p, -.2, .5, .35)
    return p


book.put('trestle_foot', trestle_foot(0), trestle_foot(1), ground=0)


# ------------------------------------------------------------------------------------------------ beside the pipes

def strip(lod):
    """12 m of the corridor: an open drain on both sides and the cable duct. In the slope of the ground, which is z = 0."""
    p = Part()
    lip = CAP.but(tint=CAP.tint * 1.02)
    dark = CRETE.but(tint=CRETE.tint * .62)
    L = BAY + .02
    m = {0: 4, 1: 2, 2: 1}[lod]
    for x0 in (-6.45, 6.45):
        for i in range(m):
            y = BAY * (i + .5) / m
            l = L / m - (.03 if lod == 0 else 0)
            if lod == 2:
                p.box((x0, y, .10), (.84, l, .02), dark, skip='NSEWB')
                for s in (-1, 1):
                    p.box((x0 + s * .37, y, -.5), (.15, l, .62), lip, skip='BNS' + ('E' if s < 0 else 'W'))
                continue
            for s in (-1, 1):
                p.box((x0 + s * .37, y, -.7), (.14, l, .81), lip.but(off=(i * 1.3, x0)), skip='B')
            p.box((x0, y, -.42), (.62, l, .02), CRETE.but(tint=np.array([.86, .72, .52])), skip='NSEWB')       # sand in the bed
    # Duct on low blocks, east of the pipes.
    x = 4.35
    if lod == 0:
        for y in np.arange(1, BAY, 2.0):
            p.box((x, y, -.6), (.42, .22, .80), CRETE, skip='B')
        for i in range(6):
            p.box((x, 1 + i * 2 - 0.0, .20), (.34, 1.985, .17), GREENS.but(tint=srgb('#8b8d86'), off=(i * .7, 0)), skip='B')
        for i in range(6):
            p.box((x, 1 + i * 2 + .98, .20), (.37, .05, .185), GREENS.but(tint=srgb('#6f716b')), skip='B')
    elif lod == 1:
        p.box((x, BAY / 2, .20), (.34, L, .17), GREENS.but(tint=srgb('#8b8d86')), skip='B')
        for y in (1, 5, 9):
            p.box((x, y, -.6), (.42, .22, .80), CRETE, skip='TB')
    else:
        p.box((x, BAY / 2, .12), (.34, L, .25), GREENS.but(tint=srgb('#8b8d86')), skip='BNS')
    return p


book.put('strip', *(strip(i) for i in range(3)), ground=0, reach=.9, rays=32)


STEPS, RUN, RISE = 12, 6.0, 2.04


def stair(lod):
    """Twelve concrete steps with a rail, down towards -Y. The game stretches run and rise to the slope of the place. Upper edge at the origin."""
    p = Part()
    w = .60
    n = STEPS if lod < 2 else 1
    st = CAP.but(scale=1.2)
    ry, rz = RUN / n, RISE / n
    if lod == 2:
        p.add([(-w, -RUN, -RISE + .10), (w, -RUN, -RISE + .10), (w, 0, .10), (-w, 0, .10)], CAP.but(tint=CAP.tint * .86))
        for s in (-1, 1):
            q = [(s * w, 0, -.7), (s * w, -RUN, -RISE - .7), (s * w, -RUN, -RISE + .10), (s * w, 0, .10)]
            p.add(q if s < 0 else q[::-1], CRETE)
        return p
    for i in range(n):
        y0, y1 = -i * ry, -(i + 1) * ry
        z = -i * rz
        g = .94 + .12 * ((i * 7) % 5) / 4
        s = st.but(tint=st.tint * g, off=(i * .77, i * .31))
        p.add([(-w, y1 - .02, z), (w, y1 - .02, z), (w, y0, z), (-w, y0, z)], s)
        p.add([(-w, y1 - .02, z - rz - .01), (w, y1 - .02, z - rz - .01), (w, y1 - .02, z), (-w, y1 - .02, z)], s.but(tint=s.tint * .74))
        for t in (-1, 1):
            q = [(t * w, y0, z - rz - .6), (t * w, y1 - .02, z - rz - .6), (t * w, y1 - .02, z), (t * w, y0, z)]
            p.add(q if t < 0 else q[::-1], CRETE)
    # Rail on the side of the pipes.
    x = -w + .05
    r = GREENS.but(mix=.42)
    if lod == 0:
        for i in range(0, n, 4):
            y, z = -(i + .5) * ry, -i * rz
            bar(p, (x, y, z), (x, y, z + .98), .045, r)
    for h in ((.52, .98) if lod == 0 else (.96,)):
        a, b = (x, 0, h + .085), (x, -RUN, h + .085 - RISE)
        if lod == 0:
            bar(p, a, b, .045, r)
        else:
            q = [np.array(b) - (0, 0, .03), np.array(a) - (0, 0, .03), np.array(a) + (0, 0, .03), np.array(b) + (0, 0, .03)]
            p.add(q, r); p.add(q[::-1], r)
    return p


book.put('stair', *(stair(i) for i in range(3)), ground=None, reach=.7, rays=24)


def lamp_post(lod):
    """Steel post of 5.4 m with an enamel shade; it stands on the lower side of the stair."""
    p = Part()
    n = 7 if lod == 0 else 4
    p.frustum((0, 0, -.7), (.5, .5), (.38, .38), .85, CRETE, skip='B')
    p.cyl((0, 0, .1), (0, 0, 5.2), .065, .045, n=n, st=GREEN)
    if lod < 2:
        p.sweep([(0, 0, 5.15), (-.25, 0, 5.42), (-.75, 0, 5.48)], [(.022, -.022), (.022, .022), (-.022, .022), (-.022, -.022)], GREENS)
        p.lathe([(.24, 0), (.20, .05), (.07, .12), (.05, .2), (.0, .21)], 10 if lod == 0 else 6, St('paint', srgb('#5c6a60'), smooth=50), (-.78, 0, 5.24))
        p.lathe([(.0, -.02), (.10, .0), (.0, .03)], 6, St('paint', srgb('#d8d2be')), (-.78, 0, 5.24))
    if lod == 0:
        p.box((.09, 0, 1.2), (.10, .22, .34), GREENS)
    return p


book.put('strip_lamp', *(lamp_post(i) for i in range(3)), reach=.8)


# ------------------------------------------------------------------------------------------------ plates and bars

YELLOW, BLACK = St('paint', srgb('#d9a521')), St('paint', (.018, .018, .018))


def height_board(lod, hung=False):
    """White plate 2.4 x 1.2 m with the height above the sea; on two posts, or hung on the flank of a pipe."""
    p = Part()
    w, h = 2.4, 1.2
    z0 = 1.25 if not hung else -.6
    y = -.05
    if not hung:
        for x in (-.85, .85):
            p.cyl((x, 0, -1.0), (x, 0, z0 + h - .08), .045, n=8 if lod == 0 else 4, st=GREEN, caps='1')
            if lod == 0:
                p.frustum((x, 0, -.3), (.46, .46), (.36, .36), .36, CRETE, skip='B')
    p.box((0, y + .02, z0), (w, .03, h), St('paint', srgb('#a9a79c')), skip='S')
    if lod == 0:
        for z in (z0 + .22, z0 + .9):
            p.box((0, y + .05, z), (w * .94, .035, .05), ZINC)
    if hung and lod < 2:                                                 # strap brackets back to the pipe
        for x in (-.8, .8):
            for z in (z0 + .1, z0 + h - .15):
                p.box((x, .22, z), (.06, .5, .05), GREENS)
    printed(p, 'board=cao473', [(-w / 2, y, z0), (w / 2, y, z0), (w / 2, y, z0 + h), (-w / 2, y, z0 + h)])
    return p


book.put('height_post', height_board(0), height_board(1), reach=.8)
book.put('height_hung', height_board(0, True), height_board(1, True), ground=None, reach=.8)


def gauge(lod):
    """Yellow and black bar that hangs below the pipes over the road, with the clear height. Along Y in the slope of the pipes, z = 0 at their axis."""
    p = Part()
    L, z = 15.0, -1.62
    n = 15
    for i in range(n):
        y = -L / 2 + (i + .5) * L / n
        if lod == 0:
            p.cyl((0, y - L / n / 2, z), (0, y + L / n / 2, z), .11, n=8, st=(YELLOW if i % 2 == 0 else BLACK), caps='0' if i == 0 else '1' if i == n - 1 else '')
        else:
            p.box((0, y, z - .10), (.2, L / n, .2), YELLOW if i % 2 == 0 else BLACK, skip='' if i in (0, n - 1) else 'NS')
    for y in (-6.6, -2.2, 2.2, 6.6):
        bar(p, (0, y, z + .08), (.0, y, -.55), .05, GREENS)
        if lod == 0:
            bar(p, (0, y, -.55), (.55, y, -.05), .05, GREENS)
    for s in (-1, 1):
        q = [(s * .13, s * -.62, z - .24), (s * .13, s * .62, z - .24), (s * .13, s * .62, z + .40), (s * .13, s * -.62, z + .40)]
        printed(p, 'clear55', q)
    p.box((0, 0, z - .24), (.22, 1.24, .64), St('paint', srgb('#a9a79c')), skip='EW')
    return p


book.put('gauge', gauge(0), gauge(1), ground=None, reach=.8)

book.save()
