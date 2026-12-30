#!/bin/bash
# Builds every tiling surface set in public/textures/surfaces from nothing (about fifteen minutes).
# The scenes with leaves, needles and straw are rendered by Blender into height and colour layers first; the rest is numpy only.
# Pictures, layers and previews go to $ROCKS_SCRATCH (default: a new temporary folder).
set -euo pipefail
cd "$(dirname "$0")"
heavy="$(cd ../../.. && pwd)/tools/heavy.sh"
export ROCKS_SCRATCH="${ROCKS_SCRATCH:-$(mktemp -d)}"
export PYTHONDONTWRITEBYTECODE=1
echo "scratch: $ROCKS_SCRATCH"
python_bake() { "$heavy" uv run --with numpy --with scipy --with pillow python "$1.py" | grep -E "px|rror" ; }
layered() { "$heavy" blender -b -t 3 --factory-startup -P "$1_scene.py" > "$ROCKS_SCRATCH/$1.log" 2>&1; python_bake "$1"; }
finish() { for job in "${jobs_started[@]}"; do wait "$job"; done; jobs_started=(); }
jobs_started=()
for name in forestfloor grass pinefloor cloudfloor drygrass ricefield stubble; do layered "$name" & jobs_started+=($!); done
finish
for name in asphalt stonewall granite concrete sand soil limestone honeygranite schist redearth coralsand fieldstone fence turf; do python_bake "$name" & jobs_started+=($!); done
finish
