"""
Renders real geometry straight from above into a periodic tile: colour, normal, height, roughness and coverage
as float arrays (Blender side of forestfloor and grass). Geometry is one mesh built with numpy; everything near an
edge is repeated on the opposite side, so the picture wraps.
"""
import math
import os
import sys

import bpy
import numpy as np

SCRATCH = os.environ.get('ROCKS_SCRATCH', os.path.join(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..')), 'blender', 'cache', 'rocks'))
os.makedirs(SCRATCH, exist_ok=True)


def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Batch:
    """Collects instances of small quad meshes: verts (m, 3), quads (q, 4), per-vertex colour, normal and roughness."""

    def __init__(self, size):
        self.size = size
        self.v, self.q, self.c, self.n, self.r = [], [], [], [], []
        self.count = 0

    def add(self, verts, quads, color, normal, rough):
        """verts (k, m, 3) world positions of k instances that share `quads`."""
        k, m, _ = verts.shape
        color = np.broadcast_to(color, (k, m, 3))
        rough = np.broadcast_to(rough, (k, m))
        lo, hi = verts[..., :2].min(1), verts[..., :2].max(1)
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                off = np.array([ox * self.size, oy * self.size])
                keep = ((hi + off) > -0.02).all(1) & ((lo + off) < self.size + 0.02).all(1)
                if not keep.any():
                    continue
                p = verts[keep].copy()
                p[..., :2] += off
                j = keep.sum()
                self.v.append(p.reshape(-1, 3).astype(np.float32))
                self.c.append(color[keep].reshape(-1, 3).astype(np.float32))
                self.n.append(normal[keep].reshape(-1, 3).astype(np.float32))
                self.r.append(rough[keep].reshape(-1).astype(np.float32))
                self.q.append((quads[None] + (np.arange(j) * m)[:, None, None]).reshape(-1, 4) + self.count)
                self.count += j * m

    def mesh(self):
        v, q = np.concatenate(self.v), np.concatenate(self.q).astype(np.int32)
        me = bpy.data.meshes.new('tile')
        me.vertices.add(len(v))
        me.vertices.foreach_set('co', v.ravel())
        me.loops.add(q.size)
        me.loops.foreach_set('vertex_index', q.ravel())
        me.polygons.add(len(q))
        me.polygons.foreach_set('loop_start', np.arange(0, q.size, 4, dtype=np.int32))
        me.update(calc_edges=True)
        a = me.attributes.new('col', 'FLOAT_VECTOR', 'POINT')
        a.data.foreach_set('vector', np.concatenate(self.c).ravel())
        a = me.attributes.new('nrm', 'FLOAT_VECTOR', 'POINT')
        a.data.foreach_set('vector', np.concatenate(self.n).ravel())
        a = me.attributes.new('rgh', 'FLOAT', 'POINT')
        a.data.foreach_set('value', np.concatenate(self.r))
        print('mesh: %d vertices, %d quads' % (len(v), len(q)))
        return me


def frames(verts, rows, cols):
    """Smooth normals of k grids of rows x cols vertices, always pointing up."""
    k = verts.shape[0]
    g = verts.reshape(k, rows, cols, 3)
    a = np.gradient(g, axis=1)
    b = np.gradient(g, axis=2)
    n = np.cross(a, b).reshape(k, -1, 3)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    n *= np.where(n[..., 2:] < 0, -1, 1)
    return n


def grid_quads(rows, cols):
    i = np.arange((rows - 1) * cols).reshape(rows - 1, cols)[:, :-1].ravel()
    return np.stack([i, i + 1, i + cols + 1, i + cols], 1)


def render(batch, size, n, name, samples=40):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    ob = bpy.data.objects.new('tile', batch.mesh())
    scene.collection.objects.link(ob)
    mat = bpy.data.materials.new('aov')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(emit.outputs[0], out.inputs[0])
    layer = scene.view_layers[0]

    def aov(label, kind, socket):
        slot = layer.aovs.add()
        slot.name = label
        slot.type = kind
        node = nt.nodes.new('ShaderNodeOutputAOV')
        node.aov_name = label
        nt.links.new(socket, node.inputs['Value' if kind == 'VALUE' else 'Color'])

    def attribute(label):
        node = nt.nodes.new('ShaderNodeAttribute')
        node.attribute_name = label
        return node

    col = attribute('col')
    nt.links.new(col.outputs['Vector'], emit.inputs[0])
    aov('alb', 'COLOR', col.outputs['Vector'])
    aov('nrm', 'COLOR', attribute('nrm').outputs['Vector'])
    aov('rgh', 'VALUE', attribute('rgh').outputs['Fac'])
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], sep.inputs[0])
    aov('hgt', 'VALUE', sep.outputs['Z'])
    one = nt.nodes.new('ShaderNodeValue')
    one.outputs[0].default_value = 1.0
    aov('cov', 'VALUE', one.outputs[0])
    ob.data.materials.append(mat)

    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = size
    cam.clip_end = 20
    co = bpy.data.objects.new('cam', cam)
    co.location = (size / 2, size / 2, 5)
    scene.collection.objects.link(co)
    scene.camera = co
    r = scene.render
    r.engine = 'CYCLES'
    r.resolution_x = r.resolution_y = n
    r.resolution_percentage = 100
    r.film_transparent = True
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
    scene.cycles.filter_width = 1.35
    r.image_settings.media_type = 'MULTI_LAYER_IMAGE' if hasattr(r.image_settings, 'media_type') else 'IMAGE'
    r.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
    r.image_settings.color_depth = '32'
    path = os.path.join(SCRATCH, f'{name}_layers.exr')
    r.filepath = path
    bpy.ops.render.render(write_still=True)

    import OpenImageIO as oiio
    f = oiio.ImageInput.open(path)
    parts, i = {}, 0
    while f.seek_subimage(i, 0):
        spec = f.spec()
        data = np.asarray(f.read_image(i, 0, 0, spec.nchannels, 'float')).reshape(spec.height, spec.width, spec.nchannels)
        for c, channel in enumerate(spec.channelnames):
            parts[channel.split('.', 1)[1]] = data[..., c]
        i += 1
    f.close()
    cov = parts['cov.X']
    w = np.maximum(cov, 1e-4)
    rgb = lambda k: np.stack([parts[f'{k}.{c}'] for c in 'RGB'], -1) / w[..., None]
    arrays = dict(cov=cov, alb=rgb('alb'), nrm=rgb('nrm'), rgh=parts['rgh.X'] / w, hgt=parts['hgt.X'] / w)
    # Image rows run from the top; the tile's rows grow with v.
    np.savez(os.path.join(SCRATCH, f'{name}_layers.npz'), **{k: np.flipud(a).astype(np.float32) for k, a in arrays.items()})
    os.remove(path)
    print('rendered', name, {k: (float(a.min()), float(a.mean()), float(a.max())) for k, a in arrays.items()})
