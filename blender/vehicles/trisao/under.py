"""Floor, sills, wheel housings."""
import numpy as np
import shape as S
from body import side_on
from solid import face, fill, ribbon
from surf import SIDE, smooth


class Under:
    def __init__(self, hull):
        self.h, self.q = hull, hull.q
        u = np.linspace(6, S.NU - 1, 700)
        self.edge = hull.shell_skin.p(u, np.zeros(700))[::-1]

    def lower(self, y):
        """x and z of the lower border of the flank."""
        return np.interp(y, self.edge[:, 1], self.edge[:, 0]), np.interp(y, self.edge[:, 1], self.edge[:, 2])

    def sill(self):
        """Carbon blade below the door that leaves the front wheel as a needle and widens towards the rear one."""
        q = self.q
        y = np.linspace(1.005, -.985, q.pick(30, 11, 5))
        x, z = self.lower(y)
        s = smooth(1.0, .2, y)
        wide = .004 + .020 * s + .016 * smooth(-.2, -.90, y) * (1 - smooth(-.90, -.985, y) * .8)
        rows = [(x - .028, z + .012), (x - .005, z - .003), (x - .004, z - .018), (x + wide * .6, .136 + .004 * s), (x + wide, .126 + .004 * s),
                (x + wide + .001, .119 + .004 * s), (x + wide - .006, .110 + 0 * y), (x - .05, .102 + 0 * y), (.70 + 0 * y, .098 + 0 * y)]
        sharp = (2, 4, 6)
        if q.lod:
            rows, sharp = [rows[i] for i in (0, 2, 4, 6, 8)], (2,)
        rows = [np.stack([a, y, b], 1) for a, b in rows]
        ends = [fill(np.stack([r[i] for r in rows]), (0, s, 0), 'carbon') for i, s in ((0, 1), (-1, -1))]
        return [face(ribbon(rows, 'carbon', sharp=sharp), (1, 0, 0))] + ends

    def floor(self):
        p = np.array([[0, 1.99, .101], [.72, 1.80, .101], [.60, 1.77, .099], [.60, .99, .099], [.86, .98, .100], [.88, -.97, .100], [.58, -.98, .099], [.58, -1.80, .099], [0, -1.80, .099]])
        return [fill(p, (0, 0, -1), 'interior')]

    def wells(self):
        q, skin = self.q, self.h.shell_skin
        out = []
        for w in 'FR':
            _, yc, zc, t = S.WHEELS[w]
            r = S.ARCH[w] + .004
            xi = .54 if w == 'F' else .55
            # Down to just above the lower border of the flank, so that nothing of the housing hangs out below it
            foot = np.arcsin((.178 - zc) / r)
            a = np.linspace(foot, np.pi - foot, q.pick(32, 15, 8))
            y, z = yc + r * np.cos(a), zc + r * np.sin(a)
            uv = skin.locate(np.stack([y, np.maximum(z, .20)], 1), SIDE, side_on)
            low = self.lower(y)[0]
            near = smooth(.26, .18, z)
            xo = (skin.p(uv[:, 0], uv[:, 1])[:, 0] * (1 - near) + np.minimum(low, skin.p(uv[:, 0], uv[:, 1])[:, 0]) * near) - (.024 if w == 'F' else .014)
            if w == 'F':
                xo = np.where(y > yc + .30, np.minimum(xo, .925), xo)
            if q.lod == 2:
                # The far shell is so coarse that the top of the housing would come through its flat faces.
                xo = xo - .010 - (.075 if w == 'R' else .050) * smooth(zc - .02, zc + .16, z)
            mid = np.minimum(xo - .02, .86)
            rows = [np.stack([x, yc + r * g * np.cos(a), zc + r * g * np.sin(a)], 1)
                    for x, g in ((xo, 1.), (mid, 1.), (np.full_like(a, .70), 1.0 if w == 'R' else .985), (np.full_like(a, xi), .90))]
            m = ribbon(rows, 'interior')
            c = np.array([0, yc, zc])
            m = m if (m.n * (c - m.p))[:, 1:].sum() > 0 else m.flipped()
            out.append(m)
            disc = np.vstack([rows[-1], [[xi, rows[-1][-1, 1], .10], [xi, rows[-1][0, 1], .10]]])
            out.append(fill(disc, (1, 0, 0), 'interior'))
        if 'fairing' in self.h.fp:
            out.append(self.h.fp['fairing'].mesh({'*': None}, 'interior', offset=-.017).flipped())
        return out
