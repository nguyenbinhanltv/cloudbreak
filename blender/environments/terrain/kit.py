"""Tools for composing land: what the methods of a place (place.py) work with.

`Land` is one grid under the hands of the designer. `pads` and `cuttings` make building ground after the road is cut in.
"""
from __future__ import annotations

import numpy as np
from scipy.ndimage import gaussian_filter1d, maximum_filter1d

from grids import Grid, distance_to, fit, gauss, noise, smooth_max, smooth_min, smoothstep, spline


class Land:
    """Heights `h` of one grid `g` while a place shapes them.

    `strong` holds the tangent of the slopes that stand because they were made here: the rivers, the landslides and the
    rounding of crests leave them alone. The tools fill it in; after changing `h` by hand call `stand(mask)`.
    `eroded` tells whether the rivers have been at work already. `shore` is the distance to the water, positive on land;
    what lies under water stays as it is, whatever the tools do.
    """

    def __init__(self, g: Grid, h: np.ndarray, road, shore: np.ndarray, eroded: bool):
        self.g, self.h, self.road, self.shore, self.eroded = g, h.astype(np.float32), road, shore, eroded
        self.X, self.Z = g.mesh()
        self.strong = np.zeros(g.shape, np.float32)

    def noise(self, wavelength: float, seed: int) -> np.ndarray:
        """Smooth field with zero mean and unit deviation, the same on every grid. Zero where the grid is too coarse for it."""
        return noise(self.g, wavelength, seed) if wavelength >= 2.4 * self.g.cell else np.zeros(self.g.shape, np.float32)

    def from_line(self, line, reach: float) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        """Where every sample lies seen from a line (x, z, height): signed distance (positive to the right of its
        direction, infinite beyond `reach`), metres along the line, its length, and the height of the line there."""
        p = spline(line, 3.0)
        d, i = distance_to(p, self.X, self.Z, reach)
        i = np.minimum(i, len(p) - 1)
        ahead = np.gradient(p[:, :2], axis=0)
        right = (self.Z - p[i, 1]) * ahead[i, 0] - (self.X - p[i, 0]) * ahead[i, 1]
        walk = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])
        return np.where(right < 0, -d, d), walk[i], walk[-1], p[i, 2]

    def _calm(self, field: np.ndarray, d: np.ndarray) -> np.ndarray:
        """Inside a bend the nearest point of a line jumps from one end of the bend to the other. This turns the step that
        a value read from the line has there into a slope. Close to the line, where nothing jumps, the value stays."""
        near = np.isfinite(d)
        q = np.where(near, np.abs(d), 0.0)
        for metres in (8.0, 24.0):
            share = np.maximum(gauss(near.astype(np.float32), metres / self.g.cell), 1e-3)
            soft = gauss(np.where(near, field, 0.0).astype(np.float32), metres / self.g.cell) / share
            field = field + (soft - field) * smoothstep(1.5 * metres, 4 * metres, q)
        return field

    def _rounded(self, shape: np.ndarray, step: float, level: float = 0.0) -> np.ndarray:
        """Rounds the edges of a cross-section to what the grid can hold. Without it a rim shows the samples as teeth."""
        far = np.arange(len(shape)) * step
        soft = gaussian_filter1d(shape, self.g.cell / step, mode='nearest')
        return shape + (soft - shape) * smoothstep(level, level + 3 * self.g.cell, far)

    def road_line(self, start: float, end: float, d: float = 0.0, step: int = 6) -> list[tuple[float, float, float]]:
        """The road from one station to another as a line for `section`, `d` metres to the right of its centre."""
        at = (self.road.at(s, d) for s in np.append(np.arange(start, end, step), end))
        return [(x, z, y) for x, y, z in at]

    def section(self, line, left=None, right=None, *, mode: str = 'set', blend: float = 60.0, ends: float = 90.0,
                ledges: tuple[float, float] = (22.0, 0.65), ribs: float = 7.0, quiet: float = 9.0, seed: int = 300) -> None:
        """Gives the land a cross-section along a line (x, z, height): a canyon along its river, a cliff below its rim, a
        wall above and below a road, a dyke, a saddle.

        left, right   the shape on either side: [(distance, height above the line), ...] from the line outwards, straight
                      between the points; None leaves that side alone
        mode          'set', 'cut' (only lowers) or 'fill' (only raises)
        blend         metres over which the shape gives way to the land beyond its last point
        ends          the same at both ends of the line
        ledges        steep parts (over 45 degrees) are layered: height of one layer in metres, 0..1 how much it steps
        ribs          and folded into buttresses and chimneys this many metres deep
        quiet         within this distance of the line nothing is folded: where a road runs

        On eroded land only the steep parts (over 50 degrees) are drawn again, and the gentle ones keep what the rivers made of them.
        """
        reach = max(s[-1][0] for s in (left, right) if s) + blend + 3.0 * ribs
        d, along, length, y = self.from_line(line, reach)
        near = np.isfinite(d)
        w_ends = smoothstep(0.0, ends, along) * (1 - smoothstep(length - ends, length, along)) if ends > 0 else np.where((along > 0) & (along < length), 1.0, 0.0)
        y = self._calm(y, d)
        if ends > 0:
            w_ends = self._calm(w_ends, d)
        fold = 0.62 * np.abs(self.noise(95, seed)) + 0.42 * np.abs(self.noise(37, seed + 1)) + 0.22 * self.noise(14, seed + 2) - 0.75
        bed = 0.35 * self.noise(210, seed + 3) + 0.12 * self.noise(45, seed + 4)
        out = self.h.copy()
        weight = np.zeros(self.g.shape, np.float32)
        for profile, here in ((left, near & (d < 0)), (right, near & (d >= 0))):
            if not profile:
                continue
            far, rise = np.array([(0.0, 0.0)] + [p for p in profile if p[0] > 0], np.float64).T
            walk = np.arange(0.0, far[-1] + 40.0, 0.5)
            shape = self._rounded(np.interp(walk, far, rise), 0.5, float(far[1]))
            slope = np.abs(np.gradient(shape, 0.5))
            q = np.abs(d[here])
            tilt = np.interp(q, walk, gaussian_filter1d(slope, 8.0))
            steep = smoothstep(0.8, 1.6, tilt)
            v = np.interp(q + ribs * fold[here] * steep * smoothstep(quiet, quiet + 24.0, q), walk, shape) + y[here]
            thick, amount = ledges
            if amount > 0:
                turn = 2 * np.pi * (v / thick + bed[here])
                # Where one layer is narrower than a few samples the shader has to draw it.
                amount = amount * steep * smoothstep(quiet, quiet + 12.0, q) * smoothstep(2.0, 4.0, thick / np.maximum(tilt, 0.5) / self.g.cell)
                v = v + amount * thick / (2 * np.pi) * (np.sin(turn) + 0.35 * np.sin(2.7 * turn + 1.0))
            w = 1 - smoothstep(far[-1], far[-1] + blend, q)
            if self.eroded:
                w = w * np.interp(q, walk, gaussian_filter1d(maximum_filter1d((slope > 1.2).astype(np.float64), 49), 10.0))
            old = self.h[here]
            new = {'set': v, 'cut': np.minimum(v, old), 'fill': np.maximum(v, old)}[mode]
            out[here] = old + (new - old) * w
            weight[here] = w
        self.h = np.where(near, self.h + (out - self.h) * w_ends, self.h).astype(np.float32)
        # All of it, also the thin rim: where rock ended before the slope does, the rest would slide away and leave a step.
        self.stand(near & (weight * w_ends > 0.06))

    def meet_road(self, reach: float = 160.0) -> None:
        """Lifts or lowers the hillsides beside the road until they pass through it, fading out over some three times
        `reach` metres. Runs by itself after `design`; where the shapes agree with the road it changes nothing."""
        self.h = fit(self.g, self.h, self.road.points(4), [reach, reach / 2, reach / 4])

    def tower(self, at: tuple[float, float], r: float, top: float, *, foot: float | None = None, steep: float = 74.0, seed: int = 340) -> None:
        """A karst tower or a rock dome: `top` metres high, `r` metres wide at the foot, with sides of up to `steep` degrees.
        `foot` is the height it rises from (the land around it if None). It only raises the land."""
        q = np.hypot(self.X - at[0], self.Z - at[1])
        here = q < r * 1.5
        if not here.any():
            return
        around = np.arctan2(self.Z - at[1], self.X - at[0])
        base = foot if foot is not None else float(np.median(self.h[(q > r * 0.9) & here])) if ((q > r * 0.9) & here).any() else 0.0
        turn = at[0] * 0.013 + at[1] * 0.007
        q = q * (1 + 0.10 * np.sin(3 * around + turn) + 0.06 * np.sin(5 * around + 2 * turn)) + 0.10 * r * self.noise(max(16.0, r * 0.45), seed) + 0.03 * r * self.noise(max(9.0, r * 0.14), seed + 1)
        # A blunt top, straight steep sides, scree around the foot.
        wall = (top - base) / np.tan(np.radians(steep))
        crown = max(r - wall, 0.15 * r)
        walk = np.arange(0.0, 3.0 * r, 0.5)
        side = top - 0.22 * crown * (np.clip(walk / crown, 0, 1.2)) ** 2 - np.maximum(0.0, walk - crown) * (top - base) / max(r - crown, 1.0)
        h = np.where(here, np.interp(q, walk, self._rounded(side, 0.5)), -np.inf)
        raised = h > self.h
        self.h = np.where(here, smooth_max(self.h, np.where(here, h, -1e4), 4.0), self.h).astype(np.float32)
        self.stand(raised)

    def stand(self, where: np.ndarray) -> None:
        """Declares the slopes inside a mask to be rock that can hold them."""
        most = steepest(self.g, self.h)
        self.strong = np.maximum(self.strong, np.where(where & (most > 0.7), 1.12 * most, 0.0)).astype(np.float32)


def steepest(g: Grid, h: np.ndarray) -> np.ndarray:
    """Tangent of the steepest way up or down from every sample."""
    most = np.zeros(g.shape, np.float32)
    for axis in (0, 1):
        step = np.abs(np.diff(h, axis=axis)) / g.cell
        pad = [(1, 1) if a == axis else (0, 0) for a in (0, 1)]
        p = np.pad(step, pad, mode='edge')
        most = np.hypot(most, np.maximum(np.take(p, range(1, p.shape[axis]), axis), np.take(p, range(0, p.shape[axis] - 1), axis)))
    return most


def segment_frame(X, Z, a, b):
    """Distance along and across a segment from a to b."""
    dx, dz = b[0] - a[0], b[1] - a[1]
    n = np.hypot(dx, dz)
    ux, uz = dx / n, dz / n
    along = (X - a[0]) * ux + (Z - a[1]) * uz
    across = (X - a[0]) * -uz + (Z - a[1]) * ux
    return along, across, n


def rough(g: Grid) -> np.ndarray:
    """Unevenness of earthworks, about -2..2."""
    return np.clip(noise(g, 21, 67) + 0.5 * noise(g, 9, 68), -2.2, 2.2)


def pads(g: Grid, h: np.ndarray, pads: list[dict]) -> np.ndarray:
    """Level ground for buildings, with cut banks above it and a knoll below."""
    if not pads:
        return h
    X, Z = g.mesh()
    out = h.copy()
    uneven = rough(g)
    for p in pads:
        # A rounded rectangle whose rim is not ruler-straight, banks of varying steepness around it.
        dx = np.maximum(np.abs(X - p['at'][0]) - p['half'][0] + 4, 0)
        dz = np.maximum(np.abs(Z - p['at'][1]) - p['half'][1] + 4, 0)
        q = np.maximum(0, np.hypot(dx, dz) - 4 - 0.5 * np.clip(uneven, -1, 2.5))
        # The knoll below it has noses and gullies like any hill, it is no heap of earth.
        around = np.arctan2(Z - p['at'][1], X - p['at'][0]) + 0.02 * q
        noses = (0.55 * np.sin(3 * around + 0.5) + 0.4 * np.sin(5 * around + 2.2) + 0.35 * uneven) * smoothstep(3, 24, q)
        cut = smooth_min(out, p['y'] + (0.75 + 0.1 * uneven) * q, 0.05 + np.minimum(2.0, q * 0.3))
        out = np.where(q < 110, cut, out)
        out = smooth_max(out, p['y'] - (0.84 + 0.1 * uneven + 0.24 * noses) * q - 0.010 * q * q, 0.05 + np.minimum(3.0, q * 0.4))
    return out


# The track bed lies this far below the rails.
BED = 0.85


def cuttings(g: Grid, h: np.ndarray, portals: list[dict]) -> np.ndarray:
    """Open cuttings that lead a railway or a path into its tunnels."""
    if not portals:
        return h.astype(np.float32)
    X, Z = g.mesh()
    out = h
    uneven = rough(g)
    for c in portals:
        (ax, az), (bx, bz) = c['start'], c['portal']
        along, across, n = segment_frame(X, Z, (ax, az), (bx, bz))
        # Rock over the tunnel mouth. The hill itself belongs to the design; this only guarantees its height at the portal.
        ux, uz = (bx - ax) / n, (bz - az) / n
        hill = np.hypot(X - (bx + ux * 11), Z - (bz + uz * 11)) * (1 + 0.12 * uneven)
        cover = c['y'] + c['cover'] + 0.8 * uneven - 0.05 * hill - 1.15 * np.maximum(0, hill - 10.0)
        cover = np.where(along > n + 0.5, cover, cover - 1.4 * (n + 0.5 - along))
        out = np.where(hill < 45, smooth_max(out, cover, 1.0 + 0.12 * hill), out)
        # The cutting: level track bed, steep sides, open towards the start.
        reach = (along > -9.0) & (along < n + 0.6)
        wall = c['y'] - BED + (1.5 + 0.25 * uneven) * np.maximum(0, np.abs(across) - 4.6)
        out = np.where(reach, np.minimum(out, wall), out)
        bed = (along > -3.0) & (along < n + 0.6) & (np.abs(across) < 4.6)
        out = np.where(bed, c['y'] - BED, out)
        # Ground under the abutment.
        apron = c['y'] - 1.2 - 0.9 * np.maximum(0, -along - 1) - (0.8 + 0.1 * uneven) * np.maximum(0, np.abs(across) - 5.5)
        out = np.where((along > -30) & (along < n) & (np.abs(across) < 40), np.maximum(out, np.where(along < n - 4, apron, -99)), out)
    return out.astype(np.float32)
