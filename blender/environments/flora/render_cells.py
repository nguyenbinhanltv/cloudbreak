"""Renders atlas cells orthographically with Cycles: albedo, alpha, normal, roughness and translucency.

blender -b -t 3 -P render_cells.py -- --set NAME --out DIR [--cells a,b,c | --atlas ATLAS] [--part i/n] [--spp 40]
Each cell becomes DIR/<cell>.npz with float maps and its real size in metres.
"""
import argparse
import os
import sys
import time

import bpy
import numpy as np
import OpenImageIO as oiio

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from floraset import FloraSet  # noqa: E402
from leafkit import UNIT, Bag, rng_for  # noqa: E402

MARGIN = 0.035


def image_from(name, data, colour):
    h, w = data.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True, is_data=True)
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = data if data.ndim == 3 else data[..., None]
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


_materials = {}
SKINS = {}


def material_for(name):
    if name in _materials:
        return _materials[name]
    s = SKINS[name]()
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    t = m.node_tree
    t.nodes.clear()
    N, L = t.nodes.new, t.links.new

    def math_node(op, a, b=None, clamp=False):
        n = N('ShaderNodeMath')
        n.operation = op
        n.use_clamp = clamp
        for i, q in enumerate((a, b)):
            if q is None:
                continue
            if isinstance(q, (int, float)):
                n.inputs[i].default_value = q
            else:
                L(q, n.inputs[i])
        return n.outputs[0]

    def mix(fac, a, b, mode='MIX'):
        n = N('ShaderNodeMix')
        n.data_type = 'RGBA'
        n.blend_type = mode
        for sock, q in ((n.inputs[0], fac), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(q, (int, float)):
                sock.default_value = q
            elif isinstance(q, (tuple, list, np.ndarray)):
                sock.default_value = (*[float(c) for c in q][:3], 1)
            else:
                L(q, sock)
        return n.outputs[2]

    def tex(data, label):
        n = N('ShaderNodeTexImage')
        n.image = image_from(f'{name}_{label}', data, False)
        n.interpolation = 'Linear'
        n.extension = 'EXTEND' if label != 'tile' else 'REPEAT'
        return n
    uv = N('ShaderNodeUVMap').outputs[0]
    maps = {}
    packed = np.stack([s.height * 0.5 + 0.25, s.trans, s.rough], -1)
    repeat = s.albedo.shape[0] == 256 and s.albedo.shape[1] == 64
    for label, data in (('albedo', s.albedo), ('pack', packed)):
        n = tex(data, label)
        if repeat:
            n.extension = 'REPEAT'
        L(uv, n.inputs[0])
        maps[label] = n.outputs[0]
    sep = N('ShaderNodeSeparateColor')
    L(maps['pack'], sep.inputs[0])
    height, trans, rough = sep.outputs
    vc = N('ShaderNodeVertexColor')
    vc.layer_name = 'tint'
    geo = N('ShaderNodeNewGeometry')
    back = geo.outputs['Backfacing']
    under = mix(0.35, tuple(s.under), maps['albedo'])
    colour = mix(back, maps['albedo'], under)
    colour = mix(1.0, colour, vc.outputs[0], 'MULTIPLY')
    ao = N('ShaderNodeAmbientOcclusion')
    ao.samples = 3
    ao.inputs['Distance'].default_value = AO_DISTANCE
    bump = N('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 1.0
    bump.inputs['Distance'].default_value = s.bump * 2.0
    L(height, bump.inputs['Height'])
    # Occlusion between the leaves of one card is part of its picture; what the whole plant adds is in vertex colours.
    shade = math_node('ADD', math_node('MULTIPLY', math_node('POWER', ao.outputs['AO'], 1.35), 0.66), 0.34)
    lit = mix(1.0, colour, shade, 'MULTIPLY')
    em = N('ShaderNodeEmission')
    L(lit, em.inputs[0])
    out = N('ShaderNodeOutputMaterial')
    L(em.outputs[0], out.inputs[0])
    # Cycles already turns the shading normal towards the viewer on back faces.
    half = N('ShaderNodeVectorMath')
    half.operation = 'MULTIPLY_ADD'
    half.inputs[1].default_value = (0.5, 0.5, 0.5)
    half.inputs[2].default_value = (0.5, 0.5, 0.5)
    L(bump.outputs[0], half.inputs[0])
    a1 = N('ShaderNodeOutputAOV')
    a1.aov_name = 'nrm'
    L(half.outputs[0], a1.inputs[0])
    comb = N('ShaderNodeCombineColor')
    dry = vc.outputs[1]
    L(math_node('ADD', rough, math_node('MULTIPLY', dry, 0.35), True), comb.inputs[0])
    L(math_node('MULTIPLY', trans, math_node('SUBTRACT', 1.0, math_node('MULTIPLY', dry, 0.55)), True), comb.inputs[1])
    L(ao.outputs['AO'], comb.inputs[2])
    a2 = N('ShaderNodeOutputAOV')
    a2.aov_name = 'mat'
    L(comb.outputs[0], a2.inputs[0])
    _materials[name] = m
    return m


def mesh_from(bag):
    v, f, uv, tint, mat = bag.merged()
    me = bpy.data.meshes.new('cell')
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    me.loops.add(len(f) * 4)
    me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set('loop_start', np.arange(0, len(f) * 4, 4, dtype=np.int32))
    me.polygons.foreach_set('material_index', mat.astype(np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    layer = me.uv_layers.new(name='UVMap')
    layer.data.foreach_set('uv', uv[f.ravel()].astype(np.float32).ravel())
    col = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
    col.data.foreach_set('color', tint.astype(np.float32).ravel())
    me.update()
    me.validate()
    for s in bag.skins:
        me.materials.append(material_for(s))
    return me


def setup_scene(spp):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = spp
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
    sc.cycles.filter_width = 1.25
    sc.cycles.seed = 7
    sc.render.film_transparent = True
    sc.render.use_persistent_data = False
    sc.render.resolution_percentage = 100
    st = sc.render.image_settings
    if hasattr(st, 'media_type'):
        st.media_type = 'MULTI_LAYER_IMAGE'
    st.file_format = 'OPEN_EXR_MULTILAYER'
    st.color_depth = '32'
    vl = sc.view_layers[0]
    for n in ('nrm', 'mat'):
        a = vl.aovs.add()
        a.name = n
        a.type = 'COLOR'
    sc.world = bpy.data.worlds.new('w')
    return sc


def read_layers(path):
    """Blender writes one part per pass."""
    inp = oiio.ImageInput.open(path)
    out = {}
    part = 0
    while inp.seek_subimage(part, 0):
        spec = inp.spec()
        data = inp.read_image(part, 0, 0, spec.nchannels, oiio.FLOAT)
        names = list(spec.channelnames)
        for key in ('Combined', 'nrm', 'mat'):
            idx = {n.split('.')[-1]: i for i, n in enumerate(names) if key in n.split('.')}
            if idx:
                out[key] = data[..., [idx[c] for c in ('RGBA' if 'R' in idx else 'XYZ') if c in idx]]
        part += 1
    inp.close()
    return out


AO_DISTANCE = 0.16


def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--set', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--cells')
    ap.add_argument('--atlas')
    ap.add_argument('--part', default='0/1')
    ap.add_argument('--spp', type=int, default=40)
    a = ap.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)
    cells = FloraSet(a.set).module('cells')
    SKINS.update(cells.SKINS)
    CELLS, LAYOUT, REACH = cells.CELLS, cells.LAYOUT, cells.REACH
    places = {n: r for atlas in LAYOUT.values() for n, r in atlas.items()}
    if a.cells:
        names = a.cells.split(',')
    else:
        names = [n for n in (LAYOUT[a.atlas] if a.atlas else places) if n in CELLS]
        i, n = map(int, a.part.split('/'))
        names = sorted(names, key=lambda q: -places[q][2] * places[q][3])[i::n]
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    sc = setup_scene(a.spp)
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    for name in names:
        t0 = time.time()
        bag = Bag()
        mode = CELLS[name](bag, rng_for(name))
        reach = REACH[name]
        _, _, cw, ch = places[name]
        pw, ph = cw * UNIT, ch * UNIT
        inner = 1 - 2 * MARGIN
        # `reach` is the real width ('centre') or height of the picture; leaves beyond it are dropped.
        if mode == 'centre':
            width, height = reach, reach * ph / pw
            cx = cy = 0.0
        else:
            width, height = reach * pw / ph, reach
            cx = 0.0
            cy = height * (0.5 - MARGIN) if mode == 'base' else -height * (0.5 - MARGIN)
        bag.window(cx - width * inner / 2, cx + width * inner / 2, cy - height * inner / 2 - (0.02 * height if mode == 'base' else 0), cy + height * inner / 2)
        lo, hi = bag.bounds()
        me = mesh_from(bag)
        ob = bpy.data.objects.new(name, me)
        sc.collection.objects.link(ob)
        cam.location = (cx, cy, hi[2] + 2)
        cam_data.ortho_scale = max(width, height)
        cam_data.clip_end = hi[2] - lo[2] + 10
        sc.render.resolution_x, sc.render.resolution_y = pw, ph
        path = os.path.join(a.out, f'{name}.exr')
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        maps = read_layers(path)
        os.remove(path)
        alpha = maps['Combined'][..., 3]
        np.savez_compressed(os.path.join(a.out, f'{name}.npz'), albedo=maps['Combined'][..., :3].astype(np.float32), alpha=alpha.astype(np.float32),
                            normal=maps['nrm'][..., :3].astype(np.float32), mat=maps['mat'][..., :3].astype(np.float32),
                            size=np.array([width, height]), anchor=np.array([0.5, 0.5 if mode == 'centre' else MARGIN if mode == 'base' else 1 - MARGIN]))
        print(f'[cell] {name}: {width:.2f} x {height:.2f} m, {len(bag.merged()[1])} quads, cover {(alpha > 0.5).mean():.2f}, {time.time() - t0:.1f} s', flush=True)
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)


main()
