"""Builds the plants of a set in three levels of detail.

uv run -q --with numpy python build_plants.py --set pine --out DIR [--only a,b]
Writes DIR/<plant>.glb with the meshes <plant>_LOD0, _LOD1, _LOD2, and DIR/plants.json with sizes and triangle counts, and prints
for every plant the numbers that src/world/shaders/foliageSets/<set>.ts wants to know.
"""
import argparse
import json
import os

import numpy as np

from floraset import FloraSet
from plantkit import write_glb


def build(plants, name):
    fn, atlas, kind = plants[name]
    lods, meta = fn()
    pos = lods[0]['pos']
    above = pos[pos[:, 1] > -0.05]
    meta.update(atlas=atlas, kind=kind, triangles=[len(m['tri']) for m in lods], vertices=[len(m['pos']) for m in lods],
                radius=round(float(np.hypot(above[:, 0], above[:, 2]).max()), 2), top=round(float(pos[:, 1].max()), 2), low=round(float(pos[~lods[0]['wood']][:, 1].min()), 2),
                box=[pos.min(0).round(2).tolist(), pos.max(0).round(2).tolist()])
    return lods, meta


def library_line(name, lods, meta):
    """height, room (radius of the bulk of the leaves) and the ball round everything, from half its height."""
    p = lods[0]['pos']
    leaves = p[~lods[0]['wood']]
    room = float(np.quantile(np.hypot(leaves[:, 0], leaves[:, 2]), 0.93)) if len(leaves) else meta['radius']
    ball = float(np.linalg.norm(p[p[:, 1] > -0.05] - [0, meta['top'] * 0.55, 0], axis=1).max())
    return f"'{name}', '{meta['atlas']}', height {meta['top']:.1f}, room {room:.1f}, ball {ball:.1f}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--set', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--only')
    a = ap.parse_args()
    s = FloraSet(a.set)
    s.module('plants')
    from treekit import PLANTS
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, 'plants.json')
    table = json.load(open(path)) if os.path.exists(path) and a.only else {}
    for name in a.only.split(',') if a.only else list(PLANTS):
        lods, meta = build(PLANTS, name)
        write_glb(os.path.join(a.out, f'{name}.glb'), {f'{name}_LOD{i}': m for i, m in enumerate(lods)})
        table[name] = meta
        print(f"[plant] {meta['triangles']} tris, {os.path.getsize(os.path.join(a.out, name + '.glb')) // 1024} KB raw | {library_line(name, lods, meta)}", flush=True)
    json.dump(table, open(path, 'w'), indent=1)


if __name__ == '__main__':
    main()
