# CLOUDBREAK (Xé Mây) — how the project works

Arcade racing in the browser. three.js r188, WebGL 2, TypeScript 7, Vite 8, Blender 5.3. Six mountain roads on one engine.

`docs/MULTITRACK.md` says how a track is divided into files and what makes each place its own. `docs/BUILD_A_TRACK.md` is the practical guide for building one: order of work, plans, commands, budgets, common mistakes. `docs/SYSTEM_APIS.md` lists what the game code calls.

The engine (`src/world/`, `src/audio/`, `src/racing/`, the engine files in `blender/environments/`) names no place, no station and no coordinate. What belongs to a place is in its folder. If the engine cannot do what a place needs, extend a plan type with an option that defaults to today's behaviour.

## Conventions

- 1 unit = 1 m. Y up. North = -Z, east = +X. Cars look along **-Z**; the car's right side is **+X**.
- Blender is Z-up. Model with the nose along Blender **+Y**; the glTF exporter (`export_yup=True`) turns that into -Z.
- `s` = metres along the centreline: 0 at the start, `length` at the finish, geometry from `-leadIn` to `length + runOff`. `d` = metres to the right of it.
- y = 0 is the surface of the water of a place, or the lowest ground that can be seen where there is no large water.
- Heading and yaw are positive to the LEFT. `steer` is positive to the RIGHT.
- Colours: textures with colour are sRGB, everything else is linear. Lighting is linear HDR; tone mapping is the last step.
- The interface speaks English (default) and Vietnamese with correct diacritics. No text in the code: general texts are in `src/i18n/en.ts` and `vi.ts`, texts of a track, car or paint next to its data as `{ en, vi }`. Read `t` when a text is shown, never at module level. Lettering in the world (signs, road paint) is Vietnamese. Code and comments are English.

## Shared code

Everything else is built on these. A change here reaches all six tracks: run `npm run typecheck` and `npm test` after it.

| File | What |
|---|---|
| `src/core/types.ts` | contracts: `DriverInput`, `VehicleTelemetry`, `GameEventMap`, `RaceSnapshot`, `RaceResults`, `Settings` |
| `src/core/EventBus.ts` | typed events |
| `src/core/AssetManager.ts` | `model`, `texture`, `layers`, `binary`, `json`; missing files resolve to `null`. See "Files and downloads" |
| `src/host/` | what the game asks of the place it runs in: save, addresses of files, list of the day, edges of the screen. `virtual:host` is `web.ts`, in the build for itch.io `itch.ts` (`itch/README.md`), in the one for RUN `run.ts` (`run/README.md`) |
| `src/config/GraphicsConfig.ts` | `GRAPHICS[low|medium|high|ultra]` |
| `src/tracks/types.ts`, `src/tracks/<Name>.ts` | the road of a track and what the menu shows of it: `TrackDefinition`. Listed in `src/config/GameConfig.ts` |
| `src/tracks/world.ts`, `src/tracks/<id>/world.ts` | everything else about a place: `TrackWorld`. Found by its file name, loaded with the race (`src/tracks/worlds.ts`) |
| `src/world/plans/*.ts` | the types of its parts: terrain, weather, water, streams, flora, rocks, road, landmarks, sound |
| `src/world/RoadPath.ts` | the one authoritative centreline: `sampleAt`, `toWorld`, `surfaceY`, `project`, `nearest`, `wallHeight`, `zoneAt`, `barrierAt` |
| `src/world/types.ts` | `WorldSystem`, `WorldContext`, `WorldView`, `TerrainQuery` |
| `public/tracks/<id>.json` | the sampled centreline for Python (`npx tsx tools/export-track.ts <id>`) |

## Road cross-section (all sizes from the centreline outwards, one side)

`half` = asphalt half width (`halfLeft`/`halfRight`), `e = half + shoulder` = face of the barrier or wall. Cars can never pass `e`.

- asphalt 0..half, concrete shoulder with a shallow gutter half..e
- open side: barrier 0.35 m thick starting at `e` (parapet 0.8 m high, W-beam top at 0.75 m), then a verge and the drop
- uphill side: wall face standing at `e`, `wallHeight(s, side)` tall (2–3.5 m stone wall, 4.5–8.7 m rock cut); the hillside continues from its top
- the road mesh also lays a ground strip from the barrier or wall top out to `e + 5`. The terrain mesh must stay hidden below everything inside `e + 3`.

## Budgets (High preset, whole frame)

1,000,000 triangles, 350 draw calls, 60 fps at 1080p on an Apple M4. Share: terrain 220k, vegetation 380k, rocks 80k, landmarks and props 90k, road 60k, player car 90k, opponents 60k, effects 20k.
Download for a whole track, shared files included: aim for 45 MB. On High the six are at 29 to 45 MB, on Medium at 34 to 50 MB, on Low at 16 to 25 MB.

## Files and downloads

- `vite.config.ts` writes a list of all files under `public/` with size and version into the game (`virtual:assets`). So the game knows what exists without asking the server, and `AssetManager.url()` adds the version to the address: a changed file has a new address, and no browser takes an old one from its cache. The dev server leaves the version out.
- Files that only tools and preview pages use (`public/tracks/`, the list at the top of `vite.config.ts`, and what `tools/ktx2.json` calls unused) stay out of the build. `tests/core/assetList.test.ts` fails when a track names one of them.
- Nothing may wait for ever. A download is given up when the server has been silent for 25 seconds, code after 30 (`src/core/patience.ts`), a font after 3. What is missing gets a stand-in, the player is told, and the next race asks again. Within one loading a file that did not come is not waited for a second time.
- **The road of today's snow is built while the menu is open** (`Game.buildAhead`), when the snow is what the first button starts. Every builder keeps the common pace of `src/core/pace.ts`: long work is a generator or calls `breathe()`, and behind the menu (`setQuiet(true)`) it takes about 7 ms of each picture, so the menu stays at 60. `load()` takes the finished or half-finished road over when track, weather and quality are the same, and disposes of it otherwise. New code in a builder that runs longer than a few milliseconds needs a `yield` or a `breathe()` too.
- **A place can name its files** (`files` in its `world.ts`, a `files.json` written by `tools/place-files.mjs`). `AssetManager.expect` then asks for all of them at once; without it every part waits for its own when its turn comes, which on a server with some delay is most of the loading. Whoever needs a file takes the one that is on its way; leaving for another place stops the rest. Write the list anew when the place gets or loses a file: a missing name only costs time, one too many is a download for nothing.
- The loading bar follows the parts of `EnvironmentManager` and, inside a part, the bytes that have arrived (`AssetManager.traffic`).
- What is the same for every race is made once, and ahead of the first one: the pictures of smoke, mist and leaves (`src/effects/fx-atlas.ts`, 0.3 s of work on an M4) are computed in pieces of a few milliseconds while the player looks at the menu. A race that comes earlier does the rest at once.

## Graphics levels

"Auto" (`detectQuality` in `src/core/Renderer.ts`) goes by touch screen, processor, memory and the name of the graphics card: units inside Intel and AMD processors start on Medium, drawing without a graphics card on Low. After that only the resolution adapts. When it is at its limit and the picture still stutters for seven seconds on the road, the game offers the next lower level, once for each level.

**A change of level on the road** does not stop the game. The number of samples and the place the scene is drawn into are part of what the card builds for a material, so another level needs nearly everything built again: all at once that is a standstill of 1 s from High to Medium and of 6 s from Medium to Low, on an M4. `Changeover` (`src/core/Changeover.ts`) lets the old level go on for two or three seconds and does a little of it before every frame: it asks for the programs, waits until they are built, and draws one of each kind of thing into a tiny picture of the new sort. The longest frame is then about 0.1 s. In the menu the change comes at once, and `Renderer.arrive()` ends a change that is under way when a track is loaded or the race is left.

## Nothing appears from one frame to the next

- **Plants:** a far cell of 32 m shows only a part of its plants. The rest fades in over the last 60 % of the way before its first mesh (`arriving` in `src/world/VegetationSystem.ts`), and levels of detail change through a screen door.
- **Rocks** draw their old and their new shape for 0.45 s, each in the gaps of the other (`src/world/rocks/crossfade.ts`). When all spare places are taken a rock changes at once; while time stands still, as in a photo, every rock is whole.
- **Shadows** move in whole texels of their map.
- **Numbers that are none** come out black (`tonemapping_fragment` in `src/world/atmosphere.ts`). A varying can pass its end by a hair at the edge of a triangle, so clamp it before `pow`, `sqrt`, `acos`.
- **Without post-processing the canvas is the picture**: whatever blends must leave its alpha at 1, or a photo gets holes.

## Resolution

With post-processing the canvas keeps the highest resolution and only the picture before the last pass follows the load: a canvas that changes its size makes the browser wait up to a quarter of a second. Code that needs the height of the picture reads `WorldView.pixels`, never the size of the drawing buffer. On Low the scene goes straight to the canvas.

## The Low preset

Budget: **300,000 triangles and 150 draw calls with four cars, anywhere on any track, at 1280x720.** Measured in the running game with `tools/frame-cost.mjs` (30 December): "standing" = four cars packed as on the grid, every 100 m; "race" = a whole race driven by the computer, every twelfth frame.

| track | before: triangles / calls | stations over | standing now | race now | frames over |
|---|---|---|---|---|---|
| Hải Vân | 451k / 204 | 21 of 38 | 269k / 101 | 281k / 109 | 0 of 454 |
| Mã Pì Lèng | 362k / 163 | 21 of 34 | 198k / 71 | 206k / 76 | 0 of 483 |
| Khau Phạ | 441k / 202 | 25 of 40 | 256k / 81 | 254k / 84 | 0 of 456 |
| Ô Quy Hồ | 425k / 206 | 24 of 44 | 228k / 90 | 254k / 98 | 0 of 516 |
| Vĩnh Hy | 421k / 209 | 33 of 47 | 259k / 66 | 259k / 67 | 0 of 482 |
| Ngoạn Mục | 426k / 218 | 19 of 36 | 266k / 74 | 288k / 82 | 0 of 472 |

Each column holds the highest value of its kind; the two of a cell need not come from the same frame. The tightest places are the starts of Ngoạn Mục and Hải Vân: about 12,000 triangles are left there, so new things near a start need something else to go.

What makes it light, all behind `quality.level === 'low'`:

- **One call per material** (`src/world/StaticBatches.ts`). A system that sets `group.userData.still = true` (or `{ triangles, width }`, the size of the parts that are culled on their own) has the still meshes below it packed once everything is loaded. It goes on as before: `visible`, layers, draw range and material of its meshes keep their meaning. Road, land, rocks and wires use it. Marks on a mesh: `userData.casts = { start, count }` (the part of its index that throws a shadow), `levels` (its draw range moves between levels of detail), `anyOrder` (transparent, but the order does not show). Not packed: instanced meshes, other transparent ones, leaves that throw shadows, meshes with their own `onBeforeRender`.
  **What the count hides:** a pack is one call for the program, but the graphics card still walks through its visible pieces (some 120 for the land at the start of Hải Vân). Where `WEBGL_multi_draw` is missing every piece is a call of its own; the picture is the same, the budget of calls is then not kept.
- **Cars**: the player has the second model, everybody beyond 11.5 m the third, and the third throws the shadow of all four. The third model throws the shadow on Medium and High, too (`src/vehicle/VehicleModel.ts`): the finest one has 50,000 triangles, and a point of the shadow map is too wide to show the difference. Only Ultra and the garage draw every model into the map as it is.
- **Shadow map**: no land, no rocks, no strips beside the road; buildings throw the shadow of their second model.
- **Rocks beside the road** start at their second level; the finest is not even built (17 to 29 MB less).
- **Road** in pieces of 64 m, the outline version from 130 m. **Trees, buildings and wires** change to simpler shapes a little earlier than `lodScale` says.

Memory on the graphics card on Low in MB, before and now. Most of the textures is the work of the compressed copies (`public/ktx2`), most of the render targets that of the garage, which gives back its shadow map during a race.

| | Hải Vân | Mã Pì Lèng | Khau Phạ | Ô Quy Hồ | Vĩnh Hy | Ngoạn Mục |
|---|---|---|---|---|---|---|
| textures | 156 → 78 | 232 → 95 | 232 → 108 | 207 → 89 | 210 → 91 | 225 → 93 |
| render targets | 81 → 46 | 121 → 86 | 85 → 50 | 113 → 78 | 86 → 51 | 93 → 58 |
| buffers | 46 → 37 | 62 → 45 | 58 → 54 | 56 → 45 | 75 → 52 | 47 → 41 |

**Passes and pixels.** No post-processing: one shadow pass, the scene, and on tracks with shade two calls for the haze. The canvas itself is multisampled when the game starts on Low (about half a millisecond on an M4), because no pass smooths the edges. The pixel ratio follows the load between 0.6 and 1, whatever the screen has. A phone of 844x390 points therefore gets at most 844x390 pixels, enlarged by the browser: light, but soft on a sharp screen. As there is no last pass to enlarge the picture, the canvas itself changes its size, and every such step can make the browser wait up to a quarter of a second. Where the browser reports GPU time that decides, elsewhere the pace of the frames. None of this has been measured on a real phone.

`tests/world/low.test.ts` holds what can be checked without a browser: the values of the preset, the triangles of the car models and of all six lands, and the packing. A whole frame only the tool can count: run it after every larger change to a place.

## Distant plants

Beyond the reach of its meshes a plant is one card with pictures of itself (`src/world/shaders/foliageImpostor.ts`): 8 directions x 3 heights, taken while the track loads.

- **No jumps.** Up to three neighbouring pictures are mixed, and every pixel follows its line of sight through the depth of each, so they show the same branch at the same place. Between two views 1.5 degrees of height apart the brightness of a plant changes by 16 % on average over all 84 kinds (its mesh: 14 %; one picture at a time, as before 30 December: 82 %). Only bare twigs and very thin bamboo still change by more than 25 %.
- **Depth without holes.** `spreadDepth` gives every empty point of a picture the depth of the nearest point of the plant, on the graphics card, in about ten passes. Without it trunks break.
- **Cost** on an M4 at 1600x900, against one picture at a time: about 0.2 ms a frame on High, up to 0.75 ms in the densest pine forest of Ngoạn Mục; 0.2 to 0.35 ms on Low, which follows the depth in one step instead of two. Same triangles, same memory, same loading time.
- Read these textures with `textureLod`: with `textureGrad` the mixing cost twice as much. 12 directions looked no better than 8 in an atlas of the same size.
- `/dev/flora.html?set=<set>` shows meshes and pictures side by side, `&low` as Low has them.

## Compressed textures (KTX2)

**After any change to a WebP below `public/textures` or `public/models`: `npm run textures`.** It encodes only what has changed (one to ten seconds a file, everything in about 15 minutes) and needs Blender for its libktx, and uv. `npm run textures -- --check` lists what is out of date and changes nothing. Without a network: `UV_OFFLINE=1 npm run textures`. A forgotten run never shows an old picture: a copy whose WebP has another size than at encoding is left out of `virtual:assets` (`vite.config.ts`), the WebP is loaded, and `tests/core/ktx2.test.ts` fails.

Who gets which files (`src/core/ktx2/limits.ts`, `compressedTextures` in `GraphicsConfig.ts`):

| | files | shorter side of a texture |
|---|---|---|
| Low; phones on Low and Medium | KTX2 | 512 |
| Medium; tablets on Medium; phones on High and Ultra | KTX2 | 1024 |
| tablets on High and Ultra | KTX2 | 1024, the largest there is |
| High and Ultra on a computer | WebP, as always | 2048; 1024 on High for what only the ground wears, for the woods seen from afar and for the relief of plants |

A phone is a touch screen whose shorter side has fewer than 600 points. It draws about 1050 x 490 pixels on Medium, so 512 is enough.

- **The files** are `public/ktx2/{512,1024}/<path of the WebP>.ktx2`, made by `tools/ktx2.py`; `tools/ktx2.json` remembers from which WebP, with which settings, and how large the error is. 256 files, 137 MB: 40 for 512 and 97 for 1024. Nobody downloads both sizes.
- **Half sizes on High.** The land and its `canopy_*` are laid out in 1024 pixels there (`DETAIL` in `TerrainGenerator.ts`; nobody comes close enough to the canopy to see more), so the 2048 of what nothing else wears would be downloaded for nothing. The same goes for the relief of leaves and bark (`flora/**/*_surface`): its finest level shows from a few metres away at most. And for the crop of Khau Phạ (`ricefield`, `stubble`), which begins a few metres beside the road. For all of these there is also `public/ktx2/1024/<path>.webp`, 50 files, 21 MB: the mip level the graphics card would have taken, 9 to 15 MB less for each track. `assets.sized(path, pixels)` picks it. Ultra keeps the large ones.
- **Kinds.** ETC1S (a quarter of the bytes) for coloured surfaces and leaves. UASTC for normals, masks, lettering, and for smooth grey things: road, concrete, rock faces from afar. ETC1S has 32 steps per colour and puts green and violet patches on those. Masks exist in 512 only, except the roughness of the road, and so does the relief of buildings (`layers_shape`, 256 pixels a layer). The rules are `kind_of` and the tables at the top of the tool; a new name that no rule covers is reported.
- **Mip levels** come with the files, made as the graphics card makes them for WebP: colours averaged as light, normals not normalised again, alpha as it is (the leaf shader makes up for the coverage that small levels lose). The first reduction copies the browser's, because an honest mean takes the grain off the asphalt. Only the big rocks (`*_heroes_*`) are averaged: their unwrapped pieces are so small that every fourth pixel is noise.
- **One set for the land and what stands on it.** Banks, rock cuts, loose rocks, the shoulder, litter on the asphalt and the stones of a stream often wear what the land wears. `loadSurface(assets, name, world)` then gives them the two packed pictures of the land (`packed: true`, read with `packedOrm`) instead of the three single ones, 2 to 6 MB less on Medium. `assets.packed()` and `assets.layers()` share the file while a world loads.
- **The menu does not wait for them.** A compressed copy spares the graphics card but is up to five times the download, and the first one brings the transcoder along. The garage therefore opens with the WebP of its concrete (`AssetManager.early`) and changes to the compressed one 1.5 s later or when a race begins (`GarageScene.settle`); the roads use the same pictures. On a line of 10 Mbit/s the menu shows after 2.1 s instead of 3.5 s on Medium, 1.9 s instead of 2.5 s on Low.
- **Array textures** are packed when they are encoded, not in the browser: `<surface>_ground` (colour, height) and `<surface>_relief` (normal x and y, roughness, occlusion) for the land, `layers_colour` and `layers_shape` for buildings. `AssetManager.layers([names])` joins several files into one `CompressedArrayTexture` and lets go of its copy in main memory once the graphics card has it. A new surface for the ground of a place goes into `GROUND` in the tool; the test compares that list with the plans. All layers of an array need one format, so files with alpha of both kinds become the same one (`formats.ts`).
- **Loading.** `assets.texture('….webp')` stays the only call anybody writes. With `blocks` in the limits it looks for a copy and unpacks it in a worker (`src/core/ktx2/`; the transcoder is the one three.js ships). Up to three workers start with the first file and end four seconds after the last. A missing or damaged file, a transcoder that does not run, a page that forbids workers, a graphics card without compressed formats: each ends with the WebP and at most a note in the console.
- **Whoever reads pixels** of a texture (`drawImage`, `getImageData`) must load it another way or have a packed copy: a `CompressedTexture` has none.
- `/dev/world.html?…&ktx2=0` shows the same view with WebP.

Graphics memory of all textures in the running game (960x540, four cars) in MB, and the bytes of all pictures a race downloads. 30 December, before → now:

| | Hải Vân | Mã Pì Lèng | Khau Phạ | Ô Quy Hồ | Vĩnh Hy | Ngoạn Mục |
|---|---|---|---|---|---|---|
| Low | 238 → 126 | 353 → 199 | 318 → 161 | 320 → 168 | 297 → 145 | 319 → 159 |
| Medium | 439 → 235 | 622 → 337 | 594 → 285 | 583 → 300 | 577 → 268 | 599 → 285 |
| Medium on a phone | 439 → 204 | 622 → 293 | 594 → 233 | 583 → 256 | 577 → 221 | 599 → 238 |
| pictures, Low and phones | 29 → 11 | 43 → 16 | 49 → 17 | 41 → 15 | 47 → 16 | 47 → 17 |
| pictures, Medium on a computer | 29 → 29 | 43 → 40 | 49 → 46 | 41 → 38 | 47 → 43 | 47 → 44 |

34 MB of each "before" are the shadow map of the garage, which `GarageScene.rest()` now gives back while a race is on (on High, too). The decoded pictures that Medium kept in main memory (205 to 307 MB, 99 to 152 on Low) are gone; 25 to 49 MB of blocks (7 to 14) take their place. What is left are mostly render targets, the packed tree tops and pictured plants, made in the game and therefore not compressed.

## Tools

- `tools/frame-cost.mjs <out.json> --track <id>` — what a frame of the running game costs, split by system: every 100 m, or `--drive` for a whole race; `--quality`, `--weather`, `--memory`, `--pics`.
- `npm run dev` starts the dev server at http://127.0.0.1:5317. The tools that look at a page need its address: `export DEV_URL=http://127.0.0.1:5317`. They never guess it.
- `tools/heavy.sh <cmd…>` — **wrap every Blender run, bake and headless browser in this.** It queues jobs in shared slots so the machine is never overloaded. Give Blender `-t 3`.
- `tools/shot.mjs` — headless screenshots with the real GPU; prints console errors. Read the header for options. Several shots per page load are supported.
- `tools/pack-glb.sh in.glb out.glb [maxTex]` — meshopt + WebP. Pack every shipped GLB. Raw exports stay in `blender/exports/` (keep them small, delete leftovers you made).
- `npm run textures` — the compressed copies of every WebP that has changed, see above.
- `tools/check-track.ts <Name>`, `tools/sim-race.ts … --track <id>`, `tools/export-track.ts <id>` — rules of a road, races of computer drivers on it, its centreline for Python.
- `tools/snow-hunt.ts [seeds]` — simulated players of different skill in the snow mode, to set points and medals.
- `tools/run-frame.mjs` — the version for RUN in a copy of its frame, to look at or with `--test`. Read the header.
- `tools/scenes.mjs <out dir> --track <id>` — the game itself, played and photographed from the menu to the results.
- `tools/audio-render.mjs race:<id> …` — the sound of a track as files with figures.
- `npm run typecheck` must stay clean. `npx vitest run tests/<folder>` runs the tests of one area, `npm test` all of them.
- Preview pages go to `dev/<name>.html` (they import from `/src/...`), pictures and trials outside the project.

## Seeing your work in context

`/dev/world.html?track=<id>` (default `haivan`) loads the road plus every system of its world: terrain, water, streams, flora, rocks, landmarks, extras, sky, post.
`&only=terrain,flora` limits it, `&weather=`, `&quality=`, `&post=1` do what they say. Its helpers work with the screenshot tool:

    tools/heavy.sh node tools/shot.mjs "/dev/world.html?track=haivan&only=terrain,rocks" out.png --ready "window.ready===true" \
      --eval "view(900, 0)" --out b.png --eval "fly([600,260,-900],[-250,210,-1350],50)"

`view(s, d, {back, height, yaw, pitch, fov, car})` is the driver's camera, `fly(eye, target, fov)` is free, `play(seconds, s)` runs animations.
The preview pages of the single systems are listed in `docs/BUILD_A_TRACK.md`.
`docs/<ID>_REFERENCE.md` holds measured facts about the real places, `docs/WORLD_<ID>.md` the composition of a track.

## World system files

| Area | Runtime | Assets |
|---|---|---|
| Terrain | `src/world/TerrainGenerator.ts`, `src/world/shaders/terrain*.ts` | `public/environments/<id>/`, `blender/environments/terrain/` with `places/<id>.py` |
| Water, brooks, falls | `src/world/WaterSystem.ts`, `src/world/Streams.ts`, `src/world/shaders/{water,stream}*.ts` | none |
| Light, sky, air | `src/world/WeatherSystem.ts`, `SkyDome.ts`, `CloudSea.ts`, `LandLight.ts`, `atmosphere.ts` | none |
| Road | `src/world/RoadGenerator.ts`, `src/world/road/*.ts` | `public/textures/surfaces/` |
| Plants | `src/world/VegetationSystem.ts`, `src/world/shaders/foliage*.ts`, the sets in `src/world/shaders/foliageSets/` | `public/models/flora/`, `public/textures/flora/`, `public/textures/surfaces/canopy_*`, `blender/environments/flora/` with `sets/<set>/` |
| Rocks and ground textures | `src/world/RockSystem.ts`, `src/world/rocks/*.ts` | `public/models/rocks/`, `public/textures/surfaces/`, `blender/environments/rocks/` with `kinds/`, `blender/environments/surfaces/` |
| Buildings, railway, boats, road furniture | `src/world/Landmarks.ts`, `src/world/landmarks/*.ts` | shared: `public/models/landmarks/`, `public/textures/landmarks/`; of one place: `public/models/<id>/`, `public/textures/<id>/`; `blender/environments/landmarks/` with `places/<id>/` |

Surface texture sets are `public/textures/surfaces/<name>_{albedo,normal,orm}.webp`: tiling, albedo sRGB, normal OpenGL (+Y up),
orm = occlusion, roughness, height (0..1, 1 = highest) in R, G, B. Names, tile sizes and mean colours are in `SURFACES` in
`src/world/road/surfaces.ts`. Woods seen from above are `canopy_<kind>`, 64 m. A set is 2 to 5 MB to download.

## Working rules

- Keep commands quick: anything slow is split into parts that can run side by side, and measuring scripts finish within about a minute. Never skip a check for it.
- Look at what you make. Render or screenshot it, open the image, judge it like an art director, fix the worst thing, repeat. Do not report something as good unless you looked at it in its final form.
- Original work only: no downloaded models, textures or sounds, no brand names, no copies of existing games. What does come from others is listed with its license in `THIRD-PARTY-LICENSES.txt`; a new package that ships needs its text there.
