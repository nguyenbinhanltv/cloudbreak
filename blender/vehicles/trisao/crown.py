"""The engine cover as a feather: a painted quill with dark barbs that sweep back from it, over a deep well."""
import numpy as np
import shape as S
from body import top_on
from solid import face, ribbon
from surf import SIDE, TOP, centred, resample, smooth, spline1d, unit


class Crown:
    def __init__(self, hull):
        self.h, self.q = hull, hull.q
        p = hull.drop.p(*hull.base_uv.T)
        k = p[:, 1] < .3
        self.edge = p[k][::-1]                  # border of the feather, from the tip forwards
        self.edge[0, 0] = 0
        self.front = centred(S.FEATHER)

    def side(self, y):
        return np.interp(y, self.edge[:, 1], self.edge[:, 0])

    def half(self, y):
        q = np.array(S.QUILL)[::-1]
        return np.interp(y, q[:, 0], q[:, 1])

    def slats(self):
        q, drop = self.q, self.h.drop
        n = q.pick(S.BARBS, 7, 0)
        if not n:
            return []
        y0, y1 = -.500, -1.985
        grow = np.linspace(1.12, .82, n)
        ends = y0 + (y1 - y0) * np.concatenate([[0], np.cumsum(grow)]) / grow.sum()
        front = lambda x: np.interp(x, self.front[:, 0], self.front[:, 1])
        out = []
        for k in range(n):
            pitch = ends[k] - ends[k + 1]
            tail = ends[k + 1]
            sweep = .74 + .42 * (k / max(1, n - 1))         # the barbs lie closer to the quill towards the tip
            te = lambda x: tail - sweep * (np.sqrt(x * x + .0016) - .04)
            x1 = .3
            for _ in range(60):
                x1 = .5 * x1 + .5 * self.side(te(x1))
            x0 = float(self.half(tail)) * .55
            if x1 < x0 + .012:
                continue
            f = np.linspace(0, 1, q.pick(12, 5, 3))
            x = x0 + (x1 + .0006 - x0) * (1 - (1 - f) ** 1.25)
            chord = pitch * 1.46
            rows = []
            for g, d in ((1.0, -.040), (.74, -.031), (.44, -.0170), (.19, -.0074), (.035, -.0034), (.0, -.0056), (.006, -.0092), (.17, -.0190), (.42, -.0310)):
                y = np.minimum(te(x) + chord * g, front(x) + .012)
                uv = drop.locate(np.stack([np.minimum(x, self.side(y) + .004), y], 1), TOP, lambda p, n: n[:, 2] > .02)
                p, _, _, nn = drop.frame(uv[:, 0], uv[:, 1])
                rows.append(p + nn * d)
            if q.lod:
                rows = [rows[i] for i in (0, 2, 4, 6)]
            out.append(face(ribbon(rows, 'carbon', sharp=(4, 6) if q.lod == 0 else (2,)), (0, 0, 1)))
        return out

    def quill(self):
        q, drop = self.q, self.h.drop
        tip = self.edge[0, 1]
        y = np.linspace(S.QUILL[0][0], tip - .002, q.pick(44, 16, 7))
        w = self.half(y)
        uv = drop.locate(np.stack([0 * y, y], 1), TOP, top_on)
        uv[:, 1] = drop.nv - 1
        u = uv[:, 0]
        c, _, _, n = drop.frame(u, uv[:, 1])
        rise = -.0090 + .0136 * smooth(-.412, -.56, y) - .0023 * smooth(-1.75, tip, y)         # it dives under the edge of the roof
        well = .050 * (1 - smooth(-1.96, tip, y) * .8)

        def at(x, up):
            v = drop.locate(np.stack([x, y], 1), TOP, top_on)
            p, _, _, m = drop.frame(v[:, 0], v[:, 1])
            return p + m * np.asarray(up).reshape(-1, 1)
        top = c + np.array([0, 0, 1.]) * (rise + .0022)[:, None]
        top[:, 0] = 0
        rows = [top, at(w * .55, rise + .0014), at(w * .90, rise), at(w, rise - .0016), at(w, rise - .0046)]
        wall = face(ribbon([rows[-1], at(w, -well)], 'interior'), (1, 0, 0))
        if q.lod:
            rows = [rows[i] for i in (0, 2, 4)]
        return [face(ribbon(rows, 'paint'), (0, 0, 1)), wall]

    def well(self):
        q = self.q
        out = [self.h.cp['feather'].mesh({'*': None}, 'interior' if q.lod < 2 else 'carbon', offset=(-.046, -.040, -.006)[q.lod])]
        return out

    def seal(self):
        """Slim rubber line where the glass meets the painted setting."""
        q, drop = self.q, self.h.drop
        if q.lod:
            return []
        uv = self.h.base_uv
        p, _, _, n = drop.frame(*uv.T)
        k = p[:, 1] > -1.02
        p, n = p[k], n[k]
        p[0, 0] = 0
        t = unit(np.gradient(p, axis=0))
        s = np.cross(n, t)
        s *= np.sign(s[:, 2:3])
        rows = [p + s * .0008 + n * .0012, p + s * .0030 + n * .0020, p + s * .0056 + n * .0014, p + s * .0066 - n * .0008]
        return [face(ribbon(rows, 'rubber'), (0, 0, 1))]
