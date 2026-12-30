"""The land of Ngoạn Mục: one mountain front that falls from a plateau to a plain, the corridor of two pipes straight down it,
and the plain with its river and one lone mountain.

World metres, x east, z south (north is -z), heights above the river of the plain. The numbers follow docs/WORLD_NGOANMUC.md.
"""
from __future__ import annotations

import numpy as np

import kit
from grids import distance_to, gauss, noise, smoothstep, spline
from place import Place

RIDGES = {
    # The edge of the plateau: the skyline.
    'main': [(-3200, -1900, 700), (-2500, -1650, 660), (-1900, -1450, 620), (-1500, -1250, 560), (-1150, -1050, 500), (-800, -900, 470),
             (-520, -760, 455), (-300, -600, 440), (-90, -480, 425), (130, -390, 415), (420, -280, 430), (800, -170, 480), (1300, 0, 560),
             (1900, 160, 620), (2600, 420, 660), (3700, 300, 640), (5200, -200, 700), (8200, -1500, 780), (12800, -2600, 820)],
    'main_w': [(-3200, -1900, 700), (-4300, -1700, 690), (-5600, -1300, 720), (-7600, -900, 760), (-10200, -300, 720), (-13200, 600, 700)],
    'bellevue': [(-800, -900, 470), (-830, -720, 392), (-845, -560, 332), (-850, -440, 296), (-855, -350, 276), (-880, -285, 260),
                 (-898, -235, 246), (-912, -188, 232), (-922, -140, 212), (-930, -80, 183), (-938, -20, 152), (-946, 32, 119)],
    'bellevue_foot': [(-1036, 118, 66), (-1062, 160, 46), (-1100, 220, 24)],
    'rib': [(-300, -600, 440), (-345, -470, 396), (-385, -335, 338)],
    'start': [(130, -390, 415), (70, -210, 368), (30, -60, 324), (22, -36, 313)],
    'start_b': [(-16, 30, 289), (-38, 96, 258), (-92, 205, 200), (-150, 320, 128), (-200, 410, 66), (-222, 470, 34)],
    'pass': [(420, -280, 430), (290, -130, 360), (235, 20, 326), (222, 118, 313), (215, 240, 258), (195, 360, 192), (175, 480, 122),
             (160, 600, 56), (150, 670, 28)],
    'mid_e': [(-90, -480, 425), (-130, -330, 370), (-155, -215, 330), (-163, -145, 312)],
    'mid_b': [(-188, -62, 277), (-205, 50, 236), (-245, 150, 184), (-290, 250, 128), (-340, 350, 72), (-375, 430, 34)],
    'west2': [(-1500, -1250, 560), (-1350, -850, 440), (-1290, -500, 320), (-1290, -200, 190), (-1320, 20, 100), (-1360, 180, 34)],
    'west3': [(-2500, -1650, 660), (-2400, -1000, 470), (-2300, -400, 280), (-2300, 100, 90), (-2320, 330, 26)],
    'west4': [(-3200, -1900, 700), (-3080, -1200, 480), (-3000, -600, 270), (-3050, 0, 70), (-3080, 160, 26)],
    'west5': [(-4300, -1700, 690), (-4150, -1000, 470), (-4080, -350, 230), (-4120, 200, 30)],
    'west6': [(-5600, -1300, 720), (-5400, -500, 440), (-5350, 150, 190), (-5400, 620, 30)],
    'east2': [(420, -280, 430), (510, 0, 340), (515, 250, 220), (490, 480, 88), (480, 620, 24)],
    'east3': [(1300, 0, 560), (1150, 300, 360), (1050, 600, 160), (1000, 800, 30)],
    'east4': [(1900, 160, 620), (1800, 500, 400), (1700, 850, 180), (1680, 1080, 30)],
    'east5': [(2600, 420, 660), (2520, 800, 420), (2420, 1150, 180), (2400, 1330, 28)],
    'east6': [(3700, 300, 640), (3700, 750, 400), (3650, 1130, 150), (3650, 1300, 30)],
    # The country behind the edge stays high.
    'plateau': [(-6200, -4200, 760), (-3800, -4400, 800), (-1500, -3600, 720), (400, -2600, 600), (2600, -2400, 700), (6000, -4200, 840)],
    'plateau_far': [(-11000, -7600, 900), (-5000, -8000, 980), (1000, -6800, 880), (7000, -8200, 980), (12000, -8000, 900)],
    # Single hills on the plain. The first is the lone mountain of the pictures: blunt, with one shoulder in the west.
    'lone': [(3510, 2620, 470), (3580, 2640, 480), (3630, 2675, 466)],
    'lone_w': [(3510, 2620, 470), (3330, 2590, 380), (3190, 2580, 306), (3080, 2590, 290), (2860, 2650, 150), (2620, 2700, 30)],
    'lone_s': [(3580, 2640, 480), (3660, 2900, 330), (3700, 3200, 180), (3720, 3560, 34)],
    'lone_e': [(3630, 2675, 466), (3900, 2600, 330), (4200, 2520, 170), (4500, 2460, 32)],
    'lone_n': [(3580, 2640, 480), (3560, 2380, 330), (3500, 2080, 170), (3450, 1800, 32)],
    'hill_s': [(5080, 5560, 230), (5200, 5600, 260), (5330, 5650, 225)],
    'hill_w': [(-2700, 3380, 215), (-2600, 3400, 240), (-2480, 3440, 210)],
    'hill_far_w': [(-5350, 2280, 300), (-5200, 2300, 330), (-5050, 2330, 290)],
    # The blue ridge at the horizon.
    'horizon': [(-12800, 1800, 360), (-9000, 5000, 420), (-6000, 9000, 500), (-2000, 10500, 640), (2500, 11000, 560), (7000, 9500, 620),
                (11000, 6500, 430), (12500, 3200, 480)],
}
STREAMS = {
    'khe_rang_cua': [(-225, -420, 374), (-255, -280, 326), (-272, -153, 283), (-279, -124, 273), (-288, -90, 239), (-300, -60, 214),
                     (-310, -36, 197), (-330, 10, 179), (-350, 60, 163), (-370, 110, 146), (-392, 165, 122), (-415, 250, 88), (-458, 335, 52),
                     (-495, 420, 26), (-508, 448, 23)],
    'suoi_bellevue': [(-560, -640, 398), (-585, -500, 335), (-604, -380, 280), (-611, -318, 256), (-618, -294, 250), (-636, -250, 238),
                      (-652, -195, 224), (-660, -148, 211), (-670, -126, 204), (-690, -95, 184), (-728, -45, 152), (-750, 20, 127), (-762, 75, 109),
                      (-767, 112, 96.5), (-770, 130, 92), (-778, 165, 80), (-800, 215, 64), (-827, 244, 53), (-838, 264, 48), (-858, 300, 38),
                      (-900, 385, 20)],
    'suoi_tay': [(-1060, -900, 440), (-1030, -650, 350), (-1030, -450, 266), (-1045, -280, 196), (-1060, -120, 130), (-1090, 20, 72),
                 (-1130, 150, 34), (-1180, 300, 16)],
    # Shallow hollows between the spurs below the upper leg: without them the rivers would dig up to the road.
    'hollow_a': [(-98, 8, 284), (-118, 62, 260), (-146, 132, 222), (-184, 214, 170), (-218, 300, 112), (-252, 385, 64), (-284, 460, 32)],
    'hollow_b': [(72, 78, 290), (78, 132, 264), (62, 212, 216), (36, 300, 156), (6, 400, 98), (-22, 490, 54), (-40, 560, 28)],
    'e_1': [(385, -200, 390), (385, 20, 306), (375, 200, 216), (355, 370, 116), (330, 540, 34), (322, 660, 20)],
    'far_w': [(-1950, -1200, 460), (-1900, -700, 300), (-1920, -200, 110), (-1950, 200, 26)],
    'far_w2': [(-2760, -1500, 470), (-2690, -900, 290), (-2680, -300, 110), (-2700, 150, 26)],
    'far_w3': [(-3650, -1500, 460), (-3560, -800, 260), (-3560, -100, 60), (-3570, 160, 26)],
    'far_w4': [(-4950, -1200, 470), (-4760, -500, 250), (-4740, 150, 60), (-4760, 420, 26)],
    'east': [(800, 100, 300), (720, 400, 140), (680, 650, 30)],
    'east_2': [(1560, 260, 420), (1430, 600, 190), (1350, 900, 32)],
    'east_3': [(2250, 460, 440), (2110, 800, 200), (2040, 1130, 30)],
    'east_4': [(3150, 540, 430), (3060, 900, 180), (3000, 1180, 30)],
}

# ------------------------------------------------------------------ the pipes

PIPE_AT, PIPE_DIR = np.array([-452.7, -191.2]), np.array([-0.4375, 0.8992])
# Metres along the line, height of the middle of the pipes.
PIPE = [(-135, 331), (-20, 272), (18, 259), (137, 209.8), (161.5, 205), (214, 170.9), (252, 159.5), (306, 143.4), (343, 132.2), (414, 114),
        (452, 103), (585, 54.3), (608.8, 49.6), (640, 31.5), (690, 19.5), (790, 15.5)]
# Here they hang free, and the ground belongs to the road below them.
HANGING = [(132, 208), (580, 636)]
# From the middle of the pipes down to the ground.
STAND = 1.95


def pipe_line(u0: float, u1: float, step: float = 6.0) -> list[tuple[float, float, float]]:
    """The ground under the pipes as a line (x, z, height)."""
    u = np.linspace(u0, u1, max(2, int((u1 - u0) / step) + 1))
    y = np.interp(u, *np.array(PIPE, float).T) - STAND
    return [(PIPE_AT[0] + PIPE_DIR[0] * a, PIPE_AT[1] + PIPE_DIR[1] * a, b) for a, b in zip(u, y)]


CORRIDOR = {'pipes_a': pipe_line(-135, 131), 'pipes_b': pipe_line(209, 579), 'pipes_c': pipe_line(637, 740)}

# ------------------------------------------------------------------ the plain

RIVER = [(-13500, 700), (-9000, 900), (-6400, 1050), (-4600, 760), (-3200, 420), (-2500, 520), (-1950, 580), (-1400, 690), (-1130, 660), (-900, 680),
         (-640, 770), (-350, 900), (-100, 990), (120, 1030), (480, 1130), (900, 1330), (1440, 1700), (1920, 2200), (2210, 2800), (2480, 3500), (3000, 4350),
         (3750, 5150), (4220, 6050), (4600, 7600), (4300, 9400), (4600, 11800), (4400, 16200)]
CANAL = [(-760, 560), (-620, 600), (-480, 640), (-330, 740), (-200, 800), (0, 850), (200, 900), (420, 960)]
OUTFLOW = [(-815, 552), (-800, 640), (-760, 728)]
PLAIN = [(-2700, 700, 6), (-1700, 420, 14), (-1400, 430, 11), (-1250, 330, 15), (-1080, 330, 17), (-1010, 430, 12), (-840, 430, 17), (-700, 470, 17),
         (-600, 510, 16), (-450, 550, 16), (-300, 600, 16), (-150, 640, 17), (150, 700, 16), (400, 760, 16), (-650, 640, 8), (-350, 760, 9),
         (-100, 860, 8), (-1400, 850, 5), (-900, 850, 5), (-500, 1050, 5), (200, 1300, 6), (800, 1000, 15), (900, 1700, 6), (-1800, 1000, 8),
         (-1500, 1600, 10), (-600, 1700, 7), (200, 2000, 8), (1500, 1300, 16), (2500, 1700, 14), (-1000, 2400, 11), (500, 2800, 9), (1800, 2900, 6),
         (-3100, 260, 18), (-4100, 330, 18), (-5400, 720, 20), (-9000, 200, 24), (-9000, 2500, 20), (-4500, 3500, 16), (-3000, 6500, 18),
         (1500, 6000, 12), (6000, 3500, 16), (6500, 7500, 16), (9000, 1500, 22), (3600, 1500, 18), (-7000, 6000, 26), (3000, 9300, 20)]
# Where the mountains end, from west to east. North of it the rivers shape the land.
FOOT = [(-14000, 1250), (-10200, 350), (-7600, -60), (-6300, 240), (-5400, 780), (-4750, 520), (-4120, 320), (-3560, 260), (-3080, 270), (-2690, 250),
        (-2320, 420), (-1950, 300), (-1700, 345), (-1360, 280), (-1180, 345), (-1060, 320), (-985, 400), (-900, 440), (-780, 470), (-660, 505),
        (-560, 545), (-440, 575), (-300, 625), (-150, 665), (150, 730), (330, 720), (480, 720), (690, 730), (1000, 900), (1350, 980), (1680, 1180),
        (2040, 1210), (2400, 1430), (3000, 1270), (3650, 1400), (5200, 900), (8200, 500), (12800, 200), (14500, 200)]


def around(x: float, z: float, r: float, n: int = 28) -> list[tuple[float, float]]:
    """The foot of a hill: a round outline that is not quite a circle."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    q = r * (1 + 0.09 * np.sin(3 * a + x * 0.01) + 0.05 * np.sin(5 * a + z * 0.01))
    return [(x + np.cos(t) * p, z + np.sin(t) * p) for t, p in zip(a, q)]


HILLS = [around(3560, 2660, 1080), around(5200, 5600, 780), around(-2600, 3400, 690), around(-5200, 2300, 980)]
HORIZON = [(14500, 2400), (12000, 2600), (9800, 5600), (6400, 8300), (2600, 9700), (-1700, 9200), (-5000, 7900), (-7900, 4300), (-11800, 1500), (-14000, 1300)]


def keyhole(outline: list, holes: list[list]) -> list:
    """One outline with holes in it: a cut leads from the border to every hole and back along itself."""
    out = list(outline)
    for hole in holes:
        far = [(np.hypot(p[0] - q[0], p[1] - q[1]), i, j) for i, p in enumerate(outline) for j, q in enumerate(hole)]
        _, i, j = min(far)
        at = out.index(outline[i])
        out[at + 1:at + 1] = hole[j:] + hole[:j + 1] + [outline[i]]
    return out


def between(points: list, X: np.ndarray, Z: np.ndarray) -> np.ndarray:
    """Smooth surface near scattered heights: every one counts by its nearness."""
    top, low = np.zeros(X.shape), np.zeros(X.shape)
    for x, z, y in points:
        w = 1.0 / ((X - x) ** 2 + (Z - z) ** 2 + 90.0 ** 2) ** 1.5
        top += w * y
        low += w
    return top / low


class Here(Place):
    samples = (1280, 1248)
    levels = [dict(x0=-1700.0, z0=-1150.0, cell=2.0), dict(x0=-3000.0, z0=-2300.0, cell=6.0), dict(x0=-13000.0, z0=-9500.0, cell=20.0)]
    outside = 20.0
    ridges, streams = RIDGES | CORRIDOR, STREAMS
    # The ravine edge outside hairpin 2: nothing here may be higher, or the old piers disappear.
    tops = {'edge': [(-428, 0, 188), (-404, 10, 186), (-390, 40, 181)], 'abutment': [(-440, -75, 222), (-428, -48, 206)],
            # Ground under the five piers, up to the mouth of the tunnel.
            'piers': [(-380, -6, 190), (-361, 10, 183), (-341, 27, 175), (-321, 44, 178), (-301, 61, 184), (-287, 72, 188)],
            # The spur of the first hairpin has a broad back that carries terrace and road.
            'terrace': [(-990, -200, 180), (-952, -194, 208), (-912, -188, 232), (-880, -183, 236)],
            'nose': [(-985, -78, 152), (-930, -80, 183), (-878, -86, 190)],
            'bellevue_back': [(-935, -350, 236), (-855, -350, 276), (-790, -350, 262)]}
    wild = (60.0, 30.0)
    wander = 0.5
    # The composition is strict here: rivers carve ravines into the ribs, but the ribs keep their backs.
    erosion = dict(
        far=dict(steps=(110, 34), cut=0.042, head=1500.0, sigma=420.0, pull=0.075, soft=0.05, seed=5, rough=(16.0, 7.0)),
        middle=dict(steps=40, cut=0.038, head=800.0, sigma=90.0, pull=0.12, soft=0.06, detail=3.0, seed=6),
        near=dict(steps=24, cut=0.036, head=460.0, sigma=30.0, pull=0.15, soft=0.09, detail=0.8, seed=7),
    )
    rivers = [dict(line=RIVER, width=28.0)]
    flats = [keyhole(FOOT + HORIZON, HILLS)]
    lowest = 0.4
    # The land as designed lies below every window by itself; the bake would dig into the bowl and the legs below.
    views = []
    drops = [('left', 250, 400, 47), ('left', 485, 505, 58), ('left', 1580, 1640, 56), ('left', 1725, 1745, 51), ('left', 2220, 2290, 55),
             ('left', 2395, 2415, 51), ('right', 1040, 1230, 53), ('right', 1915, 1965, 49), ('right', 2055, 2075, 50)]
    crags = [dict(at=(-285, -105), r=45.0, hold=50), dict(at=(-775, -92), r=95.0, hold=48), dict(at=(-945, 45), r=45.0, hold=46),
             dict(at=(-470, 215), r=36.0, hold=48)]
    rills, vines = 0.75, 0.0
    slips = (8, 22, 14)
    pads = [
        dict(name='valve house', at=(-389.0, -323.0), half=(13.0, 11.0), y=331.0),
        dict(name='terrace', at=(-900.0, -184.0), half=(9.0, 8.0), y=232.4),
        dict(name='machine hall', at=(-806.0, 536.0), half=(48.0, 34.0), y=13.0),
        dict(name='switchyard', at=(-880.0, 556.0), half=(34.0, 24.0), y=12.0),
        dict(name='old station', at=(-640.0, 470.0), half=(20.0, 10.0), y=20.0),
    ]
    portals = [dict(start=(-277.3, 80.1), portal=(-262.0, 93.0), y=189.85, cover=9.0)]

    # ------------------------------------------------------------------ shape

    def design(self, land: kit.Land) -> None:
        self.corridor(land)

    def sculpt(self, land: kit.Land) -> None:
        self.corridor(land)
        if land.g.cell < 5:
            # The bed of the one ravine that still carries water: a step deeper than the ground beside it.
            X, Z = land.X, land.Z
            d, _ = distance_to(spline(STREAMS['khe_rang_cua'][3:], 2.0), X, Z, 12.0)
            d = np.where(np.isfinite(d), d, 12.0) + 0.5 * noise(land.g, 9, 71)
            land.h = (land.h - 0.8 * (1 - smoothstep(1.0, 3.4, d))).astype(np.float32)
            # Embankment of the old rack railway: from the hillside to its abutment, and the earth round the foot of the last pier.
            for line, half in (([(-462, -75, 210.5), (-452, -67, 211.6), (-436.4, -53.2, 212.2), (-431, -48.7, 210.0), (-425, -43.6, 205.5)], 3.2), ([(-303, 59, 184.0), (-299, 63, 184.4)], 3.4)):
                crest = spline(line, 1.0)
                d, k = distance_to(crest, X, Z, 34.0)
                y = np.append(crest[:, 2], 0.0)[k]
                d = np.where(np.isfinite(d), d, 1e3)
                worn = 0.5 * noise(land.g, 11, 72)
                land.h = np.maximum(land.h, y - 0.78 * np.maximum(0.0, d - half - worn) + 0.25 * worn).astype(np.float32)

    def corridor(self, land: kit.Land) -> None:
        """The mown strip under the pipes: level from side to side, its slope that of the pipes."""
        if land.g.cell > 10:
            return
        x, z = land.X - PIPE_AT[0], land.Z - PIPE_AT[1]
        u, v = x * PIPE_DIR[0] + z * PIPE_DIR[1], np.abs(x * PIPE_DIR[1] - z * PIPE_DIR[0])
        ground = np.interp(u, *np.array(PIPE, float).T) - STAND
        w = smoothstep(-160, -138, u) * (1 - smoothstep(700, 740, u)) * (1 - smoothstep(7.6, 18.0, v))
        for a, b in HANGING:
            w = w * (1 - smoothstep(a - 3, a + 3, u) * (1 - smoothstep(b - 3, b + 3, u)))
        land.h = (land.h + (ground - land.h) * w).astype(np.float32)

    # ------------------------------------------------------------------ the plain

    def flat_ground(self, g, shore: np.ndarray) -> np.ndarray:
        X, Z = g.mesh()
        canal = [(x, z, 10.2) for x, z, _ in spline([(x, z, 0) for x, z in CANAL], 90.0)]
        out = spline([(x, z, 0) for x, z in RIVER], 220.0)
        h = between(PLAIN + canal + [(x, z, 3.4) for x, z, _ in out], X[::2, ::2], Z[::2, ::2])
        h = g.coarser(2).resample_to(h.astype(np.float32), g)
        h = h + 0.5 * noise(g, 420, 13) + 0.25 * noise(g, 150, 14)
        # Gravel bars along the river, then a bank a man high.
        bar = 22.0 + 9.0 * noise(g, 260, 15)
        steep = np.clip(0.26 + 0.17 * noise(g, 330, 17) + 0.08 * noise(g, 110, 18), 0.06, 0.6)
        bank = 0.25 + 0.035 * np.minimum(shore, bar) + steep * np.maximum(0.0, shore - bar) + 0.12 * noise(g, 30, 16) * smoothstep(2, 10, shore)
        h = np.minimum(np.maximum(h, 2.2), bank)
        if g.cell < 5:
            # The canal along the foot of the mountain and the tailrace: level banks, a bed that holds their water.
            for line, level in ((CANAL, 9.0), (OUTFLOW, 7.0)):
                d, _ = distance_to(spline([(x, z, 0) for x, z in line], 3.0), X, Z, 40.0)
                d = np.where(np.isfinite(d), d, 40.0)
                h = h + (level + 0.55 - h) * (1 - smoothstep(4.5, 26.0, d)) * smoothstep(12, 30, shore)
                h = h - 1.5 * (1 - smoothstep(0.8, 3.0, d)) * smoothstep(8, 20, shore)
        return h.astype(np.float32)

    # ------------------------------------------------------------------ cover

    rock_slope = (43.0, 51.0)
    # The plain: parcels of fields, how near the water they lie, plantations. The ground shader draws them (terrain.ts).
    # `belt` is 1 in the pine forest, about a half where it thins out and 0 in the dry forest below.
    extra_masks = ('field', 'green', 'orchard', 'belt')
    canopy = (6.0, 4.0)

    def paint_rock(self, c, rock: np.ndarray) -> np.ndarray:
        # Boulders and bare ledges along the ravine beds, none where the plain begins.
        bed = smoothstep(0.62, 0.95, c.flow + 0.10 * c.n9) * smoothstep(9, 24, c.deg)
        # Ribs of rock look out of the grass of the lower slopes.
        ledge = smoothstep(1.25, 1.9, c.n9 * 0.8 + c.n30) * smoothstep(27, 36, c.deg) * (1 - smoothstep(170, 260, c.h))
        return np.maximum(rock, np.maximum(0.8 * bed, 0.7 * ledge)) * ~c.flat

    def paint(self, c, m: dict) -> None:
        X, Z = c.mesh()
        h, cell = c.h, c.g.cell
        plain = smoothstep(0.25, 0.75, gauss(c.flat.astype(np.float32), 9.0 / cell))
        hill = 1 - plain
        level = h + 15 * c.n170 + 8 * c.n30
        belt = 0.5 * smoothstep(80, 125, level) + 0.5 * smoothstep(150, 205, level)

        # The mountain: clearings of copper grass between the pines, more grass than trees below them.
        clear = smoothstep(0.55, 1.15, 0.8 * c.n170 + 0.55 * c.n90 + 0.2 * c.n30)
        gaps = smoothstep(-0.9, 1.1, c.n30 + 0.5 * c.n9)
        pine = 0.12 + 0.20 * gaps + 0.62 * clear
        middle = 0.46 + 0.28 * gaps + 0.25 * clear
        low = 0.42 + 0.30 * gaps + 0.20 * clear
        upper = smoothstep(0.5, 1.0, belt)
        grass = np.where(belt > 0.5, middle + (pine - middle) * upper, low + (middle - low) * smoothstep(0.0, 0.5, belt))
        # Wet ravines keep their bamboo and bushes.
        grass = grass * (1 - 0.8 * smoothstep(0.25, 0.6, c.flow))

        soil = m['soil']
        sand = np.zeros_like(h)
        rock = m['rock']
        if cell < 10:
            # West of the pipes the slope is cut over down to the stream of the bowl, east of them the forest stands dark.
            u = (X - PIPE_AT[0]) * PIPE_DIR[0] + (Z - PIPE_AT[1]) * PIPE_DIR[1]
            v = (X - PIPE_AT[0]) * PIPE_DIR[1] - (Z - PIPE_AT[1]) * PIPE_DIR[0]
            west = smoothstep(4, 10, -v) * (1 - smoothstep(150, 200, -v + 14 * c.n30)) * smoothstep(-150, -110, u) * (1 - smoothstep(250, 330, u + 12 * c.n30))
            grass = grass + (np.maximum(grass, 0.72 + 0.2 * gaps) - grass) * west
            east = smoothstep(9, 15, v + 1.5 * c.n9) * (1 - smoothstep(90, 150, v)) * smoothstep(-150, -110, u) * (1 - smoothstep(110, 160, u))
            grass = grass + (np.minimum(grass, 0.14) - grass) * east
            line = (1 - smoothstep(7.0, 10.0, np.abs(v) + 0.8 * c.n9)) * smoothstep(-150, -137, u) * (1 - smoothstep(705, 735, u))
            grass = grass + (0.80 - grass) * line
            rock = rock + (np.clip(0.10 + 0.22 * c.n9, 0, 0.5) - rock) * line
            soil = soil * (1 - line)

            road = c.road
            dist, k, d, o = c.beside(140.0)
            here = dist < 138
            s = road.s[k]
            wall = np.where(d < 0, road.wallLeft[k], road.wallRight[k])
            start = np.where(d < 0, road.start_left[k], road.start_right[k])
            behind = o - start
            # Below the open side only grass, scrub and young trees.
            open_side = here * (wall < 0.4) * smoothstep(1000, 1040, s) * (1 - smoothstep(55, 90, o + 9 * c.n30))
            grass = grass + (np.maximum(grass, 0.66 + 0.24 * gaps) - grass) * open_side
            # Needles lie on both edges of the upper leg.
            shade = here * (1 - smoothstep(930, 1000, s)) * (1 - smoothstep(5, 14, o + 2 * c.n30)) * upper
            grass = grass * (1 - 0.85 * shade)
            # Bare earth breaks off above the walls; the hand's breadth beside the asphalt is dust below hairpin 2.
            torn = here * (wall > 0.4) * (1 - smoothstep(0.8, 3.6, behind + 1.1 * c.n9)) * smoothstep(-1.2, 0.4, c.n30 + 0.6 * c.n9)
            soil = np.maximum(soil, 0.75 * torn)
            scar = here * (d > 0) * smoothstep(2660, 2674, s + 4 * c.n9) * (1 - smoothstep(2690, 2706, s + 4 * c.n9)) * (1 - smoothstep(9, 21, behind + 3 * c.n30))
            soil = np.maximum(soil, scar)
            dust = here * (wall < 0.4) * smoothstep(1480, 1600, s) * (1 - smoothstep(1.2, 3.4, o + 0.9 * c.n9))
            sand = np.maximum(sand, 0.72 * dust)

        # The plain.
        canal, _ = distance_to(spline([(x, z, 0) for x, z in CANAL], 12.0), X, Z, 700.0)
        water = np.minimum(c.shore, np.where(np.isfinite(canal), canal, 9e9))
        green = plain * (1 - smoothstep(300, 620, water + 90 * c.n90))
        gravel = (1 - smoothstep(13, 27, c.shore + 6 * c.n30 + 5 * c.n90)) * plain
        far_trees = noise(c.g, max(120.0, 3 * cell), 88) + 0.5 * noise(c.g, max(52.0, 2.2 * cell), 89)
        copse = smoothstep(1.25, 1.5, far_trees)
        # Trees along the river, bamboo and palms round the hamlets.
        copse = np.maximum(copse, smoothstep(18, 28, c.shore) * (1 - smoothstep(36, 60, c.shore + 9 * c.n30)) * smoothstep(0.1, 0.5, c.n90 + 0.3 * c.n30))
        for x, z, r in HAMLETS:
            copse = np.maximum(copse, 1 - smoothstep(r * 0.55, r, np.hypot(X - x, Z - z) + 14 * c.n30))
        yards = np.zeros_like(h)
        for p in self.pads[2:]:
            q = np.maximum(np.abs(X - p['at'][0]) - p['half'][0], np.abs(Z - p['at'][1]) - p['half'][1])
            yards = np.maximum(yards, 1 - smoothstep(0, 7, q))
        copse = copse * (1 - yards) * plain * (1 - gravel)
        orchard = np.zeros_like(h)
        for x, z, a, b in ORCHARDS:
            p, q = _turned(X - x, Z - z)
            orchard = np.maximum(orchard, 1 - smoothstep(-2, 2, np.maximum(np.abs(p) - a / 2, np.abs(q) - b / 2)))
        orchard = orchard * plain * (1 - gravel) * (1 - yards)
        # A border of rough grass between the fields and the foot of the mountain.
        rim = smoothstep(0.80, 0.995, plain)
        field = rim * (1 - gravel) * (1 - copse) * (1 - yards)

        m['grass'] = np.clip(hill * grass + plain * (1 - copse) * (1 - gravel) * (1 - 0.94 * yards), 0, 1) * (1 - np.clip(rock + soil + sand, 0, 1))
        m['sand'] = np.clip(np.maximum(sand, np.maximum(gravel, 0.94 * yards * plain)), 0, 1) * (1 - rock)
        m['soil'] = np.clip(soil, 0, 1) * (1 - rock) * (1 - m['sand']) * hill
        m['rock'] = np.clip(rock, 0, 1)
        m['flow'] = m['flow'] * hill
        m['field'] = field.astype(np.float32)
        m['green'] = green.astype(np.float32)
        m['orchard'] = orchard.astype(np.float32)
        m['belt'] = belt.astype(np.float32)


# Middle and radius of the hamlets, middle and size of the plantations (long side along the canal).
HAMLETS = [(-120, 760, 58), (470, 1010, 66), (1250, 1500, 95), (2100, 2050, 110), (-1500, 860, 80), (-3300, 900, 120), (-2100, 1500, 110), (600, 2300, 120),
           (-900, 2500, 130), (3000, 4200, 160), (-4300, 1600, 150), (300, 4300, 170), (1700, 3300, 140), (-2600, 4900, 180), (6200, 2600, 190)]
ORCHARDS = [(-430, 585, 120, 70), (-190, 655, 120, 80), (-330, 660, 100, 70), (-1050, 520, 150, 110), (150, 800, 180, 100), (900, 1130, 240, 130),
            (-1650, 560, 200, 90), (1500, 1980, 260, 170), (-450, 1500, 240, 150), (-1300, 1950, 300, 180), (350, 1650, 260, 140), (2700, 1500, 340, 160)]


def _turned(x: np.ndarray, z: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Along and across the canal: the fields lie this way."""
    return x * 0.947 + z * 0.321, z * 0.947 - x * 0.321
