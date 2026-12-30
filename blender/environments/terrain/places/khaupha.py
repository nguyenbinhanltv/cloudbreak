"""The land of Khau Pha: one big bowl of rice terraces with soft soil mountains around it.

World metres, x east, z south (north is -z), heights above the lowest valley floor far in the south. The numbers follow
docs/WORLD_KHAUPHA.md. The steps of the terraces are no part of the bake: src/tracks/khaupha/ builds them on this land, so
inside of their outlines it stays smooth. `COURSES` are the brooks as they finally run; the game draws the water along them.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import LinearNDInterpolator, PchipInterpolator

import kit
from grids import Grid, distance_to, fit, gauss, noise, smooth_max, smooth_min, smoothstep, spline
from land import scatter_noise
from place import Place

# ------------------------------------------------------------------ lines: (x, z, height)

RIDGES = {
    'khau_pha': [(-250, -2700, 780), (-235, -2350, 585), (-205, -2050, 410), (-175, -1800, 275), (-150, -1560, 186), (-88, -1380, 130),
                 (-20, -1282, 102), (34, -1236, 92), (88, -1212, 104), (130, -1150, 119)],
    'khau_pha_w': [(-250, -2700, 780), (-700, -2560, 690), (-1200, -2300, 560), (-1750, -1950, 470), (-2400, -1500, 450),
                   (-3100, -900, 520)],
    'doi_giua': [(130, -1150, 119), (205, -1040, 112), (285, -900, 103), (335, -740, 96), (355, -560, 91), (350, -380, 85),
                 (330, -200, 76), (302, -20, 66), (275, 180, 53), (262, 380, 38), (275, 560, 24), (310, 720, 11)],
    'mui_doi': [(330, -200, 76), (245, -265, 68), (165, -318, 60), (112, -345, 53)],
    'spur_tay': [(-1200, -1050, 400), (-900, -960, 310), (-600, -950, 235), (-380, -965, 180), (-220, -945, 140), (-110, -900, 110),
                 (-20, -850, 92), (50, -812, 81), (94, -792, 73.5)],
    'doi_tay': [(-900, -960, 310), (-860, -650, 255), (-800, -350, 215), (-770, 0, 190), (-760, 350, 160), (-720, 700, 115),
                (-640, 1050, 70), (-560, 1400, 30)],
    'doi_tay_1': [(-860, -650, 255), (-600, -600, 175), (-380, -570, 112), (-230, -540, 72)],
    'doi_tay_2': [(-770, 0, 190), (-540, 30, 118), (-360, 50, 70), (-230, 60, 42)],
    'bac': [(-250, -2700, 780), (150, -2650, 700), (550, -2600, 630), (950, -2650, 590), (1350, -2700, 600), (1750, -2600, 610)],
    'bac_1': [(150, -2650, 700), (200, -2330, 480), (250, -2050, 320), (300, -1820, 205), (340, -1650, 137), (362, -1545, 100),
              (376, -1488, 82)],
    'bac_2': [(550, -2600, 630), (610, -2280, 410), (650, -2020, 250), (672, -1820, 160), (684, -1660, 105), (688, -1560, 78),
              (686, -1506, 62)],
    'bac_3': [(950, -2650, 590), (985, -2330, 385), (1000, -2060, 225), (990, -1880, 140), (965, -1730, 85), (945, -1630, 58),
              (932, -1582, 50)],
    'mam_xoi': [(946, -1477, 64.5), (957, -1470, 66), (968, -1463, 64.5)],
    'dong': [(1750, -2600, 540), (1690, -2250, 420), (1650, -1950, 340), (1610, -1680, 372), (1600, -1440, 300), (1620, -1230, 275),
             (1650, -980, 338), (1680, -720, 280), (1700, -480, 205), (1690, -240, 240), (1650, 60, 175), (1600, 400, 120),
             (1500, 800, 75), (1350, 1200, 36), (1250, 1500, 20)],
    'dong_1': [(1610, -1680, 372), (1470, -1660, 255), (1340, -1640, 160), (1230, -1620, 90), (1165, -1600, 50)],
    'dong_2': [(1620, -1230, 275), (1460, -1240, 180), (1320, -1255, 108), (1190, -1265, 62), (1105, -1265, 49), (1020, -1262, 44),
               (955, -1262, 37)],
    'dong_3': [(1650, -980, 338), (1480, -930, 212), (1350, -890, 116), (1220, -865, 55), (1130, -850, 30)],
    'dong_4': [(1690, -240, 240), (1520, -250, 142), (1370, -260, 66), (1240, -262, 28), (1160, -262, 19)],
}

TOPS = {
    'sung_troi': [(-420, -2760, 690), (-330, -2725, 752), (-250, -2700, 786), (-170, -2690, 748), (-70, -2675, 712)],
    'dong_vai': [(1600, -1580, 350), (1612, -1690, 376), (1630, -1800, 355)],
}

STREAMS = {
    'suoi_tay': [(-620, -1720, 380), (-460, -1450, 240), (-320, -1270, 165), (-200, -1150, 124), (-112, -1045, 97), (-48, -972, 82),
                 (-4, -918, 74.5), (38, -890, 71), (86, -880, 68.5), (134, -868, 66.5), (182, -836, 63.5), (212, -775, 60.5),
                 (206, -695, 57), (172, -628, 53.5), (107, -582, 50.6), (58, -540, 47.5), (18, -468, 44), (-30, -380, 39.5),
                 (-72, -270, 35), (-98, -140, 31), (-108, 0, 27.5), (-116, 150, 24), (-100, 320, 20), (-20, 520, 14.5), (130, 700, 8.5),
                 (290, 820, 5), (410, 880, 2.6)],
    'khe_nho': [(-330, -735, 150), (-250, -742, 120), (-130, -708, 90), (-20, -668, 68), (64, -646, 58), (130, -648, 56),
                (188, -655, 55.4)],
    'suoi_lim': [(1560, -2300, 230), (1420, -2060, 135), (1300, -1860, 78), (1200, -1700, 50), (1135, -1590, 36), (1108, -1490, 28),
                 (1080, -1420, 24), (1030, -1385, 21.3), (967, -1379, 19.8), (915, -1386, 18.6), (872, -1364, 17.6), (850, -1310, 16.7),
                 (840, -1235, 15.9), (850, -1150, 15.1), (872, -1070, 14.4), (880, -970, 13.7), (868, -860, 12.9), (852, -740, 12.0),
                 (850, -620, 11.2), (862, -500, 10.3), (880, -380, 9.5), (895, -260, 8.7), (905, -120, 7.9), (905, 40, 7.0),
                 (860, 200, 6.0), (740, 420, 4.8), (570, 680, 3.4), (410, 880, 2.6), (330, 1100, 1.6), (250, 1500, 0.6), (180, 2100, 0)],
    'khe_giua': [(430, -2300, 400), (455, -2080, 290), (485, -1880, 180), (508, -1720, 108), (520, -1640, 80.5), (521.4, -1588, 73.4), (521.6, -1584, 73.0),
                 (522, -1579, 65.6), (522, -1562, 61),
                 (530, -1500, 52), (556, -1420, 41), (610, -1340, 30), (690, -1290, 22.5), (765, -1282, 18.8), (842, -1262, 16.2)],
    'khe_dau': [(92, -1296, 80), (150, -1290, 70), (235, -1275, 59), (345, -1262, 47), (470, -1262, 35), (590, -1275, 27),
                (690, -1290, 22.5)],
    'khe_2': [(770, -2250, 350), (790, -2030, 205), (800, -1840, 110), (806, -1650, 64), (811, -1506, 45.5), (822, -1445, 30),
              (842, -1390, 19.6), (872, -1364, 17.6)],
    'khe_dong_1': [(1560, -1440, 250), (1390, -1430, 120), (1250, -1428, 55), (1140, -1425, 32), (1082, -1420, 24.2)],
    'khe_dong_2': [(1560, -1080, 220), (1390, -1060, 108), (1240, -1030, 46), (1110, -985, 25.5), (1030, -968, 20.5), (967, -963, 18),
                   (920, -962, 15.6), (880, -955, 13.7)],
    'khe_dong_3': [(1600, -600, 190), (1420, -580, 90), (1260, -555, 36), (1080, -540, 19), (1010, -536, 15.3), (954, -535, 13.2),
                   (905, -530, 11.6), (861, -525, 10.5)],
    'khe_dong_4': [(1560, 80, 100), (1380, 90, 40), (1200, 100, 17), (1050, 110, 10.5), (908, 110, 6.8)],
}

FAR = {
    'xa_dong_1': [(3200, -4300, 880), (3150, -3500, 700), (3250, -2900, 760), (3200, -2300, 560), (3300, -1700, 640), (3250, -1100, 500),
                  (3300, -500, 590), (3200, 300, 430), (3050, 1300, 470), (2900, 2200, 360), (2700, 3000, 400)],
    'xa_dong_2': [(5400, -6000, 1450), (5500, -4300, 1180), (5650, -3000, 1290), (5500, -2000, 980), (5650, -1100, 1120), (5550, 300, 860),
                  (5500, 1500, 960), (5200, 3000, 700), (5000, 4200, 760)],
    'xa_dong_3': [(9200, -9000, 1900), (9500, -5500, 1650), (9500, -3200, 1980), (9400, -1500, 1600), (9400, 500, 1820),
                  (9100, 3500, 1350), (8600, 7000, 1200)],
    'xa_nam_1': [(-1700, 3300, 300), (-900, 4000, 390), (-300, 4600, 340)],
    'xa_nam_1b': [(1100, 4300, 360), (1700, 3700, 430), (2700, 3000, 400)],
    'xa_nam_2': [(-3500, 6500, 620), (-1500, 7400, 720), (-200, 7900, 540), (1100, 8000, 640), (2600, 7400, 760), (4600, 6400, 700)],
    'xa_nam_3': [(-6000, 11000, 950), (-2000, 12500, 1150), (500, 12900, 880), (2500, 12800, 1080), (6500, 11000, 1150)],
    'xa_tay_1': [(-3100, -900, 500), (-3000, 300, 440), (-2900, 1500, 410), (-2500, 2500, 340), (-1700, 3300, 300)],
    'xa_tay_2': [(-6500, -4000, 1000), (-6800, -1500, 840), (-6900, 800, 740), (-6600, 3200, 800), (-5600, 5600, 740)],
    'xa_bac_1': [(-1750, -4600, 1100), (-250, -4900, 1240), (1300, -5000, 1120), (3200, -4300, 880)],
    'xa_bac_2': [(-6500, -4000, 1000), (-4500, -7500, 1700), (-500, -8800, 2000), (3000, -8200, 1750), (5400, -6000, 1450)],
}

TERRACES = {
    'A': dict(step=1.0, low=24, high=48, outline=[(-10, 270), (-90, 280), (-102, 150), (-94, 0), (-84, -140), (-58, -268), (-16, -376),
        (32, -460), (70, -470), (52, -400), (28, -300), (14, -200), (2, -90), (-14, 20), (-26, 130)]),
    'B': dict(step=1.2, low=24, high=96, outline=[(-124, 250), (-122, 0), (-112, -140), (-86, -275), (-44, -385), (4, -476), (44, -548),
        (80, -572), (40, -610), (-40, -622), (-140, -640), (-250, -655), (-330, -560), (-350, -330), (-360, -60), (-340, 240)]),
    'C': dict(step=1.4, low=44, high=88, outline=[(76, 130), (74, 60), (86, -60), (76, -180), (88, -285), (170, -330), (240, -285),
        (306, -210), (290, -60), (262, 60), (170, 140)]),
    'D': dict(step=1.4, low=56, high=106, outline=[(150, -470), (172, -560), (200, -625), (236, -690), (240, -790), (206, -862),
        (150, -905), (110, -940), (150, -1030), (214, -1010), (280, -890), (326, -740), (344, -560), (320, -430), (230, -410)]),
    'E': dict(step=1.6, low=80, high=168, outline=[(30, -1285), (45, -1290), (103, -1365), (190, -1414), (288, -1433), (352, -1450),
        (348, -1560), (310, -1700), (240, -1760), (120, -1690), (0, -1590), (-80, -1480), (-60, -1370)]),
    'E2': dict(step=1.6, low=60, high=128, outline=[(452, -1532), (500, -1558), (547, -1562), (608, -1528), (676, -1500), (676, -1600),
        (650, -1720), (560, -1740), (470, -1660)]),
    'F': dict(step=1.4, low=17, high=90, outline=[(66, -1306), (103, -1365), (190, -1414), (288, -1433), (382, -1464), (445, -1520),
        (480, -1548), (522, -1562), (574, -1550), (620, -1518), (684, -1482), (763, -1490), (811, -1505), (816, -1450), (838, -1392),
        (864, -1360), (842, -1300), (832, -1230), (842, -1140), (800, -1090), (680, -1075), (540, -1045), (420, -1010), (330, -985),
        (240, -1040), (165, -1130), (104, -1218), (74, -1262)]),
    'G': dict(step=1.8, low=20, high=66, outline=[(957, -1533), (978, -1527), (996, -1516), (1007, -1499), (1012, -1480), (1010, -1461),
        (1003, -1444), (992, -1429), (978, -1412), (957, -1394), (930, -1395), (903, -1407), (881, -1426), (870, -1455), (870, -1485),
        (881, -1514), (910, -1526), (934, -1532)]),
    'H': dict(step=2.0, low=30, high=212, outline=[(1090, -1560), (1160, -1700), (1300, -1790), (1440, -1800), (1520, -1650),
        (1490, -1440), (1520, -1250), (1560, -1040), (1480, -860), (1330, -740), (1200, -740), (1120, -820), (1090, -930), (1060, -1090),
        (1010, -1190), (1100, -1190), (1240, -1190), (1250, -1330), (1110, -1330), (1095, -1400), (1125, -1480)]),
    'I': dict(step=0.8, low=12, high=31, outline=[(945, -1172), (978, -1096), (981, -1023), (976, -973), (967, -873), (958, -774),
        (952, -674), (957, -574), (971, -475), (986, -376), (1001, -277), (1015, -179), (1030, -80), (1050, 59), (1240, 60), (1270, -120),
        (1250, -360), (1240, -560), (1200, -740), (1120, -820), (1090, -930), (1060, -1090), (1010, -1180)]),
    'J': dict(step=0.8, low=8, high=25, outline=[(926, -1172), (960, -1096), (964, -1023), (960, -973), (951, -873), (942, -774),
        (936, -674), (941, -574), (955, -475), (970, -376), (985, -277), (999, -179), (1014, -80), (1034, 59), (914, 60), (913, -120),
        (903, -260), (888, -380), (870, -500), (858, -620), (860, -740), (876, -860), (888, -970), (880, -1070), (860, -1140)]),
    'K': dict(step=1.2, low=8, high=74, outline=[(840, -1130), (864, -1065), (872, -970), (860, -860), (844, -740), (842, -620),
        (854, -500), (872, -380), (887, -260), (897, -120), (896, 40), (850, 195), (735, 410), (600, 520), (520, 380), (490, 100),
        (470, -150), (480, -400), (470, -640), (450, -850), (540, -1020), (680, -1055), (790, -1080)]),
}

# Water that runs in a bed of its own: width in metres along the line, as (share of the way, width). `bank` is how far the
# little valley around it reaches before the land has its own way again.
BROOKS = {
    'suoi_tay': dict(width=[(0, 2.0), (0.27, 3.0), (0.47, 3.6), (0.55, 4.4), (1, 5.0)], bank=16.0, meander=2.6),
    'suoi_lim': dict(width=[(0, 2.5), (0.12, 4.0), (0.25, 5.0), (0.31, 7.0), (0.5, 8.0), (1, 9.0)], bank=20.0, meander=3.4),
    'khe_nho': dict(width=[(0, 1.0), (1, 1.1)], bank=9.0, meander=1.6, swing=8.0),
    'khe_giua': dict(width=[(0, 1.2), (1, 1.7)], bank=11.0, meander=1.8, swing=9.0),
    'khe_dau': dict(width=[(0, 0.7), (1, 0.9)], bank=8.0, meander=1.8, swing=5.0),
    'khe_2': dict(width=[(0, 1.0), (1, 1.1)], bank=9.0, meander=1.5, swing=9.0),
    'khe_dong_1': dict(width=[(0, 1.3), (1, 1.6)], bank=10.0, meander=1.8, swing=10.0),
    'khe_dong_2': dict(width=[(0, 1.3), (1, 1.6)], bank=10.0, meander=1.8, swing=10.0),
    'khe_dong_3': dict(width=[(0, 1.3), (1, 1.6)], bank=10.0, meander=1.8, swing=10.0),
    'khe_dong_4': dict(width=[(0, 1.0), (1, 1.1)], bank=9.0, meander=1.5, swing=8.0),
}
# Where a line may not wander: under bridges and in culverts, and the lip and pool of the small fall above khe Giua's culvert.
FIRM = [(107, -582, 60), (182, -836, 30), (114, -873, 60), (86, -880, 40), (967, -1379, 70), (64, -646, 45), (522, -1562, 50), (811, -1506, 50),
        (967, -963, 45), (954, -535, 45)]

# Irrigation ditches: (x, z, height of the water).
DITCHES = {
    'muong_tren': [(212, -700, 58.5), (208, -660, 58.0), (193, -623, 57.5), (175, -587, 57.1), (154, -554, 56.6), (150, -519, 56.1),
                   (160, -480, 55.6), (158, -440, 55.1), (146, -402, 54.7), (130, -366, 54.2), (115, -329, 53.7), (114, -289, 53.2),
                   (117, -249, 52.7), (119, -209, 52.3), (124, -169, 51.8)],
    'muong_bat': [(540, -1520, 55.6), (558, -1511, 55.4), (576, -1503, 55.3), (595, -1495, 55.2), (613, -1488, 55.1), (632, -1480, 55.0),
                  (651, -1474, 54.8)],
    'muong_lim': [(1106, -960, 25.8), (1093, -922, 25.7), (1068, -891, 25.5), (1047, -858, 25.4), (1047, -818, 25.2), (1054, -779, 25.0),
                  (1073, -743, 24.9), (1092, -708, 24.7), (1110, -672, 24.6), (1125, -635, 24.4)],
}

# The knoll Mam Xoi: height of the ground 55 m from its middle by angle (0 = east, 90 = south), then the foot in the south-west.
KNOLL = dict(at=(957.0, -1470.0), top=65.5,
             ring=[(-90, 47), (-45, 45), (0, 42), (40, 38.5), (75, 35), (95, 33.5), (130, 31), (165, 31), (200, 37), (235, 45), (270, 47)])

# Fresh slips: middle, half width, half length, direction down the slope in degrees (0 = east, 90 = south).
SLIPS = [dict(at=(560, -1880), half=(26, 48), down=90), dict(at=(870, -1950), half=(18, 34), down=80), dict(at=(1500, -480), half=(22, 42), down=170)]

# Level ground the size of a yard: villages and hamlets, field huts (x, z, half width).
YARDS = (
    [(9, 128, 6), (11, 102, 6), (18, 75, 6), (20, 47, 6), (27, 18, 6), (30, -16, 6), (37, -49, 6), (32, 118, 6), (39, 90, 6), (39, 61, 6),
     (48, 33, 6), (49, 1, 6), (58, -30, 6)]
    + [(-186, 60, 6), (-196, 92, 6), (-178, -10, 6), (-206, 24, 6), (-228, 70, 6), (-190, -48, 6)]
    + [(985, -1238, 6), (1008, -1244, 6), (1031, -1236, 6), (1054, -1248, 6), (992, -1264, 6), (1016, -1268, 6), (1040, -1272, 6),
       (1064, -1272, 6), (1002, -1290, 6), (1028, -1296, 6), (1086, -1254, 6), (1084, -1284, 6), (1110, -1268, 6), (952, -1281, 6),
       (953, -1262, 5), (953, -1246, 5), (954, -1228, 5)]
    + [(77, -1456, 6), (100, -1489, 6), (138, -1487, 6), (162, -1519, 6), (200, -1512, 6), (111, -1519, 6), (176, -1545, 6)]
    + [(1196, -1246, 6), (1214, -1268, 6), (1232, -1250, 6), (1240, -1282, 6), (1256, -1262, 6), (1274, -1244, 6), (1282, -1276, 6),
       (1300, -1258, 6)]
    + [(-6, -1259, 13)]
)

PINES = [(120, -1165), (150, -1120), (196, -1060), (230, -1000), (262, -940), (285, -890), (310, -820), (330, -750), (340, -680), (352, -600),
         (356, -540), (352, -460), (350, -380), (338, -300), (330, -230), (318, -150), (306, -60), (296, 20), (284, 110), (272, 200)]


def wandering(table: dict, amount: float = 1.0) -> dict:
    """Far ranges are no straight lines between their summits: they swing to and fro and rise and fall."""
    out = {}
    for name, line in table.items():
        p = spline(line, 60.0)
        at = lambda wave, seed: scatter_noise(p[:, 0], p[:, 1], wave, seed)
        # The ends, where ranges meet, stay.
        i = np.arange(len(p))
        free = amount * smoothstep(0, 10, np.minimum(i, i[::-1]))
        x = p[:, 0] + free * (120 * at(1500, 71) + 55 * at(560, 72))
        z = p[:, 1] + free * (120 * at(1500, 73) + 55 * at(560, 74))
        y = p[:, 2] * (1 + free * np.clip(0.07 * at(1000, 75) + 0.045 * at(420, 76), -0.17, 0.17))
        out[name] = list(zip(x, z, y))
    return out


def course(name: str, step: float = 4.0) -> np.ndarray:
    """A brook as it runs, downstream: (x, z, height of the water, width) every `step` metres. It never climbs."""
    q = BROOKS[name]
    line = np.array(STREAMS[name], float)
    p = spline(line, step)
    walk = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])
    # Heights: monotonous through the given ones.
    near = distance_to(p, line[:, 0], line[:, 1])[1]
    y = PchipInterpolator(walk[near], line[:, 2])(walk)
    ahead = np.gradient(p[:, :2], axis=0)
    ahead /= np.hypot(*ahead.T)[:, None]
    seed = 400 + 5 * list(BROOKS).index(name)
    at = lambda wave, k: scatter_noise(walk, np.zeros_like(walk), wave, seed + k)
    # Broad swings and small bends, none of them where the line has to lie exactly.
    quiet = np.min([smoothstep(0.35 * r, r, np.hypot(p[:, 0] - x, p[:, 1] - z)) for x, z, r in FIRM], axis=0)
    quiet = quiet * smoothstep(0, 40, walk) * smoothstep(0, 40, walk[-1] - walk)
    off = q['meander'] * quiet * (at(58, 0) + 0.4 * at(26, 1)) + q.get('swing', 0.0) * quiet * (at(190, 2) + 0.5 * at(95, 4))
    share, width = np.array(q['width'], float).T
    x, z = p[:, 0] - ahead[:, 1] * off, p[:, 1] + ahead[:, 0] * off
    return np.column_stack([x, z, y, np.interp(walk / walk[-1], share, width)])


def inside(g, outline) -> np.ndarray:
    return g.polygon(outline)


def bowl(road) -> tuple[Grid, np.ndarray]:
    """The land of the document around the fields: flat between its ridges, brooks and the road, corners rounded.

    Heights of the levels, ditches and sight lines were calculated on exactly this surface, so the fields have to keep it.
    """
    if not hasattr(road, 'bowl_of_khaupha'):
        g = Grid(-560.0, -2120.0, 4.0, 600, 740)
        lines = [spline(line, 14.0) for line in [*RIDGES.values(), *TOPS.values()]] + [course(name, 14.0)[:, :3] for name in STREAMS]
        solid = (road.over == 0) & getattr(road, 'real', np.ones(len(road.s), bool))
        lines.append(np.column_stack([road.x[solid], road.z[solid], road.y[solid]])[::14])
        # Below the parapet above the bowl the land falls 3.5 m within 20 m and 15.5 m within 80 m.
        rim = (road.s >= 1500) & (road.s <= 1700)
        for d, fall in ((20, 3.5), (45, 8.2), (80, 15.5)):
            lines.append(np.column_stack([road.x + road.right_x * d, road.z + road.right_z * d, road.y - fall])[rim][::14])
        (x, z), turn = KNOLL['at'], np.radians(np.arange(-90, 270, 30))
        foot = np.interp(np.degrees(turn), *np.array(KNOLL['ring'], float).T)
        for r in (10, 22, 33, 44, 55):
            lines.append(np.column_stack([x + r * np.cos(turn), z + r * np.sin(turn), KNOLL['top'] + (foot - KNOLL['top']) * (r - 10) / 45]))
        p = np.vstack(lines)
        p = p[np.unique(np.round(p[:, :2] / 7).astype(int), axis=0, return_index=True)[1]]
        flat = LinearNDInterpolator(p[:, :2], p[:, 2], fill_value=120.0)(*g.mesh()).astype(np.float32)
        road.bowl_of_khaupha = g, gauss(flat, 15.0 / g.cell)
    return road.bowl_of_khaupha


class Here(Place):
    samples = (1024, 1568)
    levels = [dict(x0=-460.0, z0=-2200.0, cell=2.0), dict(x0=-2520.0, z0=-5360.0, cell=6.0), dict(x0=-9700.0, z0=-16300.0, cell=20.0)]
    outside = 300.0
    ridges = {**RIDGES, **wandering(FAR)}
    tops, streams = TOPS, {name: [tuple(p[:3]) for p in course(name, 6.0)[::4]] for name in STREAMS}
    wander = 0.0
    wild = (90.0, 55.0)
    # Deep soil: nothing here stands steeper than a man can climb on all fours.
    soil = dict(hold=36.0, vary=(2.2, 1.4), least=32.0, most=40.0, bands=0.0)
    hardness = (0.30, 0.18)
    erosion = dict(
        far=dict(steps=(90, 26), cut=0.040, head=9000.0, sigma=420.0, pull=0.05, soft=0.14, seed=5, rough=(16.0, 4.0)),
        middle=dict(steps=30, cut=0.030, head=7000.0, sigma=110.0, pull=0.07, soft=0.18, detail=2.0, seed=6),
        near=dict(steps=16, cut=0.022, head=4000.0, sigma=34.0, pull=0.10, soft=0.2, detail=0.4, seed=7),
    )
    crests = 1.0
    rills = 0.45
    # This land is open by itself; the views of the track are meant for plants.
    views = []
    fills = 60.0
    # Both ends run out into the valley, almost straight.
    tails = (260.0, 320.0)
    vines = 0.0
    slips = (0, 0, 0)
    rock_slope = (60.0, 70.0)
    canopy = (6.0, 4.5)
    # Over the bowl to the knoll, and low over the rice to the grid.
    eyes = [((230, 172, -1120), (560, 112, -1330)), ((-118, 57, -150), (-17, 43.6, -56))]
    extra_masks = ('terrace',)

    # ------------------------------------------------------------------ shape

    def fields(self, g, soft: float = 8.0) -> np.ndarray:
        """0..1: inside the outlines of the terraces, blurred over `soft` metres."""
        m = np.zeros(g.shape, bool)
        for t in TERRACES.values():
            m |= inside(g, t['outline'])
        return gauss(m.astype(np.float32), soft / g.cell)

    def keep_bowl(self, land: kit.Land, strength: float) -> None:
        """Pulls the land in and around the fields to the surface they were planned on."""
        g = land.g
        b, h = bowl(land.road)
        m = np.zeros(b.shape, bool)
        for t in TERRACES.values():
            m |= inside(b, t['outline'])
        w = smoothstep(0.02, 0.62, gauss(m.astype(np.float32), 34.0 / b.cell))
        X, Z = land.X, land.Z
        there = b.contains(X, Z, 12)
        w = np.where(there, b.sample(w, X, Z), 0) * strength
        land.h = (land.h + (np.where(there, b.sample(h, X, Z), 0) - land.h) * w).astype(np.float32)

    def knoll(self, land: kit.Land) -> None:
        (x, z), top = KNOLL['at'], KNOLL['top']
        dx, dz = land.X - x, land.Z - z
        q = np.hypot(dx, dz)
        a = np.degrees(np.arctan2(dz, dx))
        foot = np.interp(np.where(a < -90, a + 360, a), *np.array(KNOLL['ring'], float).T)
        # A flat crown with a round shoulder, then an even slope.
        fall = np.maximum(0.0, q - 10.0)
        fall = fall - 3.5 * (1 - np.exp(-fall / 3.5)) * 0.85
        y = top - (top - foot) * fall / (45.0 - 3.5 * 0.85)
        w = 1 - smoothstep(50, 68, q)
        land.h = (land.h + (y - land.h) * w).astype(np.float32)

    def waves(self, land: kit.Land) -> np.ndarray:
        """Noses and hollows of a hundred metres and less: they make the edges of the fields swing."""
        g = land.g
        gz, gx = np.gradient(gauss(land.h, 30.0 / g.cell), g.cell)
        slope = np.hypot(gx, gz)
        size = np.interp(slope, [0.0, 0.06, 0.15, 0.35, 0.6], [0.05, 0.42, 2.0, 4.0, 5.0])
        apart = land.road.distance(g, 60.0)[0]
        return (size * (land.noise(140, 331) + 0.42 * land.noise(62, 332)) * smoothstep(8.0, 52.0, apart)).astype(np.float32)

    def design(self, land: kit.Land) -> None:
        if land.g.cell < 10:
            self.keep_bowl(land, 0.9)
        self.knoll(land)

    def sculpt(self, land: kit.Land) -> None:
        g = land.g
        if g.cell > 10:
            return
        # Deep soil rounds the hollows as it rounds the crests.
        land.h = (0.25 * land.h + 0.75 * gauss(land.h, 11.0 / g.cell)).astype(np.float32)
        self.keep_bowl(land, 0.8)
        # Fields: no rills, no slips, only broad forms.
        inside_fields = self.fields(g)
        broad = gauss(land.h, 13.0 / g.cell)
        near_road = land.road.distance(g, 40.0)[0]
        broad = broad + self.waves(land) * inside_fields
        w = np.clip(inside_fields * 1.25, 0, 1) * smoothstep(5.0, 16.0, near_road)
        land.h = (land.h + (broad - land.h) * w).astype(np.float32)
        self.knoll(land)
        self.ditches(land)
        self.brooks(land)

    def ditches(self, land: kit.Land) -> None:
        """The land passes through the ditches as if they had been dug where it lies at their height."""
        p = np.vstack([spline(line, 4.0) for line in DITCHES.values()])
        p[:, 2] += 0.12
        land.h = fit(land.g, land.h, p, [26, 13])

    def brooks(self, land: kit.Land) -> None:
        g = land.g
        for name, q in BROOKS.items():
            p = course(name, 2.0)
            p = p[g.contains(p[:, 0], p[:, 1], -60)]
            if len(p) < 4:
                continue
            reach = q['bank'] * 2.2 + 8
            d, i = distance_to(p, land.X, land.Z, reach)
            here = np.isfinite(d)
            i = np.minimum(i, len(p) - 1)
            y, half = p[i, 2], np.maximum(p[i, 3], 0.8 * g.cell) / 2
            o = d - half
            # A flat bed, banks as high as a knee, then a small valley that opens into the slopes.
            bed = y - 0.5 + 0.5 * smoothstep(-1.4, 0.0, o) + 0.75 * smoothstep(0.0, 1.8, o) + 0.10 * np.maximum(0, o - 1.8) + 0.012 * np.maximum(0, o - 1.8) ** 2
            w = 1 - smoothstep(0.35 * q['bank'], 1.6 * q['bank'], o)
            # Higher ground gives way slowly, lower ground is only lifted right beside the water.
            lower = 1 - smoothstep(0.0, 0.6 * q['bank'], o)
            w = np.where(land.h > bed, w, lower)
            land.h[here] += (np.maximum(bed[here], 0.06) - land.h[here]) * w[here]

    def build(self, g, h: np.ndarray) -> np.ndarray:
        """Yards for the houses."""
        X, Z = g.mesh()
        for x, z, r in YARDS:
            q = np.hypot(X - x, Z - z)
            m = q < r + 14
            if not m.any():
                continue
            level = h[q < r + 0.7 * g.cell].mean() + 0.02 * (Z[m] - z)
            h[m] += (level - h[m]) * (1 - smoothstep(r - 1.0, r + 10.0, q[m]))
        return h.astype(np.float32)

    # ------------------------------------------------------------------ cover

    def paint(self, ground, masks: dict) -> None:
        g, h = ground.g, ground.h
        X, Z = ground.mesh()
        n30, n90, n170 = ground.n30, ground.n90, ground.n170
        fields = np.zeros(g.shape, np.float32)
        if g.cell < 10:
            for t in TERRACES.values():
                m = inside(g, t['outline'])
                fields = np.maximum(fields, m * smoothstep(t['low'] - 1.0, t['low'], h) * (1 - smoothstep(t['high'], t['high'] + 1.5, h)))
            fields = fields * (1 - smoothstep(31.0, 35.0, ground.deg))
            dist, k, d, o = ground.beside(140.0)
            fields = fields * np.where(dist < 138, smoothstep(1.5, 3.0, o), 1.0)
        # Forest above the fields. Its edge climbs on the noses and runs down the hollows.
        line = 104.0 + 106.0 * smoothstep(1040, 1180, X) * smoothstep(-1980, -1800, Z)
        line = np.where(X < 60, 98.0 + 20 * smoothstep(-900, -1300, Z), line)
        edge = line + 14 * n90 + 8 * n30 + 600 * np.clip(ground.crest, -0.05, 0.05) - 24 * masks['flow']
        wood = smoothstep(-9, 9, h - edge)
        # The hill in the middle carries pines on its crest and shrub on its sides.
        hill = smoothstep(40, 110, X) * (1 - smoothstep(420, 520, X)) * smoothstep(-1230, -1180, Z)
        pines = np.zeros(g.shape, np.float32)
        if g.cell < 10:
            for x, z in PINES:
                pines = np.maximum(pines, 1 - smoothstep(26, 40, np.hypot(X - x, Z - z) + 5 * n30))
        wood = np.where(hill > 0, wood * (1 - hill) + 0.75 * pines * hill, wood)
        # Clearings and old fields under grass on the far mountains, never on their upper halves.
        clear = smoothstep(1.25, 2.3, n170 + 0.5 * n90 + 0.45 * n30) * (1 - smoothstep(420, 700, h)) * smoothstep(8, 14, ground.deg)
        wood = np.clip(wood * (1 - 0.8 * clear), 0, 1)
        # Trees follow the hollows down between the fields and into the grass.
        damp = smoothstep(0.25, 0.7, masks['flow'] + 0.15 * n30) * smoothstep(30, 60, h)
        wood = np.maximum(wood, 0.7 * damp)
        wood = wood * (1 - fields)

        soil = np.zeros(g.shape, np.float32)
        for s in SLIPS:
            a = np.radians(s['down'])
            u, v = (X - s['at'][0]) * np.cos(a) + (Z - s['at'][1]) * np.sin(a), -(X - s['at'][0]) * np.sin(a) + (Z - s['at'][1]) * np.cos(a)
            wide = s['half'][0] * (0.72 + 0.35 * u / s['half'][1])
            q = np.hypot(u / s['half'][1], v / wide)
            soil = np.maximum(soil, 1 - smoothstep(0.62, 1.05, q + 0.16 * n30 + 0.07 * ground.n9))
        gravel = np.zeros(g.shape, np.float32)
        wet = np.zeros(g.shape, np.float32)
        if g.cell < 10:
            for name in BROOKS:
                p = course(name, 3.0)
                p = p[g.contains(p[:, 0], p[:, 1], -30)]
                if len(p) < 4:
                    continue
                q, i = distance_to(p, X, Z, 40.0)
                i = np.minimum(i, len(p) - 1)
                o = np.where(np.isfinite(q), q, 99.0) - p[i, 3] / 2
                big = p[i, 3] > 2.5
                gravel = np.maximum(gravel, np.where(big, 1 - smoothstep(0.2, np.clip(1.7 + 0.8 * n30, 0.9, 3.2), o), 0.75 * (1 - smoothstep(-0.2, 0.8, o))))
                wet = np.maximum(wet, 1 - smoothstep(0.0, 2.6, o))
            # The road goes on as a track of earth beyond both ends of the asphalt.
            track = ~ground.road.real[k] & (dist < 138)
            soil = np.maximum(soil, track * (1 - smoothstep(2.6, 4.2, np.abs(d) + 0.5 * ground.n9)))
        masks['flow'] = np.maximum(masks['flow'] * (1 - fields) * 0.8, wet)
        masks['soil'] = np.clip(soil, 0, 1)
        masks['sand'] = np.clip(gravel, 0, 1) * (1 - masks['soil'])
        masks['rock'] = np.zeros(g.shape, np.float32)
        masks['grass'] = np.clip(1 - wood, 0, 1)
        masks['terrace'] = fields * (1 - masks['sand']) * (1 - masks['soil'])


# ------------------------------------------------------------------ for the game

def courses() -> str:
    """The brooks as src/tracks/khaupha/courses.ts: as many points as it takes to keep within 0.35 m of the line."""
    # Beyond these points nobody sees the water: (name, first and last point as metres along the course).
    parts = dict(suoi_tay=(560, None), suoi_lim=(560, 4300), khe_nho=(60, None), khe_giua=(330, None), khe_dau=(0, None), khe_2=(420, None),
                 khe_dong_1=(120, None), khe_dong_2=(90, None), khe_dong_3=(130, None), khe_dong_4=(150, None))
    out = ["/** Made by blender/environments/terrain/places/khaupha.py from the lines its land is cut to. Points: x, z, width, height of the water. */",
           'export const COURSES = {']
    for name, (first, last) in parts.items():
        p = course(name, 2.0)
        p = p[first // 2:None if last is None else last // 2]
        keep = np.zeros(len(p), bool)
        keep[[0, -1]] = True
        todo = [(0, len(p) - 1)]
        while todo:
            a, b = todo.pop()
            if b - a < 2:
                continue
            t = np.linspace(0, 1, b - a + 1)[:, None]
            off = np.linalg.norm(p[a:b + 1, :3] - (p[a, :3] + (p[b, :3] - p[a, :3]) * t), axis=1)
            k = int(off.argmax())
            if off[k] > 0.35 or b - a > 19:
                k = k if off[k] > 0.35 else (b - a) // 2
                keep[a + k] = True
                todo += [(a, a + k), (a + k, b)]
        rows = [f'[{x:.1f}, {z:.1f}, {w:.1f}, {y:.2f}]' for x, z, y, w in p[keep]]
        lines, line = [], ''
        for row in rows:
            if len(line) + len(row) > 150:
                lines.append(line.rstrip())
                line = ''
            line += row + ', '
        lines.append(line.rstrip())
        out += [f'  {name}: [', *(f'    {text}' for text in lines), '  ],']
    out += ['} as const;', '']
    return '\n'.join(out)


if __name__ == '__main__':
    print(courses(), end='')
