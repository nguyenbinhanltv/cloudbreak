"""Joins the raw exports of cliffs.py and boulders.py into one file for the cut faces and one for the loose rocks: blender -b -P assemble.py"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kinds import CUTS, FILES, LOOSE, RAW

for out, names in ((FILES['cuts'], CUTS), (FILES['loose'], LOOSE)):
    if not names:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in names:
        bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, f'{name}.glb'), import_shading='NORMALS')
    bpy.ops.object.select_all(action='SELECT')
    for me in bpy.data.meshes:
        me.materials.clear()
    bpy.ops.export_scene.gltf(filepath=os.path.join(RAW, f'_{out}.glb'), export_format='GLB', use_selection=True, export_yup=True, export_normals=True,
                              export_tangents=False, export_materials='NONE', export_vertex_color='NAME', export_vertex_color_name='Color',
                              export_all_vertex_colors=False, export_extras=True, export_animations=False)
    print('joined', out, len(bpy.data.objects))
