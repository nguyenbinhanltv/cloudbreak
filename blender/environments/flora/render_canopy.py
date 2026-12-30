"""Seamless 64 x 64 m piece of a set's forest seen from straight above, built from the game's own trees.

blender -b -t 3 -P render_canopy.py -- --set NAME --out DIR --part i/4 [--res 2048] [--spp 20]
Each part renders one quarter to DIR/canopy_<i>.npz (colour, normal, occlusion/roughness/translucency, height).
"""
import argparse
import math
import os
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scene as S  # noqa: E402
from build_plants import build  # noqa: E402
from canopykit import TILE  # noqa: E402
from floraset import FloraSet  # noqa: E402
from treekit import PLANTS  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--set', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--part', default='0/4')
ap.add_argument('--res', type=int, default=2048)
ap.add_argument('--spp', type=int, default=20)
a = ap.parse_args(S.arguments())
part, parts = map(int, a.part.split('/'))
os.makedirs(a.out, exist_ok=True)
S.clear()
sc = S.setup(a.spp)
sc.render.film_transparent = False
sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0
flora = FloraSet(a.set)
flora.module('plants')
trees = flora.module('canopy').layout()
mats = {k: S.foliage_material(k) for k in {PLANTS[q['name']][1] for q in trees}}
meshes = {}
for q in trees:
    if q['name'] not in meshes:
        lods, meta = build(PLANTS, q['name'])
        c = lods[0]['pos']
        leafy = c[~lods[0]['wood']]
        high = leafy[leafy[:, 1] > meta['top'] * 0.6]
        meshes[q['name']] = (S.plant_mesh(q['name'], lods[0], mats[PLANTS[q['name']][1]]), meta['top'], (high[:, 0].min() + high[:, 0].max()) / 2, (high[:, 2].min() + high[:, 2].max()) / 2)
half = TILE / 2
n = int(math.sqrt(parts))
size = TILE / n
x0, y0 = (part % n) * size, (part // n) * size
for q in trees:
    me, top, ox, oz = meshes[q['name']]
    s, t = q['s'], q['turn']
    # Centre the crown, not the foot, on its place.
    dx, dy = s * (ox * math.cos(t) + oz * math.sin(t)), s * (ox * math.sin(t) - oz * math.cos(t))
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            x, y = q['p'][0] + i * TILE, q['p'][1] + j * TILE
            m = q['r'] + 3
            if x0 - m < x < x0 + size + m and y0 - m < y < y0 + size + m:
                S.put(me, (x - dx, y - dy, q['top'] - top * s), t, s, q['tint'])
cam = S.ortho_camera(sc, (x0 + size / 2, y0 + size / 2, 60), (0, 0, 0), size, 70)
sc.render.resolution_x = sc.render.resolution_y = a.res // n
S.exr(sc)
path = os.path.join(a.out, f'canopy_{part}.exr')
sc.render.filepath = path
bpy.ops.render.render(write_still=True)
m = S.read_layers(path)
os.remove(path)
np.savez_compressed(os.path.join(a.out, f'canopy_{part}.npz'), colour=m['Combined'][..., :3], alpha=m['Combined'][..., 3], normal=m['nrm'][..., :3], mat=m['mat'][..., :3], height=m['pos'][..., 2])
print(f'[canopy] part {part}: {len(trees)} trees in the tile')
