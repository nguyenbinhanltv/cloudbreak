"""Contact sheet of plants in plain daylight.

blender -b -t 3 -P preview.py -- --set rainforest --out sheet.png --plants tree_cho,tree_de [--lod 0] [--gap 14] [--az 25] [--el 4] [--size 1600x900] [--spp 24]
"""
import argparse
import math
import os
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scene as S  # noqa: E402
from build_plants import build  # noqa: E402
from floraset import FloraSet  # noqa: E402
from treekit import PLANTS  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--set', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--plants', required=True)
ap.add_argument('--lod', default='0')
ap.add_argument('--az', type=float, default=0)
ap.add_argument('--el', type=float, default=4)
ap.add_argument('--size', default='1600x900')
ap.add_argument('--spp', type=int, default=24)
ap.add_argument('--sun', default='-50,38')
a = ap.parse_args(S.arguments())
FloraSet(a.set).module('plants')
S.clear()
sc = S.setup(a.spp, layers=())
sc.cycles.max_bounces = 3
sc.render.film_transparent = False
bg = sc.world.node_tree.nodes['Background'] if sc.world.use_nodes or sc.world.node_tree else None
if bg is None:
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes['Background']
bg.inputs[0].default_value = (0.5, 0.62, 0.8, 1)
bg.inputs[1].default_value = 0.9
sun = bpy.data.lights.new('sun', 'SUN')
sun.energy, sun.angle, sun.color = 5.0, 0.01, (1, 0.9, 0.74)
so = bpy.data.objects.new('sun', sun)
az, el = map(float, a.sun.split(','))
so.rotation_euler = (math.pi / 2 - el * S.RAD, 0, az * S.RAD)
sc.collection.objects.link(so)
names = a.plants.split(',')
mats = {k: S.foliage_material(k, True) for k in {PLANTS[n][1] for n in names}}
x = 0.0
tall = 0.0
for level in a.lod.split(','):
    for name in names:
        lods, meta = build(PLANTS, name)
        w = max(-lods[0]['pos'][:, 0].min(), -lods[0]['pos'][:, 2].min(), 0.4)
        r = max(lods[0]['pos'][:, 0].max(), lods[0]['pos'][:, 2].max(), 0.4)
        me = S.plant_mesh(f'{name}{level}', lods[int(level)], mats[PLANTS[name][1]])
        x += w
        S.put(me, (x, 0, meta.get('drop', 0)))
        x += r + 0.06 * (w + r)
        tall = max(tall, meta['top'] + meta.get('drop', 0))
W, H = map(int, a.size.split('x'))
g = bpy.data.meshes.new('ground')
g.from_pydata([(-300, -300, -0.02), (300, -300, -0.02), (300, 300, -0.02), (-300, 300, -0.02)], [], [(0, 1, 2, 3)])
gm = bpy.data.materials.new('ground')
gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.05, 0.055, 0.03, 1)
gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
g.materials.append(gm)
S.put(g, (0, 0, 0))
width = max(x * 1.03, tall * 1.1 * W / H)
c = S.ortho_camera(sc, (0, 0, 0), (0, 0, 0), width, 900)
e, z = a.el * S.RAD, a.az * S.RAD
aim = (x / 2, 0, width * H / W * 0.46)
c.location = (aim[0] + math.sin(z) * math.cos(e) * 200, aim[1] - math.cos(z) * math.cos(e) * 200, aim[2] + math.sin(e) * 200)
c.rotation_euler = (math.pi / 2 - e, 0, z)
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = -0.6
st = sc.render.image_settings
if hasattr(st, 'media_type'):
    st.media_type = 'IMAGE'
st.file_format = 'PNG'
sc.render.filepath = os.path.abspath(a.out)
bpy.ops.render.render(write_still=True)
