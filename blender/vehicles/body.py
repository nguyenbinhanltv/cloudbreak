"""Outer panels, cabin and glass of the SAO LA. Everything is built for the right half and mirrored later."""
import numpy as np
import shape as S
from surf import SIDE, TOP, Edge, centred, resample, rounded, through, trim, unit


def side_on(p, n):
    return (n[:, 0] > .05) & (p[:, 0] > .5)


def top_on(p, n):
    return n[:, 2] > .05


class Detail:
    """Mesh density for one level of detail."""

    def __init__(self, lod):
        self.lod = lod
        self.step = (.028, .070, .150)[lod]
        self.us = np.linspace(0, 16, (92, 40, 18)[lod])
        crease = [2.72, 2.84, 2.92, 2.97, 3, 3.03, 3.08, 3.16, 3.28] if lod == 0 else [2.9, 3, 3.12] if lod == 1 else [3]
        self.vs = np.concatenate([np.linspace(0, 2.55, (9, 5, 3)[lod]), crease, np.linspace(3.45, 11, (23, 11, 6)[lod])])
        self.arc = np.radians((4.0, 9, 18)[lod])
        self.gaps = lod == 0

    def pick(self, *v):
        return v[self.lod]


def edge_u(skin, v, y):
    """Station where row v passes y."""
    u = np.linspace(0, skin.nu - 1, 3000)
    e = skin.p(u, np.full(3000, float(v)))
    return float(np.interp(y, e[::-1, 1], u[::-1]))


def arch(skin, w, q):
    """Wheel opening as an open line that starts and ends on the lower edge of the shell."""
    _, yc, zc, _ = S.WHEELS[w]
    r = S.ARCH[w]
    th = np.linspace(-np.pi / 2, 1.5 * np.pi, 7201)
    y, z = yc + r * np.cos(th), zc + r * np.sin(th)
    e = skin.p(np.linspace(0, skin.nu - 1, 800), np.zeros(800))
    o = np.argsort(e[:, 1])
    ok = np.nonzero(z > np.interp(y, e[o, 1], e[o, 2]))[0]
    a, b = th[ok[0]], th[ok[-1]]
    t = np.linspace(a, b, int(np.ceil((b - a) / q.arc)) + 1)
    uv = skin.locate(np.stack([yc + r * np.cos(t), zc + r * np.sin(t)], 1), SIDE, side_on)
    uv[0, 1] = uv[-1, 1] = 0
    return uv


def halo(skin, w, q, off):
    """Guide ring around a wheel opening so that the flare is resolved."""
    _, yc, zc, _ = S.WHEELS[w]
    r = S.ARCH[w] + off
    t = np.arange(np.radians(-24), np.radians(204), q.arc)
    pts = np.stack([yc + r * np.cos(t), zc + r * np.sin(t)], 1)
    uv = skin.locate(pts, SIDE, side_on)
    hit = np.linalg.norm(skin.p(uv[:, 0], uv[:, 1])[:, [1, 2]] - pts, axis=1) < 5e-4
    return uv[hit & (uv[:, 1] > 1e-4)]


def height_over(skin, p):
    """Signed distance of points from a skin along its normal."""
    uv = skin.nearest(p)
    s, _, _, n = skin.frame(uv[:, 0], uv[:, 1])
    return ((p - s) * n).sum(1), uv


def crossing(canopy, shell, fixed, rng, axis, n=26):
    """For each line of a canopy skin, the first point in `rng` where it comes out of the shell."""
    t = np.linspace(rng[0], rng[1], n)
    a, b = np.meshgrid(fixed, t, indexing='ij')
    uv = (a.ravel(), b.ravel()) if axis == 'v' else (b.ravel(), a.ravel())
    h = height_over(shell, canopy.p(*uv))[0].reshape(len(fixed), n)
    out = []
    for row, f in zip(h, fixed):
        k = np.nonzero((row[:-1] < 0) & (row[1:] >= 0))[0]
        if not len(k):
            continue
        k = k[0]
        x = t[k] + (t[k + 1] - t[k]) * row[k] / (row[k] - row[k + 1])
        out.append((f, x) if axis == 'v' else (x, f))
    out = np.array(out)
    for _ in range(4):  # secant refinement
        e = 1e-3
        d = np.array([0, e]) if axis == 'v' else np.array([e, 0])
        h0 = height_over(shell, canopy.p(out[:, 0], out[:, 1]))[0]
        h1 = height_over(shell, canopy.p(out[:, 0] + d[0], out[:, 1] + d[1]))[0]
        out = out - np.clip(h0 * e / np.where(np.abs(h1 - h0) < 1e-9, 1e-9, h1 - h0), -.2, .2)[:, None] * d / e
    return out


class Body:
    def __init__(self, q):
        self.q = q
        self.front, self.rear = S.shell(False), S.shell(True)
        self.top, self.side = S.canopy_top(), S.canopy_side()
        self._footprint()
        self._panels()
        self._cabin()

    # -------------------------------------------------------------------------------- where cabin and shell meet
    def _footprint(self):
        top, side, shell = self.top, self.side, self.rear
        a = crossing(top, shell, np.linspace(5, .02, 24), (0, 2.2), 'u')                 # windscreen base, centre outwards
        b = crossing(side, shell, np.linspace(.35, 10.7, 60), (0, 3), 'v')               # belt
        c = crossing(top, shell, np.linspace(.02, 5, 14), (11, 8.8), 'u')                # tail end of the cabin
        self.foot_top, self.foot_side, self.foot_tail = a, b, c
        pa, pb, pc = top.p(*a.T), side.p(*b.T), top.p(*c.T)
        pb = pb[(pb[:, 1] < pa[-1, 1] - .004) & (pb[:, 1] > pc[0, 1] + .004)]
        line = np.vstack([pa, pb, pc])
        line[0, 0] = line[-1, 0] = 0
        self.foot = resample(line, .012)
        self.corner_front, self.corner_rear = pa[-1], pc[0]

    # -------------------------------------------------------------------------------- shell
    def _panels(self):
        q, front, rear = self.q, self.front, self.rear
        step = q.step
        foot = rear.nearest(resample(self.foot, step))
        foot[0, 1] = foot[-1, 1] = 11
        door = resample(rounded(*S.DOOR, closed=False), step)
        duv = front.locate(door, SIDE, side_on)
        duv = np.vstack([[[duv[0, 0], 9.0]], duv, [[duv[-1, 0], 9.0]]])
        # The rear half of the door line, from the belt down to the crease, also starts the haunch.
        back = duv[len(duv) // 2:][::-1]
        back = back[back[:, 1] >= 3.0]
        x = edge_u(front, 3, np.interp(3.0, duv[len(duv) // 2:, 1], front.p(*duv[len(duv) // 2:].T)[:, 1]))
        back = np.vstack([back, [x, 3.0]])
        self.crease_door = x
        lamp = front.locate(resample(rounded(*S.LAMP), step * .7, True), TOP, top_on)
        self.lamp_uv = lamp
        duct_end = edge_u(front, 3, -.905)
        seam = np.linspace(x, duct_end, 14)
        fcuts = {
            'arch': (arch(front, 'F', q), False),
            'lamp': (lamp, True),
            'foot': (foot, False),
            'seam': (np.vstack([np.stack([seam, np.full(14, 3.0)], 1), np.stack([np.full(8, duct_end), np.linspace(3, 0, 9)[1:]], 1)]), False),
            'back': (np.vstack([[[back[0, 0], 11.0]], back]), False),
        }
        rails = [halo(front, 'F', q, d) for d in q.pick((.0108, .0138, .0168), (), ())]
        guides = [halo(front, 'F', q, d) for d in q.pick((.042,), (.04,), ())]
        if q.lod < 2:
            y = np.arange(.95, 2.2, step)
            for d in q.pick((-.024, -.010, .004, .018), (-.02, .012)):
                guides.append(front.locate(np.stack([S.ridge_x(y) + d, y], 1), TOP, top_on))
        fseed = {}
        at = lambda skin, pt, view, on: tuple(skin.locate([pt], view, on)[0])
        if q.gaps:
            fcuts['door'] = (duv, False)
            fcuts['hood'] = (front.locate(resample(rounded(*S.HOOD, closed=False), step), TOP, top_on), False)
            fcuts['hood'][0][-1, 1] = 11
            # Both lines start just inside the lamp so that they are sure to meet its outline.
            mid = lamp.mean(0)
            for name, tip, line, view, on in (('nose', np.argmax(lamp[:, 1] - lamp[:, 0]), S.NOSE, TOP, top_on),
                                              ('bumper', np.argmax(lamp[:, 0]), S.BUMPER, SIDE, side_on)):
                uv = front.locate(resample(through(line, 20), step), view, on)
                fcuts[name] = (np.vstack([[lamp[tip] + .08 * (mid - lamp[tip])], uv]), False)
            fcuts['duct'] = (front.locate(resample(rounded(*S.DUCT), step * .8, True), TOP, top_on), True)
            fcuts['vent'] = (front.locate(resample(rounded(*S.VENT), step * .7, True), SIDE, side_on), True)
            fseed = {'hood': [at(front, (.20, 1.6), TOP, top_on)], 'door': [at(front, (.2, .45), SIDE, side_on)],
                     'nose': [at(front, (.20, 2.22), TOP, top_on)], 'fender': [at(front, (.75, 1.30), TOP, top_on)],
                     'vent': [at(front, (.86, .45), SIDE, side_on)], 'duct': [at(front, (.40, 1.50), TOP, top_on)]}
        else:
            fseed = {'shell': [at(front, (.20, 1.6), TOP, top_on), at(front, (.2, .45), SIDE, side_on)]}
        fseed['lamp'] = [at(front, (.80, 1.87), TOP, top_on)]
        self.fp = trim(front, q.us, q.vs, fcuts, fseed, guides, rails)

        # Haunch
        line = rear.locate(resample(through(S.INTAKE, 80), step), SIDE, side_on)
        line = line[line[:, 1] > .02]
        u0 = edge_u(rear, 3, S.INTAKE[0][0])
        line[0] = (u0, 3)
        line = np.vstack([line, [line[-1, 0], 0]])
        run = np.linspace(x, u0, max(2, int((u0 - x) * .33 / step) + 1))[1:-1]
        start = np.vstack([back, np.stack([run, np.full(len(run), 3.0)], 1), line])
        self.intake_uv = line
        rcuts = {
            'arch': (arch(rear, 'R', q), False),
            'back': (np.vstack([[[back[0, 0], 11.0]], start[:len(back) + len(run)], line[:1]]), False),
            'intake': (line, False),
            'foot': (foot, False),
            'bay': (self._bay(rear, step), False),
        }
        for name, ((ty, tz), (za, zb)) in S.SLOTS.items():
            e = rear.p(np.full(400, 16.0), np.linspace(0, 5, 400))
            va, vb = np.interp([za, zb], e[:, 2], np.linspace(0, 5, 400))
            ya, yb = np.interp([va, vb], np.linspace(0, 5, 400), e[:, 1])
            r = .0035
            pts = rounded([[ya, za], [ty, tz + r], [ty, tz - r], [yb, zb]], [0, r, r, 0], closed=False)
            uv = rear.locate(resample(pts, step), SIDE, side_on)
            uv[0], uv[-1] = (16, va), (16, vb)
            rcuts[name] = (uv, False)
        rails = [halo(rear, 'R', q, d) for d in q.pick((.0108, .0138, .0168), (), ())]
        guides = [halo(rear, 'R', q, d) for d in q.pick((.042,), (.04,), ())]
        rseed = {'haunch': [at(rear, (.80, -1.40), TOP, top_on)]}
        rseed['bay'] = [at(rear, (.30, -2.0), TOP, top_on)]
        if q.gaps:
            rcuts['corner'] = (rear.locate(resample(through(S.CORNER, 30), step), SIDE, side_on), False)
            cx, cy, cr = S.CAP
            t = np.linspace(0, 2 * np.pi, 41)[:-1, None]
            o, along, _, n = (a[0] for a in rear.frame(*rear.locate([[cx, cy]], TOP, top_on).T))
            along = unit(along)
            rcuts['cap'] = (rear.nearest(o + cr * (np.cos(t) * along + np.sin(t) * np.cross(n, along))), True)
            rseed['corner'] = [at(rear, (-1.93, .58), SIDE, side_on)]
            rseed['cap'] = [at(rear, (cx, cy), TOP, top_on)]
        self.rp = trim(rear, q.us, q.vs, rcuts, rseed, guides, rails)

    def _bay(self, rear, step):
        uv = rear.locate(resample(rounded(*S.BAY, closed=False), step), TOP, top_on)
        uv[0, 1] = uv[-1, 1] = 11
        return uv

    def shell(self):
        q = self.q
        # The flanges lean towards each other and meet at the bottom, so that no light comes through.
        gap = Edge(.0022, .0022, .011, 1, lean=-.2, line=True) if q.gaps else None
        lip = Edge(0, .0045, .034, q.pick(3, 1, 1)) if q.lod < 2 else Edge(0, .004, .03, 1)
        rim = Edge(0, .0035, .026, q.pick(2, 1, 1))
        style = {'*': gap, 'v1': None, 'u0': rim, 'u1': rim, 'v0': Edge(0, .003, .020, q.pick(2, 1, 1)), 'arch': lip, 'foot': Edge(0, .002, .022, 1),
                 'lamp': Edge(.0015, .0022, .012, q.pick(2, 1, 1)), 'seam': None, 'back': gap, 'vent': Edge(0, .003, .022, 1), 'duct': Edge(0, .003, .024, 1),
                 'intake': Edge(0, .0065, .040, q.pick(3, 1, 1)), 'bay': Edge(0, .003, .030, q.pick(2, 1, 1)),
                 'upper': Edge(0, .0022, .018, 1), 'lower': Edge(0, .0022, .018, 1)}
        out = [p.mesh(style) for n, p in self.fp.items() if n not in ('lamp', 'vent', 'duct')]
        out += [p.mesh(style) for n, p in self.rp.items() if n != 'bay']
        return out

    # -------------------------------------------------------------------------------- cabin
    def _cabin(self):
        q = self.q
        top, side = self.top, self.side
        us = np.linspace(0, 11, q.pick(64, 28, 13))
        vs = np.linspace(0, 5, q.pick(17, 8, 5))
        step = q.step
        sink = np.array([-.10, 0])
        foot = self.foot_top[::-1] + sink
        foot[-1, 1], foot[0, 1] = 5, 0
        tail = self.foot_tail - sink
        tail[0, 1], tail[-1, 1] = 0, 5
        line = lambda c: self._ends(top.locate(resample(centred(c), step), TOP, top_on), 5, 0)
        cuts = {'base': (foot, False), 'tail': (tail, False), 'header': (line(S.HEADER), False), 'cover': (line(S.COVER), False)}
        at = lambda pt: tuple(top.locate([pt], TOP, top_on)[0])
        self.tp = trim(top, us, vs, cuts, {'screen': [at((.2, .7))], 'roof': [at((.2, -.2))], 'cover': [at((.2, -1.2))]})

        vs = np.linspace(0, 3, q.pick(10, 5, 4))
        belt = self.foot_side + np.array([0, -.12])
        belt[:, 1] = np.maximum(belt[:, 1], .001)
        belt = np.vstack([[[0, belt[0, 1]]], belt, [[11, belt[-1, 1]]]])
        pil = self._ends(side.locate(resample(through(S.PILLAR, 30), step), SIDE, lambda p, n: n[:, 0] > .02), 0, 3)
        tip = self._ends(side.locate([[S.WINDOW_TIP - .02, .80], [S.WINDOW_TIP, .90], [S.WINDOW_TIP + .03, 1.0], [S.WINDOW_TIP + .08, 1.10]], SIDE, lambda p, n: n[:, 0] > .02), 0, 3)
        cuts = {'belt': (belt, False), 'pillar': (pil, False), 'tip': (tip, False)}
        at = lambda pt: tuple(side.locate([pt], SIDE, lambda p, n: n[:, 0] > .02)[0])
        self.sp = trim(side, us, vs, cuts, {'window': [at((.1, .95))], 'quarter': [at((-.62, .96))], 'panel': [at((-1.30, .90))]})

    @staticmethod
    def _ends(uv, a, b):
        uv[0, 1], uv[-1, 1] = a, b
        return uv
