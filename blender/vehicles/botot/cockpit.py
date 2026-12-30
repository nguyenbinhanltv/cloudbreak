"""What shows through the glass: seats, dash, wheel, tunnel, dark linings and the print round the panes."""
import interior as kit
import numpy as np
import form as S
from solid import face, plate, ribbon, rot, tube
from surf import SIDE, TOP, Mesh, centred, grid_mesh, resample, rounded, smooth, through, unit

SHIFT = np.array([0, -.700, .055])      # the driver sits this much further back and higher than in the SAO LA
SEAT = .365


class Cockpit(kit.Interior):
    def build(self):
        q, b = self.q, self.b
        if q.lod:
            return []
        out = []
        seat = self.seat(0)
        for x in (-SEAT, SEAT):
            out.append(seat.moved(SHIFT + [x, 0, 0]))
        # Dash: a high, level shelf with a round cowl in front of the driver and one in front of the passenger.
        x = np.linspace(-.735, .735, 31)
        s = np.abs(x) / .735
        hood = .026 * (np.exp(-((x + SEAT) / .17) ** 4) + .75 * np.exp(-((x - SEAT) / .17) ** 4))
        back = -.10 * s ** 2
        prof = [(.420, .880, 0), (.240, .905, .1), (.060, .918, .7), (-.030, .914, 1), (-.070, .896, 1), (-.066, .866, .5), (-.030, .800, 0), (-.040, .720, 0), (.010, .600, 0), (.100, .300, 0)]
        rows = [np.stack([x * (1 - .06 * (i < 2)), y + back * (1.4 if i < 2 else 1), z + hood * h - .014 * s ** 2], 1) for i, (y, z, h) in enumerate(prof)]
        out.append(face(ribbon(rows, 'interior', sharp=(4,)), (0, -.5, 1)))
        # Broad tunnel
        y = np.linspace(.0, -1.10, 7)
        z = np.array([.64, .585, .545, .53, .53, .535, .54])
        rows = [np.stack([np.full(7, a), y, z * k + .13 * (1 - k)], 1) for a, k in ((-.135, 0), (-.125, .94), (-.105, 1), (.105, 1), (.125, .94), (.135, 0))]
        out.append(face(ribbon(rows, 'interior', sharp=(1, 4)), (0, 0, 1)))
        # Steering wheel, left-hand drive
        th = np.linspace(0, 2 * np.pi, 33)
        ring = np.stack([.176 * np.cos(th), 0 * th, .170 * np.maximum(np.sin(th), -.84)], 1)
        k = np.linspace(0, 2 * np.pi, 8, endpoint=False)
        rad = unit(ring * [1, 0, 1])
        g = ring[:, None] + .0155 * np.cos(k)[None, :, None] * rad[:, None] + .0155 * np.sin(k)[None, :, None] * np.array([0, 1.0, 0])
        m = [kit.face_out(grid_mesh(g, 'interior', closed_v=True), ring)]
        hub = rounded([[-.050, -.052], [.050, -.052], [.066, .034], [-.066, .034]], .02, .02)
        m.append(plate(hub, .032, 'interior', .004, ((0, -.004, 0), (1, 0, 0), (0, 0, 1))))
        for a0 in (172, 8, 270):
            c, s1 = np.cos(np.radians(a0)), np.sin(np.radians(a0))
            far = .138 if a0 == 270 else .168
            w = .018
            q4 = np.array([[c * .045 - s1 * w, s1 * .045 + c * w], [c * .045 + s1 * w, s1 * .045 - c * w], [c * far + s1 * w * .8, s1 * far - c * w * .8], [c * far - s1 * w * .8, s1 * far + c * w * .8]])
            m.append(plate(q4, .010, 'metal', .002, ((0, -.002, 0), (1, 0, 0), (0, 0, 1))))
        hubat = np.array([-SEAT, -.270, .800])
        out += [p.moved(hubat, rot('x', -22)) for p in m]
        out.append(tube([hubat, hubat + [0, .24, -.06]], .028, 'interior', 10))
        # Displays
        for cx, w, h, cy, cz, tilt in ((-SEAT, .125, .040, -.052, .882, -14), (.0, .100, .056, -.055, .800, -16)):
            line = rounded([[-w, -h], [w, -h], [w, h], [-w, h]], .012, .02)
            out.append(plate(line, .010, 'glass', .002, ((0, 0, 0), (1, 0, 0), (0, 0, 1))).moved((cx, cy, cz), rot('x', tilt)))
        # Linings: roof, pillars, doors, bulkhead with shelf, floor
        cab = b.cab
        roof = b.lining().flipped()
        y = np.linspace(.20, -1.15, 9)
        xd = b.rear.p(np.interp(y, [-1.30, 1.10], [10.6, 5.0]), np.full(9, 5.0))[:, 0]
        rows = [np.stack([xd - d, y, np.full(9, z)], 1) for d, z in ((.110, .14), (.115, .58), (.070, .70), (.055, .82), (.045, .880))]
        door = face(ribbon(rows, 'interior', sharp=(1, 2)), (-1, 0, 0))
        wall = face(ribbon([np.array([[0, -1.180, .14], [.74, -1.180, .14]]), np.array([[0, -1.150, .82], [.74, -1.150, .82]]), np.array([[0, -1.300, .880], [.66, -1.300, .880]]), np.array([[0, -1.640, .915], [.48, -1.600, .915]])], 'interior', sharp=(1,)), (0, .5, 1))
        ground = Mesh([[0, .35, .14], [.78, .35, .14], [.80, -1.25, .14], [0, -1.25, .14]], np.tile([0, 0, 1.0], (4, 1)), [[0, 2, 1], [0, 3, 2]], None, 'interior')
        for m in (roof, door, wall, face(ground, (0, 0, 1))):
            out += [m, m.mirrored()]
        return out

    def frit(self):
        """Black print along the edges of the panes, just under the glass."""
        q, b = self.q, self.b
        if q.lod:
            return []
        cab = b.cab
        on = lambda uv: (lambda r: r[0] - r[3] * .0030)(cab.frame(*np.clip(uv, 0, [11, 8]).T))
        out = []
        def band(uv, din, dout, mat='interior'):
            """Along a line in the chart: `din` metres to its left, `dout` to its right."""
            p, pu, pv, n = cab.frame(*uv.T)
            t = unit(np.gradient(p, axis=0))
            s = np.cross(n, t)
            j = np.stack([pu, pv], 2)
            step = lambda d: uv + np.stack([np.linalg.lstsq(a, d * x, rcond=None)[0] for a, x in zip(j, s)])
            return ribbon([on(step(din)), on(step(-dout))], mat)
        for uv in (b.screen_uv, b.rear_uv, b.window_uv):
            out.append(band(uv, .024, .024))
        foot = b.foot_cab
        front = foot[foot[:, 0] < 2.0]
        front = front[front[:, 1] > 3.0]
        out.append(band(front, .034, .010))
        back = foot[(foot[:, 0] > 8) & (foot[:, 1] > 3.0)]
        out.append(band(back, .034, .010))
        side = foot[(foot[:, 1] < 2.9)]
        end = cab.p(*b.window_uv[-1:].T)[0, 1]
        side = side[cab.p(*side.T)[:, 1] > end]
        out.append(band(side, .024, .010))
        line = np.array([cab.locate([[y, z]], SIDE, lambda p, n: n[:, 0] > .02)[0] for y, z in through(S.SPLIT, 8)])
        out.append(band(line, .018, .018, 'paint_dark'))
        return [face(m, d) for m, d in zip(out, ((0, 0, 1), (0, 0, 1), (1, 0, 0), (0, 0, 1), (0, 0, 1), (1, 0, 0), (1, 0, 0)))]
