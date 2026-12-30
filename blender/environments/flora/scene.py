"""Blender side of the plants: atlas materials, meshes from a set's plants.py, orthographic data renders. Import from scripts run with `blender -b -P`."""
import math
import os
import sys

import bpy
import numpy as np
import OpenImageIO as oiio

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import floraset  # noqa: E402


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def load_image(path, data):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    img.alpha_mode = 'CHANNEL_PACKED'
    return img


def foliage_material(atlas, lit=False):
    """lit: ordinary shading for contact sheets. Otherwise the material writes albedo, normal and data passes."""
    m = bpy.data.materials.new(f'{atlas}_{"lit" if lit else "data"}')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N, L = t.nodes.new, t.links.new

    def op(kind, a, b=None, clamp=False):
        n = N('ShaderNodeMath')
        n.operation = kind
        n.use_clamp = clamp
        for i, q in enumerate((a, b)):
            if q is None:
                continue
            if isinstance(q, (int, float)):
                n.inputs[i].default_value = q
            else:
                L(q, n.inputs[i])
        return n.outputs[0]

    def vec(kind, a, b=None, c=None):
        n = N('ShaderNodeVectorMath')
        n.operation = kind
        for i, q in enumerate((a, b, c)):
            if q is None:
                continue
            if isinstance(q, (tuple, list)):
                n.inputs[i].default_value = q
            else:
                L(q, n.inputs[i])
        return n.outputs[0]
    uv = N('ShaderNodeUVMap').outputs[0]
    alb = N('ShaderNodeTexImage')
    alb.image = load_image(os.path.join(floraset.current().textures, f'{atlas}_albedo.webp'), False)
    srf = N('ShaderNodeTexImage')
    srf.image = load_image(os.path.join(floraset.current().textures, f'{atlas}_surface.webp'), True)
    for n in (alb, srf):
        n.interpolation = 'Linear'
        L(uv, n.inputs[0])
    vc = N('ShaderNodeVertexColor')
    vc.layer_name = 'col'
    info = N('ShaderNodeObjectInfo')
    parts = N('ShaderNodeSeparateColor')
    L(vc.outputs[0], parts.inputs[0])
    ao, _, phase = parts.outputs
    sep = N('ShaderNodeSeparateColor')
    L(srf.outputs[0], sep.inputs[0])
    nx, ny, rough = sep.outputs
    trans = srf.outputs[1]
    solid = op('GREATER_THAN', alb.outputs[1], 0.5)
    vary = op('ADD', op('MULTIPLY', phase, 0.3), 0.85)
    tint = N('ShaderNodeMix')
    tint.data_type, tint.blend_type = 'RGBA', 'MULTIPLY'
    tint.inputs[0].default_value = 1
    L(alb.outputs[0], tint.inputs[6])
    L(info.outputs['Color'], tint.inputs[7])
    colour = vec('SCALE', tint.outputs[2])
    colour.node.inputs['Scale'].default_value = 1
    L(vary, colour.node.inputs['Scale'])
    # Bent vertex normal plus the relief of the picture.
    geo = N('ShaderNodeNewGeometry')
    nm = N('ShaderNodeNormalMap')
    nm.uv_map = 'UVMap'
    comb = N('ShaderNodeCombineColor')
    L(nx, comb.inputs[0])
    L(ny, comb.inputs[1])
    comb.inputs[2].default_value = 1.0
    L(comb.outputs[0], nm.inputs[1])
    at = N('ShaderNodeAttribute')
    at.attribute_name = 'bent'
    leaf_relief = vec('SUBTRACT', nm.outputs[0], geo.outputs['Normal'])
    normal = vec('NORMALIZE', vec('MULTIPLY_ADD', leaf_relief, (0.55, 0.55, 0.55), at.outputs['Vector']))
    out = N('ShaderNodeOutputMaterial')
    clear_ = N('ShaderNodeBsdfTransparent')
    mixer = N('ShaderNodeMixShader')
    L(solid, mixer.inputs[0])
    L(clear_.outputs[0], mixer.inputs[1])
    if lit:
        shade = vec('SCALE', colour)
        L(ao, shade.node.inputs['Scale'])
        p = N('ShaderNodeBsdfDiffuse')
        L(shade, p.inputs[0])
        L(normal, p.inputs['Normal'])
        tr = N('ShaderNodeBsdfTranslucent')
        L(shade, tr.inputs[0])
        g = N('ShaderNodeBsdfGlossy')
        L(rough, g.inputs['Roughness'])
        L(normal, g.inputs['Normal'])
        a = N('ShaderNodeMixShader')
        a.inputs[0].default_value = 0.3
        L(p.outputs[0], a.inputs[1])
        L(tr.outputs[0], a.inputs[2])
        b = N('ShaderNodeMixShader')
        b.inputs[0].default_value = 0.05
        L(a.outputs[0], b.inputs[1])
        L(g.outputs[0], b.inputs[2])
        L(b.outputs[0], mixer.inputs[2])
    else:
        em = N('ShaderNodeEmission')
        L(colour, em.inputs[0])
        L(em.outputs[0], mixer.inputs[2])
        coded = vec('SCALE', vec('MULTIPLY_ADD', normal, (0.5, 0.5, 0.5), (0.5, 0.5, 0.5)))
        L(solid, coded.node.inputs['Scale'])
        a1 = N('ShaderNodeOutputAOV')
        a1.aov_name = 'nrm'
        L(coded, a1.inputs[0])
        cc = N('ShaderNodeCombineColor')
        L(ao, cc.inputs[0])
        L(rough, cc.inputs[1])
        L(trans, cc.inputs[2])
        packed = vec('SCALE', cc.outputs[0])
        L(solid, packed.node.inputs['Scale'])
        a2 = N('ShaderNodeOutputAOV')
        a2.aov_name = 'mat'
        L(packed, a2.inputs[0])
        place = vec('SCALE', geo.outputs['Position'])
        L(solid, place.node.inputs['Scale'])
        a3 = N('ShaderNodeOutputAOV')
        a3.aov_name = 'pos'
        L(place, a3.inputs[0])
    L(mixer.outputs[0], out.inputs[0])
    return m


def to_blender(v):
    """glTF axes (y up) to Blender axes (z up)."""
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def plant_mesh(name, m, material):
    me = bpy.data.meshes.new(name)
    v, f = to_blender(m['pos']), m['tri']
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    me.loops.add(len(f) * 3)
    me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set('loop_start', np.arange(0, len(f) * 3, 3, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    uv = m['uv'][f.ravel()].copy()
    uv[:, 1] = 1 - uv[:, 1]
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel())
    me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', m['col'].astype(np.float32).ravel())
    me.attributes.new('bent', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', to_blender(m['nrm']).astype(np.float32).ravel())
    me.update()
    me.materials.append(material)
    return me


def put(me, location, turn=0.0, scale=1.0, colour=(1, 1, 1), tilt=(0.0, 0.0), collection=None):
    o = bpy.data.objects.new(me.name, me)
    o.location = location
    o.rotation_euler = (tilt[0], tilt[1], turn)
    o.scale = (scale, scale, scale) if np.isscalar(scale) else scale
    o.color = (*colour, 1)
    (collection or bpy.context.scene.collection).objects.link(o)
    return o


def setup(spp, layers=('nrm', 'mat', 'pos'), width=1.2):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = spp
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.cycles.transparent_max_bounces = 128
    sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
    sc.cycles.filter_width = width
    sc.cycles.seed = 11
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    sc.render.resolution_percentage = 100
    vl = sc.view_layers[0]
    for n in layers:
        a = vl.aovs.add()
        a.name = n
        a.type = 'COLOR'
    sc.world = bpy.data.worlds.new('w')
    return sc


def exr(sc):
    st = sc.render.image_settings
    if hasattr(st, 'media_type'):
        st.media_type = 'MULTI_LAYER_IMAGE'
    st.file_format = 'OPEN_EXR_MULTILAYER'
    st.color_depth = '32'


def read_layers(path, keys=('Combined', 'nrm', 'mat', 'pos')):
    inp = oiio.ImageInput.open(path)
    out, part = {}, 0
    while inp.seek_subimage(part, 0):
        spec = inp.spec()
        data = inp.read_image(part, 0, 0, spec.nchannels, oiio.FLOAT)
        for key in keys:
            idx = {n.split('.')[-1]: i for i, n in enumerate(spec.channelnames) if key in n.split('.')}
            if idx:
                out[key] = data[..., [idx[c] for c in ('RGBA' if 'R' in idx else 'XYZ') if c in idx]]
        part += 1
    inp.close()
    return out


def ortho_camera(sc, location, rotation, width, clip=400):
    d = bpy.data.cameras.new('cam')
    d.type = 'ORTHO'
    d.ortho_scale = width
    d.clip_start, d.clip_end = 0.01, clip
    c = bpy.data.objects.new('cam', d)
    c.location, c.rotation_euler = location, rotation
    sc.collection.objects.link(c)
    sc.camera = c
    return c


def arguments():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


RAD = math.pi / 180
