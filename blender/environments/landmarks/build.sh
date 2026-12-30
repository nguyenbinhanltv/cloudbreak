#!/bin/bash
# Builds the model files of one script and packs them for the game.
#   blender/environments/landmarks/build.sh signs.py poles.py       shared files -> public/models/landmarks/
#   blender/environments/landmarks/build.sh places/<id>/village.py   ->           public/models/<id>/
set -e -o pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$here/../../.."
cd "$root"
for script in "$@"; do
  log="$(mktemp)"
  tools/heavy.sh blender -b -t 3 --factory-startup --python-exit-code 1 --python "$here/$script" 2>&1 | grep -vE '^(Blender |$)|quit' | tee "$log" | grep -v '^PACK '
  grep '^PACK ' "$log" | while read -r _ raw out; do
    mkdir -p "$(dirname "$out")"
    tools/pack-glb.sh "$raw" "$out" | tail -1
    ls -l "$out" | awk '{ printf "  %s  %.0f KB\n", $NF, $5 / 1024 }'
  done
  rm -f "$log"
done
