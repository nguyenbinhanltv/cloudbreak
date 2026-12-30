"""The rear: light channel with the horn blades, mesh, exhausts, diffuser, number plate, wing."""
import numpy as np
import shape as S
from body import side_on
from solid import face, fill, lathe, offset_loop, plate, ribbon, rot, sweep
from surf import SIDE, Mesh, grid_mesh, resample, rounded, smooth, through, unit


class Tail:
    def __init__(self, body):
        self.b, self.q = body, body.q
        v = np.linspace(3.02, 11, 120)[::-1]
        e = body.rear.p(np.full(120, 16.0), v)
        self.ex, self.ey, self.ez = e.T
        s = body.rear.p(np.full(80, 16.0), np.linspace(0, 4.2, 80))
        self.sz, self.sx, self.sy = s[:, 2], s[:, 0], s[:, 1]

    def y(self, x):
        """Plan curve of the tail edge."""
        return np.interp(np.abs(x), self.ex, self.ey)

    def top(self, x):
        return np.interp(np.abs(x), self.ex, self.ez)

    def side(self, z):
        return np.interp(z, self.sz, self.sx)

    def xs(self, x1, n):
        return np.linspace(0, x1, n)

    # ---------------------------------------------------------------------------------------- static parts
    def channel(self):
        """Gloss black slot across the car that holds the lights, on a slim carbon lip."""
        q = self.q
        x = np.concatenate([self.xs(.76, q.pick(15, 7, 3)), [.80, .826]])
        y = self.y(x)
        rows = [np.stack([x, y + d, z], 1) for d, z in (
            (np.full_like(x, .006), self.top(x) - .010), (np.full_like(x, .050), self.top(x) - .016),
            (np.full_like(x, .060), self.top(x) - .030), (np.full_like(x, .060), np.full_like(x, .690)),
            (np.full_like(x, .050), np.full_like(x, .680)), (np.full_like(x, .018), np.full_like(x, .677)))]
        wall = face(ribbon(rows, 'paint_dark', sharp=(1, 4)), (0, -1, 0))
        lip = [(.022, .678), (.006, .6765), (.0015, .672), (.0005, .660), (.004, .650), (.014, .645), (.105, .640)]
        rows = [np.stack([x, y + d, np.full_like(x, z)], 1) for d, z in lip]
        cap = fill(np.stack([r[-1] for r in rows]), (1, 0, 0), 'carbon')
        bar = face(ribbon(rows, 'carbon', sharp=(1, 4)), (0, -1, 0))
        # Cheek inside the painted corner; the blades run across it into their slots.
        z = np.array([.645, .69, .735, .775, .800, .822])
        xs = self.side(z)
        ys = np.interp(z, self.sz, self.sy)
        end = [np.stack([xs - a, ys + d, z], 1) for a, d in ((.004, .012), (.012, .026), (.030, .066))]
        end.append(np.stack([np.full(6, .800), np.full(6, self.y(.80) + .061), z], 1))
        return [wall, bar, cap, face(ribbon(end, 'paint_dark'), (-1, -.5, 0))]

    def sill(self, x):
        """Height of the bar below the mesh: level over the diffuser, then up to the lower corners of the body."""
        return self.dz(-2.14) + .056 * smooth(.60, .80, x)

    def mesh(self):
        """Dark mesh with a carbon frame, set 10 cm into the tail. It leaves room for the exhausts, which run deeper."""
        q = self.q
        gate = 0 if q.lod == 2 else self.PIPE[0] + self.PIPE_R + .024
        out = []
        for x, z0, z1 in ((np.concatenate([np.linspace(gate, .60, q.pick(8, 4, 2)), [.68, .74, .80]]), None, .645),
                          (np.linspace(0, gate, 4), None, .485), (np.linspace(0, gate, 4), .612, .645)):
            if x[-1] == 0:
                continue
            z0 = self.sill(x) + .018 if z0 is None else np.full_like(x, z0)
            m = face(ribbon([np.stack([x, self.y(x) + .100, z], 1) for z in (np.full_like(x, z1), (z0 + z1) / 2, z0)], 'grille'), (0, -1, 0))
            m.uv = m.p[:, [0, 2]]
            out.append(m)
        z = np.linspace(.455, .690, 6)
        xs = self.side(z)
        ys = np.interp(z, self.sz, self.sy)
        side = [np.stack([xs - a, ys + d, z], 1) for a, d in ((.006, .018), (.022, .030), (.036, .104))]
        return out + [face(ribbon(side, 'carbon', sharp=(1,)), (-1, -.6, 0))]

    @staticmethod
    def dz(y):
        """Ramp of the diffuser."""
        return .100 + .292 * np.clip((-1.50 - y) / .66, 0, 1.05) ** 1.35

    def diffuser(self):
        q = self.q
        out = []
        x = self.xs(.628, q.pick(7, 4, 3))
        ys = np.linspace(-1.50, -2.140, q.pick(12, 6, 4))
        edge = self.y(x) + .002
        g = np.stack([np.stack([x, y + (edge + 2.140) * np.clip((-1.9 - y) / .24, 0, 1), np.full_like(x, self.dz(y))], 1) for y in ys], 1)
        out.append(face(grid_mesh(g, 'carbon'), (0, 0, -1)))
        # Trailing edge: a turned-up lip that closes against the mesh and runs on to the corners of the body.
        x = np.concatenate([self.xs(.60, q.pick(8, 4, 3)), q.pick([.64, .68, .72, .76, .792], [.68, .74, .792], [.70, .792])])
        edge = self.y(x) + .002 + .022 * smooth(.62, .80, x)
        rows = [np.stack([x, edge + d, self.sill(x) + h], 1) for d, h in ((0, 0), (-.007, .004), (-.010, .012), (-.008, .021), (.002, .025), (.104, .022))]
        out.append(face(ribbon(rows, 'carbon', sharp=(4,)), (0, -1, .3)))
        # Its lower face where no ramp backs it.
        k = x >= .59
        out.append(face(ribbon([rows[0][k], rows[0][k] + [0, .10, 0]], 'carbon'), (0, 0, -1)))
        # Fins, cut up towards the tail. They stand on a slim blade that closes the tunnels below.
        for xf in q.pick((.165, .325, .480, .628), (.165, .325, .480, .628), (.628,)):
            y0, y1 = -1.62, float(self.y(xf)) - .004
            yy = np.linspace(y0, y1 + .008, q.pick(9, 5, 3))
            topz = [self.dz(v) + .004 for v in yy]
            low = [[y1 + .008, .285], [y1 + .034, .178], [y1 + .150, .160], [y1 + .310, .112], [y0 - .06, .100]] if xf < .6 else [[y1 + .006, .270], [y1 + .034, .136], [y1 + .110, .104], [y0 - .04, .094]]
            line = np.array([*zip(yy, topz), *low])
            out.append(plate(line, .008 if xf < .6 else .011, 'carbon', .0018, ((xf, 0, 0), (0, 1, 0), (0, 0, 1))))
        x = self.xs(.627, q.pick(9, 4, 2))
        back, rise = self.y(x) + .026, .168 + .014 * (1 - (x / .627) ** 2)
        sec = [(0, .002), (.005, .0065), (.045, .0095), (.095, .0035), (.124, -.0085), (.095, -.0095), (.045, -.0025), (.005, -.0025)]
        if q.lod:
            sec = [sec[i] for i in (0, 2, 4, 6)]
        out.append(sweep(np.stack([np.stack([x, back + a, rise + b], 1) for a, b in sec], 1), 'carbon', sharp=(0,), caps=(False, False)))
        # Rain light: two small upright blades, the horns once more.
        if q.lod < 2:
            y1 = float(self.y(0)) - .012
            pod = rounded([[-.034, .245], [.034, .245], [.026, .372], [-.026, .372]], .008, .01)
            out.append(plate(pod, .030, 'paint_dark', .003, ((0, y1 + .014, 0), (1, 0, 0), (0, 0, 1))))
        return out

    def rain(self):
        y1 = float(self.y(0)) - .014
        blade = rounded([[.0125, .258], [.0205, .258], [.0135, .360], [.0085, .360]], .003, .006)
        m = plate(blade, .010, 'taillight', .0015, ((0, y1, 0), (1, 0, 0), (0, 0, 1)), both=False)
        x, z = m.p[:, 0], m.p[:, 2]
        a, b = np.interp(z, [.258, .360], [.0125, .0085]), np.interp(z, [.258, .360], [.0205, .0135])
        m.uv = np.stack([z, np.clip((x - a) / (b - a), 0, 1)], 1)
        m.across = np.tile([1.0, 0, 0], (len(m.p), 1))
        return m

    PIPE = np.array([.146, .548])       # x, z of the tip centre
    PIPE_R = .0660

    def shroud(self):
        """Carbon bezel round both exhausts, with a dark plate close behind the tips."""
        q = self.q
        if q.lod == 2:
            return []
        x0, z0 = self.PIPE
        y = float(self.y(x0))
        w, h = x0 + self.PIPE_R + .016, self.PIPE_R + .015
        base = resample(rounded([[-w, z0 - h], [w, z0 - h], [w, z0 + h], [-w, z0 + h]], h * .98, .01), q.pick(.028, .07, 0), True)
        ring = lambda grow, yy: np.insert(offset_loop(base, -grow), 1, yy, axis=1)
        rings = [ring(.034, y + .100), ring(.020, y + .046), ring(.015, y + .038), ring(.004, y + .037), ring(0, y + .042), ring(-.002, y + .076)]
        if q.lod:
            rings = [rings[i] for i in (0, 2, 3, 5)]
        m = grid_mesh(np.stack(rings, 1), 'carbon', closed_u=True, sharp_v=(1, 4) if q.lod == 0 else (1, 2))
        m = m if (m.n * (m.p - np.array([0, y + .07, z0])))[:, [0, 2]].sum() > 0 else m.flipped()
        th = np.linspace(0, 2 * np.pi, q.pick(40, 16, 8), endpoint=False)
        r = self.PIPE_R - .003
        holes = [np.stack([sx * x0 + r * np.cos(th), np.full_like(th, y + .074), z0 + r * np.sin(th)], 1) for sx in (-1, 1)]
        return [m, fill(ring(0, y + .074), (0, -1, 0), 'paint_dark', holes=holes)]

    def exhaust(self):
        """One tip in local space: origin at the centre of the opening, axis along Y (outwards = -Y)."""
        q, r = self.q, self.PIPE_R
        prof = [(.120, r - .004), (.016, r), (.007, r - .0003), (.0018, r - .0020), (0, r - .0045), (.0018, r - .0068), (.007, r - .0080), (.055, r - .0095), (.055, r - .0150), (.150, r - .0155)]
        if q.lod:
            prof = [prof[i] for i in ((0, 1, 4, 6, 9) if q.lod == 1 else (1, 4, 9))]
        m = lathe([(-a, b) for a, b in prof], q.pick(40, 16, 8), 'exhaust', sharp=(7, 8) if q.lod == 0 else ())
        # lathe spins round X; turn it to point backwards
        m = m.moved(r=rot('z', -90))
        outer = m.p[:, 1] > .1
        outer &= np.hypot(m.p[:, 0], m.p[:, 2]) > r - .006
        if q.lod < 2 and (m.n * m.p)[outer][:, [0, 2]].sum() < 0 or q.lod == 2 and (m.n * m.p)[m.p[:, 1] > .1][:, [0, 2]].sum() > 0:
            m = m.flipped()
        th = np.linspace(0, 2 * np.pi, q.pick(24, 12, 8), endpoint=False)
        glow = fill(np.stack([(r - .015) * np.cos(th), np.full_like(th, .146), (r - .015) * np.sin(th)], 1), (0, -1, 0), 'exhaust')
        return [m, glow]

    def exhaust_pos(self):
        x, z = self.PIPE
        return np.array([x, self.y(x) + .036, z])

    def plate(self):
        y = float(self.y(0)) + .050
        w, h = .175, .036
        loop = rounded([[-w, .752 - h], [w, .752 - h], [w, .752 + h], [-w, .752 + h]], .008, .01)
        base = plate(loop, .008, 'metal', .0015, ((0, y, 0), (1, 0, 0), (0, 0, 1)), both=False)
        f = .003
        q = np.array([[-w + f, .752 - h + f], [w - f, .752 - h + f], [w - f, .752 + h - f], [-w + f, .752 + h - f]])
        p = np.stack([q[:, 0], np.full(4, y - .0046), q[:, 1]], 1)
        face = Mesh(p, np.tile([0, -1.0, 0], (4, 1)), [[0, 1, 2], [0, 2, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]], 'plate')
        return [face] if self.q.lod == 2 else [base, face]

    # ---------------------------------------------------------------------------------------- lights
    def blade_path(self, which):
        rear = self.b.rear
        up = which == 'upper'
        x = np.array([.214, .36, .52, .68, .79]) if up else np.array([.232, .37, .53, .69, .79])
        z = np.array([.804, .803, .800, .794, .789]) if up else np.array([.7265, .728, .730, .732, .733])
        a = np.stack([x, self.y(x) + .022, z], 1)
        (ty, tz), (za, zb) = S.SLOTS[which]
        yy = np.array([-2.015, -1.950, -1.880, -1.800, ty - .004]) if up else np.array([-2.015, -1.970, -1.920, -1.870, ty - .004])
        zz = (za + zb) / 2 + (tz - (za + zb) / 2) * (yy + 2.088) / (ty + 2.088)
        uv = rear.locate(np.stack([yy, zz], 1), SIDE, side_on)
        side, _, _, n = rear.frame(uv[:, 0], uv[:, 1])
        corner = np.array([[.862, -2.066, (za + zb) / 2 + (.001 if up else 0)]])
        pts = np.vstack([a, corner, side - n * .0045])
        return through(pts, 400)

    def blade(self, which, mat='taillight', depth=.013):
        """Tapering light guide: thick at the centre of the car, a needle on the flank."""
        q = self.q
        path = resample(self.blade_path(which), q.pick(.022, .06, .14))
        s = np.linspace(0, 1, len(path))
        t = unit(np.gradient(path, axis=0))
        up = np.array([0, 0, 1.0])
        out = unit(np.cross(t, up) * -1)
        out *= np.sign(-(out[0][1]))
        n = unit(up - t * (t @ up)[:, None])
        out = unit(np.cross(n, t))
        out = np.where((out[:, 1:2] * -1 + out[:, :1]) > 0, out, -out)
        h = (.0125 + (.0092 - .0125) * smooth(0, .72, s)) * (1 - smooth(.70, 1.0, s) * .80) * (.35 + .65 * np.sqrt(np.clip(s / .035, 0, 1)))
        d = depth * (1 - smooth(.70, 1, s) * .45)
        sec = [(-1, -.9), (-1, .35), (-.72, .85), (0, 1), (.72, .85), (1, .35), (1, -.9)]
        if q.lod == 2:
            sec = [(-1, -.9), (-.8, .8), (.8, .8), (1, -.9)]
        p = np.stack([path + n * (h * a)[:, None] + out * (d * b)[:, None] for a, b in sec], 1)
        lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        uv = np.stack([np.tile(lu[:, None], (1, len(sec))), np.tile((np.array([a for a, _ in sec]) + 1) / 2, (len(path), 1))], 2)
        m = sweep(p, mat, sharp=(1, 5) if q.lod < 2 else (), closed=False, uv=uv)
        m.across = n[np.abs(m.uv[:, :1] - lu).argmin(1)]
        return face(m, (.6, -1, 0))

    def slots(self):
        """Dark lining behind the slots in the flank, so that nobody looks through the hollow body beside the blades."""
        rear, out = self.b.rear, []
        for (ty, tz), (za, zb) in S.SLOTS.values():
            y = np.linspace(-2.070, ty + .010, 7)
            z = (za + zb) / 2 + (tz - (za + zb) / 2) * (y + 2.088) / (ty + 2.088)
            p, _, _, n = rear.frame(*rear.locate(np.stack([y, z], 1), SIDE, side_on).T)
            up = np.array([0, 0, 1.0])
            out.append(face(ribbon([p + up * h - n * .017 for h in (-.024, .024)], 'interior'), (1, 0, 0)))
        return out

    def brake(self):
        """Band between the blades: fine upright ribs that fill with light under braking."""
        q = self.q
        a, b = self.blade_path('upper'), self.blade_path('lower')
        x = np.linspace(.250, .800, q.pick(56, 8, 3))
        zu, zl = np.interp(x, a[:, 0], a[:, 2]) - .0175, np.interp(x, b[:, 0], b[:, 2]) + .0175
        y = self.y(x) + .044
        rib = (np.arange(len(x)) % 2) * .004 if q.lod == 0 else 0
        rows = [np.stack([x, y + .008, zu], 1), np.stack([x, y - rib, zu - .003], 1), np.stack([x, y - rib, zl + .003], 1), np.stack([x, y + .008, zl], 1)]
        m = face(ribbon(rows, 'brakelight', sharp=(1, 2)), (0, -1, 0))
        lo, hi = np.interp(m.p[:, 0], x, zl), np.interp(m.p[:, 0], x, zu)
        m.uv = np.stack([m.p[:, 0], np.clip((m.p[:, 2] - lo) / (hi - lo), 0, 1)], 1)
        m.across = np.tile([0, 0, 1.0], (len(m.p), 1))
        return m

    # ---------------------------------------------------------------------------------------- wing
    HINGE = np.array([0, -1.975, .905])

    def _wing_line(self, f):
        """x, leading edge, trailing edge, lift and slimness of the wing at span fraction f: it runs out in two raised points."""
        slim = 1 - .90 * np.clip((f - .52) / .48, 0, 1) ** 2.3
        te = -2.156 + .034 * f ** 2.2
        return .742 * f, te + (.304 - .028 * f ** 2) * slim, te, .016 * f ** 2.2 + .034 * np.clip((f - .60) / .40, 0, 1) ** 2, slim

    def wing(self):
        """Active wing in local space; origin on the hinge line."""
        q = self.q
        f = np.concatenate([np.linspace(0, .60, q.pick(6, 3, 2)), q.pick(np.linspace(.65, 1, 9), [.75, .9, 1], [1])])
        x, le, te, up, slim = self._wing_line(f)
        zt = .940 + up
        zl = zt - .026 * slim
        c = np.array([0, .012, .05, .13, .27, .45, .65, .84, 1.0])
        th = np.array([0, .0045, .0085, .0125, .0155, .0155, .0125, .0085, .0050])
        camber = -.010 * np.sin(np.pi * c ** .8)
        if q.lod:
            k = [0, 2, 4, 6, 8]
            c, th, camber = c[k], th[k], camber[k]
        slim = slim ** .8
        ring = [(ci, cb + t * .42) for ci, cb, t in zip(c, camber, th)] + [(ci, cb - t) for ci, cb, t in zip(c, camber, th)][:0:-1]
        p = np.stack([np.stack([x, le + (te - le) * u, zl + (zt - zl) * u + w * slim], 1) for u, w in ring], 1)
        k = len(c)
        out = [self._local(sweep(p, 'carbon', sharp=(k - 1, k), caps=(False, False))), self._local(fill(p[-1], (1, 0, 0), 'carbon'))]
        # Struts reach down into the bay and slide out when the wing rises.
        if q.lod < 2:
            line = rounded([[-1.925, .911], [-1.950, .745], [-2.045, .745], [-2.035, .914]], .008, .02)
            out.append(self._local(plate(line, .013, 'paint_dark', .004, ((.340, 0, 0), (0, 1, 0), (0, 0, 1)))))
        return out

    def wing_light(self):
        q = self.q
        x = np.linspace(0, .235, q.pick(8, 4, 2))
        _, _, y, up, _ = self._wing_line(x / .742)
        y, z = y - .0012, .940 + up
        rows = [np.stack([x, y, z + h], 1) for h in (.0012, -.0042)]
        m = face(ribbon(rows, 'brakelight'), (0, -1, 0))
        m.uv[:, 1] = 1 - m.uv[:, 1] / m.uv[:, 1].max()
        m.across = np.tile([0, 0, 1.0], (len(m.p), 1))
        return self._local(m)

    def _local(self, m):
        return m.moved(-self.HINGE)

    def bay(self):
        """Floor and struts' well under the wing."""
        p = self.b.rp['bay']
        return p.mesh({'*': None}, 'interior', offset=-.030)
