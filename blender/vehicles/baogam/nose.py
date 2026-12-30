"""The face: eyes with a heavy lid, wide mouth, air curtains, splitter, mirrors."""
import numpy as np
import shape as S
from light import bead, guide
from panels import on
from solid import face, fill, lathe, plate, ribbon, sweep
from surf import Edge, grid_mesh, resample, rounded, smooth, through, unit


def ring_wall(skin, uv, depths, mat, closed=True, lean=0.0):
    """Wall that follows an opening inwards; `depths` below the surface. `lean` narrows it."""
    p, _, _, n = skin.frame(uv[:, 0], uv[:, 1])
    c = p.mean(0)
    d = unit(c - p)
    rows = [p - n * a + d * lean * i for i, a in enumerate(depths)]
    if closed:
        rows = [np.vstack([r, r[:1]]) for r in rows]
        d = np.vstack([d, d[:1]])
    m = ribbon(rows, mat)
    return m if (np.repeat(d, len(depths), 0) * m.n).sum() > 0 else m.flipped()


class Nose:
    def __init__(self, body):
        self.b, self.q, self.skin = body, body.q, body.skin

    # ---------------------------------------------------------------------------------------- lamps
    def at(self, t, k, depth):
        """Point in a lamp: t from the inner to the outer corner, k from the lower lid (-1) to the upper (1)."""
        t = np.atleast_1d(np.asarray(t, float))
        line = S.lamp(400)
        lid, low = line[:400], np.vstack([line[399:], line[:1]])[::-1]
        s = np.linspace(0, 1, 400)
        s = .5 - .5 * np.cos(np.pi * (.5 - .5 * np.cos(np.pi * s)))
        pick = lambda a: np.stack([np.interp(t, s, a[:, i]) for i in (0, 1)], 1)
        up, dn = pick(lid), pick(low)
        uv = dn + (up - dn) * (np.broadcast_to(np.asarray(k, float), t.shape)[:, None] * .5 + .5)
        p, _, _, n = self.skin.frame(uv[:, 0], uv[:, 1])
        return p - n * np.broadcast_to(np.asarray(depth, float), t.shape)[:, None], n

    def rim_line(self, inset, depth):
        """The outline of the lamp moved inwards by a constant distance: lid from inner to outer corner, then back below."""
        uv = S.lamp(240)
        p, _, _, n = self.skin.frame(uv[:, 0], uv[:, 1])
        t = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0))
        inn = np.cross(n, t)
        inn *= np.sign(((p.mean(0) - p) * inn).sum(1).mean())
        q = p + inn * inset
        for _ in range(3):
            q = (np.roll(q, 1, 0) + 2 * q + np.roll(q, -1, 0)) / 4
        return on(self.skin, self.skin.nearest(q), -depth)

    def lamp_body(self):
        q = self.q
        out = [ring_wall(self.skin, self.b.lamp_uv, (.006, .022, .052), 'paint_dark', lean=.004),
               self.b.sp['lamp'].mesh({'*': None}, 'interior', offset=-.050)]
        if q.lod:
            return out
        # Two irises, half covered by the lid: the lens is cut off by a dark shutter.
        for t in (.36, .62):
            o, n = self.at(t, -.10, .034)
            aim = unit(np.array([.12, .94, .22]))
            ex = unit(np.cross(aim, [0, 0, 1]))
            m = np.stack([aim, ex, np.cross(aim, ex)], 1)
            r = .0235
            shell = lathe([(-.03, r + .002), (.004, r + .0022), (.006, r + .001), (.005, r - .001), (-.004, r - .0015)], 24, 'metal', sharp=(1, 3))
            th = np.linspace(0, np.pi / 2, 5)
            lens = lathe([(-.004 + .013 * np.sin(a), (r - .0015) * np.cos(a) + 1e-5) for a in th], 24, 'glass')
            for part in (shell, lens):
                out.append((part if part.n[:, 0].sum() > 0 else part.flipped()).moved(o[0], m))
        # The lid itself: a slim shade that hangs from the upper edge.
        s = np.linspace(.045, .955, 26)
        rows = [self.at(s, k, d)[0] for k, d in ((.98, .010), (.44, .016), (.36, .019), (.38, .042))]
        out.append(face(ribbon(rows, 'paint_dark', sharp=(1, 2)), (0, 1, .2)))
        return out

    def lamp_lights(self):
        """The bright line under the lid, hooked round the inner corner of the eye, and the pupils."""
        q = self.q
        line = self.rim_line(.0150, .012)
        m = len(line)
        lid = line[14:226][::-1]                                                # outer corner to inner corner
        turn = np.vstack([line[13::-1], line[:-120:-1]])
        raw = np.vstack([lid, turn[:14 + 70]]) if q.lod < 2 else lid
        path = resample(raw, q.pick(.014, .036, .10))
        out = np.array([.25, .85, .45])
        w = .0072 * bead(len(path), .05) * (1 - .45 * smooth(.62, 1, np.linspace(0, 1, len(path))))
        res = [guide(path, out, w, .008, 'headlight', q.lod == 2)]
        if q.lod == 0:
            # A cat's pupil: one upright line of light in each iris
            for t in (.36, .62):
                o, n = self.at(t, -.10, .021)
                ez = np.array([0, -.25, .97])
                slit = o + np.linspace(-.0125, .0125, 9)[:, None] * ez
                res.append(guide(slit, out, .0026 * bead(9, .3), .003, 'headlight'))
        return res

    def lamp_cover(self):
        return [self.b.sp['lamp'].mesh({'*': Edge(.0014, .0018, .003, 1) if self.q.gaps else None}, 'lens')]

    # ---------------------------------------------------------------------------------------- mouth
    def mouth(self):
        q, k = self.q, self.skin
        out = [self.b.sp['mouth'].mesh({'*': None}, 'grille', offset=-.085), ring_wall(k, self.b.mouth_uv, (.040, .090), 'interior', False)]
        if q.lod < 2:
            # Two slim blades, bowed like whiskers.
            for z, x1, rise in ((.300, .545, .016), (.366, .502, .012)):
                x = np.linspace(0, x1, q.pick(16, 7, 3))
                zz = z + rise * (x / x1) ** 2
                uv = k.locate(np.stack([x, zz], 1), (0, 2), lambda p, n: (n[:, 1] > .1) & (p[:, 1] > 1.35))
                y = k.p(uv[:, 0], uv[:, 1])[:, 1] - .020
                sec = [(0, 0), (-.005, .0042), (-.055, .008), (-.055, .003), (-.005, -.0042)]
                g = np.stack([np.stack([x, y + a, zz + b], 1) for a, b in sec], 1)
                out.append(sweep(g, 'paint_dark', sharp=(2, 3) if q.lod == 0 else (), caps=(False, False)))
            out += [self.b.sp['duct'].mesh({'*': None}, 'interior', offset=-.060), ring_wall(k, self.b.duct_uv, (.030, .062), 'interior')]
        return out

    def splitter(self):
        """Carbon lip below the chin with upright ends ahead of the wheels, on a plinth that stands back in the shade."""
        q = self.q
        v = np.linspace(S.NV - 1, 3.05, 200)
        chin = self.skin.p(np.zeros(200), v)
        line = resample(chin[:, :2], q.pick(.045, .11, .22))
        t = unit(np.gradient(line, axis=0))
        outward = np.stack([-t[:, 1], t[:, 0]], 1)
        outward[0] = 0, 1
        s = np.linspace(0, 1, len(line))
        edge = line + outward * (.040 - .022 * s ** 2)[:, None]
        edge[0, 0] = 0
        deep = np.stack([np.minimum(line[:, 0] * .86, .66), 1.70 - .06 * s ** 3], 1)
        at = lambda d, z: np.column_stack([deep if d is None else edge - outward * d, np.full(len(edge), z)])
        m = ribbon([at(None, .126), at(.060, .1300), at(.010, .1285), at(0, .1235), at(.003, .1165), at(.022, .1120), at(None, .1100)],
                   'carbon', sharp=(2, 4) if q.lod == 0 else ())
        a, b, c = (m.p[m.f[:, i]] for i in range(3))
        up = np.cross(b - a, c - a)[a[:, 2] > .124][:, 2].sum()
        out = [m if up > 0 else m.flipped()]
        inset = lambda d, z: np.column_stack([line - outward * d, np.full(len(line), z)])
        out.append(face(ribbon([inset(.010, .198), inset(.022, .186), inset(.030, .126)], 'carbon', sharp=(1,)), (0, 1, 0)))
        if q.lod < 2:
            i = int(np.argmin(np.abs(edge[:, 0] - .845)))
            front, back = edge[i], edge[-1]
            n = np.linalg.norm(front - back)
            tri = rounded([[n, .126], [0, .126], [-.012, .222], [.030, .230]], [.004, .004, .016, .06], .012)
            out.append(plate(tri, .006, 'carbon', .0015, ((*back, 0), (*(front - back), 0), (0, 0, 1))))
        return out

    # ---------------------------------------------------------------------------------------- hood and mirrors
    def cowl(self):
        """Dark gap in front of the windscreen."""
        return []

    def mirror(self):
        """Pointed like an ear: a drop that is cut off behind the glass, on a flat blade."""
        q = self.q
        out = []
        n, k = q.pick(16, 8, 5), q.pick(22, 12, 8)
        s = np.linspace(0, 1, n)
        yy = .505 - .165 * s
        r = np.sqrt(np.clip(1 - (1 - np.clip(s / .70, 0, 1)) ** 2.0, 0, 1))
        cx, cz = .905 + .012 * s, .905 + .004 * s
        a, b = .080 * r + .001, .044 * r + .0008
        th = np.linspace(0, 2 * np.pi, k, endpoint=False)
        c, d = np.cos(th), np.sin(th)
        e = lambda w, p: np.sign(w) * np.abs(w) ** p
        lift = np.where(c > 0, .30, .10)[None] * c[None] * a[:, None]                  # the outer corner is pulled up
        g = np.stack([cx[:, None] + a[:, None] * e(c, .80), np.repeat(yy[:, None], k, 1), cz[:, None] + b[:, None] * e(d, .82) + lift], 2)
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
        p0, p1 = np.array([.750, .425, .800]), np.array([.870, .425, .886])
        path = through([p0, (p0 + p1) / 2 + [.004, 0, -.010], p1], 6)
        ax = unit(np.gradient(path, axis=0))
        nn = unit(np.cross(ax, [0, 1, 0]))
        sec = [(.046, 0), (.026, .0070), (-.026, .0056), (-.048, 0), (-.026, -.0056), (.026, -.0070)]
        g = np.stack([path + np.array([0, 1, 0]) * u * np.linspace(1.2, .8, 6)[:, None] + nn * v for u, v in sec], 1)
        out.append(sweep(g, 'paint_dark', sharp=(0, 3), caps=(False, False)))
        return out

    def vent(self):
        """Mesh behind the rosette cells of the fender."""
        if not self.q.gaps:
            return []
        y, z = np.linspace(.838, .565, 9), np.linspace(.250, .660, 9)
        gy, gz = np.meshgrid(y, z, indexing='ij')
        uv = self.skin.locate(np.stack([gy.ravel(), gz.ravel()], 1), (1, 2), lambda p, n: (n[:, 0] > .05) & (p[:, 0] > .5))
        m = grid_mesh(on(self.skin, uv, -.030).reshape(9, 9, 3), 'grille', uv=np.stack([gy, gz], 2))
        return [face(m, (1, 0, 0))]
