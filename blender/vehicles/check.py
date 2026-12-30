"""
Checks finished car models by numbers: budgets, broken triangles, faces turned the wrong way and holes.

    blender -b -t 3 --factory-startup -P blender/vehicles/check.py -- saola baogam ... [lod 0|1|2|all] [rays]

A hole is what an eye outside the car can see: rays from all round are shot at the car, and one that first meets the back
of a triangle (which the game does not draw) looks into the car. It is harmless when a proper face follows within 3 cm;
`inside` rays end somewhere in the car, `through` rays leave it again on the other side. The worst places are listed.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1] / 'exports' / 'vehicles'
TYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read(path):
    """[(node, material, points, normals, triangles)] in the axes of the game."""
    data = path.read_bytes()
    n = struct.unpack_from('<I', data, 12)[0]
    doc, blob = json.loads(data[20:20 + n]), data[28 + n:]

    def get(i):
        a = doc['accessors'][i]
        v = doc['bufferViews'][a['bufferView']]
        k = SIZE[a['type']]
        return np.frombuffer(blob, TYPE[a['componentType']], a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)

    out = []

    def walk(i, at, name):
        node = doc['nodes'][i]
        at = at + np.array(node.get('translation', (0, 0, 0)))
        label = node['name']
        name = name if label.endswith('_mesh') or name and '_mesh' in label else label
        if 'mesh' in node:
            for p in doc['meshes'][node['mesh']]['primitives']:
                out.append((name, doc['materials'][p['material']]['name'], get(p['attributes']['POSITION']) + at, get(p['attributes']['NORMAL']).astype(float), get(p['indices']).reshape(-1, 3).astype(int)))
        for c in node.get('children', ()):
            walk(c, at, name)

    for i in doc['scenes'][0]['nodes']:
        walk(i, np.zeros(3), '')
    return out


def check(name, rays):
    parts = read(ROOT / f'{name}.glb')
    count, thin, turned = {}, 0, []
    verts, faces, owner = [], [], []
    o = 0
    for node, mat, p, n, f in parts:
        count[node] = count.get(node, 0) + len(f)
        a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]
        g = np.cross(b - a, c - a)
        s = np.linalg.norm(g, axis=1)
        assert np.isfinite(p).all() and np.isfinite(n).all(), (node, mat)
        k = s < 2e-10
        if k.any():
            thin += int(k.sum())
            turned.append((node, mat, f'{k.sum()} without area', np.round(p[f[k][0, 0]], 3).tolist()))
        g = g / np.maximum(s, 1e-15)[:, None]
        # Turned the wrong way when all three normals point to its back.
        bad = (np.einsum('ij,ikj->ik', g, n[f]).max(1) < -.2) & (s > 2e-8)
        if bad.any():
            turned.append((node, mat, int(bad.sum()), np.round((a + b + c)[bad][0] / 3, 3).tolist()))
        verts.append(p)
        faces.append(f + o)
        owner += [(node, mat)] * len(f)
        o += len(p)
    v = np.vstack(verts)
    print(f'[check] {name}: {sum(count.values())} triangles, {o} vertices, {thin} without area, box {v.min(0).round(4)} {v.max(0).round(4)}')
    print('[check]   ', ' '.join(f'{k} {n}' for k, n in count.items()))
    for t in turned:
        print('[check]    odd:', *t)
    if not rays:
        return
    tree = BVHTree.FromPolygons([tuple(map(float, q)) for q in v], [tuple(map(int, t)) for t in np.vstack(faces)])
    rng = np.random.default_rng(1)
    lo, hi = v.min(0), v.max(0)
    seen, hits, tally = 0, [], {'through': 0, 'inside': 0, 'near': 0}
    for _ in range(rays):
        # From where a camera can be: all round, from just above the road to straight above.
        a, h = rng.uniform(0, 2 * np.pi), np.arcsin(rng.uniform(-.02, 1))
        d = np.array([np.cos(a) * np.cos(h), np.sin(h), np.sin(a) * np.cos(h)])
        q = rng.uniform(lo, hi)
        start = q + d * 12
        if start[1] < .05:
            continue
        p, n, i, _ = tree.ray_cast(Vector(start), Vector(-d))
        if i is None:
            continue
        seen += 1
        if n.dot(Vector(d)) < -1e-3:
            first, kind = p, 'through'
            for _ in range(12):
                q2, n2, j, _ = tree.ray_cast(p - Vector(d) * 1e-5, Vector(-d))
                if j is None:
                    break
                p = q2
                if n2.dot(Vector(d)) > 0:
                    kind = 'near' if (p - first).length < .03 else 'inside'
                    break
            tally[kind] += 1
            if kind != 'near':
                hits.append(((*owner[i], kind), tuple(first)))
    print(f'[check]    of {seen} rays that meet the car, per 10000:', ' '.join(f'{k} {1e4 * t / max(seen, 1):.1f}' for k, t in tally.items()))
    by = {}
    for k, p in hits:
        by.setdefault(k, []).append(p)
    for k, ps in sorted(by.items(), key=lambda kv: -len(kv[1]))[:14]:
        ps = np.array(ps)
        ps[:, 0] = np.abs(ps[:, 0])
        cells, c = np.unique((ps / .15).round().astype(int), axis=0, return_counts=True)
        top = np.argsort(-c)[:4]
        print('[check]       ', *k, len(ps), 'around', '  '.join(f'{(cells[t] * .15).round(2).tolist()} x{c[t]}' for t in top))


args = sys.argv[sys.argv.index('--') + 1:]
cars = [a for a in args if not a.isdigit() and a != 'all']
numbers = [int(a) for a in args if a.isdigit()]
lods = [0, 1, 2] if 'all' in args else [n for n in numbers if n < 3] or [0]
rays = next((n for n in numbers if n > 3), 0)
for car in cars:
    for lod in lods:
        check(car + (f'_lod{lod}' if lod else ''), rays)
