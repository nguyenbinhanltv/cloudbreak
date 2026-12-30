# Mã Pì Lèng — composition of the world

World coordinates are (x, z) in metres; east = +x, **north = -z**; heights are y with the river at 0. `s` = station along the road, `d` = metres from its middle,
positive to the RIGHT. Bearings are compass degrees. The road is `src/tracks/MaPiLeng.ts` / `RoadPath`; its numbers here are printed by `tools/check-track.ts`.
28 October, 16:00, dry. Driven like the real road from Đồng Văn towards Mèo Vạc: **mountain on the right (south-west), canyon on the left (north-east)**.
Right-hand bends go round the noses of spurs, left-hand bends sit in ravines. One big liberty: the river runs 390 to 670 m from the road instead of about 1,000 m.

The picture in one sentence: a grey, cold, vertical world with a warm rim, a thin road scratched into it and a matt green ribbon 670 m below.
A rough height field (8 m cells) with exactly the numbers below was looked at from the driver's eye. The eight pictures, the river and the sun on the road were checked there; plants, houses and fences were not in it.

## The road

| s | (x, z) | y | bearing | what happens | left | right | ahead |
|---|---|---|---|---|---|---|---|
| -140 | (-119, 74) | 606 | 58 | grid (8 cars, s -6 to -58), 1 to 2 % uphill, 12.4 m wide | village on terraces, stone fences | maize stubble 5 to 10 m lower | the breach in the rim: Trụ Cổng and the lit towers beyond the canyon |
| 0 | (0, 0) | 608 | 58 | start; sun exactly behind | houses | fields | same |
| 200 | (170, -106) | 613 | 58 | end of the village, climb begins | last fence, first blades of rock | field, small altar under a tree at (174, -92) | hummock Hòn Trâu on the left |
| 240–408 | apex (276, -195) | 621 | 58 → 14 | fast left R150 round Hòn Trâu | rock dome 22 m high | open over the basin | the wall closes in |
| 424–532 | (330, -344) | 631 | 14 → 45 | right R125 round a foot of the mountain | parapet, blades | retaining wall, slope | second hummock |
| 540–688 | (394, -420) | 639 | 45 → 359 | left R136 round Hòn Nghé: **Dốc Tai Mèo** | rock dome | earth bank, sunlit slope | wall of needles straight ahead |
| 742–878 | (443, -610) | 655 | 359 → 170 | **right hairpin** R34, 170°, brake from 180 to 84 km/h | parapet, then the back of the north rim | wall round a stone island | the leg above, 17 m higher, 80 m to the right |
| 890–990 | (488, -544) | 662 | 170 | 9.6 %, narrowing to 10.8 m between blades | rib of blades | open: the leg below, Hòn Nghé, a few village roofs | the neck, the lit head behind it |
| 998–1130 | (547, -406) | 677 | 170 → 355 | **left hairpin** R34, 175° | wall round the rib | slope of the neck | needles against the sky |
| 1140–1200 | (569, -526) | 686 | 355 | trench, 10.8 m wide, last climb: 10 to 25 m of rock on both sides | rib | posts of the neck | **Trụ Cổng**, 120 m high, filling the slit |
| 1206–1394 | (609, -607) | 685 | 355 → 131 | highest point 687 at s 1240; **long right bend** R50 opening to R86, the drift bend, road falls away to 9 % | cut 7 m, ends at s 1346 | cut 5 to 9 m, ends at s 1390 | rock, rock, then nothing |
| 1346–1660 | (769, -502) | 667 | 112 → 146 | **SỐNG MŨI NGỰA, the reveal**: bare ridge, 9 to 10 % down, 12.5 m wide, 170 to 240 km/h, boost; overtaking place 1 | **nothing: 200 m of air, then the canyon** | low blocks, slope into Khe Lạnh, sun over the neck | canyon in its length, river in three reaches and more |
| 1664–1782 | (880, -315) | 646 | 146 → 253 | hard right round the nose R46; brake to 104 km/h | small lay-by on the tip, void | rock of the nose | shaded head wall of the ravine, the road going on in it |
| 1782–1866 | (818, -276) | 640 | 253 | into the ravine, all shade | open: across Khe Lạnh to the leg of s 2020 to 2080, 90 m away and 18 m lower | dry stone wall, 2 to 3.5 m | the ravine closes |
| 1866–2014 | (719, -203) | 630 | 253 → 83 | **left hairpin** R34 opening to R48 over a culvert at s 1920 | parapet, gully | wet cut face, ferns, trickle | |
| 2014–2070 | (820, -182) | 621 | 83 | out of the ravine, gap of light ahead | open | cut 5 to 9 m | lit towers over the edge of the road |
| 2072–2188 | (897, -181) | 614 | 83 → 135 | right R88: **VÁCH TREO** begins, 10.8 m wide, no room to pass | the mouth of Khe Lạnh and the nose of s 1700, from s 2130 190 m straight down | cliff to y 900 and more | opposite wall in full sun, then Ngọn Bút |
| 2208–2326 | (1004, -98) | 601 | 135 → 98 | left R120 in a recess of the wall, repaired with concrete | void; **Ngọn Bút** stands free 50 m from the road | concrete wall, 25 m of rock above | road running to the notch |
| 2350–2466 | (1140, -64) | 589 | 98 → 143 | right R100 **through the notch Cửa Hẹp** (rock on both sides s 2376 to 2444) | rock fin 7 m high, 12 m thick, behind it Ngọn Bút | cliff | light at the end |
| 2490–2660 | (1252, 59) | 575 | 142 → 121 | very fast left R300, widening to 14 m: **MIỆNG VỰC** | void, river below, seen best at s 2500 to 2540 | stone wall, scree slope | downstream canyon, last spur |
| 2660–2764 | (1355, 129) | 563 | 121 | straight, 10 %, 14 m wide, up to 250 km/h: overtaking place 2 | void | stone wall | the spur coming fast |
| 2770–2888 | (1453, 208) | 553 | 121 → 214 | heavy braking, right R52 round Mỏm Đá | parapet, void | cut face | sunlit fields across the gully |
| 2914–3050 | (1397, 347) | 542 | 214 → 147 | left R82, culvert at s 2990 | gully | stone wall | lit slopes, first fields |
| 3060–3200 | (1502, 535) | 531 | 147 | **NƯƠNG ĐÁ**: straight, 5 to 3.5 % down, finish at 3200; back in the sun from s 3125 | terraces falling to the canyon | low parapet, then buckwheat, stone rows, houses | finish gantry, lit hills |
| 3200–3540 | (1666, 787) | 524 | 147 | run-off, nearly level | terraces | second hamlet s 3230 to 3400 | valley, blue ranges |

Speeds and lines were taken from the simulator. From s 1400 to 1640 all four kinds of keyboard player drive at d -2.4 to -5.5, on the side of the view.

## Land

Lines are (x, z, height). They agree with the road; where the road crosses a stream the ground lies 4 to 5 m under it.
Finest grid: x -420 to 2220, z -1400 to 1024 (2640 x 2424 m = 1.6 million samples of 2 m); it holds the inner gorge below the whole road.

**River Nho Quế**, middle, downstream, with width of the water:
(-2600,-3150) 60, (-2050,-2820) 60, (-1500,-2480) 60, (-1050,-2050) 55, (-620,-1820) 55, (-180,-1600) 50, (230,-1330) 55, (560,-1095) 65, (890,-915) 75, (1135,-720) 80, (1385,-560) 85,
(1640,-440) 90, (1920,-400) 95, (2230,-470) 105, (2620,-430) 130, (3198,-209) 190, (3671,4) 240, (4091,414) 280, (4277,946) 290, (4352,1480) 290, (4538,2036) 290,
(5019,2307) 290, (5622,2074) 290, (6051,1627) 280, (6534,1478) 280, (6933,2110) 280, (7001,3092) 280, (7250,3950) 280, then south-east. Bed 4 to 25 m deep, sides steep.
These bends are the signature. The chase camera looks along the road, 2.3 m over it, and sees nothing that lies steeper below the edge of the road than about 10 degrees; so the bends lie far off and near its middle: from
(769, -502) the points (2620,-430), (3198,-209), (3671,4), (4277,946), (4352,1480), (5622,2074) and (6534,1478) lie 45, 36, 32, 15, 8, 9 and 26 degrees left of the road at 1.9 to 6.1 km. The S they make is seen at a flat angle:
therefore the river is far wider here than in nature (290 m), and nothing on the right bank may rise above it. Do not straighten them, do not bring them nearer.
The reaches nearer than 2 km lie behind the edge of the inner gorge; from the road they are never seen, only by the intro camera. Do not lower the gorge for them.

**Canyon in cross-section**, [metres from the middle of the river, height]; steep parts in ledges of 20 to 30 m, folded into ribs:

| part | north-east wall (left bank) | south-west wall (right bank, road side) |
|---|---|---|
| Hẻm Tu Sản, upstream of (230, -1330) | 30:2, 38:10, 95:430, 125:450, 230:530, 262:700, 330:735 | 30:2, 38:10, 90:400, 125:420, 235:500, 268:680, 340:720 |
| below the road, (230, -1330) to (1920, -400) | 42:2, 50:9, 108:330, 140:352, 262:436, 300:640, 372:668, 520:770, 560:900 | 42:2, 50:9, 112:288, 150:310, 230:322; it only lowers the land (`cut`), then the wall below the road |
| downstream of (1920, -400) | 50:2, 62:8, 150:150, 185:165, 330:290, 372:500, 430:515, 470:560, 550:640, 615:655, 640:700, 690:860 | 52:2, 70:9, 240:60, 480:135, 760:225, 1000:300, blend 300 |

Neighbouring sections overlap by 130 m and fade into each other over that length; with a gap between them the old land stands across the river like a dam. On the right bank downstream of (1920, -400) the part beyond 480:135 fades in over 600 m of river, else it tears a cliff through the terraces left of the finish.

**Wall below the road**, [metres left of the middle of the road, height relative to it]. It hangs on the road, not on the river:
- s 1352–1668: 8:-1, 13:-5, 20:-40, 48:-196, 70:-212, 150:-268, 235:-322, then the edge of the inner gorge
- s 2130–2790, in one piece, else a rest of the old slope stays standing outside the notch and covers the river: 8:-1, 13:-5, 20:-35, 46:-178, 72:-194, 175:-252, 310:-296
- on top of it the fin of the notch, s 2376–2444: 7:+7, 19:+6, 26:-35

Read from the top: a first drop of 150 to 190 m at 80°, a scree shelf at about 35° with grass and loose blocks, a sill, 290 to 310 m of ribbed cliff standing in the water. At s 1668–1800 and 2790–2900 the drop fades within 45 m into slopes of 45 to 60°. **From s 2014 to 2130 there is no wall**: the ground falls at 45 to 50° to the stream of Khe Lạnh, and across it stands the nose of s 1700, 140 m away and 30 m higher. A wall drawn from s 2044 on would cut that nose, and the road on it, off.

**Ridges**
- North rim: (-1500,-1500,930) (-1000,-1130,960) (-560,-900,905) (-200,-790,870) (120,-760,835) (360,-760,790) (500,-735,752). Hides the canyon from the basin.
- Basin, west and south: (-1000,-1130,960) (-900,-600,850) (-760,-150,765) (-700,250,745) (-520,520,790) (-200,420,770) (80,330,745) (330,160,760) (440,20,820) (540,-60,900). **Do not raise the west side: at 17° the sun just clears it and lights the grid.**
- The neck between climb and ridge: (540,-60,900) (545,-170,870) (556,-262,755) (575,-320,712) (605,-395,691) (622,-462,694) (632,-530,708). **Low on purpose: the sun reaches s 1435 to 1640 over it. Every metre more shortens the sunlit stretch of the reveal.**
- Rib between the two upper legs and round the gate: (545,-440,690) (553,-470,693) (551,-505,697) (546,-545,698) (552,-590,700) (578,-622,698) (606,-630,697) (640,-628,692) (656,-626,684).
- Rib right of the trench and inside the long bend, the crest behind the cut: (592,-478,692) (588,-528,696) (586,-552,698) (588,-569,698) (598,-581,697) (614,-590,695) (632,-590,693) (650,-586,690) (671,-572,684) (682,-564,679).
- Scree foot outside the first hairpin, 25 m from the road; the north rim starts to climb behind it: (381,-525,651) (386,-575,655) (397,-611,656.5) (424,-631,658) (458,-633,659.5) (488,-618,661) (504,-591,663).
- Hollow between the two legs of the climb, so that the driver at s 960 looks down on the lower one: (452,-492,656) (456,-470,655.5) (462,-445,657.5).
- The Head, above Khe Lạnh and Vách Treo: (540,-60,900) (660,60,940) (800,180,1010) (960,270,950) (1090,380,840) (1170,500,720); behind it (800,180,1010) (740,400,900) (660,580,800) (600,760,735).
- Spurs down to the road: (800,180,1010) (850,20,820) (880,-110,690) | (960,270,950) (1060,130,800) (1130,20,680) | Mỏm Đá (1090,380,840) (1250,280,720) (1370,215,640) (1415,187,562).
- Above the fields: (600,760,735) (900,770,655) (1180,625,598). South: (600,760,735) (640,1200,735) (1000,1560,750) (1700,1750,720) (2400,1800,650) (2900,2050,760) (3500,2400,900) (4200,2700,980) (5000,3300,1040) (6000,4100,1100).
- North-east plateau: (-600,-2900,1050) (200,-2300,1080) (900,-1850,1120) (1500,-1500,1060) (2100,-1450,1090) (2800,-1500,1130) (3400,-1200,1080) (4100,-900,1120) (4900,-300,1080) (5600,300,1140) (6400,1000,1180) (7200,1700,1240); behind it (1300,-2500,1200) (2400,-2700,1260) (4000,-2300,1280) (5600,-1200,1300) (7400,300,1360).
- Field slope right of the finish, 8 to 10° only, or the straight loses its sun: (1389,489,543) (1498,657,536) (1607,825,532) | (1314,538,558) (1423,706,551) (1532,874,546) | (1180,625,598) (1289,793,590) (1398,961,586).

**Streams (dry gullies in October, except Khe Lạnh)**
- Basin: (-260,130,606) (-60,60,601) (120,10,602) (260,-60,606) (330,-180,612); ends in a sinkhole at (-60, 60).
- Khe Lạnh, half way between the two legs of the road: (620,-150,720) (690,-205,640) (760,-220,612) (840,-232,590) (905,-255,535) (980,-330,420) (1040,-420,300), then a cleft down to the river at (1150,-560). A thread of water.
- Hollow right of the ridge, dry, ends at the ditch of s 1850: (672,-525,672) (700,-480,660) (722,-420,650) (740,-350,643) (752,-290,638.5). It opens the view from the reveal to the road in the ravine.
- Recess in Vách Treo: (900,60,800) (960,-20,690) (1010,-95,595) (1050,-160,470).
- Gully before the fields: (1090,440,650) (1240,385,592) (1385,360,542) (1500,330,500) (1640,250,440) (1790,130,360) (1900,-30,240) (1950,-160,150).
- Shelf below Miệng Vực: (1560,150,480) (1640,20,430) (1700,-120,370). Basin floor: (-330,-60,622) (-370,110,624) (-330,260,630).
- **South valley, the window of the sun**: (900,1230,640) (1400,1270,540) (1900,1120,400) (2400,930,280) (2900,760,185) (3450,620,95) (3950,540,25). It is broad and lies in the direction of the sun, so that light reaches the river between (3450, -90) and (4277, 946). The place file lowers what stands in the way (`let_the_sun_in`).
- Tongue of land inside the great bend, so low that one looks over it: (4850,2010,6) (4950,1760,52) (5060,1500,105) (5170,1240,190) (5270,960,350) (5340,660,590) (5380,380,860).

**Towers** (middle; radius at the foot; foot height; top; steepness)

| name | at | r | foot | top | ° | role |
|---|---|---|---|---|---|---|
| Trụ Cổng | (590, -702) | 72 | 685 | 805 | 80 | north post of the gate; seen from the start line |
| needles of the neck | (632,-528) (642,-470) (612,-398) | 26, 18, 16 | land | 728, 710, 703 | 74 | south post; throws a bar of shadow over s 1405 to 1430 |
| Hòn Trâu, Hòn Nghé | (212,-208) (364,-452) | 40 | 614, 636 | 641, 663 | 62 | hummocks the first bends go round |
| **Ngọn Bút** | (1165, -108) | 44 | 430 | 640 | 80 | free needle, d -51 at s 2408, 51 m above the road there |
| Răng Ngựa | (1080, -325) | 45 | 400 | 560 | 78 | fang in the mouth of Khe Lạnh; in the reveal it stays below the edge of the road |
| on the Head | (800,180) (650,50) (955,265) | 95, 70, 70 | 850, 850, 820 | 1055, 985, 1000 | 76 | catch the last sun |
| north-east row | (700,-1330) (1010,-1240) (1330,-1120) (1700,-1010) (2050,-1100) (2500,-1190) | 100, 80, 100, 90, 110, 110 | 740–780 | 1130, 1060, 1150, 1040, 1190, 1120 | 80 | lit row opposite Vách Treo |
| further on | (3010,-1210) (3720,-900) (4480,-500) (5030,20) (5390,560) (6420,620) | 120, 130, 150, 140, 150, 150 | 820–880 | 1210, 1270, 1330, 1290, 1320, 1350 | 78 | teeth, each paler |

Tops blunt and broken, with 1 to 3 smaller teeth each, never cones or cylinders. No overhangs: under 82°.

**Pads**: village terraces see Buildings; lay-by on the nose, centre (901, -341), 18 x 11 m, y 647.9: here the slope begins only behind the wall of the lay-by, d -28.

## View windows

Nothing rises above the sight line of the driver's eye (2.3 m) here, except the barriers and the low wall and motorbikes of the lay-by at s 1700. The same list is in `views` of the track.

| side | s | degrees free below the horizon | what it is for |
|---|---|---|---|
| right | -140–350 | 7, 60 % open | basin, houses, stubble; beyond 70 to 90 m the land rises again by itself, then the foot of the mountain comes to the road |
| right | 896–1010 | 14, 70 % | back down to the village |
| **left** | **1346–1800** | **38, fully** | **the reveal** |
| right | 1396–1650 | 6, 70 % | over the hollow to the road to come in the ravine |
| left | 1800–1876 | 16, 80 % | across Khe Lạnh |
| left | 2010–2130 | 14, 90 % | the stream, the nose of s 1700 across it |
| left | 2130–2372 | 36, fully | Vách Treo |
| left | 2448–2900 | 38, fully | Miệng Vực |
| left | 3060–3540 | 12, 80 % | terraces, valley |

Sights no plant may cut: Trụ Cổng (590, 760, -702) from s -140 to 230; river bends (3671, 0, 4) and (4277, 0, 946) from s 1400 to 1640; Ngọn Bút from s 2100 to 2370.

**For the terrain bake.** The windows are for plants and rocks. The land is listed as it shall be, so the place file sets `views = []`; else the bake digs 20 to 50 m deep trenches in front of every window, through the scree, the hollow and the village fields.
Without the two lists below it would also level every cliff to 38° and fill the wall under the road with up to 300 m of earth:
`cuts` left 1240–1346 78, right 1876–2960 66; `drops` left 1366–1890 80, left 2130–2890 79, right 1130–1180 50.
`bankSpeed` 26 keeps the outer edges low, and the bend s 1410–1610 is not banked at all (`bank: 0`): its raised edge covered the river.

## Plants

Sparse. Rock, dry grass, single shrubs; trees only where a farmer or a cleft protects them. Existing models that serve: `bush_A` and `bush_B` (tinted greyer, x 0.8), `grass_B`, `weed`, `fern_bush` and `reed_B` only in Khe Lạnh s 1850 to 2010, `tree_de` as 5 village trees, `vine_spill` twice at the culvert. No palms, bananas, tree ferns, curtains of vines.

New, twelve kinds:

| name | what | height | where and how dense |
|---|---|---|---|
| `corn_dry` | dead standing maize, 3 to 4 stalks, hanging leaves | 1.9 | fields right s -120–60 and 3180–3300, terraces left s 3060–3540; rows 0.9 m, plant holes 0.7 m, a third missing |
| `corn_stook` | stalks tied into a tent | 1.7 | stubble fields, 1 per 60 m² |
| `buckwheat` | clump in bloom, pink and white | 0.55 | closed beds between the stones: right s 70–230, right s 3066–3180, right s 3300–3420, left s 3080–3170; 4 clumps per m², colour varies from field to field |
| `sa_moc` | China fir, dark narrow cone, dead lower twigs | 13 | rows of 8 to 14 behind both villages and along (−150, 120) to (60, 230); 25 above s 3240–3420 at d 90 to 130 |
| `plum_autumn` | peach or plum, crooked, a tenth of its leaves left, yellow | 4.5 | one or two per house plot, 14 in all |
| `crag_tree` | small evergreen that grows out of a crack and bends upwards | 4.5 | cliffs near the road, one per 25 m; three placed by hand: s 1352 right edge of the cut, s 2050 left, s 2446 left on the fin |
| `crag_shrub` | grey-green limestone shrub, dense, small-leaved | 1.4 | ledges, scree, between blades: 1 per 12 m² near the road, thinning to 1 per 60 m² |
| `crag_tuft` | hanging grass and fern tuft for cracks | 0.7 | cut faces and needles, 1 per 5 m² on ledges, none on clean plates |
| `silver_grass` | Miscanthus with silver plumes | 2.1 | groups of 5 to 20 on banks and behind the blocks where the view allows: right s 1396–1650 below d 12, right s 1800–1876, left s 1796–1880, both sides s 2890–3080 |
| `dry_grass` | straw-yellow tussock | 0.5 | everywhere on slopes under 45°, the main ground cover |
| `nghien` | broad round evergreen, dark | 14 | copses of 5 to 12 in clefts: (600,-250), (672,-284), (1290,330), sinkhole (-60, 60), tops of the Head |
| `hemlock` | flat-topped dark conifer on ridge lines | 11 | 30 to 40 on crests at y > 800 and on Trụ Cổng, always single, against the sky |

Buckwheat and maize must also exist as far pictures: the beds at the finish are seen from about s 2880 on, 200 m away. Nothing taller than the grass between the road and the beds right s 3070–3430.

## Rock, cut faces, ground

- One stone: hard grey limestone in thick beds that dip 12° to the south-east. Faces broken into plates of 1 to 4 m, vertical flutes, black water streaks, now and then a fresh scar in cream and rust. No moss in the sun, a little in Khe Lạnh.
- **Cut faces** (`rockcut`, 6.6 m): left s 256–404, 556–680, 896–990, 1140–1346, 2376–2444; right s 660–744, 1136–1390, 1876–2210, 2330–2590, 2756–2900. A new set of limestone modules is needed (5 widths, 4 to 9 m high, half drill marks here and there). At the ends the cut breaks down in two or three steps, it never stops like a cut cake. **The end at s 1346 left is the curtain of the whole track: one leaning plate 9 m high, clean edge against the sky.**
- **Đá tai mèo**: blades 1 to 7 m high in crowds, all fluted the same way, 60 to 70 % of the ground between them earth and grass. Density 1 per 9 m² round s 540–1240 within 45 m; 1 per 40 m² in the village and the fields; single rows on the neck and on the ridge s 1396–1650 right, at least 3 m behind the blocks.
- **Trụ Cổng, Ngọn Bút, Răng Ngựa, needles of the neck** are looked at from 50 to 150 m: a 2 m height field alone is too coarse. They need modelled shells of ledges and flutes over the terrain.
- Boulders of 0.5 to 3 m on the scree shelves below the road and in the gullies; fist-sized crumbs at the foot of the cuts, none on the asphalt.

| ground | sRGB |
|---|---|
| limestone, dry face / pale plate / dark flute | `#8B8F92` / `#B3B1A9` / `#4B5054` |
| rust and cream scars (5 % of the area) | `#9A6F4C` / `#C7B49A` |
| scree | `#8F8D86` |
| dry grass in the sun / in the shade | `#A3946A` / `#5F6148` |
| green slope / dark shrub | `#66713F` / `#2F3A20` |
| field earth | `#7A5A41` |
| buckwheat field from afar | `#C09AA3` |
| maize stubble from afar | `#A68E5C` |
| river: lit reach / in shadow | `#3F9C8C` / `#2C625F` |

## Buildings and things

| what | size (m) | number and place | turn |
|---|---|---|---|
| **Earth house** (nhà trình tường): ochre wall in 45 cm bands, 3 bays, 2 doors, small shutters, loft, grey yin-yang tiles, sagging ridge; three variants, one with a fibre-cement roof | 12 x 6, ridge 5.2 | start, left: (s,d) (-105,-24) (-62,-27) (-18,-24) (34,-26) (84,-23) (140,-28), second row (-84,-52) (-34,-56) (20,-54) (74,-57) (122,-60); right, below the road: (-118,24) (-50,27) (26,25) (96,28) | front to the road ±15°, back to the slope, no two touch |
| the same | | finish, right: (3236,27) (3282,34) (3334,28) (3386,36) (3262,66) (3352,70) | front to north-east, to the canyon |
| pads for them | 16 x 10 | left row 1 at road +4, row 2 at +13; right row at road -5; finish: road +1 and +6 | cut into the slope (18°) with dry walls 1 to 2 m high |
| **Dry stone fence**, chest-high, big stones below | 1.3 x 0.5 | round every plot, 18 x 14 m; field edges: right s -140–230 at d 14 and 48; right s 3066–3430 at d 13, 45 and 85, cross walls every 35 to 60 m | |
| plot gate: two posts, planks, own small tiled roof | 2.2 x 2.6 | one per plot, 9 visible from the road | to the road |
| pigsty and maize rack, wood pile, water jar, hens, clothes line with indigo skirts | | 1 or 2 things per plot at the first row | |
| stone altar under a `tree_de` | 0.8 | (174, -92), s 196 right | |
| **Memorial to the road builders**: a rough slab with a rope and a chisel cut into it, "1959 – 1965", incense bowl. No figure, no slogan | 1.8 x 2.4 | (1176, -10), s 2474, niche in the cut on the right | facing the road |
| lay-by on the nose: gravel, low stone wall, slab bench, two parked motorbikes | 18 x 11 | (901, -341), outside of the bend at s 1700 | |
| roadside stall: poles, tin roof, stools, honey bottles, maize cobs | 4 x 3 | s 3096, d 12 | open to the road |
| start and finish gantry | shared | s 0 and s 3200 | |
| hamlets on the other side, for scale: 4 to 6 houses, a path, one light patch of field | 12 x 6 | on the shelves at (1530, -880), (2480, -920) and (3080, -900), heights about 660, 512 and 650, each on a shelf 60 m wide | |
| footpath down to the water, a pale zigzag 1.5 m wide | | from (1560,150) by (1640,20), (1700,-120) to the jetty | |
| floating jetty with shelter, 6 moored boats, 8 kayaks | 24 x 4 | right bank at (1690, -385) | along the bank |
| **Tour boat**: open steel hull, flat canopy, 14 people as simple shapes | 11 x 2.6 | 5 under way: 1 near (1640,-440) for the intro, 3 between (3600,-20) and (4340,1350), 1 near (5700,2000), at 2.5 m/s, wake 60 m long | with the river |

The boats are 11 m long and 2 to 4 km away: 2 to 8 pixels plus the wake. The wake is what gives the size of the canyon; make it visible.

## Roadside

- **Barriers**: as in the track file. `blocks`: whitewashed, worn, top band faded red, 0.42 m high with gaps of 0.95 m, for the view. `stoneparapet`: grey limestone, pale joints. `stonewall`: the same stone. `concretewall` s 2210–2330: grey, streaked, weep holes.
- **Signs** (QCVN 41, right side): w220 s -60; w202 s 190; w201b s 676; w201a s 936; w219 with plate "10 %" s 1352; w201b s 1540; w201a s 1808; w228 s 2040; w202 s 2056; w228 s 2470; w201b s 2660; w201a s 2872.
- **Curve boards**, red, outside of the bend: left s 748–872 step 9; right s 1004–1124 step 9; left s 1672–1776 step 8; right s 1872–2006 step 9; left s 2778–2882 step 8. Plain: left s 2080–2180 step 16; right s 2920–3044 step 14. None between s 1346 and 1650.
- **Mirrors**: s 812 left, 1064 right, 1940 right. **Word CHẬM** on the asphalt before the bends from 742, 1664 and 2770.
- **Kilometre stones** (white, red head, "QL.4C"): right s 480, 1480, 2480, 3480; small hundreds between them. Text on the front "Mèo Vạc" with 12, 11, 10, 9 km.
- **Low-voltage line** on short concrete poles: left s -130 to 230 every 40 m at d -16, then over the rise at (250, -380) out of sight; again right s 3080 to 3540 at d 16. **No wires between s 700 and 3060.** Lamps: none on the road.
- Race dressing only at start and finish: flags right s -120–-20, left s 3080–3190.

**Road surface**: old asphalt, tint [1.08, 1.06, 1.03]: in the shade the road has to be darker than the rock and the walls beside it, or it does not read at 200 km/h; patches 0.45, cracks 0.6, limestone dust 0.35 along the edges and more in the cuts; yellow centre line, wear 0.65; edge lines almost gone in Dốc Tai Mèo; concrete channel at the foot of the cuts. Dry, except a damp film at the culvert s 1900 to 1945. Rubber marks into s 742, 1664 and 2770.

## Light and air (`golden-hour`)

- **Sun azimuth 247, elevation 17** (28 October 16:00 at 23.24° N), given for the place in its weather plan. Warm but not red: colour of an elevation of about 10.
- Sun and shade along the road (from the rough land): sun s -140 to 1640, with shade at s 435–540, 620–670, 765–805, in the trench 1135–1285, behind the right-hand cut 1330–1395 and in the bar of the needles 1400–1430; **shade from s 1640 to 3125** (ravine, wall, brink); sun again to the end.
- So the canyon opens at s 1346 while the car is still in the shade, the sun meets it at s 1435, and 200 m later the road dives into blue shade.
- The road looks towards the sun only from s 1730 to 1910 and 2870 to 2950; there the mountain covers it. It is behind the driver on the grid and to the right behind him in the reveal.
- The shade is a clear grey with a breath of blue, not violet: sky light held back in its blue (`shade.cool` [1.24, 1.21, 1.17]), plus warm light thrown back by the sunlit wall opposite (`shade.bounce`, strength 2). `along.exposure` opens the eye by 8 to 20 % in the ravine, along the wall and in the last bend, and closes it again before the sun at the finish.
- `shade.mirror` 1: what stands in the shade of the mountain does not mirror the golden sky that the mountain hides. Without it a red car turns copper in the ravine.
- Opposite wall: `#D8B587` on plates that face south-west (the ground shader adds the ochre between 260 and 900 m, see `surface` in `terrain.ts`), cool blue shadows between the ribs. The river lies in shadow except between (3450, -90) and (4277, 946), 2.7 to 3.9 km from the reveal, where the light comes through the south valley: **one reach of shining emerald at the end of a dark ribbon.** The eye goes there first.
- Haze: one third at 4.5 km, closed at 18 km; colour `#A9B7CC`, warmer under the sun. Thicker towards the river, so that the depth can be felt: the water is always a little paler than one expects.
- Clouds: three thin banks at the height of the crest, 40 to 80 m thick, 500 to 900 m long: against the north-east row round (1250, 820, -1250), in Hẻm Tu Sản round (-300, 640, -1650), and at the far bend round (4600, 780, 900). They drift slowly north-east. **None between the eye and the river from s 1346 to 1660.** Above: a few flat clouds and high streaks, 25 % cover.
- Mist on the road: a breath in Khe Lạnh (0.07) and Vách Treo (0.08), 0.03 on the ridge. More of it lies as a grey veil over the depth and takes the colour from the river.
- Hero rocks (`rocks.ts`, models `karst_heroes`, made by `blender/environments/rocks/heroes/karst.py`): Trụ Cổng, Ngọn Bút, the fang of Răng Ngựa, three needles of the neck, the leaning plate at s 1343, six towers on the far rim, and about 330 cat's-ear blades beside the road. The towers are shells over the baked ones. Ngọn Bút is drawn 1.3 times as tall as its model (top at about 700 m, 110 m above the road below the wall), so that it is a needle and leads the eye through the whole reveal.

## Sound

| zone | what |
|---|---|
| Bản Đá | village: a cock, a dog (s 20, d -40); crickets 0.25; wind 0.15; echo 0.5 |
| Dốc Tai Mèo | wind 0.3; echo 1.2, up to 1.4 in the trench s 1140 to 1346 |
| Sống Mũi Ngựa | at s 1346 the echo stops within 40 m and the wind takes over: 0.8, hollow; river 0.15. **This change is half of the reveal** |
| Khe Lạnh | wind 0.35, trickle at s 1920 (d 9, size 0.15), a few birds, echo 1.0 |
| Vách Treo | wind 0.7 with whistles at Ngọn Bút, river 0.2, echo 0.9 from the right |
| Miệng Vực | wind 0.7, river 0.25, echo 0.5 |
| Nương Đá | crickets 0.45, cow bells (s 3150, d 60), village (s 3300, d 45), wind 0.25 |

`forest` is 0.1 everywhere. The river is a breath, never a roar: the water is still.

## Eight signature pictures

1. **The reveal.** Eye s 1494, d -3, 2.3 m above the road, looking 140°, field of view 60°. Right third: shaded slope of the Head with the road to come. Centre: the ridge road shooting down at the void, Ngọn Bút upright behind its end. Left half: the opposite wall in ochre light, step above step, and the river winding from 2.4 to 4.6 km, then once more at 5 to 6 km, shining in the lit reach. First seen at s 1380, in the picture until s 1650; most of it for who drives on the left (d -3 to -5).
2. **The way out.** Eye s -20, d 2, looking 58°. Village left, stubble right, slope in full sun; in the notch of the skyline Trụ Cổng and two lit towers of the other side.
3. **What we climbed.** Eye s 960, d 4, looking 228°, field of view 35°. Over the parapet: the lower leg between slope and Hòn Nghé, blades with bright edges against the light, and in the gap, 650 m off, three roofs of the two village rows with a thread of smoke. The gap has only 3 m to spare: keep the ground at (300, -317) below 640.
4. **The slit.** Eye s 1190, d 0, looking 356°. Ten metres of road between two walls, Trụ Cổng standing in the gap, its left side lit.
5. **Between wall and needle.** Eye s 2200, d -2, looking 130°. Black-blue cliff right, Ngọn Bút left with the glowing wall behind it, the road bending into Cửa Hẹp; the hanging road as thin as a chalk line.
6. **The brink.** Eye s 2640, d -3, looking 118°. 14 m of road, low blocks, the opposite wall in full light, the canyon opening downstream, a slip of river, blue ranges.
7. **Stone fields.** Eye s 3140, d -2, looking 150°. First sunlight after 1,500 m of shade: pink beds in rings of grey stone, earth houses, finish gantry.
8. **From the air** (intro, first shot). Eye (960, 770, -800), looking at (2500, 300, -120), field of view 50°. Canyon in its whole length, river in four reaches and a lit bend, the road a hair on the right-hand wall.

## What must never appear

- Rainforest, palms, bananas in rows, bamboo groves, flooded rice terraces, stilt houses, lotus, sea.
- Lone sugar loaves standing in a plain; perfect cones; smooth green hills right beside the road.
- Heaven's gate and twin hills of Quản Bạ, flag tower of Lũng Cú, the Vương palace; real shop, hotel or café names; the real memorial statue.
- Rapids, sandbanks, a brown river, waves; a river straight as a canal.
- Trees, poles, wires, signs or clouds in the window left s 1346 to 1660.
- W-beams, tunnels, big bridges, floodlights, crowds, grandstands.
- Orange or red rock as the colour of the stone; black shadows; a purple sunset.
- Costumes used as decoration on dummies, jokes about the road builders.
