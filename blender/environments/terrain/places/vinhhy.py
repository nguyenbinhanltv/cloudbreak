"""The land of Vinh Hy: a dry granite coast below the Nui Chua massif, a white cove, a headland of stacked rocks, and a calm bay.

World metres, x east, z south (north is -z), heights above the sea. The numbers follow docs/WORLD_VINHHY.md. The sea lies in the
east: whoever walks a shore line from its first to its last point has the land on the right.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np

import kit
from grids import Grid, distance_to, gauss, noise, smooth_max, smooth_min, smoothstep, spline
from place import Place
from road import Road

ROAD = Path(__file__).resolve().parents[4] / 'public/tracks/vinhhy.json'

# ------------------------------------------------------------------ coast

FAR_NORTH = [(-6800, -23000), (-5200, -21000), (-4300, -18200), (-4700, -15600), (-3900, -13000), (-3300, -11200), (-3500, -9400), (-2500, -8000)]
FIRST_COAST = [
    (-1700, -6400), (-1900, -5200), (-2050, -4200), (-1900, -3300), (-1500, -2550), (-1080, -1950), (-700, -1430), (-420, -1000),
    (-190, -650), (0, -430), (110, -270), (160, -130), (172, 0), (188, 130), (212, 260), (240, 350), (258, 410), (262, 445),
    (290, 490), (345, 535), (405, 585), (452, 655),
]
# Foot of the cliff of the cape; the shore itself runs further out, along the edge of a reef terrace.
CAPE_CLIFF = [(405, 585), (452, 655), (480, 740), (490, 830), (472, 915), (428, 978), (352, 1020)]
CAPE_REEF = [(484, 690), (504, 738), (508, 782), (515, 836), (503, 886), (490, 930), (446, 984)]
COVE = [
    (352, 1020), (285, 1062), (228, 1108), (172, 1156), (120, 1196), (82, 1230), (56, 1256), (28, 1272), (-5, 1274), (-34, 1300),
    (-46, 1335), (-36, 1367), (-10, 1388), (28, 1393), (78, 1386), (140, 1367), (215, 1345), (290, 1322), (365, 1300), (440, 1288),
    (510, 1298), (560, 1330), (592, 1380), (606, 1440), (612, 1510),
]
HEADLAND = [
    (628, 1590), (668, 1680), (735, 1770), (815, 1860), (890, 1950), (950, 2040), (985, 2110), (978, 2165), (925, 2200), (830, 2216),
    (720, 2226), (610, 2228),
]
BAY = [
    (500, 2226), (405, 2234), (325, 2262), (252, 2308), (212, 2350), (130, 2420), (53, 2485), (-14, 2543), (-50, 2609), (-60, 2689),
    (-42, 2776), (-22, 2840), (-23, 2886), (-35, 2946), (-52, 2996), (-62, 3034), (-52, 3068), (-38, 3104),
]
QUAY = [(-14, 3138), (130, 3261), (388, 3483)]
SOUTH_BEACH = [(430, 3540), (500, 3590), (600, 3618), (720, 3612), (850, 3570), (980, 3495)]
SOUTH_HEAD = [
    (1100, 3400), (1210, 3290), (1290, 3180), (1345, 3105), (1400, 3130), (1440, 3230), (1432, 3390), (1330, 3560), (1190, 3700),
    (1060, 3820), (975, 3930), (950, 4080), (1010, 4300), (1080, 4700), (1010, 5300), (1150, 6200), (1300, 7200),
]
FAR_SOUTH = [(1050, 8300), (300, 9500), (-900, 11200), (-1900, 13200), (-3300, 15600), (-4500, 18400), (-5300, 21500), (-6000, 24500), (-7600, 24500)]
# A straight quay needs its points close together, or the curve through them swings out.
STRAIGHT = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in zip(QUAY, QUAY[1:]) for t in np.linspace(0, 1, 12, endpoint=False)] + [QUAY[-1]]
EDGE = np.array([(x, z) for a, b in zip(QUAY, QUAY[1:]) for x, z in zip(np.linspace(a[0], b[0], 160), np.linspace(a[1], b[1], 160))])
SHORE = FAR_NORTH + FIRST_COAST + CAPE_REEF + COVE + HEADLAND + BAY + STRAIGHT + SOUTH_BEACH + SOUTH_HEAD + FAR_SOUTH

# Islands: (x, z, half length, half width, height, degrees turned).
ISLANDS = {
    'mouth': (1180, 2560, 80, 42, 24, 20),
    'reef': (640, 690, 26, 16, 9, 40),
    'cove': (2650, 640, 460, 240, 96, 10),
    'binh_hung': (5200, -1500, 900, 420, 165, -10),
    'large': (7600, 1500, 1400, 600, 240, 20),
    'south': (2300, 6500, 760, 340, 130, 20),
    'turtle': (640, 3010, 38, 22, 13, 15),
    # Off the cape: from the long bend something stands in the sea, not only on the horizon.
    'cape': (1560, 1330, 92, 50, 52, -20),
}
# The two rock needles off the headland: feet for the models that stand on them.
NEEDLES = {'needle_a': (1012, 2098, 7.5, 6.0, 0.9, 20), 'needle_b': (1031, 2125, 9.0, 7.5, 1.1, 70)}


def ring(x: float, z: float, a: float, b: float, turn: float, seed: float) -> list[tuple[float, float]]:
    """Outline of an island: an ellipse with coves and noses."""
    t = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    r = 1 + 0.10 * np.sin(2 * t + seed) + 0.09 * np.sin(3 * t + 2.3 * seed) + 0.05 * np.sin(5 * t + 4.1 * seed)
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    u, v = a * r * np.cos(t), b * r * np.sin(t)
    return [(float(x + c * p - s * q), float(z + s * p + c * q)) for p, q in zip(u, v)]


ISLES = [(ring(x, z, a, b, turn, x * 0.37 + z * 0.11), True) for x, z, a, b, _, turn in (ISLANDS | NEEDLES).values()]

# Sand: centre, radius of the stretch of shore that is sand, width of the sand on land.
BEACHES = [
    dict(at=(8, 1326), length=128, width=22),
    dict(at=(172, 0), length=34, width=11), dict(at=(212, 260), length=36, width=12), dict(at=(262, 445), length=42, width=15),
    dict(at=(365, 2248), length=62, width=14), dict(at=(-50, 2612), length=42, width=12), dict(at=(-62, 3034), length=48, width=14),
    dict(at=(705, 3600), length=390, width=27),
]
# Stretches whose sea bed is sand right from the shore.
SANDY = [(5, 1326, 118), (172, 0, 26), (212, 260, 28), (262, 445, 34), (365, 2248, 52), (-50, 2612, 34), (-62, 3034, 40)]

# ------------------------------------------------------------------ mountains: (x, z, height)

RIDGES = {
    'nui_chua': [(-5200, -2400, 420), (-4700, -1200, 610), (-4300, 0, 760), (-4100, 1000, 900), (-4200, 2100, 1039), (-4000, 3000, 930),
                 (-3600, 3900, 760), (-3300, 4900, 560), (-3000, 6000, 380)],
    'nui_chua_n': [(-5200, -2400, 420), (-5450, -4200, 360), (-5100, -6400, 300), (-4900, -8800, 240), (-5200, -12000, 170), (-5600, -17000, 110)],
    'nui_chua_s': [(-3000, 6000, 380), (-2700, 7300, 260), (-2850, 9000, 160), (-3700, 12000, 70)],
    'nui_chua_w': [(-4200, 2100, 1039), (-5000, 2500, 820), (-6100, 2700, 560)],
    'nui_chua_w2': [(-4300, 0, 760), (-5200, 300, 640), (-6100, 200, 480)],
    'front': [(-2400, -1800, 250), (-1950, -900, 330), (-1700, 0, 400), (-1620, 480, 350), (-1550, 900, 455), (-1600, 1300, 405),
              (-1650, 1700, 520), (-1560, 2120, 425), (-1500, 2500, 470), (-1540, 2760, 395), (-1560, 3000, 360)],
    'front_n': [(-2400, -1800, 250), (-2750, -2900, 270), (-2950, -4100, 210), (-2700, -5400, 140), (-2300, -6600, 70)],
    'front_n2': [(-1950, -900, 330), (-1500, -1000, 220), (-1100, -1050, 120), (-760, -1020, 50)],
    'link_n': [(-4300, 0, 760), (-3000, -50, 520), (-1700, 0, 400)],
    'link_m': [(-4200, 2100, 1039), (-3300, 1950, 720), (-2400, 1800, 560), (-1650, 1700, 520)],
    'spur_start': [(-1700, 0, 400), (-1200, 120, 285), (-800, 180, 190), (-480, 215, 112), (-260, 232, 66), (-110, 242, 40), (-10, 250, 29)],
    'spur_cape': [(-1550, 900, 455), (-1100, 830, 330), (-700, 790, 230), (-350, 770, 150), (-60, 765, 98), (120, 775, 70), (240, 788, 56),
                  (345, 795, 47)],
    'cape_1': [(388, 800, 34), (430, 806, 24), (474, 815, 15)],
    'spur_nose': [(-1650, 1700, 520), (-1200, 1640, 390), (-800, 1600, 285), (-450, 1572, 200), (-150, 1555, 132), (80, 1525, 88),
                  (260, 1495, 72), (400, 1475, 66), (470, 1470, 60)],
    'nose': [(540, 1452, 42), (575, 1445, 28), (594, 1441, 18)],
    'massif_w': [(-1500, 2050, 440), (-1050, 1960, 330), (-650, 1890, 235), (-300, 1850, 165), (-20, 1815, 120), (170, 1797, 92),
                 (290, 1792, 78), (322, 1790, 73)],
    'massif_top': [(505, 1668, 73), (478, 1722, 85), (440, 1772, 96), (398, 1822, 93), (362, 1880, 83), (330, 1922, 77)],
    'massif_e': [(440, 1772, 96), (520, 1840, 97), (600, 1912, 96), (690, 1985, 88), (785, 2050, 68), (880, 2105, 40), (950, 2138, 20)],
    'spur_bay': [(-1500, 2500, 470), (-1100, 2360, 330), (-700, 2280, 235), (-350, 2232, 160), (-80, 2208, 105), (80, 2202, 78),
                 (165, 2210, 62)],
    'spur_shrine': [(-1560, 3000, 360), (-1100, 3000, 240), (-700, 2965, 140), (-420, 2930, 84), (-240, 2915, 52), (-140, 2911, 34),
                    (-108, 2888, 30), (-79, 2862, 25.5)],
    'south': [(-3300, 4900, 560), (-2300, 4500, 470), (-1500, 4300, 420), (-900, 4250, 300), (-300, 4200, 190), (150, 4120, 125),
              (480, 4000, 84), (680, 3880, 48), (800, 3790, 20)],
    'south_b': [(-1500, 4300, 420), (-1300, 5000, 330), (-900, 5700, 260), (-300, 6300, 180), (300, 6900, 90)],
    'south_c': [(150, 4120, 125), (420, 4500, 110), (640, 5000, 80), (760, 5600, 50)],
    'south_head': [(900, 3700, 26), (985, 3625, 62), (1090, 3510, 114), (1210, 3375, 98), (1300, 3240, 62), (1345, 3150, 40)],
}

# Short lines across the crests: broad rounded backs, as old granite has.
TOPS = {
    'chua': [(-4600, 1850, 860), (-4380, 1990, 985), (-4200, 2100, 1039), (-4040, 2260, 985), (-3860, 2480, 850)],
    'chua_n': [(-4350, 860, 800), (-4100, 1000, 892), (-3850, 1120, 800)],
    'front_a': [(-1700, 860, 395), (-1550, 900, 452), (-1420, 960, 392)],
    'front_b': [(-1790, 1620, 455), (-1650, 1700, 516), (-1530, 1790, 450)],
    'front_c': [(-1640, 2440, 415), (-1500, 2500, 466), (-1380, 2570, 405)],
}

STREAMS = {
    'gully_1': [(-1250, 430, 240), (-800, 440, 140), (-420, 470, 78), (-150, 500, 46), (40, 520, 27), (130, 522, 18)],
    'gully_1b': [(180, 505, 13), (220, 475, 7), (262, 440, 0)],
    'beach': [(-1400, 1350, 330), (-950, 1330, 200), (-600, 1320, 110), (-350, 1325, 50), (-220, 1335, 18), (-118, 1340, 8)],
    'chute': [(-600, 2080, 190), (-200, 2045, 124), (60, 2050, 86), (180, 2058, 72), (232, 2062, 68)],
    # Below the road the land drops away at once: over this hollow the whole bay is seen.
    'chute_b': [(270, 2085, 52), (320, 2150, 26), (352, 2246, 0)],
    'hollow': [(318, 1996, 50), (372, 2070, 33), (420, 2150, 15), (446, 2230, 0)],
    'sweep': [(-1350, 2800, 330), (-900, 2720, 190), (-550, 2660, 105), (-300, 2625, 60), (-180, 2606, 38), (-124, 2598, 30)],
    'sweep_b': [(-82, 2606, 13), (-50, 2609, 0)],
    'lo_o': [(-3000, 3200, 420), (-2300, 3350, 220), (-1700, 3500, 110), (-1150, 3480, 52), (-750, 3350, 26), (-450, 3200, 14),
             (-250, 3090, 6), (-150, 3045, 2), (-110, 3037, 0.8)],
    'start': [(-1350, -330, 230), (-900, -300, 120), (-500, -250, 58), (-200, -225, 30), (20, -215, 13), (128, -210, 0)],
    'inland': [(-3100, 900, 420), (-2700, 700, 330), (-2350, 300, 270), (-2300, -500, 190), (-2650, -1400, 120), (-3300, -2600, 70), (-3600, -4200, 26)],
    'inland_s': [(-2900, 2500, 430), (-2400, 2750, 330), (-2300, 3350, 220)],
}

# Bare rock that stands steeper: the bold ends of the spurs, slabs on the front ridge, the massif above the gap.
CRAGS = [
    dict(at=(440, 1772), r=120, hold=60), dict(at=(560, 1870), r=130, hold=56), dict(at=(760, 2030), r=150, hold=56),
    dict(at=(1090, 3510), r=170, hold=56), dict(at=(1330, 3200), r=170, hold=62), dict(at=(-1650, 1700), r=230, hold=52),
    dict(at=(-1550, 900), r=200, hold=51), dict(at=(-1500, 2500), r=220, hold=52), dict(at=(-4200, 2100), r=520, hold=50),
    dict(at=(-60, 770), r=80, hold=52), dict(at=(-350, 2232), r=90, hold=52), dict(at=(-300, 1850), r=100, hold=52),
    dict(at=(-95, 2880), r=70, hold=56), dict(at=(2650, 640), r=420, hold=48),
]

# Cliffs of the coast: the line of their foot, height, slope in degrees.
CLIFFS = [
    dict(line=[(432, 622), (455, 658), (479, 740), (489, 830), (471, 915), (436, 966)], top=14.0, deg=70, ends=45),
    dict(line=[(560, 1330), (592, 1380), (606, 1440), (612, 1510), (620, 1552)], top=16.0, deg=72, ends=40),
    dict(line=[(638, 1612), (668, 1680), (735, 1770), (815, 1860), (890, 1950), (948, 2036)], top=15.0, deg=75, ends=60),
    dict(line=[(930, 2008), (950, 2040), (985, 2110), (978, 2165), (925, 2200)], top=14.0, deg=78, ends=30),
    dict(line=[(1345, 3105), (1400, 3130), (1440, 3230), (1432, 3390), (1400, 3460)], top=34.0, deg=75, ends=60),
]

# ------------------------------------------------------------------ flat ground

# From the quay across the road to the foot of the hills.
VILLAGE = [
    (-130, 3095), (-95, 3108), (-62, 3112), (-38, 3118), (-14, 3142), (130, 3265), (388, 3487), (440, 3553), (505, 3596), (612, 3626), (640, 3720),
    (430, 3800), (250, 3900), (0, 3800), (-250, 3600), (-420, 3350), (-300, 3180),
]
QUAY_TOP = 2.2
QUAY_WIDTH = 14.0

# ------------------------------------------------------------------ sea bed

MOUTH = [(985, 2110), (1345, 3105)]
INNER_BAY = [(985, 2110), (1345, 3105), (1300, 3300), (900, 3800), (300, 3700), (-250, 3200), (-250, 2400), (250, 2150), (700, 2150)]
COVE_MOUTH = [(428, 978), (606, 1440)]
INNER_COVE = [(428, 978), (606, 1440), (560, 1500), (0, 1500), (-150, 1330), (0, 1150), (350, 960)]
DEEP_CLIFFS = [[(452, 655), (504, 738), (515, 836), (490, 930), (428, 990)], [(585, 1360), (606, 1440), (612, 1510), (628, 1590), (668, 1680), (735, 1770), (815, 1860), (890, 1950),
               (950, 2040), (985, 2110), (978, 2165)], [(1345, 3105), (1400, 3130), (1440, 3230), (1432, 3390), (1330, 3560)]]


def beyond(g: Grid, line, inside) -> np.ndarray:
    """Metres from the mouth of a bay: negative inside, positive out at sea."""
    X, Z = g.mesh()
    d = distance_to(spline(line, 10.0), X, Z)[0]
    return np.where(g.polygon(inside), -d, d)


class Here(Place):
    samples = (768, 2112)
    levels = [dict(x0=-440.0, z0=-430.0, cell=2.0), dict(x0=-2120.0, z0=-5600.0, cell=7.0), dict(x0=-6100.0, z0=-19400.0, cell=20.0)]
    ridges, tops, streams = RIDGES, TOPS, STREAMS
    wild = (55.0, 34.0)
    land = [(SHORE, False)] + ISLES
    beaches, crags, flats = BEACHES, CRAGS, [VILLAGE]
    heads = [dict(at=(478, 1010), r=60.0, lift=5.0), dict(at=(300, 540), r=70.0, lift=3.0), dict(at=(660, 1640), r=90.0, lift=5.0),
             dict(at=(1180, 3700), r=260.0, lift=12.0), dict(at=(2650, 640), r=560.0, lift=8.0)]
    steady_bed = 0.0
    # Dry gullies are shallow, the backs between them broad.
    hardness = (0.34, 0.24)
    erosion = dict(
        far=dict(steps=(100, 30), cut=0.034, head=6000.0, sigma=420.0, pull=0.055, soft=0.09, seed=5, rough=(15.0, 7.0)),
        middle=dict(steps=34, cut=0.029, head=2100.0, sigma=125.0, pull=0.075, soft=0.13, detail=3.2, seed=6),
        near=dict(steps=18, cut=0.026, head=1300.0, sigma=40.0, pull=0.09, soft=0.16, detail=1.1, seed=7),
    )
    soil = dict(hold=33.0, vary=(2.6, 1.8), least=27.0, most=39.0, bands=15.0)
    rills = 0.55
    vines = 0.0
    slips = (0, 5, 6)
    canopy = (0.6, 0.8)
    grass_line = (5000.0, 6000.0)
    rock_slope = (44.0, 53.0)
    extra_masks = ('scrub',)

    # The road was laid through this land: every window is free as it is.
    views = []
    cuts = [('right', 1710, 1870, 74.0)]
    drops = [('left', 3060, 3090, 46.0), ('left', 4150, 4185, 65.0), ('right', 4150, 4185, 65.0), ('left', 4270, 4840, 64.0)]
    fills = 60.0
    # The hall of the shrine.
    pads = [dict(name='shrine', at=(-79.0, 2862.0), half=(5.5, 5.0), y=25.5, view=True)]
    # The cameras of the opening flight.
    eyes = [((640, 142, 1560), (556, 138, 1900)), ((556, 138, 1900), (470, 118, 2150)), ((340, 118, 1322), (236, 74, 1296)), ((-54, 45, -172), (-17, 33.6, -64))]

    def __init__(self):
        road = Road(ROAD)
        self.track = np.stack([road.x, road.z, road.y], 1)
        self.track_s = road.s

    # -------------------------------------------------------------- the sea

    def shore_kinds(self, points: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        x, z = points.T
        soft = np.zeros(len(points), np.float32)
        for bx, bz, r in SANDY:
            soft[np.hypot(x - bx, z - bz) < r] = 1
        soft[(x > 412) & (x < 985) & (z > 3490) & (z < 3630)] = 1
        soft[z > 7900] = 1
        # The harbour wall stands in quiet water: no rocks, no surf.
        quay = np.zeros(len(points), np.float32)
        quay[distance_to(EDGE, x, z, 14.0)[0] < 13.0] = 1
        return soft, quay

    def seabed(self, g: Grid, shore: np.ndarray, soft: np.ndarray, calm: np.ndarray) -> np.ndarray:
        X, Z = g.mesh()
        d = np.maximum(0.0, -shore)
        out = 0.033 * np.clip(d - 70, 0, 430) + 0.007 * np.clip(d - 500, 0, 5000)
        rock = 1.1 * smoothstep(0, 5, d) + 0.085 * np.minimum(d, 70) + out
        # Blocks and slabs lie in the shallows below a rocky shore.
        rock = rock + (0.45 * noise(g, 23, 151) + 0.5 * noise(g, 58, 152)) * smoothstep(3, 14, d) * (1 - smoothstep(60, 130, d))
        cliff = 3.0 * smoothstep(0, 3.5, d) + 5.0 * smoothstep(2, 60, d) + 0.01 * np.minimum(d, 70) + out
        steep = np.zeros(g.shape, np.float32)
        for line in DEEP_CLIFFS:
            steep = np.maximum(steep, 1 - smoothstep(30, 110, distance_to(spline(line, 6.0), X, Z, 120.0)[0]))
        rock = rock + (cliff - rock) * steep
        sand = 0.035 * np.minimum(d, 100) + 0.012 * np.clip(d - 100, 0, 300) + 0.02 * np.clip(d - 400, 0, 600)
        # The sand of a pocket ends where the reef begins; only in front of long beaches it runs on.
        long = np.maximum(1 - smoothstep(35, 130, d), smoothstep(150, 420, X) * smoothstep(3300, 3460, Z))
        depth = rock + (sand - rock) * soft * long
        # Pale level floors: 4 to 5 m in the cove, 5 to 9 m in the bay, 14 m in its mouth.
        e = beyond(g, COVE_MOUTH, INNER_COVE)
        cove = 4.4 + 0.45 * noise(g, 120, 153) + 0.2 * noise(g, 45, 154) + 2.6 * smoothstep(-130, 0, e) + 0.06 * np.maximum(e, 0)
        e = beyond(g, MOUTH, INNER_BAY)
        bay = 6.6 + 0.9 * np.clip(noise(g, 330, 155), -1.6, 1.8) + 0.35 * noise(g, 110, 156) + 7.2 * smoothstep(-330, 0, e) + 0.05 * np.maximum(e, 0)
        depth = smooth_min(depth, cove, 1.6)
        # The bay shelves gently: sand comes close to its rocky shore.
        inner = smoothstep(120, -160, e)
        shelf = 0.9 * smoothstep(0, 6, d) + 0.036 * np.minimum(d, 160) + 0.02 * np.clip(d - 160, 0, 200) + 0.22 * noise(g, 40, 157) * smoothstep(4, 20, d)
        depth = depth + (np.minimum(depth, shelf) - depth) * inner * (1 - steep)
        depth = smooth_min(depth, bay, 1.8)
        # Dredged along the quay.
        wall = distance_to(EDGE, X, Z, 80.0)[0]
        depth = np.maximum(depth, 2.7 * (1 - smoothstep(14, 60, np.minimum(wall, 80.0))) * smoothstep(0, 1.5, d))
        return -np.maximum(depth, 0.02 * np.minimum(d, 10)).astype(np.float32)

    # -------------------------------------------------------------- flat ground

    def road_frame(self, g: Grid, reach: float) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        """Distance to the road (infinite beyond `reach`), metres to the right of it, its station and its height."""
        X, Z = g.mesh()
        d, i = distance_to(self.track, X, Z, reach)
        i = np.minimum(i, len(self.track) - 1)
        ahead = np.gradient(self.track[:, :2], axis=0)
        right = (Z - self.track[i, 1]) * ahead[i, 0] - (X - self.track[i, 0]) * ahead[i, 1]
        return d, right, self.track_s[i], self.track[i, 2]

    def flat_ground(self, g: Grid, shore: np.ndarray) -> np.ndarray:
        """The plain of the village: 8.4 m along the road, 2 m higher every 100 m inland, down to the dunes in the south; the quay."""
        X, Z = g.mesh()
        d, right, s, y = self.road_frame(g, 900.0)
        d = np.where(np.isfinite(d), d, 900.0)
        inland = 8.4 + 0.02 * np.clip(d - 9.0, 0, 420) + 0.16 * noise(g, 60, 161) * smoothstep(14, 40, d) + 0.35 * noise(g, 210, 162) * smoothstep(40, 140, d)
        # Behind the southern beach the plain sinks to low dunes.
        away = np.where(shore < 5e4, shore, 5e4)
        dunes = 2.2 + 0.9 * smoothstep(24, 60, away) + 0.045 * np.clip(away - 45, 0, 400) + 0.35 * noise(g, 34, 163) * smoothstep(24, 50, away)
        south = smoothstep(300, 470, X + 0.35 * (Z - 3500))
        inland = inland + (smooth_min(inland, dunes, 1.2) - inland) * south
        return np.where((right < 0) & (s < 4841) & (d < 60) & (X < 400), self.quay(g, d, y), inland)

    def quay(self, g: Grid, d: np.ndarray, y: np.ndarray) -> np.ndarray:
        """Level stone behind the edge, then a pitched slope up to the parapet of the road."""
        X, Z = g.mesh()
        edge = distance_to(EDGE, X, Z, 90.0)[0]
        pitch = QUAY_TOP + 1.55 * np.maximum(0.0, np.minimum(edge, 90.0) - QUAY_WIDTH)
        return np.minimum(pitch, y - 0.3)

    # -------------------------------------------------------------- shapes

    def design(self, land: kit.Land) -> None:
        self.forms(land)

    def sculpt(self, land: kit.Land) -> None:
        if land.g.cell < 10:
            self.lumps(land)
        self.forms(land)
        land.meet_road()
        self.waterside(land)

    def forms(self, land: kit.Land) -> None:
        self.islands(land)
        for c in CLIFFS:
            # The foot on the shore, a face of buttresses and joints, a rounded lip, then the slope above.
            top, run = c['top'], c['top'] / np.tan(np.radians(c['deg']))
            face = [(1.0, 0.7), (1.0 + 0.8 * run, 0.84 * top), (1.0 + 1.15 * run, 0.97 * top), (4.0 + 1.6 * run, 1.06 * top), (22.0 + run, 1.12 * top)]
            land.section([(x, z, 0.0) for x, z in c['line']], None, face, mode='fill', blend=26.0, ends=c['ends'], ledges=(5.5, 0.35), ribs=3.2 + 0.06 * top, quiet=0.0,
                         seed=300 + int(top))
        self.stream(land)

    def islands(self, land: kit.Land) -> None:
        """Low rounded granite: bare flanks out of the water, two or three broad backs."""
        for name, (x, z, a, b, top, turn) in (ISLANDS | NEEDLES).items():
            if land.g.cell * 2.2 > b:
                continue
            c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
            u = ((land.X - x) * c + (land.Z - z) * s) / a
            v = (-(land.X - x) * s + (land.Z - z) * c) / b
            here = (np.abs(u) < 1.5) & (np.abs(v) < 1.5) & (land.shore > 0)
            if not here.any():
                continue
            if name == 'turtle':
                # A humped back, a neck, a head that looks towards the village.
                back = np.maximum(0, 1 - ((u - 0.16) / 0.86) ** 2 - (v / 0.95) ** 2) ** 0.62
                head = 0.60 * np.maximum(0, 1 - ((u + 0.80) / 0.25) ** 2 - ((v - 0.1) / 0.42) ** 2) ** 0.5
                h = top * np.maximum(np.maximum(back, head), 0.10) * smoothstep(0, 5, land.shore) + 0.35 * land.noise(9, 171)
            elif name.startswith('needle'):
                h = top * smoothstep(0, 4.5, land.shore)
            else:
                wave = min(a * 0.55, 420.0)
                first = np.maximum(0, 1 - ((u + 0.30) / 0.78) ** 2 - ((v - 0.05) / 0.98) ** 2)
                second = np.maximum(0, 1 - ((u - 0.48) / 0.56) ** 2 - ((v + 0.10) / 0.82) ** 2)
                body = np.maximum(first ** 0.75, 0.74 * second ** 0.7)
                rim = smoothstep(0, 0.55 * b, land.shore)
                h = top * (0.16 * smoothstep(0, 0.10 * b + 4, land.shore) + 0.84 * body * rim) * (1 + 0.10 * land.noise(wave, 172)) + 0.045 * top * land.noise(wave * 0.35, 173) * rim
                if name == 'mouth':
                    h = h + 1.3 * np.abs(land.noise(15, 174)) * rim
            keep = land.eroded and b > 200
            if not keep:
                land.h = np.where(here, np.maximum(h, 0.3), land.h).astype(np.float32)
                land.stand(here)

    def lumps(self, land: kit.Land) -> None:
        """Granite weathers into domes and heaps: outcrops on every crest, fewer on the slopes, none on made or flat ground."""
        g = land.g
        amount, _ = self.outcrops(g, land.h, land.shore, land.road)
        rise = 1.0 * np.clip(amount, 0, 1) ** 0.7
        tall = 3.2 + 1.5 * land.noise(120, 184)
        land.h = (land.h + rise * np.clip(tall, 1.0, 6.5) * (1.0 if g.cell < 4 else 1.35)).astype(np.float32)
        land.stand(gauss((amount > 0.02).astype(np.float32), 1.0) > 0.1)

    def outcrops(self, g: Grid, h: np.ndarray, shore: np.ndarray, road) -> tuple[np.ndarray, np.ndarray]:
        """Bare domes 0..1 and how close to a crest a place lies. The same field raises the land and paints it."""
        crest = smoothstep(0.004, 0.075, (gauss(h, 14.0 / g.cell) - gauss(h, 75.0 / g.cell)) / 75.0)
        n = noise(g, 58, 181) * 0.62 + noise(g, 27, 182) * 0.62 + (0.32 * noise(g, 13, 183) if g.cell < 4 else 0.0)
        level = 1.55 - 0.95 * crest
        out = smoothstep(level, level + 0.62, n)
        dist, k, d = road.distance(g, 260.0)
        # Free sight over the sea side; on the mountain side they come down to the back of the cut walls.
        s = road.s[np.clip(k, 0, len(road.s) - 1)]
        gap = smoothstep(2470, 2560, s) * (1 - smoothstep(2895, 2925, s))
        left = smoothstep(120, 200, dist) * (1 - gap) + smoothstep(26, 60, dist) * gap
        out = out * np.where(d < 0, left, smoothstep(24, 60, dist)) * smoothstep(26, 60, shore) * smoothstep(8, 22, h) * ~self.flat(g)
        X, Z = g.mesh()
        for p in self.pads:
            out = out * smoothstep(10, 26, np.hypot(X - p['at'][0], Z - p['at'][1]))
        return out.astype(np.float32), crest

    def flat(self, g: Grid) -> np.ndarray:
        mask = np.zeros(g.shape, bool)
        for polygon in self.flats:
            mask |= g.polygon(polygon)
        return mask

    def stream(self, land: kit.Land) -> None:
        """The brook in its gravel bed, 9 m wide, from the foot of the hills to the bay."""
        if land.g.cell > 10:
            return
        bed = [(-750, 3350, 25.4), (-450, 3200, 13.3), (-250, 3090, 5.3), (-150, 3045, 1.5), (-110, 3037, 0.7), (-84, 3036, 0.5), (-62, 3034, 0.05)]
        side = [(3.6, 0.0), (6.5, 1.1), (12.0, 2.6), (22.0, 3.4)]
        land.section(bed, side, side, mode='cut', blend=20.0, ends=0.0, ledges=(4.0, 0.0), ribs=0.0, quiet=40.0)

    def waterside(self, land: kit.Land) -> None:
        """Made and flat ground once more, after the road has bent the land: terrace of the cape, quay, plain."""
        g = land.g
        if g.cell > 10:
            return
        # The reef terrace: pitted, with a sharp outer edge.
        reef = g.polygon(spline(CAPE_CLIFF, 3.0)[:, :2].tolist() + [(446, 984)] + CAPE_REEF[::-1] + [(452, 655)]) & (land.shore > 0)
        cliff = distance_to(spline(CAPE_CLIFF, 3.0), land.X, land.Z, 60.0)[0]
        top = 0.95 + 0.22 * land.noise(24, 191) + 0.26 * land.noise(8, 192) - 0.5 * smoothstep(1.0, 1.7, land.noise(15, 193)) + 0.5 * (1 - smoothstep(0, 6, np.minimum(cliff, 60)))
        land.h = np.where(reef, np.clip(top, 0.25, 1.7) * smoothstep(0, 1.8, land.shore), land.h).astype(np.float32)
        d, right, s, y = self.road_frame(g, 80.0)
        # The road has filled the bed of the brook: open it again up to the wing walls of the culvert.
        full = land.h.copy()
        self.stream(land)
        inlet = (right > 0) & (np.abs(s - 4167) < 26) & np.isfinite(d)
        land.h = np.where(inlet, full + (np.minimum(land.h, full) - full) * smoothstep(11.5, 14.5, np.where(inlet, d, 0.0)), full).astype(np.float32)
        edge = distance_to(EDGE, land.X, land.Z, 90.0)[0]
        quay = np.isfinite(d) & (right < 0) & (edge < 34) & (land.shore > 0) & (s > 4275)
        land.h = np.where(quay, self.quay(g, d, y), land.h).astype(np.float32)
        land.stand(quay)

    # -------------------------------------------------------------- cover

    def paint(self, ground, masks: dict) -> None:
        """Dry country: yellow grit and straw between bare granite; leaves cover half of the lower slopes and close above 250 m."""
        g, h, shore, deg, flow = ground.g, ground.h, ground.shore, ground.deg, ground.flow
        n30, n9, n90, n170 = ground.n30, ground.n9, ground.n90, ground.n170
        X, Z = g.mesh()
        land = shore > 0
        domes, crest = self.outcrops(g, h, shore, ground.road)
        dist, right, s, _ = self.road_frame(g, 160.0)
        near = np.where(np.isfinite(dist), dist, 160.0)

        # Rock: steep ground, domes, slabs on the slopes, the washed foot of the coast.
        slabs = smoothstep(1.25 - 0.5 * crest, 1.75 - 0.5 * crest, 0.62 * noise(g, 44, 201) + 0.62 * n30 + 0.35 * n9) * smoothstep(12, 26, deg) * smoothstep(16, 40, near)
        rock = np.maximum(masks['rock'], np.maximum(smoothstep(0.10, 0.45, domes), 0.85 * slabs))
        sand = masks['sand']
        rock = rock * (1 - sand)

        # Bare feet of the islands.
        for x, z, a, b, top, _ in (ISLANDS | NEEDLES).values():
            here = np.hypot(X - x, Z - z) < 1.3 * a
            foot = 1 - smoothstep(0.10 * top + 2, 0.24 * top + 5, h + 0.05 * top * n30)
            rock = np.where(here & land, np.maximum(rock, foot), rock)

        # Gravel in the dry beds, coarse and pale; sandy fans where they reach the shore.
        bed = smoothstep(0.55, 0.9, flow + 0.10 * n9) * smoothstep(2.0, 8.0, h) * (1 - smoothstep(22, 32, deg)) * land
        sand = np.maximum(sand, 0.55 * bed * (1 - rock))
        # The wind drives the sand of the southern beach inland, but not up the slopes of the head.
        dunes = ((X > 400) & (Z > 3440) & (Z < 3760) & land) * (1 - smoothstep(6.0, 11.0, h + 2.0 * n9)) * (1 - smoothstep(16, 26, deg))
        sand = np.maximum(sand, dunes * (1 - smoothstep(30, 95, shore + 12 * n30)) * (0.75 + 0.2 * np.clip(n9, -1, 1)) * (1 - rock))
        # The village: swept sandy ground.
        plain = ground.flat
        sand = np.where(plain, np.maximum(sand, np.clip(0.42 + 0.22 * n30 + 0.14 * n9, 0.1, 0.8)), sand)
        # The reef terrace is rock, whatever the beach says; the quay is stone too.
        sand = np.where(plain & (h < 5.0) & (X < 392), 0.25, sand)

        # Orange soil shows in the cuts and on worn patches of the lower slopes.
        worn = smoothstep(1.35, 1.9, 0.7 * noise(g, 70, 202) + 0.6 * n30 + 0.25 * n9) * (1 - smoothstep(120, 220, h)) * 0.8
        fresh = (1 - smoothstep(10, 26, near + 5 * n9)) * smoothstep(-0.2, 0.9, n30 + 0.5 * n9) * 0.75 * ((right > 0) | (s < 700))
        soil = np.maximum(masks['soil'], np.maximum(worn, fresh * smoothstep(8, 14, h))) * (1 - rock) * (1 - sand) * ~plain * land

        # Scrub: its share of the ground, from half at the road to all of it on the high slopes.
        share = np.interp(h, [0, 30, 60, 150, 250, 420], [0.34, 0.44, 0.50, 0.70, 0.90, 0.97])
        level = -0.8 * np.sqrt(2) * erfinv(2 * share - 1)
        q = 0.50 * n30 + 0.46 * n90 + 0.40 * n9 + 0.75 * (flow - 0.12) - 0.55 * crest + 0.12 * n170
        scrub = smoothstep(level - 0.55, level + 0.55, q)
        # Wind and salt keep the first metres above the sea bare.
        scrub = scrub * smoothstep(3, 14, h + 2 * n9) * smoothstep(8, 40, shore + 8 * n30)
        scrub = np.where(plain, 0.10 * smoothstep(0.6, 1.4, n90), scrub) * smoothstep(9, 18, near)
        masks['rock'], masks['sand'], masks['soil'] = rock, np.clip(sand, 0, 1), np.clip(soil, 0, 1)
        masks['vine'] = np.zeros_like(rock)
        # Straw between the shrubs, thin on the driest backs: the rest is grit.
        masks['scrub'] = (scrub * (1 - np.clip(rock + sand + soil, 0, 1))).astype(np.float32)
        straw = np.clip(0.55 + 0.40 * noise(g, 52, 203) + 0.30 * n9 + 0.15 * n170, 0, 1)
        masks['grass'] = np.where(land, 1 - scrub * (1 - 0.35 * straw), 0)
        # Beds run dry: only the brook of the village keeps water.
        brook = distance_to(spline(STREAMS['lo_o'], 8.0), X, Z, 60.0)[0]
        masks['flow'] = flow * np.where(np.isfinite(brook), 1.0, 0.45)


def erfinv(x: np.ndarray) -> np.ndarray:
    """Winitzki's approximation, good to a few thousandths."""
    a = 0.147
    x = np.clip(x, -0.9999, 0.9999)
    ln = np.log(1 - x * x)
    t = 2 / (np.pi * a) + ln / 2
    return np.sign(x) * np.sqrt(np.sqrt(t * t - ln / a) - t)
