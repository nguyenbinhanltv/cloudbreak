"""
Builds BÁO GẤM at three levels of detail and writes blender/exports/vehicles/baogam*.glb.

    blender -b -t 3 --factory-startup -P blender/vehicles/baogam/build.py -- 012 [quick]

This folder comes first on the module path, so that the shared parts of the SAO LA's toolkit (surf, solid, body, wheels,
interior, tail) find this car's `shape`. Occlusion, vertex colours and export are those of `../build.py`.
`quick` leaves the occlusion out.
"""
import importlib.util
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
sys.path[:0] = [str(HERE), str(HERE.parent)]

import numpy as np
import shape                    # noqa: F401  this car's, before anything can load the other one
import parts

assert 'baogam' in shape.__file__
sys.argv = ['build', '--', '']  # keeps the shared script from building the SAO LA when it is imported
spec = importlib.util.spec_from_file_location('toolkit_build', HERE.parent / 'build.py')
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

NAMES = ('baogam', 'baogam_lod1', 'baogam_lod2')


def build(lod, quick):
    base.scene.reset()
    nodes, body = parts.build(lod)
    nodes = {n: ([m for m in ms if m is not None and len(m.f)], o) for n, (ms, o) in nodes.items()}
    ao = {}
    if not quick:
        base.gpu()
        ao = base.bake(nodes)
        for w in 'FR':
            base.spin_average(nodes[f'Wheel_{w}R'][0] + nodes[f'Wheel_{w}L'][0], ao)
    base.export(nodes, ao, base.OUT / f'{NAMES[lod]}.glb')
    count = {n: sum(len(m.f) for m in ms) for n, (ms, _) in nodes.items()}
    p = np.vstack([m.p + o for n, (ms, o) in nodes.items() for m in ms])
    print(f'[baogam] lod {lod}: {sum(count.values())} triangles, {count}')
    print(f'[baogam] box {p.min(0).round(4)} {p.max(0).round(4)}')
    if 'count' in args:
        for m in sorted(nodes['Body'][0], key=lambda m: -len(m.f))[::2][:26]:
            print(f'[baogam]   {m.mat} {len(m.f)} at {m.p.mean(0).round(2)}')
    if lod == 0:
        for n, (_, o) in nodes.items():
            if any(o):
                print(f'[baogam] {n} at {np.round(o, 4)}')


for level in args[0] if args else '012':
    build(int(level), 'quick' in args)
