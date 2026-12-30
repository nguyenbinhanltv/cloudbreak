"""Stage two: what people and waves did to the eroded land. Road bench, building ground, cliffs and beaches."""
from __future__ import annotations

import numpy as np
from scipy import ndimage

from grids import Grid, gauss, noise, smoothstep
from erosion import slump
from kit import Land, steepest
from land import firm, hold_angles, shaped, stands
from place import Place
from road import Road, strip_height


def beach_fields(place: Place, g: Grid) -> tuple[np.ndarray, np.ndarray]:
    """How much of a beach a place is (0..1) and the width of its sand, from the list of coves."""
    X, Z = g.mesh()
    amount = np.zeros(g.shape, np.float32)
    width = np.full(g.shape, 24.0, np.float32)
    for b in place.beaches:
        r = np.hypot(X - b['at'][0], Z - b['at'][1])
        a = 1 - smoothstep(b['length'] * 0.55, b['length'], r)
        better = a > amount
        amount = np.where(better, a, amount)
        width = np.where(better, b['width'], width)
    return amount.astype(np.float32), width


def coast_line(place: Place, g: Grid, h: np.ndarray, shore: np.ndarray, soft: np.ndarray, calm: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Low cliffs where the slopes meet the open sea, sand in the coves. Returns heights and sand 0..1."""
    X, Z = g.mesh()
    beach, width = beach_fields(place, g)
    exposed = np.clip(1 - soft - calm, 0, 1) * (1 - beach)
    # The headlands and the capes stand higher than the bays between them.
    lift = np.clip(3.4 + 2.2 * noise(g, 170, 61) + 1.1 * noise(g, 55, 62), 0.6, 9.0)
    tip = np.zeros(g.shape)
    for head in place.heads:
        near = np.exp(-((X - head['at'][0]) ** 2 + (Z - head['at'][1]) ** 2) / head['r'] ** 2)
        lift = lift + head['lift'] * near
        tip = np.maximum(tip, near)
    lift = lift * exposed
    rise = smoothstep(-0.4, 2.6 + 2.5 * tip, h) * (1 - smoothstep(9, 46 + 30 * tip, h))
    near = smoothstep(-90, -20, shore) * (1 - smoothstep(110, 190, shore))
    out = h + lift * rise * near
    # Broken rock shelf at the water line.
    shelf = np.exp(-((h + 0.6) / 1.4) ** 2) * exposed * near
    out = out + shelf * (0.55 * noise(g, 9, 63) + 0.35 * noise(g, 5, 64)) * (1.0 if g.cell < 5 else 0.0)
    # Sand: a long gentle ramp from the water into the back of the cove.
    slope_up = np.where(shore > 0, 0.092 * shore, 0.06 * shore)
    sand_h = slope_up + 0.10 * noise(g, 26, 65) * smoothstep(3, 14, shore)
    inside = beach * smoothstep(-70, -30, shore) * (1 - smoothstep(width * 0.95, width * 1.9, shore))
    out = out + (sand_h - out) * inside
    sand = beach * (1 - smoothstep(width * 0.8, width * 1.25, shore)) * smoothstep(-60, -20, shore)
    return out.astype(np.float32), sand.astype(np.float32)


def round_crests(g: Grid, h: np.ndarray, shore: np.ndarray, amount: float) -> np.ndarray:
    """Deep soil creeps: crests are broad and convex, broader the higher the mountain. Valleys stay sharp."""
    if amount <= 0:
        return h
    high = smoothstep(240, 620, h)
    fine, wide = gauss(h, 9.0 / g.cell), gauss(h, 27.0 / g.cell)
    excess = np.maximum(0, h - fine) * 0.55 + np.maximum(0, h - wide) * 0.6 * high
    return (h - amount * excess * smoothstep(12, 60, h) * smoothstep(20, 120, shore)).astype(np.float32)


def fill_holes(h: np.ndarray, radius: int = 4) -> np.ndarray:
    """Hollows a few cells wide without an outlet, left over from the river model, are filled to their rim."""
    y, x = np.mgrid[-radius:radius + 1, -radius:radius + 1]
    r = np.hypot(x, y)
    ring = (r > radius - 0.6) & (r < radius + 0.6)
    for _ in range(3):
        h = np.maximum(h, ndimage.minimum_filter(h, footprint=ring))
    return h


def sculpted(place: Place, g: Grid, h: np.ndarray, road: Road, shore: np.ndarray) -> tuple[np.ndarray, np.ndarray | None]:
    """The eroded land with the place's own shapes, and the slopes these may keep."""
    return shaped(place.sculpt, Land(g, h, road, shore, True))


def finish_near(place: Place, road: Road, beside, g: Grid, h: np.ndarray, floor: np.ndarray, shore: np.ndarray, report=print) -> np.ndarray:
    """Bench, buildings, and then the road's own limits once more: they have the last word."""
    near = np.isfinite(beside.behind)
    h = fill_holes(h)
    # Rills, old slips and tree mounds: no slope beside the road is a plane.
    far_enough = np.where(near, smoothstep(5.0, 26.0, beside.behind), 1.0) * smoothstep(3, 20, h)
    rill = np.abs(noise(g, 46, 95) + 0.4 * noise(g, 19, 96))
    h = h + far_enough * (1.5 * np.minimum(rill, 1.4) - 1.0 + 0.30 * noise(g, 12, 97)) * place.rills
    h, strong = sculpted(place, g, h, road, shore)
    # In a place with walls of its own only what the road has cut may slide: the rest has stood so far.
    stood = 1.05 * steepest(g, h) if strong is not None and type(place).design is not Place.design else None
    if beside.rock is not None:
        strong = beside.rock if strong is None else np.maximum(strong, beside.rock)
    h = place.build(g, beside.shape(h, floor, 1.0)).astype(np.float32)
    # Beyond the ends of the road the cut runs out into the hillside, without pits and corners.
    tail = np.where(near, smoothstep(0.02, 0.3, beside.gone) * (1 - smoothstep(40, 95, beside.behind)), 0.0) * (1 - firm(strong))
    h = h + (gauss(gauss(h, 9.0 / g.cell), 9.0 / g.cell) - h) * tail
    # Where the open views were cut into a hillside its rim slides after.
    X, Z = g.mesh()
    built = [p['at'] for p in place.pads] + [c['portal'] for c in place.portals] + [c['start'] for c in place.portals]
    apart = np.min([np.hypot(X - x, Z - z) for x, z in built], axis=0) if built else np.full(g.shape, np.inf)
    away = road.distance(g, 330.0)[0]
    rigid = np.maximum(1 - smoothstep(30, 80, apart), smoothstep(220, 325, away))
    limit = place.slump + 0.22 * np.clip(noise(g, 120, 94) + 0.5 * noise(g, 40, 93), -1.2, 1.6) + 6.0 * rigid * rigid
    slid = slump(h, g.cell, stands(stood, stands(strong, hold_angles(place, g) * limit)), (apart < 30) | (away > 325))
    lost = np.where(beside.behind < 120, h - slid, 0)
    if lost.max() > 25:
        k = road.distance(g, 170.0)[1][lost > 25]
        report(f'  up to {lost.max():.0f} m of hillside slid away beside s={road.s[k.min()]:.0f}..{road.s[k.max()]:.0f}: too steep for soil, make it rock (design, crags) or flatter')
    # The fresh slope gets hollows and noses of its own.
    hollow = np.clip(np.abs(noise(g, 58, 98)) + 0.5 * np.abs(noise(g, 23, 99)) - 0.15, 0, 1.6)
    h = slid - np.minimum(9.0, 0.30 * (h - slid)) * hollow
    h = np.where(near, np.clip(h, beside.hard_low + 0.02, beside.hard_high - 0.02), h)
    return np.where(near, h + (beside.profile - h) * beside.strip(), h).astype(np.float32)


def nest(grids: list[Grid], heights: list[np.ndarray]) -> None:
    """Bends the rim of each finer grid onto the coarser one, so that a reader may switch grids at the border."""
    for k in (1, 0):
        g, c = grids[k], grids[k + 1]
        X, Z = g.mesh()
        i = np.minimum(np.arange(g.nx), np.arange(g.nx)[::-1]) * g.cell
        j = np.minimum(np.arange(g.nz), np.arange(g.nz)[::-1]) * g.cell
        rim = np.minimum(i[None, :], j[:, None])
        w = 1 - smoothstep(0.0, 14 * g.cell, rim)
        m = w > 0
        heights[k][m] += (c.sample(heights[k + 1], X[m], Z[m]) - heights[k][m]) * w[m]


def view_room(place: Place, g: Grid) -> np.ndarray:
    """1 around the pads whose knolls may stand in an open view."""
    X, Z = g.mesh()
    out = np.zeros(g.shape, np.float32)
    for p in place.pads:
        if p.get('view'):
            q = np.hypot(np.maximum(np.abs(X - p['at'][0]) - p['half'][0], 0), np.maximum(np.abs(Z - p['at'][1]) - p['half'][1], 0))
            out = np.maximum(out, (1 - smoothstep(26.0, 80.0, q)).astype(np.float32))
    return out


def check(road: Road, beside, views, g: Grid, h: np.ndarray, report=print) -> dict:
    """Measures the finished land against the brief, metre by metre, on both sides of the road."""
    k = np.flatnonzero(road.real & (road.over <= 0))
    worst = {}
    for side, sign in (('left', -1), ('right', 1)):
        e = (road.e_left if sign < 0 else road.e_right)[k]
        edge = (road.edge_left if sign < 0 else road.edge_right)[k]
        wall = (road.wallLeft if sign < 0 else road.wallRight)[k]
        start = (road.start_left if sign < 0 else road.start_right)[k]
        over, under, bulge, strip = [], [], [], []
        for o in np.arange(0.0, 40.0, 0.5):
            d = sign * (e + o)
            y = g.sample(h, road.x[k] + road.right_x[k] * d, road.z[k] + road.right_z[k] * d)
            hi, lo, is_wall, counts = beside.limits(g, k, d)
            if road.bridges:
                # Beside an opening that crosses the road at an angle, and close behind its upright walls, nothing is asked.
                t, upright = road.opening(k, d)
                counts = counts & (t <= np.where(upright, -7.0, 0.0))
            over.append(np.where(counts, y - hi, -9))
            under.append(np.where(counts, lo - y, -9))
            if o <= 14:
                bulge.append(np.where(is_wall | ~counts, -9, y - np.maximum(edge, hi)))
            if o <= 4:
                near = strip_height(edge, wall, start, o)
                strip.append(np.where(o >= start, np.abs(y - near), 0))
        for name, v in (('above the upper limit', over), ('below the lower limit', under), ('bulge on open side', bulge), ('gap to strip', strip)):
            v = np.array(v)
            i = np.unravel_index(v.argmax(), v.shape)
            worst[f'{side} {name}'] = (float(v.max()), float(road.s[k][i[1]]), float(i[0] * 0.5), float((v > 0.1).mean()))
    for name, v in worst.items():
        report(f'  {name:34s} worst {v[0]:6.2f} m at s={v[1]:.0f}, {v[2]:.1f} m out; {100 * v[3]:.2f}% of samples over 0.1 m')
    # Sight lines: how high the land stands against a line that just clears the parapet.
    for side, a, b, *_ in views:
        ks = np.array([road.index(s) for s in range(a, b, 5)])
        sign = -1 if side == 'left' else 1
        e = (road.e_left if sign < 0 else road.e_right)[ks]
        eye = road.y[ks] + 2.3
        o = np.arange(2, 160, 2.0)[:, None]
        d = sign * (e + o)
        y = g.sample(h, road.x[ks] + road.right_x[ks] * d, road.z[ks] + road.right_z[ks] * d)
        slope = (y - eye) / (np.abs(d))
        top = slope.max(axis=0)
        report(f'  view {side} {a}-{b}: land reaches at most {np.degrees(np.arctan(top.max())):.1f} deg (median {np.degrees(np.arctan(np.median(top))):.1f}) against the horizon')
    return worst
