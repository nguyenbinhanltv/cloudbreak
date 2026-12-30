"""The tail: one line of light along its edge, a painted second feather below, flat exhausts, diffuser, fins, eye spots."""
import numpy as np
import shape as S
from body import edge_u, top_on
from nose import dot, light_line
from solid import face, fill, lathe, plate, ribbon, rot, sweep
from surf import TOP, Mesh, grid_mesh, resample, rounded, smooth, through, unit

UP = np.array([0, 0, 1.])


class Stern:
    def __init__(self, hull):
        self.h, self.q = hull, hull.q
        sh = hull.shell_skin
        self.nu = sh.nu - 1.
        v = np.linspace(3, 10, 300)[::-1]
        self.ex, self.ey, self.ez = sh.p(np.full(300, self.nu), v).T
        self.ex[0] = 0
        s = sh.p(np.full(120, self.nu), np.linspace(0, 3, 120))
        self.sz, self.sx, self.sy = s[:, 2], s[:, 0], s[:, 1]
        self.xc, self.yc, self.zc = s[-1]
        u = np.linspace(12, self.nu, 400)
        self.low = sh.p(u, np.zeros(400))[::-1]

    def y(self, x):
        return np.interp(np.abs(x), self.ex, self.ey)

    def top(self, x):
        return np.interp(np.abs(x), self.ex, self.ez)

    def side(self, z):
        return np.interp(z, self.sz, self.sx)

    def tray(self, x, y):
        """Height of the underside behind the rear wheels: a ramp that curls up to the lower border of the flanks."""
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        t = np.clip((-1.80 - y) / .70, 0, 1.15)
        ramp = .100 + .285 * t ** 1.35
        xk, zk = np.interp(y, self.low[:, 1], self.low[:, 0]), np.interp(y, self.low[:, 1], self.low[:, 2])
        return ramp + (np.maximum(zk + .006, ramp) - ramp) * smooth(.60, 1.0, x / xk)

    # ---------------------------------------------------------------------------------------- the end of the body
    def fascia(self):
        q = self.q
        f = np.unique(np.concatenate([np.linspace(0, .86, q.pick(13, 6, 3)), q.pick([.92, .97, 1], [.94, 1], [1])]))

        def row(d, dy, margin, frac=None):
            """x, y, z of a line across the car: `d` below the deck edge, or a share of the way from the lip to the tray."""
            x = f * (self.xc - margin)
            for _ in range(3):
                zt = self.top(x)
                z = zt - d if frac is None else (zt - d) + (self.foot(x) - (zt - d)) * frac
                x = f * (self.side(np.minimum(z[-1], self.zc)) - margin)
            return np.stack([x, self.y(x) + dy, z], 1)
        channel = [row(.012, .008, .010), row(.019, .030, .012), row(.064, .034, .012), row(.070, .026, .010)]
        lip = [row(.0705, .024, .0015), row(.0715, .004, .0015), row(.0750, .0005, .0010), row(.0830, .0005, .0010), row(.0880, .005, .0015), row(.0900, .022, .0020), row(.0905, .062, .004)]
        if q.lod:
            lip = [lip[i] for i in (0, 2, 3, 5)]
        mesh = [row(.0905, .062, .020), row(.0905, .078, .024, .5), row(.0905, .092, .028, 1.)]
        out = [face(ribbon(channel, 'paint_dark', sharp=(1, 2)), (0, -1, 0)), face(ribbon(lip, 'paint', sharp=()), (0, -1, 0))]
        net = face(ribbon(mesh, 'grille'), (0, -1, 0))
        net.uv = net.p[:, [0, 2]]
        out.append(net)
        # Cheeks between the ends of these surfaces and the flank
        z = np.array([r[-1, 2] for r in channel])
        rim = lambda z, a, b: np.stack([self.side(z) - a, np.interp(z, self.sz, self.sy) + b, z], 1)
        out.append(face(ribbon([rim(np.minimum(z, self.zc - .001) + np.maximum(z - self.zc, 0), .002, .004), np.array([r[-1] for r in channel])], 'paint_dark'), (-1, -.4, 0)))
        z = np.array([r[-1, 2] for r in mesh])
        out.append(face(ribbon([rim(z, .003, .010), rim(z, .012, .016), np.array([r[-1] for r in mesh])], 'carbon', sharp=(1,) if q.lod == 0 else ()), (-1, -.4, 0)))
        return out

    def foot(self, x):
        """Lower border of the mesh, just above the trailing edge of the tray."""
        return self.tray(x, self.y(x) + .020) + .014

    def diffuser(self):
        q = self.q
        f = np.linspace(0, 1, q.pick(17, 8, 5))
        t = np.linspace(0, 1, q.pick(15, 6, 4))
        rows = []
        for a in f:
            x_end = a * (np.interp(self.yc, self.low[:, 1], self.low[:, 0]) - .004)
            y1 = float(self.y(x_end)) + .018 if a < 1 else self.yc + .010
            yy = -1.795 + (y1 + 1.795) * t
            xk = np.interp(yy, self.low[:, 1], self.low[:, 0]) - .006
            x = a * xk
            rows.append(np.stack([x, yy, self.tray(x, yy)], 1))
        out = [face(ribbon(rows, 'carbon'), (0, 0, -1))]
        # Trailing edge: a rolled lip from flank to flank
        end = np.array([r[-1] for r in rows])
        end[0, 0] = 0
        prof = [(0, 0), (-.007, .003), (-.0095, .010), (-.007, .017), (.004, .020), (.075, .018)]
        if q.lod:
            prof = [prof[i] for i in (0, 2, 4, 5)]
        out.append(face(ribbon([end + [0, d, h] for d, h in prof], 'carbon', sharp=(4,) if q.lod == 0 else ()), (0, -1, .3)))
        for xf in q.pick((.150, .330, .500), (.150, .330, .500), (.500,)):
            y1 = float(self.y(xf)) + .020
            yy = np.linspace(-1.93, y1, q.pick(9, 5, 3))
            topz = self.tray(np.full(len(yy), xf), yy) + .004
            z1 = topz[-1]
            low = [[y1 + .002, z1], [y1 + .030, z1 - .150], [y1 + .240, z1 - .215], [-1.90, .100]]
            low = rounded(low, [0, .030, .16, 0], q.pick(.02, .06, .2), closed=False)[1:]
            line = np.array([*zip(yy, topz), *low])
            out.append(plate(line, .008, 'carbon', .0018, ((xf, 0, 0), (0, 1, 0), (0, 0, 1))))
        return out

    # ---------------------------------------------------------------------------------------- light
    def edge_path(self):
        """From the middle along the tail edge, round the corner and on along the shoulder line."""
        sh = self.h.shell_skin
        x = np.array([0, .11, .22, .33, .43, .52, .585])
        a = np.stack([x, self.y(x) - .0005, self.top(x) - .0125], 1)
        y = np.array([self.yc + d for d in (.035, .10, .19, .30, .42, .54)] + [S.NEEDLE - .014])
        u = np.array([edge_u(sh, 3, k) for k in y])
        p, _, _, n = sh.frame(u, np.full(len(u), 3.))
        corner = np.array([[self.xc - .004, self.yc - .004, self.zc + .0035]])
        return through(np.vstack([a[3:0:-1] * [-1, 1, 1], a, corner, p - n * .0030]), 700)

    def edge_light(self):
        q = self.q
        path = self.edge_path()
        path = path[np.argmax(path[:, 0] >= 0):]
        path[0, 0] = 0
        path = resample(path, q.pick(.028, .06, .16))
        t = unit(np.gradient(path, axis=0))
        t[0] = 1, 0, 0
        across = unit(UP - t * (t @ UP)[:, None])
        out = unit(np.cross(across, t))
        out = np.where((out[:, :1] - out[:, 1:2]) > 0, out, -out)
        s = np.linspace(0, 1, len(path))
        h = .0074 * (1 - smooth(.62, 1., s) * .84)
        d = .0090 * (1 - smooth(.60, .80, s) * .30)
        sec = [(-1, -1.1), (-1, .25), (-.70, .80), (0, 1), (.70, .80), (1, .25), (1, -1.1)] if q.lod < 2 else [(-1, -.9), (-.8, .8), (.8, .8), (1, -.9)]
        m = light_line(path, across, out, h, d, 'taillight', sec, (1, 5) if q.lod < 2 else ())
        return face(m, (.6, -1, 0))

    def slot(self):
        """Dark lining behind the slot in the flank."""
        sh = self.h.shell_skin
        # From rim to rim, a finger's breadth below the skin: at the tail the upper rim already lies on the flat deck.
        rows = []
        for uv in self.h.slot_rims:
            k = np.unique(np.linspace(0, len(uv) - 1, self.q.pick(10, 5, 3)).round().astype(int))
            p, _, _, n = sh.frame(*uv[k].T)
            rows.append(p - n * .013)
        return [face(ribbon(rows, 'interior'), (1, 0, 0))]

    def brake(self):
        """Band in the channel under the light: fine upright ribs that fill with light under braking."""
        q = self.q
        x = np.linspace(0, .600, q.pick(61, 9, 4))
        y = self.y(x) + .029
        rib = (np.arange(len(x)) % 2) * .0035 if q.lod == 0 else 0
        zu, zl = self.top(x) - .0265, self.top(x) - .0565
        rows = [np.stack([x, y + .006, zu], 1), np.stack([x, y - rib, zu - .0025], 1), np.stack([x, y - rib, zl + .0025], 1), np.stack([x, y + .006, zl], 1)]
        m = face(ribbon(rows, 'brakelight', sharp=(1, 2)), (0, -1, 0))
        lo, hi = np.interp(m.p[:, 0], x, zl), np.interp(m.p[:, 0], x, zu)
        m.uv = np.stack([m.p[:, 0], np.clip((m.p[:, 2] - lo) / (hi - lo), 0, 1)], 1)
        m.across = np.tile(UP, (len(m.p), 1))
        return m

    # ---------------------------------------------------------------------------------------- eye spots
    def eyes(self):
        """Round lights along the haunch that grow towards the tail: the eye spots on the feathers of the argus."""
        q, sh = self.q, self.h.shell_skin
        out = []
        for y, r in S.EYES[:q.pick(9, 9, 6)]:
            row = self.h.eye_row
            o, _, _, n = (a[0] for a in sh.frame([edge_u(sh, row, y)], [row]))
            out.append(dot(o + n * .0008, n, r, 'taillight', .0022, q.pick(3, 1, 1), q.pick(18, 8, 6)))
        return out

    # ---------------------------------------------------------------------------------------- fins
    def _fin(self):
        """Planform of a fin: point on the leading and the trailing edge for a height, 0 on the deck and 1 at the tip."""
        f, b = np.array(S.FIN['front']), np.array(S.FIN['back'])
        z = self.h.shell_skin.p(*self.h.shell_skin.locate([f, b], TOP, top_on).T)[:, 2]
        f, b = np.array([*f, z[0]]), np.array([*b, z[1]])
        length = np.linalg.norm(b - f)
        c = unit(b - f)
        w = unit(np.array([-c[1], c[0], 0]))
        a = np.radians(S.FIN['cant'])
        up = np.cos(a) * unit(np.cross(c, w) * np.sign(np.cross(c, w)[2])) + np.sin(a) * w

        def at(h):
            h = np.asarray(h, float)
            over, under = np.maximum(h, 0), np.maximum(-h, 0)
            le = length * (.50 * over ** 1.15 + .42 * over ** 7 + .06 * under)
            te = length * (1 + .23 * over ** 1.3 - .42 * under)
            base = f + up * (S.FIN['height'] * over - .175 * under)[:, None]
            return base + c * le[:, None], base + c * te[:, None]
        return at, w, c, up, length

    def fins(self):
        q = self.q
        at, w, c, up, _ = self._fin()
        h = np.concatenate([[-1.] if q.lod == 2 else [-1., -.3], np.linspace(0, .80, q.pick(7, 4, 2)), q.pick([.87, .925, .965, .99, 1.], [.92, 1.], [1.])])
        a, b = at(h)
        chord = np.array([0, .02, .07, .17, .32, .52, .74, .92, 1.0])
        thick = np.array([0, .30, .58, .86, 1.0, .92, .60, .28, .16])
        if q.lod:
            k = [0, 2, 4, 6, 8] if q.lod == 1 else [0, 4, 8]
            chord, thick = chord[k], thick[k]
        t = .0066 * (1 - .52 * np.clip(h, 0, 1) ** 1.4)
        ring = [(x, y) for x, y in zip(chord, thick)] + [(x, -y) for x, y in zip(chord, thick)][:0:-1]
        p = np.stack([a + (b - a) * x + w * (t * y)[:, None] for x, y in ring], 1)
        k = len(chord)
        out = [sweep(p, 'carbon', sharp=(k - 1, k), caps=(False, True))]
        return [m.moved(-np.array(S.HINGE)) for m in out]

    def fin_light(self):
        """One upright line on the trailing edge: from behind, light on three sides frames the tail."""
        q = self.q
        at, w, c, up, _ = self._fin()
        h = np.linspace(.10, .955, q.pick(14, 6, 3))
        b = at(h)[1]
        n = len(b)
        half = .0030 * (.35 + .65 * np.sin(np.pi * np.clip(np.linspace(.06, 1.0, n), 0, 1)) ** .5)
        sec = [(-1, -.4), (-1, .6), (0, 1), (1, .6), (1, -.4)] if q.lod < 2 else [(-1, .5), (1, .5)]
        m = light_line(b, np.tile(w, (n, 1)), np.tile(c, (n, 1)), half, np.full(n, .0034), 'taillight', sec)
        return face(m, c).moved(-np.array(S.HINGE))

    def boots(self):
        """Gloss black foot out of which the fin rises."""
        q, sh = self.q, self.h.shell_skin
        if q.lod == 2:
            return []
        at, w, c, up, length = self._fin()
        root = at([0.])[0][0]
        s = np.linspace(0, np.pi, q.pick(22, 10, 0))
        rows = []
        for f, rise in ((-1.06, -.0016), (-1., .0014), (-.55, .0030), (0, .0034), (.55, .0030), (1., .0014), (1.06, -.0016)):
            x = length * .5 * (1 - np.cos(s) * (1.12 + .02 * (abs(f) > 1)))
            p = root + c * x[:, None] + w * (f * .0165 * np.sin(s) ** .8)[:, None]
            uv = sh.locate(p[:, :2], TOP, top_on)
            p, _, _, n = sh.frame(uv[:, 0], uv[:, 1])
            rows.append(p + n * rise)
        return [face(ribbon(rows, 'paint_dark'), (0, 0, 1))]

    # ---------------------------------------------------------------------------------------- exhausts, plate
    PIPE_R, WIDE = .0335, 1.95

    def exhaust(self):
        """One flat oval tip in local space: origin at the centre of the opening, axis along Y (outwards = -Y)."""
        q, r = self.q, self.PIPE_R
        prof = [(.100, r - .003), (.014, r), (.005, r - .0004), (.0012, r - .0018), (0, r - .0036), (.0014, r - .0054), (.006, r - .0064), (.050, r - .0078), (.150, r - .0110)]
        if q.lod:
            prof = [prof[i] for i in ((0, 1, 4, 6, 8) if q.lod == 1 else (1, 4, 8))]
        m = lathe([(-a, b) for a, b in prof], q.pick(40, 16, 8), 'exhaust').moved(r=rot('z', -90))
        m.p[:, 0] *= self.WIDE
        m.n = unit(m.n / [self.WIDE, 1, 1])
        rho = np.hypot(m.p[:, 0] / self.WIDE, m.p[:, 2])
        out = (m.p[:, 1] < .012) & (rho > r - .0030) if q.lod < 2 else m.p[:, 1] < .013
        if (m.n * m.p)[out][:, [0, 2]].sum() < 0:
            m = m.flipped()
        th = np.linspace(0, 2 * np.pi, q.pick(24, 12, 8), endpoint=False)
        glow = fill(np.stack([self.WIDE * (r - .0105) * np.cos(th), np.full_like(th, .146), (r - .0105) * np.sin(th)], 1), (0, -1, 0), 'exhaust')
        return [m, glow]

    def exhaust_pos(self):
        x, z = S.PIPE
        return np.array([x, float(self.y(x)) + .050, z])

    def bezel(self):
        """Carbon collar round an exhaust, standing out of the mesh."""
        q, r = self.q, self.PIPE_R
        if q.lod == 2:
            return []
        o = self.exhaust_pos()
        th = np.linspace(0, 2 * np.pi, q.pick(36, 14, 0), endpoint=False)
        prof = [(.020, .062), (.017, .030), (.0125, .0235), (.0065, .0245), (.0040, .034), (.0040, .075)]
        if q.lod:
            prof = [prof[i] for i in (0, 1, 3, 5)]
        ring = lambda g, d: o + np.stack([(r * self.WIDE + g) * np.cos(th), np.full_like(th, d), (r + g) * np.sin(th)], 1)
        m = grid_mesh(np.stack([ring(g, d) for g, d in prof], 1), 'carbon', closed_u=True)
        first = np.hypot((m.p[:, 0] - o[0]) / self.WIDE, m.p[:, 2] - o[2]) > r + .008
        return [m if (m.n * (m.p - o))[first][:, [0, 2]].sum() > 0 else m.flipped()]

    def plate(self):
        z, h, w = S.PLATE
        y = float(self.y(0)) + .060
        loop = rounded([[-w, z - h], [w, z - h], [w, z + h], [-w, z + h]], .008, .01)
        base = plate(loop, .008, 'metal', .0015, ((0, y, 0), (1, 0, 0), (0, 0, 1)), both=False)
        g = .012
        back = plate(rounded([[-w - g, z - h - g], [w + g, z - h - g], [w + g, z + h + g], [-w - g, z + h + g]], .020, .01), .036, 'paint_dark', .004,
                     ((0, y + .020, 0), (1, 0, 0), (0, 0, 1)), both=False)
        f = .003
        q = np.array([[-w + f, z - h + f], [w - f, z - h + f], [w - f, z + h - f], [-w + f, z + h - f]])
        p = np.stack([q[:, 0], np.full(4, y - .0046), q[:, 1]], 1)
        face_ = Mesh(p, np.tile([0, -1.0, 0], (4, 1)), [[0, 1, 2], [0, 2, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]], 'plate')
        return [face_] if self.q.lod == 2 else [base, face_, back]
