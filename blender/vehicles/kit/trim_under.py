"""Floor, sills, wheel housings of a kit car: those of the TRI SAO with this car's measures."""
import numpy as np
import shape as S
import under
from body import side_on
from solid import face, fill, ribbon
from surf import SIDE, smooth


class Under(under.Under):
    def sill(self):
        """Carbon blade below the door. S.SILL: how far it stands out at the front, behind the door, and its lower edge."""
        q = self.q
        a, b, z0 = getattr(S, 'SILL', (.020, .040, .110))
        y = np.linspace(S.WHEELS['F'][1] - S.ARCH['F'] + .030, S.WHEELS['R'][1] + S.ARCH['R'] - .030, q.pick(30, 11, 5))
        x, z = self.lower(y)
        s = smooth(1.0, .2, y)
        wide = .004 + a * s + (b - a) * smooth(-.1, -.85, y) * (1 - smooth(-.88, y[-1], y) * .8)
        rows = [(x - .028, z + .012), (x - .005, z - .003), (x - .004, z - .018), (x + wide * .6, z0 + .026 + .004 * s), (x + wide, z0 + .016 + .004 * s),
                (x + wide + .001, z0 + .009 + .004 * s), (x + wide - .006, z0 + 0 * y), (x - .05, z0 - .008 + 0 * y), (.70 + 0 * y, .098 + 0 * y)]
        sharp = (2, 4, 6)
        if q.lod:
            rows, sharp = [rows[i] for i in (0, 2, 4, 6, 8)], (2,)
        rows = [np.stack([u, y, v], 1) for u, v in rows]
        ends = [fill(np.stack([r[i] for r in rows]), (0, k, 0), 'carbon') for i, k in ((0, 1), (-1, -1))]
        return [face(ribbon(rows, 'carbon', sharp=sharp), (1, 0, 0))] + ends

    def floor(self):
        yf, yr = S.WHEELS['F'][1] - .36, S.WHEELS['R'][1] + .38
        p = np.array([[0, yf + 1.00, .101], [.66, yf + .80, .101], [.58, yf + .78, .099], [.58, yf, .099], [.82, yf - .01, .100], [.82, yr, .100], [.56, yr - .01, .099], [.56, yr - .83, .099], [0, yr - .83, .099]])
        return [fill(p, (0, 0, -1), 'interior')]
