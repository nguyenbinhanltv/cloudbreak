"""
Builds the HO MANG CHUA at three levels of detail and writes blender/exports/vehicles/homang*.glb.

    blender -b -t 3 --factory-startup -P blender/vehicles/homang/build.py -- 012 [draft] [count]
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# The car's own modules first, then the kit of the supercars, the skin of the TRI SAO that it stands on, the shared toolkit.
sys.path[:0] = [str(HERE), str(HERE.parent / 'kit'), str(HERE.parent / 'trisao'), str(HERE.parent)]
sys.dont_write_bytecode = True

import bake
from design import Design

bake.run('homang', lambda lod: Design(lod).build())
