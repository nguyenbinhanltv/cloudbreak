"""
Wheels of the BO TOT. Tyres, discs and calipers come from the kit with other sizes; the rim is its own: five broad
spokes, each cloven towards the tyre like a hoof, with machined flanks.
"""
import numpy as np
import wheels as kit
import form as S
from solid import face, fill, lathe, ribbon, sweep
from surf import Mesh, grid_mesh, join, smooth

kit.S = S
kit.RIM = {'F': .286, 'R': .300}
kit.HUB = {'F': .062, 'R': .052}


class Wheels(kit.Wheels):
    def _toe(self, w, t):
        """Radius, axial place, inner and outer edge of one half of a spoke, and how deep it is, at t from hub to rim."""
        h, R, hub = S.WHEELS[w][3] / 2, kit.RIM[w], kit.HUB[w]
        rho = .040 + (R - .012 - .040) * t
        axial = hub + (h - .020 - hub) * (.22 * t + .78 * t ** 2.4) - .007 * np.sin(np.pi * t)
        inner = .0125 * smooth(.42, .80, t) + .0030 * smooth(.80, 1, t)
        outer = np.interp(t, [0, .18, .45, .75, .92, 1], [.032, .0360, .0445, .0570, .0665, .0800])
        deep = np.interp(t, [0, .3, .7, 1], [.050, .044, .034, .024])
        return rho, axial, inner, outer, deep

    def rim(self, w):
        _, _, r, width = S.WHEELS[w]
        q, h, R, hub = self.q, width / 2, kit.RIM[w], kit.HUB[w]
        n = q.pick(60, 25, 12)
        lip = [(h - .022, R + .005), (h - .0080, R + .005), (h - .0040, R + .0018), (h - .0040, R - .0040), (h - .0085, R - .0085), (h - .020, R - .0100),
               (h - .030, R - .0170), (h * .30, R - .0230), (-h * .55, R - .0260), (-h + .020, R - .0120), (-h + .012, R + .002)]
        if q.lod:
            lip = [lip[i] for i in ((1, 3, 6, 8, 10) if q.lod == 1 else (1, 6, 10))]
        m = lathe(lip, n, 'rim', sharp=(1, 3, 4, 6) if q.lod == 0 else ())
        inside = np.hypot(m.p[:, 1], m.p[:, 2]) < R - .011
        m = m if (m.n * m.p)[inside][:, 1:].sum() < 0 else m.flipped()
        out = [m]
        if q.lod == 0:
            # Turned ring just inside the tyre
            ring = lathe([(h - .0038, R + .0016), (h - .0038, R - .0040), (h - .0083, R - .0085)], n, 'metal', sharp=(1,))
            ring = ring if ring.n[:, 0].sum() > 0 else ring.flipped()
            out.append(ring.moved((.0003, 0, 0)))
        if q.lod == 2:
            k = 10
            th = np.linspace(0, 2 * np.pi, 5, endpoint=False)
            p, f = [[hub + .012, 0, 0]], []
            for a in th:
                for da, rr, x in ((-.55, .06, hub), (-.21, R - .012, h - .022), (.21, R - .012, h - .022), (.55, .06, hub)):
                    p.append([x, rr * np.cos(a + da), rr * np.sin(a + da)])
                b = len(p) - 4
                f += [[0, b, b + 1], [0, b + 1, b + 2], [0, b + 2, b + 3]]
            p = np.array(p)
            star = Mesh(p, np.tile([1.0, 0, 0], (len(p), 1)), f, p[:, 1:], 'rim')
            return out + [face(star, (1, 0, 0))]
        k = q.pick(11, 5, 0)
        t = np.linspace(0, 1, k)
        rho, axial, inner, outer, deep = self._toe(w, t)
        z = np.zeros(k)
        ch = np.interp(t, [0, .4, 1], [.0055, .0095, .0125])       # width of the machined flank
        for spoke in range(5):
            base = 2 * np.pi * spoke / 5 + np.pi / 2
            er, et = np.array([0, np.cos(base), np.sin(base)]), np.array([0, -np.sin(base), np.cos(base)])
            for s in (-1, 1):
                at = lambda x, d: rho[:, None] * er + (s * x)[:, None] * et + (axial + d)[:, None] * np.array([1.0, 0, 0])
                rows = [at(np.maximum(inner + .001, 0) * 1.0, -deep), at(inner, z - .0030), at(np.minimum(inner + .003, outer * .5), z),
                        at((inner + outer - ch) / 2, z + .0016), at(outer - ch, z), at(outer, z - ch * .72), at(outer - .004, -deep)]
                if q.lod:
                    rows = [rows[i] for i in (0, 2, 4, 6)]
                m = ribbon(rows, 'rim', sharp=(1, 2, 4, 5) if q.lod == 0 else (1, 2))
                a, b, c = (m.p[m.f[:, i]] for i in range(3))
                top = np.cross(b - a, c - a)[:, 0].sum()
                m = m if top > 0 else m.flipped()
                m.spoke = True
                out.append(m)
                if q.lod == 0:
                    up = np.array([.00035, 0, 0])
                    strip = face(ribbon([at(outer - ch, z) + up, at(outer, z - ch * .72) + up], 'metal'), (1, 0, 0))
                    strip.spoke = True
                    out.append(strip)
        # Hub with a broad centre lock
        body = [(hub - .055, .060), (hub - .008, .062), (hub + .006, .055), (hub + .0085, .046), (hub + .0085, .030)]
        m = lathe(body, q.pick(30, 10, 0), 'rim', sharp=(1, 3) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        nut = [(hub + .0085, .0330), (hub + .021, .0300), (hub + .0245, .0265), (hub + .0245, .0190), (hub + .0165, .0165), (hub + .0165, .0001)]
        m = lathe(nut, q.pick(20, 10, 0), 'metal', sharp=(2, 3, 4) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        return out
