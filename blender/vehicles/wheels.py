"""
Forged wheels, tyres, brakes. Local space: origin at the wheel centre, axle on X, outside of the car at +X.
The rim carries five pairs of slim spokes that lean together towards the hub, the horn motif again.
"""
import numpy as np
import shape as S
from solid import face, fill, lathe, ribbon, sweep
from surf import Mesh, rounded, smooth

RIM = {'F': .272, 'R': .286}
HUB = {'F': .050, 'R': .036}
SPIN_TILES = 3      # repeats of the tyre texture round the wheel


def around(m, tiles):
    """Texture coordinate round a lathed part. The seam vertices, whose old u was a full turn, keep u = tiles."""
    a = np.arctan2(m.p[:, 2], m.p[:, 1]) / (2 * np.pi) % 1.0
    a = np.where(a > .9999, 0, a)
    return np.where(m.uv[:, 0] > m.uv[:, 0].max() * .999, 1.0, a) * tiles


class Wheels:
    def __init__(self, q):
        self.q = q

    def tyre(self, w):
        _, _, r, width = S.WHEELS[w]
        q, h, rim = self.q, width / 2, RIM[w]
        side = [(h - .021, rim - .004), (h - .008, rim + .004), (h - .0015, rim + .014), (h - .0035, rim + .021),
                (h - .001, rim + (r - rim) * .52), (h - .004, r - .030), (h - .0105, r - .0135), (h - .019, r - .0048)]
        crown = lambda x: r - .0036 * (x / (h - .021)) ** 2
        if q.lod == 0:
            groove, wide, deep = {'F': (-.058, .0, .058), 'R': (-.092, -.031, .031, .092)}[w], .0052, .0065
            tread = [side[-1]]
            for g in sorted(groove, reverse=True):
                tread += [(g + wide, crown(g)), (g + wide * .7, crown(g) - deep), (g - wide * .7, crown(g) - deep), (g - wide, crown(g))]
            tread.append((-side[-1][0], side[-1][1]))
            sharp = range(1, len(tread) - 1)
        else:
            side = [side[i] for i in q.pick(0, (0, 2, 4, 6, 7), (0, 4, 7))]
            tread, sharp = [side[-1], (-side[-1][0], side[-1][1])], ()
        n = q.pick(60, 25, 12)
        hidden = side if q.lod else [side[i] for i in (0, 4, 6, 7)]
        # Texture layout: v 0..0.5 spans the tread, 0.5..1 one side wall from the shoulder down to the bead.
        out = []
        for profile, hard, tex in ((side, (), lambda x, y: .52 + .46 * np.clip((side[-1][1] - y) / (side[-1][1] - rim), 0, 1)),
                                   (tread, sharp, lambda x, y: .25 + .245 * x / side[-1][0]),
                                   ([(-x, y) for x, y in hidden[::-1]], (), lambda x, y: .52 + .46 * np.clip((side[-1][1] - y) / (side[-1][1] - rim), 0, 1))):
            m = lathe(profile, n, 'rubber', sharp=hard)
            m = m if (m.n * m.p)[:, 1:].sum() > 0 or profile is not tread and (m.n[:, 0] * m.p[:, 0]).sum() > 0 else m.flipped()
            m.uv = np.stack([around(m, SPIN_TILES), tex(m.p[:, 0], np.hypot(m.p[:, 1], m.p[:, 2]))], 1)
            out.append(m)
        return out

    def rim(self, w):
        """Barrel with a real lip, spokes, centre lock."""
        _, _, r, width = S.WHEELS[w]
        q, h, R, hub = self.q, width / 2, RIM[w], HUB[w]
        n = q.pick(60, 25, 12)
        lip = [(h - .022, R + .005), (h - .0085, R + .005), (h - .0050, R + .0018), (h - .0050, R - .0022), (h - .0085, R - .0060), (h - .021, R - .0075),
               (h - .030, R - .0150), (h * .30, R - .0210), (-h * .55, R - .0240), (-h + .020, R - .0120), (-h + .012, R + .002)]
        if q.lod:
            lip = [lip[i] for i in ((1, 3, 6, 8, 10) if q.lod == 1 else (1, 6, 10))]
        m = lathe(lip, n, 'rim', sharp=(1, 4, 6) if q.lod == 0 else ())
        inner = np.hypot(m.p[:, 1], m.p[:, 2]) < R - .01
        m = m if (m.n * m.p)[inner][:, 1:].sum() < 0 else m.flipped()
        out = [m]
        if q.lod == 2:
            th = np.linspace(0, 2 * np.pi, 10, endpoint=False)
            star = np.array([[h - .035 if i % 2 else hub, (R - .01 if i % 2 == 0 else .10) * np.cos(a), (R - .01 if i % 2 == 0 else .10) * np.sin(a)] for i, a in enumerate(th)])
            c = np.array([[hub + .01, 0, 0]])
            p = np.vstack([c, star])
            f = [[0, i + 1, (i + 1) % 10 + 1] for i in range(10)]
            return out + [Mesh(p, np.tile([1.0, 0, 0], (11, 1)), f, p[:, 1:], 'rim')]
        k = q.pick(9, 4, 0)
        t = np.linspace(0, 1, k)
        r0, r1 = .046, R - .010
        rho = r0 + (r1 - r0) * t
        axial = hub + (h - .024 - hub) * (.10 * t + .90 * t ** 2.1) - .006 * np.sin(np.pi * t)
        half = np.interp(t, [0, .25, .6, .86, 1], [.0135, .0098, .0085, .0100, .0190])
        depth = np.interp(t, [0, .3, .7, 1], [.036, .030, .022, .016])
        gap = .0165 + .0215 * t ** 1.25
        ch = .0030
        for pair in range(5):
            base = 2 * np.pi * pair / 5 + np.pi / 2
            for s in (-1, 1):
                a = base
                er, et = np.array([0, np.cos(a), np.sin(a)]), np.array([0, -np.sin(a), np.cos(a)])
                c = rho[:, None] * er + (s * gap)[:, None] * et + axial[:, None] * np.array([1.0, 0, 0])
                sec = lambda u, d: c + (half * u)[:, None] * et + np.stack([d, 0 * d, 0 * d], 1)
                z = np.zeros(k)
                e = 1 - ch / half
                rows = [sec(-.80, -depth), sec(-1, z - ch), sec(-e, z), sec(0, z + .0012), sec(e, z), sec(1, z - ch), sec(.80, -depth)]
                if q.lod:
                    rows = [rows[i] for i in (0, 2, 4, 6)]
                g = np.stack(rows, 1)
                b = sweep(g, 'rim', sharp=(0, 1, 2, 4, 5, 6) if q.lod == 0 else (1, 2), caps=(False, False))
                a0, b0, c0 = (b.p[b.f[:, i]] for i in range(3))
                ctr = c.mean(0) - np.array([.01, 0, 0])
                b = b if ((a0 - ctr) * np.cross(b0 - a0, c0 - a0)).sum() > 0 else b.flipped()
                b.spoke = True
                out.append(b)
                if q.lod == 0:
                    # Machined bevels along the spoke edges
                    for u0, d0, u1, d1 in ((-1, z - ch, -e, z), (e, z, 1, z - ch)):
                        up = np.array([.0003, 0, 0])
                        strip = face(ribbon([sec(u0, d0) + up, sec(u1, d1) + up], 'metal'), (1, 0, 0))
                        strip.spoke = True
                        out.append(strip)
        # Hub and centre lock
        hubp = [(hub - .050, .058), (hub - .012, .060), (hub - .002, .054), (hub + .002, .044), (hub + .002, .030)]
        m = lathe(hubp, q.pick(30, 10, 0), 'rim', sharp=(1, 3) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        nut = [(hub + .002, .0300), (hub + .016, .0275), (hub + .0195, .0240), (hub + .0195, .0165), (hub + .0135, .0145), (hub + .0135, .0001)]
        m = lathe(nut, q.pick(20, 10, 0), 'metal', sharp=(2, 3, 4) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        return out

    def disc(self, w):
        """Ventilated carbon-ceramic disc on a dark bell. Texture: u round the disc, v from hub to rim."""
        q = self.q
        ro, ri, x1, t = (.196, .112, -.004, .034) if w == 'F' else (.190, .112, -.012, .030)
        n = q.pick(40, 15, 0)
        if q.lod == 2:
            return []
        pr = [(x1, ri), (x1, ro - .0015), (x1 - .0015, ro), (x1 - t * .32, ro), (x1 - t * .36, ro - .010), (x1 - t * .64, ro - .010), (x1 - t * .68, ro), (x1 - t + .0015, ro), (x1 - t, ro - .0015), (x1 - t, ri)]
        sharp = (1, 3, 4, 5, 6, 8)
        if q.lod:
            pr, sharp = [pr[i] for i in (0, 1, 8, 9)], (1, 2)
        m = lathe(pr, n, 'disc', sharp=sharp)
        m = m if (m.n * m.p)[:, 1:].sum() + m.n[:, 0][m.p[:, 0] > x1 - 1e-4].sum() > 0 else m.flipped()
        m.uv = np.stack([around(m, 12), (np.hypot(m.p[:, 1], m.p[:, 2]) - ri) / (ro - ri)], 1)
        bell = [(x1 - .004, ri + .004), (x1 + .002, ri + .002), (x1 + .004, ri - .006), (x1 + .022, .074), (x1 + .024, .060), (x1 + .024, .04)]
        b = lathe(bell, q.pick(30, 10, 0), 'rim')
        return [m, b if b.n[:, 0].sum() > 0 else b.flipped()]

    def caliper(self, w):
        """Six-piston monobloc bridging the disc; stays put while the wheel turns."""
        q = self.q
        if q.lod == 2:
            return []
        ro, x1, t = (.196, -.004, .034) if w == 'F' else (.190, -.012, .030)
        span, mid = (74, 180) if w == 'F' else (64, 0)          # behind the front axle, ahead of the rear one
        n = q.pick(15, 6, 0)
        a = np.radians(np.linspace(mid - span / 2, mid + span / 2, n))
        s = np.abs(np.linspace(-1, 1, n))
        thick = 1 - .35 * smooth(.72, 1, s)
        r_out, r_in = ro + .024, .118
        xo, xi = x1 + .040, x1 - t - .036
        out = []
        # Section in (x, r): bridge over the disc with a slot for it.
        sec = lambda k: np.array([(x1 + .003, r_in + .014), (xo - .008, r_in + .004), (xo - .002, r_in + .010), (xo, r_in + .020), (xo, r_out - .026), (xo - .006, r_out - .010), (xo - .018, r_out),
                                  (xi + .018, r_out), (xi + .006, r_out - .010), (xi, r_out - .026), (xi, r_in + .012), (x1 - t - .003, r_in + .012), (x1 - t - .003, ro + .006), (x1 + .003, ro + .006)])
        base = sec(0)
        cx, cr = (xo + xi) / 2, (r_in + r_out) / 2
        g = []
        for ang, k in zip(a, thick):
            p = base.copy()
            m = p[:, 1] > ro
            p[:, 0] = cx + (p[:, 0] - cx) * np.where(np.abs(p[:, 0] - cx) > t * .7, .88 + .12 * k, 1)
            p[:, 1] = np.where(p[:, 1] < cr, p[:, 1] + (1 - k) * .06, p[:, 1] - (1 - k) * .010)
            g.append(np.stack([p[:, 0], p[:, 1] * np.cos(ang), p[:, 1] * np.sin(ang)], 1))
        m = sweep(np.array(g), 'caliper', sharp=(0, 1, 3, 4, 6, 7, 9, 10, 11, 12, 13) if q.lod == 0 else (6, 7))
        c = np.array([cx, cr * np.cos(np.radians(mid)), cr * np.sin(np.radians(mid))])
        out.append(m)
        if q.lod == 0:
            # Window over the pads with cross bolts
            for d in (-14, 14):
                th = np.radians(mid + d)
                o = np.array([(xo + xi) / 2, (r_out + .0006) * np.cos(th), (r_out + .0006) * np.sin(th)])
                er, et = np.array([0, np.cos(th), np.sin(th)]), np.array([0, -np.sin(th), np.cos(th)])
                loop = rounded([[-.030, -.019], [.030, -.019], [.030, .019], [-.030, .019]], .006, .006)
                p = o + loop[:, :1] * np.array([1.0, 0, 0]) + loop[:, 1:] * et
                out.append(fill(p, er, 'interior'))
        return out
