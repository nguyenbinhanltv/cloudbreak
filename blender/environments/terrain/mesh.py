"""Stage four: which points of the land the renderer's mesh is made of.

Points are chosen greedily: wherever the triangulated surface misses the real one by more than a set number of screen
pixels, seen from the closest place of the road that can see it, a point is added. The game triangulates the points
itself (Delaunay), so a lower quality simply takes the more important ones. On top of that come

  - rows of points along the road, so that the land meets the road's own ground strips exactly and hides below the road
  - tree crowns along every ridge line that shows as a skyline
"""
from __future__ import annotations

import numpy as np
from scipy import ndimage
from scipy.spatial import Delaunay, cKDTree

from grids import Grid, distance_to, gauss, smoothstep, spline
from kit import BED, segment_frame
from masks import Composite
from place import Place
from road import UPRIGHT

# One screen pixel at 1080 lines and 56 degrees, in radians.
PIXEL = np.radians(56.0) / 1080
# Quality steps: a point belongs to the first list whose limit (pixels of error) it exceeds.
STEPS = [48.0, 24.0, 12.0, 8.0, 6.0, 4.5, 3.4, 2.6, 2.0]
HIDDEN = 2.3


class Target:
    """The surface to draw: the ground, raised to the tops of the trees where nobody comes close."""

    def __init__(self, place: Place, grids: list[Grid], heights: list[np.ndarray], masks: list[dict], road):
        self.grids, self.land = grids, Composite(grids, heights)
        self.walls, self.clouds = place.walls, place.clouds
        self.lifts = []
        for k, g in enumerate(grids):
            half = g.coarser(2)
            X, Z = half.mesh()
            if k < 2:
                near = np.minimum(road.distance(half, 1100.0)[0], 1100.0)
            else:
                near = distance_to(np.stack([road.x, road.z], 1)[::10], X, Z)[0]
            flat = np.zeros(half.shape, bool)
            for polygon in place.flats:
                flat |= half.polygon(polygon)
            wood = np.clip(masks[k]['forest'] + 0.5 * masks[k]['vine'], 0, 1) * ~flat
            wood = gauss(wood.astype(np.float32), 9.0 / half.cell)
            # No trees in the water, whatever the masks say.
            wood = wood * smoothstep(1.0, 7.0, g.sample(heights[k], X, Z))
            lift = wood * (place.canopy[0] * smoothstep(170, 330, near) + place.canopy[1] * smoothstep(800, 1050, near))
            self.lifts.append(lift.astype(np.float32))
        self.halves = [g.coarser(2) for g in grids]
        self.lift = Composite(self.halves, self.lifts)

    def __call__(self, x, z):
        return self.land(x, z) + self.lift(x, z)


def cameras(road, flights) -> np.ndarray:
    """Eyes along the road and along the flights of the aerial cameras, seven for each."""
    real = road.s[road.real]
    k = np.arange(road.index(real[0] + 10), road.index(real[-1] - 10), 36)
    eyes = [np.stack([road.x[k], road.y[k] + 2.6, road.z[k]], 1)]
    for a, b in flights:
        t = np.linspace(0, 1, 7)[:, None]
        eyes.append(np.array(a, float) * (1 - t) + np.array(b, float) * t)
    return np.vstack(eyes)


class Sight:
    """How close the nearest viewpoint is that sees a place, and where the land stands against something far behind it."""

    def __init__(self, target: Target, road, flights, report=print):
        # What has been seen is noted on coarser copies of the three grids.
        self.grids = [Grid(g.x0, g.z0, g.cell * k, 2 * -(-g.nx // (2 * k)), 2 * -(-g.nz // (2 * k))) for g, k in zip(target.grids, (6, 4, 4))]
        self.seen = [np.full(g.shape, np.inf, np.float32) for g in self.grids]
        spots = []
        eyes = cameras(road, flights)
        road_eyes = len(eyes) - 7 * len(flights)
        t = [9.0]
        while t[-1] < 15500:
            t.append(t[-1] * 1.017 + 0.6)
        t = np.array(t, np.float32)
        a = np.radians(np.arange(0, 360, 0.36), dtype=np.float32)
        for n, eye in enumerate(eyes):
            turn = a + np.radians(0.36) * ((n * 0.618) % 1)
            X = eye[0] + np.sin(turn)[:, None] * t
            Z = eye[2] - np.cos(turn)[:, None] * t
            y = target(X, Z)
            slope = (np.maximum(y, 0.0 if target.clouds is None else target.clouds) - eye[1]) / t
            top = np.maximum.accumulate(slope, axis=1)
            visible = slope >= top - 0.004
            if target.clouds is not None:
                # Their top moves: a little below its mean height the land still shows now and then.
                visible &= y > target.clouds - 16.0
            for g, s in zip(self.grids, self.seen):
                m = visible & g.contains(X, Z)
                i = np.round((X[m] - g.x0) / g.cell).astype(np.int64)
                j = np.round((Z[m] - g.z0) / g.cell).astype(np.int64)
                np.minimum.at(s.ravel(), j * g.nx + i, np.broadcast_to(t, X.shape)[m])
            # A skyline: the ray leaves the land here and meets something much farther away, or nothing at all.
            strict = slope >= top - 1e-6
            behind = np.full(X.shape, 1e9, np.float32)
            following = np.where(strict, t, np.inf)
            behind[:, :-1] = np.minimum.accumulate(following[:, ::-1], axis=1)[:, ::-1][:, 1:]
            edge = strict & (behind > t * 1.5 + 120) & (y > 4) & (t > 60) & (t < 6000)
            J, I = np.nonzero(edge)
            spots.append(np.stack([X[J, I], Z[J, I], t[I], np.where(behind[J, I] > 1e8, 1, 0), np.full(len(J), n < road_eyes)], 1))
        self.spots = np.vstack(spots).astype(np.float32)
        for k, s in enumerate(self.seen):
            self.seen[k] = ndimage.minimum_filter(s, 3)
        report(f'{len(eyes)} viewpoints, {len(self.spots)} skyline hits')
        self.road = cKDTree(np.stack([road.x, road.z], 1)[::6])
        self.edges = cKDTree(self.spots[:, :2])

    def distance(self, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        """Distance that decides about detail: from the nearest viewpoint with a clear view, three times as far without."""
        out = np.full(x.shape, np.inf, np.float32)
        for g, s in zip(reversed(self.grids), reversed(self.seen)):
            m = g.contains(x, z)
            i = np.round((x[m] - g.x0) / g.cell).astype(np.int64)
            j = np.round((z[m] - g.z0) / g.cell).astype(np.int64)
            out[m] = s[j, i]
        near = self.road.query(np.stack([x, z], 1), workers=4)[0]
        return np.minimum(np.where(np.isfinite(out), out, 3.2 * near + 300), 3.2 * near + 300).astype(np.float32)


    def pixel(self, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        return np.maximum(self.distance(x, z), 18.0) * PIXEL

    def scale(self, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        """Metres of height error that look like one pixel. Away from skylines and the roadside the eye forgives more."""
        d = self.distance(x, z)
        edge = self.edges.query(np.stack([x, z], 1), distance_upper_bound=45.0, workers=4)[0]
        weight = np.where(np.isfinite(edge), 1.0, 1.0 - 0.6 * smoothstep(50, 220, d))
        return np.maximum(d, 18.0) * PIXEL / weight


def road_rows(road, target: Target) -> tuple[np.ndarray, np.ndarray]:
    """Points (x, z, y) along the road, and offsets `o` they stand for; negative y offsets hide the mesh below the road."""
    out = []
    n = len(road.s)
    bend = ndimage.maximum_filter1d(np.abs(road.curvature), 9) > 1 / 130
    keep = np.zeros(n, bool)
    i = 0
    while i < n:
        keep[i] = True
        i += 1 if bend[i] else 2
    fine = np.flatnonzero(keep & (road.over <= 0))
    coarse = np.arange(0, n, 9)
    # Past the ends of the asphalt nothing covers the ground any more: there the mesh is the ground.
    real = np.flatnonzero(road.real)
    bare = (road.s < road.s[real[0]] - 1.5) | (road.s > road.s[real[-1]] + 1.5)
    coarse = np.unique(np.concatenate([coarse, [real[0], real[0] - 2, real[-1], real[-1] + 2]]))
    centre = np.stack([road.x[coarse], road.z[coarse],
                       np.where(bare[coarse], target.land(road.x[coarse], road.z[coarse]), road.y[coarse] - HIDDEN - 0.3)], 1)
    # Under a bridge the ground itself is drawn.
    solid = road.over <= 0
    if road.bridges:
        kept = clear_of_walls(road, coarse, 0.0)
        coarse, centre = coarse[kept], centre[kept]
    centre = np.where(solid[coarse][:, None], centre, np.column_stack([centre[:, :2], np.minimum(centre[:, 2], target.land(centre[:, 0], centre[:, 1]))]))
    out.append(centre)
    line = cKDTree(np.stack([road.x, road.z], 1))
    for sign in (-1, 1):
        e = road.e_left if sign < 0 else road.e_right
        edge = road.edge_left if sign < 0 else road.edge_right
        start = road.start_left if sign < 0 else road.start_right
        at = lambda k, o: (road.x[k] + road.right_x[k] * sign * (e[k] + o), road.z[k] + road.right_z[k] * sign * (e[k] + o))
        k = fine
        o = np.maximum(3.05, start[k] + 2.8)
        if road.bridges:
            k = k[clear_of_walls(road, k, sign * (e[k] + o))]
            o = np.maximum(3.05, start[k] + 2.8)
        x, z = at(k, o)
        out.append(np.stack([x, z, np.where(bare[k], target.land(x, z), np.minimum(edge[k] - HIDDEN, target.land(x, z) - 2.0))], 1))
        x, z = at(k, start[k] + 4.3)
        out.append(np.stack([x, z, target.land(x, z)], 1))
        for extra, step in ((6.3, 2), (8.6, 2), (11.4, 3), (14.8, 3), (19.0, 4), (24.0, 5), (30.0, 6), (37.0, 8), (46.0, 10), (57.0, 12), (70.0, 14)):
            k = np.arange(int(extra * 7) % step, n, step)
            k = k[solid[k]]
            o = start[k] + extra
            if road.bridges:
                k = k[clear_of_walls(road, k, sign * (e[k] + o))]
                o = start[k] + extra
            x, z = at(k, o)
            # Between the legs of a hairpin only the points of the nearer leg count.
            mine = line.query(np.stack([x, z], 1))[0] > (e[k] + o) * 0.93
            x, z = x[mine], z[mine]
            out.append(np.stack([x, z, target(x, z)], 1))
    out.extend(abutments(road, target))
    return np.vstack(out)


# The grid opens so many metres before an upright abutment (road.UPRIGHT) and is back on the level of the road here.
BEHIND = UPRIGHT + 3.0


def clear_of_walls(road, k: np.ndarray, d: np.ndarray) -> np.ndarray:
    """False close behind an upright abutment, where `abutments` lays the points."""
    t, upright = road.opening(k, d)
    return ~(upright & (t > -BEHIND))


def abutments(road, target: Target) -> list[np.ndarray]:
    """The upright step of the ground at both ends of a bridge between walls: the grid can only hold a slope."""
    out = []
    for b in road.bridges:
        if not b['walls']:
            continue
        for end, turn in ((b['from'], 1), (b['to'], -1)):
            k = road.index(end)
            left, right = (max(b['wings'], start[k] + 5.6) + e[k] for start, e in ((road.start_left, road.e_left), (road.start_right, road.e_right)))
            d = np.linspace(-left, right, int((left + right) / 1.3) + 1)
            at = lambda t: road.exact(end + b['skew'] * d + turn * t, d)
            o = np.where(d < 0, -d - road.e_left[k] - road.start_left[k], d - road.e_right[k] - road.start_right[k])
            x, y, z = at(-BEHIND)
            ground = target.land(x, z) - y
            # The whole step lies behind the face of the wall, below its coping.
            for t in (-0.52, -1.6, -3.4, -BEHIND):
                x, y, z = at(t)
                # Below the strip of the road it hides, beyond it lies level with the ground further back.
                shown = o > 2.9
                m = shown | (t > -1.0)
                out.append(np.stack([x, z, np.where(shown, y + ground, y - HIDDEN - 0.3)], 1)[m])
            for t in (-0.2, 1.8):
                x, y, z = at(t)
                fx, _, fz = at(max(t, 0.6))
                out.append(np.stack([x, z, np.minimum(target.land(fx, fz), np.where(o < 0, y - 1.0, np.inf))], 1))
    return out


def inside_corridor(road, x: np.ndarray, z: np.ndarray, extra: float = 5.3) -> np.ndarray:
    """True where the road's own strips cover the ground."""
    tree = cKDTree(np.stack([road.x, road.z], 1))
    dist, k = tree.query(np.stack([x, z], 1), distance_upper_bound=40.0, workers=4)
    k = np.minimum(k, len(road.x) - 1)
    near = np.isfinite(dist) & (road.real[k] | (extra > 20))
    out = np.zeros(len(x), bool)
    d = (x - road.x[k]) * road.right_x[k] + (z - road.z[k]) * road.right_z[k]
    e = np.where(d < 0, road.e_left[k], road.e_right[k])
    start = np.where(d < 0, road.start_left[k], road.start_right[k])
    out[near] = (np.abs(d) < e + start + extra)[near]
    if road.bridges:
        t, upright = road.opening(k, d)
        out &= t <= 0
        out |= near & upright & (t > -BEHIND) & (t < 0.8) & (np.abs(d) < e + start + 6.5)
    return out


def seeds(place: Place, coast, target: Target, sight: Sight, road) -> np.ndarray:
    """Points every quality needs: the frame, a loose net, the shore line, and the corners of made ground."""
    far = target.grids[-1]
    x0, z0 = far.x0, far.z0
    x1, z1 = x0 + (far.nx - 1) * far.cell, z0 + (far.nz - 1) * far.cell
    xs, zs = np.linspace(x0, x1, round(24 * (far.nx / far.nz * 2) ** 0.5)), np.linspace(z0, z1, round(48 * (far.nz / far.nx / 2) ** 0.5))
    X, Z = np.meshgrid(xs, zs)
    pts = [np.stack([X.ravel(), Z.ravel()], 1)]
    for line, closed in coast.shores:
        p = spline(line, 3.0, closed)
        p = p[(p[:, 0] > x0) & (p[:, 0] < x1) & (p[:, 1] > z0) & (p[:, 1] < z1)]
        want = np.clip(sight.distance(p[:, 0], p[:, 1]) * 0.012, 5, 160)
        walk, pick = 0.0, []
        for i in range(len(p)):
            walk += 3.0
            if walk >= want[i]:
                pick.append(i)
                walk = 0.0
        pts.append(p[pick])
    for p in place.pads:
        (x, z), (w, d) = p['at'], p['half']
        box = (x - w - 6, z - d - 6, x + w + 6, z + d + 6)
        X, Z = np.meshgrid(np.arange(box[0], box[2] + 1, 2.0), np.arange(box[1], box[3] + 1, 2.0))
        pts.append(np.stack([X.ravel(), Z.ravel()], 1))
    p = np.vstack(pts)
    return p[~inside_corridor(road, p[:, 0], p[:, 1])]


def tunnel_mouths(target: Target, portals: list[dict]) -> tuple[np.ndarray, list, int]:
    """The height grid cannot hold a cave. Around each portal the mesh follows the track bed into the hill for 6 m, and a
    small roof closes the gap in the hillside above. Returns mesh points, the roofs and their number of columns."""
    points, roofs = [], []
    across = np.array([-13.0, -10.5, -8.2, -6.4, -5.0, -3.9, -3.3, -2.75, -1.4, 0.0, 1.4, 2.75, 3.3, 3.9, 5.0, 6.4, 8.2, 10.5, 13.0])
    for c in portals:
        (ax, az), (bx, bz) = c['start'], c['portal']
        n = np.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / n, (bz - az) / n
        at = lambda u, v: (ax + ux * u - uz * v, az + uz * u + ux * v)
        bed = c['y'] - BED
        rows = []
        for u in np.concatenate([np.arange(-10.0, n - 1.0, 2.0), [n - 1.0, n + 0.12, n + 0.5, n + 1.6, n + 3.2, n + 5.0, n + 6.1, n + 6.6, n + 8.5, n + 11.0]]):
            x, z = at(u, across)
            y = target.land(x, z)
            # The grid blurs the step at the portal: look a little further on either side of the wall.
            if u <= n + 0.12:
                x1, z1 = at(np.minimum(u, n - 1.2), across)
                y = target.land(x1, z1)
            elif u < n + 3.0:
                x1, z1 = at(n + 3.0, across)
                y = target.land(x1, z1) - 0.35 * (n + 3.0 - u)
            hill = y.copy()
            if n + 0.12 < u < n + 6.2:
                y = np.where(np.abs(across) < 3.0, bed - 0.4, y)
            points.append(np.stack([x, z, y], 1))
            if n + 0.12 < u < n + 7.0:
                m = np.abs(across) < 3.5
                rows.append(np.stack([x[m], hill[m] + 0.04, z[m]], 1))
        roofs.append(np.vstack(rows))
    return np.vstack(points or [np.zeros((0, 3))]), roofs, int((np.abs(across) < 3.5).sum()) if portals else 0


def at_tunnel(portals: list[dict], x: np.ndarray, z: np.ndarray) -> np.ndarray:
    out = np.zeros(len(x), bool)
    for c in portals:
        along, across, n = segment_frame(x, z, c['start'], c['portal'])
        out |= (along > -11) & (along < n + 12) & (np.abs(across) < 14)
    return out


BARY = np.array([[a, b, 7 - a - b] for a in range(1, 6) for b in range(1, 7 - a)], np.float32) / 7.0


def across_face(target: Target, p: np.ndarray, a: np.ndarray, b: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Share of a height error that shows as distance between the surfaces: small on faces that stand steep both in the
    real land and in the triangle drawn for it."""
    e = 2.0
    gx = (target.land(p[:, 0] + e, p[:, 1]) - target.land(p[:, 0] - e, p[:, 1])) / (2 * e)
    gz = (target.land(p[:, 0], p[:, 1] + e) - target.land(p[:, 0], p[:, 1] - e)) / (2 * e)
    u, v = b - a, c - a
    det = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    det = np.where(np.abs(det) < 1e-9, 1e-9, det)
    tx, tz = (u[:, 2] * v[:, 1] - v[:, 2] * u[:, 1]) / det, (v[:, 2] * u[:, 0] - u[:, 2] * v[:, 0]) / det
    return 1 / np.sqrt(1 + np.minimum(gx * gx + gz * gz, tx * tx + tz * tz))


def surface_error(target: Target, sight_at, pts: np.ndarray, tri: np.ndarray, pattern: np.ndarray):
    """Worst place of every triangle, how far off it is, and which triangles show land where there is water or water where
    there is land. Such a patch is wrong all over, however small the error in height."""
    a, b, c = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
    best = np.zeros(len(tri), np.float32)
    where = np.zeros((len(tri), 2))
    false = np.zeros(len(tri), bool)
    for w in pattern:
        p = a * w[0] + b * w[1] + c * w[2]
        y = target(p[:, 0], p[:, 1])
        miss = np.abs(y - p[:, 2])
        if target.walls:
            miss = miss * across_face(target, p, a, b, c)
        if target.clouds is not None:
            miss = np.where(np.maximum(y, p[:, 2]) < target.clouds - 20.0, miss * 0.1, miss)
        # The sea bed only shows through shallow water. On flat shores a small error moves the water line a long way.
        miss = np.where((y < -1.5) & (p[:, 2] < -1.0), miss * 0.15, miss)
        lowest, highest = np.minimum(y, p[:, 2]), np.maximum(y, p[:, 2])
        miss = np.where((lowest < 0.15) & (highest > -0.25), np.maximum(miss, np.minimum(miss * 9.0, 14.0 * sight_at.pixel(p[:, 0], p[:, 1]))), miss)
        wrong = ((y < -0.5) & (p[:, 2] > -0.05)) | ((y > 0.6) & (p[:, 2] < 0.0))
        better = np.where(wrong == false, miss > best, wrong)
        best[better] = miss[better]
        where[better] = p[better, :2]
        false |= wrong
    return best, where, false


def crowns(target: Target, sight: Sight, masks, road, report=print) -> tuple[np.ndarray, np.ndarray]:
    """Tree crowns on the skylines: a point on top of every crown and points in the gaps between them."""
    s = sight.spots
    s = s[(s[:, 4] > 0) & (s[:, 2] > 620) & ((s[:, 2] < 3400) | (s[:, 3] > 0))]
    s = s[sight.road.query(s[:, :2], workers=4)[0] > 640]
    # Coarser crowns farther away; a skyline seen from near and far takes the near size.
    size = np.clip(s[:, 2] * 0.0036, 6.4, 17.0)
    points, weights = [], []
    rng = np.random.default_rng(11)
    taken = None
    for lo, hi, cell in ((0, 7.6, 7.0), (7.6, 10.5, 9.0), (10.5, 14.0, 12.0), (14.0, 99, 16.0)):
        m = (size >= lo) & (size < hi)
        if not m.any():
            continue
        q = s[m]
        # Hexagonal net, shaken: one crown per place.
        i = np.round(q[:, 0] / cell).astype(np.int64)
        j = np.round(q[:, 1] / (cell * 0.866)).astype(np.int64)
        key = np.unique(np.stack([i, j], 1), axis=0)
        ring = np.array([(0, 0), (-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1)])
        key = np.unique((key[:, None, :] + ring[None]).reshape(-1, 2), axis=0)
        shake = rng.random((len(key), 3))
        x = (key[:, 0] + 0.5 * (key[:, 1] & 1) + (shake[:, 0] - 0.5) * 0.62) * cell
        z = (key[:, 1] + (shake[:, 1] - 0.5) * 0.62) * cell * 0.866
        wood = target.lift(x, z)
        ok = wood > 4.0
        x, z, r = x[ok], z[ok], shake[ok, 2]
        if taken is not None:
            free = taken.query(np.stack([x, z], 1))[0] > cell
            x, z, r = x[free], z[free], r[free]
        if len(x) < 4:
            continue
        # Every twelfth tree stands out above the others.
        top = 0.20 * cell * (0.55 + 0.9 * r) + np.where(r > 0.92, 0.32 * cell, 0)
        net = Delaunay(np.stack([x, z], 1))
        t = net.simplices
        centre = np.stack([x[t].mean(1), z[t].mean(1)], 1)
        span = np.hypot(x[t] - centre[:, :1], z[t] - centre[:, 1:]).max(1)
        gap = centre[span < cell * 1.1]
        p_top = np.stack([x, z, target(x, z) + top], 1)
        p_gap = np.stack([gap[:, 0], gap[:, 1], target(gap[:, 0], gap[:, 1]) - 0.2 * cell], 1)
        points.append(np.vstack([p_top, p_gap]))
        weights.append(np.full(len(p_top) + len(p_gap), cell))
        here = cKDTree(points[-1][:, :2])
        taken = here if taken is None else cKDTree(np.vstack(points)[:, :2])
        report(f'crowns of {cell:.0f} m: {len(p_top)}')
    if not points:
        return np.zeros((0, 3)), np.zeros(0)
    p, w = np.vstack(points), np.concatenate(weights)
    free = ~inside_corridor(road, p[:, 0], p[:, 1], 90.0)
    return p[free], w[free]


def thin(points: np.ndarray, others: np.ndarray, radius: np.ndarray) -> np.ndarray:
    """Drops points that lie closer than `radius` to any of the others."""
    d = cKDTree(others[:, :2]).query(points[:, :2], workers=4)[0]
    return points[d > radius]


def build(place: Place, grids, heights, masks, coast, road, report=print) -> dict:
    target = Target(place, grids, heights, masks, road)
    sight = Sight(target, road, place.eyes if place.eyes is not None else road.intro, report)
    rows = road_rows(road, target)
    base = seeds(place, coast, target, sight, road)
    base = np.column_stack([base, target(base[:, 0], base[:, 1])])
    mouths, roofs, roof_columns = tunnel_mouths(target, place.portals)
    rows = np.vstack([rows, mouths])
    base = base[~at_tunnel(place.portals, base[:, 0], base[:, 1])]
    base = thin(base, rows, 1.2)
    crown, crown_size = crowns(target, sight, masks, road, report)
    always = np.vstack([rows, base])
    _, first = np.unique(np.round(always[:, :2] * 8).astype(np.int64), axis=0, return_index=True)
    always = always[np.sort(first)]
    pts = always
    rank = np.zeros(len(pts), np.int32)
    report(f'{len(rows)} points along the road, {len(always)} fixed points')
    crown_tree = cKDTree(crown[:, :2]) if len(crown) else None
    steps = [limit for limit in STEPS if limit >= place.finest]
    for n, limit in enumerate(steps):
        if n == 3:
            # From here on the ridges carry trees. Points of the smooth surface would only flatten them.
            pts = np.vstack([pts, crown])
            rank = np.concatenate([rank, np.full(len(crown), n)])
        for turn in range(7):
            tri = Delaunay(pts[:, :2]).simplices
            a, b, c = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
            size = np.maximum(np.maximum(np.hypot(*(a - b)[:, :2].T), np.hypot(*(b - c)[:, :2].T)), np.hypot(*(c - a)[:, :2].T))
            work = size > 3.4
            tri, size = tri[work], size[work]
            miss, where, false = surface_error(target, sight, pts, tri, BARY)
            pixels = miss / sight.scale(where[:, 0], where[:, 1])
            pixels = np.where(false, np.maximum(pixels, 0.5 * size / sight.pixel(where[:, 0], where[:, 1])), pixels)
            bad = pixels > limit
            if not bad.any():
                break
            p, e = where[bad], pixels[bad]
            order = np.argsort(-e)
            p = p[order]
            p = p[~(inside_corridor(road, p[:, 0], p[:, 1]) | at_tunnel(place.portals, p[:, 0], p[:, 1]))]
            if n >= 3 and crown_tree is not None:
                p = p[crown_tree.query(p, workers=4)[0] > 11.0]
            # Neighbouring triangles often ask for almost the same point.
            cell = np.clip(sight.distance(p[:, 0], p[:, 1]) * 0.002, 1.2, 25.0)
            key = np.stack([np.floor(p[:, 0] / cell), np.floor(p[:, 1] / cell), np.round(np.log2(cell))], 1).astype(np.int64)
            _, first = np.unique(key, axis=0, return_index=True)
            p = p[np.sort(first)]
            near = cKDTree(pts[:, :2]).query(p, workers=4)[0]
            p = p[near > 1.0]
            if len(p) < 20:
                break
            pts = np.vstack([pts, np.column_stack([p, target(p[:, 0], p[:, 1])])])
            rank = np.concatenate([rank, np.full(len(p), n)])
        report(f'{limit:5.1f} px: {len(pts)} points')
    return dict(points=pts, rank=rank, steps=steps, roofs=roofs, roofColumns=roof_columns)
