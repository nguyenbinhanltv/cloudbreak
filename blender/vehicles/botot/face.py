"""The face: lamps deep under the brow with the horn light, muzzle, cheek ducts, splitter, bonnet intakes, mirrors."""
import numpy as np
import form as S
from solid import face, fill, lathe, plate, ribbon, sweep
from surf import FRONT, SIDE, TOP, Edge, centred, grid_mesh, resample, rounded, smooth, through, unit


def solid_of(g, mat, sharp=(), caps=(True, True)):
    """Closed tube through sections, turned so that its outside faces out."""
    m = sweep(g, mat, sharp=sharp, caps=caps)
    a, b, c = (m.p[m.f[:, i]] for i in range(3))
    mid = np.repeat(g.mean(1), 1, 0)
    near = mid[np.argmin(((a[:, None] - mid[None]) ** 2).sum(2), 1)]
    return m if ((a - near) * np.cross(b - a, c - a)).sum() > 0 else m.flipped()


class Face:
    def __init__(self, hull):
        self.b, self.q = hull, hull.q
        e = hull.front.p(np.zeros(300), np.linspace(3, 11, 300))[::-1]
        self.brow = e                                       # from the middle outwards to the tip of the lamp
        self.shelf = hull.jaw.p(np.linspace(0, hull.jaw.nu - 1, 300), np.full(300, 3.0))
        self.tip = e[-1]

    def over(self, x):
        """The brow above x."""
        return np.stack([np.interp(x, self.brow[:, 0], self.brow[:, i]) for i in range(3)], 1)

    def under(self, x):
        """The upper edge of the bumper below x."""
        return np.stack([np.interp(x, self.shelf[:, 0], self.shelf[:, i]) for i in range(3)], 1)

    ROOT = .456         # where muzzle and lamp meet

    # ---------------------------------------------------------------------------------------- lamps
    def socket(self):
        """The dark hollow under the brow."""
        q = self.q
        x = np.concatenate([np.linspace(self.ROOT, .80, q.pick(16, 7, 4)), q.pick([.83, .855, .875, .890], [.86, .885], [.88])])
        a, b = self.over(x), self.under(x)
        gap = np.clip((a[:, 2] - b[:, 2]) / .07, 0, 1)
        deep = .105 * gap + .004
        # Backwards and, round the corner, inwards.
        back = np.stack([-.55 * smooth(.70, .90, x), -np.ones_like(x), 0 * x], 1)
        z = np.array([0, 0, 1.0])
        rows = [a + back * .026 * gap[:, None] + z * .002, a + back * (deep * .9)[:, None] - z * (.004 * gap)[:, None], a + back * deep[:, None] - z * (.014 * gap)[:, None],
                b + back * deep[:, None] + z * (.010 * gap)[:, None], b + back * (deep * .9)[:, None] - z * .001, b + back * .026 * gap[:, None] - z * .002]
        out = [face(ribbon(rows, 'paint_dark', sharp=(1, 4) if q.lod < 2 else ()), (0, 1, 0))]
        # Cheek between lamp and muzzle
        a, b = self.over(np.array([self.ROOT])), self.under(np.array([self.ROOT]))
        r = np.array([[0, -.030, 0], [0, -.115, 0]])
        out.append(face(ribbon([a + r + z * .003, b + r - z * .06], 'paint_dark'), (1, 0, 0)))
        out.append(face(ribbon([a + r + z * .003 - [.006, 0, 0], b + r - z * .06 - [.006, 0, 0]], 'paint_dark'), (-1, 0, 0)))
        return out

    EYES = ((.545, .0310), (.655, .0285))        # x and radius of the two projectors

    def eyes(self):
        """Two projectors side by side, far back."""
        q = self.q
        out = []
        for x, r in self.EYES if q.lod < 2 else ():
            o = self._eye(x)
            aim = unit(np.array([.10, 1, -.02]))
            ex = unit(np.cross(aim, [0, 0, 1]))
            m = np.stack([aim, ex, np.cross(aim, ex)], 1)
            n = q.pick(18, 9, 0)
            shell = lathe([(-.045, r + .004), (.006, r + .0045), (.0085, r + .002), (.0070, r - .0010), (-.008, r - .0020)], n, 'metal', sharp=(1, 2, 3) if q.lod == 0 else ())
            th = np.linspace(0, np.pi / 2, q.pick(5, 3, 0))
            lens = lathe([(-.010 + .014 * np.sin(a), (r - .0018) * np.cos(a) + 1e-5) for a in th], n, 'glass')
            for part in (shell, lens):
                part = part if part.n[:, 0].sum() > 0 else part.flipped()
                out.append(part.moved(o, m))
        return out

    def _eye(self, x):
        a, b = self.over(np.array([x]))[0], self.under(np.array([x]))[0]
        return np.array([x, b[1] - .060, (a[2] + b[2]) / 2 + .0085])

    def slits(self):
        """A short bar of light across each projector."""
        q = self.q
        out = []
        for x, r in self.EYES:
            o = self._eye(x) + [0, .0062, 0]
            w, h = r * .78, .0052
            loop = rounded([[-w, -h], [w, -h], [w, h], [-w, h]], h * .9, .004) if q.lod == 0 else np.array([[-w, -h], [w, -h], [w, h], [-w, h]])
            m = fill(np.stack([o[0] + loop[:, 0], np.full(len(loop), o[1]) - loop[:, 0] * .1, o[2] + loop[:, 1]], 1), (0, 1, 0), 'headlight')
            m.uv = np.stack([m.p[:, 0], (m.p[:, 2] - o[2]) / (2 * h) + .5], 1)
            m.across = np.tile([0, 0, 1.0], (len(m.p), 1))
            out.append(m)
        return out

    def horn(self):
        """The horn light: level over the bumper, then up along its edge into the tip behind the corner."""
        q = self.q
        x = np.linspace(self.ROOT + .010, float(self.tip[0]) - .010, 80)
        b = self.under(x)
        s = (x - x[0]) / (x[-1] - x[0])
        a = self.over(x)
        room = a[:, 2] - b[:, 2]
        w = np.minimum(.0095 * (1 - .50 * smooth(.40, 1, s)), room * .28)
        p = b + np.stack([-.012 * smooth(.6, 1, s), -.016 + 0 * s, w + .0035], 1)
        p = resample(np.column_stack([p, w]), q.pick(.016, .05, .13))
        p, w = p[:, :3], p[:, 3]
        t = unit(np.gradient(p, axis=0))
        n = unit(np.array([0, 0, 1.0]) - t * t[:, 2:])
        out = unit(np.cross(t, n))
        out *= np.sign(out[:, 1:2] + out[:, :1] * .3)
        sec = [(-1, -1.5), (-1, .10), (-.62, .62), (0, .75), (.62, .62), (1, .10), (1, -1.5)] if q.lod < 2 else [(-1, 0), (0, .5), (1, 0)]
        g = np.stack([p + n * (w * c)[:, None] + out * (w * d)[:, None] for c, d in sec], 1)
        lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        uv = np.stack([np.tile(lu[:, None], (1, len(sec))), np.tile((np.array([c for c, _ in sec]) + 1) / 2, (len(p), 1))], 2)
        m = grid_mesh(g, 'headlight', sharp_v=(1, 5) if q.lod < 2 else (), uv=uv)
        m.across = n[np.abs(m.uv[:, :1] - lu).argmin(1)]
        return [face(m, (.2, 1, 0))]

    def cover(self):
        """Clear pane, set back behind the brow."""
        q = self.q
        x = np.concatenate([np.linspace(self.ROOT, .82, q.pick(12, 6, 3)), q.pick([.85, .872, .888], [.88], [.885])])
        a, b = self.over(x), self.under(x)
        back = np.stack([-.55 * smooth(.70, .90, x), -np.ones_like(x), 0 * x], 1)
        z = np.array([0, 0, .001])
        rows = [a + back * .020 + z, (a + b) / 2 + back * .010, b + back * .0065 - z]
        return [face(ribbon(rows, 'lens'), (0, 1, 0))]

    # ---------------------------------------------------------------------------------------- muzzle
    def muzzle(self):
        q = self.q
        out = []
        x = np.linspace(0, self.ROOT - .002, q.pick(14, 7, 4))
        a = self.over(x)
        z = np.array([0, 0, 1.0])
        back = np.array([0, -1.0, 0])
        # Mesh, leaning back under the brow; it fills the whole muzzle and lies behind the bumper below.
        ax = self.b.jaw.p(np.interp(x, self.shelf[:, 0], np.linspace(0, self.b.jaw.nu - 1, 300)), np.full(len(x), 1.0))
        rows = [np.stack([x, a[:, 1] - .105, a[:, 2] - .006], 1), np.stack([x, a[:, 1] - .085, np.full_like(x, .52)], 1), np.stack([x, ax[:, 1] - .085, np.full_like(x, .285)], 1)]
        m = face(ribbon(rows, 'grille'), (0, 1, 0))
        m.uv = m.p[:, [0, 2]]
        out.append(m)
        out.append(face(ribbon([a + back * .028 + z * .002, a + back * .108 - z * .004], 'interior'), (0, 0, -1)))
        # Lining of the bumper's opening
        uv = self.b.muzzle_uv
        k = np.unique(np.linspace(0, len(uv) - 1, q.pick(24, 12, 6)).round().astype(int))
        p, _, _, n = self.b.jaw.frame(*uv[k].T)
        c = p * [0, 1, 0] + [0, 0, .5]
        d = unit((c - p) * [1, 0, 1])
        out.append(face(ribbon([p - n * .030, p - n * .100 + d * .004], 'paint_dark'), (0, 0, 1)))
        # The horns join across the muzzle: a slim bar, thickest in the middle.
        x = np.linspace(0, self.ROOT, q.pick(16, 7, 4))
        s = x / self.ROOT
        mid = np.stack([x, self.under(np.maximum(x, .0))[:, 1] - .020 - .004 * (1 - s), .6255 + .008 * s ** 3 - .004 * (1 - s) ** 2], 1)
        w = .0115 + .0065 * (1 - s) ** 1.6
        sec = [(-1, -1.6), (-1, -.2), (-.55, .35), (.0, .62), (.55, .35), (1, -.2), (1, -1.6)]
        if q.lod:
            sec = [sec[i] for i in (0, 1, 3, 5, 6)]
        g = np.stack([mid + np.array([0, 0, 1.0]) * (w * c)[:, None] + np.array([0, 1.0, 0]) * (w * d)[:, None] for c, d in sec], 1)
        out.append(face(ribbon(np.moveaxis(g, 1, 0), 'metal', sharp=(1, 3, 5) if q.lod == 0 else (1, 2, 3)), (0, 1, 0)))
        return out

    def cheeks(self):
        """Ducts beside the muzzle for the brakes."""
        q, jaw = self.q, self.b.jaw
        uv = self.b.cheek_uv
        uv = uv[::q.pick(1, 1, 2)]
        p, _, _, n = jaw.frame(*uv.T)
        c = p.mean(0)
        d = unit((c - p) * [1, 0, 1])
        back = np.array([-.12, -1.0, 0])
        rows = [p + back * .030, p + back * .085 + d * .004, p + back * .120 + d * .010]
        rows = [np.vstack([r, r[:1]]) for r in rows]
        wall = ribbon(rows, 'interior')
        if (np.repeat(np.vstack([d, d[:1]]), 3, 0) * wall.n).sum() < 0:
            wall = wall.flipped()
        floor = fill(p + back * .118 + d * .009, (0, 1, 0), 'grille')
        floor.uv = floor.p[:, [0, 2]]
        out = [wall, floor]
        if q.lod < 2:
            # One blade across, in the sweep of the horn
            x = np.linspace(.520, .846, q.pick(12, 6, 0))
            s = np.linspace(0, 1, len(x))
            z = .345 + .020 * s + .075 * s ** 2.2
            u = jaw.locate(np.stack([x, z], 1), FRONT, lambda p, n: n[:, 1] > .02)
            o = jaw.p(*u.T) + np.array([0, -.022, 0])
            sec = [(.006, -.003), (0, .0035), (-.006, .0060), (-.065, .0110), (-.065, .0035), (-.006, -.0045)]
            if q.lod:
                sec = [sec[i] for i in (0, 2, 3, 5)]
            g = np.stack([o + np.array([0, a, b]) for a, b in sec], 1)
            out.append(solid_of(g, 'carbon', sharp=(2, 3, 4) if q.lod == 0 else (), caps=(False, False)))
        return out

    # ---------------------------------------------------------------------------------------- below
    def splitter(self):
        """Carbon blade under the bumper, turned up at the corners, on a plinth that lies in the shade."""
        q = self.q
        edge = resample(centred([[0, 2.340], [.22, 2.330], [.43, 2.302], [.62, 2.246], [.775, 2.162], [.882, 2.052], [.934, 1.945], [.956, 1.845], [.960, 1.790]], 200), q.pick(.05, .11, .24))
        t = unit(np.gradient(edge, axis=0))
        inward = np.stack([t[:, 1], -t[:, 0]], 1)
        inward[0] = 0, -1
        s = np.linspace(0, 1, len(edge))
        deep = np.stack([np.minimum(edge[:, 0] * .9, .72), 1.94 - .14 * s ** 3], 1)
        lift = .022 * smooth(.62, .92, s)
        at = lambda d, z: np.column_stack([deep if d is None else edge + inward * d, z + lift * (d is not None)])
        m = ribbon([at(None, .114), at(.055, .1215), at(.009, .1205), at(0, .1155), at(.003, .1090), at(.022, .1050), at(None, .1010)],
                   'carbon', sharp=(2, 4) if q.lod == 0 else ())
        a, b, c = (m.p[m.f[:, i]] for i in range(3))
        up = np.cross(b - a, c - a)[a[:, 2] > .112][:, 2].sum()
        out = [m if up > 0 else m.flipped()]
        # Plinth: a dark band between the lower edge of the bumper and the blade
        jaw, front = self.b.jaw, self.b.front
        a = jaw.p(np.linspace(0, jaw.nu - 1, q.pick(24, 12, 6)), np.zeros(q.pick(24, 12, 6)))
        u = np.linspace(0, float(np.interp(-1.80, -front.p(np.linspace(0, 4, 100), np.zeros(100))[:, 1], np.linspace(0, 4, 100))), q.pick(8, 4, 3))[1:]
        a = np.vstack([a, front.p(u, np.zeros(len(u)))])
        t = unit(np.gradient(a, axis=0) * [1, 1, 0])
        i = np.stack([t[:, 1], -t[:, 0], 0 * t[:, 0]], 1)
        i[0] = 0, -1, 0
        out.append(face(ribbon([a + i * .014 + [0, 0, .012], a + i * .030 - [0, 0, .010], np.column_stack([(a + i * .040)[:, :2], np.full(len(a), .110)])], 'carbon'), (0, 1, 0)))
        return out

    def scoops(self):
        """Bonnet intakes: the floor dives backwards below the raised centre and ends at a mesh."""
        p = self.b.fp.get('scoop')
        a = np.array(S.SCOOP[0])
        y0, y1 = a[:, 1].max(), a[:, 1].min()
        dive = lambda p, n: -.012 - .060 * smooth(y0 + .05, y1 + .16, p[:, 1])
        m = p.mesh({'*': None}, 'grille', lift=dive)
        m.uv = m.p[:, [0, 1]]
        # Walls from the rolled rim down to the floor
        uv = np.vstack([self.b.scoop_uv, self.b.scoop_uv[:1]])
        p, _, _, n = self.b.front.frame(*uv.T)
        wall = ribbon([p - n * .012, p + n * (dive(p, n) - .004)[:, None]], 'interior')
        inward = ((np.array([p[:, 0].mean(), p[:, 1].mean(), 0]) - wall.p) * wall.n)[:, :2].sum()
        return [m, wall if inward > 0 else wall.flipped()]

    # ---------------------------------------------------------------------------------------- mirrors
    def mirror(self):
        """Broad, square-shouldered housings on a short blade that stands on the door."""
        q = self.q
        out = []
        # A domed front over a rounded rectangle; the outer end sweeps back and up like the tip of a horn.
        a, b = (np.linspace(-np.pi / 2, np.pi / 2, k)[(slice(None), None) if i else (None, slice(None))] for i, k in ((1, q.pick(19, 9, 6)), (0, q.pick(13, 7, 4))))
        s, t = np.sin(a), np.sin(b)
        sx, sz = s * np.sqrt(1 - .40 * t * t), t * np.sqrt(1 - .40 * s * s)
        y = .172 + .135 * (np.cos(a) * np.cos(b)) ** .72 - .030 * sx - .012 * sz
        g = np.stack([.990 + .100 * sx, y, 1.002 + .0500 * sz * (1 - .16 * sx) + .014 * sx], 2)
        out.append(face(grid_mesh(g, 'paint'), (0, 1, 0)))
        rim = np.concatenate([g[0, :-1], g[:-1, -1], g[-1, :0:-1], g[:0:-1, 0]])
        inner = rim + (rim.mean(0) - rim) * .09
        deep = inner + np.array([0, .012, 0])
        out.append(face(grid_mesh(np.stack([rim, inner, deep], 1), 'paint_dark', closed_u=True, sharp_v=(1,)), (0, -1, 0)))
        out.append(fill(deep, (0, -1, 0), 'mirror'))
        p0, p1 = np.array([.815, .262, .888]), np.array([.930, .262, .972])
        path = through([p0, (p0 + p1) / 2 + [-.012, 0, .008], p1], 6)
        ax = unit(np.gradient(path, axis=0))
        nn = unit(np.cross(ax, [0, 1, 0]))
        sec = [(.056, 0), (.032, .0085), (-.032, .0070), (-.060, 0), (-.032, -.0070), (.032, -.0085)]
        g = np.stack([path + np.array([0, 1, 0]) * u * np.linspace(1.2, .85, 6)[:, None] + nn * v for u, v in sec], 1)
        out.append(solid_of(g, 'paint_dark', sharp=(0, 3), caps=(False, False)))
        return out
