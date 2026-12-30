"""What a place is to the bake. One file `places/<track id>.py` holds a class `Here(Place)` that sets what differs from the
values below; everything has a default, so a first bake needs little more than ridge and stream lines.

World metres, x east, z south (north is -z), heights above the water of the place (y = 0). Lines are lists of
(x, z, height), outlines lists of (x, z).

The stages know how land behaves and ask the place where it lies. Where composition needs judgement they call a method:

    design(land)        before the rivers, on every grid: walls, canyons and peaks that lines cannot describe
    sculpt(land)        after the rivers and before the road is cut in: the same shapes again, now with crisp edges
    build(g, h)         after the road: ground for buildings, cuttings, portals
    paint(ground, masks)   the finished masks, before they are stored: what grows or lies where, and masks of its own

`land` is a kit.Land with tools for the common shapes, `ground` a masks.Ground with slope, crest, noise and so on.
"""
from __future__ import annotations

import importlib
import importlib.util
from pathlib import Path

import numpy as np

import kit
from grids import Grid, noise, smoothstep


class Place:
    # ------------------------------------------------------------------ the three nested grids

    # Corner (north-west sample) and spacing of the near, the middle and the far grid. None: centred on the road.
    levels: list[dict] | None = None
    # Samples from west to east and from north to south, the same for all three: about 1.6 million. None: in the shape
    # of the road with 300 m around it.
    samples: tuple[int, int] | None = None
    # Height the game answers with outside of the largest grid: sea bed for a coast, a plain or a plateau inland.
    outside = -60.0
    # Heights are stored in steps of this many metres.
    height_step = (0.03, 0.06, 0.2)
    # Points for errors below this many pixels are left out: 2 times `coarser` of the TerrainPlan is the least the game asks for.
    finest = 0.0

    # ------------------------------------------------------------------ composition

    # Named lines (x, z, height). Tops are short lines across a ridge that give a summit broad shoulders.
    ridges: dict[str, list] = {}
    tops: dict[str, list] = {}
    streams: dict[str, list] = {}
    # Far from the road the lines wander and rise and fall a little (1), or keep exactly to the numbers (0).
    wander = 1.0
    # Country without any line gets hills of its own: height of the waves of 1700 m and of 800 m.
    wild = (110.0, 60.0)

    # ------------------------------------------------------------------ water at y = 0

    # Outlines of the land that rises from a sea: (points, closed). Every outline goes all the way round its land: that of a
    # mainland follows the shore and comes back behind the mountains, outside of the largest grid (closed=False then keeps
    # the last side straight). Empty: no sea, all is land.
    land: list[tuple[list, bool]] = []
    # Calm water in the land: closed outlines of lakes, and rivers as dict(line=[(x, z), ...], width=metres or one per point).
    lakes: list[list] = []
    rivers: list[dict] = []
    # Coves with a beach: dict(at=(x, z), length=half length of the arc along the shore, width=width of the sand).
    beaches: list[dict] = []
    # Headlands where the sea cliffs stand higher: dict(at=(x, z), r=radius, lift=metres).
    heads: list[dict] = []

    # Below this height the ground under water stays as `bed` says, above it waves and rubble go on shaping it. 0 where the
    # bed of a shallow bay is composed.
    steady_bed = -7.0

    # ------------------------------------------------------------------ how the land behaves

    # Lowest valley floor where no water at y = 0 is near.
    lowest = 0.0
    # Ground laid down by water: closed outlines. It is designed directly (see `flat_ground`), never eroded.
    flats: list[list] = []
    # Steepest slope in degrees that soil can hold: mean, how much it varies over 420 m and 130 m, least and most, and what
    # the scattered bands of harder rock add.
    soil = dict(hold=35.0, vary=(3.2, 2.0), least=28.0, most=43.0, bands=13.0)
    # Places with stronger rock: dict(at=(x, z), r=radius, hold=degrees).
    crags: list[dict] = []
    # How much easier rivers cut in some places than in others: deviation of the logarithm over 520 m and 190 m.
    hardness = (0.42, 0.30)
    # The rivers, grid by grid. `steps` of time, `cut` how fast they cut in, `head` square metres a stream needs to cut at
    # all (sets how long the slopes are), `pull` how strongly the land returns to the design seen over `sigma` metres,
    # `soft` how much slopes creep, `rough` or `detail` height of the bumps the rivers start from.
    erosion = dict(
        far=dict(steps=(130, 40), cut=0.055, head=1500.0, sigma=420.0, pull=0.045, soft=0.04, seed=5, rough=(18.0, 8.0)),
        middle=dict(steps=44, cut=0.05, head=700.0, sigma=110.0, pull=0.06, soft=0.05, detail=3.0, seed=6),
        near=dict(steps=26, cut=0.05, head=420.0, sigma=34.0, pull=0.08, soft=0.08, detail=0.8, seed=7),
    )
    # Crests under deep soil are broad and convex (1), under thin soil less so, bare rock stays sharp (0).
    crests = 1.0
    # Rills, old slips and tree mounds on every slope beside the road: height of the relief, 1 as under a forest.
    rills = 1.0

    # ------------------------------------------------------------------ beside the road

    # Open views as (side, from, to, open, drop). None: those of the track itself (`views` in its definition).
    views: list[tuple] | None = None
    # Rock that stands steeper than ordinary ground: (side, from, to, degrees). `cuts` is the steepest hillside behind a
    # wall (58 otherwise), `drops` the steepest fall beyond a barrier (38 otherwise).
    cuts: list[tuple] = []
    drops: list[tuple] = []
    # Legs of the road above one another on one slope: each keeps its own bench and wall, the ground between them runs from
    # the foot of one to the edge of the other, and no leg reaches across another one.
    stacked = True
    # A fill below the road keeps its slope for this many metres, then it steepens and lets go of the land: short above a
    # cliff, long where it should run out into a valley.
    fills = 45.0
    # Where cuts and fills leave a rim it slides after, down to this many times the slope soil can hold.
    slump = 1.30
    # The road is continued into the hillside at both ends with these radii (metres), turning towards the mountain.
    tails = (62.0, 80.0)

    # ------------------------------------------------------------------ building ground

    # Level ground: dict(at=(x, z), half=(east-west, north-south), y=height). `view=True` lets it stand in an open view.
    pads: list[dict] = []
    # Tunnel mouths of a railway or a path: dict(start=(x, z), portal=(x, z), y=height of the rails, cover=rock above it).
    # An open cutting leads from the start to the portal, and the game's mesh follows the track bed into the hill.
    portals: list[dict] = []

    # ------------------------------------------------------------------ cover

    # Degrees between which bare rock takes over.
    rock_slope = (49.0, 57.0)
    # Heights between which grass and reeds stop growing on the crests.
    grass_line = (620.0, 900.0)
    # Climbing plants over gullies and lower slopes: 1 as in a rainforest, 0 none.
    vines = 1.0
    # Fresh landslide scars on the near, the middle and the far grid.
    slips = (20, 44, 26)
    # Slopes that stay under low scrub up to a distance from the road: (side, from, to, metres).
    open_slopes: list[tuple] = []
    # Names of masks of this place's own (at most four), which `paint` returns next to the common ones.
    extra_masks: tuple[str, ...] = ()

    # ------------------------------------------------------------------ mesh

    # Heights of the tree tops above the ground, seen from more than 170 m and from more than 800 m.
    canopy = (5.5, 4.0)
    # Aerial cameras besides the road: (from, to) as (x, y, z). None: the intro shots of the track.
    eyes: list[tuple] | None = None
    # Top of a closed sea of clouds that hides everything deeper, in metres: there the mesh stays coarse. None: no clouds.
    clouds: float | None = None
    # Errors on steep faces are measured across the face and not straight down: for land with rock walls, where the plain
    # measure would spend most triangles on them.
    walls = False

    # ------------------------------------------------------------------ methods a place may replace

    def design(self, land: kit.Land) -> None:
        """Shapes the target the rivers work towards. Whatever stands steep afterwards is rock strong enough to stand."""

    def sculpt(self, land: kit.Land) -> None:
        """Shapes the eroded land on all three grids (`land.g.cell` tells which). The road still has the last word."""
        self.design(land)
        land.meet_road()

    def build(self, g: Grid, h: np.ndarray) -> np.ndarray:
        """Building ground on the near and the middle grid, cut into the finished slopes."""
        return kit.cuttings(g, kit.pads(g, h, self.pads), self.portals)

    def paint(self, ground, masks: dict) -> None:
        """Changes the masks (forest, grass, rock, sand, soil, vine, flow; 0..1) in place and adds the `extra_masks`."""

    def paint_rock(self, ground, rock: np.ndarray) -> np.ndarray:
        """Bare rock 0..1, before sand, soil and plants are laid over the rest."""
        return rock

    def paint_grass(self, ground, grass: np.ndarray) -> np.ndarray:
        """Clearings 0..1, before streams and trees take their share."""
        return grass

    def shore_kinds(self, points: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """For points (x, z) of the sea shore: how sandy it is, and how calm the water (a lagoon), 0..1. Rock otherwise."""
        return np.zeros(len(points), np.float32), np.zeros(len(points), np.float32)

    def bed(self, shore: np.ndarray, soft: np.ndarray, calm: np.ndarray) -> np.ndarray:
        """Height of the ground under water for negative distances to the shore; the kinds of shore as in `shore_kinds`."""
        d = np.maximum(0, -shore)
        rocky = -(0.42 * np.minimum(d, 18) + 0.16 * np.clip(d - 18, 0, 90) + 0.03 * np.clip(d - 108, 0, 500) + 0.006 * np.clip(d - 608, 0, 4000))
        sandy = -(0.035 * np.minimum(d, 160) + 0.012 * np.clip(d - 160, 0, 800) + 0.006 * np.clip(d - 960, 0, 4000))
        still = -(0.8 * smoothstep(0, 24, d) + 1.7 * smoothstep(10, 420, d))
        bed = rocky + (sandy - rocky) * soft
        return bed + (still - bed) * calm

    def seabed(self, g: Grid, shore: np.ndarray, soft: np.ndarray, calm: np.ndarray) -> np.ndarray:
        """The same with a say in where things lie: a shallow bay beside a deep sea. `bed` unless a place wants more."""
        return self.bed(shore, soft, calm)

    def flat_ground(self, g: Grid, shore: np.ndarray) -> np.ndarray:
        """Heights of the `flats`: plains that rise gently from the shore."""
        return self.plain(g, shore)

    def plain(self, g: Grid, shore: np.ndarray) -> np.ndarray:
        inland = np.where(shore < 5e4, shore, 0.0)
        return self.lowest + 0.4 + 2.2 * smoothstep(0, 120, inland) + 0.0016 * np.clip(inland, 0, 5000) + 0.5 * noise(g, 640, 13) * smoothstep(60, 400, shore)

    # ------------------------------------------------------------------ derived

    def grids(self, road) -> list[Grid]:
        """Near, middle, far."""
        if self.levels and self.samples:
            return [Grid(q['x0'], q['z0'], q['cell'], *self.samples) for q in self.levels]
        x0, x1, z0, z1 = road.x.min(), road.x.max(), road.z.min(), road.z.max()
        nx, nz = self.samples or _samples(x1 - x0 + 600.0, z1 - z0 + 600.0)
        cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
        corner = lambda c, n, cell: float(np.round((c - n * cell / 2) / 20.0) * 20.0)
        return [Grid(corner(cx, nx, cell), corner(cz, nz, cell), cell, nx, nz) for cell in (2.0, 6.0, 20.0)]


def _samples(width: float, height: float) -> tuple[int, int]:
    """About 1.6 million samples of 2 m in the shape of a rectangle, divisible by 32."""
    need = lambda metres: int(np.ceil(metres / 64.0)) * 32
    nx, nz = need(width), need(height)
    if nx * nz > 1_700_000:
        raise SystemExit(f'The road with 300 m around it needs {nx} x {nz} samples of 2 m; at most about 1.6 million fit. '
                         'Give the place its own `levels` and `samples`, or bend the road.')
    grow = np.sqrt(1_605_632 / (nx * nz))
    nx = max(nx, int(nx * grow // 32) * 32)
    return nx, max(nz, int(1_605_632 / nx // 32) * 32)


def load(name: str) -> Place:
    """The place of a track id (places/<id>.py) or of any Python file."""
    path = Path(name)
    if path.suffix == '.py':
        spec = importlib.util.spec_from_file_location(f'place_{path.stem}', path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    else:
        module = importlib.import_module(f'places.{name}')
    return module.Here()
