"""
Builds the SAO LA at three levels of detail and writes blender/exports/vehicles/saola*.glb.

    blender -b -t 3 --factory-startup -P blender/vehicles/build.py -- 012 [draft] [count]
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bake
import car

bake.run('saola', lambda lod: car.build(lod)[0])
