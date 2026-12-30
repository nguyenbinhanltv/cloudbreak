"""The face: slender lamps with three round eyes over one line of light, a low slot, side gills, splitter, mirrors."""
import numpy as np
import shape as S
from body import top_on
from solid import face, fill, lathe, plate, ribbon, sweep
from surf import TOP, Edge, Mesh, grid_mesh, join, resample, smooth, through, unit


def dot(o, n, r, mat, rise=0., rings=1, k=14, squash=1.):
    """A round light: flat or slightly domed, with the marks that keep it at least a pixel wide from afar."""
    a = unit(np.cross(n, [0, 0, 1.] if abs(n[2]) < .9 else [0, 1., 0]))
    b = np.cross(n, a)
    th = np.linspace(0, 2 * np.pi, k, endpoint=False)
    d = np.cos(th)[:, None] * a + np.sin(th)[:, None] * b * squash
    p, nn, uv, ac = [o + n * rise], [n], [[0, .5]], [a]
    for i in range(1, rings + 1):
        f = i / rings
        p += list(o + d * r * f + n * rise * (1 - f * f))
        nn += list(unit(n + d * f * rise * 2 / r))
        uv += [[f, .5 + .5 * f]] * k
        ac += list(d)
    f = [[0, 1 + i, 1 + (i + 1) % k] for i in range(k)]
    for j in range(rings - 1):
        for i in range(k):
            x, y = 1 + j * k + i, 1 + j * k + (i + 1) % k
            f += [[x, x + k, y], [y, x + k, y + k]]
    m = Mesh(np.array(p), np.array(nn), f, uv, mat)
    m.across = np.array(ac)
    return m


def light_line(path, across, out, half, depth, mat, section, sharp=()):
    """Slim light guide along a path: `half` its half height along `across`, `depth` how far it stands out along `out`."""
    p = np.stack([path + across * (half * a)[:, None] + out * (depth * b)[:, None] for a, b in section], 1)
    lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    v = (np.array([a for a, _ in section]) + 1) / 2
    m = grid_mesh(p, mat, sharp_v=sharp, uv=np.stack([np.tile(lu[:, None], (1, len(section))), np.tile(v, (len(path), 1))], 2))
    m.across = across[np.abs(m.uv[:, :1] - lu).argmin(1)]
    return m


class Nose:
    def __init__(self, hull):
        self.h, self.q = hull, hull.q
        e = hull.shell_skin.p(np.zeros(200), np.linspace(0, 10, 200))
        self.lip = e[::-1]                      # lower lip, from the middle outwards

    # ---------------------------------------------------------------------------------------- lamps
    def _on(self, s, k, depth):
        sh = self.h.shell_skin
        uv = sh.locate(self.h.lamp_axis(s, k), TOP, top_on)
        p, _, _, n = sh.frame(uv[:, 0], uv[:, 1])
        return p - n * np.asarray(depth, float).reshape(-1, 1), n

    def lamp_body(self):
        q, sh = self.q, self.h.shell_skin
        uv = self.h.lamp_uv
        p, _, _, n = sh.frame(uv[:, 0], uv[:, 1])
        n0 = unit(n.mean(0))
        s = np.linspace(0, 1, 30)
        axis, _ = self._on(s, np.zeros(30), 0.)
        near = axis[((p[:, None] - axis[None]) ** 2).sum(2).argmin(1)]
        d = near - p
        rows = [p - n * .003, p - n * .016 + d * .10, p - n * .030 + d * .22]
        rows = [np.vstack([r, r[:1]]) for r in rows]
        wall = ribbon(rows, 'paint_dark')
        inward = (np.repeat(np.vstack([d, d[:1]]), 3, 0) * wall.n).sum()
        floor = self.h.fp['lamp'].mesh({'*': None}, 'paint_dark', offset=-.029)
        out = [wall if inward > 0 else wall.flipped(), floor]
        if q.lod:
            return out
        for s0, r in self.EYES:
            o, n = self._on([s0], [self.SIDE], .020)
            aim = unit(np.array([.16, .80, .46]))
            ex = unit(np.cross(aim, [0, 0, 1]))
            m = np.stack([aim, ex, np.cross(aim, ex)], 1)
            ring = lathe([(-.016, r + .0036), (.0010, r + .0036), (.0022, r + .0026), (.0010, r + .0010), (-.006, r)], 18, 'metal', sharp=(1, 3))
            ring = ring if ring.n[:, 0].sum() > 0 else ring.flipped()
            out.append(ring.moved(o[0], m))
        return out

    EYES = ((.235, .0125), (.375, .0108), (.500, .0090))
    SIDE = -.16             # a little towards the inner edge

    def lamp_lights(self):
        """Three eyes that grow smaller towards the back, over one fine line along the outer edge."""
        q = self.q
        out = []
        aim = unit(np.array([.16, .80, .46]))
        if q.lod < 2:
            for s0, r in self.EYES:
                o, _ = self._on([s0], [self.SIDE], .020)
                out.append(dot(o[0] - aim * .004, aim, r * .92, 'headlight', .0030, q.pick(2, 1, 1), q.pick(16, 8, 6)))
        s = np.linspace(.055, .93, q.pick(30, 10, 5))
        p, n = self._on(s, .74 - .10 * s, .0065)
        t = unit(np.gradient(p, axis=0))
        b = np.cross(n, t)
        w = .0044 * (.40 + .60 * smooth(0, .14, s)) * (1 - .55 * smooth(.55, 1, s))
        sec = [(-1, -.9), (-1, -.1), (-.55, .45), (.55, .45), (1, -.1), (1, -.9)] if q.lod < 2 else [(-1, 0), (0, .3), (1, 0)]
        out.append(face(light_line(p, b, n, w, w, 'headlight', sec, (1, 4) if q.lod < 2 else ()), (0, .5, 1)))
        return out

    def lamp_cover(self):
        return [self.h.fp['lamp'].mesh({'*': Edge(.0012, .0016, .003, 1) if self.q.gaps else None}, 'lens')]

    # ---------------------------------------------------------------------------------------- openings
    def _duct(self, uv, closed, depth, tilt, mat, end):
        """Tunnel behind an opening of the nose, closed by a mesh."""
        sh, q = self.h.shell_skin, self.q
        p, _, _, n = sh.frame(uv[:, 0], uv[:, 1])
        if closed:
            p, n = np.vstack([p, p[:1]]), np.vstack([n, n[:1]])
        back = np.array([0, -1.0, tilt])
        c = p.mean(0) if closed else np.array([0, p[:, 1].mean(), p[:, 2].mean()])
        shrink = np.where(np.arange(3) == 1, 0, 1) * (c - p)
        rows = [p - n * .012, p - n * .012 + back * depth * .45 + shrink * .02, p - n * .012 + back * depth + shrink * .05]
        rows[2][:, 1] = np.minimum(rows[2][:, 1], rows[2][:, 1].mean() + .05)
        m = ribbon(rows, mat)
        a, b, cc = (m.p[m.f[:, i]] for i in range(3))
        inward = (np.cross(b - a, cc - a) * (c - a) * [1, 0, 1]).sum()
        return m if inward > 0 else m.flipped(), rows[2]

    def mouth(self):
        q, h = self.q, self.h
        uv = h.mouth_uv
        wall, _ = self._duct(uv, False, .085, 0., 'interior', None)
        out = [wall]
        if q.lod == 2:
            return [h.fp['mouth'].mesh({'*': None}, 'grille', offset=-.012)]
        # Mesh across the slot, following the nose in plan
        net = h.fp['mouth'].mesh({'*': None}, 'grille', offset=-.052)
        net.uv = net.p[:, [0, 2]]
        out.append(net)
        if q.lod == 0:
            # One fine blade along the slot, the quill once more
            top, low = np.array(S.MOUTH[0][:4]), np.array(S.MOUTH[0][:3:-1])
            x = np.linspace(0, .585, 16)
            z = (np.interp(x, top[:, 0], top[:, 1]) + np.interp(x, low[:, 0], low[:, 1])) / 2 - .004
            sh = h.shell_skin
            from hull import FACE
            from surf import FRONT
            f = sh.locate(np.stack([x, z], 1), FRONT, FACE)
            p = sh.p(f[:, 0], f[:, 1])
            p[0, 0] = 0
            t = unit(np.gradient(p, axis=0))
            fwd = unit(np.stack([-t[:, 1], t[:, 0], 0 * x], 1))
            fwd *= np.sign(fwd[:, 1:2])
            thin = (1 - smooth(.45, .60, x) * .75)[:, None]
            sec = [(-.020, 0), (-.022, .0022), (-.040, .0036), (-.054, 0), (-.040, -.0036), (-.022, -.0022)]
            g = np.stack([p + fwd * a + np.array([0, 0, 1.]) * b * thin for a, b in sec], 1)
            out.append(sweep(g, 'carbon', sharp=(0, 3), caps=(False, True)))
        return out

    def gill(self):
        q, h = self.q, self.h
        if q.lod == 2:
            return [h.fp['gill'].mesh({'*': None}, 'interior', offset=-.008)]
        net = h.fp['gill'].mesh({'*': None}, 'grille' if q.lod == 0 else 'interior', offset=-.036)
        return [net]

    def splitter(self):
        """Carbon blade under the lip, with a dark plinth between."""
        q = self.q
        k = self.lip[:, 1] > 1.735
        lip = resample(self.lip[k], q.pick(.045, .10, .22))
        lip[0, 0] = 0
        t = unit(np.gradient(lip[:, :2], axis=0))
        out2 = np.stack([-t[:, 1], t[:, 0]], 1)
        out2 *= np.sign(out2[:, 1:2] + 1e-9)
        out2[0] = 0, 1
        s = np.linspace(0, 1, len(lip))
        reach = .036 * (1 - .55 * smooth(.55, 1, s))
        at = lambda d, z: np.column_stack([lip[:, :2] + out2 * np.asarray(d).reshape(-1, 1), np.full(len(lip), z)])
        deep = np.column_stack([np.minimum(lip[:, 0] * .92, .76), np.minimum(lip[:, 1] - .20, 1.80 - .10 * s ** 2), 0 * s])
        inner = lambda z: deep + [0, 0, z]
        rows = [inner(.112), at(-.040, .1165), at(reach - .010, .1170), at(reach, .1115), at(reach - .003, .1065), at(reach - .020, .1030), inner(.101)]
        m = ribbon(rows, 'carbon', sharp=(2, 4) if q.lod == 0 else ())
        cap = fill(np.stack([r[-1] for r in rows]), (.2, -1, 0), 'carbon')
        a, b, c = (m.p[m.f[:, i]] for i in range(3))
        up = np.cross(b - a, c - a)[a[:, 2] > .110][:, 2].sum()
        plinth = face(ribbon([np.column_stack([lip[:, :2] - out2 * .018, lip[:, 2] + .014]), at(-.030, .110)], 'interior'), (.3, 1, 0))
        return [m if up > 0 else m.flipped(), plinth, cap]

    # ---------------------------------------------------------------------------------------- mirrors
    def mirror(self):
        """Slim drop on a thin arm that grows out of the shoulder of the door."""
        q = self.q
        out = []
        n, k = q.pick(14, 8, 5), q.pick(18, 10, 6)
        s = np.linspace(0, 1, n)
        yy = .700 - .195 * s
        cx, cz = .985 + .012 * s, .848 + .004 * s
        r = np.sqrt(np.clip(1 - (1 - np.clip(s / .72, 0, 1)) ** 2.3, 0, 1))
        a, b = .083 * r + .001, .0305 * r + .0008
        th = np.linspace(0, 2 * np.pi, k, endpoint=False)
        c, d = np.cos(th), np.sin(th)
        e = lambda v, p: np.sign(v) * np.abs(v) ** p
        g = np.stack([cx[:, None] + a[:, None] * e(c, .80), np.repeat(yy[:, None], k, 1), cz[:, None] + b[:, None] * e(d, .84) + .014 * c[None] * r[:, None]], 2)
        pod = sweep(g, 'paint', caps=(False, False))
        a0, b0, c0 = (pod.p[pod.f[:, i]] for i in range(3))
        ctr = np.array([cx.mean(), yy.mean(), cz.mean()])
        out.append(pod if ((a0 - ctr) * np.cross(b0 - a0, c0 - a0)).sum() > 0 else pod.flipped())
        rim = g[-1]
        inner = rim + (rim.mean(0) - rim) * .10
        deep = inner + np.array([0, .010, 0])
        out.append(face(grid_mesh(np.stack([rim, inner, deep], 1), 'paint_dark', closed_u=True, sharp_v=(1,)), (0, -1, 0)))
        out.append(fill(deep, (0, -1, 0), 'mirror'))
        root = self.h.shell_skin.locate([[.840, .615]], TOP, top_on)
        p0 = self.h.shell_skin.p(*root.T)[0]
        path = through([p0 - [.004, 0, .012], p0 + [.030, -.004, .050], [.930, .598, .846], [.990, .590, .850]], q.pick(8, 5, 3))
        ax = unit(np.gradient(path, axis=0))
        nn = unit(np.cross(ax, [0, 1, 0]))
        f = np.linspace(1.15, .75, len(path))[:, None]
        sec = [(.040, 0), (.022, .0060), (-.024, .0048), (-.044, 0), (-.024, -.0048), (.022, -.0060)]
        g = np.stack([path + np.array([0, 1, 0]) * u * f + nn * v for u, v in sec], 1)
        out.append(sweep(g, 'paint_dark', sharp=(0, 3), caps=(False, False)))
        return out
