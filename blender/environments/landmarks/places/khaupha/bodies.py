"""
Living shapes out of soft volumes: limbs and bodies are cones and ellipsoids that melt into each other, turned into a skin
by OpenVDB and thinned by Blender to the wanted number of triangles.
"""
import bpy
import openvdb
from kit import *  # noqa: F401,F403


def limb(a, b, r0, r1, look=0, melt=.05):
    """Cone with round ends."""
    return ('limb', np.asarray(a, float), np.asarray(b, float), r0, r1, look, melt)


def blob(c, r, look=0, melt=.08, lean=0.):
    """Ellipsoid; lean = degrees it is tipped about the Y axis, nose down for positive ones."""
    return ('blob', np.asarray(c, float), np.asarray(r, float), math.radians(lean), 0, look, melt)


def distance(s, p):
    kind, a, b, r0, r1, _, _ = s
    if kind == 'limb':
        d = b - a
        h = np.clip((p - a) @ d / (d @ d), 0, 1)
        return np.linalg.norm(p - a - h[..., None] * d, axis=-1) - (r0 + (r1 - r0) * h)
    q = p - a
    c, si = math.cos(r0), math.sin(r0)
    q = np.stack([q[..., 0] * c - q[..., 2] * si, q[..., 1], q[..., 0] * si + q[..., 2] * c], -1)
    k0 = np.linalg.norm(q / b, axis=-1)
    k1 = np.linalg.norm(q / (b * b), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def skin(shapes, voxel):
    """Points and faces of the melted volume."""
    lo = np.min([np.minimum(s[1], s[2]) - max(s[3], s[4]) if s[0] == 'limb' else s[1] - s[2].max() for s in shapes], 0) - .06
    hi = np.max([np.maximum(s[1], s[2]) + max(s[3], s[4]) if s[0] == 'limb' else s[1] + s[2].max() for s in shapes], 0) + .06
    n = np.ceil((hi - lo) / voxel).astype(int) + 1
    p = np.stack(np.meshgrid(*(lo[i] + np.arange(n[i]) * voxel for i in range(3)), indexing='ij'), -1)
    field = None
    for s in shapes:
        d = distance(s, p)
        if field is None:
            field = d
        else:
            k = s[6]
            h = np.maximum(k - np.abs(field - d), 0) / k
            field = np.minimum(field, d) - h * h * k * .25
    grid = openvdb.FloatGrid(float(field.max()))
    grid.copyFromArray(field.astype(np.float32))
    pts, tri, quad = grid.convertToPolygons(0.0, 0.0)
    faces = [tuple(int(i) for i in f)[::-1] for f in tri] + [tuple(int(i) for i in f)[::-1] for f in quad]
    return np.asarray(pts, float) * voxel + lo, faces


def thin(pts, faces, want):
    """Collapses edges until about `want` triangles are left."""
    mesh = bpy.data.meshes.new('body')
    mesh.from_pydata([tuple(p) for p in pts], [], faces)
    ob = bpy.data.objects.new('body', mesh)
    bpy.context.scene.collection.objects.link(ob)
    have = sum(len(f) - 2 for f in faces)
    ob.modifiers.new('smooth', 'SMOOTH').iterations = 2
    m = ob.modifiers.new('thin', 'DECIMATE')
    m.ratio = min(1, want / have)
    done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    p = np.array([v.co[:] for v in done.vertices])
    f = [tuple(q.vertices) for q in done.polygons]
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(mesh)
    v = p[np.array(f[0])]
    # Faces must look outwards: the summed volume tells.
    vol = sum(np.dot(p[q[0]], np.cross(p[q[1]], p[q[2]])) for q in f)
    return p, f if vol > 0 else [q[::-1] for q in f]


def grow(part, shapes, want, looks, voxel=.022, uv=None, tint=None, smooth=85):
    """Adds the melted body to a part. looks[i] = style of the shapes with look i; tint(points) varies it."""
    pts, faces = thin(*skin(shapes, voxel), want)
    near = np.argmin([distance(s, pts) - .004 * (i > 0) for i, s in enumerate(shapes)], 0)
    look = np.array([s[5] for s in shapes])[near]
    vary = np.ones((len(pts), 3)) if tint is None else np.broadcast_to(np.asarray(tint(pts), float).reshape(len(pts), -1), (len(pts), 3))
    colour = np.array([looks[i].tint for i in look]) * vary
    # One mapping for the whole body, so that corners are shared: seen from the side, with the width folded down.
    flat = (np.stack([pts[:, 0] + .35 * pts[:, 1], pts[:, 2] + .8 * np.abs(pts[:, 1])], 1) if uv is None else uv(pts))
    for f in faces:
        i = np.array(f)
        kinds = [look[k] for k in f]
        st = looks[max(set(kinds), key=kinds.count)]
        part.add(pts[i], st.but(smooth=smooth), uv=flat[i], tint=colour[i])
    return part
