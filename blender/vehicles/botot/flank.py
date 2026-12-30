"""Floor, sills, wheel housings and the outlet under the shoulder."""
import aero as kit
import body
import numpy as np
import form as S
from solid import face, fill, plate, ribbon, sweep
from surf import SIDE, rounded, smooth, unit

kit.S = S


class Flank(kit.Aero):
    def sill(self):
        """A heavy carbon blade between the wheels, turned out towards the hind tyre."""
        q = self.q
        y = np.linspace(1.000, -.985, q.pick(28, 11, 5))
        x, z = self.lower_edge(self.b.rear, y)
        xs, _ = self.lower_edge(self.b.front, y)
        x = np.maximum(x, xs - .012 * smooth(.70, .80, y)) * smooth(.62, .82, y) + x * (1 - smooth(.62, .82, y))
        s = smooth(1.0, .60, y)
        wide = .010 + .022 * s + .020 * smooth(.2, -.85, y)
        rows = [(x - .030, z + .010), (x - .008, z - .004), (x - .006, z - .034), (x + wide * .5, .156 + 0 * y), (x + wide, .143 + 0 * y),
                (x + wide + .002, .134 + 0 * y), (x + wide - .005, .122 + 0 * y), (x - .05, .104 + 0 * y), (.70 + 0 * y, .099 + 0 * y)]
        sharp = (2, 4, 6)
        if q.lod:
            rows, sharp = [rows[i] for i in (0, 2, 4, 6, 8)], (2,)
        out = [face(ribbon([np.stack([a, y, b], 1) for a, b in rows], 'carbon', sharp=sharp), (1, 0, 0))]
        if q.lod < 2:
            line = rounded([[-.720, .134], [-.985, .128], [-.985, .262], [-.930, .254]], [.0, .004, .014, .035], .015)
            out.append(plate(line, .007, 'carbon', .0015, ((float(x[-1]) + .044, 0, 0), (0, 1, 0), (0, 0, 1))))
        return out

    def floor(self):
        p = np.array([[0, 2.16, .104], [.80, 1.98, .104], [.62, 1.84, .101], [.62, 1.00, .101], [.86, .99, .102], [.88, -.98, .102], [.62, -.99, .101], [.690, -1.55, .101], [0, -1.55, .101]])
        return [fill(p, (0, 0, -1), 'interior')]

    def wells(self):
        """Black wheel housings; they end where the paint ends."""
        q = self.q
        out = []
        for w, skin in (('F', self.b.front), ('R', self.b.rear)):
            _, yc, zc, _ = S.WHEELS[w]
            r = S.ARCH[w] + .004
            xi = .54 if w == 'F' else .56
            e = body.arch(skin, w, q)
            p = skin.p(*e[[0, -1]].T)
            lo, hi = np.arctan2(p[:, 2] - zc, p[:, 1] - yc)
            a = np.linspace(lo, hi % (2 * np.pi), q.pick(30, 14, 8))
            y, z = yc + r * np.cos(a), zc + r * np.sin(a)
            uv = skin.locate(np.stack([y, z], 1), SIDE, body.side_on)
            uv[[0, -1], 1] = 0
            xo = skin.p(uv[:, 0], uv[:, 1])[:, 0] - .026
            rows = [np.stack([xo, y, z], 1)] + [np.stack([np.full_like(a, x), yc + r * g * np.cos(a), zc + r * g * np.sin(a)], 1)
                                                for x, g in (((.88, 1.0), (.70, 1.0), (xi, .90)) if w == 'F' else ((.88, 1.02), (.64, 1.0), (xi, .97)))]
            m = ribbon(rows, 'interior')
            c = np.array([0, yc, zc])
            out.append(m if (m.n * (c - m.p))[:, 1:].sum() > 0 else m.flipped())
            disc = np.vstack([rows[-1], [[xi, rows[-1][-1, 1], .10], [xi, rows[-1][0, 1], .10]]])
            out.append(fill(disc, (1, 0, 0), 'interior'))
            # Below the paint the housing goes on, well inside the skirts.
            for k in ((-1,) if w == 'F' else (0,)):
                top = np.stack([r_[k] for r_ in rows]) * [1, 1, 1]
                top[0, 0] = min(top[0, 0], .86)
                low = top * [1, 1, 0] + [0, 0, .105]
                out.append(face(ribbon([top, low], 'interior'), (0, np.sign(yc - top[0, 1]), 0)))
        return out

    def outlet(self):
        """Between the shoulder and the flank: a dark liner that runs forward to a mesh in front of the wheel housing."""
        q, b = self.q, self.b
        rear, front = b.rear, b.front
        line = b.outlet_uv
        k = np.unique(np.linspace(0, len(line) - 1, q.pick(14, 7, 4)).round().astype(int))
        uv = line[k]
        end = body.edge_u(front, 1.5, .880)
        rows = []
        for f, d in ((0, -.036), (.30, -.040), (.65, -.046), (1, -.050)):
            u = uv[:, 0] + (np.minimum(end, uv[:, 0]) - uv[:, 0]) * f
            p, _, _, n = front.frame(u, uv[:, 1])
            rows.append(p + n * d * smooth(3.0, 2.6, uv[:, 1])[:, None])
        out = [face(ribbon(rows, 'interior'), (-1, 0, 0))]
        v = np.linspace(0, 2.9, 7)
        po, _, _, no = front.frame(np.full(7, body.edge_u(front, 1.5, .840)), v)
        pi = rear.p(np.full(7, body.edge_u(rear, 1.5, .860)), v)
        out.append(face(ribbon([pi, po - no * .030], 'grille'), (0, -1, 0)))
        if q.lod == 0:
            # Three guide blades that stand upright in the gap and lean with the edge
            for f in (.25, .5, .75):
                j = np.linspace(.12, .86, 7) * (len(line) - 1)
                e = np.stack([np.interp(j, np.arange(len(line)), line[:, i]) for i in (0, 1)], 1)
                p, _, _, n = front.frame(e[:, 0], e[:, 1])
                q0 = rear.p(*rear.nearest(p).T)
                a = q0 + (p - n * .012 - q0) * f
                sec = np.stack([a + np.array([t, d, 0]) for d, t in ((.008, 0), (.014, .0022), (.090, .0030), (.090, -.0030), (.014, -.0022))], 1)
                out.append(sweep(sec, 'carbon', sharp=(2, 3), caps=(False, False)))
        return out
