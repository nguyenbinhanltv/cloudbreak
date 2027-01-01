"""What only the CAT LON has: falcon eyes, feathered lights, the tail plate, slats over the engine, twisted rims."""
import numpy as np
import shape as S
from fittings import Spokes
from kit import Kit
from solid import face, ribbon
from surf import TOP, smooth, unit


class Rims(Spokes):
    """Five pairs of blades that turn into the wind like the feathers of a wing tip."""

    def blades(self, w, R, h, hub):
        out = []
        axial = lambda t: hub + (h - .020 - hub) * (.12 * t + .88 * t ** 1.9) - .007 * np.sin(np.pi * t)
        for first, turn, half in ((-.10, .46, .0145), (.28, .40, .0085)):
            out += self.blade(lambda t: first + turn * t ** 1.5, lambda t: np.interp(t, [0, .3, .7, 1], [.0135, half * .78, half, half * 1.35]), axial,
                              lambda t: np.interp(t, [0, .4, 1], [.034, .024, .015]), .044, R - .009)
        return out


class Design(Kit):
    Rims = Rims

    def openings(self):
        d, f = self.ducts, self.front
        out = f.net('mouth', .060) + f.rail([(0, .246), (.25, .247), (.45, .256), (.585, .272)], .016, .0032, .030)
        out += d.duct('mouth', (0, -.09, 0), shrink=.03)[:1]
        out += d.duct('cheek', (-.10, -.16, .01), 'interior', 'grille', .10)
        out += d.bars('cheek', [(.10, .62), (.22, .52)], (-.5, -1, 0), .020, .0032, .020)
        out += d.duct('intake', (-.15, -.10, .0), 'interior', 'grille', .10)
        out += d.bars('intake', [(.07, .60), (.17, .52)], (-1, -.35, 0), .030, .0035, .034)
        out += d.duct('channel', (-.02, -.10, -.135), 'paint_dark', 'interior', .16)
        out += d.bars('channel', [(.20, .86), (.27, .79), (.34, .72)], (0, -.8, -.6), .030, .0035, .050)
        return out

    def lamps(self):
        f = self.front
        housing = f.lamp_body() + f.fins((.20, .27, .34, .48, .56, .64, .72))
        rings, lights = f.projectors(((.235, .0125), (.405, .0118)), side=-.15)
        lights += [f.line(.05, .95, .66, .40, .0042), f.line(.30, .62, -.76, -.40, .0026)]
        return housing + rings, lights

    # ---------------------------------------------------------------------------------------- over the engine
    def cover(self):
        """Slats in the shape of a folded tail fan over a dark well, with a painted spine down the middle."""
        h, q, drop = self.h, self.q, self.h.drop
        out = [h.cp['feather'].mesh({'*': None}, 'interior' if q.lod < 2 else 'carbon', offset=(-.050, -.042, -.006)[q.lod])]
        p = drop.p(*h.base_uv.T)
        edge = p[p[:, 1] < .2][::-1]
        side = lambda y: np.interp(y, edge[:, 1], edge[:, 0])
        front = lambda x: np.interp(x, np.array(S.COVER)[:, 0], np.array(S.COVER)[:, 1])
        n = q.pick(9, 6, 0)
        ends = np.linspace(-.255, -1.640, n + 1) if n else []
        for a, b in zip(ends[:-1], ends[1:]):
            te = lambda x: b - .62 * (np.sqrt(x * x + .0036) - .06)
            x1 = .3
            for _ in range(60):
                x1 = .5 * x1 + .5 * float(side(te(x1)))
            x = np.linspace(0, x1, q.pick(13, 6, 3))
            chord, rows = (a - b) * 1.38, []
            for g, d in ((1.0, -.042), (.70, -.030), (.40, -.0150), (.15, -.0050), (.02, -.0014), (.0, -.0040), (.01, -.0080), (.18, -.0200), (.45, -.0330)):
                y = np.minimum(te(x) + chord * g, front(x) + .010)
                uv = drop.locate(np.stack([np.minimum(x, side(y) + .004), y], 1), TOP, lambda p, n: n[:, 2] > .02)
                uv[0, 1] = drop.nv - 1
                pt, _, _, nn = drop.frame(uv[:, 0], uv[:, 1])
                pt[0, 0] = 0
                nn[0, 0] = 0
                rows.append(pt + unit(nn) * d)
            rows = rows if q.lod == 0 else [rows[i] for i in (0, 2, 4, 6)]
            out.append(face(ribbon(rows, 'carbon', sharp=(4, 6) if q.lod == 0 else (2,)), (0, 0, 1)))
        return out

    # ---------------------------------------------------------------------------------------- the tail plate
    def wing(self):
        return self.plate(self.on_deck(S.DECK, .745), lambda k: .0045 + .020 * smooth(.55, 1, k) ** 2, .013), S.HINGE

    def extras(self):
        """Dark well below the plate."""
        return [self.well(self.on_deck(S.DECK, .745))]

    # ---------------------------------------------------------------------------------------- the end of the body
    FEATHERS = 5

    def tail(self):
        r, q = self.rear, self.q
        band = [r.row(.004, .002, .004), r.row(.020, .030, .010), r.row(.165, .046, .016), r.row(.176, .020, .006)]
        lip = [r.row(.176, .020, .006), r.row(.182, .004, .003), r.row(.194, .002, .003), r.row(.202, .016, .006), r.row(.204, .060, .008)]
        mesh = [r.row(.204, .058, .022), r.row(.204, .080, .026, .5), r.row(.204, .095, .030, 1.)]
        body = [r.face_of(band, 'paint_dark', (1, 2)), r.face_of(lip, 'carbon', (1, 3) if q.lod == 0 else ()), r.face_of(mesh, 'grille'), r.cheek(band, 'paint_dark'), r.cheek(lip), r.cheek(mesh)]
        body += r.floor_ramp() + r.strakes(q.pick((.16, .34, .52), (.16, .34, .52), (.52,)), .22)
        # Feathers: each longer than the one below, fanned from the middle to the corner
        tail, brake = [], []
        n = q.pick(self.FEATHERS, self.FEATHERS, 3)
        for k in range(n):
            f = k / (n - 1)
            x0, x1 = .300 + .050 * f, self.rear.xc - .030 - .175 * f
            z0 = float(r.top(x0)) - .058 - .088 * f
            z1 = float(r.top(x1)) - .034 - .100 * f
            path = [(x0, z0), (x0 + (x1 - x0) * .5, (z0 + z1) / 2 - .010), (x1, z1 + .006)]
            tail.append(r.stroke(path, .0052 - .0010 * f, .030 + .010 * f, ends=(.25, .5)))
            if k < n - 1 and q.lod < 2:
                low = [(a, b - .0105) for a, b in path]
                brake.append(r.stroke(low, .0036, .034 + .010 * f, 'brakelight', ends=(.4, .6)))
        if q.lod == 2:
            brake.append(r.stroke([(.30, .76), (.70, .745)], .014, .030, 'brakelight'))
        brake.append(r.stroke([(0, float(r.top(0)) - .030), (.10, float(r.top(.1)) - .030), (.190, float(r.top(.19)) - .031)], .0042, .028, 'brakelight', ends=(1, .5)))
        return body, tail, brake

    PAIR = ((-.046, 0), (.046, 0))

    def exhaust(self):
        r = self.rear
        pipe = r.pipes(self.PAIR if self.q.lod < 2 else ((0, 0),), .0385)
        return pipe, r.collars(self.PAIR, .0385)
