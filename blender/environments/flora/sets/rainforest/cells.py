"""Leaf atlases of the rainforest: broadleaf trees, vines and palms, and the undergrowth."""
from cellkit import (BASES, COMMON_SKINS, rosette, spray, bough, rang_rosette, rang_spray, big_leaves, soi_spray, vine_mat, vine_cover, vine_strands, vine_curtain, vine_spray, phi_tassel, phi_limb, palm_frond, nest_leaf, liana, twigs, banana, fern_frond, reeds, plume, grass, bush_rosette, ray_leaf, rieng_stalk, creeper, weeds, far_fern, dead_leaves)
from leafkit import banana_skin, blade_skin, palmate_skin, pinnate_skin

# The first set of the game lives directly in models/flora and textures/flora.
FOLDER = ''

# Place of each cell in units of 128 px: column, row, columns, rows; row 0 is the top of the picture.
LAYOUT = {
    'tree': {
        'vine_cur': (0, 0, 4, 4), 'vine_str1': (4, 0, 2, 4), 'vine_str2': (6, 0, 2, 4), 'bark_pale': (8, 0, 2, 4),
        'bark_brown': (10, 0, 2, 4), 'bark_liana': (12, 0, 1, 4), 'bark_palm': (13, 0, 1, 4), 'liana': (14, 0, 1, 4), 'nest': (15, 0, 1, 4),
        'de_bough': (0, 4, 3, 3), 'cho_bough': (3, 4, 3, 3), 'rang_bough': (6, 4, 3, 3), 'soi_bough': (9, 4, 3, 3), 'vine_mat1': (12, 4, 3, 3),
        'phi_bough': (0, 7, 3, 4), 'de_ros1': (3, 7, 2, 2), 'de_ros2': (5, 7, 2, 2), 'de_spr': (7, 7, 2, 2), 'cho_ros1': (9, 7, 2, 2),
        'cho_ros2': (3, 9, 2, 2), 'cho_spr': (5, 9, 2, 2), 'rang_ros1': (7, 9, 2, 2), 'rang_ros2': (9, 9, 2, 2),
        'dua_dead': (12, 7, 2, 4), 'dua': (14, 7, 2, 6),
        'vine_mat2': (0, 11, 3, 3), 'phi_spr1': (3, 11, 2, 3), 'phi_spr2': (5, 11, 2, 3), 'rang_spr': (7, 11, 2, 2), 'soi_ros1': (9, 11, 2, 2),
        'soi_spr': (11, 11, 2, 2), 'vine_spr': (7, 13, 2, 2), 'twig': (9, 13, 2, 2), 'soi_ros2': (11, 13, 2, 2), 'vine_far': (13, 13, 3, 3),
        'de_ros3': (0, 14, 2, 2), 'cho_ros3': (2, 14, 2, 2), 'rang_ros3': (4, 14, 2, 2),
    },
    'under': {
        'banana1': (0, 0, 2, 7), 'banana2': (2, 0, 2, 7), 'banana_dead': (4, 0, 2, 5), 'bush_ros1': (4, 5, 2, 2),
        'reed1': (6, 0, 3, 6), 'reed2': (9, 0, 2, 6), 'reed_dry': (11, 0, 2, 6), 'tfern': (13, 0, 3, 6),
        'ray': (6, 6, 3, 4), 'fern1': (9, 6, 2, 4), 'fern2': (11, 6, 2, 4), 'sword1': (13, 6, 1, 4), 'sword2': (14, 6, 1, 4), 'plume1': (15, 6, 1, 4),
        'grass1': (0, 7, 3, 3), 'grass2': (3, 7, 3, 3), 'rieng': (0, 10, 2, 5), 'bark_banana': (2, 10, 1, 5), 'bark_fern': (3, 10, 1, 4), 'plume2': (4, 10, 1, 4),
        'muong': (5, 10, 3, 3), 'muong2': (5, 13, 3, 3), 'bush_ros2': (8, 10, 2, 2), 'bush_spr': (10, 10, 2, 2), 'mua_ros1': (12, 10, 2, 2), 'mua_ros2': (14, 10, 2, 2),
        'mua_spr': (8, 12, 2, 2), 'weed1': (10, 12, 2, 2), 'weed2': (12, 12, 2, 2), 'grass3': (14, 12, 2, 2),
        'bush_far': (8, 14, 2, 2), 'mua_far': (10, 14, 2, 2), 'fern_far': (12, 14, 2, 2), 'dead_mat': (14, 14, 2, 2),
    },
}

SKINS = {
    **COMMON_SKINS,
    'de': lambda: pinnate_skin('de', '#40532F', '#87935C', '#7A875F', pairs=9, gloss=0.34, young='#66793C'),
    'cho': lambda: pinnate_skin('cho', '#475C36', '#8A9665', '#848F70', pairs=12, slope=0.7, gloss=0.38, young='#6F7F45'),
    'cho_new': lambda: pinnate_skin('cho_new', '#7E6A44', '#A08D62', '#8F7F5C', pairs=11, slope=0.7, gloss=0.34),
    'rang': lambda: pinnate_skin('rang', '#5A6E3C', '#98A369', '#8A976E', pairs=7, gloss=0.44, shape=(256, 128), young='#7E9048', midrib=0.06),
    'soi': lambda: palmate_skin('soi', '#546A38', '#8F9B66', '#8E9A78', gloss=0.42, young='#7B8D49', outline='peltate', width=0.86, notch=0.16),
    'vine': lambda: palmate_skin('vine', '#5D7438', '#95A464', '#849563', gloss=0.34, young='#82984A'),
    'vine_silver': lambda: palmate_skin('vine_silver', '#A2AB8E', '#C2C7AC', '#B2B89C', gloss=0.5, mottle=0.2),
    'vine_dead': lambda: palmate_skin('vine_dead', '#6F5D40', '#85745A', '#7A6B50', gloss=0.75, mottle=0.5),
    'dua': lambda: blade_skin('dua', '#5B7139', '#979C60', '#77875A', gloss=0.36, tip='#958E58', tip_amount=0.45),
    'dua_dead': lambda: blade_skin('dua_dead', '#8A7148', '#A08A5E', '#8A7148', gloss=0.8, tip='#6E5636', tip_amount=0.7, streaks=0.6),
    'nest': lambda: banana_skin('nest', '#577036', '#544830', '#74855A', shape=(1024, 256), gloss=0.34, age=0.02),
    'banana': lambda: banana_skin('banana', '#62793E', '#A5AF7A', '#84946A', gloss=0.32, age=0.03),
    'banana_old': lambda: banana_skin('banana_old', '#6C8042', '#ABAC76', '#8A966A', gloss=0.36, age=0.36),
    'banana_dead': lambda: banana_skin('banana_dead', '#7A6646', '#8C7B5C', '#74624A', gloss=0.8, age=0.75, dead='#5E4A34'),
    'reed': lambda: blade_skin('reed', '#6F8250', '#B0B48C', '#7F8E62', gloss=0.6, tip='#A09268', tip_amount=0.5),
    'reed_dry': lambda: blade_skin('reed_dry', '#A5976A', '#BFB386', '#A5976A', gloss=0.8, tip='#84704A', tip_amount=0.6),
    'bush': lambda: pinnate_skin('bush', '#465D30', '#828F54', '#74825A', pairs=8, gloss=0.28, shape=(256, 128), young='#758A42'),
    'mua': lambda: pinnate_skin('mua', '#51653A', '#86935E', '#808C6A', pairs=5, slope=1.6, gloss=0.55, shape=(256, 128), midrib=0.05, young='#7C8A4C'),
    'petal_blue': lambda: pinnate_skin('petal_blue', '#8D6BB0', '#B79CD0', '#8D6BB0', pairs=5, gloss=0.5, shape=(128, 128), vein_strength=0.4, mottle=0.2),
    'ray': lambda: palmate_skin('ray', '#4A6434', '#8A9A66', '#6E8258', shape=(1024, 768), gloss=0.26, bump=0.008, rays=(0.0, 2.35), young='#627C40', outline='arrow', width=1.12, notch=0.27, laterals=7, slope=0.62, lateral_from=0.02, ladder=0.25),
    'rieng': lambda: pinnate_skin('rieng', '#506B38', '#929F64', '#74865A', pairs=22, slope=0.9, gloss=0.3, shape=(512, 128), vein_strength=0.3, midrib=0.07, young='#6E8746'),
    'muong': lambda: palmate_skin('muong', '#4F693C', '#8A9868', '#748660', gloss=0.36, young='#708748', outline='peltate', width=0.98, notch=0.14),
    'weed': lambda: pinnate_skin('weed', '#587038', '#86965A', '#74865A', pairs=6, gloss=0.5, shape=(256, 128), young='#7A9048'),
}

BASES.update({'de': '#40532F', 'cho': '#475C36', 'cho_new': '#7E6A44', 'rang': '#5A6E3C', 'soi': '#546A38', 'vine': '#5D7438', 'bush': '#465D30', 'mua': '#51653A',
         'pinna': '#4F6A30', 'weed': '#587038', 'muong': '#4F693C', 'rieng': '#506B38', 'ray': '#4A6434'})

# Real size of the pictures in metres: the width of centred cells, the height of the others.
REACH = {
    'de_ros1': 0.92, 'de_ros2': 0.92, 'de_ros3': 0.92, 'de_spr': 0.98, 'de_bough': 2.3, 'cho_ros1': 0.94, 'cho_ros2': 0.94, 'cho_ros3': 0.88, 'cho_spr': 1.0, 'cho_bough': 2.4,
    'rang_ros1': 0.98, 'rang_ros2': 0.98, 'rang_ros3': 0.96, 'rang_spr': 0.98, 'rang_bough': 2.35, 'soi_ros1': 1.04, 'soi_ros2': 1.02, 'soi_spr': 0.92, 'soi_bough': 2.4,
    'vine_mat1': 1.56, 'vine_mat2': 1.56, 'vine_far': 3.2, 'vine_spr': 0.95, 'vine_str1': 1.85, 'vine_str2': 1.85, 'vine_cur': 2.5,
    'phi_spr1': 1.3, 'phi_spr2': 1.3, 'phi_bough': 2.7, 'dua': 4.6, 'dua_dead': 3.3, 'nest': 1.06, 'liana': 2.4, 'twig': 1.15,
    'banana1': 2.56, 'banana2': 2.56, 'banana_dead': 1.94, 'tfern': 2.24, 'fern1': 1.08, 'fern2': 1.08, 'sword1': 0.78, 'sword2': 0.78, 'fern_far': 1.25,
    'reed1': 2.7, 'reed2': 2.7, 'reed_dry': 2.3, 'plume1': 0.8, 'plume2': 0.8, 'grass1': 0.92, 'grass2': 0.86, 'grass3': 0.5,
    'bush_ros1': 0.64, 'bush_ros2': 0.64, 'bush_spr': 0.66, 'bush_far': 1.3, 'mua_ros1': 0.66, 'mua_ros2': 0.66, 'mua_spr': 0.68, 'mua_far': 1.3,
    'ray': 1.16, 'rieng': 1.75, 'muong': 1.16, 'muong2': 1.16, 'weed1': 0.5, 'weed2': 0.52, 'dead_mat': 0.86,
}

DE = dict(outline='elliptic', droop=(0.2, 0.75), yellow=0.02, brown=0.008)
CHO = dict(outline='lance', width=1.12, droop=(0.5, 1.25), inner=0.4, outer=1.75, yellow=0.02, brown=0.008, petiole=0.1)
BUSH = dict(outline='elliptic', width=1.1, droop=(0.1, 0.5), fold=0.35, yellow=0.02, petiole=0.08, nu=1, nv=6)
MUA = dict(outline='elliptic', width=1.0, droop=(0.2, 0.7), fold=0.3, yellow=0.03, brown=0.015, petiole=0.1, nu=1, nv=6)

CELLS = {
    'de_ros1': rosette('de', 13, 8, 0.17, 0.36, **DE),
    'de_ros2': rosette('de', 11, 9, 0.185, 0.35, **DE),
    'de_ros3': rosette('de', 12, 8, 0.17, 0.37, **{**DE, 'yellow': 0.09, 'brown': 0.03}),
    'de_spr': spray('de', 0.95, 11, 9, 0.18, **DE),
    'de_bough': bough('de', 0.2, 8, tips=92, **DE),
    'cho_ros1': rosette('cho', 11, 9, 0.22, 0.34, **CHO),
    'cho_ros2': rosette('cho', 9, 10, 0.24, 0.33, **CHO),
    'cho_ros3': rosette('cho', 9, 9, 0.22, 0.32, accent='cho_new', accents=5, **CHO),
    'cho_spr': spray('cho', 0.95, 11, 9, 0.23, **CHO),
    'cho_bough': bough('cho', 0.26, 9, tips=80, **CHO),
    'rang_ros1': rang_rosette(8, 5, 0.22),
    'rang_ros2': rang_rosette(9, 4, 0.2, length=0.4),
    'rang_ros3': rang_rosette(7, 6, 0.27, length=0.32, size=0.068),
    'rang_spr': rang_spray,
    'rang_bough': rang_rosette(7, 34, 0.98, size=0.085, length=0.4, shade_y=1, pairs=7),
    'soi_ros1': big_leaves('soi', 22, 0.42, 0.29),
    'soi_ros2': big_leaves('soi', 17, 0.38, 0.33),
    'soi_spr': soi_spray,
    'soi_bough': big_leaves('soi', 9, 0.98, 0.31, tips=30),
    'vine_mat1': vine_mat(170, 0.72, 0.185, 0.015),
    'vine_mat2': vine_mat(140, 0.7, 0.21, 0.05, 1.7),
    'vine_far': vine_cover(640, 1.47, 0.19),
    'vine_spr': vine_spray,
    'vine_str1': vine_strands(4, 0.9, 1.8, 0.19),
    'vine_str2': vine_strands(3, 0.9, 1.8, 0.21),
    'vine_cur': vine_curtain,
    'phi_spr1': phi_tassel(1.22, 15, 17),
    'phi_spr2': phi_tassel(1.22, 12, 20, lean=-0.1),
    'phi_bough': phi_limb(2.6, 7, 17),
    'dua': palm_frond(),
    'dua_dead': palm_frond(True),
    'nest': nest_leaf,
    'liana': liana,
    'twig': twigs,
    'banana1': banana(0.22, 'banana', width=1.0),
    'banana2': banana(0.78, 'banana_old', width=1.0),
    'banana_dead': banana(0.9, 'banana_dead', length=1.8, width=0.85, crumple=1.0),
    'tfern': fern_frond(2.1, 19, 0.53, bi=True, sub=15, brown=0.06, stalk=0.1, leaflet=0.115),
    'fern1': fern_frond(1.0, 17, 0.25, bi=True, sub=10, brown=0.05, stalk=0.14, leaflet=0.135),
    'fern2': fern_frond(1.0, 24, 0.22, lobes=9, brown=0.22, stalk=0.14),
    'sword1': fern_frond(0.72, 34, 0.078, lobes=3, taper=0.5, brown=0.08, stalk=0.08, width=1.9),
    'sword2': fern_frond(0.72, 30, 0.082, sk='pinna', lobes=2, taper=0.45, brown=0.3, stalk=0.06, width=1.9),
    'fern_far': far_fern,
    'reed1': reeds(2.6, 13, 15, width=0.62, blade=0.98),
    'reed2': reeds(2.6, 8, 15, width=0.36, blade=0.9),
    'reed_dry': reeds(2.2, 9, 10, sk='reed_dry', width=0.32, dry=1, blade=0.8),
    'plume1': plume(0.72, 0.25, [0.86, 0.72, 0.62]),
    'plume2': plume(0.72, -0.35, [1.15, 1.08, 1.0]),
    'grass1': grass(0.8, 190, 0.62, width=1.35, droop=(0.4, 1.5)),
    'grass2': grass(0.62, 170, 0.62, dry=0.4, seeds=12, width=1.4, droop=(0.4, 1.5)),
    'grass3': grass(0.4, 130, 0.5, dry=0.12, width=1.7, droop=(0.5, 1.7)),
    'bush_ros1': bush_rosette('bush', 14, 9, 0.105, 0.25, behind=9, **BUSH),
    'bush_ros2': bush_rosette('bush', 12, 9, 0.115, 0.25, behind=9, **BUSH),
    'bush_spr': spray('bush', 0.62, 15, 9, 0.11, **BUSH),
    'bush_far': bough('bush', 0.13, 8, tips=70, radius=0.6, **{k: v for k, v in BUSH.items() if k not in ('nu', 'nv')}),
    'mua_ros1': bush_rosette('mua', 12, 8, 0.12, 0.25, flowers=4, behind=9, **MUA),
    'mua_ros2': bush_rosette('mua', 11, 9, 0.13, 0.25, flowers=1, behind=9, **MUA),
    'mua_spr': spray('mua', 0.62, 14, 9, 0.125, **MUA),
    'mua_far': bough('mua', 0.14, 7, tips=64, radius=0.6, **{k: v for k, v in MUA.items() if k not in ('nu', 'nv')}),
    'ray': ray_leaf,
    'rieng': rieng_stalk,
    'muong': creeper(120, 0.5, 0.135, 6),
    'muong2': creeper(110, 0.5, 0.145, 0),
    'weed1': weeds(9, 0.4, 0.085),
    'weed2': weeds(7, 0.44, 0.095, flowers=3),
    'dead_mat': dead_leaves,
}
