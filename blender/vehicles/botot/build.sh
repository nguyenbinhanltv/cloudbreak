#!/bin/bash
# Rebuilds the BO TOT: model, ambient occlusion, three levels of detail, packed for the web. About a minute.
# usage: blender/vehicles/botot/build.sh [levels, default 012] [draft]
set -eo pipefail
cd "$(dirname "$0")/../../.."
levels="${1:-012}"
tools/heavy.sh blender -b -t 3 --factory-startup --python-exit-code 1 -P blender/vehicles/botot/build.py -- "$levels" "${@:2}" 2>&1 | grep -E "^\[botot\]|^\[check\]|Error|Traceback|line [0-9]+|^ +[a-z_]+.*="
mkdir -p public/models/vehicles
for ((i = 0; i < ${#levels}; i++)); do
  case "${levels:$i:1}" in 0) name=botot ;; *) name="botot_lod${levels:$i:1}" ;; esac
  MESHOPT_LEVEL=medium tools/pack-glb.sh "blender/exports/vehicles/$name.glb" "public/models/vehicles/$name.glb"
done
