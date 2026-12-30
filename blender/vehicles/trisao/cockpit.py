"""What shows through the glass: seats and wheel of the shared toolkit in a lower, narrower tub, dash, linings, frit."""
import numpy as np
import shape as S
from interior import Interior, face_out
from solid import face, plate, ribbon, rot, tube
from surf import Mesh, grid_mesh, rounded, unit

BULKHEAD = -.440
EYE = (-.330, -.060, 1.000)         # the driver's eye


class Cockpit:
    def __init__(self, hull):
        self.h, self.q = hull, hull.q

    def build(self):
        q, h = self.q, self.h
        if q.lod:
            return []
        low = np.array([1., 1., .955])
        out = []
        for x in (-.330, .330):
            seat = Interior.seat(None, x)
            seat.p = seat.p * low + [0, .03, -.004]
            out.append(seat)
        # Dash: one soft form that follows the glass in plan, with a cowl in front of the driver
        x = np.linspace(-.640, .640, 25)
        s = np.abs(x) / .640
        cowl = .026 * np.exp(-((x + .330) / .15) ** 4)
        prof = [(1.060, .690, 0), (.880, .738, .2), (.720, .760, .8), (.630, .758, 1), (.592, .742, 1), (.595, .714, .5), (.640, .630, 0), (.635, .550, 0), (.700, .430, 0), (.800, .200, 0)]
        rows = [np.stack([x, y - .10 * s ** 2 * (2.6 if i < 2 else 1), z + cowl * k - .010 * s ** 2], 1) for i, (y, z, k) in enumerate(prof)]
        out.append(face(ribbon(rows, 'interior', sharp=(4,)), (0, -.5, 1)))
        y = np.linspace(.64, -.40, 7)
        z = np.array([.49, .445, .415, .405, .410, .42, .43])
        rows = [np.stack([np.full(7, a), y, z * k + .13 * (1 - k)], 1) for a, k in ((-.105, 0), (-.095, .93), (-.080, 1), (.080, 1), (.095, .93), (.105, 0))]
        out.append(face(ribbon(rows, 'interior', sharp=(1, 4)), (0, 0, 1)))
        out += self.wheel()
        for cx, w, hh, cy, cz, tilt in ((-.330, .115, .036, .602, .735, -14), (.02, .058, .078, .605, .652, -20)):
            line = rounded([[-w, -hh], [w, -hh], [w, hh], [-w, hh]], .012, .02)
            out.append(plate(line, .010, 'glass', .002, ((0, 0, 0), (1, 0, 0), (0, 0, 1))).moved((cx, cy, cz), rot('x', tilt)))
        # Tub: hangs from the inner rim of the painted setting and closes the cabin all round
        c, t = h.setting_c, h.setting_t
        k = np.nonzero(c[:, 1] > BULKHEAD - .05)[0]
        k = np.unique(np.r_[k[::3], k[-1]])
        rim = h.drop.p(*h.base_uv.T)[k]
        c = c[k]
        inner = unit(np.cross(t[k], [0, 0, 1.]))
        inner *= np.where((inner * (c - [0, .2, 0]))[:, :2].sum(1) > 0, -1, 1)[:, None]
        rows = [rim + inner * .004 - [0, 0, .006], rim + inner * .012 - [0, 0, .030], c + inner * .030 + [0, 0, -.10], np.column_stack([(c + inner * .060)[:, :2], np.full(len(c), .40)]),
                np.column_stack([(c + inner * .040)[:, :2], np.full(len(c), .13)])]
        tub = ribbon(rows, 'interior', sharp=(2,))
        a, b, d = (tub.p[tub.f[:, i]] for i in range(3))
        inward = (np.cross(b - a, d - a) * ([0, .2, 0] - a) * [1, 1, 0]).sum()
        tub = tub if inward > 0 else tub.flipped()
        # Bulkhead between the seats and the engine, up to the roof
        u = h.drop.locate([[.02, BULKHEAD]], (0, 1), lambda p, n: n[:, 2] > .05)[0, 0]
        v = np.linspace(.6, 6, 10)
        arc, _, _, n = h.drop.frame(np.full(10, u), v)
        arc = arc - n * .012
        wall = face(ribbon([arc, np.column_stack([arc[:, 0], arc[:, 1], np.full(10, .13)])], 'interior'), (0, 1, 0))
        roof = h.cp['roof'].mesh({'*': None}, 'interior', offset=-.015).flipped()
        ground = face(Mesh([[0, 1.0, .135], [.74, 1.0, .135], [.76, -.50, .135], [0, -.50, .135]], np.tile([0, 0, 1.0], (4, 1)), [[0, 2, 1], [0, 3, 2]], None, 'interior'), (0, 0, 1))
        for m in (tub, wall, roof, ground, *self.frit()):
            out += [m, m.mirrored()]
        return out

    def wheel(self):
        """Steering wheel, left-hand drive."""
        th = np.linspace(0, 2 * np.pi, 33)
        ring = np.stack([.170 * np.cos(th), 0 * th, .160 * np.clip(np.sin(th), -.78, .86)], 1)
        k = np.linspace(0, 2 * np.pi, 8, endpoint=False)
        rad = unit(ring * [1, 0, 1])
        g = ring[:, None] + .014 * np.cos(k)[None, :, None] * rad[:, None] + .014 * np.sin(k)[None, :, None] * np.array([0, 1.0, 0])
        m = [face_out(grid_mesh(g, 'interior', closed_v=True), ring)]
        m.append(plate(rounded([[-.055, -.045], [.055, -.045], [.060, .032], [-.060, .032]], .02, .02), .030, 'interior', .004, ((0, -.004, 0), (1, 0, 0), (0, 0, 1))))
        for s in (-1, 1):
            m.append(plate([[s * .045, -.020], [s * .165, -.012], [s * .165, .014], [s * .045, .022]], .010, 'metal', .002, ((0, -.002, 0), (1, 0, 0), (0, 0, 1))))
        at = np.array([-.330, .420, .682])
        return [p.moved(at, rot('x', -24)) for p in m] + [tube([at, at + [0, .22, -.06]], .026, 'interior', 10)]

    def frit(self):
        """Black print along the lower edge of the panes, just under the glass."""
        drop = self.h.drop
        uv = self.h.base_uv
        p, _, _, n = drop.frame(*uv.T)
        k = p[:, 1] > -1.0
        p, n = p[k], n[k]
        t = unit(np.gradient(p, axis=0))
        t[0] = 1, 0, 0
        s = np.cross(n, t)
        s *= np.sign(s[:, 2:3])
        wide = np.interp(p[:, 1], [-1, .5, 1.3], [.020, .024, .046])[:, None]
        rows = []
        for f in (-.004, 1):
            q = drop.nearest(p + s * (wide * f if f > 0 else f))
            a, _, _, m = drop.frame(*q.T)
            a[0, 0] = 0
            rows.append(a - m * .0030)
        return [face(ribbon(rows, 'interior'), (0, 0, 1))]
