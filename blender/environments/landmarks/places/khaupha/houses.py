"""
Houses of the valley: Thái houses on stilts with turtle-back roofs, Hmông houses under shingles, huts in the fields.
  blender/environments/landmarks/build.sh places/khaupha/houses.py
Front towards -Y, origin on the ground in the middle of the footprint. Posts reach 1.4 m, stone pads 1.5 m into the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403
import housekit  # noqa: E402
from housekit import Hole, House, BEAM, DARK, POST, STONE  # noqa: E402

book = Book('houses', place='khaupha')
OLDWOOD = St('plank', (.80, .72, .64), moss=.04)
SPLIT = St('bamboo', srgb('#b9a273'), rot=True)
CANE = St('bamboo', srgb('#c3ae7c'), smooth=70, scale=.5)
TIMBER = St('wood', srgb('#75624c'), rot=True, smooth=60)
#: Upper skin, thickness, radius of the corners at the eaves, how far the ridge hangs through, colour of the ridge.
ROOFS = {
    'tile': (St('tile', srgb('#958b7a'), moss=.2, smooth=35), .09, 0, .05, St('render', srgb('#7d6656'), moss=.3)),
    'fibro': (St('fibro', (.92, .92, .92), moss=.14, smooth=25), .03, 0, .04, St('fibro', (.78, .78, .78), moss=.2)),
    'thatch': (St('thatch', (.98, .93, .86), moss=.12, smooth=70), .30, 1.7, .09, St('thatch', (.74, .69, .62), moss=.15, smooth=60)),
    'shingle': (St('shingle', (1, 1, 1), smooth=30), .06, 0, .08, St('shingle', (.8, .8, .8))),
}


def finish(name, *lods, reach):
    """Bakes the shade. The coarse levels have corners only under the ridge, where the cap would darken the whole slope."""
    for i, part in enumerate(lods):
        part.occlude(rays=40 if i == 0 else 20, reach=reach, ground=0.0)
        for f in part.f if i else ():
            if f.surf in ('tile', 'fibro', 'thatch', 'shingle', 'tin') and newell(f.p)[2] > 0:
                f.tint[:, 3] = np.maximum(f.tint[:, 3], .86)
    book.put(name, *lods, bake=False)


def ring_roof(p, ex, ey, rl, ze, zr, kind, lod, seed=1, hollow=.12, under=True):
    """
    Hipped roof over the eaves rectangle 2 ex by 2 ey, ridge from -rl to rl along X. With a radius the corners are drawn round:
    the back of a turtle. Returns the height of the upper skin at (x, y) for things that hang below it.
    """
    st, thick, rad, sag, cap = ROOFS[kind]
    nx, nc, ne, ny = ((9, 5, 4, 4), (3, 2, 1, 2), (1, 1, 1, 1))[lod]
    rough = .06 if kind == 'thatch' else .025
    ring, foot, us = [], [], []
    quarter = [(1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)]
    for k, (sx, sy, a0) in enumerate(quarter):
        if rad:
            for i in range(nc + 1):
                a = math.radians(a0 + 90 * i / nc)
                ring.append((sx * (ex - rad) + rad * math.cos(a), sy * (ey - rad) + rad * math.sin(a)))
                foot.append(sx * rl)
        else:
            ring.append((sx * ex, sy * ey)); foot.append(sx * rl)
        nxt = quarter[(k + 1) % 4]
        a = np.array(ring[-1])
        b = np.array((nxt[0] * ex, nxt[1] * ey)) if not rad else np.array((nxt[0] * (ex - rad) + rad * math.cos(math.radians(nxt[2])), nxt[1] * (ey - rad) + rad * math.sin(math.radians(nxt[2]))))
        m = ne if k in (0, 2) else nx
        for i in range(1, m):
            q = a + (b - a) * i / m
            ring.append(tuple(q)); foot.append(sx * rl if k in (0, 2) else sx * rl * (1 - 2 * i / m))
    ring.append(ring[0]); foot.append(foot[0])
    ring, foot = np.array(ring), np.array(foot)
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(ring, axis=0).T))])
    prof = lambda t: ze + (zr - ze) * (t + hollow * (t * t - t))

    def bend(q):
        q = np.array(q, float)
        if lod == 0:
            q[2] -= sag * math.cos(np.clip(q[0] / ex, -1, 1) * np.pi / 2) ** 2 * (q[2] - ze) / (zr - ze)
            q[2] += rough * (fbm(q[None], 1.7, seed)[0] - .5) * 2
        return q
    rows, uv = [], []
    slant = math.hypot(ey, zr - ze)
    for j in range(ny + 1):
        t = j / ny
        rows.append([bend((x + (f - x) * t, y * (1 - t), prof(t))) for (x, y), f in zip(ring, foot)])
        u = []
        for i, ((x, y), f) in enumerate(zip(ring, foot)):
            u.append((run[i], t * slant))
        uv.append(u)
    def skin(rows, style, flip=False):
        for j in range(ny):
            for i in range(len(ring) - 1):
                a, b = ring[i], ring[i + 1]
                d = (b - a) / np.linalg.norm(b - a)
                q = [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]]
                # Courses run level and joints straight down the slope: u is measured along this edge of the eaves.
                w = [(run[i] + (np.asarray(c[:2]) - a) @ d, uv[jj][0][1]) for c, jj in zip(q, (j, j, j + 1, j + 1))]
                keep = [k for k in range(4) if np.linalg.norm(q[k] - q[k - 1]) > 1e-4]
                q, w = [q[k] for k in keep], [w[k] for k in keep]
                if len(q) > 2:
                    p.add(q[::-1] if flip else q, style, uv=w[::-1] if flip else w)
    skin(rows, st)
    if lod < 2:
        g = np.random.default_rng(seed)
        low = [[c - (0, 0, thick) for c in r] for r in rows]
        if under:
            skin(low, St('bamboo', (.26, .22, .18)) if kind == 'thatch' else BEAM.but(tint=BEAM.tint * .38, rot=False), True)
        edge = st.but(tint=st.tint * (.66 if kind == 'thatch' else .55), smooth=0)
        for i in range(len(ring) - 1):
            hang = g.uniform(0, .12, 2) if kind == 'thatch' and lod == 0 else (0, 0)
            p.add([low[0][i] - (0, 0, hang[0]), low[0][i + 1] - (0, 0, hang[0]), rows[0][i + 1], rows[0][i]], edge)
    # Ridge, and the four hips where the corners are sharp.
    def capping(path, wide, high):
        path = [np.asarray(q, float) for q in path]
        sec = [(wide / 2, -.10), (wide * .36, high * .7), (0, high), (-wide * .36, high * .7), (-wide / 2, -.10)]
        p.sweep(path, sec if lod == 0 else [sec[0], sec[2], sec[4]], cap.but(smooth=50), closed=False)
        for a, s in ((path[0], -1), (path[-1], 1)) if lod == 0 else ():
            t = path[1] - path[0]; side = np.cross(t, Z); side /= np.linalg.norm(side)
            f = [a + side * x + (0, 0, y) for x, y in sec]
            p.poly(f if s < 0 else f[::-1], cap)
    m = (6, 1, 1)[lod]
    wide, high = {'thatch': (.62, .20), 'tile': (.26, .15), 'fibro': (.34, .07), 'shingle': (.44, .07)}[kind]
    if lod < 2 or kind == 'thatch':
        capping([bend((-rl + 2 * rl * i / m, 0, zr)) for i in range(m + 1)], wide, high)
    if not rad and lod < 2:
        for sx in (-1, 1):
            for sy in (-1, 1):
                capping([bend((sx * (ex + (rl - ex) * t), sy * ey * (1 - t), prof(t) + .02)) for t in np.linspace(.0, 1, (5 if lod == 0 else 3))], wide * .8, high * .8)
    slope = lambda t: prof(np.clip(t, 0, 1))
    return lambda x, y: float(slope(min(1 - abs(y) / ey, (ex - abs(x)) / (ex - rl)))) - (sag if lod == 0 else 0)


def khau_cut(p, x, z, lod, h=1.25, st=None):
    """Two boards crossed over the end of the ridge, each ending in a crescent: the sign of a Thái house."""
    st = st or St('wood', srgb('#5b4a38'), rot=True)
    for s in (-1, 1):
        a = math.radians(38)
        along, across = np.array([0, s * math.sin(a), math.cos(a)]), np.array([0, s * math.cos(a), -math.sin(a)])
        o = np.array([x + s * .035, -s * .42, z - .34])
        pts = [(0, -.06), (0, .06)]
        if lod == 0:
            pts += [(h * .74, .05), (h * .80, .14), (h * .90, .20), (h * 1.03, .17), (h * 1.0, .10), (h * .92, .08), (h * .88, .02), (h * .93, -.05), (h * 1.02, -.07), (h * 1.0, -.15), (h * .88, -.16), (h * .78, -.10), (h * .74, -.05)]
        else:
            pts += [(h, .05), (h, -.05)]
        q = [o + along * u + across * v for u, v in pts]
        e = np.array([.022, 0, 0])
        if newell(np.array(q))[0] < 0:
            q = q[::-1]
        p.poly([c + e for c in q], st)
        p.poly([c - e for c in q][::-1], st)
        if lod == 0:
            for i in range(len(q)):
                c, d = q[i], q[(i + 1) % len(q)]
                p.add([c + e, c - e, d - e, d + e], st)


def stairs(p, x, y, floor, steps, lod, turn=0, w=.95):
    """A ladder of thick treads let into two beams, leaning on the floor beam at (x, y); it comes down towards -Y before turning."""
    q = Part()
    run = floor * .72
    for sx in (-1, 1):
        a, b = np.array([sx * w / 2, -run, -.05]), np.array([sx * w / 2, 0, floor])
        n = np.array([0, floor, run]) / math.hypot(run, floor) * .09
        for o in ((.03, 0) if lod == 0 else (0,)):
            pass
        f = [a - n, b - n, b + n, a + n]
        for e, flip in ((.03, False), (-.03, True)):
            g = [c + (e, 0, 0) for c in f]
            q.add(g[::-1] if flip else g, TIMBER)
        q.add([f[2] - (.03, 0, 0), f[3] - (.03, 0, 0), f[3] + (.03, 0, 0), f[2] + (.03, 0, 0)], TIMBER)
    for i in range(steps if lod == 0 else steps // 2 if lod == 1 else 0):
        t = (i + .75) / (steps if lod == 0 else steps // 2)
        q.box((0, -run * (1 - t), floor * t - .03), (w, .26, .05), OLDWOOD.but(tint=OLDWOOD.tint * (1.1, 1.08, 1.0), rot=True), skip='' if lod == 0 else 'NB')
    if lod == 2:
        q.add([(-w / 2, -run, 0), (w / 2, -run, 0), (w / 2, 0, floor), (-w / 2, 0, floor)], TIMBER)
    p += q.turn(turn).move(x, y)


def railing(p, a, b, z, lod, balusters=True, skip=None):
    """Handrail, lower rail and turned-looking balusters between two points on a floor at height z."""
    a, b = np.array([*a, z], float), np.array([*b, z], float)
    l = np.linalg.norm(b - a)
    n = max(2, int(l / 1.7) + 1)
    for t in np.linspace(0, 1, n):
        c = a + (b - a) * t
        p.box(tuple(c), (.10, .10, .98), TIMBER, skip='B')
    for h, w in ((.90, .075), (.16, .055)) if lod == 0 else ((.86, .10),):
        bar(p, a + (0, 0, h), b + (0, 0, h), w, BEAM)
    if lod == 0 and balusters:
        for t in np.arange(.13, l, .2) / l:
            c = a + (b - a) * t
            p.box((c[0], c[1], z + .17), (.036, .036, .73), TIMBER.but(tint=TIMBER.tint * 1.12, smooth=0), skip='TB')
    elif lod == 1 and balusters:                         # the many thin bars are a grey veil from there
        q = [a + (0, 0, .18), b + (0, 0, .18), b + (0, 0, .52), a + (0, 0, .52)]
        for f in (q, q[::-1]):
            p.add(f, TIMBER.but(tint=TIMBER.tint * .62, rot=False))


def under_floor(p, w, d, floor, lod, g, seed):
    """What a family keeps under the house: split wood between the posts, a basket for hens, a plough beam, jars."""
    if lod == 2:
        return
    st = St('bark', srgb('#a8947a'), smooth=0)
    x0, y0 = -w / 2 + .35, d / 2 - .55
    if lod == 0:
        for r in range(5):
            for i in range(7):
                c = g.uniform(.7, 1.25)
                k = (x0 + .1 + i * .22 + (r % 2) * .1, y0 + g.uniform(-.05, .05), .1 + r * .175)
                q = Part().cyl((0, -.42, 0), (0, .42, 0), .105, .095, n=5, st=St('bark', srgb('#a08a70') * c), turn=g.uniform(0, 6))
                q.poly([(.10 * math.cos(a), -.42, .10 * math.sin(a)) for a in np.arange(5) * 1.257], St('wood', srgb('#c9a878') * c))
                p += q.move(*k)
    else:
        p.box((x0 + .85, y0, 0), (1.8, .8, .95), st, skip='B')
    cane = St('weave', srgb('#b79c68'), smooth=60)
    x, y = w * .22, d * .18
    if lod == 0:                                         # the hen basket is a dome of split bamboo
        p.lathe([(.46, 0), (.47, .22), (.38, .44), (.20, .56), (.11, .60)], 12, cane, (x, y, 0))
        p.lathe([(.09, .60), (.13, .66), (.09, .67)], 8, cane.but(tint=cane.tint * .7), (x, y, 0))
        for i, (dx, dy, r, h) in enumerate(((1.0, .5, .23, .62), (1.55, .35, .19, .50))):
            p.lathe([(r * .6, 0), (r, h * .35), (r * .95, h * .7), (r * .55, h * .93), (r * .62, h)], 10, St('render', srgb('#6d4a35'), smooth=60), (x + dx, y + dy, 0))
        p.box((-w * .05, -d * .22, .40), (1.6, .30, .05), OLDWOOD.but(rot=True)); p.box((-w * .05 - .6, -d * .22, 0), (.08, .26, .40), TIMBER, skip='TB'); p.box((-w * .05 + .6, -d * .22, 0), (.08, .26, .40), TIMBER, skip='TB')
    else:
        p.lathe([(.46, 0), (.40, .42), (.12, .62)], 6, cane, (x, y, 0))


def thai(lod, w=12., d=7., roof='tile', bays=4, deck='W', gallery=0., seed=1, wall=None, cloths=(), rise=3.55, floor=1.8, lean=False):
    """
    Stilt house: three rows of thick posts on field stones, plank walls between them, windows down to the floor with bars, a deck
    for drying at one end, stairs at both ends (seven steps for the men, nine for the women), a wide roof hipped at both ends.
    """
    p = Part()
    g = np.random.default_rng(seed)
    wst = wall or OLDWOOD
    f = floor
    s = -1 if deck == 'W' else 1
    ov, eave = 1.15, f + 1.62
    ex, ey = w / 2 + ov, d / 2 + ov
    rl = max(.9, ex - ey * .92)
    at = ring_roof(p, ex, ey, rl, eave, eave + rise + (.45 if roof == 'thatch' else 0), roof, lod, seed)
    thick = ROOFS[roof][1]
    ztop = min(at(0, d / 2), at(w / 2, 0)) - thick - .02
    y0 = -d / 2 + gallery
    # Posts, footings, beams and joists.
    for x in np.linspace(-w / 2 + .12, w / 2 - .12, bays + 1 if lod < 2 else 3):
        for y in np.linspace(-d / 2 + .12, d / 2 - .12, 3 if lod == 0 else 2):
            top = f - .1
            if gallery and y < -d / 2 + .2 and lod < 2:
                top = at(x, y) - thick
            p.cyl((x, y, -1.4), (x + g.uniform(-.03, .03), y, top), .14, .12, n=(8, 4, 3)[lod], st=POST.but(tint=POST.tint * g.uniform(.85, 1.1)))
            if lod == 0:
                p.frustum((x, y, -.3), (.62, .56), (.42, .40), .44, STONE, skip='B')
    p.box((0, 0, f - .26), (w + .10, d + .10, .20), BEAM, skip='T')
    p.box((0, 0, f - .06), (w + .22, d + .22, .06), OLDWOOD.but(rot=True), skip='B')
    if lod == 0:
        for x in np.linspace(-w / 2 + .5, w / 2 - .5, int(w / .9)):   # ends of the joists
            p.box((x, 0, f - .15), (.09, d + .34, .09), BEAM, skip='TB')
    # Walls between the posts.
    h = House(w=w, d=d, h=1.9, wall='plank', floor=f, seed=seed, roof='tile')
    n = bays - 1 if bays > 3 else bays
    span = w / bays
    for i in range(bays):
        x = -w / 2 + span * (i + .5)
        if i == (0 if s < 0 else bays - 1) and not gallery:
            h.holes.append(Hole('S', x, 'open', .95, 1.72, .02))
        elif i == bays // 2 and gallery:
            h.holes.append(Hole('S', x, 'open', 1.1, 1.75, .02))
        else:
            h.holes.append(Hole('S', x, 'bars', .95, 1.35, .22))
        if i % 2 == 0:
            h.holes.append(Hole('N', x, 'shutter' if i else 'bars', .85, 1.1, .4))
    h.holes += [Hole('W', 0, 'open' if s < 0 else 'bars', .95, 1.7 if s < 0 else 1.2, .02 if s < 0 else .3), Hole('E', 0, 'open' if s > 0 else 'bars', .95, 1.7 if s > 0 else 1.2, .02 if s > 0 else .3)]
    hx, hy = w / 2, d / 2
    for face, (a, b) in {'S': ((-hx, y0), (hx, y0)), 'E': ((hx, y0), (hx, hy)), 'N': ((hx, hy), (-hx, hy)), 'W': ((-hx, hy), (-hx, y0))}.items():
        if lod == 2:
            break
        h._wall(p, face, a, b, f, min(ztop, f + 2.6) if face != 'S' or not gallery else min(at(0, y0) - thick - .02, f + 2.6), wst, lod, g)
        if lod == 0:                                     # posts and plates show between the planks
            l = np.linalg.norm(np.subtract(b, a)); t = np.subtract(b, a) / l
            for u in np.linspace(0, l, max(3, int(l / span) + 1)):
                c = np.add(a, t * u)
                p.box((c[0], c[1], f), (.17, .17, min(ztop, f + 2.5) - f), TIMBER, skip='TB')
            c = np.add(a, b) / 2
            for z in (f + 1.92, f + .02):
                p.box((c[0], c[1], z), (abs(b[0] - a[0]) + .14, abs(b[1] - a[1]) + .14, .13), BEAM)
    if lod == 2:
        p.box((0, (y0 + hy) / 2, f), (w, hy - y0, ztop - f), wst.but(tint=wst.tint * .62), skip='TB')
    # The deck in the open air, with split bamboo to dry rice, cloth and maize on.
    dx, dd = 2.7, d * .62
    dc = (s * (w / 2 + dx / 2), -d / 2 + dd / 2 + .1)
    p.box((dc[0], dc[1], f - .12), (dx, dd, .08), SPLIT)
    p.box((dc[0], dc[1], f - .24), (dx - .1, dd - .1, .12), BEAM, skip='T')
    for x in (s * (w / 2 + dx - .14), s * (w / 2 + dx * .45)) if lod == 0 else (s * (w / 2 + dx - .14),):
        for y in (dc[1] - dd / 2 + .14, dc[1] + dd / 2 - .14):
            p.cyl((x, y, -1.4), (x, y, f - .2), .10, .09, n=(7, 4, 3)[lod], st=POST)
            if lod == 0:
                p.frustum((x, y, -.3), (.5, .46), (.34, .32), .42, STONE, skip='B')
    if lod < 2:
        xo, ya, yb = s * (w / 2 + dx - .08), dc[1] - dd / 2 + .06, dc[1] + dd / 2 - .06
        railing(p, (xo, ya), (xo, yb), f - .04, lod)
        railing(p, (xo, yb), (s * (w / 2 + .1), yb), f - .04, lod)
        railing(p, (s * (w / 2 + 1.35), ya), (s * (w / 2 + .1), ya), f - .04, lod)
        if gallery:
            railing(p, (-w / 2 + .1, -d / 2 + .06), (w / 2 - .1, -d / 2 + .06), f, lod)
    stairs(p, s * (w / 2 + 2.0), dc[1] - dd / 2, f - .04, 9, lod)
    stairs(p, -s * (w / 2 + .05), d * .12, f, 7, lod, turn=-s * 90)
    if lod < 2:
        khau_cut(p, -rl - .05, at(rl, 0), lod); khau_cut(p, rl + .05, at(rl, 0), lod)
    under_floor(p, w, d, f, lod, g, seed)
    if lod < 2:
        for i, (name, u, wide, long) in enumerate(cloths):  # blankets and skirts over the rail of the deck
            x = s * (w / 2 + dx - .02)
            y = dc[1] - dd / 2 + .3 + u
            r = (0, -wide * s, 0) if s < 0 else (0, wide, 0)
            cloth(p, name, (x + s * .05, y + (wide if s < 0 else 0) * 1, f + .88 - long), (0, -wide, 0) if s < 0 else (0, wide, 0), (0, 0, long), 3 if lod == 0 else 1, 3 if lod == 0 else 1, .05, pinned='top')
    if lean and lod < 2:                                 # a sheet roof over the wash place at the back
        t = St('tin', srgb('#a9765a'), smooth=0)
        x0, x1 = -s * (w / 2 - .3) - 1.8, -s * (w / 2 - .3) + 1.8
        sheet(p, x0, x1, hy + 3.1, f + .35, hy + .9, f + 1.15, t)
        for x in (x0 + .2, x1 - .2):
            p.cyl((x, hy + 2.9, -1.0), (x, hy + 2.9, f + .36), .07, .06, n=(6, 3)[lod], st=POST)
        p.box(((x0 + x1) / 2, hy + 3.0, 0), (x1 - x0, .08, 1.5), wst.but(tint=wst.tint * .9))
    if lod == 0:
        p.cut(2, [f + .35, f + .9], lambda q: q.surf == 'plank' and np.ptp(q.p[:, 2]) > 1.2)
        p.shade(lambda q: 1 - .22 * ramp(f + .5, f, q[:, 2]) * (q[:, 2] > f - .02))
        p.wear(lambda q, fc: .35 * ramp(.5, .85, fbm(q, 1.6, seed)) if fc.surf not in ('bamboo', 'weave') else np.zeros(len(q)))
    return p


NUT, PALE, SMOKED = St('plank', (.98, .80, .64), moss=.03), St('plank', (1.1, 1.0, .88), moss=.05), St('plank', (.78, .70, .62), moss=.04)
VARIANTS = {
    'thai_a': dict(w=9., d=6., roof='tile', bays=3, seed=3, wall=NUT, rise=3.2, cloths=(('brocade', .2, .95, 1.05),)),
    'thai_a_straw': dict(w=9., d=6., roof='thatch', bays=3, seed=5, wall=SMOKED, deck='E', rise=3.2, cloths=(('batik', .5, .9, .8),)),
    'thai_b': dict(w=12., d=7., roof='fibro', bays=4, seed=8, wall=OLDWOOD, gallery=1.3, lean=True, cloths=(('brocade', .3, 1.0, 1.1), ('batik', 1.6, .9, .8))),
    'thai_b_tile': dict(w=12., d=7., roof='tile', bays=4, seed=11, wall=PALE, deck='E', gallery=1.3, cloths=(('brocade', 1.2, 1.0, 1.1),)),
    'thai_c': dict(w=15., d=8., roof='thatch', bays=5, seed=13, wall=SMOKED, gallery=1.4, rise=3.75, cloths=(('brocade', .6, 1.1, 1.2), ('brocade', 2.0, .9, .9))),
    'thai_c_grey': dict(w=15., d=8., roof='fibro', bays=5, seed=17, wall=NUT, deck='E', gallery=1.4, rise=3.75, lean=True, cloths=(('batik', .6, .9, .8),)),
}
for name, o in VARIANTS.items():
    finish(name, *(thai(i, **o) for i in range(3)), reach=2.6)


# ------------------------------------------------------------------------------------------------ Hmông

housekit.ROOFS['fibro'] = (St('shingle', (1, 1, 1), smooth=20), .05, 0, .09)
housekit.WALLS['plank'] = St('plank', (.74, .68, .62), moss=.08)


def mong(lod, w, d, holes, seed, shed=0):
    """Low house of upright planks between posts, three bays, two doors, a roof of split boards held down by poles and stones, a pad edged with field stones."""
    h = House(w=w, d=d, h=2.25, wall='plank', gable='plank', roof='fibro', rise=1.95, eaves=(1.15, .95, .75), floor=.36, holes=holes, posts=4, seed=seed)
    p = h.build(lod)
    g = np.random.default_rng(seed)
    if lod < 2:
        ye, _, _, at = h._slope(h.floor + h.h)
        for s in (-1, 1):                                # poles laid across the boards
            y = s * ye * .56
            z = at(y) + .03
            for x0, x1 in ((-w / 2 - .5, .3), (-.2, w / 2 + .5)):
                p.cyl((x0, y, z - h._sink(x0, lod)), (x1, y + g.uniform(-.1, .1), z - h._sink(x1, lod) + .03), .05, .04, n=(6, 3)[lod], st=POST, caps='01')
        if lod == 0:
            st = St('shingle', (1, 1, 1))
            for i in range(16):                          # boards that have come loose or were pushed in later
                s = 1 if g.random() < .5 else -1
                t, x = g.integers(0, 6) * .143 + .02, g.uniform(-w / 2 - .4, w / 2 + .4)
                y0, y1 = s * ye * (1 - t) , s * ye * (1 - t - .24)
                o = .05 + g.uniform(0, .05)
                wd = g.uniform(.10, .19)
                z0, z1 = at(y0) - h._sink(x, 0) + o + .02, at(y1) - h._sink(x, 0) + .035
                q = [(x - wd, y0, z0), (x + wd, y0, z0), (x + wd, y1, z1), (x - wd, y1, z1)]
                k = st.but(tint=np.array([1, 1, 1]) * g.uniform(.7, 1.18), off=(g.uniform(0, 2), g.uniform(0, 2)))
                p.add(q if s < 0 else q[::-1], k)
                e = [(a[0], a[1], a[2] - .04) for a in q[:2]]
                p.add([e[0], e[1], q[1], q[0]] if s < 0 else [e[1], e[0], q[0], q[1]], k.but(tint=k.tint * .4))
            for i in range(10):                          # stones on the poles
                s = 1 if i % 2 else -1
                x, y = -w / 2 + .3 + i * (w - .6) / 9 + g.uniform(-.2, .2), s * ye * .56
                r = g.uniform(.10, .16)
                p.lathe([(.01, 0), (r, r * .35), (r * .8, r * .8), (.01, r)], 6, St('fieldstone', (.9, .88, .84), smooth=70), (x, y, at(y) + .05 - h._sink(x, 0)))
        # Firewood under the eaves, a water butt, hoes.
        x0 = w / 2 - 2.3
        if lod == 0:
            for r in range(6):
                for i in range(9):
                    c = g.uniform(.7, 1.25)
                    q = Part().cyl((0, -.30, 0), (0, .30, 0), .1, .092, n=5, st=St('bark', srgb('#9c876e') * c), turn=g.uniform(0, 6))
                    q.poly([(.096 * math.cos(a), -.30, .096 * math.sin(a)) for a in np.arange(5) * 1.257], St('wood', srgb('#c4a376') * c))
                    p += q.move(x0 + i * .2 + (r % 2) * .1, -d / 2 - .38 + g.uniform(-.04, .04), .46 + r * .175)
            p.lathe([(.24, .36), (.30, .75), (.27, 1.15), (.29, 1.18)], 12, St('wood', srgb('#7e6b52'), rot=True, smooth=50), (-w / 2 + .55, -d / 2 - .42, 0))
        else:
            p.box((x0 + .85, -d / 2 - .38, .36), (1.9, .6, 1.05), St('bark', srgb('#9c876e')), skip='B')
    if shed:                                             # lean-to for the animals at the end of the house
        st = St('shingle', (.92, .92, .92))
        s = shed
        a, b = s * (w / 2 + .1), s * (w / 2 + 2.9)
        q = [(a, -d * .34, 2.25), (b, -d * .34, 1.55), (b, d * .40, 1.55), (a, d * .40, 2.25)]
        q = q if s > 0 else q[::-1]
        p.add([(c[0], c[1], c[2] + .06) for c in q], st.but(rot=True))
        p.add([c for c in q][::-1], BEAM.but(tint=BEAM.tint * .4))
        p.box((s * (w / 2 + 2.6), .1, -1.2), (.10, d * .66, 2.75), housekit.WALLS['plank'], skip='TB')
        p.box((s * (w / 2 + 1.4), d * .36, -1.2), (2.4, .10, 3.0), housekit.WALLS['plank'], skip='TB')
    return p


finish('mong_a', *(mong(i, 11., 6., [Hole('S', 0, 'door', 1.25, 1.85), Hole('S', -3.4, 'shutter', .7, .7, 1.0), Hole('S', 3.2, 'bars', .7, .7, 1.0), Hole('W', -.6, 'open', .95, 1.75), Hole('N', 2, 'shutter', .6, .6, 1.1)], 21, 1) for i in range(3)), reach=2.4)
finish('mong_b', *(mong(i, 9.6, 5.4, [Hole('S', .6, 'open', 1.2, 1.85), Hole('S', -2.9, 'bars', .7, .7, 1.0), Hole('E', .5, 'door', .9, 1.75)], 27, 0) for i in range(3)), reach=2.4)


# ------------------------------------------------------------------------------------------------ field huts

def field_hut(lod, tin=False, seed=1):
    """Shelter for the harvest: four crooked posts, a floor of split bamboo at one metre, low mats against the wind on two sides, a steep little roof."""
    p = Part()
    g = np.random.default_rng(seed)
    a = 1.3
    n = (7, 4, 3)[lod]
    ze, zr = 2.35, 3.6
    for sx in (-1, 1):
        for sy in (-1, 1):
            b = (sx * a + g.uniform(-.06, .06), sy * a + g.uniform(-.06, .06))
            m = (b[0] * .99 + g.uniform(-.04, .04), b[1] * .99, 1.2)
            p.cyl((b[0], b[1], -.9), m, .085, .075, n=n, st=POST); p.cyl(m, (sx * a * .96, sy * a * .96, ze + .22), .075, .06, n=n, st=POST)
    p.box((0, 0, .94), (2 * a + .3, 2 * a + .2, .06), SPLIT)
    if lod < 2:
        for y in (-a, a):
            p.cyl((-a - .3, y, .88), (a + .3, y, .88), .055, n=(6, 3)[lod], st=POST, caps='01' if lod == 0 else '')
        for y in (-a, a):
            p.cyl((-a - .5, y * .98, ze + .16), (a + .5, y * .98, ze + .16), .05, n=(6, 3)[lod], st=POST, caps='01' if lod == 0 else '')
    mat = St('weave', srgb('#a88f5e'))
    for f in ([(-a, a, 1.0), (a, a, 1.0), (a, a, 1.95), (-a, a, 1.80)], [(-a, -a, 1.0), (-a, a, 1.0), (-a, a, 1.80), (-a, -a * .2, 1.72), (-a, -a, 1.45)]):
        p.poly(f, mat.but(tint=mat.tint * .8)); p.poly(f[::-1], mat)
    # Ladder of three rungs, a bundle of straw to sit on, a basket.
    if lod == 0:
        for sx in (-.22, .22):
            p.cyl((.55 + sx, -a - .55, -.05), (.55 + sx, -a - .02, 1.12), .032, .028, n=5, st=POST, caps='1')
        for t in (.25, .5, .75):
            p.cyl((.28, -a - .55 + .53 * t, 1.1 * t), (.82, -a - .55 + .53 * t, 1.1 * t), .024, n=5, st=POST, caps='01')
        p.lathe([(.20, 1.0), (.27, 1.28), (.29, 1.44), (.27, 1.44), (.20, 1.1)], 10, St('weave', srgb('#c0a46a'), smooth=60), (-.7, .55, 0))
        rows = [[(.45 + .72 * r * math.cos(a), .5 + .52 * r * math.sin(a), 1.0 + .30 * (1 - r * r) + (.10 * fbm(np.array([[3 * r * math.cos(a), 3 * r * math.sin(a), 0]]), .8, seed)[0] if r else .06)) for a in np.linspace(0, 2 * np.pi, 11)] for r in (1, .66, .3)]
        p.grid(rows, St('straw', (.95, .9, .8), smooth=70)); p.poly(rows[-1][:-1], St('straw', (.95, .9, .8), smooth=70))
    # Roof.
    ex, ey = a + .55, a + .62
    if tin:
        st, th = St('tin', srgb('#a4694c'), smooth=15), .02
    else:
        st, th = St('thatch', (1.0, .95, .86), moss=.06, smooth=60), .20
    nx, ny = ((4, 3), (1, 1), (1, 1))[lod]
    for s in (-1, 1):
        rows = []
        for j in range(ny + 1):
            t = j / ny
            row = []
            for i in range(nx + 1):
                x = (-ex + 2 * ex * i / nx) * -s
                z = ze - .12 + (zr - ze + .12) * t
                q = np.array([x, s * ey * (1 - t), z])
                if lod == 0:
                    q[2] += (.05 if tin else .10) * (fbm(q[None], .9, seed)[0] - .5)
                row.append(q)
            rows.append(row)
        run = math.hypot(ey, zr - ze)
        uv = np.array([[((-ex + 2 * ex * i / nx), run * j / ny) for i in range(nx + 1)] for j in range(ny + 1)])
        if tin and lod == 0:                             # single sheets, each lying a little differently
            for i in range(nx):
                q = [rows[0][i], rows[0][i + 1], rows[-1][i + 1], rows[-1][i]]
                o = np.array([0, 0, .015 * (i % 2)])
                hang = np.array([0, s * g.uniform(-.05, .14), 0]); hang[2] = -abs(hang[1]) * .5 * np.sign(hang[1] * s)
                q = [q[0] + hang + o, q[1] + hang + o, q[2] + o, q[3] + o]
                c = st.but(tint=(srgb('#a4694c'), srgb('#8f8a84'), srgb('#93503a'), srgb('#a87a5c'))[(i + (s > 0)) % 4], off=(g.uniform(0, 2), 0))
                p.add(q, c, uv=[(0, 0), (.93, 0), (.93, run), (0, run)]); p.add([v - (0, 0, .015) for v in q][::-1], c.but(tint=c.tint * .35))
        else:
            p.grid(rows, st, uv=uv)
            if lod < 2:
                low = [[q - (0, 0, th) for q in r] for r in rows]
                p.grid(low, St('bamboo', (.3, .26, .2)) if not tin else st.but(tint=st.tint * .35), flip=True)
                p.grid([[q - (0, 0, g.uniform(0, .10) if lod == 0 and not tin else 0) for q in low[0]], rows[0]], st.but(tint=st.tint * .6, smooth=0))
                if not tin:
                    for i in (0, -1):
                        e = [r[i] for r in rows]; l = [r[i] for r in low]
                        f = l + e[::-1]
                        f = f if (newell(np.array(f))[0] > 0) == (e[0][0] > 0) else f[::-1]
                        p.poly(f, st.but(tint=st.tint * .6, smooth=0))
    if lod < 2:
        k = St('thatch', (.72, .67, .6), smooth=60) if not tin else st
        sec = [(.26, -.16), (.14, .07), (-.14, .07), (-.26, -.16)] if not tin else [(.2, -.12), (0, .03), (-.2, -.12)]
        p.sweep([(-ex - .04, 0, zr), (0, 0, zr + .02), (ex + .04, 0, zr)] if lod == 0 else [(-ex, 0, zr), (ex, 0, zr)], sec, k, closed=False)
    return p


finish('field_hut', *(field_hut(i, False, 31) for i in range(3)), reach=1.8)
finish('field_hut_tin', *(field_hut(i, True, 34) for i in range(3)), reach=1.8)
book.save()
