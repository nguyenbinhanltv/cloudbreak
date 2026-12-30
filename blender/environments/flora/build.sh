#!/bin/bash
# Rebuilds a set of plants from its scripts: leaf atlases, plants, canopy tile. The results go to public/, see floraset.py.
# usage: build.sh SET [all|cells|plants|canopy] [NAMES]
#   NAMES: only these cells or plants, comma separated; needs the same WORK as the run before.    WORK=dir keeps the raw renders there (default: a temporary folder)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
SET="${1:?which set? one of: $(ls "$HERE/sets" | xargs)}"
STEP="${2:-all}"
NAMES="${3:-}"
cd "$ROOT"
export PYTHONDONTWRITEBYTECODE=1
if [ -z "${WORK:-}" ]; then
  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT
fi
mkdir -p "$WORK/cells" "$WORK/plants" "$WORK/canopy"

# Runs one Blender job; its log is shown when it fails.
render() {
  local log="$WORK/$1.log" script="$2"
  shift 2
  if ! tools/heavy.sh blender -b -t 3 --python-exit-code 1 -P "$HERE/$script" -- --set "$SET" "$@" >"$log" 2>&1; then
    tail -30 "$log"
    return 1
  fi
}
wait_all() { local p; for p in "$@"; do wait "$p"; done; }
python() { uv run -q --with numpy --with scipy --with pillow python "$HERE/$1" --set "$SET" "${@:2}"; }

if [ "$STEP" = all ] || [ "$STEP" = cells ]; then
  if [ -n "$NAMES" ]; then
    render cells render_cells.py --out "$WORK/cells" --cells "$NAMES" --spp 32
  else
    jobs=()
    for part in 0 1 2 3; do
      render "cells_$part" render_cells.py --out "$WORK/cells" --part "$part/4" --spp 32 &
      jobs+=($!)
    done
    wait_all "${jobs[@]}"
  fi
  python pack_atlas.py --cells "$WORK/cells" ${NAMES:+--only "$NAMES"}
fi
if [ "$STEP" = all ] || [ "$STEP" = plants ]; then
  python build_plants.py --out "$WORK/plants" ${NAMES:+--only "$NAMES"}
  # shellcheck disable=SC2086
  "$HERE/pack_plants.sh" "$WORK/plants" "$(python floraset.py)" ${NAMES//,/ }
fi
if [ -f "$HERE/sets/$SET/canopy.py" ] && { [ "$STEP" = all ] || [ "$STEP" = canopy ]; }; then
  jobs=()
  for part in 0 1 2 3; do
    render "canopy_$part" render_canopy.py --out "$WORK/canopy" --part "$part/4" &
    jobs+=($!)
  done
  wait_all "${jobs[@]}"
  python bake_canopy.py --parts "$WORK/canopy"
fi
