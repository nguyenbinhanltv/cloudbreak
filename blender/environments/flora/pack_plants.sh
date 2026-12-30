#!/bin/bash
# Compresses the raw plant files of one folder into the models folder of a set, four at a time.
# usage: pack_plants.sh RAW_DIR OUT_DIR [name...]
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
RAW="$1"; OUT="$2"; shift 2
mkdir -p "$OUT"
NAMES=("$@")
[ ${#NAMES[@]} -eq 0 ] && NAMES=($(ls "$RAW" | sed -n 's/\.glb$//p'))
cd "$ROOT"
printf '%s\n' "${NAMES[@]}" | xargs -P 4 -I{} sh -c 'tools/pack-glb.sh "$1/{}.glb" "$2/{}.glb" >/dev/null 2>"$1/{}.log" || { echo "failed: {}"; cat "$1/{}.log"; exit 1; }' _ "$RAW" "$OUT"
(cd "$OUT" && du -ch $(printf '%s.glb ' "${NAMES[@]}") | tail -1)
