"""Floor, skirts, wheel housings, side intake."""
import numpy as np
import shape as S
from body import edge_u, side_on
from solid import face, fill, plate, ribbon, sweep
from surf import SIDE, rounded, smooth


class Aero:
    def __init__(self, body):
        self.b, self.q = body, body.q

    def lower_edge(self, skin, y):
        u = np.linspace(0, 16, 600)
        e = skin.p(u, np.zeros(600))[::-1]
        return np.interp(y, e[:, 1], e[:, 0]), np.interp(y, e[:, 1], e[:, 2])

    def skirt(self):
        """Carbon sill blade between the wheels with a small fence ahead of the rear tyre."""
        q = self.q
        y = np.linspace(.940, -.925, q.pick(26, 10, 5))
        x, z = self.lower_edge(self.b.front, y)
        xr, zr = self.lower_edge(self.b.rear, y)
        rear = smooth(-.55, -.80, y)
        x, z = x + (xr - x) * rear, z + (zr - z) * rear
        s = smooth(.94, .55, y)
        wide = .012 + .020 * s + .014 * smooth(.1, -.8, y)
        rows = [(x - .030, z + .010), (x - .006, z - .004), (x - .004, z - .030), (x + wide * .55, .148 + 0 * y), (x + wide, .134 + 0 * y),
                (x + wide + .002, .126 + 0 * y), (x + wide - .004, .116 + 0 * y), (x - .05, .102 + 0 * y), (.70 + 0 * y, .097 + 0 * y)]
        sharp = (2, 4, 6)
        if q.lod:
            rows, sharp = [rows[i] for i in (0, 2, 4, 6, 8)], (2,)
        m = ribbon([np.stack([a, y, b], 1) for a, b in rows], 'carbon', sharp=sharp)
        out = [face(m, (1, 0, 0))]
        if q.lod < 2:
            x1 = float(x[-1])
            line = rounded([[-.700, .126], [-.925, .120], [-.925, .232], [-.880, .226]], [.0, .004, .014, .03], .015)
            out.append(plate(line, .006, 'carbon', .0015, ((x1 + .040, 0, 0), (0, 1, 0), (0, 0, 1))))
        return out

    def floor(self):
        """Flat underbody."""
        p = np.array([[0, 2.10, .100], [.80, 1.90, .100], [.62, 1.76, .098], [.62, .95, .098], [.86, .94, .099], [.88, -.93, .099], [.62, -.94, .098], [.628, -1.50, .098], [0, -1.50, .098]])
        return [fill(p, (0, 0, -1), 'interior')]

    def wells(self):
        """Black wheel housings."""
        q = self.q
        out = []
        for w, skin in (('F', self.b.front), ('R', self.b.rear)):
            _, yc, zc, t = S.WHEELS[w]
            r = S.ARCH[w] + .004
            xi = .52 if w == 'F' else .56
            a = np.radians(np.linspace(-28, 208, q.pick(30, 14, 8)))
            y, z = yc + r * np.cos(a), zc + r * np.sin(a)
            uv = skin.locate(np.stack([y, np.maximum(z, .24)], 1), SIDE, side_on)
            xo = skin.p(uv[:, 0], uv[:, 1])[:, 0] - .026
            # The housing narrows towards the middle of the car to stay below the hood.
            rows = [np.stack([xo, yc + r * np.cos(a), zc + r * np.sin(a)], 1)] + [
                np.stack([np.full_like(a, x), yc + r * g * np.cos(a), zc + r * g * np.sin(a)], 1)
                for x, g in (((.88, 1.0), (.70, 1.0), (xi, .84)) if w == 'F' else ((.88, 1.03), (.64, 1.0), (xi, .97)))]
            m = ribbon(rows, 'interior')
            c = np.array([0, yc, zc])
            m = m if (m.n * (c - m.p))[:, 1:].sum() > 0 else m.flipped()
            out.append(m)
            disc = np.vstack([rows[-1], [[xi, rows[-1][-1, 1], .10], [xi, rows[-1][0, 1], .10]]])
            out.append(fill(disc, (1, 0, 0), 'interior'))
        return out

    def intake(self):
        """Duct behind the door: dark liner, mesh, and two carbon guide vanes."""
        q, b = self.q, self.b
        rear, front = b.rear, b.front
        line = b.intake_uv
        k = np.linspace(0, len(line) - 1, q.pick(14, 7, 4)).round().astype(int)
        uv = line[k]
        rows = []
        for du, d in ((.0, -.036), (.45, -.040), (.95, -.055), (1.35, -.075)):
            p, _, _, n = rear.frame(np.minimum(uv[:, 0] + du, 16), uv[:, 1])
            rows.append(p + n * d)
        out = [face(ribbon(rows, 'interior'), (-1, 0, 0))]
        # Mesh across the duct
        v = np.linspace(0, 2.95, 7)
        u1 = edge_u(rear, 1.5, -.800)
        po, _, _, no = rear.frame(np.full(7, u1), v)
        pi = front.p(np.full(7, edge_u(front, 1.5, -.860)), v)
        out.append(face(ribbon([pi, po - no * .036], 'grille'), (0, 1, 0)))
        if q.lod == 0:
            # Two vanes; at the foot, where the duct narrows to nothing, they end flush with the mesh.
            for f in (.36, .68):
                a = (pi + (po - pi) * f)[1:-1]
                reach = np.array([.35, .8, 1, .9, .55])[:, None]
                fwd = np.array([.010, .115, 0])
                sec = np.stack([a + fwd * s * reach + np.array([t, 0, 0]) for s, t in ((-.1, -.003), (.8, -.0025), (1, 0), (.8, .0025), (-.1, .003))], 1)
                out.append(sweep(sec, 'carbon', sharp=(2,), caps=(False, False)))
        return out
