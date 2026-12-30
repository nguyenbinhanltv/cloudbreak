#!/bin/bash
# Hero rocks from nothing: volumes -> meshes with maps -> pictures -> packed files.
#   build.sh <set> [names]     set = karst | honey; with names only these are made again, the rest is packed from the cache
# HERO_CACHE keeps the noise and everything half done (about 1 GB).
set -e
cd "$(dirname "$0")/../../../.."
here=blender/environments/rocks/heroes
set=$1; shift
export HERO_CACHE="${HERO_CACHE:-$PWD/blender/exports/heroes}" PYTHONDONTWRITEBYTECODE=1
work="$HERO_CACHE/$set"
mkdir -p "$work"
py() { tools/heavy.sh uv run -q --with numpy --with scipy --with pillow python "$here/bake.py" "$@"; }
names="$*"
names=${names:-$(cd $here && uv run -q --with numpy --with scipy --with pillow python -c "import $set; print(*$set.NAMES)")}
py volume "$set" "$work" $names
tools/heavy.sh blender -b -t 3 --factory-startup -P "$here/mesh.py" -- "$work" $names 2>&1 | grep -E "done|Error|line [0-9]" || true
py pictures "$set" "$work" $names
py pack "$set" "$work" "${HEROES_OUT:-public/models/rocks}"
