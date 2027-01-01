"""
What every car goes through once its parts are modelled: ambient occlusion, vertex colours, export, for three levels of detail.

Every named node is an empty at its pivot with the triangles in a child, so that later quantisation cannot move the
pivots. The vertex colour holds in red the ambient occlusion, baked by Cycles against the whole car standing on the
ground, in green and blue what `marks` says, and in alpha 0 for the spokes, which the game replaces by a blur on a fast
wheel.
"""
import sys
from pathlib import Path

import bpy
import numpy as np
import scene

OUT = Path(__file__).resolve().parent.parent / 'exports' / 'vehicles'
CLEAR = ('glass', 'lens')       # does not shade anything
REACH = .75                     # metres over which surfaces darken each other
SAMPLES = 160


def gpu():
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'METAL'
    s.cycles.device = 'GPU'
    s.cycles.samples = SAMPLES
    s.render.threads_mode = 'FIXED'
    s.render.threads = 3
    s.world = bpy.data.worlds.new('ao')
    s.world.light_settings.distance = REACH


def bake(nodes):
    """Occlusion per vertex of each kernel mesh, as {id(mesh): array}."""
    scene.floor()
    objects, spans = [], []
    for name, (meshes, origin) in nodes.items():
        # The seal along the belt line overlaps the panels: left in, it would blacken their outermost vertices.
        solid = [m for m in meshes if m.mat not in CLEAR and not (name == 'Body' and m.mat == 'rubber')]
        if not solid:
            continue
        ob = scene.to_object(f'ao_{name}', solid)
        ob.location = origin
        layer = ob.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
        ob.data.color_attributes.active_color = layer
        objects.append(ob)
        spans.append(solid)
    for ob in bpy.context.scene.objects:
        ob.select_set(ob in objects)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    out = {}
    for ob, meshes in zip(objects, spans):
        v = np.empty(len(ob.data.vertices) * 4, np.float32)
        ob.data.color_attributes['ao'].data.foreach_get('color', v)
        v = v.reshape(-1, 4)[:, 0]
        k = 0
        for m in meshes:
            out[id(m)] = np.maximum(v[k:k + len(m.p)], m.least)
            k += len(m.p)
    for ob in objects:
        bpy.data.objects.remove(ob)
    bpy.data.objects.remove(bpy.data.objects['floor'])
    return out


def spin_average(meshes, ao):
    """A turning wheel has no top or bottom: spokes share the occlusion between the five sectors, all else round the axle."""
    for m in meshes:
        r = np.hypot(m.p[:, 1], m.p[:, 2])
        a = np.arctan2(m.p[:, 2], m.p[:, 1]) % (2 * np.pi / 5) * m.spoke
        a = np.where(a > 2 * np.pi / 5 - 1e-3, 0, a)
        key = np.round(np.stack([m.p[:, 0] / 5e-4, r / 5e-4, a / 2e-2, m.n[:, 0] / .1], 1)).astype(int)
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        v = ao[id(m)]
        ao[id(m)] = (np.bincount(inv, v) / np.bincount(inv))[inv]


def marks(m):
    """Green and blue of the vertex colour: closeness of a shut line, or the direction across a slim light (octahedral)."""
    if m.across is None:
        return np.stack([np.ones(len(m.p)) if m.line is None else m.line, np.ones(len(m.p))], 1)
    d = m.across[:, [0, 2, 1]] * [-1, -1, 1]                    # axes of glTF, where v also runs the other way
    d = d / np.abs(d).sum(1, keepdims=True)
    o = d[:, :2]
    return np.where(d[:, 2:] < 0, (1 - np.abs(o[:, ::-1])) * np.where(o < 0, -1, 1), o) * .5 + .5


def merge(meshes):
    """One mesh per material, in a fixed order."""
    order = list(dict.fromkeys(m.mat for m in meshes))
    return [(mat, [m for m in meshes if m.mat == mat]) for mat in order]


def export(nodes, ao, path):
    root = bpy.data.objects.new('CarRoot', None)
    bpy.context.scene.collection.objects.link(root)
    for name, (meshes, origin) in nodes.items():
        pivot = bpy.data.objects.new(name, None)
        pivot.location = origin
        pivot.parent = root
        bpy.context.scene.collection.objects.link(pivot)
        meshes = [m for m in meshes if len(m.f)]
        if not meshes:
            continue
        ordered = [m for _, group in merge(meshes) for m in group]
        ob = scene.to_object(f'{name}_mesh', ordered, pivot)
        layer = ob.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
        v = np.concatenate([ao.get(id(m), np.ones(len(m.p))) for m in ordered])
        solid = np.concatenate([np.full(len(m.p), 0. if m.spoke else 1.) for m in ordered])
        layer.data.foreach_set('color', np.column_stack([v, np.vstack([marks(m) for m in ordered]), solid]).astype(np.float32).ravel())
        ob.data.color_attributes.active_color = layer
    for ob in bpy.context.scene.objects:
        ob.select_set(True)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                              export_normals=True, export_texcoords=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_materials='EXPORT', export_animations=False, export_skins=False, export_morph=False,
                              export_cameras=False, export_lights=False)


def run(name, assemble):
    """
    Builds a car at the levels of detail that the command line asks for, `-- 012 [draft] [count]`. `assemble(lod)` gives its
    nodes as {name: (meshes, pivot)}. `draft` leaves the occlusion out, for work on the form; `count` says where the triangles are.
    """
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for lod in map(int, args[0] if args else '012'):
        scene.reset()
        nodes = {n: ([m for m in ms if m is not None and len(m.f)], o) for n, (ms, o) in assemble(lod).items()}
        ao = {}
        if 'draft' not in args:
            gpu()
            ao = bake(nodes)
            for w in 'FR':
                spin_average(nodes[f'Wheel_{w}R'][0] + nodes[f'Wheel_{w}L'][0], ao)
        export(nodes, ao, OUT / (name + (f'_lod{lod}' if lod else '') + '.glb'))
        count = {n: sum(len(m.f) for m in ms) for n, (ms, _) in nodes.items()}
        p = np.vstack([m.p + o for ms, o in nodes.values() for m in ms])
        print(f'[{name}] lod {lod}: {sum(count.values())} triangles, {count}')
        print(f'[{name}] box {p.min(0).round(4)} {p.max(0).round(4)}' + (f', occlusion {min(v.min() for v in ao.values()):.2f}..{max(v.max() for v in ao.values()):.2f}' if ao else ''))
        if 'count' in args:
            for m in sorted(nodes['Body'][0], key=lambda m: -len(m.f))[::2][:26]:
                print(f'[{name}]   {m.mat} {len(m.f)} at {m.p.mean(0).round(2)}')
