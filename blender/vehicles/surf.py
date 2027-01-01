"""
Small surface kernel for car bodies.

A `Skin` is a cubic B-spline surface over a control net. Rows marked as creases split it into independent splines
that share the row, and a curvature-continuous fillet of any width runs along each crease, so a character line can be
razor sharp on the door and melt away into the fender. Panels are cut out in parameter space: curves drawn in side,
top or front view are projected onto the skin, a constrained triangulation follows them exactly, and every vertex gets
the true surface normal. Highlights therefore depend on the control net only, never on the triangulation.
"""
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

SIDE, TOP, FRONT = (1, 2), (0, 1), (0, 2)


def unit(a):
    a = np.asarray(a, float)
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def basis(x, m, p=3):
    """Clamped uniform B-spline basis with m control points, x in 0..1 -> (len(x), m)."""
    x = np.clip(np.asarray(x, float), 0, 1)
    p = min(p, m - 1)
    inner = m - p
    knots = np.concatenate([np.zeros(p), np.linspace(0, 1, inner + 1), np.ones(p)])
    b = np.zeros((len(x), len(knots) - 1))
    span = np.clip(np.searchsorted(knots, x, side='right') - 1, p, m - 1)
    b[np.arange(len(x)), span] = 1
    for d in range(1, p + 1):
        for i in range(len(knots) - 1 - d):
            l, r = knots[i + d] - knots[i], knots[i + d + 1] - knots[i + 1]
            v = 0.0
            if l > 0:
                v = v + (x - knots[i]) / l * b[:, i]
            if r > 0:
                v = v + (knots[i + d + 1] - x) / r * b[:, i + 1]
            b[:, i] = v
    return b[:, :m]


def curve(ctrl, n=100, closed=False):
    """Points on a cubic B-spline; closed curves wrap round."""
    c = np.asarray(ctrl, float)
    if closed:
        m = len(c)
        t = np.linspace(0, m, n, endpoint=False)
        i = np.floor(t).astype(int)
        f = (t - i)[:, None]
        w = [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f ** 2 + 4) / 6, (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) / 6, f ** 3 / 6]
        return sum(w[k] * c[(i + k - 1) % m] for k in range(4))
    return basis(np.linspace(0, 1, n), len(c)) @ c


def through(pts, n=100):
    """C2 curve that passes through every point (natural cubic spline over chord length)."""
    p = np.asarray(pts, float)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    x = np.linspace(0, t[-1], n) if np.isscalar(n) else np.asarray(n, float) * t[-1]
    return spline1d(t, p, x)


def centred(pts, n=60):
    """Curve through points that start on the centreline (x = 0), smooth across it into its mirror image."""
    p = np.asarray(pts, float)
    return through(np.vstack([p[:0:-1] * [-1, 1], p]), 2 * n - 1)[n - 1:]


def spline1d(t, p, x):
    """Natural cubic spline through (t, p) evaluated at x; linear beyond the ends."""
    t, x = np.asarray(t, float), np.asarray(x, float)
    p = np.asarray(p, float)
    flat = p.ndim == 1
    p = p.reshape(len(t), -1)
    n = len(t)
    h = np.diff(t)
    a = np.zeros((n, n))
    r = np.zeros_like(p)
    a[0, 0] = a[-1, -1] = 1
    for i in range(1, n - 1):
        a[i, i - 1], a[i, i], a[i, i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        r[i] = 6 * ((p[i + 1] - p[i]) / h[i] - (p[i] - p[i - 1]) / h[i - 1])
    m = np.linalg.solve(a, r)
    k = np.clip(np.searchsorted(t, x, side='right') - 1, 0, n - 2)
    xc = np.clip(x, t[0], t[-1])
    u, v = (t[k + 1] - xc)[:, None], (xc - t[k])[:, None]
    hk = h[k][:, None]
    y = m[k] * u ** 3 / (6 * hk) + m[k + 1] * v ** 3 / (6 * hk) + (p[k] / hk - m[k] * hk / 6) * u + (p[k + 1] / hk - m[k + 1] * hk / 6) * v
    lo, hi = x < t[0], x > t[-1]
    if lo.any():
        y[lo] += ((p[1] - p[0]) / h[0] - h[0] * m[1] / 6) * (x[lo] - t[0])[:, None]
    if hi.any():
        y[hi] += ((p[-1] - p[-2]) / h[-1] + h[-1] * m[-2] / 6) * (x[hi] - t[-1])[:, None]
    return y[:, 0] if flat else y


def resample(p, step, closed=False):
    """Even spacing along a polyline, never coarser than `step`."""
    p = np.asarray(p, float)
    q = np.vstack([p, p[:1]]) if closed else p
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    n = max(2, int(np.ceil(t[-1] / step)))
    x = np.linspace(0, t[-1], n + 1)
    out = np.stack([np.interp(x, t, q[:, k]) for k in range(q.shape[1])], 1)
    return out[:-1] if closed else out


def rounded(pts, radius, step=0.012, closed=True):
    """Polygon with rounded corners as a dense polyline. `radius` is one number or one per corner."""
    p = np.asarray(pts, float)
    n = len(p)
    r = np.broadcast_to(np.asarray(radius, float), (n,))
    out = []
    for i in range(n):
        if not closed and i in (0, n - 1):
            out.append(p[i])
            continue
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        da, dc = a - b, c - b
        la, lc = np.linalg.norm(da), np.linalg.norm(dc)
        d = min(r[i], la * 0.48, lc * 0.48)
        if d < 1e-5:
            out.append(b)
            continue
        s, e = b + da / la * d, b + dc / lc * d
        k = max(3, int(np.ceil(d * 1.6 / step)))
        t = np.linspace(0, 1, k + 1)[:, None]
        # rational quadratic, close to a circular arc
        w = max(0.35, np.sin(0.5 * np.arccos(np.clip(da @ dc / la / lc, -1, 1))))
        den = (1 - t) ** 2 + 2 * w * t * (1 - t) + t ** 2
        out.extend((((1 - t) ** 2) * s + 2 * w * t * (1 - t) * b + t ** 2 * e) / den)
    return np.asarray(out)


class Skin:
    """
    B-spline surface. `net` is (stations, rows, 3). `creases` maps a row to its fillet half width in metres, one number
    or one per station. `post` displaces finished points (arch flares and other local forms).
    """

    def __init__(self, net, creases=None, post=None):
        self.net = np.asarray(net, float)
        self.nu, self.nv = self.net.shape[:2]
        self.creases = {k: np.broadcast_to(np.asarray(w, float), (self.nu,)).copy() for k, w in (creases or {}).items()}
        self.breaks = [0] + sorted(self.creases) + [self.nv - 1]
        self.post = post
        self._grid = None

    def raw(self, u, v, side=0):
        """Unfilleted surface. On a crease `side` < 0 takes the strip below it."""
        u, v = np.asarray(u, float), np.asarray(v, float)
        bu = basis(u / (self.nu - 1), self.nu)
        out = np.zeros((len(u), 3))
        for a, b in zip(self.breaks[:-1], self.breaks[1:]):
            m = (v > a) & (v <= b) if side < 0 else (v >= a) & (v < b)
            if a == 0:
                m |= v <= 0
            if b == self.nv - 1:
                m |= v >= b
            if m.any():
                bv = basis((v[m] - a) / (b - a), b - a + 1)
                out[m] = np.einsum('ni,nj,ijk->nk', bu[m], bv, self.net[:, a:b + 1], optimize=True)
        return out

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        p = self.raw(u, v)
        h = 1e-3
        for k, width in self.creases.items():
            near = np.abs(v - k) < 0.98
            if not near.any():
                continue
            idx = np.nonzero(near)[0]
            uu = u[idx]
            d = basis(uu / (self.nu - 1), self.nu) @ width
            kk = np.full(len(uu), float(k))
            c = self.raw(uu, kk)
            sl = np.linalg.norm(c - self.raw(uu, kk - h, -1), axis=1) / h
            su = np.linalg.norm(self.raw(uu, kk + h) - c, axis=1) / h
            dl, du = np.minimum(d / sl, 0.95), np.minimum(d / su, 0.95)
            t = v[idx] - k
            m = (t > -dl) & (t < du)
            if not m.any():
                continue
            idx, uu, kk, dl, du, t = idx[m], uu[m], kk[m], dl[m], du[m], t[m]
            va, vb = kk - dl, kk + du
            a, b = self.raw(uu, va, -1), self.raw(uu, vb)
            ta = (a - self.raw(uu, va - h, -1)) / h * (2 * dl)[:, None]
            tb = (self.raw(uu, vb + h) - b) / h * (2 * du)[:, None]
            s = np.where(t < 0, 0.5 + 0.5 * t / dl, 0.5 + 0.5 * t / du)[:, None]
            s3 = s ** 3
            h0 = 1 - s3 * (10 - 15 * s + 6 * s * s)
            h1 = s - s3 * (6 - 8 * s + 3 * s * s)
            h2 = -s3 * (4 - 7 * s + 3 * s * s)
            p[idx] = h0 * a + (1 - h0) * b + h1 * ta + h2 * tb
        return p

    def p(self, u, v):
        q = self.base(u, v)
        return self.post(q) if self.post else q

    def frame(self, u, v, e=2e-4):
        """Position, d/du, d/dv, unit normal (outward for nets listed bottom-to-top, nose-to-tail on the right side)."""
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        u0, u1 = np.clip(u - e, 0, self.nu - 1), np.clip(u + e, 0, self.nu - 1)
        v0, v1 = np.clip(v - e, 0, self.nv - 1), np.clip(v + e, 0, self.nv - 1)
        pu = (self.p(u1, v) - self.p(u0, v)) / (u1 - u0)[:, None]
        pv = (self.p(u, v1) - self.p(u, v0)) / (v1 - v0)[:, None]
        return self.p(u, v), pu, pv, unit(np.cross(pv, pu))

    def n(self, u, v):
        return self.frame(u, v)[3]

    def grid(self, a=220, b=160):
        if self._grid is None:
            u, v = np.meshgrid(np.linspace(0, self.nu - 1, a), np.linspace(0, self.nv - 1, b), indexing='ij')
            u, v = u.ravel(), v.ravel()
            p, _, _, n = self.frame(u, v)
            self._grid = u, v, p, n
        return self._grid

    def locate(self, q, view, where=None):
        """(u, v) of the points that appear at q in one orthographic view. `where(p, n)` selects the visible layer."""
        q = np.atleast_2d(np.asarray(q, float))
        u, v, p, n = self.grid()
        ax = list(view)
        ok = np.ones(len(u), bool) if where is None else where(p, n)
        gu, gv, gp = u[ok], v[ok], p[ok][:, ax]
        near = np.empty(len(q), int)
        for i in range(0, len(q), 64):
            near[i:i + 64] = np.argmin(((q[i:i + 64, None] - gp[None]) ** 2).sum(2), 1)
        uu, vv = gu[near].copy(), gv[near].copy()
        for _ in range(14):
            pp, pu, pv, _ = self.frame(uu, vv)
            r = q - pp[:, ax]
            a, b, c, d = pu[:, ax[0]], pv[:, ax[0]], pu[:, ax[1]], pv[:, ax[1]]
            det = a * d - b * c
            det = np.where(np.abs(det) < 1e-7, 1e-7, det)
            du, dv = (d * r[:, 0] - b * r[:, 1]) / det, (a * r[:, 1] - c * r[:, 0]) / det
            uu = np.clip(uu + np.clip(du, -0.35, 0.35), 0, self.nu - 1)
            vv = np.clip(vv + np.clip(dv, -0.25, 0.25), 0, self.nv - 1)
        return np.stack([uu, vv], 1)

    def nearest(self, q):
        """(u, v) of the surface point closest to each 3D point."""
        q = np.atleast_2d(np.asarray(q, float))
        u, v, p, _ = self.grid()
        near = np.empty(len(q), int)
        for i in range(0, len(q), 64):
            near[i:i + 64] = np.argmin(((q[i:i + 64, None] - p[None]) ** 2).sum(2), 1)
        uu, vv = u[near].copy(), v[near].copy()
        for _ in range(10):
            pp, pu, pv, _ = self.frame(uu, vv)
            r = q - pp
            a, b, c = (pu * pu).sum(1), (pu * pv).sum(1), (pv * pv).sum(1)
            e, f = (pu * r).sum(1), (pv * r).sum(1)
            det = np.maximum(a * c - b * b, 1e-12)
            uu = np.clip(uu + np.clip((c * e - b * f) / det, -0.35, 0.35), 0, self.nu - 1)
            vv = np.clip(vv + np.clip((a * f - b * e) / det, -0.25, 0.25), 0, self.nv - 1)
        return np.stack([uu, vv], 1)


class Metric:
    """Separable stretch of (u, v) into approximate metres, so that triangles come out well shaped."""

    def __init__(self, skin):
        u, v, p, _ = skin.grid()
        a, b = 220, 160
        g = p.reshape(a, b, 3)
        lu = np.linalg.norm(np.diff(g, axis=0), axis=2).mean(1)
        lv = np.linalg.norm(np.diff(g, axis=1), axis=2).mean(0)
        self.u, self.v = u.reshape(a, b)[:, 0], v.reshape(a, b)[0]
        self.U, self.V = np.concatenate([[0], np.cumsum(lu)]), np.concatenate([[0], np.cumsum(lv)])

    def fwd(self, uv):
        return np.stack([np.interp(uv[:, 0], self.u, self.U), np.interp(uv[:, 1], self.v, self.V)], 1)

    def inv(self, m):
        return np.stack([np.interp(m[:, 0], self.U, self.u), np.interp(m[:, 1], self.V, self.v)], 1)


class Mesh:
    """
    Indexed triangles with their own normals and metric texture coordinates. Hard edges are split vertices.
    Optional marks travel to the game in the vertex colour: `spoke` is True for what a fast wheel blurs away, `line`
    holds per vertex 0 inside a shut line, .5 on its rim and up to 1 at LINE_REACH from it, and `across` the direction
    in which v grows on a slim light, so that the game can draw it at least a pixel wide.
    """

    spoke = False
    line = None
    across = None
    least = 0                       # occlusion never goes below it: the inside of a lamp has light of its own

    def __init__(self, p, n, f, uv=None, mat='paint'):
        self.p, self.n = np.asarray(p, float).reshape(-1, 3), np.asarray(n, float).reshape(-1, 3)
        self.f = np.asarray(f, int).reshape(-1, 3)
        self.uv = np.zeros((len(self.p), 2)) if uv is None else np.asarray(uv, float).reshape(-1, 2)
        self.mat = mat

    def _like(self, p, n, f, turn=np.eye(3)):
        m = Mesh(p, n, f, self.uv.copy(), self.mat)
        m.spoke, m.line, m.least = self.spoke, self.line, self.least
        m.across = None if self.across is None else self.across @ turn.T
        return m

    def mirrored(self):
        s = np.array([-1.0, 1, 1])
        return self._like(self.p * s, self.n * s, self.f[:, ::-1], np.diag(s))

    def moved(self, t=(0, 0, 0), r=None):
        """`r` is a 3x3 rotation applied before the translation."""
        m = np.eye(3) if r is None else np.asarray(r, float)
        return self._like(self.p @ m.T + np.asarray(t, float), self.n @ m.T, self.f.copy(), m)

    def flipped(self):
        return self._like(self.p, -self.n, self.f[:, ::-1])


def join(meshes, mat=None):
    meshes = [m for m in meshes if m is not None and len(m.f)]
    if not meshes:
        return Mesh(np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 3), int), mat=mat or 'paint')
    o = np.cumsum([0] + [len(m.p) for m in meshes[:-1]])
    return Mesh(np.vstack([m.p for m in meshes]), np.vstack([m.n for m in meshes]),
                np.vstack([m.f + k for m, k in zip(meshes, o)]), np.vstack([m.uv for m in meshes]), mat or meshes[0].mat)


LINE_REACH = .06


class Edge:
    """
    How a panel ends at a cut: distance kept from the curve, round-over radius, depth of the return flange. `line` is
    for a shut line between two panels, which the game draws finer than a pixel from afar.
    """

    def __init__(self, inset=0.0, r=0.0022, depth=0.012, steps=2, lean=0.0, line=False):
        self.inset, self.r, self.depth, self.steps, self.lean, self.line = inset, r, depth, steps, lean, line


def _clearance(g, lines):
    """Distance from each point to the nearest polyline, in the plane or in space."""
    best = np.full(len(g), np.inf)
    for q in lines:
        a, b = q[:-1], q[1:]
        ab = b - a
        l2 = np.maximum((ab ** 2).sum(1), 1e-14)
        for i in range(0, len(g), 512):
            w = g[i:i + 512, None] - a[None]
            t = np.clip((w * ab[None]).sum(2) / l2, 0, 1)
            best[i:i + 512] = np.minimum(best[i:i + 512], np.sqrt(((w - t[..., None] * ab[None]) ** 2).sum(2)).min(1))
    return best


def trim(skin, us, vs, cuts, seeds, guides=(), rails=(), clear=0.45):
    """
    Cuts a skin along named curves. `cuts` is {name: (uv points, closed)}, `seeds` is {panel: [uv, ...]}.
    `rails` are uv polylines that triangles must follow without being separated, `guides` only add their points.
    Returns {panel: Patch}. Areas without a seed are dropped.
    """
    met = Metric(skin)
    pts, edges, tags = [], [], []

    def add(uvm, closed, tag):
        o = len(pts)
        pts.extend(uvm)
        n = len(uvm)
        for i in range(n if closed else n - 1):
            edges.append((o + i, o + (i + 1) % n))
            tags.append(tag)

    lines = []
    for name, (uv, closed) in cuts.items():
        m = met.fwd(np.asarray(uv, float))
        add(m, closed, name)
        q = np.vstack([m, m[:1]]) if closed else m
        lines.append(q)
    us, vs = np.unique(np.concatenate([[0], us, [skin.nu - 1]])), np.unique(np.concatenate([[0], vs, [skin.nv - 1]]))
    U, V = met.fwd(np.stack([us, np.zeros_like(us)], 1))[:, 0], met.fwd(np.stack([np.zeros_like(vs), vs], 1))[:, 1]
    for tag, x, along in (('u0', U[0], V), ('u1', U[-1], V)):
        add(np.stack([np.full_like(along, x), along], 1), False, tag)
    for tag, y, along in (('v0', V[0], U), ('v1', V[-1], U)):
        add(np.stack([along, np.full_like(along, y)], 1), False, tag)
    for uv in rails:
        m = met.fwd(np.asarray(uv, float))
        add(m, False, None)
        lines.append(m)
    solid = list(lines)
    for uv in guides:
        m = met.fwd(np.asarray(uv, float))
        far = _clearance(m, solid) > 0.004
        pts.extend(m[far])
        lines.append(m)
    # Interior grid points; any that crowd a cut would only make slivers.
    gu, gv = np.meshgrid(U[1:-1], V[1:-1], indexing='ij')
    su, sv = np.gradient(U)[1:-1], np.gradient(V)[1:-1]
    room = clear * np.minimum(*np.meshgrid(su, sv, indexing='ij')).ravel()
    g = np.stack([gu.ravel(), gv.ravel()], 1)
    pts.extend(g[_clearance(g, lines) > room])

    vo, eo, fo, _, orig, _ = delaunay_2d_cdt([Vector(map(float, p)) for p in pts], edges, [], 0, 1e-7, True)
    vo = np.array([(p[0], p[1]) for p in vo])
    fo = np.array([f for f in fo if len(f) == 3], int)
    wall = {}
    for e, o in zip(eo, orig):
        t = [tags[k] for k in o if k < len(tags) and tags[k]]
        if t:
            wall[(min(e), max(e))] = next((x for x in t if x not in ('u0', 'u1', 'v0', 'v1')), t[0])
    a, b, c = vo[fo[:, 0]], vo[fo[:, 1]], vo[fo[:, 2]]
    area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    # (u, v) is a left-handed chart of the outside, so outward facing triangles run clockwise in it.
    fo[area > 0] = fo[area > 0][:, ::-1]
    fo = fo[np.abs(area) > 1e-13]

    owner = {}
    for i, f in enumerate(fo):
        for x, y in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
            owner.setdefault((min(x, y), max(x, y)), []).append(i)
    region = np.full(len(fo), -1)
    a, b, c = vo[fo[:, 0]], vo[fo[:, 1]], vo[fo[:, 2]]

    def find(q):
        s = lambda p0, p1: (p1[:, 0] - p0[:, 0]) * (q[1] - p0[:, 1]) - (p1[:, 1] - p0[:, 1]) * (q[0] - p0[:, 0])
        hit = np.nonzero((s(a, b) <= 1e-12) & (s(b, c) <= 1e-12) & (s(c, a) <= 1e-12))[0]
        return hit[0] if len(hit) else None

    names = list(seeds)
    for r, name in enumerate(names):
        for seed in seeds[name]:
            start = find(met.fwd(np.array([seed], float))[0])
            if start is None or region[start] == r:
                continue
            if region[start] >= 0:
                raise ValueError(f'panels {names[region[start]]} and {name} are not separated by the cuts')
            stack = [start]
            region[start] = r
            while stack:
                f = fo[stack.pop()]
                for x, y in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
                    k = (min(x, y), max(x, y))
                    if k in wall:
                        continue
                    for j in owner[k]:
                        if region[j] < 0:
                            region[j] = r
                            stack.append(j)
    out = {}
    uv = met.inv(vo)
    for r, name in enumerate(names):
        f = fo[region == r]
        used, inv = np.unique(f, return_inverse=True)
        f = inv.reshape(-1, 3)
        border = []
        count = {}
        for t in f:
            for x, y in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                count[(x, y)] = 1
        for (x, y) in count:
            if (y, x) not in count:
                k = (min(used[x], used[y]), max(used[x], used[y]))
                border.append((x, y, wall.get(k, '?')))
        out[name] = Patch(skin, uv[used], f, border, vo[used])
    return out


def split_chords(uv, metric, f, walls):
    """
    Puts a vertex in the middle of every inner edge that runs from wall to wall. Along such an edge the distance to
    the walls, interpolated from its two ends, would be zero all the way.
    """
    on = {v for w in walls for v in w}
    uv, metric, tri, at = list(uv), list(metric), [list(t) for t in f], {}
    for i, t in enumerate(tri):
        for k in range(3):
            at.setdefault(frozenset((t[k], t[(k + 1) % 3])), set()).add(i)
    for e in [e for e, of in at.items() if len(of) == 2 and e <= on]:
        a, b = e
        m = len(uv)
        uv.append((uv[a] + uv[b]) / 2)
        metric.append((metric[a] + metric[b]) / 2)
        for i in list(at[e]):
            t = tri[i]
            k = next(k for k in range(3) if {t[k], t[(k + 1) % 3]} == e)
            x, y, z = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
            tri[i] = [x, m, z]
            # Only edges between old vertices are ever split later.
            far = at.get(frozenset((y, z)), set())
            far.discard(i)
            far.add(len(tri))
            tri.append([m, y, z])
    return np.array(uv), np.array(metric), np.array(tri)


class Patch:
    """A trimmed piece of a skin, still in parameter space."""

    def __init__(self, skin, uv, f, border, metric):
        self.skin, self.uv, self.f, self.border, self.metric = skin, uv, f, border, metric

    def mesh(self, edges, mat='paint', offset=0.0, lift=None):
        """
        Builds the triangles. `edges` maps a cut name to an Edge; '*' is the default, None leaves the border open.
        `offset` moves the whole panel along its normal; `lift(p, n)` gives a per-vertex offset instead.
        """
        s = self.skin
        style = lambda t: edges.get(t, edges.get('*'))
        walls = [(x, y) for x, y, t in self.border if style(t) is not None and style(t).line]
        uv, metric, tris = split_chords(self.uv, self.metric, self.f, walls) if walls else (self.uv.copy(), self.metric, self.f)
        p, pu, pv, n = s.frame(uv[:, 0], uv[:, 1])
        nxt = {}
        for x, y, t in self.border:
            nxt.setdefault(x, []).append((y, t))
        prv = {}
        for x, y, t in self.border:
            prv.setdefault(y, []).append((x, t))
        # Move the border inwards, mitred where two edges with different insets meet.
        miter = {}
        for x in nxt:
            if x not in prv:
                continue
            rows, rhs = [], []
            for (o, t), sign in ((nxt[x][0], 1), (prv[x][0], -1)):
                st = style(t)
                d = unit((p[o] - p[x]) * sign)
                inward = unit(np.cross(n[x], d))
                rows.append(inward)
                rhs.append(0.0 if st is None else st.inset + st.r)
            miter[x] = rows
            if max(rhs) <= 0:
                continue
            a = np.array(rows)
            k = a @ a.T
            if k[0, 1] > 0.98:
                q = unit(a[0] + a[1]) * max(rhs)
            else:
                q = a.T @ np.linalg.solve(k, np.array(rhs))
                q *= min(1.0, 3 * max(rhs) / max(np.linalg.norm(q), 1e-9))
            j = np.stack([pu[x], pv[x]], 1)
            uv[x] += np.linalg.lstsq(j, q, rcond=None)[0]
        lo, hi = np.zeros(2), np.array([s.nu - 1, s.nv - 1])
        uv = np.clip(uv, lo, hi)
        p, _, _, n = s.frame(uv[:, 0], uv[:, 1])
        if lift is not None:
            p = p + n * lift(p, n)[:, None]
        elif offset:
            p = p + n * offset
        away = np.ones(len(p))
        if walls:
            away = .5 + .5 * np.minimum(_clearance(p, [p[list(w)] for w in walls]) / LINE_REACH, 1)
        verts, norms, tex, faces, line = [p], [n], [metric], [tris], [away]
        o = len(p)
        for x, y, t in self.border:
            st = style(t)
            if st is None or st.depth <= 0:
                continue
            ring = []
            for w in (x, y):
                e = unit(p[y] - p[x])
                m = miter.get(w)
                out = -unit(np.cross(n[w], e))
                if m is not None and m[0] @ m[1] > 0.5:
                    out = -unit(m[0] + m[1])
                pos, nor = [], []
                for k in range(st.steps + 1):
                    th = np.pi / 2 * k / st.steps
                    pos.append(p[w] + out * st.r * np.sin(th) - n[w] * st.r * (1 - np.cos(th)))
                    # In a shut line the panel's own normal: from afar the slit has to vanish in the panel.
                    nor.append(n[w] if st.line else n[w] * np.cos(th) + out * np.sin(th))
                down = unit(-n[w] - out * st.lean)
                pos.append(pos[-1] + down * st.depth)
                nor.append(nor[-1])
                ring.append((pos, nor))
            k = st.steps + 2
            verts.append(np.array(ring[0][0] + ring[1][0]))
            norms.append(np.array(ring[0][1] + ring[1][1]))
            depth = np.concatenate([np.linspace(0, st.r * 1.5, st.steps + 1), [st.r * 1.5 + st.depth]])
            tex.append(np.vstack([metric[x] + np.outer(depth, [0, 1]), metric[y] + np.outer(depth, [0, 1])]))
            line.append(np.concatenate([[away[w]] + [0. if st.line else away[w]] * (k - 1) for w in (x, y)]))
            fs = []
            for i in range(k - 1):
                fs += [(o + i, o + i + 1, o + k + i), (o + k + i, o + i + 1, o + k + i + 1)]
            faces.append(np.array(fs))
            o += 2 * k
        m = Mesh(np.vstack(verts), np.vstack(norms), np.vstack(faces), np.vstack(tex), mat)
        if walls:
            m.line = np.concatenate(line)
        return weld(m)


def weld(m, tol=1e-5):
    """Merges vertices that agree in position, normal and texture coordinate."""
    key = np.round(np.hstack([m.p / tol, m.n / 2e-3, m.uv / 1e-3])).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    f = inv.reshape(-1)[m.f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 2] != f[:, 0])]
    out = Mesh(m.p[first], unit(m.n[first]), f, m.uv[first], m.mat)
    if m.line is not None:
        out.line = m.line[first]
    return out


def grid_mesh(p, mat, closed_u=False, closed_v=False, sharp_v=(), sharp_u=(), flip=False, uv=None):
    """
    Quad grid (a, b, 3) to a smooth mesh. Columns in `sharp_v` and rows in `sharp_u` become hard edges.
    Normals come from differences along the grid, one-sided at hard edges.
    """
    p = np.asarray(p, float)
    a, b = p.shape[:2]
    if closed_u:
        p = np.concatenate([p, p[:1]], 0)
    if closed_v:
        p = np.concatenate([p, p[:, :1]], 1)
    na, nb = p.shape[:2]
    if uv is None:
        lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=2).mean(1))])
        lv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=1), axis=2).mean(0))])
        uv = np.stack(np.meshgrid(lu, lv, indexing='ij'), 2)
    bu = [0] + sorted(x for x in sharp_u if 0 < x < na - 1) + [na - 1]
    bv = [0] + sorted(x for x in sharp_v if 0 < x < nb - 1) + [nb - 1]
    parts = []
    for i0, i1 in zip(bu[:-1], bu[1:]):
        for j0, j1 in zip(bv[:-1], bv[1:]):
            q = p[i0:i1 + 1, j0:j1 + 1]
            wrap_u = closed_u and len(bu) == 2 and not sharp_u
            wrap_v = closed_v and len(bv) == 2 and not sharp_v
            du = _diff(q, 0, wrap_u)
            dv = _diff(q, 1, wrap_v)
            n = np.cross(du, dv)
            l = np.linalg.norm(n, axis=2)
            # Poles: borrow the normal of the neighbouring ring.
            for r in range(n.shape[0]):
                bad = l[r] < 1e-12
                if bad.any():
                    s = r + 1 if r < n.shape[0] - 1 else r - 1
                    n[r][bad] = n[s].sum(0) if bad.all() else n[s][bad]
            for c in range(n.shape[1]):
                bad = np.linalg.norm(n[:, c], axis=1) < 1e-12
                if bad.any():
                    s = c + 1 if c < n.shape[1] - 1 else c - 1
                    n[:, c][bad] = n[:, s].sum(0) if bad.all() else n[:, s][bad]
            n = unit(n)
            h, w = q.shape[:2]
            i, j = np.meshgrid(np.arange(h - 1), np.arange(w - 1), indexing='ij')
            k = (i * w + j).ravel()
            # Shorter diagonal keeps curved strips smooth.
            d1 = np.linalg.norm(q[:-1, :-1] - q[1:, 1:], axis=2).ravel()
            d2 = np.linalg.norm(q[1:, :-1] - q[:-1, 1:], axis=2).ravel()
            f1 = np.stack([k, k + w, k + w + 1, k, k + w + 1, k + 1], 1)
            f2 = np.stack([k, k + w, k + 1, k + 1, k + w, k + w + 1], 1)
            f = np.where((d1 <= d2 + 1e-9)[:, None], f1, f2).reshape(-1, 3)
            t = q.reshape(-1, 3)
            e = np.linalg.norm(np.cross(t[f[:, 1]] - t[f[:, 0]], t[f[:, 2]] - t[f[:, 0]]), axis=1)
            parts.append(Mesh(t, n.reshape(-1, 3), f[e > 1e-12], uv[i0:i1 + 1, j0:j1 + 1].reshape(-1, 2), mat))
    m = join(parts, mat)
    return m.flipped() if flip else m


def _diff(q, axis, wrap):
    if wrap:
        core = q[:-1] if axis == 0 else q[:, :-1]
        d = np.roll(core, -1, axis) - np.roll(core, 1, axis)
        return np.concatenate([d, d[:1]], 0) if axis == 0 else np.concatenate([d, d[:, :1]], 1)
    n = q.shape[axis]
    if n == 2:
        d = np.diff(q, axis=axis)
        return np.concatenate([d, d], axis)
    s = np.linalg.norm(np.diff(q, axis=axis), axis=2)
    s = np.maximum(s, 1e-9)
    v = np.diff(q, axis=axis) / s[..., None]
    if axis == 0:
        w0, w1 = s[:-1, :, None], s[1:, :, None]
        mid = (v[:-1] * w1 + v[1:] * w0) / (w0 + w1)
        return np.concatenate([(2 * v[0] - mid[0])[None], mid, (2 * v[-1] - mid[-1])[None]], 0)
    w0, w1 = s[:, :-1, None], s[:, 1:, None]
    mid = (v[:, :-1] * w1 + v[:, 1:] * w0) / (w0 + w1)
    return np.concatenate([(2 * v[:, :1] - mid[:, :1]), mid, (2 * v[:, -1:] - mid[:, -1:])], 1)
