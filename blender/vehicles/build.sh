#!/bin/bash
# Rebuilds cars: model, ambient occlusion, three levels of detail, packed for the web. About a minute each.
# usage: blender/vehicles/build.sh [saola baogam ...] [0|01|012] [draft]      without a name the SAO LA
set -eo pipefail
cd "$(dirname "$0")/../.."
cars=() levels=012 more=()
for a in "$@"; do
  case "$a" in
    draft | count) more+=("$a") ;;
    [0-2]*) levels=$a ;;
    *) cars+=("$a") ;;
  esac
done
mkdir -p public/models/vehicles
for car in "${cars[@]:-saola}"; do
  script=blender/vehicles/$car/build.py
  [ "$car" = saola ] && script=blender/vehicles/build.py
  tools/heavy.sh blender -b -t 3 --factory-startup --python-exit-code 1 -P "$script" -- "$levels" ${more[@]+"${more[@]}"} 2>&1 | grep -E "^\[$car\]|^\[check\]|Error|Traceback|line [0-9]+"
  for level in $(echo "$levels" | grep -o .); do
    name=$car$([ "$level" = 0 ] || echo "_lod$level")
    MESHOPT_LEVEL=medium tools/pack-glb.sh "blender/exports/vehicles/$name.glb" "public/models/vehicles/$name.glb" > /dev/null
  done
done
