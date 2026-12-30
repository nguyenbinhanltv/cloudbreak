#!/bin/bash
# Rebuilds the SAO LA: model, ambient occlusion, three levels of detail, packed for the web. About a minute.
set -eo pipefail
cd "$(dirname "$0")/../.."
tools/heavy.sh blender -b -t 3 --factory-startup --python-exit-code 1 -P blender/vehicles/build.py -- "${@:-012}" 2>&1 | grep -E "^\[saola\]|Error|Traceback|line [0-9]+"
mkdir -p public/models/vehicles
for name in saola saola_lod1 saola_lod2; do
  MESHOPT_LEVEL=medium tools/pack-glb.sh "blender/exports/vehicles/$name.glb" "public/models/vehicles/$name.glb"
done
