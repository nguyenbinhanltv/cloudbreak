"""What is fitted into the skin of a kit car: ducts and blades, lamps, mirrors, splitter, tail, rims, cabin with its driver."""
import numpy as np
import shape as S
from body import top_on
from cockpit import Cockpit
from hull import FACE
from interior import Interior, face_out
from nose import Nose, dot, light_line
from solid import face, fill, lathe, plate, ribbon, rot, sweep, tube
from stern import Stern
from surf import FRONT, TOP, Edge, Mesh, grid_mesh, resample, rounded, smooth, through, unit
from wheels import HUB, RIM, Wheels

UP = np.array([0, 0, 1.])
BLADE = ((-1, 0), (-.55, 1), (.45, .8), (1, 0), (.45, -.8), (-.55, -1))      # section of a small wing: along, across


def outward(m, centre):
    """Turns a closed body so that its faces look away from `centre`."""
    a, b, c = (m.p[m.f[:, i]] for i in range(3))
    return m if ((a - np.asarray(centre, float)) * np.cross(b - a, c - a)).sum() > 0 else m.flipped()


def spar(path, along, across, chord, thick, mat, caps=(True, True)):
    """A small wing along a path: `chord` (half) along `along`, `thick` (half) along `across`, both may change on the way."""
    path = np.asarray(path, float)
    n = len(path)
    a, t = np.broadcast_to(chord, n)[:, None], np.broadcast_to(thick, n)[:, None]
    along, across = np.broadcast_to(along, (n, 3)), np.broadcast_to(across, (n, 3))
    g = np.stack([path + along * a * u + across * t * v for u, v in BLADE], 1)
    return outward(sweep(g, mat, sharp=(0, 3), caps=caps), path.mean(0))


class Ducts:
    """Walls and floors behind the openings of the shell."""

    def __init__(self, hull):
        self.h, self.q = hull, hull.q

    def ring(self, name):
        uv = self.h.outline[name]
        p, _, _, n = self.h.shell_skin.frame(uv[:, 0], uv[:, 1])
        closed = np.linalg.norm(p[0] - p[-1]) < .05 and abs(p[0, 0]) > .02
        return p, n, closed

    def duct(self, name, way, mat='interior', end='interior', shrink=.12, far=None):
        """`way`: the run of the duct as a vector; `end` closes it, seen through the mouth."""
        if name not in self.h.outline:
            return []
        p, n, closed = self.ring(name)
        way = np.asarray(way, float)
        c = p.mean(0) * (1 if closed else [0, 1, 1])
        loop = lambda r: np.vstack([r, r[:1]]) if closed else r
        foot = p - n * .0125
        rows = [foot, foot + way * .45 + (c - p) * shrink * .4, foot + way + (c - p) * shrink]
        if not closed:
            for r in rows:
                r[[0, -1], 0] = 0
        m = ribbon([loop(r) for r in rows], mat)
        a, b, d = (m.p[m.f[:, i]] for i in range(3))
        inner = c - n.mean(0) * .0125 + way * .5
        m = m if (np.cross(b - a, d - a) * (inner - a)).sum() > 0 else m.flipped()
        return [m, fill(rows[2], -way, end)]

    def bars(self, name, pairs, way, chord=.03, thick=.0035, deep=.03, mat='carbon', bow=0.):
        """Blades across an opening, each between two places on its rim, given as shares of the way round."""
        if name not in self.h.outline or self.q.lod == 2:
            return []
        p, n, _ = self.ring(name)
        way = unit(np.asarray(way, float))
        out = []
        for a, b in pairs:
            pa, pb = (p[int(round(k * (len(p) - 1)))] for k in (a, b))
            t = np.linspace(0, 1, self.q.pick(7, 3, 2))[:, None]
            line = pa + (pb - pa) * t + way * (deep + bow * 4 * t * (1 - t))
            out.append(spar(line, way, unit(np.cross(way, pb - pa)), chord, thick, mat, (False, False)))
        return out


class Front(Nose):
    EYES = ()

    def projectors(self, eyes, aim=(.16, .80, .40), deep=.020, side=-.1):
        """Round projectors in the lamp, each a metal ring round its light."""
        q = self.q
        aim = unit(np.array(aim, float))
        ex = unit(np.cross(aim, UP))
        m = np.stack([aim, ex, np.cross(aim, ex)], 1)
        body, light = [], []
        for s0, r in eyes:
            o, _ = self._on([s0], [side], deep)
            if q.lod == 0:
                ring = lathe([(-.016, r + .0036), (.0010, r + .0036), (.0022, r + .0026), (.0010, r + .0010), (-.006, r)], 18, 'metal', sharp=(1, 3))
                ring = ring if ring.n[:, 0].sum() > 0 else ring.flipped()
                ring.least = .6
                body.append(ring.moved(o[0], m))
            if q.lod < 2:
                light.append(dot(o[0] - aim * .004, aim, r * .92, 'headlight', .0030, q.pick(2, 1, 1), q.pick(16, 8, 6)))
        return body, light

    def line(self, s0, s1, k0, k1, half, deep=.0065, ends=(.35, .35), n=26):
        """A line of light in the lamp from s0 to s1, moving from side k0 to k1."""
        q = self.q
        s = np.linspace(s0, s1, q.pick(n, 9, 4))
        f = (s - s0) / (s1 - s0)
        p, nn = self._on(s, k0 + (k1 - k0) * f, deep)
        t = unit(np.gradient(p, axis=0))
        w = half * np.minimum(ends[0] + (1 - ends[0]) * smooth(0, .2, f), ends[1] + (1 - ends[1]) * (1 - smooth(.7, 1, f)))
        sec = [(-1, -.9), (-1, -.1), (-.55, .45), (.55, .45), (1, -.1), (1, -.9)] if q.lod < 2 else [(-1, 0), (0, .3), (1, 0)]
        return face(light_line(p, np.cross(nn, t), nn, w, w, 'headlight', sec, (1, 4) if q.lod < 2 else ()), (0, .5, 1))

    def fins(self, where, deep=.022, tall=.010):
        """Metal leaves across the lamp behind the lights."""
        if self.q.lod:
            return []
        out = []
        for s0 in where:
            p, n = self._on([s0] * 4, np.linspace(-.85, .85, 4), deep)
            t = unit(p[-1] - p[0])
            m = spar(p + n * tall * .4, n[0], np.cross(n[0], t), tall, .0007, 'metal', (False, False))
            m.least = .6
            out.append(m)
        return out

    def net(self, name, deep=.05, mat='grille'):
        """Mesh across an opening of the front, following the nose."""
        q, fp = self.q, self.h.fp
        if name not in fp:
            return []
        if q.lod == 2:
            return [fp[name].mesh({'*': None}, mat, offset=-.012)]
        m = fp[name].mesh({'*': None}, mat, offset=-deep)
        m.uv = m.p[:, [0, 2]]
        return [m]

    def rail(self, pts, chord, thick, deep, mat='carbon', n=16):
        """A blade that follows the nose through an opening, given by its line in front view."""
        q = self.q
        if q.lod == 2:
            return []
        c = through(pts, q.pick(n, 6, 3))
        sh = self.h.shell_skin
        uv = sh.locate(c, FRONT, FACE)
        p = sh.p(uv[:, 0], uv[:, 1])
        if abs(pts[0][0]) < 1e-6:
            p[0, 0] = 0
        t = unit(np.gradient(p, axis=0))
        fwd = unit(np.stack([-t[:, 1], t[:, 0], 0 * t[:, 0]], 1))
        fwd *= np.where(fwd[:, 1:2] < 0, -1, 1)
        s = np.linspace(0, 1, len(p))
        return [spar(p - fwd * deep, fwd, UP, chord * (1 - .5 * smooth(.75, 1, s)), thick, mat, (False, True))]

    def glow(self, pts, half, deep=.012, mat='headlight', n=18, ends=(.3, .3)):
        """A line of light on the nose, given in front view."""
        q, sh = self.q, self.h.shell_skin
        uv = sh.locate(through(pts, q.pick(n, 7, 3)), FRONT, FACE)
        p, _, _, nn = sh.frame(uv[:, 0], uv[:, 1])
        p = p - nn * deep
        t = unit(np.gradient(p, axis=0))
        s = np.linspace(0, 1, len(p))
        w = half * np.minimum(ends[0] + (1 - ends[0]) * smooth(0, .25, s), ends[1] + (1 - ends[1]) * (1 - smooth(.7, 1, s)))
        sec = [(-1, -1.2), (-1, .1), (-.55, .7), (.55, .7), (1, .1), (1, -1.2)] if q.lod < 2 else [(-1, 0), (0, .3), (1, 0)]
        return face(light_line(p, np.cross(nn, t), nn, w, w, mat, sec, (1, 4) if q.lod < 2 else ()), (.2, 1, .1))

    def splitter(self, reach=.040, z=.106, from_y=1.72, mat='carbon'):
        """Carbon blade under the lip, with a dark plinth between."""
        q = self.q
        lip = resample(self.lip[self.lip[:, 1] > from_y], q.pick(.045, .10, .22))
        lip[0, 0] = 0
        t = unit(np.gradient(lip[:, :2], axis=0))
        out2 = np.stack([-t[:, 1], t[:, 0]], 1)
        out2 *= np.sign(out2[:, 1:2] + 1e-9)
        out2[0] = 0, 1
        s = np.linspace(0, 1, len(lip))
        d = reach * (1 - .55 * smooth(.55, 1, s))
        at = lambda e, h: np.column_stack([lip[:, :2] + out2 * np.asarray(e).reshape(-1, 1), np.full(len(lip), h)])
        deep = np.column_stack([np.minimum(lip[:, 0] * .92, .74), np.minimum(lip[:, 1] - .20, 1.80 - .10 * s ** 2), 0 * s])
        rows = [deep + [0, 0, z + .006], at(-.040, z + .0105), at(d - .010, z + .0110), at(d, z + .0055), at(d - .003, z + .0005), at(d - .020, z - .003), deep + [0, 0, z - .005]]
        m = ribbon(rows, mat, sharp=(2, 4) if q.lod == 0 else ())
        a, b, c = (m.p[m.f[:, i]] for i in range(3))
        up = np.cross(b - a, c - a)[a[:, 2] > z + .004][:, 2].sum()
        plinth = face(ribbon([np.column_stack([lip[:, :2] - out2 * .018, lip[:, 2] + .014]), at(-.030, z + .004)], 'interior'), (.3, 1, 0))
        return [m if up > 0 else m.flipped(), plinth, fill(np.stack([r[-1] for r in rows]), (.2, -1, 0), mat)]

    def mirror(self):
        """A pod on a thin arm. S.MIRROR: middle of the glass (x, y, z), half width, half height, length, foot of the arm (x, y)."""
        q = self.q
        (x, y, z), a0, b0, long, foot, *more = S.MIRROR
        sharp = more[0] if more else .84
        n, k = q.pick(14, 8, 5), q.pick(18, 10, 6)
        s = np.linspace(0, 1, n)
        r = np.sqrt(np.clip(1 - (1 - np.clip(s / .72, 0, 1)) ** 2.3, 0, 1))
        a, b = a0 * r + .001, b0 * r + .0008
        th = np.linspace(0, 2 * np.pi, k, endpoint=False)
        c, d = np.cos(th), np.sin(th)
        e = lambda v, p: np.sign(v) * np.abs(v) ** p
        yy = y + long * (1 - s)
        g = np.stack([x - .012 + .012 * s[:, None] + a[:, None] * e(c, .80), np.repeat(yy[:, None], k, 1), z + b[:, None] * e(d, sharp) + .014 * c[None] * r[:, None]], 2)
        out = [outward(sweep(g, 'paint', caps=(False, False)), (x, yy.mean(), z))]
        rim = g[-1]
        inner = rim + (rim.mean(0) - rim) * .10
        deep = inner + np.array([0, .010, 0])
        out.append(face(grid_mesh(np.stack([rim, inner, deep], 1), 'paint_dark', closed_u=True, sharp_v=(1,)), (0, -1, 0)))
        out.append(fill(deep, (0, -1, 0), 'mirror'))
        sh = self.h.shell_skin
        p0 = sh.p(*sh.locate([foot], TOP, top_on).T)[0]
        end = np.array([x - a0 * .55, y + long * .45, z - b0 * .2])
        path = through([p0 - [.004, 0, .012], p0 + (end - p0) * [.35, .4, .62], p0 + (end - p0) * [.72, .8, .97], end], q.pick(8, 5, 3))
        ax = unit(np.gradient(path, axis=0))
        out.append(spar(path, (0, 1, 0), unit(np.cross(ax, [0, 1, 0])), np.linspace(.040, .026, len(path)), .0055, 'paint_dark', (False, False)))
        return out


class Rear(Stern):
    """The end of the body. Lines across it are given by their depth below the edge of the deck, or as a share of the way down to the tray."""
    RAMP = (-1.80, .70, .285)       # where the underside begins to rise, over what length, how far

    def tray(self, x, y):
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        y0, long, rise = self.RAMP
        t = np.clip((y0 - y) / long, 0, 1.15)
        ramp = .100 + rise * t ** 1.35
        xk, zk = np.interp(y, self.low[:, 1], self.low[:, 0]), np.interp(y, self.low[:, 1], self.low[:, 2])
        return ramp + (np.maximum(zk + .006, ramp) - ramp) * smooth(.60, 1.0, x / xk)

    def row(self, d, dy, margin, frac=None):
        q = self.q
        f = np.unique(np.concatenate([np.linspace(0, .86, q.pick(13, 6, 3)), q.pick([.92, .97, 1], [.94, 1], [1])]))
        x = f * (self.xc - margin)
        for _ in range(3):
            zt = self.top(x)
            z = zt - d if frac is None else (zt - d) + (self.foot(x) - (zt - d)) * frac
            x = f * (self.side(np.minimum(z[-1], self.zc)) - margin)
        return np.stack([x, self.y(x) + dy, z], 1)

    def plate(self):
        """The number plate; a fourth number in S.PLATE says how far behind the edge of the deck it stands, where that is not in the mesh."""
        keep, (z, h, w, *dy) = S.PLATE, S.PLATE
        S.PLATE = (z, h, w)
        try:
            out = Stern.plate(self)
        finally:
            S.PLATE = keep
        return [m.moved((0, dy[0] - .060, 0)) for m in out] if dy else out

    def face_of(self, rows, mat, sharp=()):
        m = face(ribbon(rows, mat, sharp=sharp), (0, -1, 0))
        if mat == 'grille':
            m.uv = m.p[:, [0, 2]]
        return m

    def cheek(self, rows, mat='carbon', inset=.003):
        """Between the ends of such rows and the flank."""
        end = np.array([r[-1] for r in rows])
        z = end[:, 2]
        low = np.minimum(z, self.zc - .001) + np.maximum(z - self.zc, 0)
        rim = lambda a, b: np.stack([self.side(low) - a, np.interp(low, self.sz, self.sy) + b, low], 1)
        return face(ribbon([rim(inset, .004), rim(inset + .009, .012), end], mat), (-1, -.4, 0))

    def stroke(self, pts, half, dy, mat='taillight', depth=None, n=24, ends=(.3, .3)):
        """A line of light on the tail through points (x, z); `half` its half height."""
        q = self.q
        c = through(pts, q.pick(n, 8, 4)) if len(pts) > 2 else np.linspace(pts[0], pts[1], q.pick(6, 3, 2))
        p = np.stack([c[:, 0], self.y(c[:, 0]) + dy, c[:, 1]], 1)
        t = unit(np.gradient(p, axis=0))
        out = unit(np.array([.15, -1, .05]) - t * (t @ np.array([.15, -1, .05]))[:, None])
        across = unit(np.cross(out, t))
        s = np.linspace(0, 1, len(p))
        w = half * np.minimum(ends[0] + (1 - ends[0]) * smooth(0, .25, s), ends[1] + (1 - ends[1]) * (1 - smooth(.70, 1, s)))
        d = depth or half * .8
        sec = [(-1, -1.2), (-1, .25), (-.60, .85), (0, 1), (.60, .85), (1, .25), (1, -1.2)] if q.lod == 0 else [(-1, -1), (-.8, .8), (.8, .8), (1, -1)]
        m = light_line(p, across, out, w, np.full(len(p), d), mat, sec, (1, 5) if q.lod == 0 else ())
        return face(m, (.2, -1, .1))

    def strakes(self, xs, drop=.20, start=-1.93, end=.020, mat='carbon'):
        """Upright blades under the diffuser."""
        q, out = self.q, []
        for xf in xs:
            y1 = float(self.y(xf)) + end
            yy = np.linspace(start, y1, q.pick(9, 5, 3))
            topz = self.tray(np.full(len(yy), xf), yy) + .004
            z1 = topz[-1]
            low = [[y1 + .002, z1], [y1 + .030, z1 - drop * .72], [y1 + (start - y1) * .55, max(z1 - drop, .098)], [start + .02, .100]]
            low = rounded(low, [0, .030, .12, 0], q.pick(.02, .06, .2), closed=False)[1:]
            out.append(plate(np.array([*zip(yy, topz), *low]), .008, mat, .0018, ((xf, 0, 0), (0, 1, 0), (0, 0, 1))))
        return out

    def floor_ramp(self, mat='carbon'):
        q = self.q
        y0 = self.RAMP[0] + .005
        f, t = np.linspace(0, 1, q.pick(17, 8, 5)), np.linspace(0, 1, q.pick(15, 6, 4))
        rows = []
        for a in f:
            x_end = a * (np.interp(self.yc, self.low[:, 1], self.low[:, 0]) - .004)
            y1 = float(self.y(x_end)) + .018 if a < 1 else self.yc + .010
            yy = y0 + (y1 - y0) * t
            x = a * (np.interp(yy, self.low[:, 1], self.low[:, 0]) - .006 + .008 * (yy - y0) / (y1 - y0))
            rows.append(np.stack([x, yy, self.tray(x, yy)], 1))
        out = [face(ribbon(rows, mat), (0, 0, -1))]
        end = np.array([r[-1] for r in rows])
        end[0, 0] = 0
        prof = [(0, 0), (-.007, .003), (-.0095, .010), (-.007, .017), (.004, .020), (.075, .018)]
        prof = prof if q.lod == 0 else [prof[i] for i in (0, 2, 4, 5)]
        # At its outer end the lip runs out on the flank instead of reaching past it.
        last = np.where(np.arange(len(end)) == len(end) - 1, .25, 1.)[:, None]
        tuck = np.array([-.006, 0, 0]) * (last < 1)
        out.append(face(ribbon([end + tuck + np.array([0, d, h]) * last for d, h in prof], mat, sharp=(4,) if q.lod == 0 else ()), (0, -1, .3)))
        return out

    def pipes(self, places, r, wide=1., mat='exhaust'):
        """Tips of an exhaust in local space round S.PIPE: `places` are (x, z) from there."""
        self.PIPE_R, self.WIDE = r, wide
        return [m.moved((x, 0, z)) for x, z in places for m in Stern.exhaust(self)]

    def collars(self, places, r, wide=1.):
        self.PIPE_R, self.WIDE = r, wide
        return [m.moved((x, 0, z)) for x, z in places for m in self.bezel()]


class Spokes(Wheels):
    """Rims from a list of blades round the hub, in five equal sectors: `design(w, R, h, hub)` gives the blades of one sector."""

    def blades(self, w, R, h, hub):
        raise NotImplementedError

    def blade(self, bend, half, axial, depth, r0, r1, k=9, bevel=True, mat='rim'):
        """One spoke; every argument a function of 0..1 from the hub to the rim: angle, half width in metres, place on the axle, thickness."""
        q = self.q
        t = np.linspace(0, 1, q.pick(k, 4, 2))
        rho = r0 + (r1 - r0) * t
        a = np.pi / 2 + bend(t)
        er, et = np.stack([0 * a, np.cos(a), np.sin(a)], 1), np.stack([0 * a, -np.sin(a), np.cos(a)], 1)
        c = rho[:, None] * er + axial(t)[:, None] * np.array([1., 0, 0])
        w, z, ch = half(t), np.zeros(len(t)), .0028
        d = depth(t)
        sec = lambda u, x: c + (w * u)[:, None] * et + np.stack([x, 0 * x, 0 * x], 1)
        e = 1 - np.minimum(ch / w, .6)
        rows = [sec(-.80, -d), sec(-1, z - ch), sec(-e, z), sec(0, z + .0010), sec(e, z), sec(1, z - ch), sec(.80, -d)]
        rows = rows if q.lod == 0 else [rows[i] for i in (0, 2, 4, 6)]
        b = outward(sweep(np.stack(rows, 1), mat, sharp=(0, 1, 2, 4, 5, 6) if q.lod == 0 else (1, 2), caps=(False, False)), c.mean(0) - [.01, 0, 0])
        b.spoke = True
        out = [b]
        if q.lod == 0 and bevel:
            for u0, d0, u1, d1 in ((-1, z - ch, -e, z), (e, z, 1, z - ch)):
                up = np.array([.0003, 0, 0])
                strip = face(ribbon([sec(u0, d0) + up, sec(u1, d1) + up], 'metal'), (1, 0, 0))
                strip.spoke = True
                out.append(strip)
        return out

    def rim(self, w):
        _, _, r, width = S.WHEELS[w]
        q, h, R, hub = self.q, width / 2, RIM[w], HUB[w]
        n = q.pick(60, 25, 12)
        lip = [(h - .022, R + .005), (h - .0085, R + .005), (h - .0050, R + .0018), (h - .0050, R - .0022), (h - .0085, R - .0060), (h - .021, R - .0075),
               (h - .030, R - .0150), (h * .30, R - .0210), (-h * .55, R - .0240), (-h + .020, R - .0120), (-h + .012, R + .002)]
        if q.lod:
            lip = [lip[i] for i in ((1, 3, 6, 8, 10) if q.lod == 1 else (1, 6, 10))]
        m = lathe(lip, n, 'rim', sharp=(1, 4, 6) if q.lod == 0 else ())
        inner = np.hypot(m.p[:, 1], m.p[:, 2]) < R - .01
        m = m if (m.n * m.p)[inner][:, 1:].sum() < 0 else m.flipped()
        out = [m]
        if q.lod == 2:
            th = np.linspace(0, 2 * np.pi, 10, endpoint=False)
            star = np.array([[h - .035 if i % 2 else hub, (R - .01 if i % 2 == 0 else .10) * np.cos(a), (R - .01 if i % 2 == 0 else .10) * np.sin(a)] for i, a in enumerate(th)])
            p = np.vstack([[[hub + .01, 0, 0]], star])
            return out + [Mesh(p, np.tile([1.0, 0, 0], (11, 1)), [[0, i + 1, (i + 1) % 10 + 1] for i in range(10)], p[:, 1:], 'rim')]
        sector = self.blades(w, R, h, hub)
        for k in range(5):
            out += [b.moved(r=rot('x', 72 * k)) for b in sector]
        hubp = [(hub - .050, .058), (hub - .012, .060), (hub - .002, .054), (hub + .002, .044), (hub + .002, .030)]
        m = lathe(hubp, q.pick(30, 10, 0), 'rim', sharp=(1, 3) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        nut = [(hub + .002, .0300), (hub + .016, .0275), (hub + .0195, .0240), (hub + .0195, .0165), (hub + .0135, .0145), (hub + .0135, .0001)]
        m = lathe(nut, q.pick(20, 10, 0), 'metal', sharp=(2, 3, 4) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        return out


class Cabin(Cockpit):
    """The shared cabin moved to where this car carries it (S.CABIN metres towards the nose), with somebody at the wheel."""

    def build(self):
        if self.q.lod:
            return []
        import cockpit
        back, cockpit.BULKHEAD = cockpit.BULKHEAD, getattr(S, 'BULKHEAD', cockpit.BULKHEAD + S.CABIN)
        keep = Cockpit.wheel
        Cockpit.wheel = lambda _: []
        try:
            out = Cockpit.build(self)
        finally:
            Cockpit.wheel, cockpit.BULKHEAD = keep, back
        # Of what was just built only the seats and the dash stand at the place of the other car; linings hang from this one.
        for m in out[:self.LOOSE]:
            m.p[:, 1] += S.CABIN
            m.p[:, 0] *= getattr(S, 'CABIN_WIDE', 1.)
        for m in out[2:self.LOOSE]:
            m.p[:, 2] += getattr(S, 'DASH', 0.)
        return out + self.driver()

    LOOSE = 6       # two seats, dash, tunnel, two screens

    def roof_over(self, x, y):
        d = self.h.drop
        return float(d.p(*d.locate([[x, y]], TOP, top_on).T)[0, 2])

    def driver(self):
        """Helmet, shoulders, arms. Left-hand drive."""
        y = S.CABIN - .130
        x = -.330 * getattr(S, 'CABIN_WIDE', 1.)
        top = min(self.roof_over(abs(x), y) - .035, .985)
        o = np.array([x, y, top - .128])
        u, v = np.linspace(0, 2 * np.pi, 20, endpoint=False), np.linspace(.02, np.pi - .35, 12)
        ball = lambda u, v, r: np.stack([np.cos(u)[:, None] * np.sin(v) * .118 * r, np.sin(u)[:, None] * np.sin(v) * .136 * r, np.broadcast_to(np.cos(v) * .128 * r, (len(u), len(v)))], 2) + o
        shell = outward(grid_mesh(ball(u, v, 1), 'paint', closed_u=True), o)
        pane = outward(grid_mesh(ball(np.linspace(.28, np.pi - .28, 12), np.linspace(1.12, 1.78, 5), 1.025), 'paint_dark'), o)
        chest = [(o[2] - .11, .060, .065), (o[2] - .155, .135, .085), (o[2] - .20, .205, .105), (o[2] - .30, .200, .120), (o[2] - .48, .165, .110)]
        k = np.linspace(0, 2 * np.pi, 16, endpoint=False)
        body = np.stack([np.stack([x + a * np.cos(k), y - .045 + b * np.sin(k), np.full(16, z)], 1) for z, a, b in chest])
        out = [shell, pane, outward(grid_mesh(body, 'interior', closed_v=True), (x, y - .045, o[2] - .3))]
        hand = self.wheel_at()
        for s in (-1, 1):
            a = np.array([x + s * .190, y - .035, o[2] - .205])
            b = hand + [s * .150, -.045, .012]
            elbow = (a + b) / 2 + [s * .060, -.02, -.085]
            out.append(tube(through([a, elbow, b], 9), np.linspace(.052, .036, 9) if False else .042, 'interior', 9))
        return out

    def wheel_at(self):
        return np.array([-.330 * getattr(S, 'CABIN_WIDE', 1.), .420 + S.CABIN, .682 + getattr(S, 'DASH', 0.)])

    def steering(self):
        """Steering wheel with two gloves, about its own axle: the game turns it."""
        if self.q.lod:
            return [], (0, 0, 0)
        th = np.linspace(0, 2 * np.pi, 29)
        ring = np.stack([.165 * np.cos(th), 0 * th, .155 * np.clip(np.sin(th), -.78, .86)], 1)
        k = np.linspace(0, 2 * np.pi, 7, endpoint=False)
        rad = unit(ring * [1, 0, 1])
        g = ring[:, None] + .014 * np.cos(k)[None, :, None] * rad[:, None] + .014 * np.sin(k)[None, :, None] * np.array([0, 1.0, 0])
        m = [face_out(grid_mesh(g, 'interior', closed_v=True), ring)]
        m.append(plate(rounded([[-.055, -.045], [.055, -.045], [.060, .032], [-.060, .032]], .02, .03), .030, 'interior', .004, ((0, -.004, 0), (1, 0, 0), (0, 0, 1))))
        u, v = np.linspace(0, 2 * np.pi, 10, endpoint=False), np.linspace(.01, np.pi - .01, 7)
        for s in (-1, 1):
            m.append(plate([[s * .045, -.020], [s * .165, -.012], [s * .165, .014], [s * .045, .022]], .010, 'metal', .002, ((0, -.002, 0), (1, 0, 0), (0, 0, 1))))
            at = np.array([s * .160, -.008, .012])
            fist = np.stack([np.cos(u)[:, None] * np.sin(v) * .036, np.sin(u)[:, None] * np.sin(v) * .034, np.broadcast_to(np.cos(v) * .050, (10, 7))], 2) + at
            m.append(outward(grid_mesh(fist, 'paint_dark', closed_u=True), at))
        return [p.moved(r=rot('x', -24)) for p in m], tuple(self.wheel_at())
