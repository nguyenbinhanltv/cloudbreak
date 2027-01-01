"""
Builds BÁO GẤM at three levels of detail and writes blender/exports/vehicles/baogam*.glb.

    blender -b -t 3 --factory-startup -P blender/vehicles/baogam/build.py -- 012 [draft] [count]
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]       # the car's own modules first, then the shared toolkit
sys.dont_write_bytecode = True

import bake
import shape                    # noqa: F401  this car's, before anything can load the other one
import parts

bake.run('baogam', lambda lod: parts.build(lod)[0])
