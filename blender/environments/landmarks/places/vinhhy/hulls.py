"""
Hulls and gear of the boats of the south central coast: planked, blue, a red strake under the rail, a red stem post that
stands above the bow, long painted eyes. Bow along +Y (glTF -Z), z = 0 is the waterline.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import *  # noqa: E402,F401,F403
from parts import *  # noqa: E402,F401,F403

TIMBER, GREYED = St('wood', srgb('#a4805a')), St('plank', srgb('#c9bba6'))
PALE = St('paint', srgb('#efece2'))
REDLEAD, RED_ = St('paint', srgb('#8e3a2c')), St('paint', srgb('#c23322'))
IRON, RUBBER = St('steel', (.30, .28, .26)), St('paint', '#191919')


def sag(a, b, n, drop):
    """Points of a rope that hangs `drop` metres through."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = np.linspace(0, 1, n + 1)[:, None]
    q = a + (b - a) * t
    q[:, 2] -= (4 * t * (1 - t))[:, 0] * drop
    return q


def rope(p, a, b, r=.016, st=IRON, drop=0.0, n=1):
    q = sag(a, b, n, drop)
    for u, v in zip(q[:-1], q[1:]):
        p.cyl(u, v, r, n=3, st=st)


class Hull:
    """Length, beam, draft, height of the side amidships, rise of bow and stern, width of the transom, fullness."""

    def __init__(self, L, B, draft, side, bow, stern, transom=.7, full=.42, rake=.07):
        self.__dict__.update(L=L, B=B, draft=draft, side=side, bow=bow, stern=stern, transom=transom, full=full, rake=rake)

    def sheer(self, t):
        return self.side + self.bow * np.clip((t - .40) / .60, 0, 1) ** 2.0 + self.stern * np.clip((.38 - t) / .38, 0, 1) ** 1.7

    def keel(self, t):
        return -self.draft + (self.draft + self.sheer(1.0) * .78) * np.clip((t - .80) / .20, 0, 1) ** 2.3 + self.draft * .5 * np.clip((.14 - t) / .14, 0, 1) ** 1.5

    def half(self, t, v):
        """Half breadth at station t (0 stern .. 1 bow) and girth v (0 keel .. 1 rail)."""
        plan = np.where(t < .50, self.transom + (1 - self.transom) * np.sin(np.clip(t / .50, 0, 1) * np.pi / 2), 1 - np.clip((t - .50) / .50, 0, 1) ** 2.5)
        k = self.full + .55 * np.clip((t - .5) / .5, 0, 1)
        return self.B / 2 * plan * np.power(np.clip(v, 0, 1), k)

    def at(self, t, v, s=1, out=0.0):
        z = self.keel(t) + (self.sheer(t) - self.keel(t)) * v
        lean = self.rake * self.L * np.clip((t - .82) / .18, 0, 1) ** 1.3 * v
        return np.array([s * (self.half(t, v) + out), (t - .5) * self.L + lean, z])

    def level(self, t, z):
        """Girth v at height z."""
        return np.clip((z - self.keel(t)) / (self.sheer(t) - self.keel(t)), 0, 1)

    def y(self, t):
        return (t - .5) * self.L


def stations(n):
    """Closer together towards the bow, where the planks curve."""
    u = np.linspace(0, 1, n)
    return u ** .82


def shell(p, h, bands, nt, smooth=50):
    T = stations(nt)
    for v0, v1, st in bands:
        for s in (1, -1):
            rows = [[h.at(t, v, s) for t in T] for v in (v0, v1)]
            uv = [[(t * h.L, v * (h.side + h.draft)) for t in T] for v in (v0, v1)]
            p.grid(rows, st.but(smooth=smooth), uv=np.array(uv), flip=s < 0)
    a = [h.at(0, v, 1) for v in (0, .25, .5, .75, 1)] + [h.at(0, v, -1) for v in (1, .75, .5, .25)]
    p.poly(a, max(bands, key=lambda b: b[1] - b[0] if b[0] > .4 else 0)[2])


def rail(p, h, nt, w, th, st, lod=0):
    """Cap on the bulwark; the far level only gets its upper side."""
    T = stations(nt)
    for s in (1, -1):
        o = [h.at(t, 1, s, .035) + (0, 0, th) for t in T]
        i = [np.array([s * max(0, abs(q[0]) - w), q[1], q[2]]) for q in o]
        p.grid([o, i], st, flip=s < 0)
        if lod == 0:
            p.grid([[q - (0, 0, th * 1.9) for q in o], o], st, flip=s < 0)
            p.grid([i, [q - (0, 0, th * 1.9) for q in i]], st, flip=s < 0)


def strake(p, h, nt, v, w, st, t0=0.0, t1=.97):
    """A rubbing strake that stands proud of the planks."""
    T = t0 + (t1 - t0) * stations(nt)
    for s in (1, -1):
        a, b = [h.at(t, v - w, s, .01) for t in T], [h.at(t, v, s, .055) for t in T]
        c = [h.at(t, v + w * .6, s, .01) for t in T]
        p.grid([a, b, c], st, flip=s < 0)


def deck(p, h, nt, drop, st, inner, t1=.94):
    T = np.linspace(0, t1, nt)
    f = lambda t: (h.sheer(t) - drop - h.keel(t)) / (h.sheer(t) - h.keel(t))
    a = [np.array([h.half(t, max(f(t), 0)), h.y(t) + (h.at(t, f(t))[1] - h.y(t)), h.sheer(t) - drop]) for t in T]
    b = [q * (-1, 1, 1) for q in a]
    p.grid([b, a], st, flip=True)
    for s in (1, -1):
        g = [np.array([s * max(0, h.half(t, 1) - .05), h.at(t, 1)[1], h.sheer(t)]) for t in T]
        d = [np.array([s * abs(q[0]), q[1], q[2]]) for q in a]
        p.grid([d, g], inner, flip=s > 0)


def stem(p, h, st, above=.35, w=.17):
    """The stem post: up along the bow and past the rail."""
    q = [h.at(t, v) * (0, 1, 1) for t, v in ((.90, 0), (.965, .0), (1.0, .35), (1.0, 1.0))]
    e = q[-1] - q[-2]
    q.append(q[-1] + e / np.linalg.norm(e) * above)
    k = w / 2
    p.sweep(q, [(k, -.10), (k, .13), (-k, .13), (-k, -.10)], st, caps=True)


def eyes(p, h, t, v, size, lod=0):
    n = 2 if lod == 0 else 1
    for s in (1, -1):
        for k in range(n):
            a0, a1 = t + size / h.L * (k / n - .5), t + size / h.L * ((k + 1) / n - .5)
            dv = lambda q: size * .25 / (h.sheer(q) - h.keel(q))
            if s < 0:
                q = [h.at(a1, v - dv(a1), s, .03), h.at(a0, v - dv(a0), s, .03), h.at(a0, v + dv(a0), s, .035), h.at(a1, v + dv(a1), s, .035)]
                printed(p, 'eye', q, crop=((k + 1) / n, 0, k / n, 1))
            else:
                q = [h.at(a0, v - dv(a0), s, .03), h.at(a1, v - dv(a1), s, .03), h.at(a1, v + dv(a1), s, .035), h.at(a0, v + dv(a0), s, .035)]
                printed(p, 'eye', q, crop=(k / n, 0, (k + 1) / n, 1))


def number(p, h, name, t, v, length, height):
    """Registration on the bow, in three pieces that follow its curve."""
    for s in (-1, 1):
        for k in range(3):
            a, b = (t + s * length / h.L * ((k + i) / 3 - .5) for i in (0, 1))
            dv = height / (h.sheer(t) - h.keel(t)) / 2
            printed(p, name, [h.at(a, v - dv, s, .035), h.at(b, v - dv, s, .035), h.at(b, v + dv, s, .035), h.at(a, v + dv, s, .035)], crop=(k / 3, 0, (k + 1) / 3, 1))


def tyres(p, h, at, v=.80, lod=0):
    for s in (-1, 1):
        for t in at:
            c = h.at(t, v, s, .09)
            if lod == 0:
                ring = [(c[0], c[1] + .25 * np.cos(a), c[2] + .25 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 9)]
                p.sweep(ring, [(.055, -.07), (.075, 0), (.055, .07), (-.06, .06), (-.06, -.06)], RUBBER, up=np.array([1., 0, 0]))
                rope(p, c + (0, 0, .22), h.at(t, 1, s, .02), .012)
            else:
                p.box((c[0], c[1], c[2] - .25), (.12, .5, .5), RUBBER)


def heap(p, x, y, z, r, h, st, seed, lod=0, flat=1.0):
    """A pile of net or tarpaulin: it slumps, runs out thin at the edge and lies in folds that wind round the top."""
    n = 18 if lod == 0 else 7
    g = np.random.default_rng(seed)
    a = np.arange(n) * 2 * np.pi / n
    f1, f2, f3 = g.uniform(0, 6.28, 3)
    lobes = 1 + .20 * np.sin(2 * a + f1) + .12 * np.sin(3 * a + f2)

    def ring(q, zz, fold, twist):
        w = lobes * (1 + fold * np.sin(6 * a + f3 + twist))
        lift = 1 + (.30 * np.sin(2 * a + f2) + 1.1 * fold * np.cos(6 * a + f3 + twist) if zz > .05 else 0)
        return np.stack([x + r * q * w * np.cos(a) * flat, y + r * q * w * np.sin(a), z + h * zz * np.broadcast_to(lift, a.shape)], 1)
    rows = [ring(1.06, .0, .05, 0), ring(.86, .22, .10, .5), ring(.60, .58, .13, 1.2), ring(.34, .84, .12, 2.1), ring(.10, .80, .0, 0)] if lod == 0 else [ring(1.0, 0, 0, 0), ring(.62, .55, 0, 0), ring(.25, .8, 0, 0)]
    p.grid(rows, st.but(smooth=75), closed_u=True)
    p.poly([tuple(q) for q in rows[-1]], st)


def coil(p, x, y, z, r, st, lod=0):
    p.lathe([(r * .55, .02), (r, .03), (r * 1.02, .12), (r * .8, .17), (r * .5, .13)], 9 if lod == 0 else 5, st, (x, y, z))


def drum(p, x, y, z, color, lod=0, h=.88, r=.285, lying=0.0):
    """Blue plastic drum, two hoops. lying: turned on its side, degrees round the vertical axis."""
    st = St('paint', srgb(color), smooth=50)
    if lying is not None and lying != 0.0:
        a = np.radians(lying)
        d = np.array([np.cos(a), np.sin(a), 0]) * h / 2
        c = np.array([x, y, z + r])
        p.cyl(c - d, c + d, r, n=9 if lod == 0 else 5, st=st, caps='01')
        return
    if lod == 0:
        p.lathe([(r * .92, 0), (r, .04), (r, h * .32), (r * 1.05, h * .34), (r, h * .37), (r, h * .63), (r * 1.05, h * .65), (r, h * .68), (r, h * .95), (r * .9, h)], 10, st, (x, y, z))
        p.poly([(x + r * .9 * np.cos(a), y + r * .9 * np.sin(a), z + h - .02) for a in np.arange(10) * np.pi / 5], st)
    else:
        p.cyl((x, y, z), (x, y, z + h), r, n=6, st=st, caps='1')


def crate(p, x, y, z, color, turn=0, w=.62, d=.42, h=.30):
    """Plastic fish box, open on top."""
    q = Part()
    st = St('paint', srgb(color))
    q.box((0, 0, 0), (w, d, h), st, skip='TB')
    q.add([(-w / 2 + .03, -d / 2 + .03, h * .55), (w / 2 - .03, -d / 2 + .03, h * .55), (w / 2 - .03, d / 2 - .03, h * .55), (-w / 2 + .03, d / 2 - .03, h * .55)], st.but(tint=st.tint * .35))
    p += q.turn(turn).move(x, y, z)


def tarp(p, x0, x1, y0, y1, z, st, sag_=.12, n=3, edge=.10, lod=0):
    """A canopy stretched over bars that run across: low between them, a hem on every side."""
    ys = np.linspace(y0, y1, 2 * n + 1 if lod == 0 else n + 1)
    rows = []
    for i, x in enumerate(np.linspace(x0, x1, 5 if lod == 0 else 3)):
        u = 2 * (x - x0) / (x1 - x0) - 1
        rows.append([(x, y, z + .20 * (1 - u * u) - (sag_ if lod == 0 and j % 2 else 0)) for j, y in enumerate(ys)])
    s = st.but(smooth=35)
    p.grid(np.array(rows).transpose(1, 0, 2), s)
    p.grid((np.array(rows) - (0, 0, .02)).transpose(1, 0, 2), s.but(tint=st.tint * .55), flip=True)
    if edge and lod == 0:
        for k in (0, -1):
            q = np.array(rows[k])
            p.grid([q - (0, 0, edge), q], s, flip=k == 0)
            p.grid([q - (0, 0, edge), q], s, flip=k != 0)
