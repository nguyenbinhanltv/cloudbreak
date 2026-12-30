"""The land of the Ma Pi Leng canyon: a limestone plateau, a river 600 m below its rim, and a road scratched into the wall.

World metres, x east, z south (north is -z), heights above the river. The numbers follow docs/WORLD_MAPILENG.md.
"""
from __future__ import annotations

import numpy as np
from scipy.ndimage import map_coordinates, maximum_filter

import kit
from grids import distance_to, gauss, smooth_max, smooth_min, smoothstep, spline
from place import Place

# ------------------------------------------------------------------ the river, downstream: x, z, width of the water

RIVER = [
    (-13000, -7400, 60), (-10500, -6700, 60), (-8000, -5700, 60), (-6000, -5000, 60), (-4400, -4100, 60), (-3400, -3700, 60),
    (-2600, -3150, 60), (-2050, -2820, 60), (-1500, -2480, 60), (-1050, -2050, 55), (-620, -1820, 55), (-180, -1600, 50),
    (230, -1330, 55), (560, -1095, 65), (890, -915, 75), (1135, -720, 80), (1385, -560, 85), (1640, -440, 90), (1920, -400, 95),
    (2230, -470, 105), (2620, -430, 130), (3198, -209, 190), (3671, 4, 240), (4091, 414, 280), (4277, 946, 290), (4352, 1480, 290), (4538, 2036, 290),
    (5019, 2307, 290), (5622, 2074, 290), (6051, 1627, 280), (6534, 1478, 280), (6933, 2110, 280), (7001, 3092, 280), (7250, 3950, 280), (7950, 4650, 280),
    (9200, 5100, 280), (10800, 5300, 280), (12600, 5500, 280), (17000, 6300, 280),
]
# From (3198, -209) on the bends lie in the sight lines of the driver on the ridge (s 1380 to 1660), over the edge of the road: from 40 to 13
# degrees left of it at 2.4 to 4.6 km, back to 28, and once more. They are wide, or he would see threads.
# The tongue of land inside the great bend, low enough to look over: (x, z, height of its back).
TONGUE = [(4850, 2010, 6), (4950, 1760, 52), (5060, 1500, 105), (5170, 1240, 190), (5270, 960, 350), (5340, 660, 590), (5380, 380, 860)]
# Where the slit upstream ends, and where the canyon opens downstream of the road.
SLIT_END, OPENING = (230, -1330), (1920, -400)

# Walls of the canyon as steps (rise, run) from the edge of the water outwards, for the slit, below the road, downstream.
# start = (distance from the middle, height) where the steps begin. Cliffs hold ledges of their own, see `Walls`.
LEFT_START = ((30, 2), (42, 2), (50, 2))
LEFT_WALL = {
    #            slit         below road    downstream
    'toe':    ((8, 8),      (7, 8),       (6, 12)),
    'gorge':  ((420, 66),   (321, 66),    (150, 78)),
    'shelf':  ((20, 30),    (22, 32),     (15, 35)),
    'scree':  ((80, 105),   (84, 122),    (122, 145)),
    'middle': ((170, 36),   (204, 44),    (210, 48)),
    'bench':  ((35, 68),    (28, 72),     (25, 70)),
    'slope':  ((65, 100),   (102, 140),   (130, 170)),
    'cap':    ((110, 40),   (130, 46),    (150, 60)),
}
RIGHT_SLIT = [(30, 2), (38, 10), (92, 400), (125, 420), (235, 500), (270, 680), (340, 720)]
RIGHT_ROAD = [(42, 2), (50, 9), (112, 288), (150, 310), (230, 322)]
RIGHT_DOWN = [(52, 2), (70, 9), (240, 48), (480, 98), (760, 160), (1000, 215)]

# The wall below the road hangs on the road: metres to the left of its middle, height against it.
HUNG = [
    (1352, 1668, [(8, -1), (13, -5), (20, -40), (48, -196), (70, -212), (150, -268), (235, -322)]),
    (2130, 2790, [(8, -1), (13, -5), (20, -35), (46, -178), (72, -194), (175, -252), (310, -296)]),
]

# ------------------------------------------------------------------ lines: (x, z, height)

RIDGES = {
    # Hides the canyon from the basin.
    'north_rim': [(-1500, -1500, 930), (-1000, -1130, 960), (-560, -900, 905), (-200, -790, 870), (120, -760, 835), (360, -760, 790), (500, -735, 752)],
    # Not a metre higher in the west: the sun just clears it.
    'basin': [(-1000, -1130, 960), (-900, -600, 850), (-760, -150, 765), (-700, 250, 745), (-520, 520, 790), (-200, 420, 770), (80, 330, 745),
              (330, 160, 760), (440, 20, 820), (540, -60, 900)],
    # Low on purpose: over it the sun reaches the road at s 1435 to 1640.
    'neck': [(540, -60, 900), (545, -170, 870), (556, -262, 755), (575, -320, 712), (605, -395, 691), (622, -462, 694), (632, -530, 708)],
    'rib': [(545, -440, 690), (553, -470, 693), (551, -505, 697), (546, -545, 698), (552, -590, 700), (578, -622, 698), (606, -630, 697),
            (640, -628, 692), (656, -626, 684)],
    'trench': [(592, -478, 692), (588, -528, 696), (586, -552, 698), (588, -569, 698), (598, -581, 697), (614, -590, 695), (632, -590, 693),
               (650, -586, 690), (671, -572, 684), (682, -564, 679)],
    'first_hairpin': [(381, -525, 651), (386, -575, 655), (397, -611, 656.5), (424, -631, 658), (458, -633, 659.5), (488, -618, 661), (504, -591, 663)],
    'between_legs': [(452, -492, 656), (456, -470, 655.5), (462, -445, 657.5)],
    'head': [(540, -60, 900), (660, 60, 940), (800, 180, 1010), (960, 270, 950), (1090, 380, 840), (1170, 500, 720)],
    'head_back': [(800, 180, 1010), (740, 400, 900), (660, 580, 800), (600, 760, 735)],
    'spur_1': [(800, 180, 1010), (850, 20, 820), (880, -110, 690)],
    'spur_2': [(960, 270, 950), (1060, 130, 800), (1130, 20, 680)],
    'mom_da': [(1090, 380, 840), (1250, 280, 720), (1370, 215, 640), (1415, 187, 562)],
    'above_fields': [(600, 760, 735), (900, 770, 655), (1180, 625, 598)],
    'south': [(600, 760, 735), (640, 1200, 735), (1000, 1560, 750), (1700, 1750, 720), (2400, 1920, 640), (2900, 2250, 740), (3500, 2480, 890),
              (4200, 2700, 980), (5000, 3300, 1040), (6000, 4100, 1100)],
    'plateau': [(-600, -2900, 1050), (200, -2300, 1080), (900, -1850, 1120), (1500, -1500, 1060), (2100, -1450, 1090), (2800, -1500, 1130),
                (3500, -1250, 1160), (4300, -850, 1220), (4950, -350, 1240), (5450, 120, 1220), (6500, 450, 1260), (7300, 900, 1290), (8300, 1900, 1320)],
    'plateau_back': [(1300, -2500, 1200), (2400, -2700, 1260), (4200, -2400, 1320), (6000, -1500, 1380), (8200, -200, 1440)],
    # Fields right of the finish: 8 to 10 degrees, or the straight loses its sun.
    'field_1': [(1389, 489, 543), (1498, 657, 536), (1607, 825, 532)],
    'field_2': [(1314, 538, 558), (1423, 706, 551), (1532, 874, 546)],
    'field_3': [(1180, 625, 598), (1289, 793, 590), (1398, 961, 586)],
    # Far country, so that the plateau goes on to the horizon.
    'far_north': [(-5200, -6800, 1250), (-2200, -5600, 1330), (1500, -4700, 1380), (5000, -4400, 1420), (9000, -2200, 1480), (13500, 300, 1560)],
    'far_south': [(6000, 4100, 1100), (7600, 5900, 1220), (10000, 7000, 1320), (13500, 8200, 1450)],
    'far_south_2': [(1500, 4200, 980), (4200, 5600, 1080), (7000, 8200, 1250), (10500, 10800, 1400)],
    'far_west': [(-6500, -900, 1120), (-4600, 700, 1010), (-3800, 2700, 1000), (-2200, 4600, 980), (300, 6200, 1020), (3000, 9000, 1150)],
}
STREAMS = {
    'basin': [(-260, 130, 606), (-60, 60, 601), (120, 10, 602), (260, -60, 606), (330, -180, 612)],
    'khe_lanh': [(620, -150, 720), (690, -205, 640), (760, -220, 612), (840, -232, 590), (905, -255, 535), (980, -330, 420), (1040, -420, 300)],
    'hollow': [(672, -525, 672), (700, -480, 660), (722, -420, 650), (740, -350, 643), (752, -290, 638.5)],
    'recess': [(900, 60, 800), (960, -20, 690), (1010, -95, 595), (1050, -160, 470)],
    'field_gully': [(1090, 440, 650), (1240, 385, 592), (1385, 360, 542), (1500, 330, 500), (1640, 250, 440), (1790, 130, 360), (1900, -30, 240), (1950, -160, 150)],
    'shelf': [(1560, 150, 480), (1640, 20, 430), (1700, -120, 370)],
    'basin_floor': [(-330, -60, 622), (-370, 110, 624), (-330, 260, 630)],
    # The window of the sun: broad, and it lies in the direction of the light.
    'south_valley': [(900, 1230, 640), (1400, 1270, 540), (1900, 1120, 400), (2400, 930, 280), (2900, 760, 185), (3450, 620, 95), (3950, 540, 25)],
    'plateau_drain': [(3200, -2000, 980), (3900, -1700, 960), (4500, -1500, 950)],
}

# ------------------------------------------------------------------ towers: middle, radius at the foot, foot, top, degrees, teeth, seed
# The first six wear shells of modelled rock (public/models/rocks/karst_heroes.glb): here they are 8 % and 3 m thinner and 10 m lower.

TOWERS = [
    ('tru_cong', (590, -702), 63, 685, 795, 80, 0, 3),
    ('needle_1', (632, -528), 19, None, 719, 74, 0, 4), ('needle_2', (642, -470), 12.6, None, 701, 74, 0, 5), ('needle_3', (612, -398), 10.8, None, 694, 74, 0, 6),
    ('ngon_but', (1165, -108), 37.5, 430, 630, 80, 0, 7),
    ('rang_ngua', (1080, -325), 38, 400, 550, 78, 0, 8),
    ('head_1', (800, 180), 95, 850, 1055, 76, 2, 9), ('head_2', (650, 50), 70, 850, 985, 76, 1, 10), ('head_3', (955, 265), 70, 820, 1000, 76, 2, 11),
    ('row_1', (700, -1330), 100, 740, 1130, 80, 2, 12), ('row_2', (1010, -1240), 80, 760, 1060, 80, 1, 13), ('row_3', (1330, -1120), 100, 780, 1150, 80, 3, 14),
    ('row_4', (1700, -1010), 90, 740, 1040, 80, 1, 15), ('row_5', (2050, -1100), 110, 760, 1190, 80, 2, 16), ('row_6', (2500, -1190), 110, 780, 1120, 80, 2, 17),
    ('on_1', (3010, -1210), 120, 820, 1210, 78, 2, 18), ('on_2', (3720, -900), 130, 850, 1270, 78, 1, 19), ('on_3', (4480, -500), 150, 880, 1330, 78, 3, 20),
    ('on_4', (5030, 20), 140, 880, 1290, 78, 1, 21), ('on_5', (5390, 560), 150, 860, 1320, 78, 2, 22), ('on_6', (6420, 620), 150, 880, 1350, 78, 2, 23),
]
HUMMOCKS = [((212, -208), 40, 614, 641), ((364, -452), 40, 636, 663)]

# ------------------------------------------------------------------ what farmers made: road coordinates, d positive to the right

# Fields: crop, side, from, to, nearest and farthest metres from the middle of the road.
FIELDS = [
    ('maize', 'right', -134, 62, 15, 66), ('buckwheat', 'right', 70, 232, 15, 58),
    ('buckwheat', 'right', 1448, 1532, 14, 34),
    ('buckwheat', 'right', 3062, 3180, 14, 86), ('maize', 'right', 3180, 3300, 14, 88), ('buckwheat', 'right', 3300, 3424, 14, 88),
    ('buckwheat', 'left', 3078, 3172, 10, 50), ('maize', 'left', 3172, 3530, 10, 76),
]
# Height of one terrace; the ground shader draws its stones from the same number.
TERRACE = 1.4
# Yards of the houses: station, d, half length along the road and half depth, height against the road at that station.
YARDS = [(s, d, 9.5, 7.5, 4.0) for s, d in ((-105, -24), (-62, -27), (-18, -24), (34, -26), (84, -23), (140, -28))]
YARDS += [(s, d, 9.0, 7.0, 13.0) for s, d in ((-84, -52), (-34, -56), (20, -54), (74, -57), (122, -60))]
YARDS += [(s, d, 9.0, 7.0, -5.0) for s, d in ((-118, 24), (-50, 27), (26, 25), (96, 28))]
YARDS += [(3236, 27, 9.0, 7.0, 1.0), (3282, 34, 9.0, 7.0, 2.2), (3334, 28, 9.0, 7.0, 1.0), (3386, 36, 9.0, 7.0, 2.4), (3262, 66, 9.0, 7.0, 6.0), (3352, 70, 9.0, 7.0, 6.4)]
# Level places away from the road: middle, half sizes, height, turn (degrees, compass bearing of the long side).
LEVELS = [
    ((901, -341), (10.5, 6.5), 647.9, 171.0),
    ((1530, -880), (62, 24), 660.0, 118.0), ((2480, -920), (62, 24), 512.0, 95.0), ((3080, -900), (62, 24), 650.0, 125.0),
]

# The sun of the place, degrees.
SUN = (247.0, 17.0)

# Direction in which the canyon runs, and that of the dip of the beds (degrees, towards the south-east).
TREND = np.radians(32.7)
DIP = np.tan(np.radians(12.0))


def lattice(X, Z, along: float, across: float, seed: int, turn: float = TREND) -> np.ndarray:
    """Smooth field with zero mean and unit deviation whose bumps are `along` metres long in the direction of the canyon and
    `across` metres at right angles to it. The same on every grid."""
    rng = np.random.default_rng(7000 + seed)
    a = rng.standard_normal((256, 256)).astype(np.float32)
    u, w = X * np.cos(turn) + Z * np.sin(turn), Z * np.cos(turn) - X * np.sin(turn)
    return map_coordinates(a, [w / across, u / along], order=3, prefilter=False, mode='grid-wrap').astype(np.float32) / 0.479


def ridged(n: np.ndarray, width: float = 1.0) -> np.ndarray:
    """1 along the lines where a field changes its sign, falling to 0 beside them: ravines between buttresses."""
    return np.clip(1 - np.abs(n) / width, 0, 1)


def stairs(phase: np.ndarray, tread: float, flat: float) -> np.ndarray:
    """How far a staircase with steps of height 1 lies above a straight slope. `tread` = share of the height that is ledge,
    `flat` = slope of the ledges against the slope of the whole."""
    f = phase - np.floor(phase)
    cliff = (1 - flat * tread) / (1 - tread)
    return np.where(f < tread, flat * f, flat * tread + cliff * (f - tread)) - f


class Rock:
    """Fields that belong to the rock itself: the same for walls, spurs and peaks."""

    def __init__(self, land: kit.Land, seed: int = 0):
        self.g, self.X, self.Z, self.seed = land.g, land.X, land.Z, seed
        self.along = land.X * np.cos(TREND) + land.Z * np.sin(TREND)

    def field(self, along: float, across: float, seed: int) -> np.ndarray:
        if along < 2.2 * self.g.cell:
            return np.zeros(self.X.shape, np.float32)
        return lattice(self.X, self.Z, along, across, self.seed + seed)

    def notches(self, along: float, across: float, width: float, depth: float, throw: float, seed: int) -> np.ndarray:
        """Chimneys and couloirs that run straight down a wall, as metres by which it stands back there: `width` from the
        rim of one to its bottom. Neighbouring buttresses stand `throw` metres before or behind one another, so that each
        casts its shadow on the next."""
        if width < 1.5 * self.g.cell:
            return np.zeros(self.X.shape, np.float32)
        n = self.field(along, across, seed)
        gz, gx = np.gradient(n, self.g.cell)
        off = np.abs(n) / np.maximum(np.hypot(gx, gz), 0.35 / along)
        some = 0.55 + 0.45 * np.clip(self.field(2.7 * along, 2 * across, seed + 40), -1, 1)
        return depth * some * np.clip(1 - off / width, 0, 1) ** 1.2 + throw * np.sign(n) * smoothstep(0, 0.6 * width, off)

    def folds(self) -> np.ndarray:
        """How far a wall stands back, in metres: couloirs, buttresses, pillars, flutes."""
        return (self.notches(300, 1500, 62, 110, 40, 2) + self.notches(118, 560, 26, 38, 15, 3) + self.notches(47, 240, 11, 13, 4, 4)
                + self.notches(19, 100, 4.5, 4, 1.2, 5) + 20 * np.clip(self.field(170, 640, 6), -2, 2))

    def ravine(self, along: float, across: float, seed: int) -> np.ndarray:
        """Metres to the nearest ravine of a family that runs straight down the wall."""
        n = self.field(along, across, seed)
        gz, gx = np.gradient(n, self.g.cell)
        return np.minimum(np.abs(n) / np.maximum(np.hypot(gx, gz), 1e-6), along)

    def beds(self, h: np.ndarray, thick: float, tread: float, flat: float, seed: int) -> np.ndarray:
        """What must be added to a slope to break it into cliffs and ledges `thick` metres high. The beds dip to the
        south-east, differ in thickness, and their edges run in and out."""
        phase = (h + DIP * self.along + thick * (0.8 * self.field(620, 620, seed) + 0.26 * self.field(120, 120, seed + 1) + 0.09 * self.field(31, 31, seed + 2))) / thick
        phase = phase + 0.34 * np.sin(2 * np.pi * phase / 2.7 + seed)
        return thick * stairs(phase, tread, flat)


class Here(Place):
    samples = (1312, 1216)
    levels = [dict(x0=-420.0, z0=-1404.0, cell=2.0), dict(x0=-2400.0, z0=-3600.0, cell=6.0), dict(x0=-10900.0, z0=-12100.0, cell=20.0)]
    outside = 1050.0
    # Rough rock hides steps of this size, and the files stay under 6 MB.
    height_step = (0.05, 0.15, 0.5)
    # `coarser` in src/tracks/mapileng/terrain.ts is 1.6: even the best machines ask for 3.2 pixels.
    finest = 3.4
    ridges, streams = RIDGES, STREAMS
    rivers = [dict(line=[(x, z) for x, z, _ in RIVER], width=[w for *_, w in RIVER])]
    wander, wild = 0.6, (90.0, 70.0)
    lowest = 6.0

    soil = dict(hold=37.0, vary=(3.0, 2.5), least=30.0, most=45.0, bands=16.0)
    crests, rills, vines = 0.2, 0.55, 0.0
    slips = (0, 0, 0)
    walls = True
    canopy = (1.0, 1.0)
    rock_slope = (44.0, 53.0)
    grass_line = (3000.0, 4000.0)
    views = []
    cuts = [('left', 1240, 1346, 78), ('right', 1876, 2960, 76)]
    drops = [('left', 1366, 1890, 80), ('left', 2130, 2890, 79), ('right', 1130, 1180, 50)]
    fills = 30.0
    slump = 1.2
    extra_masks = ('buckwheat', 'maize')
    # The two flights of the intro.
    eyes = [((640, 835, -1060), (960, 770, -800)), ((-215, 662, 150), (-69, 614, 32))]
    tails = (90.0, 160.0)

    # ------------------------------------------------------------------ shape

    def design(self, land: kit.Land) -> None:
        self.canyon(land)
        for start, end, profile in HUNG:
            land.section(land.road_line(start, end), left=profile, mode='cut', blend=60, ends=45, quiet=12, ribs=7, seed=410)
        for name, at, r, foot, top, steep, teeth, seed in TOWERS:
            tower(land, at, r, foot, top, steep, teeth, seed)
        for at, r, foot, top in HUMMOCKS:
            tower(land, at, r, foot, top, 62, 1, int(at[0]))
        self.fin(land)
        self.karst(land)
        if land.eroded:
            self.bedded(land)
        else:
            self.crags_of_the_head(land)
        self.let_the_sun_in(land)
        if land.eroded and land.g.cell > 5:
            # A cliff between two samples would show them as teeth along its rim.
            gz, gx = np.gradient(land.h, land.g.cell)
            sharp = gauss(smoothstep(0.7, 1.4, np.hypot(gx, gz)).astype(np.float32), 1.0)
            land.h = land.h + (gauss(land.h, 0.85) - land.h) * sharp * (land.h > 1)

    def sculpt(self, land: kit.Land) -> None:
        self._road = land.road
        super().sculpt(land)

    def fin(self, land: kit.Land) -> None:
        """The blade of rock left of the notch: what the road builders left standing."""
        if land.g.cell > 7:
            return
        dist, k, d = land.road.distance(land.g, 60.0)
        near = dist < 60
        s, y = land.road.s[np.clip(k, 0, len(land.road.s) - 1)], land.road.y[np.clip(k, 0, len(land.road.s) - 1)]
        torn = 1.6 * land.noise(17, 640) + 1.0 * land.noise(7, 641)
        shape = np.interp(-d + 0.5 * torn, [6.0, 8.5, 15, 19, 23, 34], [5.5, 7.4, 8.6, 6.0, -8.0, -70.0]) + 0.5 * torn
        ends = 2.6 * np.maximum(np.maximum(2379 - s, s - 2441), 0)
        here = near & (d < 0) & (s > 2362) & (s < 2458)
        fin = np.where(here, y + shape - ends, -1e4)
        raised = fin > land.h
        land.h = np.maximum(land.h, fin).astype(np.float32)
        land.stand(raised)

    def crags_of_the_head(self, land: kit.Land) -> None:
        """The mountain above the road is rock throughout: it does not slide down to the slope of soil."""
        X, Z = land.X, land.Z
        here = (1 - smoothstep(420, 640, np.hypot((X - 900) / 1.5, Z - 90))) + (1 - smoothstep(200, 330, np.hypot((X + 100) / 4.5, Z + 960)))
        land.stand(here > 0.4)

    def bedded(self, land: kit.Land) -> None:
        """Breaks every steep slope into cliffs and ledges: this is limestone."""
        g, rock = land.g, Rock(land, 500)
        smooth = gauss(land.h, 28.0 / g.cell)
        gz, gx = np.gradient(smooth, g.cell)
        tilt = np.hypot(gx, gz)
        steep = smoothstep(0.62, 0.95, tilt) * (1 - smoothstep(2.4, 3.6, tilt))
        # Not everywhere alike: whole flanks stay under grass.
        some = np.clip(0.72 + 0.4 * rock.field(480, 480, 1), 0.15, 1.0) * smoothstep(8, 40, land.h)
        apart = np.minimum(np.abs(land.road.distance(g, 60.0)[0]), 60.0) if g.cell < 10 else 60.0
        away = smoothstep(13, 30, apart)
        h = land.h + rock.beds(land.h, 78.0, 0.64, 0.42, 10) * steep * some * away
        if g.cell < 5:
            gz, gx = np.gradient(gauss(h, 3.0), g.cell)
            tilt = np.hypot(gx, gz)
            h = h + rock.beds(h, 19.0, 0.55, 0.5, 20) * smoothstep(0.7, 1.2, tilt) * (1 - smoothstep(2.6, 4.0, tilt)) * 0.8 * some * smoothstep(9, 18, apart)
            # The slope that fills the right half of the picture at the reveal is gentler than a wall, and rock all the same.
            here = (1 - smoothstep(0.7, 1.0, np.hypot((land.X - 650) / 230, (land.Z + 330) / 200))) * smoothstep(26, 42, apart)
            gz, gx = np.gradient(gauss(h, 14.0 / g.cell), g.cell)
            tilt = np.hypot(gx, gz)
            some = np.clip(0.65 + 0.6 * rock.field(90, 90, 31), 0, 1)
            h = h + rock.beds(h, 11.0, 0.78, 0.25, 30) * here * some * smoothstep(0.16, 0.34, tilt) * (1 - smoothstep(1.3, 2.0, tilt))
        changed = np.abs(h - land.h) > 0.3
        land.h = h.astype(np.float32)
        land.stand(changed)

    def canyon(self, land: kit.Land) -> None:
        line = [(x, z, w) for x, z, w in RIVER]
        d, along, length, _ = land.from_line([(x, z, 0.0) for x, z, _ in RIVER], 1700.0)
        near = np.isfinite(d)
        q = np.where(near, np.abs(d), 1e4)
        middle = spline(line, 3.0)
        walk = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(middle[:, :2], axis=0).T))])
        station = lambda p: walk[np.hypot(middle[:, 0] - p[0], middle[:, 1] - p[1]).argmin()]
        slit, opening = station(SLIT_END), station(OPENING)
        along = land._calm(np.where(near, along, 0.0).astype(np.float32), d)
        # Shares of the three kinds of canyon.
        b, c = smoothstep(slit - 160, slit + 200, along), smoothstep(opening - 120, opening + 700, along)
        mix = lambda v: v[0] + (v[1] - v[0]) * b + (v[2] - v[1]) * c
        old = land.h.copy()
        # What a wide reach needs more than the profiles have between the middle and the foot of the walls.
        wider = np.maximum(0.47 * np.interp(along, walk, middle[:, 2]) - 48, 0).astype(np.float32)

        # ---- the wall across the river
        w = Rock(land)
        left = near & (d < 0)
        folds = w.folds()
        at, y = mix([p[0] for p in LEFT_START]), mix([p[1] for p in LEFT_START])
        at = np.maximum(at, wider + 48)
        shore = at
        v = np.where(q < at, y - 4.0, y).astype(np.float32)
        # The wall comes forward in broad bastions, more at the rim than at the water.
        bastion = 46 * np.clip(w.field(620, 2200, 11), -1.5, 1.5)
        back = np.zeros_like(v)
        for n, (name, steps) in enumerate(LEFT_WALL.items()):
            rise, run = mix([s[0] for s in steps]), mix([s[1] for s in steps])
            cliff = name in ('gorge', 'middle', 'cap')
            level = dict(toe=0.0, gorge=0.72, shelf=0.74, scree=0.8, middle=0.95, bench=1.0, slope=1.0, cap=1.15)[name]
            back = np.maximum(back, (folds + 60 + bastion) * level)
            if cliff:
                rise = rise * (1 + (0.20 if name == 'gorge' else 0.36) * np.clip(w.field(640, 1700, 20 + n), -1.4, 1.4))
                # Ledges in the cliff: they slant with the beds, come out of its foot and run out at its rim, widen and pinch out.
                bed = {'gorge': 66.0, 'middle': 54.0, 'cap': 47.0}[name]
                phase = (DIP * w.along + bed * 0.7 * w.field(900, 2600, 30 + n)) / bed
                first, before = bed * (1 - (phase - np.floor(phase))), 0.0
                number = np.floor(phase)
                for k in range(int(np.ceil(1.5 * max(s[0] for s in steps) / bed)) + 1):
                    height = np.minimum(first + k * bed, rise)
                    v, at = step(v, q - back, at, height - before, (height - before) * run / rise * 0.86)
                    # Every bed keeps its own ledge along the whole canyon.
                    own = np.sin(2.4 * (k - number)) + 0.8 * w.field(230, 900, 50 + n)
                    wide = np.clip(6.0 + 7.0 * own, 0.6, 20.0) * smoothstep(4, 16, rise - height)
                    v, at = step(v, q - back, at, 0.62 * wide, wide)
                    before = height
            else:
                # Screes and benches run out where a buttress comes forward, and spread between them.
                stretch = np.clip(1 + 0.5 * w.field(420, 1300, 40 + n), 0.3, 2.0)
                v, at = step(v, q - back, at, rise * np.clip(stretch, 0.55, 1.5), run * stretch)
        v = v + (13.0 * w.field(130, 260, 60) + 26.0 * w.field(420, 420, 63)) * smoothstep(500, 800, v)
        fade = 1 - smoothstep(0, 320, q - back - at)
        v = old + (v - old) * fade
        # Side ravines cut it from the plateau down to the water: between them stand triangular spurs, one behind the other.
        for wave, across, lift, side, seed in ((980, 5200, (0, 210), 1.55, 61), (430, 2600, (150, 330), 1.9, 62)):
            aside = w.ravine(wave, across, seed)
            hang = lift[0] + lift[1] * np.clip(0.5 + 0.5 * w.field(1.6 * wave, 6000, seed + 10), 0, 1)
            climb = q - shore - 6
            floor = 3 + 0.92 * climb + 0.00012 * np.maximum(climb, 0) ** 2 + hang * smoothstep(0, 220, climb)
            wall = np.maximum(aside - 7, 0) * (side + 0.35 * w.field(110, 110, seed + 5)) + 0.6 * folds
            cut = floor + wall
            v = np.where(climb > 0, smooth_min(v, cut, 9.0), v)
        # Inside the great bend the plateau comes down to the water on one long back.
        off, on, full, back = land.from_line(TONGUE, 900.0)
        low = np.isfinite(off)
        crest = np.where(low, back, 0) - (0.16 + 0.00055 * np.where(low, np.abs(off), 0)) * np.where(low, np.abs(off), 0) + 9 * w.field(150, 260, 70) + 5 * w.field(60, 90, 71)
        crest = np.maximum(crest, np.minimum(3 + 0.5 * np.maximum(q - shore, 0), 26))
        inside = low & left
        lower = np.where(inside, smooth_min(v, crest + 1200 * smoothstep(480, 900, np.where(low, np.abs(off), 900)), 12.0), v)
        v = np.where(climb > 0, lower, v)
        new = np.where(left, v, old)
        if land.eroded:
            new = old + (new - old) * self.crisp(land, new)
        land.h = new.astype(np.float32)

        # ---- the side of the road
        w = Rock(land, 100)
        right = near & (d >= 0)
        fold = np.maximum(w.folds() + 30, 0)
        profile = lambda points, back: np.interp(q - back, *np.array(points, float).T)
        rough = 0.0 if land.g.cell > 10 else 1.0
        slit_wall = profile(RIGHT_SLIT + [(420, 760)], np.minimum(fold, 90) * smoothstep(38, 230, q)) + 20 * w.field(520, 1500, 11) * smoothstep(200, 330, q)
        gorge = profile(RIGHT_ROAD, 0.4 * np.minimum(fold, 80) * smoothstep(50, 90, q))
        down = np.interp(q - wider, *np.array(RIGHT_DOWN, float).T) + rough * 2.0 * w.field(60, 120, 7) + 9.0 * w.field(260, 340, 8) * smoothstep(110, 420, q - wider)
        sw = np.where(right, land.h, 0.0)
        a1 = (1 - b) * (1 - smoothstep(340, 480, q))
        a2 = 1 - smoothstep(230, 290, q)
        # It gives way to the hills behind it bit by bit, and further down the river, where the light needs no window, soon.
        a3 = c * np.where(q <= 480, 1.0, smoothstep(opening + 200, opening + 800, along)) * (1 - smoothstep(620, 1300, q - wider + 140 * w.field(420, 420, 12) * smoothstep(300, 600, q)))
        a3 = a3 * (1 - smoothstep(station((4352, 1480)) - 100, station((4538, 2036)) + 150, along) * smoothstep(150, 330, q))
        h = sw + (slit_wall - sw) * a1
        h = h + (np.minimum(gorge, h) - h) * a2 * b * (1 - c)
        # Close to the opening the gentle valley side only lowers the land; further down it is the land.
        full = smoothstep(opening + 100, opening + 700, along)
        h = h + (np.where(full > 0.5, down, np.minimum(down, h)) - h) * a3
        if land.eroded:
            h = sw + (h - sw) * self.crisp(land, np.where(right, h, land.h))
        land.h = np.where(right, h, land.h).astype(np.float32)
        land.stand(near & (q < 1300) & (left | (q < 420) | (along < opening)))

    @staticmethod
    def crisp(land: kit.Land, h: np.ndarray) -> np.ndarray:
        """1 on and close to the steep parts of a shape: only these are drawn again after the rivers, the rest keeps their work."""
        g = land.g
        gz, gx = np.gradient(gauss(h, max(0.6, 5.0 / g.cell)), g.cell)
        steep = smoothstep(0.85, 1.35, np.hypot(gx, gz)).astype(np.float32)
        size = max(3, 2 * int(round(12.0 / g.cell)) + 1)
        return np.clip(gauss(maximum_filter(steep, size), 8.0 / g.cell), 0, 1)

    def karst(self, land: kit.Land) -> None:
        """Peaks with shared feet all over the plateaus: a skyline of blunt pyramids, each row paler than the one before."""
        if land.g.cell < 5:
            return
        for p in self.peaks():
            if land.g.contains(p['at'][0], p['at'][1], -300):
                tower(land, p['at'], p['r'], None, p['top'], p['steep'], p['teeth'], p['seed'], share=True)

    _peaks: list | None = None

    def peaks(self) -> list[dict]:
        if Here._peaks is not None:
            return Here._peaks
        rng = np.random.default_rng(23)
        river = spline([(x, z, 0) for x, z, _ in RIVER], 20.0)
        taken = np.array([t[1] for t in TOWERS if t[0].startswith(('row', 'on'))], float)
        ground = np.vstack([spline(v, 40.0) for k, v in RIDGES.items() if k.startswith(('plateau', 'far', 'south', 'north_rim', 'basin'))])
        out = []
        # Broad mountains first, smaller teeth between them near the canyon.
        for spacing, radius, height, reach in ((1050.0, (240, 440), (90, 330), 1e9), (400.0, (90, 200), (70, 300), 3600.0)):
            for j, z in enumerate(np.arange(-11800, 12000, spacing * 0.87)):
                for x in np.arange(-10600, 15000, spacing) + (j % 2) * spacing / 2:
                    px, pz = x + rng.uniform(-0.42, 0.42) * spacing, z + rng.uniform(-0.42, 0.42) * spacing
                    size, high, steep, teeth, seed = rng.random(), rng.random(), rng.uniform(52, 68), int(rng.integers(0, 4)), int(rng.integers(1, 9999))
                    k = np.hypot(river[:, 0] - px, river[:, 1] - pz).argmin()
                    off = np.hypot(river[k, 0] - px, river[k, 1] - pz)
                    m = min(k + 1, len(river) - 1)
                    north = (river[m, 0] - river[m - 1, 0]) * (pz - river[k, 1]) - (river[m, 1] - river[m - 1, 1]) * (px - river[k, 0]) < 0
                    r = radius[0] + (radius[1] - radius[0]) * size
                    # On the northern plateau they begin behind the rim, in the south only beyond the valley of the light.
                    if north and off < (640 + 0.7 * r if spacing < 600 else 900 + r) or not north and (off < 1500 or np.hypot(px - 700, pz) < 2300 or (-2500 < px < 5200 and -1400 < pz < 2300)):
                        continue
                    if off > reach or np.hypot(taken[:, 0] - px, taken[:, 1] - pz).min() < 160 + r:
                        continue
                    q = np.hypot(ground[:, 0] - px, ground[:, 1] - pz)
                    w = np.exp(-(q / 900.0) ** 2) + 1e-9
                    base = float((ground[:, 2] * w).sum() / w.sum())
                    out.append(dict(at=(px, pz), r=r, top=base + height[0] + (height[1] - height[0]) * high ** 1.5 * (0.6 + 0.4 * size), steep=steep, teeth=teeth, seed=seed))
        Here._peaks = out
        return out

    def let_the_sun_in(self, land: kit.Land) -> None:
        """Keeps the lines free on which the light comes down to the road and to the one lit bend of the river."""
        g = land.g
        az, up = np.radians(SUN[0]), np.tan(np.radians(SUN[1] - 0.45)) - 0.003
        ux, uz = np.sin(az), -np.cos(az)
        # Towards the sun, and across.
        U, V = land.X * ux + land.Z * uz, land.X * -uz + land.Z * ux
        r = land.road
        sets = [[(*r.at(s, d), 13.0) for s in range(a, min(a + 32, b) + 1, 8) for d in (-5, 5)] for a0, b in ((-140, 240), (1436, 1640), (3135, 3540)) for a in range(a0, b, 32)]
        lit = spline([(3450, -90, 0), (3671, 4, 0), (4091, 414, 0), (4277, 946, 0)], 20.0)
        sets.append([(x, 2.0, z, 25.0) for x, z, _ in lit])
        ceiling = np.full(g.shape, 1e4, np.float32)
        for spots in sets:
            p = np.array(spots)
            u, v = p[:, 0] * ux + p[:, 2] * uz, p[:, 0] * -uz + p[:, 2] * ux
            key = p[:, 1] - up * u
            bins = np.arange(v.min() - 4, v.max() + 5, 4.0)
            low = np.array([min(key[np.abs(v - m) < 7], default=np.nan) for m in bins])
            ok = np.isfinite(low)
            beyond = np.maximum(np.maximum(v.min() - V, V - v.max()), 0)
            line = np.interp(V, bins[ok], low[ok]) + up * U + 1.4 * beyond
            ceiling = np.where((U > u.max() + p[0, 3]) & (beyond < 260), np.minimum(ceiling, line), ceiling)
        low = ceiling < 9e3
        over = np.where(low, land.h - ceiling, 0)
        land.h = np.where(low, smooth_min(land.h, ceiling, 5.0), land.h).astype(np.float32)
        if over.max() > 1:
            j, i = np.unravel_index(over.argmax(), over.shape)
            print(f'    sun: {(over > 1).sum()} cells of {g.cell:.0f} m lowered, most {over.max():.0f} m at ({g.x[i]:.0f}, {g.z[j]:.0f})')

    # ------------------------------------------------------------------ what people made

    def by_road(self, g, reach: float = 125.0):
        """Station, metres to the right, height of the road there; where it is nearer than `reach`."""
        dist, k, d = self._road.distance(g, reach)
        k = np.clip(k, 0, len(self._road.s) - 1)
        return dist < reach - 1, self._road.s[k], d, self._road.y[k]

    @staticmethod
    def field_shares(near, s, d, ragged) -> dict:
        """0..1 where each crop grows."""
        out = {'buckwheat': 0.0, 'maize': 0.0}
        for crop, side, a, b, d0, d1 in FIELDS:
            q = d if side == 'right' else -d
            w = smoothstep(a - 1.5, a + 1.5, s) * (1 - smoothstep(b - 1.5, b + 1.5, s)) * smoothstep(d0 - 1, d0 + 1.5, q) * (1 - smoothstep(d1 - 6, d1 + 2, q + 3.5 * ragged))
            out[crop] = np.maximum(out[crop], np.where(near, w, 0.0))
        return out

    def build(self, g, h: np.ndarray) -> np.ndarray:
        if g.cell > 7 or not hasattr(self, '_road'):
            return h
        X, Z = g.mesh()
        uneven = kit.rough(g)
        h = h.astype(np.float32)
        if g.cell < 3:
            near, s, d, y = self.by_road(g)
            # Terraces follow the slope: level beds, stone walls of 1.4 m between them.
            shares = self.field_shares(near, s, d, uneven)
            field = np.maximum(shares['buckwheat'], shares['maize'])
            base = gauss(h, 7.0 / g.cell)
            gz, gx = np.gradient(base, g.cell)
            bed = np.clip(TERRACE / np.maximum(np.hypot(gx, gz), 0.02), 3.0, 60.0)
            phase = base / TERRACE
            f = phase - np.floor(phase)
            riser = np.clip(2.4 / bed, 0.12, 0.7)
            stepped = TERRACE * (np.floor(phase) + 0.10 * f + 0.90 * smoothstep(1 - riser, 1.0, f))
            h = h + (stepped - h) * np.clip(field * 1.6, 0, 1)
            for s0, d0, half_s, half_d, up in YARDS:
                x, y0, z = self._road.at(s0, d0)
                k = self._road.index(s0)
                turn = self._road.heading[k]
                h = level_ground(h, X, Z, (x, z), (half_s, half_d), y0 + up, np.sin(-turn), -np.cos(-turn), uneven, 1.5)
            # The thread of water from the gully over the road has a bed.
            line = spline([(x, z, 0.0) for x, z, _ in STREAMS['khe_lanh']], 2.0)
            q, _ = distance_to(line, X, Z, 9.0)
            h = h - np.where(np.isfinite(q), 0.9 * (1 - smoothstep(1.0, 4.2, np.minimum(q, 9.0))), 0.0).astype(np.float32)
        for at, half, y0, bearing in LEVELS:
            if not g.contains(at[0], at[1], 60.0):
                continue
            a = np.radians(bearing)
            here = (np.abs(X - at[0]) < half[0]) & (np.abs(Z - at[1]) < half[1])
            soft = half[0] > 30
            h = level_ground(h, X, Z, at, half, float(np.median(h[here])) if soft else y0, np.sin(a), -np.cos(a), uneven, 1.1 if soft else 1.3, 0.06 if soft else 0.0)
        return h

    # ------------------------------------------------------------------ cover

    def paint(self, ground, masks: dict) -> None:
        g, deg = ground.g, ground.deg
        X, Z = g.mesh()
        # Limestone breaks through the grass in crowds of low blades, most of it on noses.
        knots = smoothstep(0.55, 1.5, 0.75 * ground.n9 + 0.7 * ground.n30 + 5.0 * ground.crest_small) * smoothstep(20, 34, deg)
        rock = np.maximum(masks['rock'], 0.85 * knots)
        # Rubble under the walls: slopes at the angle at which stones come to rest, with rock above them.
        above = gauss(smoothstep(50, 58, deg).astype(np.float32), 36.0 / g.cell)
        scree = smoothstep(0.08, 0.26, above) * smoothstep(23, 29, deg) * (1 - smoothstep(41, 47, deg)) * smoothstep(-0.5, 0.5, ground.n30 + 0.5 * ground.n90 - 9 * ground.crest_small)
        scree = np.maximum(scree, 0.7 * smoothstep(0.35, 0.8, ground.flow) * smoothstep(14, 24, deg))
        scree = scree * (1 - rock)
        # Straw-coloured grass wherever soil holds, scrub in hollows, at the feet of the walls and on the shaded side.
        damp = smoothstep(0.15, 0.7, ground.flow) + smoothstep(0.02, 0.12, -ground.crest) * smoothstep(-0.8, 0.8, ground.n30)
        scrub = np.clip(0.8 * damp + smoothstep(0.7, 1.6, ground.n90 + 0.6 * ground.n30), 0, 1)
        soil = 0.55 * smoothstep(1.5, 2.2, ground.n30 + 0.5 * ground.n9) * (1 - rock) * (1 - scree)
        zero = np.zeros(g.shape, np.float32)
        buckwheat, maize = zero, zero
        if g.cell < 3:
            road, k, d, _ = ground.beside(125.0)
            uneven = kit.rough(g)
            s = ground.road.s[k]
            shares = self.field_shares(road < 124, s, d, uneven)
            buckwheat, maize = shares['buckwheat'].astype(np.float32), shares['maize'].astype(np.float32)
            field = np.maximum(buckwheat, maize)
            yard = zero.copy()
            for s0, d0, half_s, half_d, _ in YARDS:
                x, _, z = ground.road.at(s0, d0)
                yard = np.maximum(yard, 1 - smoothstep(8.0, 11.5, np.hypot(X - x, Z - z) + uneven))
            way = spline([(1560, 150, 0), (1600, 96, 0), (1590, 60, 0), (1640, 20, 0), (1652, -30, 0), (1690, -70, 0), (1700, -120, 0), (1672, -180, 0), (1700, -240, 0), (1676, -300, 0), (1690, -372, 0)], 2.0)
            q, _ = distance_to(way, X, Z, 9.0)
            path = np.where(np.isfinite(q), 1 - smoothstep(1.0, 3.6, np.minimum(q, 9.0)), 0.0)
            use = np.clip(np.maximum(np.maximum(field, 0.9 * yard), 0.8 * path), 0, 1)
            rock, scree, scrub = rock * (1 - use), scree * (1 - use), scrub * (1 - use)
            soil = np.maximum(soil * (1 - use), use)
        # One light patch of field beside every hamlet across the river.
        for at, half, _, bearing in LEVELS[1:]:
            q = np.hypot(X - at[0], Z - at[1])
            w = (1 - smoothstep(26, 40, q + 6 * ground.n30)) * (deg < 30)
            soil, rock, scree = np.maximum(soil, 0.8 * w), rock * (1 - w), scree * (1 - w)
        masks['rock'], masks['sand'], masks['soil'] = rock, scree, soil
        bare = np.clip(rock + scree + soil, 0, 1)
        masks['grass'] = np.clip(1 - 0.85 * scrub, 0, 1) * (1 - bare)
        masks['buckwheat'], masks['maize'] = buckwheat, maize


def level_ground(h, X, Z, at, half, y: float, ux: float, uz: float, uneven, bank: float, lift: float = 0.0) -> np.ndarray:
    """A level place with its long side along (ux, uz), cut into the slope above it and banked up below it."""
    px, pz = X - at[0], Z - at[1]
    far = np.maximum(np.abs(px * ux + pz * uz) - half[0], 0), np.maximum(np.abs(px * -uz + pz * ux) - half[1], 0)
    q = np.maximum(np.hypot(*far) - 0.35 * np.clip(uneven, -1, 2), 0)
    here = q < 70
    up = y + lift * np.hypot(px, pz) + bank * q
    down = y - bank * q
    out = np.where(here, smooth_min(h, up, 0.05 + np.minimum(1.5, 0.3 * q)), h)
    return np.where(here, smooth_max(out, down, 0.05 + np.minimum(1.5, 0.3 * q)), out).astype(np.float32)


def step(v, q, at, rise, run):
    """Adds one straight piece of a profile: `rise` metres over `run` metres, starting `at` metres from the river."""
    run = np.maximum(run, 0.5)
    return (v + rise * np.clip((q - at) / run, 0, 1)).astype(np.float32), at + run


def tower(land: kit.Land, at, r: float, foot: float | None, top: float, steep: float, teeth: int, seed: int, share: bool = False) -> None:
    """A karst peak: a blunt pyramid of three to six faces, broken into cliffs and ledges, with smaller teeth on its shoulders.
    `share` lets its foot run into the country around it instead of standing on scree."""
    g = land.g
    rng = np.random.default_rng(100 + seed)
    reach = 1.9 * r + 3 * g.cell
    i0, i1 = int(max(0, (at[0] - reach - g.x0) // g.cell)), int(min(g.nx, (at[0] + reach - g.x0) // g.cell + 2))
    j0, j1 = int(max(0, (at[1] - reach - g.z0) // g.cell)), int(min(g.nz, (at[1] + reach - g.z0) // g.cell + 2))
    if i1 - i0 < 2 or j1 - j0 < 2:
        return
    here = (slice(j0, j1), slice(i0, i1))
    X, Z, h = land.X[here], land.Z[here], land.h[here]
    q0 = np.hypot(X - at[0], Z - at[1])
    ring = (q0 > 0.85 * r) & (q0 < 1.3 * r + 2 * g.cell)
    base = foot if foot is not None else float(np.percentile(h[ring], 30)) if ring.any() else top - r
    if share:
        # No sugar loaves: a peak is at most as high as it is wide.
        top = min(top, base + 1.5 * r)
    if top - base < 8:
        return
    # The land under it may not reach out beyond its faces.
    wall = np.tan(np.radians(steep))
    small = lambda wave, k: lattice(X, Z, wave, wave, seed * 13 + k, 0.4) if wave > 2.2 * g.cell else 0.0
    warp = 0.10 * r * small(max(26.0, 0.55 * r), 1) + 0.045 * r * small(max(11.0, 0.2 * r), 2) + np.minimum(1.6, 0.03 * r) * small(7.0, 3)
    best = np.full(X.shape, -1e4, np.float32)
    parts = [(0.0, 0.0, r, top)]
    turn = rng.uniform(0, 6.28)
    for k in range(teeth):
        a = turn + 2.4 * k + rng.uniform(-0.4, 0.4)
        s = rng.uniform(0.42, 0.62)
        parts.append((np.cos(a) * 0.52 * r, np.sin(a) * 0.52 * r, r * s, base + (top - base) * rng.uniform(0.56, 0.86)))
    for n, (ox, oz, rr, peak) in enumerate(parts):
        faces = int(rng.integers(4, 7))
        a0 = rng.uniform(0, 6.28)
        px, pz = X - at[0] - ox, Z - at[1] - oz
        gauge = np.full(X.shape, -1e4, np.float32)
        for f in range(faces):
            a = a0 + 2 * np.pi * (f + rng.uniform(-0.22, 0.22)) / faces
            gauge = np.maximum(gauge, (px * np.cos(a) + pz * np.sin(a)) * rng.uniform(0.94, 1.12))
        out = np.maximum(gauge, 0.82 * np.hypot(px, pz)) + warp * min(1.0, rr / r + 0.15)
        # From the foot inwards: cliff, ledge, cliff, ledge, crown. The ledges take their width from the crown.
        tall = peak - base
        run = tall / wall
        room = max(0.0, rr * 0.86 - run)
        inward = rr - out
        v = np.full(X.shape, base, np.float32)
        x = np.zeros(X.shape, np.float32)
        pieces = 3 if tall > 90 else 2 if tall > 25 else 1
        shares = rng.dirichlet(np.full(pieces, 6.0))
        for k in range(pieces):
            v, x = step(v, inward, x, tall * 0.93 * shares[k], run * shares[k])
            wide = max(0.4, room * rng.uniform(0.12, 0.34) / max(1, pieces - 1)) if k < pieces - 1 else max(2.0, rr - run)
            v, x = step(v, inward, x, 0.45 * wide if k < pieces - 1 else tall * 0.07, wide)
        # Scree at the foot, then nothing: a tower on a rim goes straight over into the cliff below it.
        apron = 0.22 * rr if not share else 0.9 * rr
        v = v + np.where(inward < 0, np.maximum(inward, -apron) * (0.72 if not share else 0.55) + np.minimum(inward + apron, 0) * 6.0, 0)
        best = np.maximum(best, v)
    new = np.where(best > h - 6, smooth_max(h, best, 3.0 if not share else 10.0), h)
    new = h + (new - h) * (1 - smoothstep(1.3 * r, 1.8 * r, q0))
    raised = new > h + 0.5
    land.h[here] = new.astype(np.float32)
    most = kit.steepest(kit.Grid(0, 0, g.cell, i1 - i0, j1 - j0), land.h[here])
    land.strong[here] = np.maximum(land.strong[here], np.where(raised & (most > 0.7), 1.12 * most, 0.0))
