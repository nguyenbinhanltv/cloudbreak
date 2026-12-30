#!/bin/bash
# Rebuilds the TRI SAO: model, ambient occlusion, three levels of detail, packed for the web. About a minute.
#   blender/vehicles/trisao/build.sh [levels, by default 012]
set -eo pipefail
cd "$(dirname "$0")/../../.."
levels="${1:-012}"
tools/heavy.sh blender -b -t 3 --factory-startup --python-exit-code 1 -P blender/vehicles/trisao/build.py -- "$levels" 2>&1 | grep -E "^\[trisao\]|Error|Traceback|line [0-9]+"
mkdir -p public/models/vehicles
for level in $(echo "$levels" | grep -o .); do
  name=trisao; [ "$level" != 0 ] && name="trisao_lod$level"
  MESHOPT_LEVEL=medium tools/pack-glb.sh "blender/exports/vehicles/$name.glb" "public/models/vehicles/$name.glb"
done
