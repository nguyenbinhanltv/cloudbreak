"""Puts a kit car together. A car gives its `shape` and a `Design` that fills in what is its own."""
import numpy as np
import shape as S
from body import top_on
from fittings import UP, Cabin, Ducts, Front, Rear, Spokes, spar
from hull import Level
from shell import Shell
from solid import face, ribbon
from surf import TOP, Edge, grid_mesh, smooth, through, unit
from trim_under import Under


def mirror(ms):
    """Both halves. Surfaces that cross the centreline get a normal without sideways part there, so no seam shows."""
    ms = [m for m in ms if m is not None and len(m.f)]
    for m in ms:
        seam = (np.abs(m.p[:, 0]) < 1e-5) & (np.abs(m.n[:, 0]) < .6)
        m.n[seam, 0] = 0
        m.n[seam] = unit(m.n[seam])
    return ms + [m.mirrored() for m in ms]


class Kit:
    Front, Rear, Rims = Front, Rear, Spokes

    def __init__(self, lod):
        self.q = Level(lod)
        self.h = Shell(self.q)
        self.front, self.rear, self.ducts = self.Front(self.h), self.Rear(self.h), Ducts(self.h)
        self.under, self.cabin = Under(self.h), Cabin(self.h)

    # What a car fills in. All of it is the right half, mirrored later, unless said otherwise.
    def openings(self):
        """Ducts, nets and blades behind the cuts."""
        return []

    def lamps(self):
        """(housing, light)"""
        return [], []

    def cover(self):
        """What lies over the engine, or behind the cabin."""
        return []

    def tail(self):
        """(body, tail light, brake light)"""
        return [], [], []

    def exhaust(self):
        """One side in local space round S.PIPE, and what surrounds it on the body."""
        return [], []

    def wing(self):
        """(meshes, pivot), whole, not a half: what comes up under braking."""
        return [], (0, -2.0, .8)

    def moving(self):
        """{node: (right half in local space, pivot)}: each becomes a pair `<node>_R`, `<node>_L`, or stays single where the name starts with '='."""
        return {}

    def extras(self):
        return []

    # ---------------------------------------------------------------------------------------- what several cars share
    def on_deck(self, edge, share):
        """
        Lines across the tail deck from a front edge, given in top view from the middle outwards, to the end of the body: a list of
        (points, normals). `share`: half width at the end.
        """
        q, sh = self.q, self.h.shell_skin
        edge = through(edge, 80)
        f = np.linspace(0, 1, q.pick(20, 9, 5))
        front = np.stack([np.interp(f, np.linspace(0, 1, 80), edge[:, i]) for i in (0, 1)], 1)
        x1 = f * share
        y1 = self.rear.y(x1) + .002
        rows = []
        for k in np.linspace(0, 1, q.pick(12, 6, 3)):
            xy = front + (np.stack([x1, y1], 1) - front) * k
            p, _, _, n = sh.frame(*sh.locate(xy, TOP, top_on).T)
            p[:, :2] = xy
            n[0, 0] = 0
            rows.append((p, unit(n)))
        return rows

    def plate(self, rows, lift, thick, hinge=None):
        """A plate that lies on such lines, `lift(0..1)` above them from front to back, whole, in the space of its hinge."""
        q = self.q
        g = np.linspace(0, 1, len(rows))
        top = [p + n * lift(k) for k, (p, n) in zip(g, rows)]
        under = [p - UP * (thick * smooth(-.05, .2, k) + .0035) for k, p in zip(g, top)]
        end = top[-1]
        above = face(ribbon([under[0]] + top + [end + [0, -.004, -.004], end + [0, -.003, -.011]], 'paint', sharp=(1, len(top)) if q.lod == 0 else (1,)), UP)
        below = face(ribbon([under[0]] + under[1:] + [end + [0, -.003, -.011]], 'carbon'), -UP)
        rim = face(grid_mesh(np.stack([np.stack([u[-1], v[-1]]) for u, v in zip(top, under)]), 'paint'), (1, 0, 0))
        parts = [above, below, rim]
        if q.lod == 0:
            parts.append(face(ribbon([end + [0, .012, .0005], end + [0, .004, .009], end + [0, -.001, .009], end + [0, -.003, -.002]], 'carbon', sharp=(1, 2)), (0, -.3, 1)))
        return self.whole([p.moved(-np.array(S.HINGE if hinge is None else hinge)) for p in parts])

    def whole(self, parts):
        return parts + [p.mirrored() for p in parts]

    def well(self, rows, mat='carbon'):
        return face(ribbon([p + n * .0012 for p, n in rows], mat), UP) if self.q.lod < 2 else None

    def flap(self, name, mat='paint'):
        """The cover of an opening as a part of its own, in the space of its hinge: the foremost point of the opening, at half height."""
        p, _, _ = self.ducts.ring(name)
        front = p[np.argmax(p[:, 1])]
        at = np.array([front[0], front[1], (p[:, 2].min() + p[:, 2].max()) / 2])
        e = Edge(.0030, .0022, .009, 1)
        parts = [self.h.fp[name].mesh({'*': e}, mat), self.h.fp[name].mesh({'*': None}, 'carbon', offset=-.010).flipped()]
        return [m.moved(-at) for m in parts], tuple(at)

    def ribs(self, stations, x_of, chord, thick, rise, mat='carbon', n=13):
        """Blades that lie across the canopy at the given y, out to half width `x_of(y)`, bent back by a share of their width."""
        if self.q.lod == 2:
            return []
        drop, out = self.h.drop, []
        for y0, back in stations:
            x = np.linspace(0, 1, self.q.pick(n, 6, 3)) * x_of(y0)
            y = y0 - back * (np.sqrt(x * x + .0025) - .05)
            uv = drop.locate(np.stack([x, y], 1), TOP, lambda p, n: n[:, 2] > .02)
            uv[0, 1] = drop.nv - 1
            p, _, _, m = drop.frame(*uv.T)
            p[0, 0] = m[0, 0] = 0
            m = unit(m)
            t = unit(np.gradient(p, axis=0))
            t[0] = 1, 0, 0
            out.append(spar(p + m * rise, unit(np.cross(m, t)), m, chord, thick, mat, (False, False)))
        return out

    def seal(self):
        """Slim rubber line where the glass meets the painted setting."""
        if self.q.lod:
            return []
        drop = self.h.drop
        p, _, _, n = drop.frame(*self.h.base_uv.T)
        k = p[:, 1] > getattr(S, 'SEAL_TO', -.9)
        p, n = p[k], n[k]
        p[0, 0] = 0
        t = unit(np.gradient(p, axis=0))
        s = np.cross(n, t)
        s *= np.sign(s[:, 2:3])
        return [face(ribbon([p + s * .0008 + n * .0012, p + s * .0030 + n * .0020, p + s * .0056 + n * .0014, p + s * .0066 - n * .0008], 'rubber'), (0, 0, 1))]

    def build(self):
        h, q = self.h, self.q
        nodes = {}
        housing, light = self.lamps()
        rear, tail, brake = self.tail()
        pipe, collar = self.exhaust()
        body = h.shell() + h.setting() + h.roof() + self.cover() + self.seal() + self.openings() + housing + self.front.splitter() + self.front.mirror()
        body += self.under.sill() + self.under.floor() + self.under.wells() + rear + collar + self.extras()
        nodes['Body'] = (mirror(body) + self.rear.plate(), (0, 0, 0))
        nodes['Headlights'] = (mirror(light + (self.front.lamp_cover() if 'lamp' in h.fp else [])), (0, 0, 0))
        wheel = None
        if q.lod == 0:
            nodes['Interior'] = (self.cabin.build(), (0, 0, 0))
            wheel = self.cabin.steering()
        nodes['Glass'] = (mirror(h.glass()), (0, 0, 0))
        nodes['TailLights'] = (mirror(tail), (0, 0, 0))
        nodes['BrakeLights'] = (mirror(brake), (0, 0, 0))
        nodes['Spoiler'] = self.wing()
        for name, (ms, at) in self.moving().items():
            if name[0] == '=':
                nodes[name[1:]] = (ms, at)
            else:
                nodes[f'{name}_R'] = (ms, at)
                nodes[f'{name}_L'] = ([m.mirrored() for m in ms], (-at[0], at[1], at[2]))
        if wheel:
            nodes['Steering'] = wheel
        e = self.rear.exhaust_pos()
        nodes['Exhaust_R'] = (pipe, tuple(e))
        nodes['Exhaust_L'] = ([m.mirrored() for m in pipe], (-e[0], e[1], e[2]))
        wh = self.Rims(q)
        for w in 'FR':
            x, y, r, _ = S.WHEELS[w]
            set_, cal = wh.tyre(w) + wh.rim(w) + wh.disc(w), wh.caliper(w)
            for side, sx in (('L', -1), ('R', 1)):
                take = lambda ms: ms if sx > 0 else [m.mirrored() for m in ms]
                nodes[f'Wheel_{w}{side}'] = (take(set_), (sx * x, y, r))
                nodes[f'Caliper_{w}{side}'] = (take(cal), (sx * x, y, r))
        return nodes
