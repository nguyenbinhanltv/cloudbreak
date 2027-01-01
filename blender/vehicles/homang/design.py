"""What only the HO MANG CHUA has: eyes with a slit, fangs of light, cheeks that spread, ribs over the rear window, chevrons at the tail."""
import numpy as np
import shape as S
from fittings import Spokes
from kit import Kit
from surf import smooth


class Rims(Spokes):
    """Five broad spokes that split into two fangs."""

    def blades(self, w, R, h, hub):
        out = []
        axial = lambda t: hub + (h - .019 - hub) * (.25 * t + .75 * t ** 1.6) - .004 * np.sin(np.pi * t)
        for s in (-1, 1):
            out += self.blade(lambda t: s * (.060 + .245 * smooth(.20, 1, t) ** 1.25), lambda t: np.interp(t, [0, .25, .6, 1], [.0150, .0135, .0105, .0150]), axial,
                              lambda t: np.interp(t, [0, .4, 1], [.036, .028, .016]), .042, R - .009)
        # A thin tongue between the two
        out += self.blade(lambda t: 0 * t, lambda t: np.interp(t, [0, .5, 1], [.0060, .0042, .0052]), lambda t: axial(.34 + .66 * t) - .006, lambda t: 0 * t + .010, .042 + (R - .051) * .34, R - .010, 6, False)
        return out


class Design(Kit):
    Rims = Rims

    def openings(self):
        d, f = self.ducts, self.front
        out = f.net('mouth', .060) + d.duct('mouth', (0, -.09, 0), shrink=.03)[:1]
        out += f.rail([(0, .262), (.25, .262), (.45, .268), (.575, .280)], .016, .0032, .030)
        out += d.duct('fang', (-.08, -.10, .01), 'interior', 'interior', .10)
        out += d.duct('vent', (-.01, .06, -.10), 'paint_dark', 'interior', .12)
        out += d.bars('vent', [(.10, .72), (.17, .66), (.24, .60), (.31, .54)], (0, -.75, -.65), .022, .0028, .018)
        out += d.duct('gill', (-.10, .03, 0), 'carbon', 'grille', .10) + d.duct('jowl', (-.13, -.04, 0), 'carbon', 'grille', .10)
        return out

    def lamps(self):
        f = self.front
        housing = f.lamp_body() + f.fins((.16, .22, .46, .53, .60, .67))
        rings, lights = f.projectors(((.345, .0165),), side=-.08)
        # The slit of the eye, a brow above it, and the fang that runs down beside the mouth
        lights += [f.line(.245, .445, -.02, .02, .0022, deep=.010), f.line(.05, .95, .70, .44, .0046), f.line(.05, .50, -.80, -.70, .0026)]
        lights.append(f.glow([(.690, .446), (.750, .420), (.768, .335), (.745, .222)], .0048, .016))
        return housing + rings, lights

    def cover(self):
        """Rear window under five ribs."""
        h, q = self.h, self.q
        out = [h.cp['feather'].mesh({'*': None}, 'glass' if q.lod < 2 else 'paint_dark', offset=(-.008, -.008, -.004)[q.lod])]
        if q.lod < 2:
            out.append(h.cp['feather'].mesh({'*': None}, 'interior', offset=-.060))
        half = lambda y: float(np.interp(y, [-1.95, -1.75, -1.45, -1.15, -.95], [.08, .20, .355, .470, .53]))
        out += self.ribs([(y, .30) for y in np.linspace(-1.060, -1.800, q.pick(6, 5, 0))], half, .030, .0060, .004)
        return out

    def wing(self):
        return self.plate(self.on_deck(S.DECK, .770), lambda k: .0035 + .030 * smooth(.1, 1, k) ** 1.5, .016), S.HINGE

    def extras(self):
        return [self.well(self.on_deck(S.DECK, .770))]

    def moving(self):
        return {'Cheek': self.flap('gill', 'paint_dark'), 'Jowl': self.flap('jowl', 'paint_dark')}

    def tail(self):
        r, q = self.rear, self.q
        band = [r.row(.004, .002, .004), r.row(.018, .034, .010), r.row(.170, .050, .016), r.row(.182, .018, .006)]
        lip = [r.row(.182, .018, .006), r.row(.190, .001, .003), r.row(.230, -.004, .003), r.row(.240, .012, .006), r.row(.243, .060, .010)]
        mesh = [r.row(.243, .058, .022), r.row(.243, .080, .026, .5), r.row(.243, .095, .030, 1.)]
        body = [r.face_of(band, 'paint_dark', (1, 2)), r.face_of(lip, 'paint', (1, 2, 3) if q.lod == 0 else (1,)), r.face_of(mesh, 'grille'), r.cheek(band, 'paint_dark'), r.cheek(lip), r.cheek(mesh)]
        body += r.floor_ramp() + r.strakes(q.pick((.10, .24, .38), (.10, .38), (.38,)), .20)
        z = lambda x, d: float(r.top(x)) - d
        # One line from corner to corner that dips in the middle like the mark on the hood of the snake, and hooks down at its ends
        tail = [r.stroke([(0, z(0, .098)), (.12, z(.12, .084)), (.34, z(.34, .050)), (.62, z(.62, .040)), (self.rear.xc - .060, z(.80, .052)), (self.rear.xc - .032, z(.85, .110)), (self.rear.xc - .060, z(.85, .158))], .0058, .030, ends=(1, .3), n=46)]
        brake = []
        for k in range(q.pick(5, 4, 2)):
            x = .430 + .066 * k * (1 if q.lod < 2 else 2.2)
            m = .104 + .004 * k
            tail_ = [(x, z(x, m - .034)), (x + .034, z(x, m)), (x, z(x, m + .034))]
            brake += [r.stroke(tail_[:2], .0062, .036, 'brakelight', ends=(.7, 1)), r.stroke(tail_[1:], .0062, .036, 'brakelight', ends=(1, .7))]
        if q.lod < 2:
            tail += [r.stroke([(.24, z(.24, .100)), (.395, z(.39, .100))], .0026, .040, ends=(.2, 1))]
        brake.append(r.stroke([(0, z(0, .060)), (.10, z(.1, .048))], .0045, .030, 'brakelight', ends=(1, .5)))
        return body, tail, brake

    def exhaust(self):
        r = self.rear
        return r.pipes(((0, 0),), .0420, 1.55), r.collars(((0, 0),), .0420, 1.55)
