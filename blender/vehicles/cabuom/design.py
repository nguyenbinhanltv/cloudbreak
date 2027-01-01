"""What only the CA BUOM has: slits for eyes, gills, the spine with its sail, crescents at the tail, wheels like turbines."""
import numpy as np
import shape as S
from body import top_on
from fittings import UP, Spokes, outward
from kit import Kit
from solid import face, ribbon, sweep
from surf import TOP, Edge, smooth, unit


class Rims(Spokes):
    """Covered for the air: a broad smooth ring that fifteen curved fins draw inwards."""

    def blades(self, w, R, h, hub):
        out = []
        axial = lambda t: hub + (h - .0165 - hub) * (.30 * t + .70 * t ** 1.4) + .004 * np.sin(np.pi * t)
        for k in range(3):
            out += self.blade(lambda t: 2 * np.pi / 15 * (k - 1) + .62 * t ** 1.2, lambda t: np.interp(t, [0, .35, .62, .80, 1], [.0075, .0095, .0150, .0310, .0540]) * R / .272, axial,
                              lambda t: np.interp(t, [0, .5, 1], [.024, .016, .008]), .044, R - .007, 11, False)
        return out


class Design(Kit):
    Rims = Rims

    def openings(self):
        d, f = self.ducts, self.front
        out = f.net('mouth', .050) + d.duct('mouth', (0, -.08, 0), shrink=.03)[:1]
        out += d.duct('nostril', (-.08, -.14, .01), 'interior', 'grille', .10) + d.bars('nostril', [(.16, .80), (.24, .70)], (-.3, -1, 0), .018, .0030, .020)
        out += d.duct('scoop', (-.10, -.13, 0), 'interior', 'grille', .10)
        for k in '123':
            out += d.duct('gill' + k, (-.005, .03, -.045), 'paint_dark', 'interior', .05)
        return out

    def lamps(self):
        f = self.front
        housing = f.lamp_body() + f.fins((.30, .36, .42, .48, .54, .60, .66))
        rings, lights = f.projectors(((.175, .0100), (.245, .0092)), side=-.05, deep=.018)
        lights += [f.line(.06, .96, -.62, -.30, .0040), f.line(.30, .70, .62, .40, .0024)]
        return housing + rings, lights

    # ---------------------------------------------------------------------------------------- the spine and its sail
    def _ridge(self, y):
        """Highest line of the car at y: canopy, and behind it the deck."""
        drop, sh = self.h.drop, self.h.shell_skin
        y = np.asarray(y, float)
        on = lambda skin, v: skin.p(*np.stack([skin.locate(np.stack([0 * v, v], 1), TOP, top_on)[:, 0], np.full(len(v), skin.nv - 1.)]))[:, 2]
        z = on(sh, y)
        k = y > -2.02
        z[k] = np.maximum(z[k], on(drop, y[k]))
        return z

    def cover(self):
        """Painted back with a window on either side of the spine."""
        h, q = self.h, self.q
        out = [h.cp['feather'].mesh({'*': Edge(.0016, .0020, .008, 1) if q.gaps else None, 'v1': None, 'base': None}, 'paint')]
        y = np.linspace(-.700, -2.380, q.pick(60, 22, 8))
        z = self._ridge(y)
        high = .004 + .016 * smooth(-.70, -1.0, y) * (1 - smooth(-2.15, -2.38, y))
        half = .0165 + .0085 * smooth(-.70, -1.3, y) - .006 * smooth(-1.9, -2.38, y)
        slot = .0052 * (smooth(-.745, -.775, y) * (1 - smooth(-2.00, -2.03, y)))
        p = lambda x, dz: np.stack([x, y, z + dz], 1)
        rows = [p(half * 1.9, -.006 + 0 * y), p(half * 1.25, high * .45), p(half, high * .92), p(half * .62, high), p(slot + .0016, high), p(slot, high - .002), p(slot * .9, high - .030)]
        rows = rows if q.lod == 0 else [rows[i] for i in (0, 2, 4, 6)]
        rows[-1][:, 0] *= slot > 1e-6
        rows[-2 if q.lod == 0 else -1][:, 0] *= slot > 1e-6
        out.append(face(ribbon(rows, 'carbon', sharp=(1, 4, 5) if q.lod == 0 else (1,)), UP))
        return out

    def moving(self):
        """The sail, lowered: its upper edge lies just in the slot."""
        q = self.q
        y0, y1, high = S.SAIL['front'], S.SAIL['back'], S.SAIL['high']
        t = np.linspace(0, 1, q.pick(34, 12, 6))
        y = y0 + (y1 - y0) * t
        edge = self._ridge(y) + .017
        # Seen from the side: a quick rise, highest at a third, scallops between the rays, falling to a cut-off end
        tall = high * smooth(-.03, .30, t) ** .8 * (1 - .60 * smooth(.30, 1.05, t))
        scallop = .006 * np.abs(np.sin(np.pi * 7 * t)) * (q.lod == 0)
        top = edge - .002 - (high - tall)
        depth = tall + .020
        w = .0036 * (1 - .5 * t)
        rows = []
        for f, k in ((1, 0), (.93, .8), (.5, 1), (.1, .85), (0, .2), (.1, -.85), (.5, -1), (.93, -.8)):
            rows.append(np.stack([w * k, y, top - scallop * (1 - f) - depth * f - .002], 1))
        blade = outward(sweep(np.stack(rows, 1), 'paint_dark', sharp=(1, 3, 5, 7) if q.lod == 0 else (), caps=(True, True)), (0, y.mean(), float((top - depth / 2).mean())))
        parts = [blade]
        if q.lod == 0:
            # Rays: thin ribs on both sides
            for k in range(1, 9):
                f = k / 9
                i = np.argmin(np.abs(t - f))
                a, b = np.array([0, y[i], top[i] - .006]), np.array([0, y[i] + .05, top[i] - depth[i]])
                for s in (-1, 1):
                    line = np.stack([a, b]) + [s * (w[i] + .0006), 0, 0]
                    parts.append(face(ribbon([line + [0, -.0026, 0], line + [s * .0018, 0, 0], line + [0, .0026, 0]], 'paint'), (s, 0, 0)))
        at = (0., y0, float(edge[0]))
        return {'=Sail': ([m.moved(-np.array(at)) for m in parts], at)}

    def wing(self):
        """A narrow flap at the very end, between the crescents."""
        edge = [[.0, -2.330], [.15, -2.329], [.30, -2.324], [.42, -2.316], [.490, -2.312]]
        return self.plate(self.on_deck(edge, .500), lambda k: .0035 + .012 * smooth(.2, 1, k) ** 1.5, .010), S.HINGE

    def tail(self):
        r, q = self.rear, self.q
        band = [r.row(.004, .002, .004), r.row(.014, .020, .008), r.row(.214, .040, .012), r.row(.222, .012, .005)]
        lip = [r.row(.222, .012, .005), r.row(.228, .000, .003), r.row(.246, -.002, .003), r.row(.254, .010, .005), r.row(.257, .050, .008)]
        mesh = [r.row(.257, .048, .018), r.row(.257, .066, .022, .5), r.row(.257, .080, .026, 1.)]
        body = [r.face_of(band, 'paint_dark', (1, 2)), r.face_of(lip, 'paint', (1, 2, 3) if q.lod == 0 else (1,)), r.face_of(mesh, 'grille'), r.cheek(band, 'paint_dark'), r.cheek(lip, 'paint_dark'), r.cheek(mesh)]
        body += r.floor_ramp() + r.strakes(q.pick((.12, .29, .46), (.12, .46), (.46,)), .17)
        # The crescent of the tail fin: thick in the middle, pointed at both ends, open to the outside
        zc, xc = float(r.top(.52)) - .116, r.xc - .058
        arc = lambda rad, a0, a1, x0, n=9: [(x0 - rad * np.cos(a), zc + rad * 1.18 * np.sin(a)) for a in np.linspace(a0, a1, n)]
        tail = [r.stroke(arc(.094, 1.05, -1.05, xc + .040), .0105, .020, ends=(.06, .06), depth=.010, n=34)]
        tail += [r.stroke(arc(.070, .95, -.95, xc + .040), .0028, .024, ends=(.1, .1), depth=.005, n=26)]
        brake = [r.stroke(arc(.117, .88, -.88, xc + .040), .0042, .024, 'brakelight', ends=(.1, .1), depth=.006, n=28)]
        z = lambda x, d: float(r.top(x)) - d
        brake.append(r.stroke([(0, z(0, .052)), (.16, z(.16, .052)), (.330, z(.33, .054))], .0046, .028, 'brakelight', ends=(1, .3)))
        tail.append(r.stroke([(0, z(0, .070)), (.16, z(.16, .070)), (.350, z(.35, .072))], .0020, .028, ends=(1, .3)))
        return body, tail, brake

    def exhaust(self):
        r = self.rear
        three = ((-.072, 0), (0, 0), (.072, 0)) if self.q.lod < 2 else ((0, 0),)
        return r.pipes(three, .0280), r.collars(three, .0280)
