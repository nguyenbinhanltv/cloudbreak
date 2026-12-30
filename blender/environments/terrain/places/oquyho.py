"""The land of the O Quy Ho pass: one mountain spine above a sea of clouds, two waterfalls, islands to the horizon.

World metres, x east, z south (north is -z), heights above the hidden valley floor. The surface of the clouds lies at 206:
what is lower only carries their foot. The numbers follow docs/WORLD_OQUYHO.md; `s` are metres along the road.
"""
from __future__ import annotations

import numpy as np
from scipy.ndimage import maximum_filter

import kit
from grids import distance_to, gauss, noise, smooth_max, smoothstep, splat, spline
from land import scatter_noise
from place import Place

RIDGES = {
    # The spine from the notch over the summit (P1, 500 m) to its end under the clouds.
    'spine': [(-392, -1008, 362), (-400, -965, 380), (-365, -895, 402), (-262, -805, 430), (-160, -750, 462), (-30, -715, 500),
              (10, -600, 452), (55, -480, 424), (110, -340, 404), (165, -190, 386), (220, -30, 360), (275, 130, 324),
              (330, 290, 286), (385, 450, 244), (440, 600, 196), (490, 740, 130), (530, 900, 50)],
    # North side of the notch; from s 1870 the road itself is the crest.
    'crest': [(-395, -1120, 392), (-320, -1108, 372), (-240, -1122, 358), (-160, -1165, 349), (-90, -1212, 342),
              (-45, -1222, 340.5), (-14, -1206, 341)],
    'north': [(-378, -1068, 364), (-395, -1120, 392), (-450, -1215, 450), (-545, -1340, 530), (-680, -1520, 640), (-900, -1800, 780),
              (-1250, -2150, 930), (-1700, -2500, 1080), (-2300, -2900, 1190), (-3100, -3300, 1120)],
    # Its spurs and gullies towards both sides: without them it would be one long roof.
    'north_1': [(-450, -1215, 450), (-520, -1222, 408), (-600, -1240, 345), (-700, -1236, 268), (-820, -1255, 180), (-930, -1270, 110)],
    'north_2': [(-545, -1340, 530), (-470, -1385, 470), (-395, -1445, 385), (-330, -1530, 285), (-280, -1620, 190), (-240, -1700, 110)],
    'north_3': [(-620, -1440, 590), (-720, -1430, 500), (-830, -1450, 390), (-950, -1440, 270), (-1080, -1470, 160)],
    'north_4': [(-680, -1520, 640), (-585, -1600, 545), (-500, -1700, 420), (-440, -1800, 300), (-390, -1900, 180)],
    'north_5': [(-450, -1215, 450), (-385, -1240, 398), (-330, -1290, 335), (-285, -1350, 268), (-250, -1420, 205), (-225, -1500, 130)],
    'tooth_foot': [(562, -1240, 272), (590, -1180, 215), (620, -1110, 140)],
    'khuyu': [(470, -1346, 333.5), (474, -1325, 332.5), (455, -1308, 331)],
    # West flank, in the shadow.
    'west_spur': [(-365, -895, 402), (-440, -918, 380), (-505, -925, 356), (-545, -922, 340), (-572, -920, 330)],
    'west_nose': [(-610, -930, 320), (-660, -925, 288), (-740, -915, 230), (-830, -900, 170), (-960, -880, 90)],
    'west_nose_n': [(-545, -1026, 329), (-600, -1062, 294), (-690, -1080, 232), (-800, -1090, 150)],
    'west_nose_s': [(-585, -838, 310), (-640, -800, 270), (-710, -760, 215), (-800, -720, 140)],
    'spur_2': [(-160, -750, 462), (-250, -728, 394), (-315, -718, 345), (-345, -716, 316)],
    'spur_1': [(55, -480, 424), (-50, -474, 346), (-115, -462, 300), (-155, -452, 279)],
    'spur_0': [(165, -190, 386), (75, -195, 318), (0, -190, 264)],
    'cape_0': [(-150, -250, 236), (-220, -250, 196), (-320, -250, 140)],
    'cape_1': [(-215, -440, 256), (-280, -430, 214), (-380, -415, 150)],
    'cape_2': [(-410, -690, 290), (-440, -655, 266), (-500, -620, 220), (-580, -590, 160)],
    'start_right': [(275, 130, 324), (160, 112, 272), (80, 108, 245)],
    'start_left': [(-22, 62, 229), (-90, 72, 190), (-180, 84, 136)],
    # The bowl and the falls.
    'fall_spur': [(-30, -715, 500), (-45, -790, 450), (-30, -855, 408), (-2, -920, 366), (38, -968, 330), (72, -990, 306)],
    'suon_long': [(-105, -1062, 307), (-20, -1117, 305), (56, -1144, 306), (150, -1165, 307), (240, -1200, 310)],
    'spur_s1': [(240, -1238, 320), (262, -1190, 309), (285, -1130, 305), (305, -1075, 307)],
    'gan_tuong_1': [(423, -1286, 328), (393, -1260, 326), (371, -1234, 322)],
    # Inside of the ridge before the hairpin: low, or it would hide the clouds and the path of the sun.
    'song_trong': [(250, -1262, 324), (290, -1272, 325), (335, -1288, 326), (375, -1304, 326), (412, -1316, 327), (440, -1322, 328)],
    'gan_tuong_2': [(338, -1166, 319), (330, -1130, 320), (325, -1091, 316), (319, -1067, 311), (303, -1049, 308)],
    'spur_s2': [(-30, -715, 500), (50, -740, 428), (125, -768, 364), (178, -798, 317)],
    # East flank, in the sun.
    'spur_s3': [(110, -340, 404), (200, -400, 340), (290, -432, 290), (330, -442, 266)],
    'spur_s4': [(220, -30, 360), (330, 20, 308), (430, 55, 262), (478, 75, 241)],
    'cape_e1': [(452, -1255, 320), (510, -1205, 280), (575, -1150, 220), (650, -1090, 145)],
    'cape_e2': [(352, -1040, 299), (410, -1015, 264), (480, -985, 215), (570, -950, 145)],
    'cape_e3': [(247, -822, 271), (310, -835, 230), (380, -850, 182), (480, -870, 115)],
    'cape_e4': [(396, -455, 235), (450, -470, 198), (540, -500, 135)],
    'cape_e5': [(418, -300, 226), (480, -320, 182), (560, -345, 125)],
    'cape_e6': [(492, -28, 217), (560, -66, 172), (640, -110, 115)],
    'finish_spur': [(275, 130, 324), (380, 150, 292), (470, 180, 268), (545, 216, 259), (600, 262, 252), (640, 320, 250),
                    (690, 400, 248), (745, 508, 240), (800, 620, 206), (860, 760, 150), (940, 940, 60)],
    # The two shelves of the hamlet, low enough for its walls to be seen from the road.
    'nen_ban': [(478, 28, 226.5), (492, 58, 227.2), (508, 88, 228), (528, 120, 229), (545, 150, 230)],
    'nen_ban_tren': [(456, 60, 233), (474, 95, 235), (494, 128, 237)],
    # Foot of the slopes under the clouds.
    'chan_bac': [(-150, -1430, 200), (-60, -1500, 135), (150, -1550, 110), (330, -1590, 100), (520, -1580, 90)],
    'chan_dong': [(760, -600, 80), (720, -350, 80), (760, -60, 90), (840, 170, 100), (930, 430, 90)],
    'chan_tay': [(-430, -150, 110), (-380, 100, 110), (-230, 330, 110)],
    'chan_nam': [(-60, 430, 110), (100, 520, 90), (270, 640, 70), (430, 800, 50)],
}

TOPS = {'p1': [(-70, -735, 489), (-30, -715, 500), (10, -692, 486)]}

STREAMS = {
    'khe_rung': [(-60, -590, 392), (-150, -600, 344), (-225, -628, 305), (-243, -650, 300), (-256, -648, 279), (-274, -627, 274),
                 (-330, -590, 248), (-420, -560, 212), (-520, -540, 170)],
    'khe_reu': [(-300, -795, 398), (-370, -805, 350), (-418, -822, 320), (-434, -817, 303), (-448, -803, 299), (-485, -758, 270),
                (-545, -700, 225), (-620, -650, 180)],
    'thac_bac': [(8, -792, 420), (52, -832, 396), (98, -858, 376)],
    'suoi_bac': [(158, -903, 282), (186, -921, 279), (230, -935, 262), (300, -940, 232), (380, -935, 205), (500, -920, 150),
                 (700, -880, 60), (1000, -820, 0)],
    'long_chao': [(-322, -1021, 334), (-292, -978, 320), (-240, -945, 310), (-130, -960, 302), (-20, -1000, 296), (70, -1014, 291),
                  (140, -965, 286), (158, -903, 282)],
    'khe_vach': [(292, -1258, 324), (332, -1212, 315), (368, -1188, 312), (430, -1150, 280), (520, -1100, 215), (640, -1040, 140)],
    'thac_to': [(40, -640, 418), (110, -650, 372), (170, -655, 324)],
    'suoi_to': [(212, -655, 267), (246, -661, 256), (310, -690, 228), (390, -730, 190), (520, -780, 130)],
    'khe_ben': [(215, -125, 352), (290, -135, 298), (370, -146, 240), (418, -155, 217), (480, -180, 200), (620, -230, 120)],
    'bac_1': [(60, -1262, 332), (80, -1340, 262), (100, -1420, 202), (130, -1560, 110)],
    'bac_2': [(262, -1328, 328), (250, -1400, 258), (238, -1480, 202), (230, -1620, 110)],
    'bac_3': [(-440, -1300, 432), (-385, -1345, 360), (-335, -1410, 282), (-300, -1480, 214), (-270, -1560, 140)],
    'bac_4': [(-560, -1430, 520), (-500, -1500, 435), (-430, -1580, 330), (-370, -1680, 215), (-330, -1780, 130)],
    'tay_2': [(-520, -1300, 470), (-620, -1330, 390), (-740, -1345, 285), (-880, -1360, 170), (-1000, -1370, 90)],
    'tay_1': [(-455, -1085, 340), (-560, -1115, 285), (-680, -1135, 212), (-840, -1150, 120)],
}

# ------------------------------------------------------------------ far away

# Height of the floor between the ranges: 140 m under the clouds.
DEEP = 62.0

# Ranges as (line, slope in degrees near the crest, how long the foot runs out: 1 = a plain roof, 2 = a long concave foot).
FAR = {
    'north': (RIDGES['north'][3:], 38, 1.7),
    'north_b': ([(-1700, -2500, 1080), (-1500, -3400, 860), (-1100, -4300, 700), (-900, -5400, 560), (-700, -6600, 380)], 36, 1.7),
    'north_e': ([(-900, -1800, 780), (-560, -2050, 560), (-240, -2260, 360), (20, -2420, 215)], 36, 1.6),
    # Fansipan in the south, long and calm, with two spurs that come forward.
    'fansipan': ([(-3200, 4300, 980), (-2200, 4900, 1150), (-1200, 5300, 1240), (-300, 5600, 1320), (600, 5750, 1390), (1300, 6050, 1260),
                  (2100, 6500, 1080), (2900, 7100, 850), (3700, 7900, 600), (4600, 8900, 420)], 37, 1.6),
    'fansipan_1': ([(600, 5750, 1390), (700, 4900, 930), (850, 4200, 620), (950, 3500, 380), (1000, 3000, 190)], 36, 1.6),
    'fansipan_2': ([(-1200, 5300, 1240), (-900, 4300, 760), (-700, 3400, 420), (-650, 2800, 200)], 36, 1.6),
    'fansipan_3': ([(2100, 6500, 1080), (2700, 5700, 640), (3100, 5000, 360), (3300, 4500, 200)], 36, 1.6),
    'west': ([(-2600, -600, 640), (-2900, 400, 700), (-2800, 1500, 620), (-2400, 2600, 560), (-3200, 4300, 980)], 36, 1.6),
    'west_n': ([(-2300, -2900, 1190), (-2700, -1900, 860), (-2600, -600, 640)], 36, 1.6),
    # Two paper-thin ranges behind the sun, one more in the north-east and in the south-east.
    'sun_1': ([(11200, -8800, 380), (12100, -6400, 520), (12900, -3900, 470), (13500, -1300, 540), (13700, 900, 500), (13600, 3300, 590),
               (13100, 5700, 520), (12300, 8300, 610), (11400, 10800, 480)], 34, 1.4),
    'sun_2': ([(13800, -9800, 640), (15000, -6200, 560), (15600, -2400, 640), (15700, 1500, 600), (15500, 5000, 660), (14700, 9200, 620)], 34, 1.4),
    'north_far': ([(-3000, -8900, 760), (-900, -9500, 900), (1500, -9900, 820), (3900, -9400, 930), (6200, -8700, 700), (8300, -8300, 560),
                   (10400, -8600, 420)], 36, 1.5),
    'south_far': ([(5200, 9400, 640), (7000, 9000, 760), (8800, 9300, 690), (10400, 9900, 560)], 35, 1.5),
    # Islands: short ranges with several heads and an arm to one side, no cones.
    'a': ([(1840, -2900, 214), (1950, -2790, 322), (2080, -2680, 300), (2190, -2600, 418), (2270, -2540, 486), (2350, -2495, 402), (2470, -2425, 338),
           (2560, -2370, 356), (2690, -2270, 228)], 47, 1.4),
    'a_arm': ([(2270, -2540, 470), (2200, -2430, 372), (2090, -2330, 300), (2010, -2210, 212)], 46, 1.4),
    'b': ([(4260, -2760, 224), (4460, -2600, 352), (4600, -2500, 392), (4730, -2370, 508), (4820, -2270, 636), (4900, -2205, 540), (5000, -2110, 566), (5110, -2040, 448),
           (5300, -1900, 338), (5490, -1780, 215)], 46, 1.4),
    'b_arm': ([(4820, -2270, 620), (4700, -2130, 440), (4580, -2010, 352), (4500, -1860, 214)], 46, 1.4),
    'c': ([(8040, -1500, 260), (8160, -1100, 372), (8200, -760, 442), (8250, -450, 548), (8260, -200, 430), (8240, 60, 402), (8330, 480, 280)], 44, 1.4),
    'c_arm': ([(8250, -450, 530), (8020, -330, 404), (7820, -180, 236)], 44, 1.4),
    'd': ([(1660, 1450, 236), (1760, 1560, 318), (1840, 1655, 356), (1920, 1720, 284), (2030, 1820, 232)], 46, 1.4),
    'e': ([(1700, 2840, 226), (1800, 2930, 330), (1920, 3000, 442), (2010, 3060, 352), (2100, 3120, 366), (2230, 3210, 226)], 46, 1.4),
    'f': ([(5760, 2440, 230), (5950, 2540, 380), (6100, 2600, 494), (6230, 2630, 404), (6370, 2670, 420), (6640, 2820, 232)], 45, 1.4),
    # Wooded heads that just come through: they give the distance over the clouds a scale. None below the sun.
    'g': ([(1290, -1700, 212), (1370, -1660, 238), (1450, -1650, 216)], 40, 1.4),
    'h': ([(3050, -1560, 226), (3170, -1500, 276), (3330, -1490, 232)], 44, 1.4),
    'i': ([(1330, 640, 210), (1420, 700, 244), (1500, 790, 214)], 42, 1.4),
    'j': ([(3450, 1650, 240), (3600, 1720, 330), (3790, 1760, 262)], 45, 1.4),
}

# Ngu Chi Son, the five fingers: where its blade runs, west to east; `saw` gives it teeth.
SAW = [(1750, -4640), (1960, -4460), (2170, -4280), (2300, -4170), (2560, -3950), (2830, -3720), (3090, -3500), (3250, -3360)]

# ------------------------------------------------------------------ the falls

# Water of the Silver Falls: brook, lip, three steps, pool. The heights are those of the rock.
THAC_BAC = [(8, -792, 420), (52, -832, 396), (84, -851, 381), (98, -858, 375.6), (112, -865.5, 331.5), (128, -873, 330.6), (134, -876.5, 329.6),
            (146, -884, 297), (151, -889, 295.6), (157, -898, 282.2), (166, -909, 281.4)]
# Rim of its cliff, from the north side of the amphitheatre to the road below it; the gorge lies on the left.
RIM_BAC = [(26, -978, 334), (52, -944, 349), (72, -905, 366), (86, -876, 375), (98, -858, 376), (115, -838, 376), (142, -822, 361), (170, -818, 338),
           (196, -812, 312)]
# The same for the second fall, 57 m, slender.
THAC_TO = [(40, -640, 418), (110, -650, 372), (150, -654, 339), (172, -655, 323.6), (184, -655.5, 294), (190, -655.8, 292.5), (203, -656, 267.6), (216, -656, 266.4)]
RIM_TO = [(168, -745, 316), (162, -712, 326), (166, -680, 328), (172, -655, 324), (170, -630, 334), (164, -604, 345), (170, -575, 338)]

# The course of every brook the driver sees, downstream: the bed is cut into the finished land (src/tracks/oquyho/streams.ts).
BROOKS = [
    # line, half width of the bed, depth
    ([(8, -792), (52, -832), (84, -851), (97, -857.5)], 1.7, 0.9),
    ([(-322, -1021), (-292, -978), (-240, -945), (-130, -960), (-20, -1000), (70, -1014), (122, -986), (146, -945), (160, -920)], 1.1, 0.6),
    ([(40, -640), (110, -650), (150, -654), (170, -655)], 1.2, 0.8),
    # From the pool to the bridge, and the brook that comes down through the fog forest at s 690.
    ([(163, -906), (166, -909), (174, -914.5), (181, -918.5)], 2.6, 0.5),
    ([(-150, -600), (-190, -614), (-225, -628), (-243, -650), (-254, -648)], 1.2, 0.7),
]

# ------------------------------------------------------------------ building ground

PADS = [
    # Ranger house, stalls beside the grid, stele, lookout.
    dict(name='ranger', at=(42, 60), half=(6.5, 6.5), y=233.6),
    dict(name='stele', at=(-313, -1064.5), half=(2.5, 2.5), y=343.2),
    dict(name='lookout', at=(-250, -1121), half=(3.2, 3.2), y=359.4),
    # The hamlet.
    dict(name='house_1', at=(487, 49), half=(6.5, 6.5), y=227.3, bank=0.5), dict(name='house_2', at=(483, 80), half=(6, 6), y=233.2, bank=0.5),
    dict(name='house_3', at=(511, 89), half=(7, 7), y=228.2, bank=0.5), dict(name='house_4', at=(510, 120), half=(5.5, 5.5), y=233.6, bank=0.5),
    dict(name='house_5', at=(535, 130), half=(5, 5), y=229.4, bank=0.5),
]

# Where the mountain is bare: ridge, bowl, notch. Outside grows forest.
OPEN = [(-396, -1004), (-384, -1060), (-352, -1092), (-330, -1150), (-240, -1172), (-150, -1232), (-60, -1290), (60, -1312), (170, -1336), (290, -1392),
        (420, -1452), (520, -1456), (590, -1400), (596, -1300), (560, -1236), (486, -1206), (430, -1176), (392, -1120), (352, -1030), (296, -972),
        (238, -944), (196, -950), (150, -972), (96, -1000), (52, -1000), (20, -968), (-40, -900), (-90, -850), (-160, -842), (-220, -880),
        (-300, -930), (-352, -950)]


class Here(Place):
    # The saw of the five fingers lies in the middle grid; the far one reaches from the west wall to the ranges behind the sun.
    samples = (1120, 1408)
    levels = [dict(x0=-1020.0, z0=-1860.0, cell=2.0), dict(x0=-2980.0, z0=-5080.0, cell=6.0), dict(x0=-6000.0, z0=-13900.0, cell=20.0)]
    ridges, tops, streams = RIDGES, TOPS, STREAMS
    wander = 0.3
    wild = (0.0, 0.0)
    lowest = 40.0
    outside = 40.0
    soil = dict(hold=36.0, vary=(3.0, 2.0), least=30.0, most=43.0, bands=12.0)
    crags = [
        dict(at=(-380, -1040), r=60, hold=68), dict(at=(525, -1350), r=60, hold=74), dict(at=(100, -865), r=75, hold=76),
        dict(at=(190, -655), r=45, hold=72), dict(at=(20, -735), r=120, hold=58), dict(at=(-150, -790), r=80, hold=56),
        dict(at=(-330, -905), r=60, hold=54), dict(at=(-470, -1240), r=90, hold=58),
        # The islands stand steeper than their size would let them.
        dict(at=(2300, -2530), r=560, hold=62), dict(at=(4900, -2230), r=900, hold=62), dict(at=(8230, -450), r=1100, hold=60),
        dict(at=(1840, 1650), r=380, hold=60), dict(at=(1980, 3040), r=480, hold=60), dict(at=(6150, 2620), r=700, hold=60),
        dict(at=(3180, -1500), r=300, hold=60), dict(at=(3600, 1720), r=360, hold=60),
    ]
    erosion = dict(Place.erosion, far=dict(Place.erosion['far'], pull=0.08))
    # Thin soil on schist: the crests are narrow.
    crests, rills = 0.35, 1.0
    # Below the road the land drops away at once: clouds, not a dam, fill the picture.
    fills = 18.0
    views = []
    cuts = [('left', 1366, 1484, 70), ('right', 1390, 1476, 70), ('left', 2378, 2440, 72), ('right', 2850, 2944, 64), ('right', 3006, 3070, 68),
            ('right', 3400, 3620, 62)]
    drops = [('left', 780, 810, 48), ('left', 1040, 1170, 46), ('left', 1960, 1990, 44), ('left', 2190, 2380, 56), ('left', 2380, 2470, 64),
             ('left', 2800, 2950, 56), ('left', 3530, 3620, 50), ('left', 4390, 4540, 54)]
    pads = PADS
    rock_slope = (48.0, 56.0)
    grass_line = (3000.0, 4000.0)
    vines = 0.35
    slips = (7, 22, 26)
    # Wet ground and rock (fog side, spray), and the dry turf of the ridge.
    extra_masks = ('damp', 'turf')
    walls = True
    clouds = 206.0
    # The intro of the track: in over the clouds, past the falls, down to the grid.
    eyes = [((1240, 286, -900), (815, 374, -1085)), ((330, 322, -985), (276, 312, -962)), ((-66, 258, -202), (-21, 239, -64))]

    # ------------------------------------------------------------------ shapes

    def design(self, land: kit.Land) -> None:
        if land.g.cell > 30:
            ranges(land)
        self.shapes(land)

    def sculpt(self, land: kit.Land) -> None:
        if land.g.cell > 5:
            crest_heights(land)
        self.shapes(land)
        land.meet_road()
        if land.g.cell < 3:
            # The rubble the rivers have left at the foot of the big fall is gone: pool, blocks and brook lie open.
            pool(land, (160, -904), 9.0, 281.2, (151, -889), (0.707, -0.707))
            for line, half, depth in BROOKS:
                brook(land, line, half, depth)

    def shapes(self, land: kit.Land) -> None:
        if land.g.cell > 5:
            five_fingers(land)
        if land.g.cell < 10:
            cliff(land, RIM_BAC, THAC_BAC, 376.0, 282.0, [(0, 0), (14, 45), (33, 46.4), (46, 79), (52, 80.4), (62, 94)],
                  [(0, 0), (9, 31), (14, 33), (27, 68), (33, 71), (46, 94)], buttress=7.0, seed=410)
            cliff(land, RIM_TO, THAC_TO, 324.0, 267.0, [(0, 0), (12, 30), (18, 31.5), (31, 56), (42, 57.5)],
                  [(0, 0), (9, 28), (13, 30), (25, 57)], buttress=5.0, seed=430)
            # The ridge is a causeway in the sky: no knoll may stand between the driver and the clouds.
            falls_away(land, 1510, 2345, 'right', [(0, -0.3), (8, -1.6), (22, -5.5), (45, -12), (75, -20), (120, -24)])
            falls_away(land, 1860, 2350, 'left', [(0, -0.3), (5, -1.4), (14, -6.5), (30, -17), (55, -34), (90, -58), (120, -72)])
            falls_away(land, 2480, 2780, 'left', [(0, -0.3), (6, -2.5), (20, -11), (45, -27), (80, -48)])
            # Two low shelves above the bank for the hamlet: nothing stands between the road and its houses.
            falls_away(land, 3890, 4200, 'right', [(0, 3.1), (5, 3.4), (18, 5.0), (34, 7.0), (38, 10.0), (50, 12.0), (62, 20.0), (90, 42.0)])
        if land.g.cell < 3:
            tooth(land)

    def build(self, g, h: np.ndarray) -> np.ndarray:
        if g.cell > 5:
            return h
        X, Z = g.mesh()
        uneven = noise(g, 11, 67)
        # The upper houses first: the banks of the lower ones are cut out of theirs.
        for p in sorted(self.pads, key=lambda p: -p['y']):
            q = np.hypot(np.maximum(np.abs(X - p['at'][0]) - p['half'][0], 0), np.maximum(np.abs(Z - p['at'][1]) - p['half'][1], 0))
            near = q < 40
            # Level ground, a cut bank above it, a short fill below, then the slope as it was.
            room = (p.get('bank', 0.95) + 0.12 * uneven) * q + 0.03 * np.maximum(0, q - 5) ** 2
            h = np.where(near, np.clip(h, p['y'] - room, p['y'] + room), h)
        return h.astype(np.float32)

    # ------------------------------------------------------------------ cover

    def paint_rock(self, ground, rock: np.ndarray) -> np.ndarray:
        X, Z = ground.mesh()
        if ground.level == 2:
            return rock
        # The cliffs of the falls are bare from rim to foot, their sides hold bushes.
        for line, r in ((THAC_BAC[3:], 26.0), (THAC_TO[3:], 15.0)):
            d, _ = distance_to(spline(line, 2.0), X, Z, 90.0)
            d = np.where(np.isfinite(d), d, 90.0)
            rock = np.maximum(rock, (1 - smoothstep(r * 0.7, r * 1.25, d + 5 * ground.n30)) * smoothstep(30, 44, ground.deg + 4 * ground.n9))
        # Slabs coming out of the turf of the ridge.
        slabs = smoothstep(1.55, 1.95, ground.n30 + 0.7 * ground.n9) * smoothstep(12, 24, ground.deg) * self.bare(ground)
        return np.maximum(rock, 0.9 * slabs)

    def bare(self, ground) -> np.ndarray:
        """1 on ridge, bowl and notch, where nothing grows higher than a man."""
        g = ground.g
        inside = gauss(g.polygon(OPEN).astype(np.float32), 9.0 / g.cell)
        inside = smoothstep(0.35, 0.65, inside + 0.10 * ground.n30 + 0.05 * ground.n9)
        # The forest of the north flank climbs to y 320 in the gullies and stays lower on the noses.
        X, Z = ground.mesh()
        north = smoothstep(-1160, -1230, Z + 0.24 * X)
        return inside * (1 - north * (1 - smoothstep(296, 318, ground.h + 7 * ground.n30 + 160 * np.clip(ground.crest_small, -0.1, 0.1))))

    def paint(self, ground, masks: dict) -> None:
        X, Z = ground.mesh()
        h, deg, n30, n90, n170 = ground.h, ground.deg, ground.n30, ground.n90, ground.n170
        bare = self.bare(ground) if ground.level < 2 else np.zeros(ground.g.shape, np.float32)
        # Grass and dwarf bamboo on the summit; forest climbs its north side in the gullies.
        top = smoothstep(436, 470, h + 14 * n30 + 260 * np.clip(ground.crest, -0.12, 0.12)) * (1 - smoothstep(700, 1000, np.hypot(X + 30, Z + 700)))
        # On the sunny side a third of the slope is open, on the noses first. The west flank is closed forest.
        sun = smoothstep(-60, 120, X - 0.32 * (Z + 700)) * smoothstep(-1300, -1150, Z)
        noses = smoothstep(0.35, 1.2, 0.8 * n170 + 0.55 * n90 + 0.4 * n30 + 9 * ground.crest) * sun
        west = 1 - smoothstep(-80, 60, X - 0.32 * (Z + 700))
        grass = masks['grass'] * (1 - 0.92 * west * (1 - bare)) * np.where(ground.level == 2, 0.5, 1.0)
        # High on the far mountains the forest thins out into bamboo and rock.
        high = smoothstep(900, 1250, h + 60 * n170) * 0.7
        grass = np.maximum.reduce([grass, bare, top, 0.85 * noses, high])
        # A few dark thickets stand in the hollows of the bowl.
        thicket = smoothstep(0.7, 1.3, n90 + 0.6 * n30 - 22 * ground.crest_small) * bare * (1 - smoothstep(330, 345, h))
        grass = grass * (1 - 0.85 * thicket) * (1 - masks['rock'])
        masks['grass'] = grass
        masks['vine'] = masks['vine'] * (1 - bare)
        masks['turf'] = np.clip(np.maximum(bare, top), 0, 1)
        # Fog forest: all of the west flank up to the notch. Spray: round the falls and down the gorge.
        damp = west * (1 - bare) * (1 - smoothstep(520, 640, h)) * smoothstep(-1230, -1120, Z)
        if ground.level < 2:
            for line, r in ((THAC_BAC[3:] + [(186, -921, 0), (230, -935, 0)], 34.0), (THAC_TO[3:] + [(246, -661, 0)], 20.0)):
                d, _ = distance_to(spline(line, 2.0), X, Z, 140.0)
                damp = np.maximum(damp, 1 - smoothstep(r * 0.45, r * 1.5, np.where(np.isfinite(d), d, 140.0) + 5 * n30))
            # Two fresh slides: ochre below the road at s 3560 to 3590, a small one above the wall at s 2672.
            for line, w in (([(404, -385, 0), (418, -386, 0), (438, -390, 0), (462, -396, 0), (486, -402, 0)], 11.0),
                            ([(322, -1150, 0), (331, -1149, 0), (343, -1148, 0)], 6.0)):
                p = spline(line, 2.0)
                d, i = distance_to(p, X, Z, 60.0)
                t = np.minimum(i, len(p) - 1) / (len(p) - 1)
                scar = 1 - smoothstep(0.5, 1.0, np.where(np.isfinite(d), d, 60.0) / (w * (0.65 + 0.6 * np.sin(np.pi * np.clip(t, 0.05, 1)))) + 0.22 * n30 + 0.16 * ground.n9)
                masks['soil'] = np.maximum(masks['soil'], scar * (1 - 0.5 * t))
                masks['rock'] = masks['rock'] * (1 - scar)
                masks['grass'] = masks['grass'] * (1 - scar)
        masks['damp'] = np.clip(damp, 0, 1)
        # Nobody ever sees what lies deep under the clouds.
        for name in masks:
            masks[name] = masks[name] * smoothstep(120, 150, h)


# ------------------------------------------------------------------ tools of this place

def far_lines() -> list[tuple[str, np.ndarray, float, float]]:
    """The ranges of FAR as points (x, z, height), slope, foot. Lines drawn by hand are too smooth: long ones wander, and
    their crest rises and falls."""
    out = []
    for name, (line, slope, foot) in FAR.items():
        p = spline(line, 20.0)
        at = lambda wave, seed: scatter_noise(p[:, 0], p[:, 1], wave, seed)
        long = 1.0 if len(p) > 110 else 0.22
        ends = np.minimum(1.0, np.minimum(np.arange(len(p)), np.arange(len(p))[::-1]) / 25.0) if name == 'north' else 1.0
        p[:, 0] += long * ends * (110 * at(1500, 701) + 46 * at(520, 702))
        p[:, 1] += long * ends * (110 * at(1500, 711) + 46 * at(520, 712))
        p[:, 2] = DEEP + (p[:, 2] - DEEP) * (1 + ends * (0.05 * at(900, 723) + 0.05 * at(330, 724) + 0.035 * at(150, 725)))
        out.append((name, p, slope, foot))
    return out


def ranges(land: kit.Land) -> None:
    """All country more than some 500 m from the road: ranges that rise from one deep floor, so that only they stand out of
    the clouds. The rivers give them their valleys afterwards."""
    out = DEEP + 16 * land.noise(1700, 721) + 8 * land.noise(600, 722)
    for _, p, slope, foot in far_lines():
        tan = np.tan(np.radians(slope))
        reach = (p[:, 2].max() - DEEP) * foot / tan
        d, i = distance_to(p, land.X, land.Z, reach)
        near = np.isfinite(d)
        high = np.where(near, p[np.minimum(i, len(p) - 1), 2] - DEEP, 1.0)
        q = np.where(near, np.clip(d * tan / (high * foot), 0, 1), 1.0)
        out = smooth_max(out, DEEP + high * (1 - q) ** foot, 26.0)
    road = distance_to(np.stack([land.road.x, land.road.z], 1)[::10], land.X, land.Z)[0]
    away = smoothstep(430, 980, road)
    land.h = (land.h + (out - land.h) * away).astype(np.float32)


def crest_heights(land: kit.Land) -> None:
    """The rivers have worn the ranges down; this lifts them back to their height, with all their valleys."""
    p = np.vstack([p for _, p, _, _ in far_lines()])
    road = np.stack([land.road.x, land.road.z], 1)[::20]
    p = p[land.g.contains(p[:, 0], p[:, 1], 60)]
    p = p[distance_to(road, p[:, 0], p[:, 1])[0] > 620]
    if not len(p):
        return
    # Everything above the deep floor grows by the same share: valleys and spurs keep their shape.
    size = max(3, int(110 / land.g.cell) | 1)
    lift = np.zeros(land.g.shape, np.float32)
    for sigma in (300.0, 120.0):
        now = maximum_filter((land.h - DEEP) * np.exp(lift), size)
        want = np.log(np.maximum(p[:, 2] - DEEP, 20) / np.maximum(land.g.sample(now, p[:, 0], p[:, 1]), 20))
        mean, has = splat(land.g, p[:, 0], p[:, 1], np.clip(want, -0.5, 1.1))
        share = gauss(has.astype(np.float32), sigma / land.g.cell)
        # A single line counts fully up to about one sigma to its side.
        full = np.exp(-0.5) * land.g.cell * min(1.0, land.g.cell / 20.0) / (np.sqrt(2 * np.pi) * sigma)
        lift = lift + gauss(mean * has, sigma / land.g.cell) / np.maximum(share, 1e-6) * smoothstep(0, 1, share / full)
    lifted = np.where(land.h > DEEP, DEEP + (land.h - DEEP) * np.exp(lift), land.h)
    # Nothing changes where the finer grid begins and where the coarser one takes over: their heights agree there.
    inner = Here.levels[0 if land.g.cell < 10 else 1]
    size = [n * inner['cell'] / 2 for n in Here.samples]
    out = np.hypot(*[np.maximum(np.abs(v - inner[k] - half) - half, 0) for v, k, half in ((land.X, 'x0', size[0]), (land.Z, 'z0', size[1]))])
    w = smoothstep(40, 420, out)
    if land.g.cell < 10:
        i, j = (np.minimum(np.arange(n), np.arange(n)[::-1]) * land.g.cell for n in (land.g.nx, land.g.nz))
        w = w * smoothstep(90, 480, np.minimum(i[None, :], j[:, None]))
    land.h = (land.h + (lifted - land.h) * w).astype(np.float32)


def saw() -> np.ndarray:
    """The crest of the five fingers every 6 m: x, z, height. Each tooth leans to one side and carries smaller ones."""
    line = np.array(SAW, np.float64)
    walk = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line[:, :2], axis=0).T))])
    fine = np.arange(0, walk[-1], 6.0)
    x, z = np.interp(fine, walk, line[:, 0]), np.interp(fine, walk, line[:, 1])
    random = np.random.default_rng(5)
    y = np.interp(fine, [0, 220, 480, 1000, 1500, 1900, walk[-1]], [520, 700, 800, 890, 830, 700, 500])
    # The fingers: metres along, height, reach to each side, how blunt the top is. Two pairs lean on each other, one stands
    # alone, the last is broken off; nothing repeats, or the blade looks like a crown.
    fingers = [(300, 842, 150, 120, 0.7), (505, 948, 190, 75, 0.3), (610, 985, 60, 190, 0.8), (985, 1112, 300, 130, 0.45), (1120, 1040, 60, 170, 0.75), (1452, 925, 150, 60, 0.2),
               (1530, 884, 60, 230, 0.9), (1810, 742, 90, 120, 0.5)]
    base = y.copy()
    for at, top, left, right, blunt in fingers:
        q = np.where(fine < at, (at - fine) / left, (fine - at) / right)
        sharp = np.interp(q, [0, 0.10, 0.22, 0.40, 0.58, 0.72, 1.0], [0, 0.09, 0.32, 0.45, 0.72, 0.80, 1.0])
        # A blunt one keeps its height for a while and then breaks off.
        flat = np.interp(q, [0, 0.16, 0.30, 0.38, 0.62, 0.72, 1.0], [0, 0.03, 0.12, 0.42, 0.55, 0.86, 1.0])
        side = sharp + (flat - sharp) * blunt
        y = np.maximum(y, np.where(q < 1, top - (top - base + 20) * side, 0))
    # Small pinnacles in families, with quiet stretches between them.
    at = 40.0
    while at < walk[-1] - 60:
        left, right = random.uniform(10, 40, 2)
        q = np.where(fine < at, (at - fine) / left, (fine - at) / right)
        y = y + random.uniform(5, 30) * np.maximum(0, 1 - q)
        at += random.uniform(16, 44) if random.random() < 0.65 else random.uniform(90, 190)
    rough = gauss_line(random.normal(size=len(fine)), 1.0) * 5 + gauss_line(random.normal(size=len(fine)), 4) * 16
    return np.stack([x, z, y + rough], 1)


def five_fingers(land: kit.Land) -> None:
    """A saw blade of rock: teeth with upright faces, chimneys below the notches, forest on the long slopes at their feet."""
    p = saw()
    # The blade is not straight: every tooth stands a little out of the line.
    p[:, 0] += 30 * np.sin(np.arange(len(p)) / 21.0)
    p[:, 1] -= 30 * np.sin(np.arange(len(p)) / 21.0 + 0.5)
    d, i = distance_to(p[:, :2], land.X, land.Z, 1100.0)
    near = np.isfinite(d)
    if not near.any():
        return
    i = np.minimum(i, len(p) - 1)
    crest = p[i, 2]
    mean = gauss_line(p[:, 2], 22)[i]
    q = np.where(near, d, 1100.0)
    # Buttresses come down from the teeth, chimneys from the notches between them.
    folds = 0.55 * np.abs(land.noise(170, 501)) + 0.4 * np.abs(land.noise(70, 502)) + 0.2 * land.noise(30, 503) - 0.5
    tall = np.clip((crest - mean) / 110.0, -1, 1)
    v = np.maximum(0, q + (54 * folds - 30 * tall) * smoothstep(3, 60, q))
    walk = np.arange(0, 1200, 2.0)
    # A face of 78 and 60 degrees in turn, about 260 m high, then forest at 42 degrees, running out in a long foot.
    face = np.interp(walk, [0, 26, 44, 70, 92, 1300], [0, 118, 146, 238, 272, 272 + 1208 * 0.90])
    low = np.minimum(1.25, np.maximum(0.55, (mean - 420) / 380))
    drop = np.interp(v, walk, face) * low
    base = np.maximum(mean - 272 * low - DEEP, 1.0)
    rest = np.maximum(0, drop - 272 * low)
    shape = np.where(rest > 0, DEEP + base * (1 - np.clip(rest / (base * 1.6), 0, 1)) ** 1.6 + (crest - mean) * (1 - smoothstep(0, 160, rest)), crest - drop)
    along = i * 6.0
    ends = smoothstep(0, 160, along) * (1 - smoothstep(len(p) * 6 - 160, len(p) * 6, along))
    if land.eroded:
        # The rivers have made the slopes below; only the faces are drawn again.
        mix = (1 - smoothstep(0, 90, rest)) * near * ends
        land.h = (land.h + (np.maximum(shape, land.h - 40) - land.h) * mix).astype(np.float32)
    else:
        mix = near * ends * (1 - smoothstep(900, 1100, q))
        land.h = (land.h + np.maximum(shape - land.h, 0) * mix).astype(np.float32)
    land.stand(near & (rest < 60) & (ends > 0.1))


def gauss_line(y: np.ndarray, sigma: float) -> np.ndarray:
    from scipy.ndimage import gaussian_filter1d
    return gaussian_filter1d(y, sigma, mode='nearest')


def cliff(land: kit.Land, rim, water, top: float, foot: float, steps, wall, *, buttress: float, seed: int) -> None:
    """The rock behind a waterfall: an amphitheatre whose rim is given as a line, with the open side on its left. `steps` is
    the profile under the lip, (metres out, metres down), `wall` the one further away. It shrinks with the height of the rim,
    is folded into buttresses and broken by leaning joints. Along the water it is exactly the profile, so that the fall is clean."""
    d, along, length, y = land.from_line(rim, 170.0)
    near = np.isfinite(d)
    if not near.any():
        return
    out, down = np.array(steps, np.float64).T
    q = np.where(near, -d, 170.0)
    axis, _ = distance_to(spline(water, 1.0), land.X, land.Z, 60.0)
    axis = np.where(np.isfinite(axis), axis, 60.0)
    free = smoothstep(4.0, 15.0, axis)
    fold = 0.75 * np.abs(land.noise(48, seed)) + 0.5 * np.abs(land.noise(21, seed + 1)) + 0.2 * land.noise(9, seed + 2) - 0.62
    # Joints lean across the face; blocks have broken out along them.
    lean = 0.75 * along + 1.1 * q
    blocks = 1.3 * np.sin(2 * np.pi * lean / 23.0 + 1.5 * land.noise(70, seed + 3)) + 0.7 * np.sin(2 * np.pi * lean / 9.5 + land.noise(40, seed + 4))
    size = np.clip((y - foot) / (top - foot), 0.12, 1.15)
    size = size * (1 - free) + np.clip(size * (1 + 0.05 * land.noise(60, seed + 5)), 0.1, 1.2) * free
    # A lower rim has a shorter face; the ledges of its steps do not run round as level shelves.
    squeeze = 0.45 + 0.55 * size
    v = q / squeeze + (buttress * fold + 0.8 * blocks + 3.0 * land.noise(90, seed + 6)) * free * smoothstep(-6, 6, q)
    fine = np.arange(-12.0, out[-1] + 60, 0.5)
    # Edges as round as the grid needs them, else a rim shows its samples as teeth.
    drop = gauss_line(np.interp(fine, out, down), 0.55 * land.g.cell / 0.5)
    far = gauss_line(np.interp(fine, *np.array(wall, np.float64).T), 0.55 * land.g.cell / 0.5)
    side = smoothstep(9.0, 26.0, axis)
    # Its ledges climb and sink along the wall, so that no shelf runs all the way round.
    climb = 2.6 * land.noise(75, seed + 7) + 1.4 * land.noise(28, seed + 8)
    face = np.interp(v, fine, drop) * (1 - side) + np.interp(v + climb * free, fine, far) * side
    shape = y - face * size + np.where(q < 0, -0.16 * q, 0.0)
    ends = smoothstep(0, 42, along) * (1 - smoothstep(length - 42, length, along))
    # Behind the rim the land takes over soon, before the foot the floor of the gorge does.
    w = smoothstep(-34, -5, q) * (1 - smoothstep(out[-1] * squeeze + 2, out[-1] * squeeze + 24, q)) * ends * near
    if land.eroded:
        w = w * smoothstep(-12, -2, q)
    # In front of the wall it only cuts, so that the slopes above road and pool stay as they are.
    new = np.where(q > out[-1] * squeeze, np.minimum(shape, land.h), shape)
    h = land.h + (new - land.h) * w
    soft = gauss(h.astype(np.float32), 0.75)
    land.h = (h + (soft - h) * smoothstep(0.05, 0.4, w) * (0.35 + 0.65 * free)).astype(np.float32)
    land.stand((w > 0.06) & (q > -6))


def falls_away(land: kit.Land, start: float, end: float, side: str, profile) -> None:
    """Keeps the land beside a stretch of road below a profile: (metres from the barrier, height above the road)."""
    road = land.road
    k = np.arange(road.index(start), road.index(end) + 1, 3)
    sign = -1.0 if side == 'left' else 1.0
    e = (road.e_left if sign < 0 else road.e_right)[k]
    p = np.stack([road.x[k] + sign * road.right_x[k] * e, road.z[k] + sign * road.right_z[k] * e], 1)
    far, rise = np.array(profile, np.float64).T
    d, i = distance_to(p, land.X, land.Z, far[-1])
    near = np.isfinite(d)
    i = np.minimum(i, len(k) - 1)
    beyond = ((land.X - p[i, 0]) * road.right_x[k][i] + (land.Z - p[i, 1]) * road.right_z[k][i]) * sign
    q = np.where(near, d, far[-1])
    # The brink is no ruler line: noses reach out, hollows bite in.
    limit = road.y[k][i] + np.interp(q * (1 + 0.16 * np.clip(land.noise(60, 481), -1.6, 1.6) * smoothstep(3, 20, q)), far, rise)
    ends = smoothstep(0, 60, i * 3.0) * (1 - smoothstep((len(k) - 1) * 3.0 - 60, (len(k) - 1) * 3.0, i * 3.0))
    w = ends * (1 - smoothstep(0.6 * far[-1], far[-1], q)) * (near & (beyond > 0))
    land.h = (land.h + np.minimum(limit - land.h, 0) * w).astype(np.float32)


def tooth(land: kit.Land) -> None:
    """The lone rock at the end of the ridge: a fin with a broken crest, upright towards the road, sheer to the east."""
    line = [(503, -1398, 339), (511, -1393, 350), (519, -1387, 353), (523, -1382, 360), (527, -1376, 358), (529, -1371, 346), (530.5, -1366, 347), (532, -1360, 366),
            (533.5, -1353, 362), (534.5, -1346, 364), (535, -1339, 353), (535, -1332, 356), (535, -1325, 344), (534.5, -1315, 342), (536, -1300, 329)]
    p = spline(line, 1.0)
    d, i = distance_to(p, land.X, land.Z, 90.0)
    near = np.isfinite(d)
    if not near.any():
        return
    i = np.minimum(i, len(p) - 1)
    ahead = np.gradient(p[:, :2], axis=0)
    # Seen along the line, the road lies on the right.
    right = (land.Z - p[i, 1]) * ahead[i, 0] - (land.X - p[i, 0]) * ahead[i, 1]
    walk = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(line)[:, :2], axis=0).T))])
    crest = np.interp(np.linspace(0, walk[-1], len(p)), walk, [q[2] for q in line])
    # Upright joints split it into blocks of 4 to 9 m. Each has its own height and its own slanting top, and stands in or out of the face.
    random = np.random.default_rng(23)
    joints, at = [0], 0.0
    while at < len(p) - 1:
        at += random.uniform(4, 9)
        joints.append(min(len(p), int(at)))
    out = np.zeros(len(p))
    for a, b in zip(joints[:-1], joints[1:]):
        if b <= a:
            continue
        k = np.arange(a, b)
        level = crest[k].max() + random.uniform(-2.5, 1.0)
        crest[k] = 0.35 * crest[k] + 0.65 * (level - np.abs(random.uniform(0.15, 0.7)) * (k - a if random.random() < 0.6 else b - 1 - k))
        out[k] = random.uniform(-1.6, 1.6)
    crest, out = gauss_line(crest, 0.7), gauss_line(out, 0.7)
    q = np.where(near, d, 90.0) + np.where(near, 0.9 * land.noise(17, 451) + 0.8 * land.noise(8, 452) + out[i], 0)
    q = np.maximum(q, 0)
    road = np.interp(q, [0, 2.0, 4.5, 6.5, 9.5, 13.0, 20.0], [0, 1.6, 10.0, 12.0, 24.0, 28.0, 30.0])
    east = np.interp(q, [0, 2.5, 6.0, 13.0, 17.0, 30.0, 48.0, 80.0], [0, 1.5, 15.0, 42.0, 47.0, 80.0, 104.0, 134.0])
    fall = np.where(right > 0, road, east)
    ends = np.clip(np.minimum(i, len(p) - 1 - i) / 10.0, 0, 1)
    shape = crest[i] - fall - (1 - ends) * q * 0.6
    h = np.where(near & (q < 78), np.maximum(land.h, shape), land.h)
    raised = h > land.h + 0.05
    land.h = h.astype(np.float32)
    land.stand(raised & (q < 40))


def pool(land: kit.Land, at, radius: float, floor: float, foot, ahead) -> None:
    """Clears the ground before a fall down to its pool: level within `radius`, then rising to all sides. `foot` is where the
    face ends and `ahead` the way the water goes on; behind that line nothing changes."""
    x, z = land.X - at[0], land.Z - at[1]
    q = np.hypot(x, z) * (1 + 0.10 * np.clip(land.noise(22, 471), -1.5, 1.5)) - radius
    out = np.maximum(q, 0)
    cap = floor + 0.42 * out + 0.016 * out * out + 0.5 * np.clip(land.noise(9, 472), -1, 1) * smoothstep(0, 6, out)
    before = (land.X - foot[0]) * ahead[0] + (land.Z - foot[1]) * ahead[1]
    w = smoothstep(-2, 5, before) * (1 - smoothstep(20, 34, out))
    land.h = (land.h + np.minimum(cap - land.h, 0) * w).astype(np.float32)


def brook(land: kit.Land, line, half: float, depth: float) -> None:
    """Cuts a bed into the land along the course of a brook. Its floor never climbs."""
    p = spline([(x, z, 0.0) for x, z in line], 1.0)
    ground = np.min([land.g.sample(land.h, p[:, 0] + dx, p[:, 1] + dz) for dx, dz in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))], axis=0)
    floor = np.minimum.accumulate(gauss_line(ground, 2.0)) - depth
    d, i = distance_to(p, land.X, land.Z, 16.0)
    near = np.isfinite(d)
    i = np.minimum(i, len(p) - 1)
    q = np.maximum(0, np.where(near, d, 16.0) - half)
    ends = np.clip(np.minimum(i, len(p) - 1 - i) / 5.0, 0, 1)
    banks = floor[i] + 0.5 * q + 0.09 * q * q + (1 - ends) * depth
    land.h = np.where(near, np.minimum(land.h, banks), land.h).astype(np.float32)
