"""
Pieces that several models are put together from: posts, frames, sheets, walls and roofs. For the scripts of the places:

    from kit import *
    from parts import *
"""
from kit import *  # noqa: F401,F403

RED, WHITE = srgb('#b5281b'), srgb('#e9e4d8')
ZINC, CONC = St('steel'), St('concrete', (1.1, 1.1, 1.08))
TRIM = St('render', srgb('#efeae0'))


# ------------------------------------------------------------------------------------------------ road furniture

def banded(p, x, y, z0, z1, r, n=10, band=0.3, first=RED, st=St('paint')):
    """Tube painted in red and white bands, counted from the top."""
    z, k = z1, 0
    while z > z0 + 1e-3:
        a = max(z0, z - band)
        p.cyl((x, y, a), (x, y, z), r, n=n, st=st.but(tint=(first if k % 2 == 0 else (WHITE if first is RED else RED))), caps='1' if k == 0 else '')
        z, k = a, k + 1
    return p


def footing(p, x=0, y=0, w=0.34):
    p.frustum((x, y, -0.25), (w + .06, w + .06), (w, w), 0.29, CONC.but(moss=.55), skip='B')


def back_frame(p, w, h, z, y, point=False):
    for q in (0.2, 0.6 if point else 0.8):
        p.box((0, y + .022, z + h * q - .02), (w * (0.8 * (1 - q) if point else 0.92), 0.03, 0.04), ZINC)


def dome(p, c, r, depth, n, rings, st, sgn=-1):
    """Shallow cap facing -Y (sgn -1) or +Y."""
    x, y, z = c
    R = (r * r + depth * depth) / (2 * depth)
    rows = []
    for i in range(rings + 1):
        q = r * i / rings
        t = np.sqrt(max(R * R - q * q, 0)) - (R - depth)
        an = np.arange(n) * 2 * np.pi / n
        rows.append(np.stack([x + q * np.cos(an), np.full(n, y + sgn * t), z + q * np.sin(an)], 1))
    for i in range(rings):
        for j in range(n):
            k = (j + 1) % n
            q = [rows[i][j], rows[i + 1][j], rows[i + 1][k], rows[i][k]] if sgn < 0 else [rows[i][k], rows[i + 1][k], rows[i + 1][j], rows[i][j]]
            if i == 0:
                q = [q[0], q[1], q[2]] if sgn < 0 else [q[0], q[1], q[2]]
            p.add(q, st)


def insulator(p, c, lod):
    x, y, z = c
    p.cyl((x, y, z), (x, y, z + .10), .012, n=5, st=ZINC)
    st = St('paint', '#7a3b26', smooth=60)
    if lod == 0:
        p.lathe([(.02, .08), (.055, .09), (.06, .12), (.035, .135), (.05, .16), (.045, .19), (.02, .215), (.0, .22)], 8, st, c)
    else:
        p.cyl((x, y, z + .06), (x, y, z + .22), .05, .03, n=4, st=st, caps='1')


# ------------------------------------------------------------------------------------------------ bars, sheets, seats

def bar(p, a, b, w, st, flat=False):
    """Square tube between two points; flat = two crossed strips for distant levels."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    up = Z if abs(d[2]) / np.linalg.norm(d) < .95 else np.array([0, 1., 0])
    k = w / 2
    p.sweep([a, b], [(k, -k), (k, k), (-k, k), (-k, -k)], st, up=up)


def lattice(p, pts, w, depth, panel, st, web, lod, up=Z):
    """Triangular lattice along a path of two points: four chords and zigzag webs on all four sides."""
    a, b = np.asarray(pts[0], float), np.asarray(pts[1], float)
    t = (b - a) / np.linalg.norm(b - a)
    r = np.cross(t, up); r /= np.linalg.norm(r)
    v = np.cross(r, t)
    c = [r * w / 2 - v * depth / 2, r * w / 2 + v * depth / 2, -r * w / 2 + v * depth / 2, -r * w / 2 - v * depth / 2]
    for o in c:
        bar(p, a + o, b + o, .075, st)
    n = max(1, int(round(np.linalg.norm(b - a) / panel)))
    if lod:
        n = max(1, n // 2)
    for i in range(n):
        q0, q1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
        for j in range(4):
            k = (j + 1) % 4
            f, g = (c[j], c[k]) if i % 2 else (c[k], c[j])
            bar(p, q0 + f, q1 + g, .036 if lod == 0 else .05, web)
            if lod == 0:
                bar(p, q1 + c[j], q1 + c[k], .036, web)


def sheet(p, x0, x1, y0, z0, y1, z1, st, t=.02):
    """Corrugated sheet from the low edge (y0, z0) to the high edge (y1, z1), waves running down the slope."""
    l = np.hypot(y1 - y0, z1 - z0)
    uv = np.array([(x0, 0), (x1, 0), (x1, l), (x0, l)])
    q = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)]
    p.add(q, st, uv=uv)
    p.add([(a, b, c - t) for a, b, c in q][::-1], st.but(tint=st.tint * .7), uv=uv[::-1])


def stool(p, x, y, z, color, turn=0, lod=0):
    """Low plastic stool."""
    q = Part()
    st = St('paint', color)
    q.frustum((0, 0, .27), (.27, .27), (.23, .23), .035, st)
    for sx in (-1, 1):
        for sy in (-1, 1):
            q.frustum((sx * .125, sy * .125, 0), (.055, .055), (.045, .045), .27, st, skip='TB', shift=(-sx * .02, -sy * .02))
    if lod == 0:
        for s in (-1, 1):
            q.box((0, s * .118, .10), (.20, .018, .03), st)
            q.box((s * .118, 0, .10), (.018, .20, .03), st)
    p += q.turn(turn).move(x, y, z)


def table(p, x, y, z, color):
    st = St('paint', color)
    p.box((x, y, z + .46), (.62, .62, .035), st)
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.box((x + sx * .27, y + sy * .27, z), (.04, .04, .46), st, skip='TB')
    for dx, dy, c in ((-.12, .1, '#7a4a1f'), (.15, -.08, '#d8d2bd'), (.05, .2, '#5b8a4a')):
        p.cyl((x + dx, y + dy, z + .495), (x + dx, y + dy, z + .60), .032, .038, n=6, st=St('paint', c), caps='1')


# ------------------------------------------------------------------------------------------------ houses

def body(p, x0, x1, y0, y1, z0, z1, wall, base=.55, dado=None):
    p.box(((x0 + x1) / 2, (y0 + y1) / 2, z0 - 1.2), (x1 - x0 + .1, y1 - y0 + .1, 1.2 + base), dado or St('render', srgb('#8f8c86'), moss=.3), skip='B')
    p.box(((x0 + x1) / 2, (y0 + y1) / 2, z0 + base), (x1 - x0, y1 - y0, z1 - z0 - base), wall, skip='B')


def opening(p, face, at, z, w, h, name, plane, tint=(1, 1, 1)):
    """Window or door picture. face: S N E W; at = position along the wall; plane = coordinate of the wall."""
    e = .03
    q = {'S': [(at - w / 2, plane - e), (at + w / 2, plane - e)], 'N': [(at + w / 2, plane + e), (at - w / 2, plane + e)],
         'E': [(plane + e, at - w / 2), (plane + e, at + w / 2)], 'W': [(plane - e, at + w / 2), (plane - e, at - w / 2)]}[face]
    picture(p, 'facade', name, [(*q[0], z), (*q[1], z), (*q[1], z + h), (*q[0], z + h)], tint)


def gable(p, x0, x1, y0, y1, z, rise, st, wall, over=.55, along='x', lod=0, surf_under=None):
    """Two slopes with the ridge along x or y, gable walls, ridge cap."""
    if along == 'y':
        q = Part()
        gable(q, y0, y1, -x1, -x0, z, rise, st, wall, over, 'x', lod)
        p += q.turn(90)
        return
    cy, h = (y0 + y1) / 2, (y1 - y0) / 2
    k = rise / h
    zo = z - over * k
    for s in (-1, 1):
        yo = cy + s * (h + over)
        l = np.hypot(h + over, rise + over * k)
        q = [(x0 - over, yo, zo), (x1 + over, yo, zo), (x1 + over, cy, z + rise), (x0 - over, cy, z + rise)]
        uv = np.array([(x0 - over, 0), (x1 + over, 0), (x1 + over, l), (x0 - over, l)])
        if s > 0:
            q, uv = [q[1], q[0], q[3], q[2]], uv[[1, 0, 3, 2]]
        p.add(q, st, uv=uv)
        if lod == 0:
            u = [(a, b, c - .10) for a, b, c in q][::-1]
            p.add(u, St('render', (.30, .28, .26)))
            p.add([(q[0][0], q[0][1], q[0][2] - .10), (q[1][0], q[1][1], q[1][2] - .10), q[1], q[0]], TRIM.but(tint=srgb('#a59e94')))
    for x, s in ((x0, -1), (x1, 1)):
        t = [(x, y0, z), (x, y1, z), (x, cy, z + rise)]
        p.add(t if s > 0 else t[::-1], wall)
    if lod == 0:
        p.box(((x0 + x1) / 2, cy, z + rise - .04), (x1 - x0 + 2 * over, .26, .18), TRIM.but(tint=srgb('#9b948b')), skip='B')


def hip(p, x0, x1, y0, y1, z, rise, st, over=.6, lod=0):
    ex0, ex1, ey0, ey1 = x0 - over, x1 + over, y0 - over, y1 + over
    w, d = ex1 - ex0, ey1 - ey0
    r = min(w, d) / 2
    cx, cy = (ex0 + ex1) / 2, (ey0 + ey1) / 2
    zo = z - over * rise / r
    a, b = ((ex0 + r, cy), (ex1 - r, cy)) if w >= d else ((cx, ey0 + r), (cx, ey1 - r))
    A, B, C, D = (ex0, ey0, zo), (ex1, ey0, zo), (ex1, ey1, zo), (ex0, ey1, zo)
    P, Q = (*a, z + rise), (*b, z + rise)
    if w >= d:
        faces = [[A, B, Q, P], [C, D, P, Q], [B, C, Q], [D, A, P]]
    else:
        faces = [[A, B, P], [C, D, Q], [B, C, Q, P], [D, A, P, Q]]
    for f in faces:
        f = np.array([v for i, v in enumerate(f) if i == 0 or np.linalg.norm(np.subtract(v, f[i - 1])) > 1e-6])
        e = (f[1] - f[0]) / np.linalg.norm(f[1] - f[0])
        n = newell(f); n /= np.linalg.norm(n)
        g = np.cross(n, e)
        p.add(f, st, uv=np.stack([f @ e, f @ g], 1))
    if lod == 0:
        p.add([D, C, B, A], St('render', (.30, .28, .26)))


def tank(p, x, y, z, lod):
    """Stainless water tank on a rack, on half the roofs of the country."""
    p.cyl((x - .75, y, z + 1.1), (x + .75, y, z + 1.1), .52, n=10 if lod == 0 else 5, st=St('steel', (1.5, 1.5, 1.5)), caps='01')
    for s in (-1, 1):
        p.box((x + s * .5, y, z), (.08, .7, .62), St('steel', (.4, .38, .36)), skip='TB')
