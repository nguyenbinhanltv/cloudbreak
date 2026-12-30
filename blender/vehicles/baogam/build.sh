#!/bin/bash
# Rebuilds BÁO GẤM: model, ambient occlusion, three levels of detail, packed for the web. About two minutes.
set -eo pipefail
cd "$(dirname "$0")/../../.."
tools/heavy.sh blender -b -t 3 --factory-startup --python-exit-code 1 -P blender/vehicles/baogam/build.py -- "${@:-012}" 2>&1 | grep -E "^\[baogam\]|Error|Traceback|line [0-9]+"
for name in baogam baogam_lod1 baogam_lod2; do
  MESHOPT_LEVEL=medium tools/pack-glb.sh "blender/exports/vehicles/$name.glb" "public/models/vehicles/$name.glb"
done
