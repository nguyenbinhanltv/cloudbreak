"""Horn rails, engine-cover louvres, buttress vents, roof and glass."""
import numpy as np
import shape as S
from solid import face, ribbon
from surf import SIDE, TOP, Edge, centred, resample, smooth, unit


class Cabin:
    def __init__(self, body):
        self.b, self.q = body, body.q

    # ---------------------------------------------------------------------------------------- horn rails
    def horn(self):
        """
        Body-coloured blade along the edge between roof and side glass, from the cowl to the tail. It rides on both
        surfaces and has walls deep enough to close the sunken engine cover and buttress vent beside it.
        """
        q, top, side = self.q, self.b.top, self.b.side
        n = q.pick(110, 40, 16)
        u = np.linspace(.22, 10.95, n)
        h, tu, _, nt = top.frame(u, np.zeros(n))
        ns = side.frame(u, np.full(n, 3.0))[3]
        t = unit(tu)
        inn = unit(np.cross(t, nt))
        inn *= np.sign(-(inn[:, 0]))[:, None]
        out = unit(np.cross(t, ns))
        out *= np.sign(out[:, 0])[:, None]
        mid = unit(nt + ns)
        s = np.linspace(0, 1, n)
        w = (.0215 + .006 * smooth(.35, .75, s)) * (1 - smooth(.84, 1, s) * .72) * (.55 + .45 * smooth(0, .10, s))
        rise = (.0085 + .0055 * smooth(.40, .80, s)) * (1 - smooth(.9, 1, s) * .6)
        deep_in = .010 + .046 * smooth(.42, .50, s) * (1 - smooth(.90, .99, s))
        deep_out = .010 + .034 * smooth(.50, .58, s) * (1 - smooth(.88, .97, s))
        P = lambda a, b, c, d: h + a[:, None] * inn + b[:, None] * nt + c[:, None] * out + d[:, None] * ns
        z = np.zeros(n)
        r = np.minimum(.0035, w * .25)
        rows = [
            P(z, z, w, -deep_out), P(z, z, w, rise - r), P(z, z, w - r * .3, rise - r * .3), P(z, z, w - r, rise),
            h + mid * (rise + .0062 * w / .022)[:, None],
            P(w - r, rise, z, z), P(w - r * .3, rise - r * .3, z, z), P(w, rise - r, z, z), P(w, -deep_in, z, z)]
        if q.lod:
            rows = [rows[i] for i in ((0, 2, 4, 6, 8) if q.lod == 1 else (1, 4, 7))]
        m = ribbon(rows, 'paint', sharp=(4,) if q.lod == 0 else ())
        return face(m, (0, 0, 1))

    # ---------------------------------------------------------------------------------------- engine cover
    def louvres(self):
        """Carbon slats, each rising to the level of the roof line, open towards the tail."""
        q, top = self.q, self.b.top
        edge = centred(S.COVER)
        cy = lambda x: np.interp(x, edge[:, 0], edge[:, 1])
        y0, y1 = -.640, -1.775
        n = q.pick(8, 5, 0)
        out = []
        if q.lod == 2:
            return out
        pitch = (y0 - y1) / n
        nx = q.pick(11, 5, 3)
        for k in range(n):
            # The chevron of the roof edge straightens out towards the tail.
            fade = 1 - (k + 1) / n
            tail = y0 - (k + 1) * pitch
            xh = np.interp(tail, S.HORN[::-1, 1], S.HORN[::-1, 0]) - .028
            x = np.linspace(0, xh, nx)
            te = tail + (cy(x) - y0) * fade
            chord = pitch * 1.42
            rows = []
            for f, d in ((1.0, -.040), (.72, -.031), (.42, -.0165), (.18, -.0070), (.035, -.0030), (.0, -.0052), (.006, -.0085), (.16, -.018), (.40, -.030)):
                y = te + chord * f
                uv = top.locate(np.stack([x, np.minimum(y, y0 + .03 + (cy(x) - y0))], 1), TOP, lambda p, n: n[:, 2] > .05)
                p, _, _, nn = top.frame(uv[:, 0], uv[:, 1])
                p[:, 0] = x
                nn[0, 0] = 0
                rows.append(p + nn * d)
            if q.lod:
                rows = [rows[i] for i in (0, 2, 4, 6)]
            m = ribbon(rows, 'carbon', sharp=(4, 6) if q.lod == 0 else (2,))
            out.append(face(m, (0, 0, 1)))
        return out

    def cover(self):
        """Dark well below the louvres."""
        q = self.q
        out = [self.b.tp['cover'].mesh({'*': None}, 'interior' if q.lod < 2 else 'grille', offset=(-.046, -.046, -.012)[q.lod])]
        if q.lod < 2:
            # Riser at the back of the roof panel.
            c = resample(centred(S.COVER), q.step)
            top = self.b.top
            uv = top.locate(c, TOP, lambda p, n: n[:, 2] > .05)
            p, _, _, n = top.frame(uv[:, 0], uv[:, 1])
            out.append(face(ribbon([p - n * .015, p - n * .050], 'interior'), (0, -1, 0)))
        return out

    # ---------------------------------------------------------------------------------------- glass
    def glass(self):
        q, b = self.q, self.b
        # Bare edges: a rim of glass in the gap would only flash in the sun.
        e = Edge(.0016, 0, 0) if q.gaps else None
        style = {'*': e, 'v1': None, 'u0': None, 'v0': None, 'base': None, 'belt': None}
        return [b.tp['screen'].mesh(style, 'glass'), b.sp['window'].mesh(style, 'glass'), b.sp['quarter'].mesh(style, 'glass')]

    def roof(self):
        q, b = self.q, self.b
        e = Edge(.0018, .0022, .008, 1) if q.gaps else None
        return [b.tp['roof'].mesh({'*': e, 'v1': None, 'cover': Edge(0, .004, .012, 2) if q.lod == 0 else None}, 'paint_dark')]

    def vent(self):
        """Buttress vent behind the side window: mesh with slanted blades."""
        q, b = self.q, self.b
        p = b.sp['panel']
        if q.lod == 2:
            return [p.mesh({'*': None}, 'paint_dark')]
        out = [p.mesh({'*': None}, 'grille', offset=-.030)]
        side = b.side
        ys = np.arange(-1.045, -1.62, -(.072 if q.lod == 0 else .15))
        for y in ys:
            v = np.linspace(.35, 2.95, q.pick(6, 3, 2))
            u = side.locate([[y, .92]], SIDE, lambda p, n: n[:, 0] > .02)[0, 0]
            f = lambda du, d: (lambda r: r[0] + r[3] * d)(side.frame(np.clip(u + du - (v - 1.5) * .10, 0, 11), v))
            m = ribbon([f(-.10, -.026), f(.02, -.004), f(.045, -.0035), f(.05, -.008)], 'carbon', sharp=(1, 2) if q.lod == 0 else ())
            out.append(face(m, (1, 0, .6)))
        # Front wall of the vent
        v = np.linspace(.2, 3, 6)
        u = side.locate([[S.WINDOW_TIP, .90]], SIDE, lambda p, n: n[:, 0] > .02)[0, 0]
        p0, _, _, n0 = side.frame(np.full(6, u + .0), v)
        out.append(face(ribbon([p0, p0 - n0 * .034], 'interior'), (0, -1, 0)))
        return out

    def seals(self):
        """Slim rubber line where glass meets paint."""
        q, b = self.q, self.b
        if q.lod:
            return []
        line = resample(b.foot, .05)
        line = line[(line[:, 1] > S.WINDOW_TIP - .7)]
        uv = b.rear.nearest(line)
        p, _, _, n = b.rear.frame(uv[:, 0], uv[:, 1])
        t = unit(np.gradient(p, axis=0))
        s = np.cross(n, t)
        r = .0042
        rows = [p + s * r + n * -.002, p + s * r * .8 + n * r * .55, p + n * r * .95, p - s * r * .8 + n * r * .55, p - s * r - n * .002]
        m = ribbon(rows, 'rubber')
        return [face(m, (0, 0, 1))]
