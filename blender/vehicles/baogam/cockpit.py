"""What shows through the glass: the seats of the shared toolkit, an own dash, dark linings and a roll cage under the rear window."""
import numpy as np
import shape as S
from interior import Interior, face_out
from panels import on
from solid import face, fill, plate, ribbon, rot, tube
from surf import Mesh, grid_mesh, resample, rounded, smooth, through, unit

BACK = -.315        # everything sits this much further back than in the SAO LA


class Cockpit(Interior):
    def build(self):
        q, b = self.q, self.b
        if q.lod:
            return []
        out = [self.seat(x).moved((0, BACK, -.004)) for x in (-.335, .335)]
        # Dash: a flat wing with a binnacle over it
        x = np.linspace(-.700, .700, 25)
        s = np.abs(x) / .700
        hood = .034 * np.exp(-((x + .335) / .15) ** 4)
        bow = -.12 * s ** 2
        prof = [(.660, .735, 0), (.560, .782, .2), (.400, .800, .8), (.310, .798, 1), (.268, .776, 1), (.272, .738, .5), (.318, .660, 0), (.330, .560, 0), (.390, .440, 0), (.480, .200, 0)]
        rows = [np.stack([x, y + bow * (1.5 if i < 2 else 1), z + hood * h - .014 * s ** 2], 1) for i, (y, z, h) in enumerate(prof)]
        out.append(face(ribbon(rows, 'interior', sharp=(4,)), (0, -.5, 1)))
        # Tunnel, high as in every car with the engine in front, with a short lever
        y = np.linspace(.36, -.66, 7)
        z = np.array([.56, .52, .49, .475, .47, .48, .49])
        rows = [np.stack([np.full(7, a), y, z * k + .13 * (1 - k)], 1) for a, k in ((-.115, 0), (-.105, .93), (-.085, 1), (.085, 1), (.105, .93), (.115, 0))]
        out.append(face(ribbon(rows, 'interior', sharp=(1, 4)), (0, 0, 1)))
        out.append(tube([[0, .06, .48], [0, .045, .575]], .007, 'metal', 8))
        out.append(tube([[0, .047, .562], [0, .040, .605]], [.017, .021], 'caliper', 12))
        # Steering wheel, left-hand drive
        th = np.linspace(0, 2 * np.pi, 33)
        flat = np.maximum(np.sin(th), -.84)
        ring = np.stack([.170 * np.cos(th), 0 * th, .166 * flat], 1)
        r = .0145
        k = np.linspace(0, 2 * np.pi, 8, endpoint=False)
        rad = unit(ring * [1, 0, 1])
        g = ring[:, None] + r * np.cos(k)[None, :, None] * rad[:, None] + r * np.sin(k)[None, :, None] * np.array([0, 1.0, 0])
        m = [face_out(grid_mesh(g, 'interior', closed_v=True), ring), plate(rounded([[-.046, -.046], [.046, -.046], [.046, .046], [-.046, .046]], .040, .01), .030, 'interior', .004, ((0, -.004, 0), (1, 0, 0), (0, 0, 1)))]
        for a0 in (180, 0, 270):
            c, s1 = np.cos(np.radians(a0)), np.sin(np.radians(a0))
            w, reach = .015, .165 if a0 != 270 else .136
            arm = np.array([[c * .038 - s1 * w, s1 * .038 + c * w], [c * .038 + s1 * w, s1 * .038 - c * w], [c * reach + s1 * w * .8, s1 * reach - c * w * .8], [c * reach - s1 * w * .8, s1 * reach + c * w * .8]])
            m.append(plate(arm, .008, 'metal', .002, ((0, -.002, 0), (1, 0, 0), (0, 0, 1))))
        at = np.array([-.335, .080, .705])
        out += [part.moved(at, rot('x', -22)) for part in m]
        out.append(tube([at, at + [0, .22, -.06]], .026, 'interior', 10))
        for cx, w, h, cy, cz, tilt in ((-.335, .115, .040, .280, .775, -14), (.03, .085, .050, .262, .742, -16)):
            line = rounded([[-w, -h], [w, -h], [w, h], [-w, h]], .016, .02)
            out.append(plate(line, .010, 'glass', .002, ((0, 0, 0), (1, 0, 0), (0, 0, 1))).moved((cx, cy, cz), rot('x', tilt)))
        out += self.linings()
        return out

    def linings(self):
        b = self.b
        out = []
        # Inner side of the roof and the pillars
        for m in [b.inner[n].mesh({'*': None}, 'interior', offset=-.014).flipped() for n in ('roof', 'visor')] + self.frit():
            out += [m, m.mirrored()]
        # The tub: from the foot of the glass down to the floor, once round the cabin
        p = resample(b.foot, .055)
        t = unit(np.gradient(p, axis=0) * [1, 1, 0])
        inn = np.stack([t[:, 1], -t[:, 0], 0 * t[:, 0]], 1)
        inn[0], inn[-1] = (0, -1, 0), (0, 1, 0)
        inn *= np.where((inn * (np.array([0, -.45, 0]) - p)).sum(1) > 0, 1, -1)[:, None]
        low = lambda d, z: np.stack([np.maximum(p[:, 0] + inn[:, 0] * d, 0), p[:, 1] + inn[:, 1] * d, z], 1)
        rows = [low(-.012, p[:, 2] - .004), low(.022, p[:, 2] - .018), low(.040, p[:, 2] - .070), low(.045, np.full(len(p), .50)), low(.030, np.full(len(p), .14))]
        c = np.array([0, -.45, .5])
        m = ribbon(rows, 'interior', sharp=(1,))
        m = m if ((c - m.p) * m.n).sum() > 0 else m.flipped()
        out += [m, m.mirrored()]
        # Floor, bulkhead and the shelf below the rear window
        flat = [([0, .75, .14], [.80, .75, .14]), ([0, -.70, .14], [.80, -.70, .14]), ([0, -.735, .760], [.76, -.735, .760]), ([0, -1.72, .800], [.70, -1.72, .800])]
        m = ribbon([np.array(r, float) for r in flat], 'interior', sharp=(1, 2))
        m = face(m, (0, .2, 1))
        out += [m, m.mirrored()]
        return out

    def frit(self):
        """Black print along the edges of the panes, just under the glass: it hides the bare edge of the linings."""
        cab = self.b.cab
        on = lambda uv: (lambda r: r[0] - r[3] * .0030)(cab.frame(*np.clip(uv, 0, [cab.nu - 1, cab.nv - 1]).T))
        out = []
        for uv, closed in self.b.panes.values():
            uv = uv[np.unique(np.r_[np.arange(0, len(uv), 2), len(uv) - 1])]
            if closed:
                uv = np.vstack([uv, uv[:1]])
            p, pu, pv, n = cab.frame(*uv.T)
            t = unit(np.gradient(p, axis=0))
            if closed:
                t[0] = t[-1] = unit(p[1] - p[-2])
            s = np.cross(n, t)
            j = np.stack([pu, pv], 2)
            step = lambda d: uv + np.stack([np.linalg.lstsq(a, d * x, rcond=None)[0] for a, x in zip(j, s)])
            m = ribbon([on(step(.022)), on(step(-.022))], 'interior')
            out.append(m if (m.n * m.p).sum() > 0 else m.flipped())
        return out

    def cage(self):
        """A roll hoop with two stays: the only colour in the cabin, seen through the rear window."""
        if self.q.lod:
            return []
        hoop = through([[.560, -.655, .60], [.560, -.655, .84], [.535, -.650, 1.00], [.470, -.640, 1.098], [.340, -.632, 1.152], [.0, -.628, 1.172]], 26)
        stay = np.array([[.400, -.640, 1.128], [.430, -1.360, .815]])
        bar = np.array([[.0, -.985, .985], [.414, -.985, .985]])
        plinth = tube([stay[1], stay[1] + [0, -.012, -.02]], .034, 'interior', 12)
        return [tube(hoop, .0195, 'caliper', 12, caps=(True, False)), tube(stay, .0175, 'caliper', 10), tube(bar * [1, 1, 1] + [0, 0, -.012], .013, 'caliper', 10, caps=(False, True)), plinth]

    def seals(self):
        """Slim rubber line where glass meets paint; it runs out where the rear pillar flows into the shoulder."""
        b, q = self.b, self.q
        if q.lod:
            return []
        out = []
        fine = b.foot
        reach = np.interp(np.linspace(0, 1, len(fine)), np.linspace(0, 1, len(b.reach)), b.reach)
        closed = reach < .10
        edge = np.nonzero(np.diff(closed.astype(int)))[0]
        runs = [(0, edge[0]), (edge[-1] + 1, len(fine) - 1)] if len(edge) else [(0, len(fine) - 1)]
        for i, j in runs:
            line = resample(fine[i:j + 1], .045)
            uv = b.skin.nearest(line)
            p, _, _, n = b.skin.frame(uv[:, 0], uv[:, 1])
            p[:, 0] = np.where(line[:, 0] == 0, 0, p[:, 0])
            t = unit(np.gradient(p, axis=0))
            s = np.cross(n, t)
            k = np.arange(len(p)) / 5
            r = .0042 * np.clip(np.minimum(k if i else k + 1, k[::-1] if not i else k[::-1] + 1), .05, 1)[:, None]
            rows = [p + s * r - n * .002, p + s * r * .8 + n * r * .55, p + n * r * .95, p - s * r * .8 + n * r * .55, p - s * r - n * .002]
            out.append(face(ribbon(rows, 'rubber'), (0, 0, 1)))
        return out

    def wipers(self):
        """Two flat blades parked at the foot of the windscreen; not mirrored."""
        b, q = self.b, self.q
        if q.lod:
            return []
        out = []
        u0 = b.screen_foot
        for a, c, up0, up1 in ((-.52, .08, .16, .26), (.02, .56, .16, .26)):
            x = np.linspace(a, c, 14)
            foot = lambda x: np.interp(np.abs(x), b.cab.p(u0[:, 0], u0[:, 1])[:, 0], u0[:, 0])
            v = np.interp(np.abs(x), (lambda p: p[::-1, 0])(b.cab.p(np.full(60, .9), np.linspace(S.RAIL_ROW, b.cab.nv - 1, 60))), np.linspace(S.RAIL_ROW, b.cab.nv - 1, 60)[::-1])
            uv = np.stack([foot(x) + np.linspace(up0, up1, 14), v], 1)
            p, _, _, n = b.cab.frame(uv[:, 0], uv[:, 1])
            sg = np.sign(x)
            p[:, 0], n[:, 0] = np.abs(p[:, 0]) * sg, n[:, 0] * sg
            t = unit(np.gradient(p, axis=0))
            s = np.cross(n, t)
            w = np.linspace(1.3, .8, 14)[:, None]
            rows = [p + s * .0065 * w + n * .001, p + s * .004 * w + n * .013, p - s * .004 * w + n * .013, p - s * .0065 * w + n * .001]
            out.append(face(ribbon(rows, 'paint_dark', sharp=(1, 2)), (0, .5, 1)))
        return out
