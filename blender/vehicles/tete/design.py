"""What only the TE TE has: round eyes, a back of scales that stand up row by row, lights like scales, petals for spokes."""
import numpy as np
import shape as S
from body import top_on
from fittings import UP, Spokes
from kit import Kit
from solid import face, ribbon
from surf import TOP, Edge, smooth, unit


class Rims(Spokes):
    """Ten petals, each a scale with a keel."""

    def blades(self, w, R, h, hub):
        out = []
        axial = lambda t: hub + (h - .018 - hub) * (.20 * t + .80 * t ** 1.5) - .003 * np.sin(np.pi * t)
        for k in (-.5, .5):
            out += self.blade(lambda t: 2 * np.pi / 10 * k + .10 * t, lambda t: np.interp(t, [0, .25, .55, .78, .92, 1], [.0100, .0130, .0260, .0350, .0300, .0180]) * R / .272, axial,
                              lambda t: np.interp(t, [0, .5, 1], [.028, .018, .010]), .044, R - .008, 10)
        return out


class Design(Kit):
    Rims = Rims

    def openings(self):
        d, f = self.ducts, self.front
        out = f.net('mouth', .060) + d.duct('mouth', (0, -.09, 0), shrink=.03)[:1]
        out += f.rail([(0, .258), (.22, .258), (.40, .264), (.500, .276)], .018, .0036, .026)
        out += d.duct('cheek', (-.10, -.16, .01), 'interior', 'grille', .10) + d.bars('cheek', [(.06, .66), (.16, .56)], (-.4, -1, 0), .020, .0034, .022)
        out += d.duct('intake', (-.15, -.10, 0), 'interior', 'grille', .10) + d.bars('intake', [(.10, .62), (.19, .54)], (-1, -.35, 0), .032, .0040, .030)
        return out

    def lamps(self):
        f = self.front
        housing = f.lamp_body() + f.fins((.52, .59, .66, .73, .80))
        rings, lights = f.projectors(((.240, .0200), (.440, .0185)), side=-.05, deep=.022)
        lights += [f.line(.06, .96, .74, .30, .0042), f.line(.06, .58, -.80, -.72, .0030)]
        return housing + rings, lights

    # ---------------------------------------------------------------------------------------- the scales
    def _scale(self, x0, y0, wide, long, rise):
        """One scale on the canopy, right of the middle or on it: pointed like a shield, with a keel, lifted towards its tip."""
        q, drop = self.q, self.h.drop
        n, m = q.pick(9, 5, 3), q.pick(7, 4, 2)
        t = np.linspace(0, 1, n)
        # Half width along the scale: straight sides, then an arch to a blunt tip
        half = wide * np.minimum(.92 + .08 * smooth(0, .3, t), np.sqrt(np.clip(1 - np.clip((t - .42) / .585, 0, 1) ** 2.4, 0, 1)) + .0)
        u = np.linspace(-1, 1, m)
        x = x0 + half[:, None] * u
        y = np.repeat((y0 - long * t)[:, None], m, 1)
        flat = np.stack([np.abs(x).ravel(), y.ravel()], 1)
        uv = drop.locate(flat, TOP, lambda p, n: n[:, 2] > .01)
        p, _, _, nn = drop.frame(*uv.T)
        side = np.where(x.ravel() < 0, -1, 1)
        p = np.stack([p[:, 0] * side, p[:, 1], p[:, 2]], 1).reshape(n, m, 3)
        nn = np.stack([nn[:, 0] * side, nn[:, 1], nn[:, 2]], 1).reshape(n, m, 3)
        lift = (-.006 + rise * t)[:, None] + .0055 * (1 - np.abs(u)) * smooth(.0, .5, t)[:, None] - .003 * np.abs(u) ** 4
        top = p + nn * lift[..., None]
        out = [face(ribbon([top[:, j] for j in range(m)], 'paint_dark'), UP)]
        # The underside, seen from behind once the row stands up
        pick = range(m) if q.lod else range(0, m, 2)
        out.append(face(ribbon([(top - nn * .0045)[:, j] for j in pick], 'carbon'), (0, 0, -1)))
        if q.lod < 2:
            # Rim all round the free edge, bent under
            edge = np.vstack([top[:, 0], top[-1, 1:-1], top[::-1, -1]])
            en = np.vstack([nn[:, 0], nn[-1, 1:-1], nn[::-1, -1]])
            c = top.mean((0, 1))
            out.append(face(ribbon([edge, edge - en * .0045 + unit(edge - c) * .0004, edge - en * .0070 - unit(edge - c) * .006], 'metal', sharp=(0,)), (0, -1, .1)))
        return out

    def _row(self, k):
        """A row across the back, whole: odd rows have a scale on the middle, even ones a gap there."""
        q, y0 = self.q, S.ROWS[k]
        long = min(S.PITCH * 1.62, y0 - S.LAST)          # the canopy runs out in a point, no scale may reach into it
        p = self.h.drop.p(*self.h.base_uv.T)
        side = lambda y: float(np.interp(y, p[::-1, 1], p[::-1, 0]))
        reach = side(y0 - long * .55) - .004
        count = (7, 8, 7, 6, 5, 4)[k]
        wide = reach / (count / 2)
        at = (np.arange(count) - (count - 1) / 2) * wide
        out = []
        for x in at:
            # At the border a scale keeps inside the setting; those further out start a little lower on the back.
            out += self._scale(x, y0 - .10 * (x / max(reach, .1)) ** 2, wide * .545, long * (1 - .10 * (abs(x) / reach) ** 2), .0150)
        return out

    def _hinge(self, k):
        y = S.ROWS[k]
        return np.array([0, y, float(self.h.drop.p(*self.h.drop.locate([[0.001, y]], TOP, top_on).T)[0, 2]) - .004])

    def cover(self):
        """What the scales lie on."""
        q = self.q
        return [self.h.cp['feather'].mesh({'*': Edge(.0016, .0020, .008, 1) if q.gaps else None, 'v1': None, 'base': None}, 'carbon', offset=-.004)]

    def moving(self):
        return {f'=Scale{k + 1}': ([m.moved(-self._hinge(k)) for m in self._row(k)], tuple(self._hinge(k))) for k in range(5)}

    def wing(self):
        return [m.moved(-self._hinge(5)) for m in self._row(5)], tuple(self._hinge(5))

    def tail(self):
        r, q = self.rear, self.q
        band = [r.row(.004, .002, .004), r.row(.018, .032, .010), r.row(.158, .046, .016), r.row(.168, .018, .006)]
        lip = [r.row(.168, .018, .006), r.row(.176, .002, .003), r.row(.206, -.002, .003), r.row(.216, .012, .006), r.row(.219, .060, .010)]
        mesh = [r.row(.219, .058, .022), r.row(.219, .080, .026, .5), r.row(.219, .095, .030, 1.)]
        body = [r.face_of(band, 'paint_dark', (1, 2)), r.face_of(lip, 'paint', (1, 2, 3) if q.lod == 0 else (1,)), r.face_of(mesh, 'grille'), r.cheek(band, 'paint_dark'), r.cheek(lip), r.cheek(mesh)]
        body += r.floor_ramp() + r.strakes(q.pick((.20, .36, .52), (.20, .52), (.52,)), .21)
        # Scales of light: arches that overlap, smaller towards the middle; under braking their keels light up
        tail, brake = [], []
        x, count = r.xc - .116, q.pick(5, 5, 3)
        for k in range(count):
            w = (.074 - .006 * k) * (1 if q.lod < 2 else 1.5)
            top, low = float(r.top(x)) - .034, float(r.top(x)) - .034 - .104 + .010 * k
            mid = (top + low) / 2
            tail.append(r.stroke([(x - w * .96, top), (x - w * .90, mid + .004), (x - w * .48, low + .012), (x, low), (x + w * .48, low + .012), (x + w * .90, mid + .004), (x + w * .96, top)], .0046, .030 + .0015 * k, ends=(.5, .5), n=26))
            brake.append(r.stroke([(x, top - .010), (x, low + .024)], .0060, .036, 'brakelight', ends=(.9, .2)))
            x -= w * 1.72
        z = lambda x, d: float(r.top(x)) - d
        brake.append(r.stroke([(0, z(0, .040)), (.10, z(.1, .040))], .0042, .030, 'brakelight', ends=(1, .5)))
        return body, tail, brake

    def exhaust(self):
        r = self.rear
        return r.pipes(((0, 0),), .0470), r.collars(((0, 0),), .0470)
