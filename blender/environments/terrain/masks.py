"""Stage three: what grows and lies where, and how much light reaches it."""
from __future__ import annotations

import numpy as np

from grids import Grid, distance_to, gauss, noise, smoothstep
from place import Place
from shape import beach_fields


class Composite:
    """The land as one surface: the finest grid that covers a point answers."""

    def __init__(self, grids: list[Grid], heights: list[np.ndarray]):
        self.grids, self.heights = grids, heights

    def __call__(self, x: np.ndarray, z: np.ndarray, finest: int = 0) -> np.ndarray:
        k = len(self.grids) - 1
        out = self.grids[k].sample(self.heights[k], x, z)
        for k in range(len(self.grids) - 2, finest - 1, -1):
            g = self.grids[k]
            m = g.contains(x, z)
            if m.all():
                out = g.sample(self.heights[k], x, z)
            elif m.any():
                out = np.array(out)
                out[m] = g.sample(self.heights[k], x[m], z[m])
        return out


def sky(land: Composite, g: Grid, level: int, directions: int = 14) -> np.ndarray:
    """Ambient occlusion: the share of the sky above the local slope that other land leaves free."""
    X, Z = (a.astype(np.float32) for a in g.mesh())
    h = land(X, Z, level)
    e = g.cell
    gx = (land(X + e, Z, level) - land(X - e, Z, level)) / (2 * e)
    gz = (land(X, Z + e, level) - land(X, Z - e, level)) / (2 * e)
    occluded = np.zeros(g.shape, np.float32)
    steps = [g.cell * 1.5]
    while steps[-1] < max(700.0, 60 * g.cell):
        steps.append(steps[-1] * 1.6)
    for k in range(directions):
        a = 2 * np.pi * (k + 0.37) / directions
        dx, dz = np.cos(a), np.sin(a)
        top = np.full(g.shape, -9.0, np.float32)
        for t in steps:
            np.maximum(top, (land(X + dx * t, Z + dz * t, level if t < 45 else max(level, 1)) - h) / t, out=top)
        rise = np.arctan(top) - np.arctan(gx * dx + gz * dz)
        occluded += np.sin(np.clip(rise, 0, np.pi / 2))
    return np.clip(1 - occluded / directions, 0, 1)


def slips(g: Grid, h: np.ndarray, road, count: int, seed: int, slope: np.ndarray, flow: np.ndarray) -> np.ndarray:
    """Fresh landslide scars: they start on steep hollows and run straight down the slope."""
    if not count:
        return np.zeros(g.shape, np.float32)
    rng = np.random.default_rng(seed)
    out = np.zeros(g.shape, np.float32)
    gz, gx = np.gradient(gauss(h, 3.0), g.cell)
    ok = (slope > np.radians(36)) & (h > 40) & (flow < 0.75)
    dist, _, _ = road.distance(g, 1200.0) if g.cell < 10 else (np.full(g.shape, 9999.0), None, None)
    weight = np.where(ok, 1.0, 0.0) * np.where(dist < 24, 0, 1) * (0.25 + np.exp(-dist / 420.0))
    J, I = np.nonzero(weight > 0)
    if not len(J):
        return out
    p = weight[J, I] / weight[J, I].sum()
    rag = np.clip(0.6 * noise(g, 26, seed + 1) + 0.6 * noise(g, max(9.0, 2 * g.cell), seed + 2), -1.4, 1.4)
    picks = rng.choice(len(J), size=count, replace=False, p=p)
    X, Z = g.mesh()
    for q in picks:
        x, z = float(g.x[I[q]]), float(g.z[J[q]])
        length = rng.uniform(35, 150) * (1 if g.cell < 10 else 1.6)
        width = length * rng.uniform(0.09, 0.17)
        path = [(x, z)]
        step = g.cell * 1.5
        for _ in range(int(length / step)):
            vx, vz = float(g.sample(gx, x, z)), float(g.sample(gz, x, z))
            n = np.hypot(vx, vz)
            if n < 0.35:
                break
            x, z = x - vx / n * step, z - vz / n * step
            path.append((x, z))
        if len(path) < 4:
            continue
        path = np.array(path)
        i0, i1 = [int(np.clip((v - g.x0) / g.cell, 0, g.nx)) for v in (path[:, 0].min() - 30, path[:, 0].max() + 30)]
        j0, j1 = [int(np.clip((v - g.z0) / g.cell, 0, g.nz)) for v in (path[:, 1].min() - 30, path[:, 1].max() + 30)]
        if i1 - i0 < 2 or j1 - j0 < 2:
            continue
        d, k = distance_to(path, X[j0:j1, i0:i1], Z[j0:j1, i0:i1])
        t = k / (len(path) - 1)
        # A narrow start under the scarp, a wider middle, a ragged tongue; grass has come back at the rim.
        w = width * (0.30 + 0.75 * np.sin(np.pi * np.clip(t * 0.8 + 0.1, 0, 1)) ** 1.4) * (1 + 0.5 * rag[j0:j1, i0:i1])
        out[j0:j1, i0:i1] = np.maximum(out[j0:j1, i0:i1], (1 - smoothstep(w * 0.35, w, d)) * (1 - 0.6 * t))
    return out


class Ground:
    """What a place may look at when it paints its masks. Arrays on the full grid."""

    def __init__(self, place: Place, g: Grid, h: np.ndarray, area: np.ndarray, coast_fields, road, level: int):
        self.g, self.h, self.road, self.level = g, h, road, level
        # Metres from the shore (positive on land), how sandy and how calm it is there.
        self.shore, self.soft, self.calm = coast_fields
        gz, gx = np.gradient(gauss(h, 0.8), g.cell)
        # Steepness in radians and in degrees.
        self.slope = np.arctan(np.hypot(gx, gz)).astype(np.float32)
        self.deg = np.degrees(self.slope)
        # How far the ground stands out above its surroundings, seen over 55 m and over 18 m.
        self.crest = (h - gauss(h, 55.0 / g.cell)) / 55.0
        self.crest_small = (h - gauss(h, 18.0 / g.cell)) / 18.0
        # Noise of about 34, 9, 175 and 85 metres.
        self.n30, self.n9 = noise(g, 34, 81), noise(g, max(10.0, 2.2 * g.cell), 82)
        self.n170, self.n90 = noise(g, 175, 83), noise(g, 85, 84)
        # Running water 0..1, from the area that drains through a cell.
        logs = np.log10(np.maximum(area, 1.0))
        flow = smoothstep(2.75, 4.9, logs)
        wide = gauss(np.where(logs > 4.3, 1.0, 0.0).astype(np.float32), 7.0 / g.cell)
        self.flow = np.clip(np.maximum(gauss(flow, 0.7) * 1.15, 1.6 * wide), 0, 1) * (h > 0)
        # Plains designed directly.
        flat = np.zeros(g.shape, bool)
        for polygon in place.flats:
            flat |= g.polygon(polygon)
        self.flat = flat & (self.shore > 0)

    def mesh(self) -> tuple[np.ndarray, np.ndarray]:
        return self.g.mesh()

    def beside(self, reach: float = 140.0):
        """The nearest place of the road within `reach` metres: distance from its centre, station index, metres to the right
        of the centre, metres behind the barrier. Stations beyond `reach` mean nothing: check the distance."""
        dist, k, d = self.road.distance(self.g, reach)
        k = np.clip(k, 0, len(self.road.s) - 1)
        return dist, k, d, np.abs(d) - np.where(d < 0, self.road.e_left[k], self.road.e_right[k])


def paint(place: Place, g: Grid, h: np.ndarray, area: np.ndarray, coast_fields, road, level: int, sand_hint: np.ndarray) -> dict:
    """Cover masks on the full grid."""
    c = Ground(place, g, h, area, coast_fields, road, level)
    shore, deg, flow, flat = c.shore, c.deg, c.flow, c.flat
    n30, n9, n170, n90 = c.n30, c.n9, c.n170, c.n90
    exposed = np.clip(1 - c.soft - c.calm, 0, 1)
    beach, _ = beach_fields(place, g)

    rock = smoothstep(*place.rock_slope, deg + 3.6 * n9 + 3.4 * n30)
    spray = (1 - smoothstep(2.6, 6.5, h + 1.0 * n9 + 1.2 * n30)) * exposed * (1 - beach) * smoothstep(-120, -60, shore) * (1 - smoothstep(60, 130, shore))
    tor = smoothstep(1.55, 2.3, n90 + 0.5 * n30) * smoothstep(0.03, 0.09, c.crest_small) * smoothstep(30, 40, deg)
    rock = np.maximum(np.maximum(rock, spray), 0.8 * tor)
    rock = np.clip(place.paint_rock(c, rock), 0, 1)

    sea = np.where(shore > 0, shore, 0)
    sandy = c.soft * (1 - smoothstep(38, 56, sea + 5 * n30)) * (1 - smoothstep(2.4, 3.4, h))
    still = c.calm * (1 - smoothstep(4, 10, sea + 2.5 * n30)) * 0.8
    sand = np.clip(np.maximum(sandy, still) * (1 - rock), 0, 1)
    sand = np.maximum(sand, sand_hint)
    sand = np.where(h < 0, np.maximum(sand, np.maximum(c.soft, c.calm * 0.6)), sand)
    rock = rock * (1 - sand)

    soil = slips(g, h, road, place.slips[level], 900 + level, c.slope, flow) * (1 - rock)

    # Grass and reeds: spur crests, patches on the middle slopes, ground cleared below the road.
    ridge = smoothstep(0.02, 0.11, c.crest) * smoothstep(0.15, 1.15, n170 + 0.45 * n30)
    patch = smoothstep(1.2, 1.8, n170 * 0.7 + n90 * 0.7 + 0.25 * n30) * smoothstep(12, 24, deg)
    grass = np.maximum(0.95 * ridge, patch) * (1 - smoothstep(*place.grass_line, h))
    if level < 2:
        dist, k, d, o = c.beside(140.0)
        open_side = np.where(d < 0, road.wallLeft[k], road.wallRight[k]) < 0.4
        cleared = np.where(open_side, 1 - smoothstep(10, 46, o + 9 * n30), 1 - smoothstep(4, 15, o + 4 * n30)) * (dist < 138)
        grass = np.maximum(grass, cleared * smoothstep(-0.7, 0.3, n30 + 0.6 * n90))
        for side, a, b, reach in place.open_slopes:
            here = (d < 0) == (side == 'left')
            along = smoothstep(a - 12, a + 12, road.s[k]) * (1 - smoothstep(b - 12, b + 12, road.s[k]))
            slope_mask = here * along * (1 - smoothstep(reach - 14, reach + 6, o + 7 * n30)) * (dist < 138)
            grass = np.maximum(grass, slope_mask * (0.62 + 0.38 * smoothstep(-0.8, 0.2, n30 + 0.4 * n9)))
    grass = np.where(flat, 0.75 + 0.25 * smoothstep(-0.5, 0.5, n90), grass)
    trees = flat & (smoothstep(0.35, 0.8, n90 + 0.5 * n30) > 0.5)
    grass = np.where(trees, 0.1, grass)
    grass = place.paint_grass(c, grass) * (1 - smoothstep(0.35, 0.75, flow))
    for p in place.pads:
        X, Z = g.mesh()
        grass = np.maximum(grass, 1 - smoothstep(20, 34, np.hypot(X - p['at'][0], Z - p['at'][1])))

    # Vines spread from the gullies over the lower slopes.
    vine = smoothstep(0.12, 0.5, flow + 0.22 * n30) * smoothstep(-0.35, 0.55, n170 + 0.5 * n90) * (1 - smoothstep(420, 620, h)) * smoothstep(5, 20, h)
    if level < 2:
        vine = np.maximum(vine, smoothstep(0.9, 1.5, n90 + 0.4 * n30) * (1 - smoothstep(200, 330, h)))
    vine = vine * (1 - rock) * (1 - soil) * ~flat * smoothstep(1.5, 9, h) * place.vines

    masks = dict(grass=grass, rock=rock, sand=sand, flow=flow, soil=soil, vine=vine)
    place.paint(c, masks)
    bare = np.clip(masks['rock'] + masks['sand'] + masks['soil'], 0, 1)
    forest = np.clip((1 - masks['grass']) * (1 - bare), 0, 1)
    masks['forest'] = np.where(h < 0.3, 0, forest)
    masks['vine'] = np.clip(masks['vine'], 0, 1)
    missing = [name for name in place.extra_masks if name not in masks]
    if missing:
        raise SystemExit(f'paint() of the place does not make the masks {missing} named in extra_masks')
    return masks


def build(place: Place, grids, heights, areas, sands, coast, road, report=print) -> list[dict]:
    """All masks of all levels at half the resolution of the heights."""
    land = Composite(grids, heights)
    out = []
    for k, g in enumerate(grids):
        cover = paint(place, g, heights[k], areas[k], coast.fields(g), road, k, sands[k])
        half = g.coarser(2)
        small = {name: gauss(v.astype(np.float32), 0.6)[::2, ::2] for name, v in cover.items()}
        small['ao'] = sky(land, half, k)
        dry = heights[k][::2, ::2] > 1.0
        share = ', '.join(f'{name} {100 * small[name][dry].mean():.1f}%' for name in cover)
        report(f'masks {g.cell:.0f} m: {share}, ambient light {small["ao"][dry].mean():.2f}')
        out.append(small)
    return out
