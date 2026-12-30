"""The tail: horn light in a dark band, plate, four exhausts in pairs, diffuser, and the wing between the haunches."""
import numpy as np
import form as S
from face import solid_of
from solid import face, fill, lathe, offset_loop, plate, ribbon, rot, sweep
from surf import FRONT, Mesh, grid_mesh, resample, rounded, smooth, through, unit

Z = np.array([0, 0, 1.0])


class Stern:
    def __init__(self, hull):
        self.b, self.q = hull, hull.q
        self.lid = hull.rear.p(np.full(300, 16.0), np.linspace(3, 11, 300))[::-1]                   # from the middle to the tip
        self.shelf = hull.rump.p(np.linspace(0, hull.rump.nu - 1, 300), np.full(300, 3.0))[::-1]
        self.tip = self.lid[-1]
        # Lower edge of the painted body from the wheel round the corner to the middle
        u = np.linspace(13, 16, 200)
        side = hull.rear.p(u, np.zeros(200))
        self.hem = np.vstack([side[side[:, 1] < -1.83], hull.rump.p(np.linspace(0, hull.rump.nu - 1, 200), np.zeros(200))[1:]])[::-1]

    def at(self, line, x):
        return np.stack([np.interp(x, line[:, 0], line[:, i]) for i in range(3)], 1)

    @staticmethod
    def inward(x):
        """Into the car: forwards, and round the corner also towards the middle."""
        k = smooth(.72, .94, x)
        return np.stack([-.62 * k, 1 - .2 * k, 0 * x], 1)

    # ---------------------------------------------------------------------------------------- light band
    def band(self):
        """Gloss black hollow between the edge of the lid and the bumper."""
        q = self.q
        x = np.concatenate([np.linspace(0, .80, q.pick(18, 8, 5)), q.pick([.84, .872, .895, .915, .930, .940], [.87, .915, .938], [.90, .936])])
        a, b = self.at(self.lid, x), self.at(self.shelf, x)
        gap = np.clip((a[:, 2] - b[:, 2]) / .08, 0, 1)[:, None]
        i = self.inward(x)
        rows = [a + i * .026 * gap + Z * .002, a + i * .066 * gap - Z * .003 * gap, a + i * .074 * gap - Z * .014 * gap,
                b + i * .066 * gap + Z * .012 * gap, b + i * .058 * gap + Z * .001, b + i * .026 * gap - Z * .002]
        return [face(ribbon(rows, 'paint_dark', sharp=(1, 4) if q.lod < 2 else ()), (0, -1, 0))]

    def horn_line(self, x):
        """Middle and half height of the horn light at x."""
        a, b = self.at(self.lid, x), self.at(self.shelf, x)
        s = np.clip(x / self.tip[0], 0, 1)
        room = a[:, 2] - b[:, 2]
        w = np.minimum(.0150 * (1 - .50 * smooth(.50, 1, s)), room * .30)
        f = .46 + .10 * smooth(.5, .95, s)
        p = b + (a - b) * f[:, None] + self.inward(x) * np.minimum(.016, room * .3)[:, None]
        return p, w

    def horn(self):
        """One light across the whole car: level in the middle, up at both ends into a point behind the corner."""
        q = self.q
        x = np.concatenate([np.linspace(0, .82, 60), np.linspace(.82, self.tip[0] - .006, 30)[1:]])
        p, w = self.horn_line(x)
        r = resample(np.column_stack([p, w]), q.pick(.020, .06, .14))
        p, w = r[:, :3], r[:, 3]
        t = unit(np.gradient(p, axis=0))
        t[0] = 1, 0, 0
        n = unit(Z - t * t[:, 2:])
        out = unit(np.cross(t, n))
        out *= np.sign(out[:, :1] * .4 - out[:, 1:2])
        sec = [(-1, -1.3), (-1, .30), (-.66, .78), (0, .92), (.66, .78), (1, .30), (1, -1.3)] if q.lod < 2 else [(-1, 0), (-.7, .7), (.7, .7), (1, 0)]
        g = np.stack([p + n * (w * c)[:, None] + out * (w * d)[:, None] for c, d in sec], 1)
        lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        uv = np.stack([np.tile(lu[:, None], (1, len(sec))), np.tile((np.array([c for c, _ in sec]) + 1) / 2, (len(p), 1))], 2)
        m = grid_mesh(g, 'taillight', sharp_v=(1, 5) if q.lod < 2 else (), uv=uv)
        m.across = n[np.abs(m.uv[:, :1] - lu).argmin(1)]
        return [face(m, (.4, -1, 0))]

    def brake(self):
        """Ribbed band below the horn that fills with light under braking."""
        q = self.q
        x = np.linspace(0, .845, q.pick(78, 14, 6))
        p, w = self.horn_line(x)
        b = self.at(self.shelf, x)
        i = self.inward(x)
        hi, lo = p[:, 2] - w - .0045, b[:, 2] + .0060
        hi = np.maximum(hi, lo + .002)
        base = b + i * .030
        rib = (np.arange(len(x)) % 2) * .004 if q.lod == 0 else 0 * x
        row = lambda d, z: np.column_stack([(base + i * (d if np.ndim(d) else np.full(len(x), d))[:, None])[:, :2], z])
        rows = [row(.010, hi), row(rib, hi - .003), row(rib, lo + .003), row(.010, lo)]
        m = face(ribbon(rows, 'brakelight', sharp=(1, 2)), (0, -1, 0))
        l, h = np.interp(m.p[:, 0], x, lo), np.interp(m.p[:, 0], x, hi)
        m.uv = np.stack([m.p[:, 0], np.clip((m.p[:, 2] - l) / (h - l), 0, 1)], 1)
        m.across = np.tile(Z, (len(m.p), 1))
        return [m]

    # ---------------------------------------------------------------------------------------- plate
    def plate(self):
        q = self.q
        y = float(self.b.rump.p(np.array([self.b.rump.nu - 1.0]), np.array([1.5]))[0, 1]) + .008
        w, h, zc = .200, .0415, .596
        loop = rounded([[-w, zc - h], [w, zc - h], [w, zc + h], [-w, zc + h]], .009, .01)
        base = plate(loop, .008, 'metal', .0015, ((0, y, 0), (1, 0, 0), (0, 0, 1)), both=False)
        f = .003
        k = np.array([[-w + f, zc - h + f], [w - f, zc - h + f], [w - f, zc + h - f], [-w + f, zc + h - f]])
        p = np.stack([k[:, 0], np.full(4, y - .0046), k[:, 1]], 1)
        label = Mesh(p, np.tile([0, -1.0, 0], (4, 1)), [[0, 1, 2], [0, 2, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]], 'plate')
        if q.lod == 2:
            return [label]
        # Its bracket stands on the mesh of the bay.
        hold = rounded([[-w - .036, zc - .062], [w + .036, zc - .062], [w + .052, zc + .062], [-w - .052, zc + .062]], .012, .01)
        return [plate(hold, .036, 'paint_dark', .004, ((0, y + .0215, 0), (1, 0, 0), (0, 0, 1)), both=False), base, label]

    def bay(self):
        q = self.q
        out = [self.b.up['bay'].mesh({'*': None}, 'grille', offset=-.044)]
        # Ledge between the mesh and the carbon below
        x = np.linspace(0, .385, q.pick(8, 4, 2))
        a = self.at(self.hem, x)
        out.append(face(ribbon([a + [0, .008, .011], a + [0, .070, .013]], 'carbon'), (0, 0, 1)))
        if q.lod < 2:
            # A bar on each side of the plate, in line with its middle
            x = np.linspace(.225, .400, q.pick(6, 3, 0))
            u = self.b.rump.locate(np.stack([x, np.full_like(x, .600)], 1), FRONT, lambda p, n: n[:, 1] < -.02)
            y = self.b.rump.p(*u.T)[:, 1]
            sec = [(.050, .010), (.016, .007), (.012, .003), (.012, -.003), (.016, -.007), (.050, -.010)]
            out.append(face(ribbon([np.stack([x, y + d, .600 + h + 0 * x], 1) for d, h in sec], 'paint_dark'), (0, -1, 0)))
        return out

    # ---------------------------------------------------------------------------------------- lower part
    PAIR = np.array([.500, .372])       # x, z of the middle of a pair
    HALF = .0665                        # from there to each pipe
    PIPE = .0570                        # radius of a pipe
    MOUTH = -2.356

    def apron_y(self, x, z):
        k = self.at(self.hem, x)
        return k[:, 1] + .014 + np.maximum(k[:, 2] - z, 0) * .16

    @staticmethod
    def dz(y):
        """Ramp of the diffuser."""
        return .100 + .180 * np.clip((-1.55 - y) / .74, 0, 1.05) ** 1.3

    def apron(self):
        """Carbon below the paint, from wheel to wheel, with an oval frame round each pair of pipes."""
        q = self.q
        out = []
        hem = self.hem
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(hem, axis=0), axis=1))])
        x0, x1 = self.PAIR[0] - .166, self.PAIR[0] + .166
        low = lambda x: .285 + .030 * smooth(.68, .93, x)
        def strip(a, b, n):
            p = np.stack([np.interp(np.linspace(a, b, n), s, hem[:, i]) for i in range(3)], 1)
            t = unit(np.gradient(p, axis=0) * [1, 1, 0])
            i = np.stack([-t[:, 1], t[:, 0], 0 * t[:, 0]], 1)
            i *= np.sign(i[:, 1:2] - .3 * p[:, :1] * i[:, :1])
            zl = low(p[:, 0])
            turn = smooth(.70, .84, p[:, 0])[:, None]
            def skin(zz):
                plain = np.column_stack([p[:, 0], self.apron_y(p[:, 0], zz), zz])
                return plain + (np.column_stack([(p + i * (.014 + (p[:, 2] - zz) * .16)[:, None])[:, :2], zz]) - plain) * turn
            rows = [skin(p[:, 2] + .012)] + [skin(p[:, 2] + (zl - p[:, 2]) * f) for f in (.02, .5, 1.0)]
            rows.append(rows[-1] + i * .012 - Z * .006)
            rows.append(rows[-1] + i * .22)
            return face(ribbon(rows, 'carbon', sharp=(3,)), (.2, -1, 0))
        sx = lambda x: float(np.interp(x, hem[:np.argmax(hem[:, 0]), 0], s[:np.argmax(hem[:, 0])]))
        out.append(strip(0, sx(x0), q.pick(8, 4, 3)))
        out.append(strip(sx(x1), s[-1], q.pick(18, 9, 5)))
        # Frame: a ring from the rectangle that is missing to the oval
        c, z0 = self.PAIR
        w, h = self.HALF + self.PIPE + .013, self.PIPE + .013
        n = q.pick(48, 22, 12)
        oval = resample(rounded([[c - w, z0 - h], [c + w, z0 - h], [c + w, z0 + h], [c - w, z0 + h]], h * .98, .004), .002, True)
        a = np.arctan2((oval[:, 1] - z0) * 2.0, oval[:, 0] - c)
        th = np.linspace(-np.pi, np.pi, n, endpoint=False) + np.pi / n
        o = np.argsort(a)
        oval = np.stack([np.interp(th, a[o], oval[o, i], period=2 * np.pi) for i in (0, 1)], 1)
        d = np.stack([np.cos(th), np.sin(th) / 2.0], 1)
        zt = lambda x: self.at(self.hem, x)[:, 2] + .012
        k = np.minimum((x1 - c) / np.maximum(np.abs(d[:, 0]), 1e-9), np.where(d[:, 1] > 0, (.482 - z0) / np.maximum(d[:, 1], 1e-9), (z0 - .285) / np.maximum(-d[:, 1], 1e-9)))
        box = np.stack([c + d[:, 0] * k, z0 + d[:, 1] * k], 1)
        # A sample sits exactly in each corner, or the corners would stay open.
        for cx, cz in ((x0, .285), (x1, .285), (x1, .482), (x0, .482)):
            box[np.argmin(np.hypot(box[:, 0] - cx, box[:, 1] - cz))] = cx, cz
        lift = lambda p2, dy=0: np.stack([p2[:, 0], self.apron_y(p2[:, 0], p2[:, 1]) + dy, p2[:, 1]], 1)
        grow = lambda g: offset_loop(oval, -g)
        flat = float(self.apron_y(np.array([c]), np.array([z0]))[0])
        ring = lambda g, y: np.insert(grow(g), 1, y, axis=1)
        rows = [lift(box), lift(box + (grow(.020) - box) * .6), lift(grow(.016)), ring(.013, flat - .020), ring(.008, flat - .025), ring(.002, flat - .024), ring(-.001, flat - .018), ring(-.003, flat + .060)]
        if q.lod:
            rows = [rows[i] for i in ((0, 2, 4, 7) if q.lod == 1 else (0, 2, 7))]
        m = grid_mesh(np.stack(rows, 1), 'carbon', closed_u=True, sharp_v=(2, 5) if q.lod == 0 else (1, 2) if q.lod == 1 else (1,))
        out.append(face(m, (0, -1, 0)))
        e = np.linspace(0, 2 * np.pi, q.pick(32, 14, 8), endpoint=False)
        r = self.PIPE - .003
        holes = [np.stack([c + sgn * self.HALF + r * np.cos(e), np.full_like(e, flat + .058), z0 + r * np.sin(e)], 1) for sgn in (-1, 1)]
        out.append(fill(ring(-.001, flat + .058), (0, -1, 0), 'paint_dark', holes=holes))
        return out

    def diffuser(self):
        q = self.q
        out = []
        x = np.linspace(0, .690, q.pick(8, 5, 3))
        ys = np.linspace(-1.55, -2.300, q.pick(12, 6, 4))
        edge = self.apron_y(x, np.full_like(x, .285)) + .012
        g = np.stack([np.stack([x, y + (edge + 2.300) * np.clip((-2.0 - y) / .30, 0, 1), np.full_like(x, self.dz(y))], 1) for y in ys], 1)
        out.append(face(grid_mesh(g, 'carbon'), (0, 0, -1)))
        # Four deep fins each side; the outer one closes the tunnel.
        for xf in q.pick((.130, .305, .480, .690), (.130, .305, .480, .690), (.690,)):
            y0, y1 = -1.64, float(self.apron_y(np.array([xf]), np.array([.285]))[0]) + .012
            yy = np.linspace(y0, y1, q.pick(9, 5, 3))
            topz = [self.dz(v) + .004 for v in yy]
            low = [[y1 - .004, .262], [y1 + .030, .150], [y1 + .130, .118], [y0 - .06, .096]]
            out.append(plate(np.array([*zip(yy, topz), *low]), .009 if xf < .6 else .012, 'carbon', .0018, ((xf, 0, 0), (0, 1, 0), (0, 0, 1))))
        # Blade along the lower ends of the fins
        if q.lod < 2:
            x = np.linspace(0, .690, q.pick(9, 5, 2))
            back = self.apron_y(x, np.full_like(x, .285)) + .034
            sec = [(0, .002), (.005, .0065), (.045, .0095), (.095, .0035), (.124, -.0085), (.095, -.0095), (.045, -.0025), (.005, -.0025)]
            if q.lod:
                sec = [sec[i] for i in (0, 2, 4, 6)]
            out.append(sweep(np.stack([np.stack([x, back + a, np.full_like(x, .158) + b], 1) for a, b in sec], 1), 'carbon', sharp=(0,), caps=(False, False)))
        return out

    def rain(self):
        """Fog and rain light: a slim bar low in the middle of the apron."""
        if self.q.lod == 2:
            return []
        y = float(self.apron_y(np.array([0.0]), np.array([.35]))[0]) - .002
        loop = [[-.092, .3385], [.092, .3385], [.080, .3615], [-.080, .3615]]
        hollow = [[-.112, .326], [.112, .326], [.094, .374], [-.094, .374]]
        m = plate(rounded(loop, .004, .01), .010, 'taillight', .0015, ((0, y - .004, 0), (1, 0, 0), (0, 0, 1)), both=False)
        self.pod = plate(rounded(hollow, .008, .01), .022, 'paint_dark', .003, ((0, y + .005, 0), (1, 0, 0), (0, 0, 1)), both=False)
        m.uv = np.stack([m.p[:, 0], np.clip((m.p[:, 2] - .3385) / .023, 0, 1)], 1)
        m.across = np.tile(Z, (len(m.p), 1))
        return [m]

    def gills(self):
        """Dark slits at the corners, bent like the horn, that let the air out from behind the hind wheels."""
        out = [self.b.up['gill'].mesh({'*': None}, 'grille', offset=-.028)]
        return out

    # ---------------------------------------------------------------------------------------- exhausts
    def exhaust(self):
        """The right pair in local space: origin between the two mouths, axis along Y."""
        q, r = self.q, self.PIPE
        prof = [(.120, r - .004), (.016, r), (.007, r - .0003), (.0018, r - .0020), (0, r - .0045), (.0018, r - .0068), (.007, r - .0080), (.055, r - .0095), (.055, r - .0150), (.150, r - .0155)]
        if q.lod:
            prof = [prof[i] for i in ((0, 1, 4, 6, 9) if q.lod == 1 else (1, 4, 9))]
        out = []
        n = q.pick(28, 13, 8)
        for sx in (-1, 1):
            m = lathe([(-a, b) for a, b in prof], n, 'exhaust', sharp=(7, 8) if q.lod == 0 else ()).moved(r=rot('z', -90))
            k = (m.p[:, 1] < .02) & (np.hypot(m.p[:, 0], m.p[:, 2]) > r - .003)
            if (m.n * m.p)[k][:, [0, 2]].sum() - m.n[k][:, 1].sum() * .01 < 0:
                m = m.flipped()
            th = np.linspace(0, 2 * np.pi, q.pick(20, 10, 8), endpoint=False)
            glow = fill(np.stack([(r - .015) * np.cos(th), np.full_like(th, .146), (r - .015) * np.sin(th)], 1), (0, -1, 0), 'exhaust')
            out += [m.moved((sx * self.HALF, 0, 0)), glow.moved((sx * self.HALF, 0, 0))]
        return out

    def exhaust_pos(self):
        return np.array([self.PAIR[0], self.MOUTH, self.PAIR[1]])

    # ---------------------------------------------------------------------------------------- wing
    HINGE = np.array([0, -2.080, .955])

    def _wing(self, f):
        """Leading edge, trailing edge and height of the wing at span fraction f; it sags a little between the haunches."""
        te = -2.378 + .052 * f ** 2.2
        return te + .262 - .016 * f ** 2, te, .982 + .010 * f ** 2.4

    def _end(self, y, z):
        """Where the inner wall of the haunch stands at (y, z)."""
        rear = self.b.rear
        y = np.clip(y, -2.30, None)
        v = np.linspace(6.05, 9, 80)
        long = rear.p(np.linspace(12, 16, 200), np.full(200, 6.4))[:, 1]
        out = []
        for yy, zz in zip(y, z):
            wall = rear.p(np.full(80, np.interp(-yy, -long, np.linspace(12, 16, 200))), v)
            out.append(np.interp(-zz, -wall[:, 2], wall[:, 0]))
        return np.array(out)

    def wing(self):
        """A plank of carbon that fills the hollow between the haunches; its ends follow their walls at a finger's breadth."""
        q = self.q
        f = np.concatenate([np.linspace(0, .90, q.pick(12, 6, 3)), q.pick([.96, 1.0], [1.0], [1.0])])
        le, te, zt = self._wing(f)
        zl = zt - .020
        c = np.array([0, .012, .05, .13, .27, .45, .65, .84, 1.0])
        th = np.array([0, .0055, .0105, .0155, .0185, .0185, .0155, .0110, .0070])
        camber = -.010 * np.sin(np.pi * c ** .8)
        if q.lod:
            k = [0, 2, 4, 6, 8]
            c, th, camber = c[k], th[k], camber[k]
        ring = [(ci, cb + t * .42) for ci, cb, t in zip(c, camber, th)] + [(ci, cb - t) for ci, cb, t in zip(c, camber, th)][:0:-1]
        yy = np.stack([le + (te - le) * u for u, _ in ring], 1)
        zz = np.stack([zl + (zt - zl) * u + w for u, w in ring], 1)
        end = self._end(yy[-1], zz[-1]) - .010
        end = np.minimum(end, end.min() + .030)
        p = np.stack([f[:, None] * end[None], yy, zz], 2)
        k = len(c)
        # Painted like the haunches it bridges, carbon below
        out = [face(ribbon(np.moveaxis(p[:, :k], 1, 0), 'paint'), (0, 0, 1)), face(ribbon(np.moveaxis(np.concatenate([p[:, k - 1:], p[:, :1]], 1), 1, 0), 'carbon', sharp=(1,)), (0, 0, -1)),
               fill(p[-1], (1, 0, 0), 'carbon')]
        if q.lod < 2:
            line = rounded([[-2.142, .964], [-2.066, .715], [-2.225, .715], [-2.262, .966]], .008, .02)      # long enough to reach into the lid when raised
            out.append(plate(line, .018, 'paint_dark', .005, ((.385, 0, 0), (0, 1, 0), (0, 0, 1))))
        print('[check] wing half span', end.min().round(3), end.max().round(3))
        return [m.moved(-self.HINGE) for m in out]

    def wing_light(self):
        q = self.q
        f = np.linspace(0, .34, q.pick(8, 4, 2))
        _, y, z = self._wing(f)
        x = f * .74
        y = y - .0012
        m = face(ribbon([np.stack([x, y, z + h], 1) for h in (.0014, -.0050)], 'brakelight'), (0, -1, 0))
        m.uv[:, 1] = 1 - m.uv[:, 1] / m.uv[:, 1].max()
        m.across = np.tile(Z, (len(m.p), 1))
        return [m.moved(-self.HINGE)]
