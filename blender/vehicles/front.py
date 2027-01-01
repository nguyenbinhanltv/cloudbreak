"""The face: headlamps with twin blades, mouth with the two leaning horn struts, splitter, mirrors."""
import numpy as np
import shape as S
from body import top_on
from solid import face, fill, lathe, plate, ribbon, sweep
from surf import TOP, Edge, centred, grid_mesh, resample, rounded, smooth, through, unit


class Front:
    def __init__(self, body):
        self.b, self.q = body, body.q
        e = body.front.p(np.zeros(160), np.linspace(2.95, 11, 160)[::-1])
        self.ex, self.ey, self.ez = e.T
        e = body.front.p(np.zeros(60), np.linspace(0, 3.2, 60))
        self.sz, self.sx, self.sy = e[:, 2], e[:, 0], e[:, 1]

    def y(self, x):
        """Plan curve of the nose edge."""
        return np.interp(np.abs(x), self.ex, self.ey)

    def top(self, x):
        return np.interp(np.abs(x), self.ex, self.ez)

    # ---------------------------------------------------------------------------------------- lamps
    def _lamp_axis(self, s, k):
        """Point in the lamp, top view: s runs from the inner tip to the rear tip, k from the upper (-1) to the lower (1) edge."""
        p = np.array(S.LAMP[0])
        inner = through([p[0], p[5], p[4], p[3]], 200)
        outer = through([p[0], p[1], p[2], p[3]], 200)
        t = np.linspace(0, 1, 200)
        a = np.stack([np.interp(s, t, inner[:, i]) for i in (0, 1)], 1)
        b = np.stack([np.interp(s, t, outer[:, i]) for i in (0, 1)], 1)
        return a + (b - a) * (np.asarray(k).reshape(-1, 1) * .5 + .5)

    def _on(self, xy, depth):
        f = self.b.front
        uv = f.locate(xy, TOP, top_on)
        p, _, _, n = f.frame(uv[:, 0], uv[:, 1])
        return p - n * np.asarray(depth).reshape(-1, 1), n

    def lamp_body(self):
        q, f = self.q, self.b.front
        uv = self.b.lamp_uv
        p, _, _, n = f.frame(uv[:, 0], uv[:, 1])
        c = p.mean(0)
        deep = .058
        # Walls lean inwards so that the bowl reads as a bowl.
        d = unit(c - p)
        rows = [p - n * .006, p - n * .020 + d * .003, p - n * deep + d * .014]
        rows = [np.vstack([r, r[:1]]) for r in rows]
        wall = ribbon(rows, 'paint_dark')
        inward = (np.repeat(np.vstack([d, d[:1]]), 3, 0) * wall.n).sum()
        floor = self.b.fp['lamp'].mesh({'*': None}, 'interior', offset=-deep + .002)
        out = [wall if inward > 0 else wall.flipped(), floor]
        if q.lod:
            return out
        # Fins that step down into the bowl between the blades, and catch the sky one after the other.
        for i in range(5):
            k = -.42 + .19 * i
            t = np.linspace(.16 + .03 * i, .86 - .05 * abs(i - 2), 12)
            fade = np.sin(np.linspace(0, np.pi, 12)) ** .5
            lip, nn = self._on(self._lamp_axis(t, np.full(12, k)), .030 + .0028 * i)
            foot, _ = self._on(self._lamp_axis(t, np.full(12, k + .13)), .050)
            out.append(face(ribbon([foot, lip - nn * (.012 * (1 - fade))[:, None], lip - nn * (.012 * (1 - fade) + .0022)[:, None]], 'metal', sharp=(1,)), (0, .6, .8)))
        # Three projectors, smaller towards the tip, each a dark tube with a bright rim and a lens that bulges out of it.
        for at, r in ((.33, .0150), (.485, .0185), (.655, .0205)):
            o, nn = self._on(self._lamp_axis(np.array([at]), [.02]), .026)
            aim = unit(np.array([.10, .90, .42]))
            ex = unit(np.cross(aim, [0, 0, 1]))
            ey = np.cross(ex, aim)
            m = np.stack([aim, ex, ey], 1)
            shell = lathe([(-.03, r + .0030), (.006, r + .0034), (.0085, r + .0022), (.0075, r), (-.006, r - .0012)], 20, 'metal', sharp=(1, 3))
            th = np.linspace(0, np.pi / 2, 5)
            lens = lathe([(-.006 + .013 * np.sin(a), (r - .0012) * np.cos(a) + 1e-5) for a in th], 20, 'mirror')
            for part in (shell, lens):
                part = part if part.n[:, 0].sum() > 0 else part.flipped()
                out.append(part.moved(o[0], m))
        for part in out[2:]:
            part.least = .6
        return out

    def lamp_blades(self):
        q = self.q
        out = []
        for k0, k1, depth in ((-.74, -.50, .012), (.66, .42, .006)):
            s = np.linspace(.10, .925, q.pick(26, 9, 4))
            k = k0 + (k1 - k0) * s
            p, n = self._on(self._lamp_axis(s, k), depth)
            t = unit(np.gradient(p, axis=0))
            b = np.cross(n, t)
            w = .0064 * (.45 + .55 * smooth(0, .16, s)) * (1 - .45 * smooth(.6, 1, s))
            sec = [(-1, -1.6), (-1, -.15), (-.55, .45), (.55, .45), (1, -.15), (1, -1.6)] if q.lod < 2 else [(-1, 0), (0, .3), (1, 0)]
            g = np.stack([p + b * (w * a)[:, None] + n * (w * c)[:, None] for a, c in sec], 1)
            lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
            uv = np.stack([np.tile(lu[:, None], (1, len(sec))), np.tile((np.array([a for a, _ in sec]) + 1) / 2, (len(p), 1))], 2)
            m = grid_mesh(g, 'headlight', sharp_v=(1, 4) if q.lod < 2 else (), uv=uv)
            m.across = b[np.abs(m.uv[:, :1] - lu).argmin(1)]
            out.append(face(m, (0, .5, 1)))
        return out

    def lamp_cover(self):
        return [self.b.fp['lamp'].mesh({'*': Edge(.0014, .0018, .003, 1) if self.q.gaps else None}, 'lens')]

    # ---------------------------------------------------------------------------------------- mouth
    def mouth(self):
        q = self.q
        out = []
        # Back wall with mesh, following the nose in plan, set deeper towards the bottom.
        x = np.concatenate([np.linspace(0, .74, q.pick(14, 7, 4)), [.80]])
        y = self.y(x)
        zt = self.top(x) - .012
        rows = [np.stack([x, y - .024, zt], 1), np.stack([x, y - .110, zt - .012], 1), np.stack([x, y - .135, np.full_like(x, .118)], 1)]
        out.append(face(ribbon(rows[:2], 'interior'), (0, 0, -1)))
        out.append(face(ribbon(rows[1:], 'grille'), (0, 1, 0)))
        # Outer cheek: closes the duct against the painted corner.
        z = np.linspace(.118, .455, q.pick(7, 4, 2))
        xs, ys = np.interp(z, self.sz, self.sx), np.interp(z, self.sz, self.sy)
        rows = [np.stack([xs - a, ys + d, z], 1) for a, d in ((.010, -.020), (.030, -.040), (.055, -.150))]
        out.append(face(ribbon(rows, 'carbon' if q.lod < 2 else 'interior'), (-1, .4, 0)))
        # Vanes across the outer ducts
        if q.lod == 0:
            for zv, x0 in ((.235, .45), (.335, .385)):
                xv = np.linspace(x0, float(np.interp(zv, self.sz, self.sx)) - .012, 8)
                yv = self.y(xv) - .030
                sec = [(0, 0), (-.006, .0035), (-.070, .010), (-.070, .004), (-.006, -.0035)]
                g = np.stack([np.stack([xv, yv + a, np.full(8, zv) + b], 1) for a, b in sec], 1)
                out.append(sweep(g, 'carbon', sharp=(2, 3), caps=(False, False)))
        return out

    def struts(self):
        """The two horns of the face: red blades leaning together from the splitter up to the nose."""
        q = self.q
        path = through([[.196, 0, .486], [.252, 0, .400], [.345, 0, .270], [.488, 0, .104]], q.pick(16, 8, 4))
        s = np.linspace(0, 1, len(path))
        path[:, 1] = self.y(path[:, 0]) - .012 - .040 * smooth(0, 1, s)
        t = unit(np.gradient(path, axis=0))
        fwd = np.array([.16, 1, .05])
        fwd = unit(fwd - t * (t @ fwd)[:, None])
        b = unit(np.cross(t, fwd))
        w = .0215 + .012 * smooth(.45, 1, s)
        sec = [(-1, -.115), (-1, -.010), (-.86, -.0015), (0, .0060), (.86, -.0015), (1, -.010), (1, -.115)]
        g = np.stack([path + b * (w * a)[:, None] + fwd * d for a, d in sec], 1)
        g[..., 2] = np.maximum(g[..., 2], .1115)            # cut off level where it stands on the splitter
        m = grid_mesh(g, 'paint', sharp_v=(3,))
        return [face(m, (0, 1, 0))]

    def splitter(self):
        """Carbon blade under the nose. It wraps round the corners to the wheel openings and ends in an upright plate."""
        q = self.q
        edge = resample(centred([[0, 2.268], [.20, 2.246], [.42, 2.180], [.62, 2.104], [.78, 2.036], [.872, 1.972], [.926, 1.892], [.950, 1.812], [.955, 1.762]], 200), q.pick(.05, .11, .24))
        t = unit(np.gradient(edge, axis=0))
        inward = np.stack([t[:, 1], -t[:, 0]], 1)
        inward[0] = 0, -1
        s = np.linspace(0, 1, len(edge))
        deep = np.stack([np.minimum(edge[:, 0] * .9, .70), 1.86 - .095 * s ** 3], 1)
        at = lambda d, z: np.column_stack([deep if d is None else edge + inward * d, np.full(len(edge), z)])
        m = ribbon([at(None, .108), at(.050, .1135), at(.008, .1120), at(0, .1075), at(.003, .1020), at(.020, .0990), at(None, .0975)],
                   'carbon', sharp=(2, 4) if q.lod == 0 else ())
        a, b, c = (m.p[m.f[:, i]] for i in range(3))
        up = np.cross(b - a, c - a)[a[:, 2] > .106][:, 2].sum()
        out = [m if up > 0 else m.flipped()]
        # Plinth between the painted corner and the blade, set back into the shade.
        y = np.linspace(1.980, 1.745, q.pick(8, 4, 2))
        e = self.b.front.p(np.linspace(0, 4, 200), np.zeros(200))[::-1]
        x, z = np.interp(y, e[:, 1], e[:, 0]), np.interp(y, e[:, 1], e[:, 2])
        out.append(face(ribbon([np.stack([x - .020, y, z + .012], 1), np.stack([x - .034, y, np.full_like(x, .108)], 1)], 'carbon'), (1, .3, 0)))
        if q.lod < 2:
            front, back = np.array([.903, 1.935]), np.array([.952, 1.765])
            n = np.linalg.norm(front - back)
            line = rounded([[n, .111], [0, .111], [.004, .198], [.052, .205]], [.004, .004, .02, .05], .015)
            out.append(plate(line, .006, 'carbon', .0015, ((*back, 0), (*(front - back), 0), (0, 0, 1))))
        return out

    def hood_vents(self):
        p = self.b.fp.get('duct')
        if p is None:
            return []
        # Outlet: deep at the front edge, the floor climbs back to the surface.
        a = np.array(S.DUCT[0])
        y0, y1 = a[:, 1].max(), a[:, 1].min()
        return [p.mesh({'*': None}, 'grille', lift=lambda p, n: -.004 - .034 * np.clip((p[:, 1] - y1) / (y0 - y1), 0, 1) ** .8)]

    # ---------------------------------------------------------------------------------------- mirrors
    def mirror(self):
        q = self.q
        out = []
        n, k = q.pick(14, 8, 5), q.pick(20, 12, 8)
        s = np.linspace(0, 1, n)
        yy = .715 - .185 * s
        cx, cz = .962 + .010 * s, .866 + .006 * s
        r = np.sqrt(np.clip(1 - (1 - np.clip(s / .62, 0, 1)) ** 2.2, 0, 1))
        a, b = .092 * r + .001, .0430 * r + .0008
        th = np.linspace(0, 2 * np.pi, k, endpoint=False)
        c, d = np.cos(th), np.sin(th)
        e = lambda v, p: np.sign(v) * np.abs(v) ** p
        g = np.stack([cx[:, None] + a[:, None] * e(c, .72), np.repeat(yy[:, None], k, 1), cz[:, None] + b[:, None] * e(d, .78) + .010 * c[None] * r[:, None]], 2)
        pod = sweep(g, 'paint', caps=(False, False))
        a0, b0, c0 = (pod.p[pod.f[:, i]] for i in range(3))
        ctr = np.array([cx.mean(), yy.mean(), cz.mean()])
        pod = pod if ((a0 - ctr) * np.cross(b0 - a0, c0 - a0)).sum() > 0 else pod.flipped()
        out.append(pod)
        rim = g[-1]
        inner = rim + (rim.mean(0) - rim) * .10
        deep = inner + np.array([0, .012, 0])
        out.append(face(grid_mesh(np.stack([rim, inner, deep], 1), 'paint_dark', closed_u=True, sharp_v=(1,)), (0, -1, 0)))
        out.append(fill(deep, (0, -1, 0), 'mirror'))
        # Stalk: slim blade from the door shoulder
        p0, p1 = np.array([.830, .640, .768]), np.array([.915, .640, .846])
        path = through([p0, (p0 + p1) / 2 + [-.010, 0, .006], p1], 6)
        ax = unit(np.gradient(path, axis=0))
        nn = unit(np.cross(ax, [0, 1, 0]))
        sec = [(.052, 0), (.030, .0075), (-.030, .0060), (-.055, 0), (-.030, -.0060), (.030, -.0075)]
        g = np.stack([path + np.array([0, 1, 0]) * u * np.linspace(1.15, .85, 6)[:, None] + nn * v for u, v in sec], 1)
        out.append(sweep(g, 'paint_dark', sharp=(0, 3), caps=(False, False)))
        return out
