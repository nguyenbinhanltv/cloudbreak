"""
Fishing boats: planked sea boats with painted eyes, an open coastal boat, the black woven beach boat, the round basket boat.
  tools/heavy.sh blender -b -t 3 --factory-startup --python blender/environments/landmarks/boats.py
Bow along +Y (glTF -Z), z = 0 is the waterline.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403

book = Book('boats')
WOOD, OLDWOOD = St('wood', srgb('#a07c57')), St('wood', srgb('#7d7063'))
WHITE = St('paint', '#e6e0d0')


class Hull:
    """length, beam, draft, height of the side amidships, rise of bow and stern."""

    def __init__(self, L, B, draft, side, bow, stern, transom=.62, full=.42):
        self.__dict__.update(L=L, B=B, draft=draft, side=side, bow=bow, stern=stern, transom=transom, full=full)

    def sheer(self, t):
        return self.side + self.bow * np.clip((t - .42) / .58, 0, 1) ** 2.1 + self.stern * np.clip((.36 - t) / .36, 0, 1) ** 1.8

    def keel(self, t):
        return -self.draft + (self.draft + self.sheer(1.0) * .80) * np.clip((t - .80) / .20, 0, 1) ** 2.4 + self.draft * .55 * np.clip((.14 - t) / .14, 0, 1) ** 1.5

    def half(self, t, v):
        """Half breadth at station t (0 stern .. 1 bow) and girth v (0 keel .. 1 gunwale)."""
        plan = np.where(t < .52, self.transom + (1 - self.transom) * np.sin(np.clip(t / .52, 0, 1) * np.pi / 2), 1 - np.clip((t - .52) / .48, 0, 1) ** 2.35)
        k = self.full + .55 * np.clip((t - .5) / .5, 0, 1)      # sections sharpen towards the bow, which flares out above
        return self.B / 2 * plan * np.power(np.clip(v, 0, 1), k)

    def at(self, t, v, s=1, out=0.0):
        z = self.keel(t) + (self.sheer(t) - self.keel(t)) * v
        lean = .06 * self.L * np.clip((t - .85) / .15, 0, 1) * v      # raked stem
        return np.array([s * (self.half(t, v) + out), (t - .5) * self.L + lean, z])


def shell(p, h, bands, nt, lod, smooth=50):
    """bands: list of (v0, v1, style)."""
    T = np.linspace(0, 1, nt)
    for v0, v1, st in bands:
        for s in (1, -1):
            rows = [[h.at(t, v, s) for t in T] for v in (v0, v1)]
            uv = [[(t * h.L, v * (h.side + h.draft)) for t in T] for v in (v0, v1)]
            p.grid(rows, st.but(smooth=smooth), uv=np.array(uv), flip=s < 0)
    # Transom.
    a = [h.at(0, v, 1) for v in (0, .25, .5, .75, 1)] + [h.at(0, v, -1) for v in (1, .75, .5, .25)]
    p.poly(a, bands[len(bands) // 2][2])


def gunwale(p, h, nt, w, th, st, v=1.0):
    T = np.linspace(0, 1, nt)
    for s in (1, -1):
        o = [h.at(t, v, s, .03) + (0, 0, th) for t in T]
        o2 = [h.at(t, v, s, .03) - (0, 0, th * .8) for t in T]
        i = [np.array([s * max(0, abs(q[0]) - w), q[1], q[2]]) for q in o]
        p.grid([o2, o], st, flip=s < 0)
        p.grid([o, i], st, flip=s < 0)
        i2 = [q - (0, 0, th * 1.8) for q in i]
        p.grid([i, i2], st, flip=s < 0)


def deck(p, h, nt, drop, st, t0=0.0, t1=.93):
    T = np.linspace(t0, t1, nt)
    z = lambda t: h.sheer(t) - drop
    f = lambda t: (h.sheer(t) - drop - h.keel(t)) / (h.sheer(t) - h.keel(t))
    a = [np.array([h.half(t, max(f(t), 0)), (t - .5) * h.L, z(t)]) for t in T]
    b = [q * (-1, 1, 1) for q in a]
    p.grid([[q for q in b], [q for q in a]], st, flip=True)
    # Inner bulwark.
    for s in (1, -1):
        g = [np.array([s * max(0, h.half(t, 1) - .05), (t - .5) * h.L, h.sheer(t)]) for t in T]
        d = [np.array([s * abs(q[0]), q[1], q[2]]) for q in a]
        p.grid([d, g], st, flip=s > 0)


def eyes(p, h, t, v, size, lod):
    for s in (1, -1):
        dt, dv = size / h.L / 2, size * .62 / (h.sheer(t) - h.keel(t)) / 2
        if s < 0:
            q = [h.at(t + dt, v - dv, s, .03), h.at(t - dt, v - dv, s, .03), h.at(t - dt, v + dv, s, .04), h.at(t + dt, v + dv, s, .04)]
        else:
            q = [h.at(t - dt, v - dv, s, .03), h.at(t + dt, v - dv, s, .03), h.at(t + dt, v + dv, s, .04), h.at(t - dt, v + dv, s, .04)]
        printed(p, 'eye', q, crop=(0, 0, 1, 1) if s > 0 else (1, 0, 0, 1))


def rope(p, a, b, r=.018, st=St('steel', (.25, .24, .22))):
    p.cyl(a, b, r, n=3, st=st)


def heap(p, x, y, z, r, h, st, seed, lod):
    """A pile of net."""
    n = 9 if lod == 0 else 5
    g = np.random.default_rng(seed)
    k = g.uniform(.8, 1.15, n)
    ring = lambda q, zz: [(x + r * q * k[i] * np.cos(i * 2 * np.pi / n), y + r * q * k[i] * np.sin(i * 2 * np.pi / n), z + zz * (1 if q < .3 else k[(i * 3) % n])) for i in range(n)]
    a, b, c = ring(1.0, 0.0), ring(.8, h * .62), ring(.35, h)
    p.grid([a, b, c], st.but(smooth=70), closed_u=True)
    p.poly(c, st)


def sea_boat(hull, trim, house, net, lod=0, flag=True, seed=1):
    """14 m, high flared bow, wheelhouse aft, mast with booms, squid lamps, nets."""
    p = Part()
    h = Hull(14.4, 4.2, 1.0, 1.15, 1.75, .55)
    nt = 15 if lod == 0 else 9 if lod == 1 else 5
    bottom = St('paint', srgb('#7d3a30'))
    H, T = St('paint', srgb(hull)), St('paint', srgb(trim))
    bands = [(0, .30, bottom), (.30, .50, bottom), (.50, .84, H), (.84, .91, T), (.91, 1, H)] if lod < 2 else [(0, .5, bottom), (.5, 1, H)]
    shell(p, h, bands, nt, lod)
    if lod < 2:
        gunwale(p, h, nt, .16, .06, WOOD.but(tint=srgb('#8c6b4b')))
    deck(p, h, 9 if lod == 0 else 5 if lod == 1 else 3, .55, OLDWOOD)
    # Stem post.
    if lod < 2:
        s0, s1 = h.at(.93, 0), h.at(1.0, 1.0)
        p.sweep([s0 * (0, 1, 1), (h.at(.985, .55)) * (0, 1, 1), s1 * (0, 1, 1) + (0, .12, .32)], [(.09, -.12), (.09, .12), (-.09, .12), (-.09, -.12)], bottom, caps=True)
        eyes(p, h, .885, .72, .95, lod)
    # Wheelhouse with a walk-round roof.
    hs, yh, z = St('paint', srgb(house)), -3.3, .75
    p.box((0, yh, z), (2.3, 3.4, 2.35), hs, skip='B')
    p.box((0, yh + .1, z + 2.35), (2.9, 4.3, .13), WHITE)
    if lod < 2:
        for s in (-1, 1):
            q = [(s * 1.165, yh - s * 1.35, z + 1.15), (s * 1.165, yh + s * 1.35, z + 1.15), (s * 1.165, yh + s * 1.35, z + 2.05), (s * 1.165, yh - s * 1.35, z + 2.05)]
            picture(p, 'train', 'cab', q, (1.1, 1.1, 1.1), (0, .12, 1, .88))
        picture(p, 'train', 'cab', [(1.05, yh + 1.72, z + 1.15), (-1.05, yh + 1.72, z + 1.15), (-1.05, yh + 1.72, z + 2.05), (1.05, yh + 1.72, z + 2.05)], (1.1, 1.1, 1.1), (0, .12, 1, .88))
        p.box((0, yh, z + .62), (2.36, 3.46, .16), WHITE)
        for s in (-1, 1):
            # In three pieces, so that the number follows the curve of the bow.
            for k in range(3):
                a, b = (.80 + s * .055 * (2 * (k + i) / 3 - 1) for i in (0, 1))
                q = [h.at(a, .66, s, .045), h.at(b, .66, s, .045), h.at(b, .80, s, .045), h.at(a, .80, s, .045)]
                printed(p, 'boat_id' if seed % 2 else 'boat_id2', q, crop=(k / 3, 0, (k + 1) / 3, 1))
    # Mast, boom, rigging, lamps for squid.
    m = St('wood', srgb('#8f6d49'))
    p.cyl((0, .9, .5), (0, .9, 6.6), .09, .06, n=6 if lod == 0 else 3, st=m)
    if lod < 2:
        p.cyl((0, .9, 2.0), (0, 5.2, 4.2), .06, .045, n=5 if lod == 0 else 3, st=m)
        p.cyl((0, yh, z + 2.5), (0, yh, 5.4), .05, n=4, st=St('steel'))
        rope(p, (0, .9, 6.5), (0, 6.9, 3.0)); rope(p, (0, .9, 6.5), (0, -6.4, 2.0)); rope(p, (0, 5.2, 4.2), (0, .9, 5.9))
        for s in (-1, 1):
            rope(p, (0, .9, 5.8), (s * 1.9, .4, 1.3))
            p.cyl((s * 1.35, -4.8, 3.35), (s * 1.35, 3.6, 3.9), .03, n=3, st=St('steel'))
            if lod == 0:
                for y in np.linspace(-1.0, 3.3, 7):
                    p.lathe([(.03, .0), (.09, .06), (.08, .19), (.03, .26)], 6, St('paint', '#e9ecec', smooth=60), (s * 1.35, y, 3.28 + (y + 4.8) * .065))
    heap(p, .1, 3.0, .62, 1.05, .75, St('weave', srgb(net) * 2.6), seed, lod)
    if lod < 2:
        heap(p, -.7, -.3, .60, .62, .5, St('weave', srgb('#c96a2c') * 2.2), seed + 4, lod)
        p.box((.95, -.4, .6), (.72, 1.0, .55), St('paint', '#d8d5ca'), skip='B')
        for x, y, c in ((-1.25, 1.3, '#2f62a8'), (1.3, 1.5, '#c8602a')):
            p.cyl((x, y, .6), (x, y, 1.3), .24, n=8 if lod == 0 else 5, st=St('paint', c), caps='1')
        for s in (-1, 1):                                    # old tyres as fenders
            for t in (.3, .48, .64):
                c = h.at(t, .80, s, .10)
                if lod == 0:
                    ring = [(c[0], c[1] + .27 * np.cos(a), c[2] + .27 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 9)]
                    p.sweep(ring, [(.06, -.06), (.06, .06), (-.06, .06), (-.06, -.06)], St('paint', '#1b1b1b'), up=np.array([1., 0, 0]))
    if flag:
        cloth(p, 'flag_vn', (0, yh - .95, 4.55), (0, -1.15, -.08), (0, 0, .78), 4 if lod == 0 else 1, 1, .14)
    return p


def coast_boat(hull, trim, lod=0, cabin=True, seed=3):
    """8.6 m, the blue boats that lie side by side behind the sand tip."""
    p = Part()
    h = Hull(8.6, 2.35, .45, .62, 1.0, .35, .55, .45)
    nt = 11 if lod == 0 else 7 if lod == 1 else 4
    H, T = St('paint', srgb(hull)), St('paint', srgb(trim))
    shell(p, h, [(0, .42, St('paint', srgb('#6d3a30'))), (.42, .86, H), (.86, 1, T)] if lod < 2 else [(0, 1, H)], nt, lod)
    if lod < 2:
        gunwale(p, h, nt, .11, .045, WOOD)
        eyes(p, h, .87, .66, .56, lod)
    deck(p, h, 7 if lod == 0 else 4, .34, OLDWOOD)
    if cabin:
        p.box((0, -2.2, .28), (1.25, 1.7, 1.45), H, skip='B')
        p.box((0, -2.15, 1.73), (1.6, 2.2, .08), WHITE)
        if lod < 2:
            for s in (-1, 1):
                q = [(s * .632, -2.2 - s * .7, .95), (s * .632, -2.2 + s * .7, .95), (s * .632, -2.2 + s * .7, 1.5), (s * .632, -2.2 - s * .7, 1.5)]
                picture(p, 'train', 'cab', q, (1.1, 1.1, 1.1), (0, .12, 1, .88))
    if lod < 2:
        p.cyl((0, 1.0, .3), (0, 1.0, 2.7), .04, n=5 if lod == 0 else 3, st=WOOD)
        heap(p, .05, 2.2, .34, .55, .4, St('weave', srgb('#3f8a62') * 2.4), seed, lod)
        cloth(p, 'flag_vn', (0, 1.0, 2.1), (0, -.75, -.05), (0, 0, .5), 3 if lod == 0 else 1, 1, .10)
        for y in (-.4, .6):
            p.box((0, y, .42), (1.9, .22, .06), WOOD)
    return p


def beach_boat(strake, lod=0):
    """Slim crescent, black coated weave under one thick plank, the bow highest; bamboo prop and a rag flag."""
    p = Part()
    h = Hull(7.0, 1.62, .28, .48, 1.25, .72, .30, .36)
    nt = 13 if lod == 0 else 7
    tar = St('weave', srgb('#5a5249'), smooth=60)
    shell(p, h, [(0, .45, tar), (.45, .84, tar), (.84, 1.0, St('wood', srgb(strake)))] if lod == 0 else [(0, .84, tar), (.84, 1, St('wood', srgb(strake)))], nt, lod)
    gunwale(p, h, nt, .07, .04, St('wood', srgb('#7a6a53')))
    inner = St('weave', srgb('#d9b98f') * 1.3, smooth=60)
    T = np.linspace(.03, .96, nt)
    for s in (1, -1):
        rows = [[h.at(t, v, s, -.05) * (1, 1, 1) + (0, 0, .05) for t in T] for v in (.05, .5, 1.0)]
        for r in rows:
            for q in r: q[0] = s * max(0, s * q[0])
        p.grid(rows, inner, flip=s > 0)
    for t in (.3, .5, .68):
        w = h.half(t, .8) * 2
        p.box((0, (t - .5) * h.L, h.sheer(t) - .24), (w, .2, .05), WOOD)
    p.cyl((.25, -3.6, .75), (.5, 1.6, .62), .028, n=4, st=WOOD)
    cloth(p, 'stripes', (0, h.L * .5 - .1, h.sheer(1) + .1), (0, -.42, .02), (0, 0, .3), 2, 1, .08, tint=(.8, .25, .2))
    p.cyl((0, h.L * .5 - .1, h.sheer(1) - .2), (0, h.L * .5 - .1, h.sheer(1) + .45), .012, n=3, st=WOOD)
    return p


def basket(paint=None, lod=0, load=0):
    """Round basket boat, 2 m across, 0.37 as deep, two lashed hoops as rim, ribs inside, a paddle across."""
    p = Part()
    n = 18 if lod == 0 else 9
    out = St('weave', srgb(paint) * 1.6 if paint else srgb('#6e5b4c'), smooth=60)
    prof = [(.0, -.20), (.45, -.18), (.78, -.02), (.96, .24), (1.0, .50)]
    if lod: prof = [prof[0], prof[2], prof[4]]
    p.lathe(prof, n, out, uvscale=(1.4, 1.4))
    inn = St('weave', srgb('#d9bf9a') * 1.4, smooth=60)
    q = Part().lathe([(r * .965, z + .025) for r, z in prof], n, inn, uvscale=(1.4, 1.4))
    for f in q.f:
        f.p, f.uv, f.tint, f.mix, f.moss = f.p[::-1], f.uv[::-1], f.tint[::-1], f.mix[::-1], f.moss[::-1]
    p += q
    rim = St('wood', srgb('#b59b78'))
    p.lathe([(.975, .46), (1.055, .46), (1.06, .55), (.965, .55), (.96, .47)], n, rim)
    if lod == 0:
        for k in range(9):
            a = k * 2 * np.pi / 9
            p.sweep([(r * .945 * np.cos(a), r * .945 * np.sin(a), z + .04) for r, z in prof[1:]], [(.018, -.01), (.018, .02), (-.018, .02), (-.018, -.01)], rim)
        p.cyl((-1.15, .25, .57), (1.5, -.30, .60), .022, n=4, st=rim)
        p.box((1.45, -.29, .575), (.5, .16, .03), rim)
        p.box((0, .15, .20), (1.72, .22, .04), rim)
    if load:
        heap(p, .1, -.35, .0, .42, .36, St('weave', srgb('#6f9bc0') * 2.4), 3, lod)
    return p


B = dict(rays=20, reach=1.6, ground=None)
for name, a in (('boat_blue', ('#2f66a6', '#e8d9a6', '#7fb2d6', '#3f8a62')), ('boat_green', ('#2f7f66', '#e9e2cf', '#d9dccb', '#3a6fa3')), ('boat_red', ('#a8392a', '#e9c860', '#5d95b8', '#3f8a62'))):
    k = {'boat_blue': 1, 'boat_green': 2, 'boat_red': 3}[name]
    book.put(name, sea_boat(*a, seed=k), sea_boat(*a, lod=1, seed=k), sea_boat(*a, lod=2, seed=k), **B)
book.put('coaster_a', coast_boat('#2c5e98', '#dfe3df'), coast_boat('#2c5e98', '#dfe3df', 1), coast_boat('#2c5e98', '#dfe3df', 2), **B)
book.put('coaster_b', coast_boat('#3d77ba', '#b8402c', cabin=False), coast_boat('#3d77ba', '#b8402c', 1, False), coast_boat('#3d77ba', '#b8402c', 2, False), **B)
book.put('beachboat_a', beach_boat('#6d5b45'), beach_boat('#6d5b45', 1), **B)
book.put('beachboat_b', beach_boat('#8d3a30'), beach_boat('#8d3a30', 1), **B)
book.put('basket_a', basket(), basket(lod=1), **B)
book.put('basket_b', basket('#6f8f7a', load=1), basket('#6f8f7a', 1, 1), **B)
book.put('basket_c', basket('#5fa3b8'), basket('#5fa3b8', 1), **B)
book.save()
