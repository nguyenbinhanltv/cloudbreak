#!/bin/bash
# Compresses a GLB for the web: meshopt geometry, WebP textures. Keeps node names, hierarchy, vertex colours, extra UVs.
# usage: tools/pack-glb.sh in.glb out.glb [max texture size, default 2048]
# MESHOPT_LEVEL=medium keeps 16-bit normals: use it for the car body, whose reflections show 8-bit steps.
set -e
npx --no-install gltf-transform optimize "$1" "$2" --compress meshopt --meshopt-level "${MESHOPT_LEVEL:-high}" --texture-compress webp --texture-size "${3:-2048}" \
  --flatten false --join false --palette false --simplify false --instance false \
  --prune-attributes false --prune-solid-textures false 2>&1 | grep -vE "^\s*$" | tail -3
