"""The rear: bumper that grows out of the flanks, dark mask with lidded lamps and rosette grille, exhausts, diffuser, ducktail."""
import numpy as np
import rosette
import shape as S
from light import bead, guide
from panels import on
from solid import face, fill, lathe, offset_loop, plate, ribbon, sweep
from margin import roomy
from surf import Edge, Mesh, Skin, grid_mesh, resample, rounded, smooth, through, trim, unit
from tail import Tail

BACK = lambda p, n: n[:, 1] < -.05
VIEW = (0, 2)


class Rump:
    PIPE = np.array([.456, .418])       # x, z of the tip centre
    PIPE_R = .0580

    def exhaust(self):
        """The tips of the SAO LA, slimmer; their inside ends before the mesh they stand in."""
        out = Tail.exhaust(self)
        for m in out:
            y = m.p[:, 1]
            inside = (np.hypot(m.p[:, 0], m.p[:, 2]) < self.PIPE_R - .008) & (y > .055)
            y[inside] = .055 + (y[inside] - .055) * .22
        return out

    def __init__(self, body):
        self.b, self.q, self.skin = body, body.q, body.skin
        n = 500
        self.v = np.linspace(0, S.NV - 1, n)
        self.e, tu, _, self.en = self.skin.frame(np.full(n, S.NU - 1.0), self.v)
        self.et = unit(tu)                                                      # runs off the tail edge, backwards
        self.v_top = float(np.interp(.772, self.e[:240, 2], self.v[:240]))      # where bumper and mask meet at the flank
        self._bumper()
        self._mask()

    def edge(self, v, down=0.0, back=0.0):
        """Point beside the tail edge: `down` into the body, `back` beyond the edge."""
        pick = lambda a: np.stack([np.interp(v, self.v, a[:, i]) for i in range(3)], 1)
        return pick(self.e) - pick(self.en) * np.asarray(down).reshape(-1, 1) + pick(self.et) * np.asarray(back).reshape(-1, 1)

    @staticmethod
    def plan(x):
        return .172 * (np.abs(x) / S.TAIL_X) ** 2.6

    def y(self, x):
        """Plan curve of the ducktail's edge."""
        k = self.v > 6.6
        return np.interp(np.abs(x), self.e[k][::-1, 0], self.e[k][::-1, 1])

    def v_of(self, x):
        k = self.v > 6.6
        return np.interp(np.abs(x), self.e[k][::-1, 0], self.v[k][::-1])

    # ---------------------------------------------------------------------------------------- bumper
    # Middle of the rear, bottom to top: (y, z). Row 6 is a crease that dies out towards the flanks.
    BACK_LINE = np.array([[-1.868, .285], [-1.880, .360], [-1.890, .430], [-1.900, .500], [-1.915, .570], [-1.948, .645], [-2.004, .722], [-1.992, .766], [-1.972, .803]])
    BACK_CREASE = [.05, .05, .05, .030, .010, .006, .005, .004, .004, .004]

    def _bumper(self):
        q = self.q
        v = np.linspace(0, self.v_top, 9)
        e, t = self.edge(v), np.stack([np.interp(v, self.v, self.et[:, i]) for i in range(3)], 1)
        side = e[:, 1] - .036 - self.plan(e[:, 0])              # what the flank would give in the middle
        cols = [e, e + t * .013, e + t * .030 - [.004, 0, 0]]
        for x in (.800, .715, .600, .460, .300, .150, .0):
            f = float(smooth(.865, .50, x))
            yc = side + (self.BACK_LINE[:, 0] - side) * f
            z = e[:, 2] + (self.BACK_LINE[:, 1] - e[:, 2]) * float(smooth(.87, .40, x))
            cols.append(np.stack([np.minimum(np.full(9, x), e[:, 0] - .03), yc + self.plan(0 if x < .2 else x), z], 1))
        self.bskin = Skin(np.stack(cols, 0), {6: self.BACK_CREASE})
        s = self.bskin
        at = lambda pt: tuple(s.locate([pt], VIEW, BACK)[0])
        gate = s.locate(resample(rounded([[.0, .548], [.545, .540], [.640, .440], [.672, .250]], [0, .07, .12, 0], closed=False), q.step), VIEW, BACK)
        gate[0, 0] = s.nu - 1
        gate[-1, 1] = 0
        self.gate = gate
        us = np.unique(np.concatenate([np.linspace(0, 2.6, q.pick(9, 4, 3)), np.linspace(2.6, s.nu - 1, q.pick(16, 8, 4))]))
        vs = np.unique(np.concatenate([q.pick(np.linspace(0, 8, 12), np.linspace(0, 8, 6), [0, 3, 8]), q.pick([5.8, 5.9, 5.96, 6, 6.04, 6.1, 6.2], [5.9, 6, 6.1], [6])]))
        cuts = {'gate': (gate, False)}
        self.bp = trim(s, *roomy(s, us, vs, cuts), cuts, {'bumper': [at((.30, .62))], 'gate': [at((.30, .38))]})

    def bumper(self):
        q = self.q
        style = {'*': None, 'v0': Edge(0, .003, .02, 1), 'v1': Edge(0, .0045, .012, q.pick(3, 1, 1)), 'gate': Edge(0, .0055, .040, q.pick(3, 1, 1))}
        out = [self.bp['bumper'].mesh(style, 'paint')]
        # Shelf between the bumper and the mask
        u = np.linspace(0, self.bskin.nu - 1, q.pick(26, 12, 7))
        p, _, _, n = self.bskin.frame(u, np.full(len(u), 8.0))
        a = p - n * .010 - np.array([0, 0, .001])
        b = np.stack([p[:, 0], self.my(p[:, 0]) + .012, np.full(len(u), .768)], 1)
        m = ribbon([a, a * .6 + b * .4, b], 'paint_dark')
        out.append(face(m, (0, 0, 1)))
        return out

    # ---------------------------------------------------------------------------------------- mask
    def my(self, x):
        """Plan curve of the dark panel between ducktail and bumper."""
        return -1.952 + self.plan(np.asarray(x, float)) * 1.02

    LAMP_AXIS = [[.424, .846], [.540, .847], [.670, .852], [.806, .860]]

    def lamp_line(self, n=60):
        """Outline of a rear lamp (x, z): a straight lid above, a full curve below."""
        t = .5 - .5 * np.cos(np.pi * (.5 - .5 * np.cos(np.pi * np.linspace(0, 1, n))))
        ax = through(self.LAMP_AXIS, t)
        end = lambda k: np.clip(1 - np.abs(2 * t - 1) ** k, 0, 1) ** .5
        lid = ax + np.outer(.023 * end(11), [0, 1])
        low = ax - np.outer((.028 + .014 * np.sin(np.pi * t ** 1.5)) * end(7), [0, 1])
        return lid, low

    @staticmethod
    def cells():
        outline = [[.0085, .816], [.0085, .950], [.340, .940], [.392, .880], [.380, .816]]
        seeds = [[.050, .905], [.048, .838], [.125, .925], [.118, .858], [.192, .840], [.205, .912], [.272, .868], [.285, .928], [.335, .840], [.352, .900], [.262, .815]]
        return rosette.cells(seeds, outline, .0125, .019, .006, .0135)

    def _mask(self):
        q = self.q
        x = np.array([.872, .80, .70, .58, .44, .30, .15, .0])
        z = np.array([.752, .82, .90, 1.0])
        g = np.stack([np.stack([np.full(4, a), np.full(4, float(self.my(max(a, .15) if a < .2 else a))), z], 1) for a in x], 0)
        g[-2:, :, 1] = float(self.my(.0))
        self.mskin = s = Skin(g)
        lid, low = self.lamp_line(q.pick(60, 24, 12))
        self.lamp_uv = s.locate(np.vstack([lid, low[-2:0:-1]]), VIEW, BACK)
        # The panel ends behind the walls of the hollow.
        v0 = float(self.v_of(S.BLADE[0][-1][0]))
        v = np.concatenate([np.linspace(self.v_top - .5, v0, q.pick(24, 12, 6)), np.linspace(v0 + .05, S.NV - 1, q.pick(16, 8, 4))])
        rim = self.edge(v, np.where(v > v0, .034, .0125), -.05)[:, [0, 2]]
        rim[-1, 0] = 0
        rim = s.locate(rim[rim[:, 1] > .7525], VIEW, BACK)
        rim[0, 1], rim[-1, 0] = 0, s.nu - 1
        cuts = {'lamp': (self.lamp_uv, True), 'rim': (rim, False)}
        at = lambda pt: tuple(s.locate([pt], VIEW, BACK)[0])
        seeds = {'mask': [at((.60, .780))], 'lamp': [at((.60, .848))]}
        if q.lod < 2:
            for i, (loop, core) in enumerate(self.cells()):
                if q.lod and i % 1:
                    continue
                cuts[f'cell{i}'] = (s.locate(resample(loop, q.pick(.0095, .026, 1), True), VIEW, BACK), True)
                if core is not None and q.lod == 0:
                    cuts[f'core{i}'] = (s.locate(core, VIEW, BACK), True)
                    seeds[f'core{i}'] = [at(core.mean(0))]
        self.mp = trim(s, np.linspace(0, s.nu - 1, q.pick(20, 10, 7)), np.linspace(0, 3, q.pick(6, 4, 3)), cuts, seeds)

    def mask(self):
        q = self.q
        style = {'*': None, 'lamp': Edge(0, .0024, .014, q.pick(2, 1, 1))}
        for i in range(14):
            style[f'cell{i}'] = style[f'core{i}'] = Edge(0, .0024, .013, 1)
        out = [p.mesh(style, 'paint_dark') for n, p in self.mp.items() if n != 'lamp']
        if q.lod < 2:
            x = np.linspace(0, .41, 9)
            m = ribbon([np.stack([x, self.my(x) + .026, np.full(9, z)], 1) for z in (.80, .88, .965)], 'grille')
            m.uv = m.p[:, [0, 2]]
            out.append(face(m, (0, -1, 0)))
        # Walls of the hollow below the ducktail, following the edge of the body round to the flank.
        v0 = float(self.v_of(S.BLADE[0][-1][0]))
        below = np.linspace(self.v_top - .25, v0, q.pick(20, 10, 5))
        above = np.linspace(v0, S.NV - 1, q.pick(12, 6, 3))
        ends = [(self.edge(below, .011), self.edge(below, .013, -.02), self.edge(below, .022, -.110))]
        ends.append((self.edge(above, .032, -.030), self.edge(above, .033, -.05), self.edge(above, .040, -.110)))
        for rows in ends:
            rows = [np.array(r) for r in rows]
            for r in rows:
                r[:, 0] = np.maximum(r[:, 0], 0)
                if r is not rows[0] or True:
                    r[-1, 0] = 0 if r[-1, 0] < .02 else r[-1, 0]
            m = ribbon(rows, 'paint_dark')
            c = np.array([0, 0, .80])
            m = m if ((c - m.p)[:, [0, 2]] * m.n[:, [0, 2]]).sum() > 0 else m.flipped()
            out.append(m)
        a = np.stack([self.edge(np.array([v0]), d, b)[0] for d, b in ((.011, 0), (.022, -.110), (.040, -.110), (.032, -.030))])
        out.append(fill(a, (-1, 0, 0), 'paint_dark'))
        return out

    # ---------------------------------------------------------------------------------------- lamps
    def on_mask(self, xz, d=0.0):
        xz = np.asarray(xz, float)
        p = np.stack([xz[:, 0], self.my(xz[:, 0]), xz[:, 1]], 1)
        slope = np.gradient(self.my(np.linspace(0, .87, 200)), np.linspace(0, .87, 200))
        k = np.interp(xz[:, 0], np.linspace(0, .87, 200), slope)
        n = unit(np.stack([k, -np.ones(len(k)), 0 * k], 1))
        return p + n * np.asarray(d).reshape(-1, 1), n

    def lamp_bowl(self):
        return [self.mp['lamp'].mesh({'*': None}, 'interior', offset=-.018)]

    def lamp_lights(self):
        """A bright bead under the lid that turns round the outer corner and runs back below, thinning out."""
        q = self.q
        lid, low = self.lamp_line(120)
        loop = offset_loop(np.vstack([lid, low[-2:0:-1]])[::-1], .0145)[::-1]
        for _ in range(3):
            loop = (np.roll(loop, 1, 0) + 2 * loop + np.roll(loop, -1, 0)) / 4
        path = resample(loop[9:185] if q.lod < 2 else loop[9:112], q.pick(.012, .032, .10))
        p, n = self.on_mask(path, .001)
        s = np.linspace(0, 1, len(p))
        w = .0086 * bead(len(p), .05) * (1 - .55 * smooth(.52, 1, s))
        return [guide(p, n, w, .009, 'taillight', q.lod == 2)]

    def brake(self):
        """The iris between the lids: ribs that fill with light under braking."""
        q = self.q
        lid, low = self.lamp_line(120)
        t = np.linspace(0, 1, 120)
        s = np.linspace(.12, .84, q.pick(44, 8, 3))
        pick = lambda a: np.stack([np.interp(s, t, a[:, i]) for i in (0, 1)], 1)
        a, b = pick(lid + (low - lid) * .43), pick(lid + (low - lid) * .67)
        r = np.sqrt(np.clip(1 - (2 * np.linspace(0, 1, len(s)) - 1) ** 6, 0, 1))[:, None]
        mid = (a + b) / 2
        a, b = mid + (a - mid) * r, mid + (b - mid) * r
        rib = (np.arange(len(s)) % 2) * .0035 if q.lod == 0 else np.zeros(len(s))
        rows = [self.on_mask(a, -.012)[0], self.on_mask(a, -.004 + rib)[0], self.on_mask(b, -.004 + rib)[0], self.on_mask(b, -.012)[0]]
        m = face(ribbon(rows, 'brakelight', sharp=(1, 2)), (0, -1, 0))
        hi, lo = np.interp(m.p[:, 0], a[:, 0], a[:, 1]), np.interp(m.p[:, 0], b[:, 0], b[:, 1])
        m.uv = np.stack([m.p[:, 0], np.clip((m.p[:, 2] - lo) / np.maximum(hi - lo, 1e-4), 0, 1)], 1)
        m.across = np.tile([0, 0, 1.0], (len(m.p), 1))
        return m

    # ---------------------------------------------------------------------------------------- below the bumper
    def by(self, x):
        """Rear face of the bumper at the height of the exhausts."""
        return -1.900 + self.plan(np.asarray(x, float))

    @staticmethod
    def dz(y):
        """Ramp of the diffuser."""
        return .100 + .205 * np.clip((-1.45 - y) / .48, 0, 1.05) ** 1.35

    def under(self):
        q = self.q
        out = []
        # Mesh behind the opening
        s = np.linspace(0, 1, q.pick(9, 5, 3))
        rows = [np.stack([s * a, self.by(s * a) + .075, np.full_like(s, z)], 1) for z, a in ((.560, .60), (.42, .672), (.303, .684))]
        m = face(ribbon(rows, 'grille'), (0, -1, 0))
        m.uv = m.p[:, [0, 2]]
        out.append(m)
        # Side walls and roof of the opening are the flanges of the bumper; a cheek closes it towards the wheel.
        z = np.linspace(.27, .545, 4)
        out.append(face(ribbon([np.stack([np.full(4, .672), np.full(4, y), z], 1) for y in (-1.83, -1.70)], 'interior'), (-1, 0, 0)))
        # Ramp
        f = np.linspace(0, 1, q.pick(7, 4, 3))
        ys = np.linspace(-1.45, -1.900, q.pick(12, 6, 4))
        edge = self.by(f * .667)
        g = np.stack([np.stack([x := f * (.640 + .027 * float(smooth(-1.62, -1.85, y))), y + (edge + 1.900) * np.clip((-1.70 - y) / .200, 0, 1), np.full_like(x, self.dz(y))], 1) for y in ys], 1)
        out.append(face(grid_mesh(g, 'carbon'), (0, 0, -1)))
        # Lip that closes the ramp against the mesh
        x = np.linspace(0, .667, q.pick(14, 7, 4))
        e, h = self.by(x) - .004, self.dz(-1.900)
        rows = [np.stack([x, e + d, np.full_like(x, h + z)], 1) for d, z in ((0, 0), (-.010, .004), (-.014, .013), (-.010, .022), (.004, .026), (.085, .024))]
        out.append(face(ribbon(rows, 'carbon', sharp=(4,)), (0, -1, .3)))
        out.append(fill(np.stack([r[-1] for r in rows]), (1, 0, 0), 'carbon'))
        # Fins
        for xf in q.pick((.150, .310, .636), (.150, .310, .636), (.636,)):
            y0, y1 = -1.56, float(self.by(xf)) - .004
            yy = np.linspace(y0, y1 + .004, q.pick(9, 5, 3))
            low = [[y1 + .002, .225], [y1 + .026, .152], [y1 + .16, .124], [y0 - .05, .100]]
            line = np.array([*zip(yy, [self.dz(v) + .004 for v in yy]), *low])
            out.append(plate(line, .009, 'carbon', .0018, ((xf, 0, 0), (0, 1, 0), (0, 0, 1))))
        if q.lod < 2:
            # Collars round the exhausts
            x0, z0 = self.PIPE
            r = self.PIPE_R
            yb = float(self.exhaust_pos()[1])
            prof = [(-.080, r + .020), (-.020, r + .020), (-.0165, r + .0165), (-.0165, r + .008), (-.024, r + .005), (-.070, r + .005)]
            m = lathe(prof, q.pick(40, 16, 8), 'carbon', sharp=(1, 2, 3))
            turn = np.array([[0, 1.0, 0], [-1.0, 0, 0], [0, 0, 1.0]])
            m = m if (m.n * m.p)[m.p[:, 0] < -.05][:, 1:].sum() * 0 + (m.n[:, 0] * (m.p[:, 0] > -.018)).sum() > 0 else m.flipped()
            out.append(m.moved((x0, yb, z0), turn))
            # Pill in the middle of the diffuser: housing of the fog light
            y1 = float(self.by(0)) - .010
            pod = rounded([[-.075, .338], [.075, .338], [.075, .378], [-.075, .378]], .0195, .006)
            out.append(plate(pod, .030, 'paint_dark', .003, ((0, y1 + .014, 0), (1, 0, 0), (0, 0, 1))))
        return out

    def fog(self):
        q = self.q
        y1 = float(self.by(0)) - .013
        n = q.pick(12, 6, 3)
        x = np.linspace(0, .062, n)
        w = .0062 * np.sqrt(np.clip(1 - np.clip((x - .052) / .0105, 0, .98) ** 2, 0, 1))
        return guide(np.stack([x, np.full(n, y1), np.full(n, .358)], 1), (0, -1, 0), w, .006, 'taillight')

    def exhaust_pos(self):
        x, z = self.PIPE
        return np.array([x, float(self.by(x)) - .012, z])

    def number(self):
        """Plate on the bumper, in a shallow dark frame."""
        w, h, zc = .175, .036, .632
        uv = self.bskin.locate([[0.0, zc - h], [.0, zc + h]], VIEW, BACK)
        a, b = self.bskin.p(uv[:, 0], uv[:, 1])
        up = unit((b - a) * [0, 1, 1])
        o = np.array([0, (a[1] + b[1]) / 2, zc])
        back = unit(np.cross([1.0, 0, 0], up)) * 1.0
        o = o + back * .006
        loop = rounded([[-w, -h], [w, -h], [w, h], [-w, h]], .008, .01)
        base = plate(loop, .016, 'metal', .0015, (o, (1, 0, 0), up), both=False)
        f = .003
        c = np.array([[-w + f, -h + f], [w - f, -h + f], [w - f, h - f], [-w + f, h - f]])
        p = o + np.outer(c[:, 0], [1, 0, 0]) + np.outer(c[:, 1], up) + back * .0086
        flat = Mesh(p, np.tile(back, (4, 1)), [[0, 1, 2], [0, 2, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]], 'plate')
        return [flat] if self.q.lod == 2 else [base, flat]

    # ---------------------------------------------------------------------------------------- ducktail
    HINGE = np.array([0, -1.870, .905])

    def blade(self):
        """The ducktail is one moving blade: at rest the end of the body, under braking it rises on two struts."""
        q = self.q
        style = {'blade': Edge(.0021 if q.gaps else 0, .0021, .024, 1), 'u1': Edge(0, .0012, .0028, 1), 'v1': None}
        patch = self.b.sp['blade']
        out = [patch.mesh(style, 'paint')]
        x1 = S.BLADE[0][-1][0] - (.0046 if q.gaps else .0004)          # flush with the painted side of the blade
        x = np.unique(np.r_[np.linspace(0, x1, q.pick(16, 8, 4)), x1 - np.array(q.pick([.060, .045, .032, .020, .009], [.045, .02], []))])
        v = self.v_of(x)
        lead = through(S.BLADE[0][:3], 60)
        yl = np.interp(x, lead[:, 0], lead[:, 1]) - .004
        yl = np.where(x > S.BLADE[0][2][0], -1.806 - (x - .640) * 1.3, yl)
        uv = self.skin.locate(np.stack([x, yl], 1), (0, 1), lambda p, n: n[:, 2] > .05)
        front = on(self.skin, uv, -.0265)
        # The chamfer below the edge runs out before the end, so that the blade ends in one clean face.
        k = 1 - smooth(x1 - .060, x1 - .006, x) * .97
        rows = [self.edge(v, .0036, .0004), self.edge(v, .0090, -.004 * k), self.edge(v, .0258, -.030 * k), front]
        for r in rows:
            r[0, 0] = 0
        out.append(face(ribbon(rows[:3], 'carbon', sharp=(1,)), (0, -1, 0)))
        out.append(face(ribbon(rows[2:], 'carbon'), (0, 0, -1)))
        if q.lod < 2:
            line = rounded([[-1.866, .885], [-1.866, .735], [-1.910, .735], [-1.916, .895]], .008, .02)
            out.append(plate(line, .013, 'paint_dark', .004, ((.360, 0, 0), (0, 1, 0), (0, 0, 1))))
        return [m.moved(-self.HINGE) for m in out if m is not None]

    def blade_light(self):
        q = self.q
        x = np.linspace(0, .210, q.pick(8, 4, 2))
        v = self.v_of(x)
        rows = [self.edge(v, d, b) for d, b in ((.0125, -.0070), (.0190, -.0168))]
        for r in rows:
            r[0, 0] = 0
        m = face(ribbon(rows, 'brakelight'), (0, -1, 0))
        m = m.moved(np.array([0, -.0016, -.0010]))
        m.uv[:, 1] = 1 - m.uv[:, 1] / m.uv[:, 1].max()
        m.across = np.tile(unit(rows[0][0] - rows[1][0]), (len(m.p), 1))
        return m.moved(-self.HINGE)

    def bay(self):
        """Floor below the ducktail."""
        return [self.b.sp['blade'].mesh({'*': None}, 'interior', offset=-.0305)]
