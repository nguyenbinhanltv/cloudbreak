"""
Volumes, pictures and the packed files of hero rocks. A set is a module beside this file (karst.py, honey.py) with NAMES, make(name) and SET.
    uv run --with numpy --with scipy --with pillow python bake.py volume   <set> <folder> [names]
    (mesh.py in Blender)
    uv run ... python bake.py pictures <set> <folder> [names]
    uv run ... python bake.py pack     <set> <folder> <out folder>
pictures: relief = normal of the full detail in the space of the rock (octahedral, R G) and occlusion (B); paint = colour of the stone, sRGB.
"""
import importlib
import json
import struct
import subprocess
import sys
import time

from field import *


# ------------------------------------------------------------------------------------------------ volume

def filled(d, h, lo, fill):
    """A copy at half the grain in which gaps narrower than `fill` metres are closed: triangles cannot follow them, the pictures still show them."""
    n = [k // 2 for k in d.shape]
    d = d[:n[0] * 2, :n[1] * 2, :n[2] * 2].reshape(n[0], 2, n[1], 2, n[2], 2).mean((1, 3, 5))
    r, pad = fill / 2, int(fill / 2 / (2 * h)) + 3
    out = np.pad(d > 0, pad, constant_values=True)
    grown = ndimage.distance_transform_edt(out).astype(F) * 2 * h <= r
    inner = ndimage.distance_transform_edt(grown).astype(F) * 2 * h
    closed = (r - inner)[tuple(slice(pad, pad + k) for k in n)] + h
    return ndimage.gaussian_filter(np.minimum(d, closed), 0.6), 2 * h, lo + 0.5 * h


def volume(rock, name, folder):
    t = time.time()
    f = Field(rock.shape, rock.lo, rock.hi, rock.h)
    extra = dict(back=rock.back) if getattr(rock, 'back', None) is not None else {}
    fill = getattr(rock, 'fill', 0)
    if fill:
        solid, h2, lo2 = filled(np.clip(f.d, -9 * rock.h, 9 * rock.h), f.h, np.asarray(f.lo), fill)
        extra.update(solid=solid.astype(np.float16), solid_h=h2, solid_lo=lo2)
    np.savez(f'{folder}/{name}_volume.npz', d=np.clip(f.d, -9 * rock.h, 9 * rock.h).astype(np.float16), h=f.h, lo=f.lo, tris=np.array(rock.tris), deep=rock.sink, **extra)
    print(name, f.n, 'volume %.0fs' % (time.time() - t), flush=True)


def reopen(rock, name, folder):
    z = np.load(f'{folder}/{name}_volume.npz')
    f = Field.__new__(Field)
    f.d, f.h, f.lo, f.fn = z['d'].astype(F), float(z['h']), z['lo'], rock.shape
    f.n = f.d.shape
    f.soften()
    return f


# ------------------------------------------------------------------------------------------------ pictures

def raster(uv, faces, size):
    """Which triangle covers each texel, and where in it."""
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), F)
    q = uv * size - 0.5
    for t, (a, b, c) in enumerate(faces):
        A, B, C = q[a], q[b], q[c]
        x0, x1 = int(max(0, np.floor(min(A[0], B[0], C[0])))), int(min(size - 1, np.ceil(max(A[0], B[0], C[0]))))
        y0, y1 = int(max(0, np.floor(min(A[1], B[1], C[1])))), int(min(size - 1, np.ceil(max(A[1], B[1], C[1]))))
        if x1 < x0 or y1 < y0:
            continue
        den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
        if abs(den) < 1e-9:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        u = ((B[1] - C[1]) * (X - C[0]) + (C[0] - B[0]) * (Y - C[1])) / den
        v = ((C[1] - A[1]) * (X - C[0]) + (A[0] - C[0]) * (Y - C[1])) / den
        w = 1 - u - v
        # half a texel beyond the edge, so that no texel on the seam stays empty
        tol = 0.55 * (np.abs(B - C).sum() + np.abs(C - A).sum() + np.abs(A - B).sum()) / abs(den) / 1.5
        inside = (u > -tol) & (v > -tol) & (w > -tol)
        old = tri[y0:y1 + 1, x0:x1 + 1]
        strict = (u >= 0) & (v >= 0) & (w >= 0)
        put = (inside & (old < 0)) | strict
        old[put] = t
        bary[y0:y1 + 1, x0:x1 + 1][put] = np.stack([u, v, w], -1)[put]
    return tri, bary


def streaks(field, rock, seed):
    """Dark water marks: they start in a few places at the edge of a ledge and run down the wall, wherever it leads them. A grid of 0..1."""
    d, h = field.d, field.h
    step = max(1, int(round(rock.streak / 2.2 / h)))
    a = d[::step, ::step, ::step]
    H = h * step
    nx, ny, nz = a.shape
    X, Y = np.meshgrid(field.lo[0] + H * np.arange(nx), field.lo[1] + H * np.arange(ny), indexing='ij')
    spots = noise((X.astype(F), Y.astype(F), np.zeros_like(X, F)), 5.0 * rock.streak, seed, beta=1.2)
    lanes = noise((X.astype(F), Y.astype(F), np.zeros_like(X, F)), 2.4 * rock.streak, seed + 1, beta=1.2)
    out = np.zeros(a.shape, F)
    w = np.zeros((nx, ny), F)
    keep = math.exp(-H / rock.streak / 11)
    for k in range(nz - 2, -1, -1):
        band = np.abs(a[:, :, k]) < 1.7 * H
        lip = (a[:, :, k + 1] > 0) & (a[:, :, k] <= 0)
        w = ndimage.gaussian_filter(w, 0.55) * 1.03
        w = np.where(band, np.clip(w * keep + lip * smooth(0.35, 1.3, spots) * smooth(-0.2, 0.9, lanes) * 0.9, 0, 1), 0)
        out[:, :, k] = w
    return out, step


def octahedral(n):
    """Unit vectors (3 x N, y up) -> two numbers 0..1; the fold lies on the side that looks down."""
    p = n / (np.abs(n).sum(0) + 1e-9)
    u, v = p[0], p[2]
    fold = p[1] < 0
    su, sv = np.where(u >= 0, 1, -1), np.where(v >= 0, 1, -1)
    return np.where(fold, (1 - np.abs(v)) * su, u) * 0.5 + 0.5, np.where(fold, (1 - np.abs(u)) * sv, v) * 0.5 + 0.5


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - 0.055)


def pictures(rock, name, folder, size):
    t0 = time.time()
    f = reopen(rock, name, folder)
    z = np.load(f'{folder}/{name}_mesh.npz')
    marks, coarse = streaks(f, rock, rock.seed + 600)
    span = rock.grain                                   # metres of the smallest thing that throws shade
    shades = [f.blurred(max(f.h * 1.2, s * span)) for s in (0.35, 1.2, 4.0)]
    normals = f.blurred(1.5 * f.h)
    out = {}
    for lod in range(len(rock.tris)):
        s = max(32, size >> lod)
        p, uv, faces = z[f'p{lod}'], z[f'uv{lod}'], z[f'f{lod}']
        tri, bary = raster(uv, faces, s)
        ys, xs = np.nonzero(tri >= 0)
        corner = p[faces[tri[ys, xs]]]                   # texels x 3 x 3
        P0 = np.einsum('nk,nki->in', bary[ys, xs], corner).astype(F)
        area = np.linalg.norm(np.cross(p[faces[:, 1]] - p[faces[:, 0]], p[faces[:, 2]] - p[faces[:, 0]]), axis=1).sum() / 2
        texel = math.sqrt(area / max(1, len(xs)))
        P = P0.copy()
        reach = 5 * f.h
        for _ in range(4):
            e = rock.shape(tuple(P), fine=True)
            g = f.gradient(normals, P)
            P = P - np.clip(e, -2 * f.h, 2 * f.h) * g * 0.9
            off = P - P0
            far = np.linalg.norm(off, axis=0)
            P = (P0 + off * np.minimum(1, reach / (far + 1e-6))).astype(F)
        # four probes round every texel: slope and curvature
        e = max(0.7 * texel, rock.finest)
        probes = np.array([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], F) / math.sqrt(3)
        v = [rock.shape(tuple(P[i] + e * q[i] for i in range(3)), fine=True) for q in probes]
        n = sum(q[:, None] * a for q, a in zip(probes, v))
        n = n / (np.linalg.norm(n, axis=0) + 1e-9)
        hollow = np.clip(0.5 - sum(v) / (4 * e) * 1.3, 0, 1).astype(F)   # 0.5 even, 1 in a crack, 0 on an edge
        # an occasional probe fell into another rock: trust the volume there
        soft = f.gradient(normals, P)
        bad = (n * soft).sum(0) < -0.1
        n[:, bad] = soft[:, bad]
        ao = np.ones(P.shape[1], F)
        for (blur, sc), r, w in zip(shades, (0.35, 1.2, 4.0), (0.6, 0.9, 0.85)):
            occ = f.sample(blur, P + n * 0.6 * max(f.h * 1.2, r * span), scale=sc)
            ao *= 1 - w * np.clip((occ - 0.274) / 0.60, 0, 1)
        ao *= 1 - 0.35 * np.clip(2 * hollow - 1, 0, 1)
        parts = {}
        rock.shape(tuple(P), fine=False, parts=parts)
        wet = f.sample(marks, P, scale=coarse)
        paint = rock.paint(P, n, ao, hollow, wet, parts)
        r, g = octahedral(np.stack([n[0], n[2], -n[1]]))
        pic = np.zeros((s, s, 6), F)
        pic[ys, xs] = np.stack([r, g, ao, *srgb(paint)], -1)
        idx = ndimage.distance_transform_edt(tri < 0, return_distances=False, return_indices=True)
        out[f'pic{lod}'] = (np.clip(pic[tuple(idx)], 0, 1) * 255 + 0.5).astype(np.uint8)
        # soft normals for the lit side, as wide as the triangles are long
        edge = math.sqrt(area / len(faces) * 2.3)
        out[f'n{lod}'] = f.gradient(f.blurred(max(1.2 * f.h, 0.35 * edge)), p.T.astype(F)).T.astype(F)
        print('  %s LOD%d %dx%d, %.0f%% used, texel %.3f m, off %.2f m' % (name, lod, s, s, 100 * len(xs) / s / s, texel, float(np.linalg.norm(P - P0, axis=0).mean())), flush=True)
    np.savez(f'{folder}/{name}_pictures.npz', **out)
    print(name, 'pictures %.0fs' % (time.time() - t0), flush=True)


# ------------------------------------------------------------------------------------------------ files

def layout(sizes, width):
    """Places squares (key, side) from the largest to the smallest on shelves; returns corners and the height used."""
    sky = np.zeros(width // 16, int)
    at = {}
    for key, side in sorted(sizes, key=lambda x: -x[1]):
        n = max(1, (side + 15) // 16)
        best = min(range(0, len(sky) - n + 1), key=lambda i: (sky[i:i + n].max(), i))
        y = int(sky[best:best + n].max())
        at[key] = (best * 16, y)
        sky[best:best + n] = y + side
    return at, int(sky.max())


def glb(path, rocks):
    """A plain GLB: one node `<name>_LOD<n>` per mesh with position, normal and map coordinates."""
    blob, views, access, meshes, nodes = bytearray(), [], [], [], []

    def add(a, kind, target, bounds=False):
        while len(blob) % 4:
            blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target))
        blob.extend(a.tobytes())
        item = dict(bufferView=len(views) - 1, componentType={'f': 5126, 'I': 5125}[a.dtype.char if a.dtype.char == 'f' else 'I'], count=len(a) if a.ndim > 1 else a.size, type=kind)
        if bounds:
            item.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        access.append(item)
        return len(access) - 1

    for name, p, n, uv, f in rocks:
        prim = dict(attributes=dict(POSITION=add(p.astype('<f4'), 'VEC3', 34962, True), NORMAL=add(n.astype('<f4'), 'VEC3', 34962), TEXCOORD_0=add(uv.astype('<f4'), 'VEC2', 34962)),
                    indices=add(f.astype('<u4').ravel(), 'SCALAR', 34963))
        meshes.append(dict(name=name, primitives=[prim]))
        nodes.append(dict(name=name, mesh=len(meshes) - 1))
    while len(blob) % 4:
        blob.append(0)
    head = json.dumps(dict(asset=dict(version='2.0', generator='heroes/bake.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
                           accessors=access, bufferViews=views, buffers=[dict(byteLength=len(blob))]), separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as out:
        out.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(head) + 8 + len(blob)))
        out.write(struct.pack('<II', len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))


def pack(kind, folder, out):
    import os
    from PIL import Image
    names = [n for n in kind.NAMES if os.path.exists(f'{folder}/{n}_pictures.npz')]
    data = {n: np.load(f'{folder}/{n}_pictures.npz') for n in names}
    levels = [(n, l) for n in names for l in range(len(kind.make(n).tris))]
    width = kind.SET['width']
    at, used = layout([((n, l), data[n][f'pic{l}'].shape[0]) for n, l in levels], width)
    height = int(math.ceil(used / 256) * 256)
    sheet = np.zeros((height, width, 6), np.uint8)
    sheet[..., 0:2] = 128
    sheet[..., 2] = 255
    rocks = []
    for n, l in levels:
        pic = data[n][f'pic{l}']
        x, y = at[(n, l)]
        s = pic.shape[0]
        sheet[y:y + s, x:x + s] = pic
        z = np.load(f'{folder}/{n}_mesh.npz')
        p, uv = z[f'p{l}'], z[f'uv{l}']
        q = data[n][f'n{l}']
        # Blender's axes -> x right, y up, z towards the front; rows of the picture run upwards like v
        rocks.append((f'{n}_LOD{l}', p[:, [0, 2, 1]] * [1, 1, -1], q[:, [0, 2, 1]] * [1, 1, -1], (uv * s + [x, y]) / [width, height], z[f'f{l}']))
    raw = f'{folder}/_{kind.SET["file"]}.glb'
    glb(raw, rocks)
    subprocess.run(['tools/pack-glb.sh', raw, f'{out}/{kind.SET["file"]}.glb'], check=True)
    # Optional: `scale` makes the finished pictures smaller, `quality` = (relief, paint) for cwebp.
    fine, soft = kind.SET.get('quality', (88, 84))
    for what, a, quality in (('relief', sheet[..., :3], fine), ('paint', sheet[..., 3:], soft)):
        png = f'{folder}/_{what}.png'
        picture = Image.fromarray(a)
        if 'scale' in kind.SET:
            picture = picture.resize((round(width * kind.SET['scale'] / 4) * 4, round(height * kind.SET['scale'] / 4) * 4), Image.LANCZOS)
        picture.save(png)
        file = f'{out}/{kind.SET["file"]}_{what}.webp'
        subprocess.run(['cwebp', '-quiet', '-m', '6', '-sharp_yuv', '-sns', '0', '-f', '0', '-segments', '1', '-q', str(quality), png, '-o', file], check=True)
        print(what, *picture.size, os.path.getsize(file) // 1024, 'kB')
    print('glb', os.path.getsize(f'{out}/{kind.SET["file"]}.glb') // 1024, 'kB,', used, 'rows used,', sum(len(r[4]) for r in rocks), 'triangles in all')


if __name__ == '__main__':
    stage, which, folder, *names = sys.argv[1:]
    kind = importlib.import_module(which)
    if stage == 'pack':
        pack(kind, folder, names[0])
    else:
        for name in names or kind.NAMES:
            rock = kind.make(name)
            if stage == 'volume':
                volume(rock, name, folder)
            else:
                pictures(rock, name, folder, kind.SET['size'][name])
