"""Stage one: the shape of the land on three nested grids, from the coast polygon to eroded mountains."""
from __future__ import annotations

import numpy as np
from scipy import ndimage

from erosion import evolve, settle
from grids import Grid, distance_to, fit, gauss, noise, smoothstep, solve_membrane, splat, spline
from kit import Land
from place import Place

RAD = np.pi / 180
# Distance to the shore where there is none.
INLAND = 1e5


def lines(table: dict, spacing: float, vary: float = 0.0, road=None) -> np.ndarray:
    """All polylines of a table as (x, z, height) points. Far from the road they wander and rise and fall a little."""
    if not table:
        return np.zeros((0, 3))
    p = np.vstack([spline(points, spacing) for points in table.values()])
    if vary <= 0:
        return p
    at = lambda wave, seed: scatter_noise(p[:, 0], p[:, 1], wave, seed)
    free = vary * smoothstep(450, 1500, distance_to(np.stack([road.x, road.z], 1)[::20], p[:, 0], p[:, 1])[0])
    dx = 95 * at(1300, 71) + 45 * at(520, 72)
    dz = 95 * at(1300, 73) + 45 * at(520, 74)
    rise = 0.055 * at(900, 75) + 0.045 * at(330, 76)
    p[:, 0] += free * dx
    p[:, 1] += free * dz
    p[:, 2] *= 1 + free * np.clip(rise, -0.16, 0.16)
    # Close to the road the lines still avoid being ruler-straight.
    close = vary * smoothstep(35, 260, distance_to(np.stack([road.x, road.z], 1)[::8], p[:, 0], p[:, 1])[0]) * smoothstep(4, 30, p[:, 2])
    p[:, 0] += close * 13 * at(210, 77)
    p[:, 1] += close * 13 * at(210, 78)
    return p


def hardness(g: Grid, vary: tuple[float, float]) -> np.ndarray:
    """How easily rivers cut in: varies by a factor of three from place to place, so that valleys differ in size."""
    return np.exp(vary[0] * noise(g, 520, 51) + vary[1] * noise(g, 190, 52)).astype(np.float32)


def scatter_noise(x: np.ndarray, z: np.ndarray, wavelength: float, seed: int) -> np.ndarray:
    pad = wavelength * 2
    g = Grid(x.min() - pad, z.min() - pad, wavelength / 4, int((np.ptp(x) + 2 * pad) / wavelength * 4) + 2, int((np.ptp(z) + 2 * pad) / wavelength * 4) + 2)
    return g.sample(noise(g, wavelength, seed), x, z)


class Coast:
    """Distance to the shore and what kind of shore it is: rock at the open sea, sand (`soft`), or calm water (`still`)."""

    def __init__(self, place: Place):
        self.land = [spline(points, 4.0, closed) for points, closed in place.land]
        self.lakes = [spline(points, 4.0, True) for points in place.lakes] + [banks(**river) for river in place.rivers]
        # Every shore as (points, closed), for whoever wants to follow it.
        self.shores = [(points, closed) for points, closed in place.land] + [(p[::4], True) for p in self.lakes]
        self.points = np.vstack([p[:, :2] for p in self.land + self.lakes]) if self.shores else np.zeros((0, 2))
        sea = sum(len(p) for p in self.land)
        soft, still = place.shore_kinds(self.points[:sea])
        calm = len(self.points) - sea
        self.soft, self.still = np.concatenate([soft, np.zeros(calm, np.float32)]), np.concatenate([still, np.ones(calm, np.float32)])

    def fields(self, g: Grid):
        """Signed distance (positive on land), softness 0..1, calm water 0..1."""
        if not len(self.points):
            return np.full(g.shape, INLAND, np.float32), np.zeros(g.shape, np.float32), np.zeros(g.shape, np.float32)
        X, Z = g.mesh()
        d, i = distance_to(self.points, X, Z)
        land = np.full(g.shape, not self.land)
        for p in self.land:
            land = land | g.polygon(p)
        for p in self.lakes:
            land = land & ~g.polygon(p)
        s = max(1.0, 60.0 / g.cell)
        soft = gauss(self.soft[i], min(s, 8.0))
        still = gauss(self.still[i], min(s, 8.0))
        return np.where(land, d, -d).astype(np.float32), soft, still


def banks(line, width) -> np.ndarray:
    """Outline of a river from its middle line (x, z) and its width: one number, or one per point of the line."""
    wide = np.broadcast_to(np.asarray(width, np.float64), (len(line),))
    p = spline([(x, z, w) for (x, z), w in zip(line, wide)], 4.0)
    ahead = np.gradient(p[:, :2], axis=0)
    ahead /= np.hypot(*ahead.T)[:, None]
    out = np.stack([-ahead[:, 1], ahead[:, 0]], 1) * p[:, 2:] / 2
    return np.vstack([p[:, :2] + out, (p[:, :2] - out)[::-1]])


def flat_ground(place: Place, g: Grid, shore: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Mask and heights of beaches, bars and plains."""
    mask = np.zeros(g.shape, bool)
    for polygon in place.flats:
        mask |= g.polygon(polygon)
    if not mask.any():
        return mask, np.zeros(g.shape, np.float32)
    return mask & (shore > 0), place.flat_ground(g, shore).astype(np.float32)


def hold_angles(place: Place, g: Grid, seed: int = 31) -> np.ndarray:
    """Tangent of the steepest slope the ground can hold: soil under forest, stronger rock in the crags."""
    soil = place.soil
    base = soil['hold'] + soil['vary'][0] * noise(g, 420, seed) + soil['vary'][1] * noise(g, 130, seed + 1)
    X, Z = g.mesh()
    rock = np.zeros(g.shape, np.float32)
    for c in place.crags:
        r = np.hypot(X - c['at'][0], Z - c['at'][1]) / c['r']
        k = (1 - smoothstep(0.45, 1.0, r + 0.16 * noise(g, 60, seed + 2))) * (c['hold'] - 40)
        rock = np.maximum(rock, k)
    # A few bands of hard granite elsewhere.
    bands = smoothstep(1.7, 2.3, noise(g, 260, seed + 5) + 0.35 * noise(g, 70, seed + 6))
    return np.tan((np.clip(base, soil['least'], soil['most']) + np.maximum(rock, soil['bands'] * bands)) * RAD).astype(np.float32)


def valley_floor(place: Place, coast: Coast, shore: np.ndarray, soft: np.ndarray) -> np.ndarray:
    """Rivers fill their mouths with gravel: a little above the sea inland, free to run under water on a rocky shore."""
    if not len(coast.points):
        return np.full(shore.shape, place.lowest, np.float32)
    inland = 0.8 + 0.022 * np.clip(shore - 30, 0, 400) + 0.004 * np.clip(shore - 430, 0, 4000)
    return np.where(shore > 30, inland, np.where(soft > 0.5, 0.4, -9.0)).astype(np.float32)


def stream_bed(g: Grid, stream: np.ndarray) -> np.ndarray:
    """The designed streams already run on bedrock: nothing cuts deeper close to them."""
    if not len(stream):
        return np.full(g.shape, -99.0, np.float32)
    X, Z = g.mesh()
    d, i = distance_to(stream, X, Z, 130.0)
    return np.where(d < 130, stream[np.minimum(i, len(stream) - 1), 2] - 5.0, -99.0).astype(np.float32)


def line_anchor(g: Grid, pts: np.ndarray, width: float) -> np.ndarray:
    """1 on the design lines, fading out sideways."""
    X, Z = g.mesh()
    d, _ = distance_to(pts, X, Z, width * 4)
    return np.exp(-(np.minimum(d, width * 4) / width) ** 2).astype(np.float32)


def designed(place: Place, g: Grid, h: np.ndarray, road, shore: np.ndarray):
    """The surface with the place's own shapes in it, and the slopes these may keep (None if there are none)."""
    if type(place).design is Place.design:
        return h, None
    def work(land: Land) -> None:
        place.design(land)
        land.meet_road()

    return shaped(work, Land(g, h, road, shore, False))


def shaped(work, land: Land):
    """What a method of the place makes of the land. The bed of the water stays as it is."""
    before = land.h
    work(land)
    dry = land.shore > 0
    h = np.where(dry, land.h, before).astype(np.float32)
    strong = np.where(dry, land.strong, 0.0).astype(np.float32)
    if not strong.any():
        return h, None
    # A wall may stand in the water, but no steeper than a grid of heights can show: 79 degrees.
    return np.where(dry, np.minimum(h, np.maximum(before, 0.6 + 5.1 * land.shore)), h).astype(np.float32), strong


def stands(strong: np.ndarray | None, hold: np.ndarray) -> np.ndarray:
    return hold if strong is None else np.maximum(hold, strong)


def firm(strong: np.ndarray | None):
    """0 on ordinary ground, 1 on walls that stand by design."""
    return 0.0 if strong is None else smoothstep(1.0, 1.8, strong)


def build_far(place: Place, g: Grid, coast: Coast, road, report=print):
    """Whole region: membrane through the design lines on 40 m, eroded on 40 m, then on 20 m."""
    g2 = g.coarser(2)
    q = place.erosion['far']
    road_pts = road.points(8)
    ridge = lines(place.ridges | place.tops, 10.0, place.wander, road)
    stream = lines(place.streams, 10.0, place.wander, road)
    pts = np.vstack([ridge, stream, road_pts])
    result = None
    for grid, steps in zip((g2, g), q['steps']):
        shore, soft, calm = coast.fields(grid)
        flat, flat_h = flat_ground(place, grid, shore)
        bed = place.seabed(grid, shore, soft, calm)
        wet = shore <= 0
        fixed = flat | (wet & ((bed < place.steady_bed) | (soft + calm > 0.5)))
        still = np.where(wet, bed, flat_h)
        X, Z = grid.mesh()
        if result is None:
            mean, has = splat(grid, pts[:, 0], pts[:, 1], pts[:, 2])
            value = np.where(wet, bed, np.where(flat, flat_h, mean)).astype(np.float32)
            target = solve_membrane(value, has | flat | wet, 80)
            # Country without design lines gets its own hills, so that rivers have something to work with.
            free = smoothstep(200, 900, distance_to(pts, X, Z)[0]) * smoothstep(100, 900, shore)
            target = target + free * (place.wild[0] * noise(grid, 1700, 7) + place.wild[1] * noise(grid, 800, 8))
            target, strong = designed(place, grid, target, road, shore)
            h = target + smoothstep(20, 160, target) * (q['rough'][0] * noise(grid, 330, 3) + q['rough'][1] * noise(grid, 130, 4))
        else:
            target, strong = designed(place, grid, fit(grid, g2.resample_to(result, grid), pts, [160, 80, 40]), road, shore)
            target = np.where(fixed, still, target)
            h = target + 1.6 * noise(grid, 60, 5) * smoothstep(20, 120, target)
        h = np.where(fixed, still, h).astype(np.float32)
        # Around the road the composition is strict, further away the rivers have more to say.
        strict = 0.10 + 0.16 * (1 - smoothstep(500, 1100, distance_to(road_pts, X, Z)[0]))
        anchor = strict * np.maximum(line_anchor(grid, np.vstack([ridge, road_pts]), 45.0), line_anchor(grid, stream, 45.0))
        if strong is not None:
            anchor = np.maximum(anchor, 0.3 * firm(strong))
        h, area, rivers = evolve(h, grid.cell, fixed, steps=steps, cut=q['cut'] * hardness(grid, place.hardness), target=target, pull=q['pull'],
                            sigma=q['sigma'], hold=stands(strong, hold_angles(place, grid)), soft=q['soft'] * (1 - firm(strong)), head=q['head'],
                            seed=q['seed'], anchor=anchor, floor=np.maximum(valley_floor(place, coast, shore, soft), stream_bed(grid, stream)))
        result = h = settle(h, grid.cell, stands(strong, hold_angles(place, grid) * 1.25), fixed)
        report(f'far {grid.cell:.0f} m: {h.min():.0f}..{h.max():.0f} m')
    return result, area, rivers


def border_inflow(coarse: Grid, rivers, area: np.ndarray, fine: Grid, h: np.ndarray, least: float = 4000.0) -> np.ndarray:
    """Water that enters a finer grid from outside, put on the lowest cell where each stream crosses the border."""
    out = np.zeros(fine.shape, np.float32)
    a = area.ravel()
    k = np.flatnonzero((a > least) & (rivers.rec != rivers.index))
    r = rivers.rec[k]
    x0, z0 = coarse.x0 + (k % coarse.nx) * coarse.cell, coarse.z0 + (k // coarse.nx) * coarse.cell
    x1, z1 = coarse.x0 + (r % coarse.nx) * coarse.cell, coarse.z0 + (r // coarse.nx) * coarse.cell
    pad = 2 * fine.cell
    cross = ~fine.contains(x0, z0, pad) & fine.contains(x1, z1, pad)
    w = max(2, int(round(1.5 * coarse.cell / fine.cell)))
    for n in np.flatnonzero(cross):
        i = int(np.clip((x1[n] - fine.x0) / fine.cell, 3, fine.nx - 4))
        j = int(np.clip((z1[n] - fine.z0) / fine.cell, 3, fine.nz - 4))
        i0, i1, j0, j1 = max(2, i - w), min(fine.nx - 2, i + w + 1), max(2, j - w), min(fine.nz - 2, j + w + 1)
        q = np.unravel_index(h[j0:j1, i0:i1].argmin(), (j1 - j0, i1 - i0))
        out[j0 + q[0], i0 + q[1]] += a[k[n]]
    return out


def border_weight(g: Grid, width: float) -> np.ndarray:
    """0 on the border of a grid, 1 further inside than `width` metres."""
    i = np.minimum(np.arange(g.nx), np.arange(g.nx)[::-1]) * g.cell
    j = np.minimum(np.arange(g.nz), np.arange(g.nz)[::-1]) * g.cell
    return smoothstep(0.0, width, np.minimum(i[None, :], j[:, None])).astype(np.float32)


def refine(place: Place, coarse: Grid, coarse_h, rivers, area, g: Grid, coast: Coast, road, *, steps, cut, head, sigma, pull, soft, detail, seed,
           beside, report=print):
    """Continues the erosion of a coarser grid on a finer one."""
    shore, soft_shore, calm = coast.fields(g)
    flat, flat_h = flat_ground(place, g, shore)
    bed = place.seabed(g, shore, soft_shore, calm)
    wet = shore <= 0
    up = coarse.resample_to(coarse_h, g)
    fixed = flat | (wet & ((bed < place.steady_bed) | (soft_shore + calm > 0.5)))
    still = np.where(wet, bed, flat_h)
    floor = valley_floor(place, coast, shore, soft_shore)
    design_pts = np.vstack([lines(place.ridges | place.tops, 6.0, place.wander, road), lines(place.streams, 6.0, place.wander, road)])
    design_pts = design_pts[g.contains(design_pts[:, 0], design_pts[:, 1], 30)]
    target = fit(g, up, design_pts, [90, 45, 22], 0.85)
    target = fit(g, target, road.points(2), [140, 70, 35, 18])
    target, strong = designed(place, g, target, road, shore)
    target = beside.shape(target, floor, 4.0, 5.0 if g.cell > 4 else 3.0)
    if beside.rock is not None:
        strong = beside.rock if strong is None else np.maximum(strong, beside.rock)
    hold = hold_angles(place, g)
    if g.cell > 4:
        target = settle(target, g.cell, stands(strong, hold * 1.3), fixed)
    inner = border_weight(g, 160.0)
    target = np.where(fixed, still, up + (target - up) * inner)
    h = target + detail * noise(g, sigma * 0.55, seed) * smoothstep(8, 60, target) * inner
    h = np.where(fixed, still, h).astype(np.float32)
    # Rivers may not cut far below the valley floors that the coarser grid and the design have agreed on.
    size = 2 * int(round(34.0 / g.cell)) + 1
    floor = np.maximum(floor, np.where(target > 3, gauss(ndimage.minimum_filter(target, size), 10.0 / g.cell) - 3.0, floor))
    # Along the rim the coarser grid keeps the say, so that the two fit together without a step.
    anchor = np.clip(0.5 * (1 - inner), 0, 1)
    dist, _, _ = road.distance(g, 90.0)
    anchor = np.maximum(anchor, 0.35 * np.exp(-(dist / 26.0) ** 2))
    X, Z = g.mesh()
    strict = 0.03 + 0.14 * (1 - smoothstep(420, 900, distance_to(road.points(8), X, Z)[0]))
    anchor = np.maximum(anchor, strict * line_anchor(g, design_pts, 16.0))
    if strong is not None:
        anchor = np.maximum(anchor, 0.3 * firm(strong))
    inflow = border_inflow(coarse, rivers, area, g, h)
    h, area, rivers = evolve(h, g.cell, fixed, steps=steps, cut=cut * hardness(g, place.hardness), target=target, pull=pull, sigma=sigma,
                             hold=stands(strong, hold), soft=soft * (1 - firm(strong)), head=head, seed=seed, anchor=anchor, floor=floor, inflow=inflow)
    h = np.where(fixed, still, up + (h - up) * border_weight(g, 90.0))
    report(f'grid {g.cell:.0f} m: {h.min():.0f}..{h.max():.0f} m')
    return h.astype(np.float32), area, rivers
