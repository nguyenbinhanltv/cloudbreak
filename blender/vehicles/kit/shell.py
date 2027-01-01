"""The outer skin of a kit car: panels, the setting of the canopy, glass, roof. The cut lines come from the car's own `shape`."""
import numpy as np
import shape as S
from body import halo, side_on, top_on
from hull import FACE, FLANK, Hull
from surf import FRONT, SIDE, TOP, Edge, centred, resample, rounded, through, trim

VIEWS = {'side': (SIDE, side_on), 'top': (TOP, top_on), 'front': (FRONT, FACE)}


def opening(skin, points):
    """A wheel opening given in side view, as a line from border to border: the sill, or in front the lip under the nose where that is nearer."""
    uv = skin.locate(points, SIDE, side_on)
    miss = np.linalg.norm(skin.p(uv[:, 0], uv[:, 1])[:, [1, 2]] - points, axis=1)
    ok = np.nonzero((miss < 5e-4) & (uv[:, 1] > .02) & (uv[:, 0] > .02))[0]
    uv = uv[ok[0]:ok[-1] + 1]

    def end(a, b):
        k = [a[i] / (a[i] - b[i]) if b[i] > a[i] else -np.inf for i in (0, 1)]      # steps back beyond a, so below 0
        i = int(np.argmax(k))
        e = a + (b - a) * k[i]
        e[i] = 0
        return e
    return np.vstack([end(uv[0], uv[1]), uv, end(uv[-1], uv[-2])])


class Shell(Hull):
    """
    `S.CUTS`: {name: (view, outline, corner radii or None, seed)} closed openings and loose panels, right half. An outline of the
    front or top view that starts and ends at x = 0 reaches over the middle of the car; one named in `S.TO_LIP` starts there and ends at
    the lip under the nose. `S.LOOSE` names those that are panels, not holes, `S.MATS` the panels of another material than paint.
    """

    def _outline(self, name, view, pts, radii):
        q, sh = self.q, self.shell_skin
        v, on = VIEWS[view]
        pts = np.asarray(pts, float)
        lip = pts[0][0] == 0 and getattr(S, 'TO_LIP', None) is not None and name in S.TO_LIP
        open_ = lip or view != 'side' and pts[0][0] == 0 and pts[-1][0] == 0
        fine = q.step * .7
        line = rounded(pts, radii if radii is not None else [0.] * len(pts), .008, closed=not open_)
        uv = sh.locate(resample(line, fine, not open_), v, on)
        if open_:
            uv[[0, -1] if not lip else [0], 1] = sh.nv - 1
            if lip:
                uv[-1, 0] = 0
        return uv, not open_

    def _panels(self):
        q, sh = self.q, self.shell_skin
        step, nv, nu = q.step, sh.nv - 1., sh.nu - 1.
        arcs = {}
        for w in 'FR':
            _, y, z, _ = S.WHEELS[w]
            th = np.arange(np.radians(-60), np.radians(240), q.arc)
            arcs[w] = opening(sh, np.stack([y + S.ARCH[w] * np.cos(th), z + S.ARCH[w] * np.sin(th)], 1))
        foot = self.foot_uv
        cuts = {'archF': (arcs['F'], False), 'archR': (arcs['R'], False), 'foot': (foot, False)}
        at = lambda pt, view: tuple(sh.locate([pt], *VIEWS[view])[0])
        seeds = {'body': [at((-.62, .34), 'side')]}
        self.outline = {}
        if getattr(S, 'LAMP', None):
            s = np.unique(np.concatenate([.16 * (1 - np.cos(np.linspace(0, np.pi / 2, q.pick(9, 5, 3)))), np.linspace(.16, 1, q.pick(20, 9, 4))]))
            ring = np.vstack([self.lamp_axis(s, np.full(len(s), -1.)), self.lamp_axis(s[-1:0:-1], np.full(len(s) - 1, 1.))])
            self.lamp_uv = sh.locate(ring, TOP, top_on)
            cuts['lamp'] = (self.lamp_uv, True)
            seeds['lamp'] = [tuple(sh.locate(self.lamp_axis([.4], [0.]), TOP, top_on)[0])]
        for name, (view, pts, radii, seed) in S.CUTS.items():
            if q.lod == 2 and name in getattr(S, 'NEAR_ONLY', ()):
                continue
            uv, closed = self._outline(name, view, pts, radii)
            self.outline[name] = uv
            cuts[name] = (uv, closed)
            seeds[name] = [at(seed, view)]
        self.gaps = []
        if q.gaps:
            seeds['door'] = [at(S.DOOR_SEED, 'side')]
            line = sh.locate(resample(rounded(*S.DOOR, closed=False), step), SIDE, side_on)
            ends = []
            for tip, near, y in ((line[0], line[1], S.DOOR_TO[0]), (line[-1], line[-2], S.DOOR_TO[1])):
                k = np.abs(self.setting_at(0)[:, 1] - y).argmin()
                ends.append(self._join(tip, near, k))
                self.gaps.append(self.along_setting(foot[k]))
            cuts['door'] = (np.vstack([ends[0][::-1], line, ends[1]]), False)
            hood = resample(centred(S.HOOD[::-1])[::-1], step)
            uv = sh.locate(hood, TOP, top_on)
            uv[-1, 1] = nv
            k = np.linalg.norm(self.setting_at(0)[:, :2] - hood[0], axis=1).argmin()
            uv = np.vstack([self._join(uv[0], uv[1], k)[::-1], uv])
            cuts['hood'] = (uv, False)
            self.gaps.append(self.along_setting(foot[k]))
            self.gaps.sort()
            seeds['hood'] = [at(S.HOOD_SEED, 'top')]
        guides = [halo(sh, w, q, d) for w in 'FR' for d in q.pick((.014, .030), (.04,), ())]
        # Rows along the lower border of the shoulder: where a wheel opening or an intake comes near, the light on it stays calm.
        # They lie on the columns of the grid, so that the triangles between them stay regular.
        a, b = getattr(S, 'CALM', (10., 17.6))
        us = q.us[(q.us > a) & (q.us < b)]
        rails = [np.column_stack([us, np.full(len(us), v)]) for v in q.pick((2.72, 2.84, 2.92, 2.97, 3.03), (2.70, 2.9), ())]
        self.fp = trim(sh, q.us, q.vs, cuts, seeds, guides, rails)

    def style(self):
        """Edges of the panels: shut lines between them, rolled rims round openings."""
        q = self.q
        gap = Edge(.0022, .0022, .011, 1, lean=-.2, line=True) if q.gaps else None
        lip = Edge(0, .0045, .030, q.pick(3, 1, 1)) if q.lod < 2 else Edge(0, .004, .026, 1)
        rim = lambda r, d: Edge(0, r, d, q.pick(2, 1, 1))
        out = {'*': gap, 'v1': None, 'u0': rim(.006, .030), 'u1': rim(.0028, .020), 'v0': rim(.004, .022), 'archF': lip, 'archR': lip, 'foot': None, 'lamp': rim(.0020, .012)}
        for name in S.CUTS:
            out[name] = gap if name in getattr(S, 'LOOSE', ()) else rim(.0042, .014)
        return out

    def shell(self):
        hole = [n for n in S.CUTS if n not in getattr(S, 'LOOSE', ())] + ['lamp']
        mats, style = getattr(S, 'MATS', {}), self.style()
        return [p.mesh(style, mats.get(n, 'paint')) for n, p in self.fp.items() if n not in hole]

    def _canopy(self):
        q, drop = self.q, self.drop
        step, nv = q.step, drop.nv - 1.
        middle = lambda c: drop.locate(resample(centred(c), step), TOP, top_on)
        screen, cover = middle(S.SCREEN[::-1]), middle(S.COVER)
        screen[0, 1] = cover[0, 1] = nv
        window = drop.locate(resample(through(S.WINDOW, 80), step), SIDE, FLANK)
        cuts = {'base': (self.base_uv, False), 'screen': (screen, False), 'feather': (cover, False), 'window': (window, False)}
        at = lambda pt, view, on: tuple(drop.locate([pt], view, on)[0])
        ym, yr, yc = S.SEEDS
        seeds = {'screen': [at((.15, ym), TOP, top_on)], 'roof': [at((.15, yr), TOP, top_on)], 'feather': [at((.10, yc), TOP, top_on)],
                 'window': [at(S.WINDOW_SEED, SIDE, FLANK)]}
        self.cp = trim(drop, q.cu, q.cv, cuts, seeds)

    def roof(self):
        q = self.q
        e = Edge(.0016, .0020, .008, 1) if q.gaps else None
        return [self.cp['roof'].mesh({'*': e, 'v1': None, 'base': None, 'feather': q.pick(Edge(0, .004, .040, 2), Edge(0, .004, .030, 1), Edge(0, .003, .012, 1))}, S.ROOF)]
