#!/bin/bash
# Builds every rock of one kind from nothing: volumes -> LOD meshes -> pictures of the cut faces -> packed GLBs. About three minutes.
#   build_all.sh [kind]      a file of kinds/, by default granite
set -e
cd "$(dirname "$0")/../../.."
here=blender/environments/rocks
export ROCK_KIND="${1:-granite}" PYTHONDONTWRITEBYTECODE=1
export ROCKS_SCRATCH="${ROCKS_SCRATCH:-$(mktemp -d)}"
export ROCKS_RAW="${ROCKS_RAW:-$PWD/blender/exports/rocks}"
[ "$ROCK_KIND" = granite ] || ROCKS_RAW="$ROCKS_RAW/$ROCK_KIND"
mkdir -p "$ROCKS_RAW"
out="${ROCKS_OUT:-public/models/rocks}"
ask() { python3 -c "import sys; sys.path.insert(0, '$here'); import kinds; print($1)"; }
run() { tools/heavy.sh blender -b -t 3 --factory-startup -P "$@" 2>&1 | grep -E "Error|line [0-9]|done|joined" || true; }
# Every second one in each of two jobs.
halves() { run "$here/$1" -- $(ask "*list(kinds.$2)[::2]") & [ "$(ask "len(kinds.$2)")" -lt 2 ] || run "$here/$1" -- $(ask "*list(kinds.$2)[1::2]") & }
[ "$(ask 'len(kinds.CUTS)')" = 0 ] || halves cliffs.py CUTS
[ "$(ask 'len(kinds.LOOSE)')" = 0 ] || halves boulders.py LOOSE
wait
[ "$(ask 'len(kinds.CUTS)')" = 0 ] || tools/heavy.sh uv run --with numpy --with scipy --with pillow python $here/atlas.py
run $here/assemble.py
mkdir -p "$out"
for n in $(ask "*[kinds.FILES[k] for k, v in (('cuts', kinds.CUTS), ('loose', kinds.LOOSE)) if v]"); do tools/pack-glb.sh "$ROCKS_RAW/_$n.glb" "$out/$n.glb"; done
ls -la "$out"
