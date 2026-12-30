"""Outer panels, cabin and glass of the BO TOT. Everything is built for the right half and mirrored later."""
import body as kit
import numpy as np
import form as S
from solid import face, ribbon
from margin import roomy
from surf import SIDE, TOP, FRONT, Edge, Mesh, Metric, centred, grid_mesh, resample, rounded, smooth, spline1d, through, trim, unit

kit.S = S                   # the wheel openings of the kit now follow this car
side_on, top_on = kit.side_on, kit.top_on


class Detail:
    """Mesh density for one level of detail."""

    def __init__(self, lod):
        self.lod = lod
        self.step = (.032, .070, .150)[lod]
        n = ((14, 50, 13), (7, 25, 7), (4, 11, 4))[lod]
        self.us = np.concatenate([np.linspace(0, 2.2, n[0]), np.linspace(2.2, 14, n[1])[1:], np.linspace(14, 16, n[2])[1:]])
        crease = [2.72, 2.84, 2.92, 2.97, 3, 3.03, 3.08, 3.16, 3.28] if lod == 0 else [2.9, 3, 3.12] if lod == 1 else [3]
        ridge = [5.7, 5.82, 5.9, 5.96, 6, 6.04, 6.1, 6.18, 6.3] if lod == 0 else [5.8, 6, 6.2] if lod == 1 else [6]
        self.vs = np.concatenate([np.linspace(0, 2.55, (8, 5, 3)[lod]), crease, np.linspace(3.55, 5.45, (5, 3, 2)[lod]), ridge, np.linspace(6.6, 11, (12, 7, 4)[lod])])
        self.arc = np.radians((4.0, 9, 18)[lod])
        self.gaps = lod == 0

    def pick(self, *v):
        return v[self.lod]


def soften(p, r, step=.004):
    """Rounds the corners of an open polyline by a moving average; the ends stay."""
    q = resample(p, step)
    n = max(1, int(r / step))
    for _ in range(2):
        pad = np.vstack([2 * q[0] - q[n:0:-1], q, 2 * q[-1] - q[-2:-n - 2:-1]])
        c = np.cumsum(np.vstack([np.zeros(q.shape[1]), pad]), 0)
        q = (c[2 * n + 1:] - c[:-2 * n - 1]) / (2 * n + 1)
    return q


class Hull:
    def __init__(self, q):
        self.q = q
        self.front, self.rear = S.shell(True), S.shell(False)
        self.jaw, self.rump, self.cab = S.jaw(), S.rump(), S.cab()
        self._foot()
        self._shell()
        self._bumpers()
        self._cabin()

    # -------------------------------------------------------------------------------- where cabin and shell meet
    def _rays(self, a):
        """Points of the seam between cabin and shell on rays from the middle of the roof, in the chart of the cabin."""
        cab, shell = self.cab, self.rear
        o, k = np.array([5.5, 8.0]), np.array([1.0, 1.45])
        d = np.stack([-np.cos(a), -np.sin(a)], 1) * k
        far = np.minimum(np.where(np.abs(d[:, 0]) > 1e-9, 5.5 / np.maximum(np.abs(d[:, 0]), 1e-9), np.inf),
                         np.where(np.abs(d[:, 1]) > 1e-9, 8.0 / np.maximum(np.abs(d[:, 1]), 1e-9), np.inf))
        t = np.linspace(1, .35, 24)
        uv = o + d[:, None] * (far[:, None] * t)[..., None]
        h = kit.height_over(shell, cab.p(uv[..., 0].ravel(), uv[..., 1].ravel()))[0].reshape(len(a), -1)
        i = np.argmax(h > 0, 1)
        r = np.arange(len(a))
        lo, hi = far * t[i], far * t[np.maximum(i - 1, 0)]
        for _ in range(18):
            mid = (lo + hi) / 2
            q = o + d * mid[:, None]
            up = kit.height_over(shell, cab.p(q[:, 0], q[:, 1]))[0] > 0
            lo, hi = np.where(up, mid, lo), np.where(up, hi, mid)
        return o + d * ((lo + hi) / 2)[:, None]

    def _foot(self):
        a = np.linspace(0, np.pi, 260)
        p = self.cab.p(*self._rays(a).T)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        n = int(s[-1] / self.q.step)
        uv = self._rays(np.interp(np.linspace(0, s[-1], n + 1), s, a))
        uv[0, 1] = uv[-1, 1] = 8
        self.foot_cab = uv
        self.foot = self.cab.p(*uv.T)
        self.foot[[0, -1], 0] = 0
        self.foot_shell = self.rear.nearest(self.foot)
        self.foot_shell[[0, -1], 1] = 11
        # The hind pillar grows out of the haunch: here both skins end early and a soft blend joins them.
        p, t = self.foot, unit(np.gradient(self.foot, axis=0))
        room = np.linalg.norm(self.cab.p(uv[:, 0], np.full(n + 1, 3.0)) - p, axis=1) * (uv[:, 1] < 3)
        y = p[:, 1]
        grow = smooth(-1.06, -1.40, y)
        d = np.minimum(.085 * grow, .62 * room) * (uv[:, 1] < 3) * (y < -1.055)
        self.blend = np.nonzero(d > .004)[0]
        i = self.blend
        self.blend = i = np.arange(i[0] - 1, i[-1] + 2)
        d = d[i]
        ns = self.rear.frame(*self.foot_shell[i].T)[3]
        nc = self.cab.frame(*uv[i].T)[3]
        out, up = unit(np.cross(ns, t[i])), unit(np.cross(nc, t[i]))
        out *= np.sign((out * nc).sum(1))[:, None]
        up *= np.sign((up * ns).sum(1))[:, None]
        self.blend_shell = self.rear.nearest(p[i] + out * (d * 1.15)[:, None])
        self.blend_cab = self.cab.nearest(p[i] + up * d[:, None])
        self.cut_shell, self.cut_cab = self.foot_shell.copy(), uv.copy()
        self.cut_shell[i[1:-1]] = self.blend_shell[1:-1]
        self.cut_cab[i[1:-1]] = self.blend_cab[1:-1]
        self.blend_d = d

    def fillet(self):
        """The blend between haunch and hind pillar, tangent and curvature continuous to both."""
        i = self.blend
        a, b = self.cut_shell[i], self.cut_cab[i]
        pa, _, _, na = self.rear.frame(*a.T)
        pb, _, _, nb = self.cab.frame(*b.T)
        q = self.foot[i]
        n = self.q.pick(9, 5, 3)
        s = np.linspace(0, 1, n)
        ta = q - pa
        ta -= na * (ta * na).sum(1)[:, None]
        tb = pb - q
        tb -= nb * (tb * nb).sum(1)[:, None]
        ta, tb = ta * 2.2, tb * 2.2
        def at(s):
            s = np.asarray(s)[None, :, None]
            s3 = s ** 3
            h0 = 1 - s3 * (10 - 15 * s + 6 * s * s)
            h1 = s - s3 * (6 - 8 * s + 3 * s * s)
            h2 = -s3 * (4 - 7 * s + 3 * s * s)
            return h0 * pa[:, None] + (1 - h0) * pb[:, None] + h1 * ta[:, None] + h2 * tb[:, None]
        g = at(s)
        m = grid_mesh(g, 'paint')
        m = face(m, (.6, 0, 1))
        a, b, c = (m.p[m.f[:, i]] for i in range(3))
        m.f = m.f[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 2e-7]           # both ends run out to a point
        # The rims borrow the normals of the skins they touch, so that no highlight breaks there.
        w = np.tile(s, len(i))
        m.n[w == 0] = na[np.repeat(np.arange(len(i)), n)[w == 0]]
        m.n[w == 1] = nb[np.repeat(np.arange(len(i)), n)[w == 1]]
        return m

    # -------------------------------------------------------------------------------- shell
    def _line(self, skin, pts, view, on, radius=None, closed=False):
        p = np.asarray(pts, float)
        if radius is not None:
            p = rounded(p, radius, closed=closed)
            return skin.locate(resample(p, self.q.step, closed), view, on)
        return skin.locate(resample(through(p, 120), self.q.step), view, on)

    def _shell(self):
        q, front, rear = self.q, self.front, self.rear
        step = q.step
        foot = self.cut_shell
        # Door line above the crease: shared by both skins.
        back = self._line(front, S.DOOR_TOP, SIDE, side_on)
        back = back[back[:, 1] > 3.02]
        x = kit.edge_u(front, 3, S.DOOR_TOP[-1][0])
        back = np.vstack([back, [x, 3.0]])
        top = self._inside(front, back[0], foot)
        back = np.vstack([top, back]) if top is not None else back
        out = self._line(front, S.OUTLET, SIDE, side_on)
        out = out[(out[:, 1] < 2.97) & (out[:, 1] > .02)]
        out = np.vstack([[x, 3.0], out, [out[-1, 0], 0]])
        self.outlet_uv = out
        fcuts = {'arch': (kit.arch(front, 'F', q), False), 'foot': (foot, False), 'back': (back, False), 'outlet': (out, False)}
        scoop = resample(rounded(*S.SCOOP), step * .2, True)
        near = np.abs(scoop[:, 0] - S.ridge_x(scoop[:, 1])) < .018          # finer where the rim crosses the step of the bonnet
        scoop = front.locate(scoop[near & (q.lod < 2) | (np.arange(len(scoop)) % q.pick(2, 4, 4) == 0)], TOP, top_on)
        self.scoop_uv = scoop
        fcuts['scoop'] = (scoop, True)
        rails = [kit.halo(front, 'F', q, d) for d in q.pick((.0108, .0138, .0168), (), ())]
        guides = [kit.halo(front, 'F', q, d) for d in q.pick((.042,), (.04,), ())]
        if q.lod < 2:
            y = np.arange(.42, 2.14, step)
            for d in q.pick((-.034, -.018, -.004, .008, .020), (-.028, .014)):
                guides.append(front.locate(np.stack([S.ridge_x(y) + d, y], 1), TOP, top_on))
        at = lambda skin, pt, view, on: tuple(skin.locate([pt], view, on)[0])
        seeds = {'fender': [at(front, (.80, 1.30), TOP, top_on)], 'scoop': [at(front, (.44, 1.65), TOP, top_on)]}
        if q.gaps:
            h = self._line(front, S.HOOD, TOP, top_on)
            h[-1, 0] = 0
            fcuts['hood'] = (np.vstack([self._inside(front, h[0], foot), h]), False)
            seeds['hood'] = [at(front, (.10, 1.4), TOP, top_on)]
        self.fp = trim(front, *roomy(front, q.us, q.vs, fcuts), fcuts, seeds, guides, rails)

        u1 = kit.edge_u(rear, 3, S.SEAM_Y)
        run = np.linspace(x, u1, max(3, int(.5 / step)))
        seam = np.vstack([np.stack([run, np.full(len(run), 3.0)], 1), np.stack([np.full(8, u1), np.linspace(3, 0, 9)[1:]], 1)])
        rcuts = {'arch': (kit.arch(rear, 'R', q), False), 'foot': (foot, False), 'back': (back, False), 'seam': (seam, False)}
        rails = [kit.halo(rear, 'R', q, d) for d in q.pick((.0108, .0138, .0168), (), ())]
        guides = [kit.halo(rear, 'R', q, d) for d in q.pick((.042,), (.04,), ())]
        lid = self._line(rear, S.LID, TOP, top_on)
        lid[-1, 0] = 16
        rcuts['lid'] = (np.vstack([self._inside(rear, lid[0], foot), lid]), False)
        vent = self._line(rear, S.VENT, SIDE, side_on)
        vent = vent[(vent[:, 1] > .02) & (vent[:, 1] < 2.98)]
        rcuts['vent'] = (np.vstack([[kit.edge_u(rear, 3, S.VENT[0][0]), 3.0], vent, [vent[-1, 0], 0]]), False)
        seeds = {'haunch': [at(rear, (.85, -1.40), TOP, top_on)], 'lid': [at(rear, (.10, -2.1), TOP, top_on)], 'vent': [at(rear, (.70, .45), SIDE, side_on)]}
        if q.gaps:
            door = self._line(rear, S.DOOR, SIDE, side_on, S.DOOR_R)
            door[0] = x, 3.0
            end = self._inside(rear, door[-1], foot)
            rcuts['door'] = (np.vstack([door, end]) if end is not None else door, False)
            rcuts['handle'] = (rear.locate(resample(rounded(*S.HANDLE), .012, True), SIDE, side_on), True)
            seeds['handle'] = [at(rear, (-.61, .7665), SIDE, side_on)]
            seeds['door'] = [at(rear, (-.2, .5), SIDE, side_on)]
        self.rp = trim(rear, *roomy(rear, q.us, q.vs, rcuts), rcuts, seeds, guides, rails)

    def _inside(self, skin, uv, foot):
        """A point just within the hole of the cabin, so that a line that ends there is sure to cross its rim."""
        i = np.argmin(np.linalg.norm(skin.p(*foot.T) - skin.p(*uv[None].T), axis=1))
        p = skin.p(*foot[i:i + 1].T)
        c = np.array([[0.0, p[0, 1], p[0, 2]]])
        return skin.nearest(p + unit(c - p) * .03)

    def _bumpers(self):
        q, jaw, rump = self.q, self.jaw, self.rump
        step = q.step
        vs = np.linspace(0, 3, q.pick(16, 8, 5))
        on = lambda p, n: n[:, 1] > .02
        muz = rounded(*S.MUZZLE, closed=False)
        uv = jaw.locate(resample(muz, step), FRONT, on)
        uv[-1, 0] = 0
        keep = uv[:, 1] < 2.995
        first = np.argmax(keep)
        uv = np.vstack([[uv[first, 0], 3.0], uv[first:]])
        self.muzzle_uv = uv
        cuts = {'muzzle': (uv, False)}
        seeds = {'jaw': [tuple(jaw.locate([(.50, .35)], FRONT, on)[0])]}
        self.cheek_uv = jaw.locate(resample(rounded(*S.CHEEK), step * .8, True), FRONT, on)
        cuts['cheek'] = (self.cheek_uv, True)
        self.jp = trim(jaw, *roomy(jaw, np.linspace(0, jaw.nu - 1, q.pick(44, 20, 9)), vs, cuts), cuts, seeds)
        off = lambda p, n: n[:, 1] < -.02
        bay = rump.locate(resample(rounded(*S.PLATE_BAY, closed=False), step * .8), FRONT, off)
        bay[0, 0] = rump.nu - 1
        bay = np.vstack([bay, [bay[-1, 0], 0]])
        self.bay_uv = bay
        spot = lambda x, z: [tuple(rump.locate([(x, z)], FRONT, off)[0])]
        self.gill_uv = rump.locate(resample(rounded(*S.GILL), step * .6, True), FRONT, off)
        cuts = {'bay': (bay, False), 'gill': (self.gill_uv, True)}
        self.up = trim(rump, *roomy(rump, np.linspace(0, rump.nu - 1, q.pick(44, 20, 9)), vs, cuts), cuts,
                       {'rump': spot(.50, .60), 'bay': spot(.05, .60), 'gill': spot(.836, .610)})

    def shell(self):
        q = self.q
        # The flanges lean towards each other and meet at the bottom, so that no light comes through.
        gap = Edge(.0022, .0022, .011, 1, lean=-.2, line=True) if q.gaps else None
        lip = Edge(0, .0045, .034, q.pick(3, 1, 1)) if q.lod < 2 else Edge(0, .004, .03, 1)
        brow = Edge(0, .0045, .030, q.pick(3, 1, 1))
        style = {'*': gap, 'v1': None, 'u0': brow, 'u1': brow, 'v0': Edge(0, .003, .020, q.pick(2, 1, 1)), 'arch': lip, 'foot': Edge(0, .002, .014, 1) if q.gaps else None,
                 'seam': None, 'back': gap, 'outlet': Edge(0, .0060, .040, q.pick(3, 1, 1)), 'scoop': Edge(0, .0045, .012, q.pick(3, 1, 1)),
                 'lid': Edge(.0022, .0022, .024, 1, lean=-.09, line=True) if gap else None,         # deep, for it runs out over the tail edge
                 'vent': Edge(0, .0050, .036, q.pick(3, 1, 1)), 'handle': Edge(0, .0020, .014, 1)}
        out = [p.mesh(style) for n, p in self.fp.items() if n != 'scoop']
        out += [p.mesh(style, 'carbon' if n == 'lid' else 'paint') for n, p in self.rp.items() if n not in ('vent', 'handle')]
        out.append(self.rp['vent'].mesh({'*': None}, 'grille', offset=-.034))
        if q.gaps:
            out.append(self.rp['handle'].mesh({'*': None}, 'paint_dark', offset=-.013))
        rim = Edge(0, .0050, .034, q.pick(3, 1, 1))
        style = {'*': rim, 'u0': None, 'u1': gap, 'v0': Edge(0, .003, .02, q.pick(2, 1, 1)), 'v1': Edge(0, .0045, .03, q.pick(3, 1, 1))}
        out.append(self.jp['jaw'].mesh(style))
        style = dict(style, u0=gap, u1=None, bay=Edge(0, .0050, .046, q.pick(3, 1, 1)), gill=Edge(0, .0035, .026, q.pick(2, 1, 1)))
        out.append(self.up['rump'].mesh(style))
        return out + [self.fillet()]

    # -------------------------------------------------------------------------------- cabin
    def beside(self, u, w):
        """Points on the cabin at distance w from the edge of the roof: above it for w > 0."""
        u = np.asarray(u, float)
        v = np.full(len(u), 3.0)
        for _ in range(12):
            d = np.linalg.norm(self.cab.p(u, v) - self.cab.p(u, np.full(len(u), 3.0)), axis=1)
            v = v + np.clip((abs(w) - d) * np.sign(w) * 6, -.3, .3)
        return np.stack([u, v], 1)

    def _cabin(self):
        q, cab = self.q, self.cab
        step = q.step
        us = np.linspace(0, 11, q.pick(64, 28, 13))
        vs = np.concatenate([np.linspace(0, 2.7, q.pick(9, 4, 3)), q.pick([2.85, 2.94, 3, 3.06, 3.15], [2.9, 3, 3.1], [3]), np.linspace(3.4, 8, q.pick(15, 7, 4))])
        met = Metric(cab)
        up_on = lambda p, n: n[:, 2] > .05
        out_on = lambda p, n: n[:, 0] > .02
        # Glass is cut slightly below the seam, paint exactly on it.
        foot = self.cut_cab
        def bend(parts, r):
            """Joins lines in the flattened chart and rounds the corners between them."""
            return met.inv(resample(soften(met.fwd(np.vstack(parts)), r), step))
        def meet(a, b):
            """Cuts two polylines in the chart where they cross: a up to there, b from there on."""
            A, B = met.fwd(a), met.fwd(b)
            i, j = np.unravel_index(np.argmin(((A[:, None] - B[None]) ** 2).sum(2)), (len(A), len(B)))
            return a[:i], b[j + 1:]
        dense = lambda line, view, on: cab.locate(resample(line, .006), view, on)
        u = np.linspace(.12, 10.7, 712)            # from just outside the seam, so that every line crosses it
        inner, outer = self.beside(u, S.PILLAR_W[0]), self.beside(u, -S.PILLAR_W[1])
        head = dense(centred(S.HEADER), TOP, up_on)[::-1]           # from the side to the middle
        a, b = meet(inner, head)
        b[-1, 1] = 8
        screen = bend([a, b], .035)
        backl = dense(centred(S.BACKLIGHT), TOP, up_on)
        backl[0, 1] = 8
        a, b = meet(backl, inner)
        rear = bend([a, b], .032)
        end = dense(through(S.WINDOW_END, 60), SIDE, out_on)
        a, b = meet(outer, end)
        window = bend([a, b], .028)
        self.window_uv, self.screen_uv, self.rear_uv = window, screen, rear
        # The front pillar is black, so that the panes read as one visor; the paint of the roof ends in a point over the door.
        ys = cab.p(u, np.full(len(u), 3.0))[:, 1]
        ends = [self.beside([np.interp(-y, -ys, u)], w)[0] for y, w in zip(S.POST, (S.PILLAR_W[0] + .030, -S.PILLAR_W[1] - .030))]
        post = ends[0] + (ends[1] - ends[0]) * np.linspace(0, 1, q.pick(9, 5, 3))[:, None]
        cuts = {'foot': (foot, False), 'screen': (screen, False), 'rear': (rear, False), 'window': (window, False), 'post': (post, False)}
        at = lambda pt, view, on: tuple(cab.locate([pt], view, on)[0])
        seeds = {'post': [(float(np.interp(-.12, -ys, u)), 3.02)], 'screen': [at((.1, .15), TOP, up_on)], 'roof': [at((.1, -.7), TOP, up_on)], 'rear': [at((.1, -1.45), TOP, up_on)], 'window': [at((-.2, 1.05), SIDE, out_on)]}
        if q.lod < 2:
            sp = dense(through(S.SPLIT, 40), SIDE, out_on)
            i = np.argmin(np.abs(sp[:, 1][:, None] - np.interp(sp[:, 0], window[:, 0], window[:, 1])[:, None]))
            sp = sp[np.unique(np.linspace(0, i + 4, max(4, int(.3 / step))).astype(int))]
            sp[0, 1] = max(0, sp[0, 1] - .3)
            cuts['split'] = (sp, False)
            seeds['quarter'] = [at((-.86, 1.02), SIDE, out_on)]
        self.cp = trim(cab, us, vs, cuts, seeds)
        self._cuts = {n: c for n, c in cuts.items() if n not in ('split', 'post')}, {'roof': seeds['roof']}

    def roof(self):
        q = self.q
        e = Edge(.0016, .0024, .009, q.pick(2, 1, 1)) if q.gaps else None
        style = {'*': e, 'foot': None, 'v1': None, 'split': None}
        return [self.cp['roof'].mesh(style, 'paint'), self.cp['post'].mesh(style, 'paint_dark')]

    def lining(self):
        """The same panel once more, coarser and a finger's breadth further in, for the eye that looks through the glass."""
        cuts = {n: (uv[np.unique(np.r_[0:len(uv):3, len(uv) - 1])], closed) for n, (uv, closed) in self._cuts[0].items()}
        return trim(self.cab, np.linspace(0, 11, 18), [0, 1.5, 3, 4.5, 6, 8], cuts, self._cuts[1])['roof'].mesh({'*': None}, 'interior', offset=-.020)

    def glass(self):
        e = Edge(.0016, 0, 0) if self.q.gaps else None        # bare edges: a rim of glass in the gap would only flash in the sun
        style = {'*': e, 'v1': None, 'foot': None}
        return [p.mesh(style, 'glass') for n, p in self.cp.items() if n not in ('roof', 'post')]

    def seals(self):
        """Slim rubber line where glass stands on paint, and a dark lining under the open gaps."""
        q = self.q
        if q.lod:
            return []
        keep = np.arange(len(self.foot)) <= self.blend[1]
        tail = np.arange(len(self.foot)) >= self.blend[-2]
        out = []
        for k, free in ((keep, -1), (tail, 0)):
            uv = self.foot_shell[k]
            p, _, _, n = self.rear.frame(uv[:, 0], uv[:, 1])
            t = unit(np.gradient(p, axis=0))
            s = np.cross(n, t)
            run = np.linalg.norm(p - p[free], axis=1)[:, None]
            r = .0042 * np.clip(run / .05, .04, 1) ** .5            # thins out where the glass ends
            rows = [p + s * r + n * -.002, p + s * r * .8 + n * r * .55, p + n * r * .95, p - s * r * .8 + n * r * .55, p - s * r - n * .002]
            out.append(face(ribbon(rows, 'rubber'), (0, 0, 1)))
        return out
