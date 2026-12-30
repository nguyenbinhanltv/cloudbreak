"""
Builds the BO TOT at three levels of detail and writes blender/exports/vehicles/botot*.glb.

    blender -b -t 3 --factory-startup -P blender/vehicles/botot/make.py -- 012 [draft]

Occlusion, vertex colours and export are those of the SAO LA (blender/vehicles/build.py). `draft` leaves the baking out.
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
sys.dont_write_bytecode = True
ask = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['012']
sys.argv = [sys.argv[0], '--', '']        # the kit's own script builds nothing when it is imported

import build as kit
import scene
import whole

NAMES = ('botot', 'botot_lod1', 'botot_lod2')
draft = 'draft' in ask


def build(lod):
    scene.reset()
    kit.gpu()
    nodes, _ = whole.build(lod)
    nodes = {n: ([m for m in ms if m is not None and len(m.f)], o) for n, (ms, o) in nodes.items()}
    ao = {}
    if not draft:
        ao = kit.bake(nodes)
        for w in 'FR':
            kit.spin_average(nodes[f'Wheel_{w}R'][0] + nodes[f'Wheel_{w}L'][0], ao)
    kit.export(nodes, ao, kit.OUT / f'{NAMES[lod]}.glb')
    count = {n: sum(len(m.f) for m in ms) for n, (ms, _) in nodes.items()}
    print(f'[botot] lod {lod}: {sum(count.values())} triangles', count if lod == 0 else '')


for level in ask[0]:
    build(int(level))
