"""Outer skin of the TRI SAO: shell panels, the setting of the canopy, glass and roof. Right half only, mirrored later."""
import numpy as np
import shape as S
from solid import face
from body import Detail, edge_u, halo, height_over, side_on, top_on
from surf import FRONT, LINE_REACH, SIDE, TOP, Edge, Mesh, centred, grid_mesh, join, resample, rounded, spline1d, through, trim, unit

FLANK = lambda p, n: n[:, 0] > .02
FACE = lambda p, n: (n[:, 1] > .02) & (p[:, 1] > 1.2)


class Level(Detail):
    """Mesh density of one level of detail for the skins of this car."""

    def __init__(self, lod):
        super().__init__(lod)
        self.step = (.028, .066, .150)[lod]
        a, b, c = ((25, 13, 7)[lod], (62, 22, 9)[lod], (18, 8, 4)[lod])
        self.us = np.concatenate([np.linspace(0, 6, a), np.linspace(6, 16.4, b)[1:], np.linspace(16.4, S.NU - 1, c)[1:]])
        crease = [2.72, 2.84, 2.92, 2.97, 3, 3.03, 3.08, 3.16, 3.28] if lod == 0 else [2.9, 3, 3.12] if lod == 1 else [3]
        self.vs = np.concatenate([np.linspace(0, 2.55, (9, 5, 3)[lod]), crease, np.linspace(3.45, 10, (22, 10, 6)[lod])])
        self.cu, self.cv = np.linspace(0, 14, (72, 30, 14)[lod]), np.linspace(0, 6, (20, 9, 5)[lod])


def opening(skin, points, front_on_lip):
    """
    A wheel opening given in side view, as an open line that starts and ends on the lower border of the shell. In front
    that border is the lip under the nose, u = 0.
    """
    uv = skin.locate(points, SIDE, side_on)
    miss = np.linalg.norm(skin.p(uv[:, 0], uv[:, 1])[:, [1, 2]] - points, axis=1)
    ok = np.nonzero((miss < 5e-4) & (uv[:, 1] > .02) & (uv[:, 0] > .02))[0]
    uv = uv[ok[0]:ok[-1] + 1]

    def end(a, b, axis):
        k = a[axis] / (a[axis] - b[axis])
        e = a + (b - a) * k
        e[axis] = 0
        return e
    return np.vstack([end(uv[0], uv[1], 0 if front_on_lip else 1), uv, end(uv[-1], uv[-2], 1)])


def contour(drop, shell, step=.012):
    """Line in which the canopy leaves the shell, from the middle of the windscreen round to the tip: canopy (u, v) and points."""
    top = drop.nv - 1.
    us, vs = np.linspace(.25, drop.nu - 1.25, 110), np.linspace(0, top, 34)
    a, b = np.meshgrid(us, vs, indexing='ij')
    h = height_over(shell, drop.p(a.ravel(), b.ravel()))[0].reshape(a.shape)
    h = np.where(np.abs(h) < 1e-9, 1e-9, h)
    node, links = {}, {}

    def cut(i0, j0, i1, j1):
        k = (i0, j0, i1, j1)
        if k not in node:
            t = h[i0, j0] / (h[i0, j0] - h[i1, j1])
            node[k] = (us[i0] + (us[i1] - us[i0]) * t, vs[j0] + (vs[j1] - vs[j0]) * t)
        return k
    for i in range(len(us) - 1):
        for j in range(len(vs) - 1):
            sides = ((i, j, i + 1, j), (i + 1, j, i + 1, j + 1), (i, j + 1, i + 1, j + 1), (i, j, i, j + 1))
            hit = [cut(*e) for e in sides if (h[e[0], e[1]] > 0) != (h[e[2], e[3]] > 0)]
            if len(hit) == 2:
                links.setdefault(hit[0], []).append(hit[1])
                links.setdefault(hit[1], []).append(hit[0])
    ends = sorted((k for k in links if len(links[k]) == 1), key=lambda k: node[k][0])
    if len(ends) != 2:
        raise ValueError(f'the canopy does not close on the shell: {len(ends)} open ends')
    line, last = [ends[0]], None
    while len(line) == 1 or line[-1] != ends[1]:
        step_to = [k for k in links[line[-1]] if k != last]
        last = line[-1]
        line.append(step_to[0])
    uv = np.array([node[k] for k in line])
    uv[0, 1] = uv[-1, 1] = top
    e = 1e-3
    for _ in range(6):
        f = lambda q: height_over(shell, drop.p(q[:, 0], q[:, 1]))[0]
        h0 = f(uv)
        gu = (f(uv + [e, 0]) - h0) / e
        gv = (f(uv - [0, e]) - h0) / -e
        gv[0] = gv[-1] = 0
        g = np.maximum(gu * gu + gv * gv, 1e-9)
        uv = uv - np.clip(np.stack([h0 * gu / g, h0 * gv / g], 1), -.2, .2)
        uv[:, 1] = np.minimum(uv[:, 1], top)
    p = drop.p(uv[:, 0], uv[:, 1])
    p[0, 0] = p[-1, 0] = 0
    # Smooth and evenly spaced across the middle of the car
    q = resample(p, step)
    m = len(q)
    wide = np.vstack([q[:0:-1] * [-1, 1, 1], q, q[-2:0:-1] * [-1, 1, 1]])
    for _ in range(5):
        wide = .25 * np.roll(wide, 1, 0) + .5 * wide + .25 * np.roll(wide, -1, 0)
    return wide[m - 1:2 * m - 1]


class Hull:
    def __init__(self, q):
        self.q = q
        self.shell_skin, self.drop = S.shell(), S.canopy()
        self._setting()
        self._panels()
        self._canopy()

    # -------------------------------------------------------------------------------- the painted fillet round the canopy
    def _setting(self):
        q, shell, drop = self.q, self.shell_skin, self.drop
        fine = contour(drop, shell)
        self.line = fine
        c = resample(fine, q.pick(.028, .07, .17))
        t = np.vstack([c[1] - c[1] * [-1, 1, 1], c[2:] - c[:-2], c[-2] * [-1, 1, 1] - c[-2]])
        t = unit(t)
        us, uc = shell.nearest(c), drop.nearest(c)
        ns, nc = shell.n(*us.T), drop.n(*uc.T)
        for n in (ns, nc):
            n[[0, -1], 0] = 0
        out, up = unit(np.cross(t, ns)), unit(np.cross(t, nc))
        out *= np.sign((out * nc).sum(1))[:, None]
        up *= np.sign((up * ns).sum(1))[:, None]
        a, b = S.setting(c[:, 1])
        ls, lc = shell.nearest(c + out * a[:, None]), drop.nearest(c + up * b[:, None])
        ls[[0, -1], 1], lc[[0, -1], 1] = shell.nv - 1, drop.nv - 1
        self.foot_uv, self.base_uv = ls, lc
        p0, _, _, n0 = shell.frame(*ls.T)
        p1, _, _, n1 = drop.frame(*lc.T)
        for x in (p0, p1, n0, n1):
            x[[0, -1], 0] = 0
        n0, n1 = unit(n0), unit(n1)
        span = np.linalg.norm(p1 - p0, axis=1)[:, None]
        d0, d1 = -out - ((-out) * n0).sum(1)[:, None] * n0, up - (up * n1).sum(1)[:, None] * n1
        d0, d1 = unit(d0) * span * 1.12, unit(d1) * span * 1.12

        def at(x):
            x3 = x ** 3
            h0 = 1 - x3 * (10 - 15 * x + 6 * x * x)
            return h0 * p0 + (1 - h0) * p1 + (x - x3 * (6 - 8 * x + 3 * x * x)) * d0 - x3 * (4 - 7 * x + 3 * x * x) * d1
        self.setting_at, self.setting_n = at, (n0, n1)
        self.setting_c, self.setting_t, self.setting_out = c, t, out

    def setting(self):
        """The fillet as a mesh, open towards the shell, rolled in towards the glass, cut where a shut line crosses it."""
        q, at, (n0, n1) = self.q, self.setting_at, self.setting_n
        xs = np.linspace(0, 1, q.pick(8, 4, 3))
        g = np.stack([at(x) for x in xs], 1)
        wide = np.concatenate([g[1:2] * [-1, 1, 1], g, g[-2:-1] * [-1, 1, 1]])
        along = (wide[2:] - wide[:-2])
        e = 1e-3
        across = np.stack([at(min(x + e, 1)) - at(max(x - e, 0)) for x in xs], 1)
        n = np.cross(across, along)
        n = unit(n * np.sign((n * n0[:, None]).sum(2, keepdims=True)))
        n[:, 0], n[:, -1] = n0, n1
        # Rolled rim beside the glass and the wall of the well under the engine cover
        d1 = unit(at(1) - at(1 - e))
        r = q.pick(.0026, .0026, 0)
        well = np.where(g[:, -1, 1] < -.40, .052, .012)[:, None]
        cols, nors = [g[:, i] for i in range(len(xs))], [n[:, i] for i in range(len(xs))]
        for th in q.pick((45, 90), (90,), (90,)):
            s, c = np.sin(np.radians(th)), np.cos(np.radians(th))
            cols.append(g[:, -1] + d1 * r * s - n1 * r * (1 - c))
            nors.append(unit(n1 * c + d1 * s))
        # The wall below the rim is dark: paint would show between the barbs and through the glass
        drop = _sheet(np.stack([cols[-1], cols[-1] - n1 * well], 1), np.stack([nors[-1], nors[-1]], 1), np.zeros((len(g), 2, 2)), 'interior')
        p, n = np.stack(cols, 1), np.stack(nors, 1)
        u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g[:, 0], axis=0), axis=1))])
        v = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=1), axis=2).mean(0))])
        uv = np.stack(np.meshgrid(u, v, indexing='ij'), 2)
        cuts = self.gaps if q.gaps else []
        parts = [drop]
        bounds = [0.] + cuts + [u[-1]]
        gap = .0044                 # inset and round of the shut lines of the shell
        for k, (a, b) in enumerate(zip(bounds[:-1], bounds[1:])):
            a, b = a + (gap if k else 0), b - (gap if k < len(bounds) - 2 else 0)
            w = np.concatenate([[a], u[(u > a + .004) & (u < b - .004)], [b]])
            pick = lambda f: np.stack([np.stack([np.interp(w, u, f[:, j, i]) for i in range(f.shape[2])], 1) for j in range(f.shape[1])], 1)
            pp, nn, tt = pick(p), unit(pick(n)), pick(uv)
            m = _sheet(pp, nn, tt, 'paint')
            dist = np.full(len(w), np.inf)
            if k:
                dist = np.minimum(dist, w - a)
            if k < len(bounds) - 2:
                dist = np.minimum(dist, b - w)
            m.line = np.repeat(.5 + .5 * np.minimum(dist / LINE_REACH, 1), pp.shape[1])
            parts.append(m)
            for on, i in ((k > 0, 0), (k < len(bounds) - 2, -1)):
                if on:
                    # The same section as the slits of the shell: a small round, then a wall that meets its neighbour at the bottom
                    over = unit(pp[i] - pp[1 if i == 0 else -2])
                    rows = [pp[i], pp[i] + over * gap / 2 - nn[i] * gap / 2, pp[i] + over * gap - nn[i] * (.011 + gap / 2)]
                    wall = face(_sheet(np.stack(rows), np.stack([nn[i]] * 3), np.stack([tt[i] + [d, 0] for d in (0, .003, .014)]), 'paint'), over.mean(0))
                    wall.n = np.vstack([nn[i]] * 3)
                    wall.line = np.concatenate([np.full(pp.shape[1], .5), np.zeros(2 * pp.shape[1])])
                    parts.append(wall)
        return parts

    def along_setting(self, uv):
        """Run length on the outer border of the setting nearest to a point of the shell."""
        p0 = self.setting_at(0)
        u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p0, axis=0), axis=1))])
        q = resample(np.column_stack([p0, u]), .002)
        x = self.shell_skin.p(uv[:1], uv[1:2])[0]
        return float(q[np.linalg.norm(q[:, :3] - x, axis=1).argmin(), 3])

    # -------------------------------------------------------------------------------- shell
    def lamp_axis(self, s, k):
        """Point of the lamp in top view: s runs from the round front to the needle, k from the inner (-1) to the outer (1) edge."""
        line, half = S.LAMP
        t = np.linspace(0, 1, len(line))
        c = through(line, 200)
        n = np.linspace(0, 1, 200)
        g = unit(np.gradient(c, axis=0))
        s = np.atleast_1d(np.asarray(s, float))
        p = np.stack([np.interp(s, n, c[:, i]) for i in (0, 1)], 1)
        d = unit(np.stack([np.interp(s, n, g[:, i]) for i in (0, 1)], 1))
        w = np.interp(s, np.linspace(0, 1, 60), np.maximum(spline1d(t[1:], half[1:], np.linspace(0, 1, 60)), .001))
        w = w * np.sqrt(np.clip(1 - (1 - np.clip(s / .16, 0, 1)) ** 2, 0, 1))
        side = np.stack([-d[:, 1], d[:, 0]], 1)
        side *= np.where(side[:, :1] > 0, 1, -1)
        return p + side * (w * np.asarray(k, float).reshape(-1))[:, None]

    def _inlay(self):
        """Outline of the dark feather with the eye spots: it follows the streamline that meets the foot of the fin."""
        sh, q = self.shell_skin, self.q
        self.eye_row = row = float(sh.locate([S.FIN['front']], TOP, top_on)[0, 1])
        ys, rs = np.array(S.EYES).T
        y = np.linspace(*S.INLAY, q.pick(34, 14, 7))
        k = np.interp(y, [S.INLAY[0], S.INLAY[0] + .03, *ys, S.INLAY[1]], [.006, .020, *(rs * 1.55 + .0045), .0006])
        u = np.array([edge_u(sh, row, t) for t in y])
        _, _, pv, _ = sh.frame(u, np.full(len(u), row))
        dv = k / np.linalg.norm(pv, axis=1)
        return np.vstack([np.stack([u, row + dv], 1), np.stack([u, row - dv], 1)[::-1]])

    def _join(self, tip, near, k):
        """Last stretch of a shut line: from its end `tip` in one bend to vertex k of the setting, which it meets square on."""
        sh = self.shell_skin
        a, b = sh.p(*np.array([tip, near]).T)
        c = self.setting_at(0)[k]
        size = np.linalg.norm(c - a)
        d0, d1 = unit(a - b) * size, -self.setting_out[k] * size
        t = np.linspace(0, 1, 9)[1:-1, None]
        p = (1 + 2 * t) * (1 - t) ** 2 * a + t * (1 - t) ** 2 * d0 + t * t * (3 - 2 * t) * c + t * t * (t - 1) * d1
        uv = np.vstack([sh.nearest(p), self.foot_uv[k]])
        return np.vstack([uv, uv[-1] + (uv[-1] - uv[-2]) * .15])

    def _panels(self):
        q, sh = self.q, self.shell_skin
        step = q.step
        nv, nu = sh.nv - 1., sh.nu - 1.
        _, yf, zf, _ = S.WHEELS['F']
        th = np.arange(np.radians(-60), np.radians(240), q.arc)
        arch = opening(sh, np.stack([yf + S.ARCH['F'] * np.cos(th), zf + S.ARCH['F'] * np.sin(th)], 1), True)
        spat = opening(sh, S.fairing(np.arange(np.radians(-50), np.radians(230), q.arc)), False)
        s = np.unique(np.concatenate([.16 * (1 - np.cos(np.linspace(0, np.pi / 2, q.pick(9, 5, 3)))), np.linspace(.16, 1, q.pick(20, 9, 4))]))
        ring = np.vstack([self.lamp_axis(s, np.full(len(s), -1.)), self.lamp_axis(s[-1:0:-1], np.full(len(s) - 1, 1.))])
        lamp = sh.locate(ring, TOP, top_on)
        self.lamp_uv = lamp
        mouth = sh.locate(resample(rounded(*S.MOUTH, closed=False), step), FRONT, FACE)
        mouth[[0, -1], 1] = nv
        self.mouth_uv = mouth
        gill = sh.locate(resample(rounded(*S.GILL, step=.006), step * .7, True), FRONT, FACE)
        self.gill_uv = gill
        foot = self.foot_uv
        # The slot that carries the tail light on along the shoulder line
        y0 = float(sh.p([nu], [3.])[0, 1])
        ys = np.linspace(y0, S.NEEDLE, q.pick(28, 8, 4))
        us = np.array([edge_u(sh, 3, y) for y in ys])
        us[0] = nu
        z = sh.p(us, np.full(len(us), 3.))[:, 2]
        h = S.SLOT * np.sqrt(np.linspace(1, 0, len(ys)))
        hi = sh.locate(np.stack([ys, z + h], 1), SIDE, side_on)
        lo = sh.locate(np.stack([ys, z - h], 1), SIDE, side_on)
        for e in (hi, lo):
            e[0, 0] = nu
        self.slot_u, self.slot_rims = us, (hi.copy(), lo.copy())
        slot = np.vstack([hi, lo[-2::-1]])
        cuts = {'inlay': (self._inlay(), True), 'arch': (arch, False), 'spat': (spat, False), 'foot': (foot, False), 'lamp': (lamp, True), 'mouth': (mouth, False),
                'gill': (gill, True), 'slot': (slot, False)}
        rails = []
        line = np.stack([us, np.full(len(us), 3.)], 1)
        for d in q.pick((.007, .017, .032), (), ()):            # rows that run along the slot keep the light on its rim calm
            for side in (1, -1):
                rail = sh.locate(np.stack([ys, z + side * (h + d)], 1), SIDE, side_on)
                rail[0, 0] = nu
                # Near the tail the shoulder turns flat: what lies on the deck there is no neighbour of the slot any more.
                far = np.linalg.norm(sh.p(*rail.T) - sh.p(*line.T), axis=1) > 1.6 * (h + d)
                first = np.nonzero(far)[0].max() + 1 if far.any() else 0
                if len(rail) - first > 2:
                    rails.append(rail[first:])
        guides = [halo(sh, 'F', q, d) for d in q.pick((.014, .028, .046), (.04,), ())]
        at = lambda pt, view, on: tuple(sh.locate([pt], view, on)[0])
        seeds = {'shell': [at((.2, .45), SIDE, side_on)]}
        self.gaps = []
        if q.gaps:
            seeds = {'door': [at((.2, .45), SIDE, side_on)], 'body': [at((-.70, .30), SIDE, side_on)], 'hood': [at((.15, 1.75), TOP, top_on)],
                     'fairing': [at((-1.39, .58), SIDE, side_on)]}
            line = sh.locate(resample(rounded(*S.DOOR, closed=False), step), SIDE, side_on)
            ends = []
            for tip, near, y in ((line[0], line[1], .690), (line[-1], line[-2], -.480)):
                # From the shoulder to the glass the line crosses the car at right angles to it.
                k = np.abs(self.setting_at(0)[:, 1] - y).argmin()
                goal = foot[k]
                ends.append(self._join(tip, near, k))
                self.gaps.append(self.along_setting(goal))
            cuts['door'] = (np.vstack([ends[0][::-1], line, ends[1]]), False)
            hood = resample(centred(S.HOOD[::-1])[::-1], step)
            uv = sh.locate(hood, TOP, top_on)
            uv[-1, 1] = nv
            k = np.linalg.norm(self.setting_at(0)[:, :2] - hood[0], axis=1).argmin()
            goal = foot[k]
            uv = np.vstack([self._join(uv[0], uv[1], k)[::-1], uv])
            cuts['hood'] = (uv, False)
            self.gaps.append(self.along_setting(goal))
            self.gaps.sort()
            pan = sh.locate(resample(through(S.PANEL, 80), step), SIDE, side_on)
            for i, j in ((0, 1), (-1, -2)):
                pan[i] += (pan[i] - pan[j]) * (pan[i, 1] / max(pan[j, 1] - pan[i, 1], 1e-6))
                pan[i, 1] = 0
            cuts['panel'] = (pan, False)
        seeds['inlay'] = [(edge_u(sh, 5, S.EYES[2][0]), self.eye_row)]
        seeds['lamp'] = [tuple(sh.locate(self.lamp_axis([.4], [0.]), TOP, top_on)[0])]
        seeds['mouth'] = [at((.10, .26), FRONT, FACE)]
        seeds['gill'] = [tuple(sh.locate([np.mean([S.GILL[0][2], S.GILL[0][4]], 0)], FRONT, FACE)[0])]
        self.fp = trim(sh, q.us, q.vs, cuts, seeds, guides, rails)

    def shell(self):
        q = self.q
        gap = Edge(.0022, .0022, .011, 1, lean=-.2, line=True) if q.gaps else None
        lip = Edge(0, .0045, .030, q.pick(3, 1, 1)) if q.lod < 2 else Edge(0, .004, .026, 1)
        open_ = lambda r, d: Edge(0, r, d, q.pick(2, 1, 1))
        style = {'*': gap, 'v1': None, 'u0': open_(.006, .030), 'u1': open_(.0028, .020), 'v0': open_(.004, .022), 'arch': lip, 'spat': Edge(0, .0045, .016, q.pick(3, 1, 1)),
                 'foot': None, 'lamp': open_(.0020, .012), 'mouth': open_(.0045, .012), 'gill': open_(.0035, .012), 'inlay': Edge(.0004, .0010, .005, 1), 'slot': Edge(0, .0018, .016, 1)}
        return [p.mesh(style) for n, p in self.fp.items() if n not in ('lamp', 'mouth', 'gill', 'inlay')]

    def inlay(self):
        return [self.fp['inlay'].mesh({'*': Edge(.0004, .0010, .005, 1)}, 'paint_dark')]

    # -------------------------------------------------------------------------------- canopy
    def _canopy(self):
        q, drop = self.q, self.drop
        step = q.step
        nv = drop.nv - 1.
        base = self.base_uv
        line = lambda uv, a: (uv.__setitem__((0, 1), a), uv)[1]
        middle = lambda c: drop.locate(resample(centred(c), step), TOP, top_on)
        screen = middle(S.SCREEN[::-1])
        screen[0, 1] = nv
        feather = middle(S.FEATHER)
        feather[0, 1] = nv
        window = drop.locate(resample(through(S.WINDOW, 80), step), SIDE, FLANK)
        cuts = {'base': (base, False), 'screen': (screen, False), 'feather': (feather, False), 'window': (window, False)}
        at = lambda pt, view, on: tuple(drop.locate([pt], view, on)[0])
        seeds = {'screen': [at((.15, .75), TOP, top_on)], 'roof': [at((.15, -.1), TOP, top_on)], 'feather': [at((.12, -1.2), TOP, top_on)],
                 'window': [at((.10, .90), SIDE, FLANK)]}
        if q.lod < 2:
            pillar = drop.locate(resample(through(S.PILLAR, 30), step), SIDE, FLANK)
            cuts['pillar'] = (pillar, False)
            seeds['quarter'] = [at((-.60, .87), SIDE, FLANK)]
        self.cp = trim(drop, q.cu, q.cv, cuts, seeds)

    def glass(self):
        e = Edge(.0016, 0, 0) if self.q.gaps else None
        style = {'*': e, 'v1': None, 'base': None}
        return [self.cp[n].mesh(style, 'glass') for n in ('screen', 'window', 'quarter') if n in self.cp]

    def roof(self):
        q = self.q
        e = Edge(.0016, .0020, .008, 1) if q.gaps else None
        return [self.cp['roof'].mesh({'*': e, 'v1': None, 'base': None, 'feather': q.pick(Edge(0, .004, .052, 2), Edge(0, .004, .040, 1), Edge(0, .003, .012, 1))}, 'paint_dark')]


def _sheet(p, n, uv, mat):
    """Grid of points with given normals, turned so that the triangles face along them."""
    a, b = p.shape[:2]
    k = (np.arange(a - 1)[:, None] * b + np.arange(b - 1)).ravel()
    f = np.vstack([np.stack([k, k + 1, k + b], 1), np.stack([k + 1, k + b + 1, k + b], 1)])
    q, m = p.reshape(-1, 3), n.reshape(-1, 3)
    c = np.cross(q[f[:, 1]] - q[f[:, 0]], q[f[:, 2]] - q[f[:, 0]])
    if (c * m[f[:, 0]]).sum() < 0:
        f = f[:, ::-1]
    return Mesh(q, m, f[np.linalg.norm(c, axis=1) > 1e-13], uv.reshape(-1, 2), mat)
