# Six tracks on one engine

The engine (`src/world/`, `src/world/shaders/`, `blender/environments/*/`) knows how land, plants, rock, water, air and buildings behave. A track folder knows what one place consists of. Nothing in the engine may name a place, a station or a coordinate.

## Files of one track

| What | Where |
|---|---|
| The road, its zones, barriers, checkpoints, intro shots, texts, medals | `src/tracks/<Name>.ts` (`TrackDefinition`; small, the menu needs it) |
| Everything else the game needs | `src/tracks/<id>/world.ts` exporting a `TrackWorld`, with one file per part: `terrain`, `weather`, `water`, `streams`, `flora`, `rocks`, `road`, `landmarks`, `sound`, and own code for things only this place has (`extras`) |
| Registry | `src/tracks/worlds.ts` (loaded on demand; the menu never downloads a world) |
| The sampled centreline for Python | `public/tracks/<id>.json` (`npx tsx tools/export-track.ts <id>`) |
| Design of the land | `blender/environments/terrain/places/<id>.py` |
| Baked land | `public/environments/<id>/` |
| Models and textures of one place | `public/models/<id>/`, `public/textures/<id>/`; things several places use stay in the shared folders |
| Best stations for the pictures of `tools/scenes.mjs` | `tools/scenes/<id>.json` (optional) |
| Field notes, composition | `docs/<ID>_REFERENCE.md`, `docs/WORLD_<ID>.md` |

Plan types are in `src/world/plans/<part>.ts`. A plan is data plus, where composition needs judgement (which tree stands where, which building on which slope), small functions that get a tool kit from the engine. Things with a sensible default are optional. How to write them, step by step: `docs/BUILD_A_TRACK.md`.

## Coordinates

As for Hải Vân: 1 unit = 1 m, y up, north = -z, east = +x. **y = 0 is the surface of the water of a place** (sea, reservoir, river lake); where a place has no large water, y = 0 is the lowest ground that can be seen. The start line of the road is at x = 0, z = 0.
The land is three nested grids (2 m around the road, 6 m, 20 m). The finest has about 1.6 million samples: 1.8 x 3.6 km, or 2.5 x 2.5 km, or any other shape of that size. The road with 300 m around it has to fit into it.

## The six identities

No two tracks may look alike. When in doubt, push a track further towards its own picture.

| Track | Hour | Colours | Form | Moment |
|---|---|---|---|---|
| Hải Vân | first light after rain | wet green, gold, sea blue | rainforest ridge above the ocean | the ocean opens behind the summit |
| Mã Pì Lèng, Emerald Abyss | late afternoon | cold blue-grey limestone, ochre light on the upper walls, emerald river in the shadow | vertical: razor-edged karst towers, a canyon 600 m deep, sparse shrubs in the cracks, stone fences and maize on impossible slopes | out of a mountain corner, the Nho Quế winding through the canyon far below |
| Khau Phạ, Golden Harvest | golden afternoon in late September | rice gold, green-yellow, dark wooden houses, blue ranges | horizontal curves: real stepped terraces following the contours, streams, bamboo | flat out through golden fields, paragliders above the valley |
| Ô Quy Hồ, Sea of Clouds | sunrise | cold blue shadow, white, rose gold | dark wet mountain forest, then a bare ridge above a white ocean of clouds, peaks as islands | out of the forest fog onto the ridge |
| Vĩnh Hy, Sapphire Coast | bright noon | turquoise, white sand, honey-coloured boulders, dry olive scrub | wide and fast, round granite boulders, headlands, islands | a rock mass hides the sea, then the whole bay with its village |
| Ngoạn Mục, Free Fall | late copper afternoon | copper light, red-brown trunks and needles, dark pine crowns, two white pipelines | descending: tall straight pines, stacked hairpins, the plain coming closer | the pipelines crossed again and again, each time further down |
