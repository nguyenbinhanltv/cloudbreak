"""
From volume to meshes: every level of detail with its own unwrapped map.
    blender -b --factory-startup -P mesh.py -- <folder> <name> ...
Reads <folder>/<name>_volume.npz, writes <folder>/<name>_mesh.npz with, per level: corners (positions of the split vertices), uv 0..1, faces.
"""
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
import openvdb

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from rock_lib import largest_parts, to_mesh, weld_unused


def surface(d, h, lo):
    grid = openvdb.FloatGrid(4 * h)
    grid.copyFromArray(np.clip(d, -4 * h, 4 * h).astype(np.float32), tolerance=0.0)
    pts, quads = grid.convertToQuads(0.0)
    return pts.astype(np.float64) * h + lo, quads.astype(np.int32)


def reduce(p, faces, triangles, weight=None):
    """Quadric edge collapse; `weight` 0..1 per vertex: 1 where it may be coarser."""
    ob = bpy.data.objects.new('d', to_mesh('d', p, faces))
    bpy.context.scene.collection.objects.link(ob)
    ob.modifiers.new('t', 'TRIANGULATE')
    dec = ob.modifiers.new('d', 'DECIMATE')
    dec.ratio = min(1.0, triangles / (len(faces) * (faces.shape[1] - 2)))
    dec.use_collapse_triangulate = True
    if weight is not None:
        g = ob.vertex_groups.new(name='w')
        for level in range(1, 11):
            ids = np.nonzero(np.round(weight * 10) == level)[0]
            if len(ids):
                g.add(ids.tolist(), level / 10, 'REPLACE')
        dec.vertex_group = 'w'
        dec.vertex_group_factor = 2.0
    dep = bpy.context.evaluated_depsgraph_get()
    dep.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dep))
    bpy.data.objects.remove(ob)
    return me


def unwrap(me, name, margin, angle):
    """Islands cut where the surface turns, packed into the unit square."""
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0.0, area_weight=0.4, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='ANY', scale=True, margin_method='FRACTION', margin=margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    loops = np.zeros(n * 3, np.int32)
    me.loop_triangles.foreach_get('loops', loops)
    vertex = np.zeros(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', vertex)
    uv = np.zeros(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    co = np.zeros(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    # one vertex for every pair of point and place in the map
    key = np.column_stack([vertex, np.round(uv * 65536).astype(np.int64)])
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    faces = back.reshape(-1)[loops].reshape(-1, 3)
    bpy.data.objects.remove(ob)
    return co[vertex[first]], uv[first], faces


def build(folder, name):
    t0 = time.time()
    z = np.load(os.path.join(folder, f'{name}_volume.npz'))
    d, h, lo = z['d'].astype(np.float32), float(z['h']), z['lo']
    deep = float(z['deep'])
    if 'solid' in z:
        # A copy without narrow gaps: collapsed, those turn into holes and splinters.
        d, h, lo, deep = z['solid'].astype(np.float32), float(z['solid_h']), z['solid_lo'], 0.0
    pts, quads = surface(d, h, lo)
    quads = largest_parts(pts, quads, 0.02)
    keep = pts[quads].mean(1)[:, 2] > lo[2] + 1.2 * h
    if 'back' in z:
        # What lies against the hill is never seen.
        y = pts[quads].mean(1)
        n = np.cross(pts[quads[:, 1]] - pts[quads[:, 0]], pts[quads[:, 2]] - pts[quads[:, 0]])
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        keep &= ~((y[:, 1] > float(z['back'])) & (np.abs(n[:, 1]) > 0.4))
    pts, quads = weld_unused(pts, quads[keep])
    out = {}
    report = []
    # below the ground nobody looks: fewer triangles there
    w = np.clip((-0.12 * deep - pts[:, 2]) / (0.10 * deep), 0.3, 1.0) if deep > 0 else None      # a weight of 0 would keep every triangle
    for lod, count in enumerate(z['tris']):
        me = reduce(pts, quads, int(count), w if lod == 0 else None)
        for coarse in (2, 3, 4, 6):
            # Small handles and pits of the volume cannot be collapsed: a coarser copy of it has none.
            if lod == 0 or len(me.polygons) <= 1.6 * count or min(d.shape) < 12 * coarse:
                break
            n = [k // coarse for k in d.shape]
            soft = np.clip(d, -4 * h, 4 * h)[:n[0] * coarse, :n[1] * coarse, :n[2] * coarse]
            soft = soft.reshape(n[0], coarse, n[1], coarse, n[2], coarse).mean((1, 3, 5))
            p2, q2 = surface(soft, coarse * h, lo + 0.5 * (coarse - 1) * h)
            q2 = largest_parts(p2, q2, 0.05)
            if not len(q2):
                break
            p2, q2 = weld_unused(p2, q2[p2[q2].mean(1)[:, 2] > lo[2] + 1.2 * coarse * h])
            me = reduce(p2, q2, int(count))
        corners, uv, faces = unwrap(me, name, (0.004, 0.007, 0.012, 0.02)[lod], 62 if lod < 2 else 72)
        out[f'p{lod}'], out[f'uv{lod}'], out[f'f{lod}'] = corners, uv, faces
        report.append('%d/%d' % (len(faces), len(corners)))
    np.savez(os.path.join(folder, f'{name}_mesh.npz'), **out)
    print(name, 'done', len(quads), 'quads ->', ' '.join(report), 'triangles/vertices, %.0fs' % (time.time() - t0), flush=True)


args = sys.argv[sys.argv.index('--') + 1:]
for name in args[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build(args[0], name)
