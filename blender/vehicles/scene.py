"""Blender side: turns kernel meshes into objects with materials."""
import bpy
import numpy as np


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color=(.5, .5, .5), metal=0.0, rough=.5, coat=0.0, emit=0.0, alpha=1.0, spec=.5):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    s = b.inputs
    s['Base Color'].default_value = (*color, 1)
    s['Metallic'].default_value = metal
    s['Roughness'].default_value = rough
    s['Coat Weight'].default_value = coat
    s['Coat Roughness'].default_value = .03
    s['Specular IOR Level'].default_value = spec
    s['Alpha'].default_value = alpha
    if emit:
        s['Emission Color'].default_value = (*color, 1)
        s['Emission Strength'].default_value = emit
    m.use_backface_culling = False
    return m


# Roughly how the parts look, for viewers other than the game, which mixes its own materials.
LOOKS = {
    'paint': dict(color=(.52, .035, .012), metal=.25, rough=.38, coat=1),
    'paint_dark': dict(color=(.022, .024, .028), metal=.6, rough=.38, coat=1),
    'carbon': dict(color=(.018, .018, .020), rough=.35, coat=1),
    'glass': dict(color=(.010, .012, .014), rough=.03, coat=1, alpha=.42),
    'rubber': dict(color=(.014, .014, .015), rough=.85),
    'rim': dict(color=(.10, .10, .11), metal=1, rough=.28),
    'disc': dict(color=(.30, .30, .31), metal=1, rough=.35),
    'caliper': dict(color=(.50, .30, .03), rough=.35, coat=1),
    'headlight': dict(color=(1, .96, .9), emit=6),
    'taillight': dict(color=(1, .02, .008), emit=5),
    'brakelight': dict(color=(.10, .004, .002), rough=.15, coat=1),
    'exhaust': dict(color=(.45, .40, .36), metal=1, rough=.25),
    'interior': dict(color=(.020, .020, .022), rough=.75),
    'metal': dict(color=(.45, .45, .47), metal=1, rough=.3),
    'grille': dict(color=(.010, .010, .011), rough=.6),
    'plate': dict(color=(.8, .8, .78), rough=.4),
    'lens': dict(color=(.9, .95, 1), rough=.02, alpha=.10),
    'mirror': dict(color=(.75, .78, .8), metal=1, rough=.03),
}


def to_object(name, meshes, parent=None):
    """One object from several kernel meshes; each distinct material name becomes a slot."""
    meshes = [m for m in meshes if m is not None and len(m.f)]
    if not meshes:
        return None
    mats = list(dict.fromkeys(m.mat for m in meshes))
    o = np.cumsum([0] + [len(m.p) for m in meshes])
    p = np.vstack([m.p for m in meshes])
    n = np.vstack([m.n for m in meshes])
    uv = np.vstack([m.uv for m in meshes])
    f = np.vstack([m.f + k for m, k in zip(meshes, o)])
    slot = np.concatenate([np.full(len(m.f), mats.index(m.mat)) for m in meshes])
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(p))
    me.vertices.foreach_set('co', p.astype(np.float32).ravel())
    me.loops.add(len(f) * 3)
    me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set('loop_start', np.arange(0, len(f) * 3, 3, dtype=np.int32))
    me.polygons.foreach_set('material_index', slot.astype(np.int32))
    me.update(calc_edges=True)
    layer = me.uv_layers.new(name='UVMap')
    layer.data.foreach_set('uv', uv[f.ravel()].astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices(n.astype(np.float32))
    for m in mats:
        me.materials.append(material(m, **LOOKS.get(m, {})))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def floor():
    me = bpy.data.meshes.new('floor')
    s = 30
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(material('floor', color=(.09, .09, .095), rough=.42))
    ob = bpy.data.objects.new('floor', me)
    bpy.context.scene.collection.objects.link(ob)
