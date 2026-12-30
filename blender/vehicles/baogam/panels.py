"""Outer panels, cabin and glass of BÁO GẤM. Everything is built for the right half and mirrored later."""
import numpy as np
import shape as S
import rosette
from body import Detail as Base, crossing, halo, side_on, top_on
from margin import roomy
from surf import FRONT, SIDE, TOP, Edge, Mesh, resample, rounded, smooth, through, trim, unit

FACE = lambda p, n: (n[:, 1] > .10) & (p[:, 1] > 1.35)


class Detail(Base):
    def __init__(self, lod):
        super().__init__(lod)
        self.step = (.028, .066, .150)[lod]
        self.us = np.linspace(0, S.NU - 1, (82, 42, 21)[lod])
        crease = [2.72, 2.84, 2.92, 2.97, 3, 3.03, 3.08, 3.16, 3.28] if lod == 0 else [2.9, 3, 3.12] if lod == 1 else [3]
        self.vs = np.concatenate([np.linspace(0, 2.55, (7, 4, 3)[lod]), crease, np.linspace(3.45, S.NV - 1, (20, 12, 7)[lod])])


def on(skin, uv, d=0.0):
    """Points at depth d (positive outwards) of a skin."""
    uv = np.asarray(uv, float)
    p, _, _, n = skin.frame(uv[:, 0], uv[:, 1])
    return p + n * np.asarray(d).reshape(-1, 1)


def ends(uv, a, b):
    uv[0, 1], uv[-1, 1] = a, b
    return uv


def arch(skin, w, q):
    """Wheel opening as an open line. It ends on the sill, at the front of the car on the chin line."""
    _, yc, zc, _ = S.WHEELS[w]
    r = S.ARCH[w]
    th = np.linspace(-np.pi / 2, 1.5 * np.pi, 7201)
    y, z = yc + r * np.cos(th), zc + r * np.sin(th)
    e = skin.p(np.linspace(0, skin.nu - 1, 1200), np.zeros(1200))
    o = np.argsort(e[:, 1])
    chin = float(e[0, 2])
    low = np.where(y > yc, chin, np.interp(y, e[o, 1], e[o, 2])) if w == 'F' else np.interp(y, e[o, 1], e[o, 2])
    ok = np.nonzero(z > low + 1e-4)[0]
    t = np.linspace(th[ok[0]], th[ok[-1]], int(np.ceil((th[ok[-1]] - th[ok[0]]) / q.arc)) + 1)
    uv = skin.locate(np.stack([yc + r * np.cos(t), zc + r * np.sin(t)], 1), SIDE, side_on)
    uv[0, 0 if w == 'F' else 1] = 0
    uv[-1, 1] = 0
    return uv


class Fillet:
    """Hollow between two skins along their intersection, tangent to both. The radius may run out to nothing."""

    def __init__(self, a, b, foot, reach_a, reach_b, away_a, away_b):
        t = unit(np.gradient(foot, axis=0))
        self.sides = []
        for skin, reach, away in ((a, reach_a, away_a), (b, reach_b, away_b)):
            n = skin.frame(*skin.nearest(foot).T)[3]
            d = unit(np.cross(n, t))
            d *= np.sign((d @ np.asarray(away, float)).sum())
            uv = skin.nearest(foot + d * reach[:, None])
            p, _, _, n = skin.frame(uv[:, 0], uv[:, 1])
            along = unit(np.gradient(p, axis=0))
            back = unit(np.cross(n, along))
            back *= np.sign((back * -d).sum(1))[:, None]        # on the skin, towards the other one
            self.sides.append((uv, p, n, back))
        self.reach = np.maximum(reach_a, reach_b)

    def mesh(self, mat, k, keep):
        """`keep` selects the stretch of stations where there is something to round."""
        (_, pa, na, ta), (_, pb, nb, tb) = [tuple(x[keep] for x in s) for s in self.sides]
        size = np.linalg.norm(pb - pa, axis=1)[:, None] * 1.15
        s = np.linspace(0, 1, k + 1)[None, :, None]
        a, b, da, db = pa[:, None], pb[:, None], (ta * size)[:, None], (-tb * size)[:, None]
        s3 = s ** 3
        h0, h1, h2 = 1 - s3 * (10 - 15 * s + 6 * s * s), s - s3 * (6 - 8 * s + 3 * s * s), -s3 * (4 - 7 * s + 3 * s * s)
        p = h0 * a + (1 - h0) * b + h1 * da + h2 * db
        across, along = np.gradient(p, axis=1), np.gradient(p, axis=0)
        n = unit(np.cross(along, across))
        n *= np.sign((n[:, k // 2] * (na + nb)).sum())
        n[:, 0], n[:, -1] = na, nb
        w = k + 1
        i, j = np.meshgrid(np.arange(len(p) - 1), np.arange(k), indexing='ij')
        q = (i * w + j).ravel()
        f = np.concatenate([np.stack([q, q + w, q + w + 1], 1), np.stack([q, q + w + 1, q + 1], 1)])
        v = p.reshape(-1, 3)
        run = np.cumsum(np.r_[0, np.linalg.norm(np.diff(pa, axis=0), axis=1)])
        m = Mesh(v, n.reshape(-1, 3), f, np.stack([np.repeat(run, w), np.tile(np.linspace(0, .1, w), len(p))], 1), mat)
        c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        if (c * m.n[f[:, 0]]).sum() < 0:
            m.f = m.f[:, ::-1]
        size = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
        m.f = m.f[size > 1e-10]
        return m


class Body:
    def __init__(self, q):
        self.q = q
        self.skin, self.cab = S.shell(), S.canopy()
        # Names under which the shared parts of the toolkit look for the shell.
        self.front = self.rear = self.skin
        self._footprint()
        self._shell()
        self._cabin()

    # -------------------------------------------------------------------------------- where cabin and shell meet
    def _footprint(self):
        shell, cab, q = self.skin, self.cab, self.q
        r = S.RAIL_ROW
        nu, nv = cab.nu - 1, cab.nv - 1
        a = crossing(cab, shell, np.linspace(nv, r + .02, 26), (0, 2.6), 'u')            # windscreen base, centre outwards
        c = crossing(cab, shell, np.linspace(r + .02, nv, 20), (nu, nu - 3.2), 'u')      # rear window base, outwards in
        u = np.linspace(a[-1, 0] + .06, c[0, 0] - .06, 74)
        b = crossing(cab, shell, u, (0, r + .3), 'v')                                    # belt
        uv = np.vstack([a, b, c])
        p = cab.p(uv[:, 0], uv[:, 1])
        p[0, 0] = p[-1, 0] = 0
        self.n_front, self.n_rear = len(a), len(c)
        self.screen_foot = a
        fine = resample(p, .010)
        self.foot = fine
        foot = resample(p, q.step * .85)
        # The rear pillar flows into the shoulder: the hollow opens behind the side window and closes at the rear glass.
        y = foot[:, 1]
        cr = p[-len(c), :]
        side = np.abs(foot[:, 0]) > cr[0] - .004
        reach = np.where(side, smooth(-.62, -1.12, y) * (1 - smooth(cr[1] + .235, cr[1] + .015, y) * .80), 0)
        behind = foot[:, 1] < cr[1] + .02
        reach = np.where(behind, .20 * np.clip((foot[:, 0] - cr[0] + .16) / .16, 0, 1) ** 2, reach)
        if q.lod == 2:
            reach = reach * 0
        self.reach = reach
        self.fillet = Fillet(shell, cab, foot, reach * .072 + 1e-6, reach * .078 + 1e-6, (.6, -.5, -.5), (-.5, 0, 1))
        self.open = np.nonzero(reach > .012)[0]
        self.shell_foot = self.fillet.sides[0][0].copy()
        self.shell_foot[0, 1] = self.shell_foot[-1, 1] = S.NV - 1
        cab_foot = self.fillet.sides[1][0].copy()
        # Where glass meets the shell it dips a little below it.
        dip = 1 - smooth(.0, .06, reach)
        ahead = np.arange(len(foot)) < len(foot) / 2
        near_top = smooth(r - .6, r + .6, cab_foot[:, 1])
        cab_foot[:, 0] += dip * near_top * np.where(ahead, -.07, .07)
        cab_foot[:, 1] -= dip * (1 - near_top) * .10
        cab_foot[0, 1] = cab_foot[-1, 1] = nv
        cab_foot[:, 0] = np.clip(cab_foot[:, 0], 1e-3, nu - 1e-3)
        cab_foot[:, 1] = np.maximum(cab_foot[:, 1], 1e-3)
        self.cab_foot = cab_foot

    # -------------------------------------------------------------------------------- shell
    def _loops(self, group, view, where):
        """Rosette cells as closed cuts: {name: uv}, and the seeds of their islands."""
        cuts, seeds = {}, {}
        for i, (loop, core) in enumerate(group):
            cuts[f'cell{i}'] = (self.skin.locate(loop, view, where), True)
            if core is not None:
                cuts[f'core{i}'] = (self.skin.locate(core, view, where), True)
                seeds[f'core{i}'] = [tuple(self.skin.locate([core.mean(0)], view, where)[0])]
        return cuts, seeds

    def _shell(self):
        q, k = self.q, self.skin
        step, top = q.step, S.NV - 1
        at = lambda pt, view, where: tuple(k.locate([pt], view, where)[0])
        lamp = S.lamp(q.pick(66, 36, 20))
        self.lamp_uv = lamp
        mouth = k.locate(resample(rounded(*S.MOUTH, closed=False), step * .8), FRONT, FACE)
        self.mouth_uv = ends(mouth, top, top)
        cuts = {
            'archF': (arch(k, 'F', q), False), 'archR': (arch(k, 'R', q), False),
            'lamp': (lamp, True), 'mouth': (self.mouth_uv, False), 'foot': (self.shell_foot, False),
        }
        rails = [halo(k, w, q, d) for w in 'FR' for d in q.pick((.0108, .0138, .0168), (), ())]
        guides = [halo(k, w, q, d) for w in 'FR' for d in q.pick((.030, .055), (.04,), ())]
        blade = resample(rounded(*S.BLADE, closed=False), step)
        blade = k.locate(blade, TOP, top_on)
        blade[0, 1], blade[-1, 0] = top, S.NU - 1
        self.blade_uv = blade
        cuts['blade'] = (blade, False)
        seeds = {'lamp': [tuple(lamp.mean(0))], 'mouth': [at((.15, .33), FRONT, FACE)], 'blade': [at((.2, -1.93), TOP, top_on)]}
        if q.lod < 2:
            self.duct_uv = k.locate(resample(rounded(*S.DUCT), step * .6, True), FRONT, FACE)
            cuts['duct'] = (self.duct_uv, True)
            seeds['duct'] = [at((.735, .34), FRONT, FACE)]
        if q.gaps:
            door = k.locate(resample(rounded(*S.DOOR, closed=False), step), SIDE, side_on)
            cuts['door'] = (np.vstack([[[door[0, 0], top - 2.6]], door, [[door[-1, 0], top - 2.6]]]), False)
            mid = lamp.mean(0)
            hood = k.locate(resample(rounded(*S.HOOD, closed=False), step), TOP, top_on)
            tip = lamp[np.argmin(np.abs(lamp[:len(lamp) // 2, 1] - hood[-1, 1]))]
            cuts['hood'] = (np.vstack([hood[:-2], through(np.vstack([hood[-3], hood[-1], tip + (mid - tip) * .2]), 6)[1:]]), False)
            inner = lamp[np.argmax(lamp[:, 1])]
            v = np.linspace(inner[1] - .15, top, 24)
            cuts['nose'] = (np.stack([S.NOSE_U + (inner[0] - S.NOSE_U) * smooth(10.6, inner[1], v), v], 1), False)
            outer = lamp[np.argmin(lamp[:, 1])]
            line = k.locate(resample(through(S.BUMPER, 20), step), SIDE, side_on)
            line = line[line[:, 1] < outer[1] - .05]
            cuts['bumper'] = (np.vstack([outer + (mid - outer) * .05, line]), False)
            seam = k.locate(resample(through(S.SEAM, 30), step), SIDE, side_on)
            seam[-1, 0] = S.NU - 1
            cuts['seam'] = (seam, False)
            loops, islands = self._loops(self.cells(), SIDE, side_on)
            cuts.update(loops)
            seeds.update(islands)
            for name, line in (('flap', S.FLAP), ('handle', S.HANDLE)):
                cuts[name] = (k.locate(resample(rounded(*line), step * .5, True), SIDE, side_on), True)
                seeds[name] = [at(np.mean(line[0], 0), SIDE, side_on)]
            seeds.update(hood=[at((.20, 1.4), TOP, top_on)], door=[at((.1, .45), SIDE, side_on)], bumper=[at((.2, .50), FRONT, FACE)],
                         fender=[at((.70, 1.0), TOP, top_on)], corner=[at((-1.72, .50), SIDE, side_on)])
        else:
            seeds['shell'] = [at((.20, 1.4), TOP, top_on)]
        self.sp = trim(k, *roomy(k, q.us, q.vs, cuts), cuts, seeds, guides, rails)

    @staticmethod
    def cells():
        """Vent behind the front wheel, side view (y, z): the cells shrink away from the wheel."""
        outline = [[.815, .262], [.838, .420], [.858, .600], [.800, .632], [.660, .622], [.592, .560], [.575, .430], [.610, .315], [.720, .262]]
        seeds = [[.806, .572], [.722, .588], [.775, .470], [.655, .548], [.690, .450], [.762, .338], [.612, .470], [.655, .352], [.705, .285]]
        return rosette.cells(seeds, outline, .0135, .024, .007, .0165)

    def shell(self):
        q = self.q
        # The flanges lean towards each other and meet at the bottom, so that no light comes through.
        gap = Edge(.0021, .0021, .011, 1, lean=-.2, line=True) if q.gaps else None
        lip = Edge(0, .0045, .034, q.pick(3, 1, 1)) if q.lod < 2 else Edge(0, .004, .03, 1)
        style = {'*': gap, 'v1': None, 'u0': Edge(0, .004, .020, q.pick(2, 1, 1)), 'u1': Edge(0, .0030, .030, q.pick(2, 1, 1)),
                 'v0': Edge(0, .003, .020, q.pick(2, 1, 1)), 'archF': lip, 'archR': lip, 'foot': None,
                 'lamp': Edge(.0012, .0024, .012, q.pick(2, 1, 1)), 'mouth': Edge(0, .0075, .040, q.pick(3, 1, 1)), 'duct': Edge(0, .005, .034, q.pick(2, 1, 1)),
                 # Beside the ducktail the panel turns down as deep as the blade is thick: that closes the corner at the tail edge.
                 'blade': Edge(.0021, .0021, .031, 1, line=True) if gap else Edge(0, .002, .02, 1), 'handle': Edge(0, .0016, .010, 1)}
        for i in range(12):
            style[f'cell{i}'], style[f'core{i}'] = Edge(0, .0030, .011, 1), Edge(0, .0026, .008, 1)
        self.style = style
        # The lower half of the tail edge runs on into the bumper without a break.
        out = [p.mesh(style) for n, p in self.sp.items() if n not in ('lamp', 'mouth', 'blade', 'duct', 'handle')]
        if 'handle' in self.sp:
            out.append(self.sp['handle'].mesh({'*': None}, 'paint_dark', offset=-.008))
        if q.lod < 2:
            out.append(self.fillet.mesh('paint', q.pick(9, 4, 2), self._opened()))
        return out

    def _opened(self):
        k = self.open
        return np.arange(max(k[0] - 1, 0), min(k[-1] + 2, len(self.reach)))

    # -------------------------------------------------------------------------------- cabin
    def _cabin(self):
        q, cab = self.q, self.cab
        nu, nv, r = cab.nu - 1, cab.nv - 1, S.RAIL_ROW
        us = np.linspace(0, nu, q.pick(58, 30, 15))
        vs = np.concatenate([np.linspace(0, r - .7, q.pick(9, 5, 3)), np.linspace(r - .5, r + .5, q.pick(9, 4, 2)), np.linspace(r + .7, nv, q.pick(12, 7, 4))])
        step = q.step
        side = lambda p, n: (n[:, 0] > .25) & (p[:, 0] > .4)
        top = lambda p, n: n[:, 2] > .05
        window = cab.locate(resample(rounded(*S.WINDOW), step, True), SIDE, side)
        screen = cab.locate(resample(rounded(*S.SCREEN, closed=False), step), TOP, top)
        screen[0, 1] = nv
        rear = cab.locate(resample(rounded(*S.REAR, closed=False), step), TOP, top)
        rear[0, 1] = nv
        rear = rear[rear[:, 1] < nv + 1]
        cap = cab.locate(resample(through(S.CAP_LINE, 40), step), TOP, top)
        cap[0, 1] = nv
        # From the rail the line drops into the side window.
        goal = cab.locate([[-.215, 1.06]], SIDE, side)[0]
        k = np.linspace(0, 1, q.pick(6, 3, 2))[1:, None]
        cap = np.vstack([cap, cap[-1] + (goal - cap[-1]) * k])
        cuts = {'base': (self.cab_foot, False), 'window': (window, True), 'screen': (screen, False), 'rear': (rear, False), 'cap': (cap, False)}
        at = lambda pt, view, where: tuple(cab.locate([pt], view, where)[0])
        seeds = {'screen': [at((.2, .35), TOP, top)], 'rear': [at((.2, -1.1), TOP, top)], 'window': [at((0, .98), SIDE, side)],
                 'roof': [at((.2, -.3), TOP, top)], 'visor': [at((.2, .075), TOP, top)]}
        if q.lod < 2:
            cuts['pillar'] = (cab.locate(resample(through(S.PILLAR, 30), step), SIDE, side), False)
            seeds['quarter'] = [at((-.65, 1.0), SIDE, side)]
        # Rows beside the border of the side window: it runs close to where the roof rail begins to turn.
        guides = []
        if q.lod == 0:
            turn = np.stack([-np.gradient(window[:, 1]), np.gradient(window[:, 0])], 1)
            at3 = cab.p(*window.T)
            for d in (-.018, -.008, .008, .018):
                e = 1e-3
                k = np.linalg.norm(cab.p(*(window + turn * e).T) - at3, axis=1) / e
                guides.append(window + turn * (d / np.maximum(k, 1e-6))[:, None])
            guides = [np.clip(g, 0, [nu, nv]) for g in guides]
        self.cp = trim(cab, us, vs, cuts, seeds, guides)
        self.panes = {'window': (window, True), 'screen': (screen, False), 'rear': (rear, False)}
        if q.lod == 0:
            # The same panels, coarser, for the inner linings
            thin = lambda uv: uv[np.unique(np.r_[np.arange(0, len(uv), 2), len(uv) - 1])]
            rough = {n: (thin(uv), closed) for n, (uv, closed) in cuts.items()}
            self.inner = trim(cab, us[::3], vs[::2], rough, seeds)

    def cabin(self):
        """Painted roof with the rear pillars, and the dark band that joins windscreen and side windows."""
        q = self.q
        e = Edge(.0012, .0020, .009, 1) if q.gaps else None
        style = {'*': e, 'v1': None, 'u0': None, 'u1': None, 'v0': None, 'base': None}
        return [self.cp['roof'].mesh(style, 'paint'), self.cp['visor'].mesh(style, 'paint_dark')]

    def glass(self):
        q = self.q
        e = Edge(.0014, 0, 0) if q.gaps else None
        style = {'*': e, 'v1': None, 'u0': None, 'u1': None, 'v0': None, 'base': None}
        return [self.cp[n].mesh(style, 'glass') for n in ('screen', 'window', 'quarter', 'rear') if n in self.cp]
