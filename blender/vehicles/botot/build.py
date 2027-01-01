"""
Builds the BO TOT at three levels of detail and writes blender/exports/vehicles/botot*.glb.

    blender -b -t 3 --factory-startup -P blender/vehicles/botot/build.py -- 012 [draft] [count]
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]       # the car's own modules first, then the shared toolkit
sys.dont_write_bytecode = True

import bake
import whole

bake.run('botot', lambda lod: whole.build(lod)[0])
