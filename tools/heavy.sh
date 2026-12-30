#!/bin/bash
# Runs a heavy command (Blender, headless browser, bake) in one of a few shared slots,
# so several people working at once cannot overload the machine.
# usage: tools/heavy.sh <command> [args...]      HEAVY_SLOTS=4 by default
SLOTS=${HEAVY_SLOTS:-4}
DIR="${TMPDIR:-/tmp}/vetnang-slots"
mkdir -p "$DIR"
while true; do
  for i in $(seq 1 "$SLOTS"); do
    if mkdir "$DIR/$i" 2>/dev/null; then
      echo $$ > "$DIR/$i/pid"
      trap 'rm -rf "$DIR/$i"' EXIT INT TERM
      "$@"
      exit $?
    fi
    pid=$(cat "$DIR/$i/pid" 2>/dev/null)
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then rm -rf "$DIR/$i"; fi
  done
  sleep 0.5
done
