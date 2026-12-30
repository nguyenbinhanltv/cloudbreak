"""What shows through the tinted glass: two bucket seats, dash, wheel, tunnel, dark linings and the frit round the panes."""
import numpy as np
import shape as S
from solid import face, plate, ribbon, rot, sweep, tube
from surf import SIDE, TOP, Mesh, centred, grid_mesh, resample, rounded, through, unit


class Interior:
    def __init__(self, body):
        self.b, self.q = body, body.q

    def seat(self, x0):
        prof = np.array([[.500, .318], [.455, .350], [.300, .338], [.120, .305], [.010, .312], [-.055, .400], [-.120, .560], [-.180, .720], [-.222, .845], [-.250, .940], [-.272, 1.020]])
        n = 20
        t = np.linspace(0, 1, n)
        p = through(prof, n)
        k = np.linspace(0, 1, len(prof))
        half = np.interp(t, k, [.195, .215, .232, .236, .232, .236, .250, .240, .170, .118, .088])
        bol = np.interp(t, k, [.012, .045, .085, .095, .085, .100, .105, .075, .022, .012, .004])
        thick = np.interp(t, k, [.030, .050, .060, .060, .070, .070, .060, .055, .050, .050, .030])
        tan = unit(np.gradient(p, axis=0))
        nor = np.stack([-tan[:, 1], tan[:, 0]], 1) * -1                 # towards the driver
        nor = np.where((nor @ np.array([.5, 1]) > 0)[:, None], nor, -nor)
        u = np.array([-1, -.93, -.80, -.62, -.36, 0, .36, .62, .80, .93, 1])
        lift = np.abs(u) ** 2.6
        crease = .010 * np.exp(-((np.abs(u) - .62) / .07) ** 2)
        front = [np.stack([x0 + half * a, p[:, 0] + nor[:, 0] * (bol * l - c), p[:, 1] + nor[:, 1] * (bol * l - c)], 1) for a, l, c in zip(u, lift, crease)]
        ub = np.array([.96, .6, 0, -.6, -.96])
        back = [np.stack([x0 + half * a, p[:, 0] + nor[:, 0] * (bol * abs(a) ** 2.6 * .55 - thick), p[:, 1] + nor[:, 1] * (bol * abs(a) ** 2.6 * .55 - thick)], 1) for a in ub]
        return sweep(np.stack(front + back, 1), 'interior')

    def build(self):
        q, b = self.q, self.b
        if q.lod:
            return []
        out = [self.seat(-.345), self.seat(.345)]
        # Dash: one long soft form with a cowl in front of the driver.
        x = np.linspace(-.715, .715, 25)
        s = np.abs(x) / .715
        hood = .030 * np.exp(-((x + .345) / .16) ** 4)
        sweepback = -.13 * s ** 2
        prof = [(.980, .690, 0), (.860, .752, .2), (.700, .778, .8), (.610, .776, 1), (.572, .758, 1), (.575, .728, .5), (.620, .640, 0), (.615, .560, 0), (.680, .440, 0), (.780, .200, 0)]
        rows = [np.stack([x, y + sweepback * (1.6 if i < 2 else 1), z + hood * h - .012 * s ** 2], 1) for i, (y, z, h) in enumerate(prof)]
        out.append(face(ribbon(rows, 'interior', sharp=(4,)), (0, -.5, 1)))
        # Tunnel
        y = np.linspace(.62, -.40, 7)
        z = np.array([.50, .455, .425, .415, .420, .43, .44])
        rows = [np.stack([np.full(7, a), y, z * k + .13 * (1 - k)], 1) for a, k in ((-.105, 0), (-.095, .93), (-.080, 1), (.080, 1), (.095, .93), (.105, 0))]
        out.append(face(ribbon(rows, 'interior', sharp=(1, 4)), (0, 0, 1)))
        # Steering wheel, left-hand drive
        th = np.linspace(0, 2 * np.pi, 33)
        flat = np.maximum(np.sin(th), -.80)
        ring = np.stack([.172 * np.cos(th), 0 * th, .166 * flat], 1)
        r = .0145
        k = np.linspace(0, 2 * np.pi, 8, endpoint=False)
        rad = unit(ring * [1, 0, 1])
        g = ring[:, None] + r * np.cos(k)[None, :, None] * rad[:, None] + r * np.sin(k)[None, :, None] * np.array([0, 1.0, 0])
        m = [face_out(grid_mesh(g, 'interior', closed_v=True), ring)]
        hub = rounded([[-.052, -.050], [.052, -.050], [.060, .036], [-.060, .036]], .02, .02)
        m.append(plate(hub, .030, 'interior', .004, ((0, -.004, 0), (1, 0, 0), (0, 0, 1))))
        for a0, a1 in ((178, 20), (2, 20), (270, 26)):
            c, s1 = np.cos(np.radians(a0)), np.sin(np.radians(a0))
            w = .017
            q4 = np.array([[c * .045 - s1 * w, s1 * .045 + c * w], [c * .045 + s1 * w, s1 * .045 - c * w], [c * .165 + s1 * w * .7, s1 * (.165 if a0 != 270 else .130) - c * w * .7], [c * .165 - s1 * w * .7, s1 * (.165 if a0 != 270 else .130) + c * w * .7]])
            m.append(plate(q4, .010, 'metal' if a0 == 270 else 'interior', .002, ((0, -.002, 0), (1, 0, 0), (0, 0, 1))))
        for part in m:
            out.append(part.moved(np.array([-.345, .395, .700]), rot('x', -24)))
        out.append(tube([[-.345, .395, .700], [-.345, .62, .64]], .026, 'interior', 10))
        # Displays: a dark slab for the driver and a slim one in the middle
        for cx, w, h, cy, cz, tilt in ((-.345, .125, .042, .582, .752, -14), (.02, .058, .082, .585, .668, -20)):
            line = rounded([[-w, -h], [w, -h], [w, h], [-w, h]], .012, .02)
            out.append(plate(line, .010, 'glass', .002, ((0, 0, 0), (1, 0, 0), (0, 0, 1))).moved((cx, cy, cz), rot('x', tilt)))
        # Linings: roof, doors, bulkhead, floor
        u, v = np.linspace(3.0, 6.9, 10), np.linspace(.05, 5, 7)
        g = np.stack([(lambda r: r[0] - r[3] * .020)(b.top.frame(u, np.full(10, a))) for a in v], 1)
        roof = face(grid_mesh(g, 'interior'), (0, 0, -1))
        y = np.linspace(.86, -.50, 9)
        xd = b.front.p(np.interp(y, [-.6, .9], [9.95, 5.1]), np.full(9, 5.0))[:, 0]
        rows = [np.stack([xd - d, y, np.full(9, z)], 1) for d, z in ((.100, .14), (.105, .48), (.060, .60), (.050, .70), (.030, .765))]
        door = face(ribbon(rows, 'interior', sharp=(1, 2)), (-1, 0, 0))
        wall = face(ribbon([np.array([[0, -.455, .14], [.72, -.455, .14]]), np.array([[0, -.415, .70], [.74, -.415, .70]]), np.array([[0, -.40, 1.20], [.62, -.40, 1.02]])], 'interior'), (0, 1, 0))
        ground = Mesh([[0, 1.0, .14], [.78, 1.0, .14], [.80, -.50, .14], [0, -.50, .14]], np.tile([0, 0, 1.0], (4, 1)), [[0, 2, 1], [0, 3, 2]], None, 'interior')
        # Below the horn rails, whose painted inner walls would shine through the glass of the other side
        u = np.linspace(.8, 8.6, 14)
        h, _, _, nt = b.top.frame(u, np.zeros(14))
        ns = b.side.frame(u, np.full(14, 3.0))[3]
        rail = face(ribbon([h - nt * .016 - ns * .070, h - (nt + ns) * .020, h - ns * .016 - nt * .055], 'interior'), (-1, 0, -.4))
        for m in (roof, door, wall, face(ground, (0, 0, 1)), rail):
            out += [m, m.mirrored()]
        return out

    def frit(self):
        """Black print along the edges of the panes, just under the glass."""
        q, b = self.q, self.b
        if q.lod:
            return []
        top, side = b.top, b.side
        on = lambda skin, uv: (lambda r: r[0] - r[3] * .0028)(skin.frame(uv[:, 0], uv[:, 1]))
        out = []
        base = b.foot_top[::-1]
        up = np.array([1, 0])
        out.append((ribbon([on(top, base - up * .06), on(top, base + up * .20)], 'interior'), (0, 0, 1)))
        c = resample(centred(S.HEADER), .05)
        h = top.locate(c, TOP, lambda p, n: n[:, 2] > .05)
        h[0, 1], h[-1, 1] = 5, 0
        out.append((ribbon([on(top, h - up * .22), on(top, h + up * .05)], 'interior'), (0, 0, 1)))
        u = np.linspace(base[0, 0], h[-1, 0], 14)
        e = np.zeros(14)
        out.append((ribbon([on(top, np.stack([u, e], 1)), on(top, np.stack([u, e + .42], 1))], 'interior'), (0, 0, 1)))
        belt = b.foot_side[::3]
        belt = belt[belt[:, 0] < side.locate([[S.WINDOW_TIP, .88]], SIDE, lambda p, n: n[:, 0] > .02)[0, 0]]
        rise = np.array([0, 1])
        out.append((ribbon([on(side, belt - rise * .10), on(side, belt + rise * .22)], 'interior'), (1, 0, 0)))
        u, e = np.linspace(.6, 8.0, 18), np.full(18, 3.0)
        out.append((ribbon([on(side, np.stack([u, e], 1)), on(side, np.stack([u, e - .36], 1))], 'interior'), (1, 0, 0)))
        uv = side.locate(resample(through(S.PILLAR, 20), .05), SIDE, lambda p, n: n[:, 0] > .02)
        # Gloss black, because it shows through the split between the panes
        out.append((ribbon([on(side, uv - up * .16), on(side, uv + up * .16)], 'paint_dark'), (1, 0, 0)))
        return [face(m, d) for m, d in out]


def face_out(m, ring):
    """Outside of a closed ring tube."""
    n = len(ring)
    k = len(m.p) // n
    c = np.repeat(ring, k, 0)
    return m if (m.n * (m.p - c)).sum() > 0 else m.flipped()
