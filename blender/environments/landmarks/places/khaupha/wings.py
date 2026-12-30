"""
Tandem paragliders over the pass: the wing, the two people under it, a wing spread on the grass.
  blender/environments/landmarks/build.sh places/khaupha/wings.py
Flies towards -Y. The origin is the point between the two carabiners; the wing stands 7 m above it. The lines are drawn by the
game (src/tracks/khaupha/paragliders.ts), which needs their ends: they are written to src/tracks/khaupha/rigging.json.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from kit import *  # noqa: E402,F403
from bodies import *  # noqa: E402,F403

book = Book('wings', place='khaupha')
SPAN, HEIGHT, CELLS = 11.0, 7.0, 46


def place_on_span(u):
    """u -1..1 along the wing: middle of the chord line (x, z), tilt of the rib, chord, how far the nose is swept back."""
    # The wing hangs as an arc: flat in the middle, steep at the ears.
    a = u * (.62 + .36 * abs(u) ** 2.2)
    steps = np.linspace(0, abs(u), 24)
    ang = steps * (.62 + .36 * steps ** 2.2)
    ds = np.diff(steps) * SPAN / 2
    x = float((np.cos(ang[:-1]) * ds).sum()) * np.sign(u)
    z = HEIGHT - float((np.sin(ang[:-1]) * ds).sum())
    chord = 2.95 * (1 - .60 * abs(u) ** 2.6) * (1 if abs(u) < .985 else .82)
    return x, z, a, chord, .72 * abs(u) ** 2.4


def rib(c, top):
    """Height of the profile over the chord at c = 0 nose .. 1 tail, as a share of the chord."""
    t = 5 * .165 * (.2969 * math.sqrt(max(c, 0)) - .126 * c - .3516 * c * c + .2843 * c ** 3 - .1036 * c ** 4)
    camber = .045 * math.sin(math.pi * min(1, c * 1.08)) ** .8 if c > 0 else 0
    return camber + t if top else camber - t * .42


def wing(lod):
    p = Part()
    uv = print_uv('wing=wing_star')
    per = (2, 1, 1)[lod]
    cells = (CELLS, 16, 7)[lod]
    top = ((0, .015, .06, .16, .32, .55, .80, 1.0), (0, .05, .28, .62, 1.0), (0, .25, 1.0))[lod]
    low = ((.035, .10, .35, .70, 1.0), (.04, .4, 1.0), (.04, 1.0))[lod]
    m = cells * per
    def corner(j, c, upper):
        u = -1 + 2 * j / m
        x, z, a, chord, sweep = place_on_span(np.clip(u, -.999, .999))
        h = rib(c, upper) * chord
        if lod == 0 and j % per:                          # the cloth between two ribs bulges with the air in it
            h += (.050 if upper else -.034) * min(1, chord / 2.2) * math.sin(math.pi * min(1, .12 + c * .9)) ** .6
        # Brakes pull the tail down a little.
        h -= .035 * chord * max(0, c - .75) / .25 * (1 - abs(u) ** 3)
        return np.array([x + math.sin(a) * h, sweep + c * chord - .30 * 2.95, z + math.cos(a) * h])
    for upper, cs in ((True, top), (False, low)):
        for k in range(len(cs) - 1):
            for j in range(m):
                q, t, w = [], [], []
                for jj, c in ((j, cs[k]), (j + 1, cs[k]), (j + 1, cs[k + 1]), (j, cs[k + 1])):
                    q.append(corner(jj, c, upper))
                    s = jj / m
                    t.append(uv[3] + s * (uv[2] - uv[3]) + c * (uv[0] - uv[3]))
                    w.append((.02 * c * c, s * 3 + c, 1, 0))
                st = St('paint', (1, 1, 1) if upper else (.86, .86, .86), smooth=(38, 60, 80)[lod])
                p.add(q if upper else q[::-1], st, uv=np.array(t if upper else t[::-1]), wind=np.array(w if upper else w[::-1]))
    # The open mouths of the cells under the nose.
    if lod < 2:
        for j in range(cells):
            u0, u1 = j * per, (j + 1) * per
            a, b = corner(u0, .004, True), corner(u1, .004, True)
            c, d = corner(u1, .035, False), corner(u0, .035, False)
            f = .10
            q = [a + (b - a) * f, a + (b - a) * (1 - f), d + (c - d) * (1 - f), d + (c - d) * f]
            p.add(q[::-1], St('paint', (.05, .05, .06)), uv=np.tile(uv[0] + .3 * (uv[2] - uv[0]), (4, 1)), wind=np.tile((0, 0, .2, 0), (4, 1)))
            if lod == 0:
                r = [a, b, c, d]
                p.add([v + (0, .012, .0) for v in r][::-1], St('paint', (.8, .8, .8)), uv=np.array([uv[3], uv[2], uv[2], uv[3]]) * .98 + uv[0] * .02, wind=np.tile((0, 0, .9, 0), (4, 1)))
    # Stabilisers: the ears end in an upright fin.
    if lod < 2:
        for s in (-1, 1):
            x, z, a, chord, sweep = place_on_span(s * .999)
            d = np.array([math.cos(a * 1) * s * .10 + 0, 0, -math.sin(abs(a)) * .55])
            f = [np.array([x, sweep - .30 * 2.95 + .05, z]), np.array([x, sweep - .30 * 2.95 + chord, z])]
            q = [f[0], f[1], f[1] + d * .55, f[0] + d + (0, .18, 0)]
            t = [uv[3], uv[0], uv[0] + .03 * (uv[1] - uv[0]), uv[3] + .03 * (uv[2] - uv[3])] if s < 0 else [uv[2], uv[1], uv[1] - .03 * (uv[1] - uv[0]), uv[2] - .03 * (uv[2] - uv[3])]
            p.add(q if s > 0 else q[::-1], St('paint', (.9, .9, .9)), uv=np.array(t if s > 0 else t[::-1]), wind=np.tile((0, 0, 1, 0), (4, 1)))
    return p


def rigging():
    """
    Ends of the lines [(from, to, width in mm)]: on each side a riser with three rows; a line runs up to a fork and three
    thinner ones on from there to the wing. The brakes fan out to the tail.
    """
    out = []
    to_game = lambda v: [round(float(v[0]), 3), round(float(v[2]), 3), round(float(-v[1]), 3)]
    def foot(u, c):
        x, z, a, chord, sweep = place_on_span(u)
        h = rib(c, False) * chord
        return np.array([x + math.sin(a) * h, sweep + c * chord - .30 * 2.95, z + math.cos(a) * h])
    for s in (-1, 1):
        root = np.array([s * .24, .0, .50])
        for row, c in enumerate((.10, .34, .62)):
            r = root + (0, -.03 + row * .05, 0)
            for g in ((.08, .20, .32), (.42, .53, .64), (.73, .82, .91)):
                feet = [foot(s * u, c) for u in g]
                fork = r + (np.mean(feet, 0) - r) * .66
                out.append((to_game(r), to_game(fork), 2.0))
                out += [(to_game(fork), to_game(f), 1.3) for f in feet]
        r = np.array([s * .30, .16, .62])                # brakes, held in the hands of the pilot
        feet = [foot(s * u, .985) for u in (.18, .38, .58, .76)]
        fork = r + (np.mean(feet, 0) - r) * .7
        out.append((to_game(r), to_game(fork), 1.8))
        out += [(to_game(fork), to_game(f), 1.2) for f in feet]
    return out


def crew(lod):
    """Passenger in front, pilot behind and a little higher, both sitting in their harnesses; legs out in front, hands at the brakes."""
    p = Part()
    w = (1.0, 1.1, 1.35)[lod]
    looks = [St('cloth', srgb('#23415f') * 1.5), St('cloth', srgb('#c23a1c') * 1.3), St('cloth', srgb('#2a2b2f') * 1.5), St('render', srgb('#b98566')), St('paint', srgb('#ece8de')), St('paint', srgb('#e0a019')), St('cloth', srgb('#3a3d43') * 1.4)]
    S = []
    def person(at, jacket, helmet, arms):
        o = np.asarray(at, float)
        P = lambda x, y, z: o + (x, y, z)
        S.append(limb(P(0, .02, -.22), P(0, .12, .20), .155, .165, jacket, .06))
        S.append(limb(P(0, .10, .30), P(0, .07, .40), .06, .055, 3, .03))
        S.append(blob(P(0, .05, .52), (.125, .145, .145), helmet, .02))
        S.append(blob(P(0, -.045, .485), (.075, .06, .075), 3, .01))
        for s in (-1, 1):
            hip, knee = P(s * .10, -.02, -.26), P(s * .13, -.44, -.20)
            foot = P(s * .12, -.62, -.60)
            S.append(limb(hip, knee, .092 * w, .070 * w, 2, .04)); S.append(limb(knee, foot, .066 * w, .048 * w, 2, .02)); S.append(limb(foot, foot + (0, -.13, .015), .052 * w, .042 * w, 6, .02))
            hand = arms(s, o)
            elbow = (P(s * .20, .08, .18) + hand) / 2 + (s * .10, .02, -.06)
            S.append(limb(P(s * .19, .10, .19), elbow, .062 * w, .050 * w, jacket, .03)); S.append(limb(elbow, hand, .046 * w, .036 * w, jacket, .02)); S.append(blob(hand, (.045, .045, .05), 3, .01))
    person((0, -.36, -.18), 0, 4, lambda s, o: np.array([s * .22, -.30, .40]))
    person((0, .28, -.02), 1, 5, lambda s, o: np.array([s * .30, .14, .60]))
    # Harness of the pilot with the airbag behind and under it, seat of the passenger.
    S.append(blob((0, .52, -.16), (.23, .22, .36), 6, .06)); S.append(blob((0, .28, -.36), (.23, .34, .13), 6, .06)); S.append(blob((0, -.32, -.52), (.21, .27, .09), 6, .04)); S.append(blob((0, -.10, -.30), (.19, .09, .26), 6, .04))
    grow(p, S, (2100, 520, 130)[lod], looks, voxel=.018 if lod == 0 else .024)
    web = St('cloth', srgb('#1d1e22') * 1.5)
    for s in (-1, 1):                                    # spreader bar and risers
        for a, b, r in (((s * .24, -.34, -.10), (s * .24, 0, .06), .018), ((s * .24, .30, .02), (s * .24, 0, .06), .018), ((s * .24, 0, .04), (s * .24, -.03, .52), .014), ((s * .24, .0, .04), (s * .24, .08, .52), .014)):
            p.cyl(a, b, r * w, n=(5, 3, 3)[lod], st=web)
    return p


def spread(lod):
    """The wing lies on the grass, its belly up, nose away from the wind, folds where the air has gone out of it. The harness lies behind."""
    p = Part()
    uv = print_uv('wing=wing_star')
    nx, ny = ((40, 8), (14, 4), (5, 2))[lod]
    rows, U, W = [], [], []
    for j in range(ny + 1):
        r, t, w = [], [], []
        for i in range(nx + 1):
            u, c = -1 + 2 * i / nx, j / ny
            chord = 2.95 * (1 - .60 * abs(u) ** 2.6)
            x = u * 5.1
            y = (c - .4) * chord + 1.5 * u * u - .4
            f = 1 if lod < 2 else 0
            fold = .11 * f * max(0, math.sin(u * 23 + 3 * c + 2 * math.sin(u * 5))) * (1 - .5 * c) + .10 * f * fbm(np.array([[x, y, 0]]), .7, 6)[0]
            edge = min(1, 6 * min(c, 1 - c) + .1) * min(1, (1 - abs(u)) * 9 + .05)
            r.append((x, y, .03 + fold * edge + .05 * edge)); t.append(uv[3] + (i / nx) * (uv[2] - uv[3]) + c * (uv[0] - uv[3])); w.append((.015 * edge, u * 2 + c * 1.3, .55, 0))
        rows.append(r); U.append(t); W.append(w)
    p.grid(rows, St('paint', (.92, .92, .92), smooth=70), uv=np.array(U), wind=np.array(W))
    if lod < 2:
        g = np.random.default_rng(3)
        q = Part().lathe([(.18, 0), (.30, .10), (.30, .34), (.16, .52), (.02, .56)], (12, 6)[lod], St('cloth', srgb('#3a3d43') * 1.4, smooth=70))
        p += q.size(1.25, .85, .62).turn(20).move(.4, 6.2)
        q = Part().lathe([(.16, 0), (.24, .10), (.22, .26), (.02, .40)], (10, 6)[lod], St('cloth', srgb('#c23a1c') * 1.2, smooth=70))
        p += q.size(1.3, .8, .8).turn(-50).move(.95, 6.35)
        line = St('cloth', srgb('#8a8a80') * 1.3)
        for i in range(14 if lod == 0 else 6):
            u = -1 + 2 * (i + .5) / (14 if lod == 0 else 6)
            a, b = np.array([u * 4.6, 1.7 + 1.4 * u * u, .05]), np.array([.4 + u * .2, 6.0, .10])
            m = (a + b) / 2 + (g.uniform(-.25, .25), g.uniform(-.1, .1), -.02)
            for c, d in ((a, m), (m, b)):
                s = np.cross(d - c, Z); s *= .004 / np.linalg.norm(s)
                p.add([c - s, d - s, d + s, c + s][::-1] if newell(np.array([c - s, d - s, d + s, c + s]))[2] < 0 else [c - s, d - s, d + s, c + s], line)
    return p


book.put('glider_wing', *(wing(i) for i in range(3)), bake=False)
book.put('glider_crew', *(crew(i) for i in range(3)), ground=None, rays=32, reach=.7)
book.put('glider_spread', *(spread(i) for i in range(3)), reach=.6)
book.save()
lines = rigging()
(ROOT / 'src/tracks/khaupha/rigging.json').write_text(json.dumps(lines, separators=(',', ':')))
print(f'{len(lines)} lines')
