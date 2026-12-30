"""
Rammed-earth houses of the H'Mông on the karst plateau, 12 x 6 m, ridge at 5.2 m.
  blender/environments/landmarks/build.sh places/mapileng/houses.py

house_a      yin-yang tiles, porch on four posts, two doors, maize under the eaves
house_b      yin-yang tiles, no posts, kitchen under a lower roof at the east end
house_c      fibre-cement roof with stones on it, plank gables, a ladder to the loft
house_*_m    the same three built the other way round
Front to -Y, origin on the ground in the middle of the main room. The plinth reaches 1.5 m into the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import housekit                      # noqa: E402
from housekit import *               # noqa: E402,F403
from stone import rock               # noqa: E402

book = Book('houses', place='mapileng')
EARTH = St('rammed', (1.0, .98, .95), moss=.02)
TILES = St('yinyang', (1.0, 1.0, 1.0), moss=.05, smooth=40)
WOODEN = St('plank', (.86, .80, .74))
SHADE = St('paint', (.010, .009, .008))
housekit.WALLS['earth'] = EARTH
housekit.ROOFS['greytile'] = (TILES, .13, .26, .15)
housekit.ROOFS['fibro'] = (St('fibro', (.95, .95, .95), moss=.12, smooth=25), .03, 0, .09)
housekit.STONE = St('drystone', (.98, .97, .95), moss=.10)
housekit.POST = St('wood', srgb('#6f5c48'), rot=True, smooth=60)
THICK = .46


class Earth(House):
    """Walls of rammed earth: cut into a net, so that light and wear have corners to live on; they lean in a little, and no edge is sharp."""

    def _wall(self, p, face, a, b, z0, z1, st, lod, g, clip=None):
        if clip is not None and clip[0] > 0:
            raise ValueError('no hips here')
        a, b = np.array([*a, 0.]), np.array([*b, 0.])
        l = np.linalg.norm(b - a)
        t = (b - a) / l
        n = np.array([t[1], -t[0], 0.])
        seed = self.seed + 'SENW'.index(face) * 7
        soft = lambda u, z: (0 if lod else .045 * (fbm(np.array([[u, seed * 3.1, z]]), 1.3, seed)[0] - .5)) - .012 * (z - z0)
        at = lambda u, z, out=0.: a + t * u + n * (out + soft(u, z)) + (0, 0, z)
        top = lambda u: z1 - (self._sink(u - l / 2, lod) if clip is not None else 0)
        holes = []
        for h in self.holes:
            if h.face == face:
                w, hh, sill = SIZES[h.kind]
                w, hh, sill = h.w or w, h.h or hh, h.z if h.z >= 0 else sill
                holes.append((h, l / 2 + h.at - w / 2, l / 2 + h.at + w / 2, z0 + sill, z0 + sill + hh))
        off = (self.seed * .77 + 'SENW'.index(face) * 1.3, 0)
        if lod == 2:
            p.add([at(0, z0), at(l, z0), at(l, top(l)), at(0, top(0))], st.but(off=off))
            for h, u0, u1, q0, q1 in holes:
                if h.kind in ('door', 'open'):
                    p.add([at(u0, q0, .02), at(u1, q0, .02), at(u1, q1, .02), at(u0, q1, .02)], St('plank', (.42, .37, .32)))
            return
        us = sorted({0., l, *[u for _, u0, u1, _, _ in holes for u in (u0, u1)]})
        qs = sorted({z0, *[q for *_, q0, q1 in holes for q in (q0, q1) if q > z0 + .05]})
        step = 1.3 if lod == 0 else 9
        fill = lambda v, s: [x for i, (c, d) in enumerate(zip(v[:-1], v[1:])) for x in np.linspace(c, d, max(1, round((d - c) / s)) + 1)[:-1]] + [v[-1]]
        us = fill(us, step)
        zs = fill([*qs, 99.], 1e3)[:-1] if lod else sorted({*qs, *[z for z in (z0 + .30, z0 + .95, z0 + 1.7) if min(abs(z - q) for q in qs) > .22]})
        rows = [[at(u, min(z, top(u))) for u in us] for z in zs] + [[at(u, top(u)) for u in us]]
        uv = lambda ids: np.array([(us[j] + off[0], rows[i][j][2] - z0) for i, j in ids])
        for i in range(len(rows) - 1):
            for j in range(len(us) - 1):
                um, zm = (us[j] + us[j + 1]) / 2, (rows[i][j][2] + rows[i + 1][j][2]) / 2
                if any(u0 < um < u1 and q0 < zm < q1 for _, u0, u1, q0, q1 in holes):
                    continue
                ids = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
                q = np.array([rows[c][d] for c, d in ids])
                if np.linalg.norm(newell(q)) > 1e-4:
                    p.add(q, st.but(smooth=50), uv=uv(ids))
        for h, u0, u1, q0, q1 in holes:
            deep = -.30 if lod == 0 else -.10
            quad = [at(u0, q0, deep), at(u1, q0, deep), at(u1, q1, deep), at(u0, q1, deep)]
            wood = WOODEN.but(tint=WOODEN.tint * np.asarray(h.tint), rot=False)
            frame = St('wood', srgb('#5d4a39'), rot=True)
            inside = (at(u0, q0) + at(u1, q1) + quad[0] + quad[2]) / 4
            for q in ([at(u0, q0), quad[0], quad[3], at(u0, q1)], [quad[1], at(u1, q0), at(u1, q1), quad[2]], [at(u0, q1), quad[3], quad[2], at(u1, q1)], [quad[0], at(u0, q0), at(u1, q0), quad[1]]):
                q = np.array(q)
                p.add(q if newell(q) @ (inside - q.mean(0)) > 0 else q[::-1], st.but(tint=st.tint * .85))
            if lod:
                p.add(quad, wood if h.kind != 'open' else SHADE)
                continue
            # Lintel and sill of hewn timber, longer than the opening, built into the earth.
            bar(p, at(u0 - .28, q1 + .07, -.02), at(u1 + .28, q1 + .07, -.02), .15, frame.but(rot=False))
            if q0 > z0 + .3:
                bar(p, at(u0 - .12, q0 - .04, .0), at(u1 + .12, q0 - .04, .0), .10, frame.but(rot=False))
            for u in (u0 + .05, u1 - .05):
                bar(p, at(u, q0, deep + .06), at(u, q1, deep + .06), .10, frame)
            if h.kind == 'bars':
                p.add(quad, SHADE)
                for u in np.linspace(u0 + .1, u1 - .1, 6)[1:-1]:
                    bar(p, at(u, q0, deep + .07), at(u, q1, deep + .07), .04, frame)
                continue
            p.add(quad, SHADE if h.kind == 'open' else wood)
            m = (u0 + u1) / 2
            leaf = lambda v0, v1, o: p.add([at(v0, q0 + .02, o), at(v1, q0 + .02, o), at(v1, q1, o), at(v0, q1, o)], wood.but(off=(v0 * 1.7, 0)))
            if h.kind == 'open':                             # one leaf pushed inwards, one shut
                leaf(m, u1 - .1, deep + .05)
                c0, c1 = at(u0 + .1, q0 + .02, deep + .05), at(u0 + .28, q0 + .02, deep - .42)
                p.add([c0, c1, c1 + (0, 0, q1 - q0 - .02), c0 + (0, 0, q1 - q0 - .02)], wood.but(tint=wood.tint * .6))
            else:
                leaf(u0 + .1, m - .01, deep + .05); leaf(m + .01, u1 - .1, deep + .05)
                for zz in (q0 + .22 * (q1 - q0), q0 + .80 * (q1 - q0)):
                    p.add([at(u0 + .1, zz, deep + .075), at(u1 - .1, zz, deep + .075), at(u1 - .1, zz + .07, deep + .075), at(u0 + .1, zz + .07, deep + .075)], frame.but(rot=False))
            if h.kind in ('door', 'open') and face == 'S':
                p.box(tuple(at(m, z0 - .02, .16)), (u1 - u0 + .3, .34, .14), St('limestone', (.86, .85, .82)), skip='B')       # threshold

    def under(self, y, lod):
        """Height of the underside of the roof."""
        return self._slope(self.floor + self.h, y > 0)[3](y) - housekit.ROOFS[self.roof][1] - self._sink(0, lod) - .06

    def _weather(self, p, lod, z0):
        # Plain ridges: the kit's upturned ends belong to the houses of the lowlands.
        ex = self.w / 2 + self.eaves[2]
        p.f = [f for f in p.f if not (f.surf == 'render' and f.p[:, 2].min() > z0 + self.h + 1 and np.abs(f.p[:, 0]).max() > ex + .02 or f.surf == 'render' and np.ptp(f.p[:, 1]) < .16 and f.p[:, 2].min() > z0 + self.h + 1 and np.abs(f.p[:, 0]).min() > ex - .6)]
        if lod < 2:
            for f in p.f:
                if f.surf != 'rammed':
                    continue
                q = f.p
                splash = ramp(z0 + .75, z0 - .1, q[:, 2])
                f.tint = f.tint * (1 - .30 * splash * (.6 + .8 * fbm(q, 1.1, self.seed)))[:, None]
                f.tint = f.tint * (np.array([1, 1, 1]) + (fbm(q, 2.6, self.seed + 5)[:, None] - .5) * np.array([.26, .30, .36]))
                f.moss = np.clip(f.moss + .20 * splash * fbm(q, .9, self.seed + 2), 0, 1)
        return p


def paper(p, x, y, z, w=.11, h=.30, n=3, gap=.20):
    """Strips of red paper pasted on the lintel and the jambs at New Year, faded since."""
    for i in range(n):
        u = x + (i - (n - 1) / 2) * gap
        p.add([(u - w / 2, y, z), (u + w / 2, y, z), (u + w / 2, y, z + h), (u - w / 2, y, z + h)], St('cloth', srgb('#b8402c') * (1 - .12 * i)))


def cobs(p, x0, x1, y, z, lod, seed, step=.30):
    """Maize hung up in bundles under the eaves."""
    g = np.random.default_rng(seed)
    colours = [srgb('#d99a2c'), srgb('#c47a26'), srgb('#e6b850'), srgb('#d8c08a')]
    if lod:
        p.box(((x0 + x1) / 2, y, z - .52), (x1 - x0, .12, .46), St('straw', srgb('#c98c30') * 1.05), skip='B' if lod == 1 else 'TB')
        return
    for x in np.arange(x0, x1, step):
        if g.random() < .16:
            continue
        for k in range(2):
            l = g.uniform(.30, .46)
            c = (x + g.uniform(-.06, .06), y + (k - .5) * .16, z - .03 - g.uniform(0, .16))
            st = St('straw', colours[g.integers(4)] * 1.35, smooth=60)
            p.lathe([(.02, -l), (.10, -l * .8), (.11, -l * .3), (.03, 0)], 5, st, c)


def lean_to(p, x0, x1, d, z, z1, lod, seed):
    """Kitchen under a lower roof against the end wall: earth below, planks above, tiles as on the house."""
    k = 1 if x1 > x0 else -1
    a, b = min(x0, x1), max(x0, x1)
    y0, y1 = -d / 2, d / 2
    st = EARTH.but(off=(seed, 0))
    p.box(((a + b) / 2 + k * .1, 0, -1.5), (b - a + .3, d + .5, 1.5 + z), housekit.STONE, top=St('render', srgb('#93897a'), moss=.1), skip='B')
    h = lambda x: z + z1 + (abs(x - x1)) / abs(x1 - x0) * 1.15
    wall = lambda q, s: p.add(q, s)
    out = x1
    f = [(out, y0, z), (out, y1, z), (out, y1, h(out)), (out, y0, h(out))]
    wall(f if k > 0 else f[::-1], st)
    for y, sg in ((y0, 1), (y1, -1)):
        f = [(x0, y, z), (x1, y, z), (x1, y, h(x1)), (x0, y, h(x0))]
        wall(f if k * sg > 0 else f[::-1], st)
    if lod < 2:                                              # door of the kitchen, half open, and the vent under the eaves
        xm = (x0 + x1) / 2
        q = [(xm - .45, y0 - .01, z), (xm + .45, y0 - .01, z), (xm + .45, y0 - .01, z + 1.75), (xm - .45, y0 - .01, z + 1.75)]
        p.add(q, SHADE)
        p.add([(xm, y0 - .03, z + .03), (xm + .45, y0 - .03, z + .03), (xm + .45, y0 - .03, z + 1.72), (xm, y0 - .03, z + 1.72)], WOODEN)
        if lod == 0:
            for u in (xm - .48, xm + .48):
                bar(p, (u, y0 - .02, z), (u, y0 - .02, z + 1.78), .09, St('wood', srgb('#5d4a39'), rot=True))
            bar(p, (xm - .65, y0 - .02, z + 1.82), (xm + .65, y0 - .02, z + 1.82), .12, St('wood', srgb('#5d4a39')))
    n, m = ((5, 3), (2, 1), (1, 1))[lod]
    o = .55
    xs = np.linspace(x0, x1 + k * o, m + 1)
    ys = np.linspace(y0 - o, y1 + o, n + 1)
    zz = lambda x, y: h(x) + .10 - (abs(x - x1) if (x - x1) * k > 0 else 0) * .5 + (0 if lod else .06 * (fbm(np.array([[x, y, 0.]]), 1.4, seed)[0] - .5))
    rows = [[(x, y, zz(x, y)) for y in ys] for x in xs[::-1]]
    uv = np.array([[(y, abs(x - xs[-1])) for y in ys] for x in xs[::-1]])
    p.grid(rows, TILES, uv=uv, flip=k < 0)
    if lod < 2:
        low = [[(x, y, q - .11) for x, y, q in r] for r in rows]
        p.grid(low, BEAM.but(tint=BEAM.tint * .4), flip=k > 0)
        p.grid([low[0], rows[0]], TILES.but(tint=TILES.tint * .6, smooth=0), flip=k < 0)
        for j in (0, -1):
            e = [r[j] for r in rows]; f2 = [r[j] for r in low]
            p.grid([f2, e], TILES.but(tint=TILES.tint * .6, smooth=0), flip=(j == 0) == (k > 0))


def house_a(lod):
    h = Earth(w=12, d=6, h=2.55, wall='earth', gable='plank', roof='greytile', rise=2.35, eaves=(1.45, .75, .75), posts=4, floor=.38, seed=5,
              holes=[Hole('S', -2.1, 'open', w=1.3), Hole('S', 2.6, 'door', w=1.1, h=1.85), Hole('S', -4.5, 'shutter', w=.7, h=.65, z=1.0), Hole('S', .3, 'shutter', w=.75, h=.65, z=1.0), Hole('S', 4.8, 'bars', w=.6, h=.55, z=1.1),
                     Hole('E', .6, 'shutter', w=.55, h=.6, z=1.1), Hole('N', -3.0, 'shutter', w=.55, h=.5, z=1.25), Hole('N', 2.5, 'shutter', w=.55, h=.5, z=1.25)])
    p = h.build(lod)
    cobs(p, -5.4, -3.2, -3.4, h.under(-3.4, lod), lod, 3)
    cobs(p, 3.6, 5.2, -3.4, h.under(-3.4, lod), lod, 9)
    if lod == 0:
        paper(p, -2.1, -3.12, 2.14, n=5)
        paper(p, 2.6, -3.12, 2.04, n=3)
        g = np.random.default_rng(4)
        for i in range(3):                                   # steps in front of the open door
            rock(p, (-2.1 + g.uniform(-.1, .1), -4.55 - i * .30, -.28 + (.30 - .16 * i)), (1.5 - .1 * i, .62, .20), g, n=6, rings=2, turn=0)
    return p


def house_b(lod):
    h = Earth(w=9.4, d=6, h=2.7, wall='earth', gable='earth', roof='greytile', rise=2.2, eaves=(1.0, .7, .6), floor=.45, seed=12,
              holes=[Hole('S', -.4, 'open', w=1.3), Hole('S', 3.2, 'door', w=1.05, h=1.8), Hole('S', -3.1, 'bars', w=.75, h=.6, z=1.05), Hole('S', 1.6, 'shutter', w=.6, h=.6, z=1.05),
                     Hole('W', -.2, 'shutter', w=.6, h=.55, z=1.1), Hole('N', 0, 'shutter', w=.55, h=.5, z=1.3)])
    p = h.build(lod).move(-1.3, 0, 0)
    lean_to(p, 3.4, 6.0, 4.9, .45, 1.55, lod, 3)
    cobs(p, -5.4, -2.9, -3.4, h.under(-3.4, lod), lod, 21)
    # Loft opening high in the west gable, closed with boards.
    q = [(-6.03, .5, 3.35), (-6.03, -.5, 3.35), (-6.03, -.5, 4.05), (-6.03, .5, 4.05)]
    if lod < 2:
        p.add(q, SHADE if lod == 0 else WOODEN)
    if lod == 0:
        p.add([(-6.05, .5, 3.35), (-6.05, .02, 3.35), (-6.05, .02, 4.05), (-6.05, .5, 4.05)], WOODEN)
        for z in (3.30, 4.09):
            bar(p, (-6.04, -.68, z), (-6.04, .68, z), .11, St('wood', srgb('#5d4a39')))
        paper(p, -1.7, -3.12, 2.21, n=5)
        g = np.random.default_rng(14)
        for i in range(3):
            rock(p, (-1.7 + g.uniform(-.1, .1), -3.72 - i * .30, .06 - .15 * i), (1.5 - .1 * i, .62, .20), g, n=6, rings=2, turn=0)
    return p


def house_c(lod):
    h = Earth(w=12, d=6, h=2.75, wall='earth', gable='plank', roof='fibro', rise=1.85, eaves=(1.25, .8, .7), posts=0, floor=.35, seed=23,
              holes=[Hole('S', -1.6, 'door', w=1.3), Hole('S', 3.1, 'open', w=1.1, h=1.85), Hole('S', -4.4, 'shutter', w=.75, h=.65, z=1.05), Hole('S', .9, 'bars', w=.75, h=.65, z=1.05), Hole('S', 4.9, 'shutter', w=.6, h=.6, z=1.05),
                     Hole('W', .3, 'shutter', w=.6, h=.55, z=1.15), Hole('N', -2.5, 'shutter', w=.55, h=.5, z=1.3)])
    p = h.build(lod)
    g = np.random.default_rng(31)
    if lod < 2:                                              # brackets carry the porch where there are no posts; stones hold the sheets down
        for x in (-5.4, -2.9, .2, 2.0, 5.4) if lod == 0 else ():
            u = h.under(-4.0, 0) - .16 - h._sink(x, 0) + h._sink(0, 0)
            bar(p, (x, -3.0, u - .55), (x, -3.92, u - .02), .11, St('wood', srgb('#5d4a39')))
            bar(p, (x, -2.95, u + .02), (x, -4.08, u + .02), .11, St('wood', srgb('#5d4a39')))
        _, _, rise, at = h._slope(h.floor + h.h)
        for x, y in ((-5.6, -3.6), (-3.8, -2.2), (-1.4, -3.5), (1.2, -2.4), (3.3, -3.6), (5.7, -2.5), (-4.9, -.5), (2.1, -.55), (5.2, 2.4), (-2.6, 2.7)):
            rock(p, (x, y, at(y) - .02 - .07 * (1 - abs(x) / 6.7)), (g.uniform(.28, .44), g.uniform(.22, .32), g.uniform(.14, .20)), g, n=5 if lod else 6, rings=2)
    if lod == 0:                                             # ladder to the loft at the west gable
        w = St('wood', srgb('#7d6a54'), rot=True)
        a0, a1 = np.array([-7.0, 1.0, 0.]), np.array([-6.05, 1.0, 3.55])
        for s in (-.22, .22):
            bar(p, a0 + (0, s, 0), a1 + (0, s, 0), .07, w)
        for t in np.linspace(.09, .92, 9):
            c = a0 + (a1 - a0) * t
            bar(p, c + (0, -.26, 0), c + (0, .26, 0), .05, w.but(rot=False))
        p.add([(-6.03, 1.5, 3.2), (-6.03, .5, 3.2), (-6.03, .5, 3.95), (-6.03, 1.5, 3.95)], SHADE)
        paper(p, -1.6, -3.12, 2.11, n=5)
    cobs(p, -.2, 1.9, -3.45, h.under(-3.45, lod), lod, 33)
    return p


for name, fn in (('a', house_a), ('b', house_b), ('c', house_c)):
    lods = [fn(k) for k in range(3)]
    other = [q.copy().mirror(0) for q in lods]
    book.put(f'house_{name}', *lods, rays=40, reach=2.2, ground=0.0)
    book.put(f'house_{name}_m', *other, rays=40, reach=2.2, ground=0.0)
book.save()
