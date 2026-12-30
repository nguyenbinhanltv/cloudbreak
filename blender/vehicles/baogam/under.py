"""Floor, sills and wheel housings."""
import numpy as np
import shape as S
from aero import Aero
from body import side_on
from solid import face, fill, plate, ribbon
from surf import SIDE, rounded, smooth


class Under(Aero):
    def lower_edge(self, skin, y):
        u = np.linspace(6, S.NU - 1, 600)
        e = skin.p(u, np.zeros(600))[::-1]
        return np.interp(y, e[:, 1], e[:, 0]), np.interp(y, e[:, 1], e[:, 2])

    def skirt(self):
        """Carbon sill that widens towards the rear wheel and ends there in a small upright fence."""
        q = self.q
        y = np.linspace(.858, -.862, q.pick(26, 10, 5))
        x, z = self.lower_edge(self.b.skin, y)
        s = smooth(.86, .50, y)
        wide = .008 + .018 * s + .022 * smooth(.2, -.85, y)
        rows = [(x - .028, z + .012), (x - .005, z - .003), (x - .004, z - .026), (x + wide * .5, .152 + 0 * y), (x + wide, .138 + 0 * y),
                (x + wide + .002, .129 + 0 * y), (x + wide - .004, .119 + 0 * y), (x - .05, .104 + 0 * y), (.68 + 0 * y, .099 + 0 * y)]
        sharp = (2, 4, 6)
        if q.lod:
            rows, sharp = [rows[i] for i in (0, 2, 4, 6, 8)], (2,)
        out = [face(ribbon([np.stack([a, y, b], 1) for a, b in rows], 'carbon', sharp=sharp), (1, 0, 0))]
        if q.lod < 2:
            x1 = float(x[-1])
            line = rounded([[-.660, .130], [-.862, .124], [-.862, .222], [-.826, .218]], [0, .004, .014, .03], .015)
            out.append(plate(line, .006, 'carbon', .0015, ((x1 + .040, 0, 0), (0, 1, 0), (0, 0, 1))))
        return out

    def wells(self):
        """Black wheel housings. The flanks of this car are narrow, so the housing leaves the wing straight inwards."""
        q, skin = self.q, self.b.skin
        out = []
        for w in 'FR':
            _, yc, zc, _ = S.WHEELS[w]
            r = S.ARCH[w] + .004
            xi = .52 if w == 'F' else .56
            # Down to just above the border of the flank on either side, so that nothing of it hangs out below
            _, low = self.lower_edge(skin, np.array([yc + r, yc - r]))
            foot = np.arcsin(np.clip((low + .012 - zc) / r, -1, 1))
            a = np.linspace(foot[0], np.pi - foot[1], q.pick(32, 15, 8))
            y, z = yc + r * np.cos(a), zc + r * np.sin(a)
            uv = skin.locate(np.stack([y, np.maximum(z, .24)], 1), SIDE, side_on)
            xo = skin.p(uv[:, 0], uv[:, 1])[:, 0]
            edge = self.lower_edge(skin, y)[0]
            near = smooth(.32, .22, z)
            xo = xo * (1 - near) + np.minimum(edge, xo) * near - .024
            mid = np.minimum(xo - .02, .80)
            rows = [np.stack([x, yc + r * g * np.cos(a), zc + r * g * np.sin(a)], 1)
                    for x, g in ((xo, 1.), (mid, 1.), (np.full_like(a, .66), .985 if w == 'F' else 1.), (np.full_like(a, xi), .86 if w == 'F' else .95))]
            m = ribbon(rows, 'interior')
            c = np.array([0, yc, zc])
            out.append(m if (m.n * (c - m.p))[:, 1:].sum() > 0 else m.flipped())
            disc = np.vstack([rows[-1], [[xi, rows[-1][-1, 1], .10], [xi, rows[-1][0, 1], .10]]])
            out.append(fill(disc, (1, 0, 0), 'interior'))
        return out

    def floor(self):
        """Flat underbody."""
        p = np.array([[0, 1.95, .108], [.62, 1.80, .108], [.60, 1.64, .102], [.60, .82, .101], [.83, .81, .102], [.84, -.82, .102], [.60, -.83, .101], [.635, -1.45, .101], [0, -1.45, .101]])
        return [fill(p, (0, 0, -1), 'interior')]
