# CLOUDBREAK

Vietnamese name: **XÉ MÂY** ("tear through the clouds"). [Đọc bằng tiếng Việt](README.vi.md)

Play it: **https://cloudbreak.alandev.io.vn**

A 3D arcade racing game on the mountain passes of Vietnam that runs in the browser. Six tracks after real passes, four cars, up to seven opponents at four levels of difficulty, seven kinds of weather, and a championship over all passes.

| Track | Length | Difficulty | Made for |
|---|---|---|---|
| **Hải Vân:** Ocean Above the Clouds | 3.6 km | Intermediate | Golden Sunrise |
| **Khau Phạ:** Golden Harvest | 3.8 km | Intermediate | Golden Hour |
| **Vĩnh Hy:** Sapphire Coast | 4.5 km | Intermediate | Tropical Noon |
| **Ô Quy Hồ:** Sea of Clouds | 4.2 km | Advanced | Above the Clouds |
| **Ngoạn Mục:** Free Fall | 3.4 km | Expert | Golden Hour |
| **Mã Pì Lèng:** Emerald Abyss | 3.2 km | Expert | Golden Hour |

Every track can be driven in all seven weathers.

| Car | Named after | Top speed | 0 to 100 km/h | Character |
|---|---|---|---|---|
| **SAO LA** | the saola | 235 km/h | 4.5 s | V8, good at everything |
| **BÁO GẤM** | the clouded leopard | 228 km/h | 4.4 s | four cylinders, light, best in tight bends |
| **TRĨ SAO** | the crested argus | 244 km/h | 4.8 s | V12, long, for fast open roads |
| **BÒ TÓT** | the gaur | 238 km/h | 3.9 s | big V8, heavy, strongest out of a bend |

**Ways to play:** Quick Race, Time Trial, Drift Challenge, Free Drive, and the Championship: one race on every pass against the same seven rivals, with one points table.

## Run it

You need Node.js 22.12 or newer and a browser with WebGL 2.

```bash
npm install
```

```bash
npm run dev
```

Open http://127.0.0.1:5317. For a release build:

```bash
npm run build
```

```bash
npm run preview
```

The game does not start by opening `index.html` with a double click: browsers load its code only from a web server.

## Publish it

Copy everything in `dist/` to any web server, into any folder. It is static files with relative paths and needs no special settings. Use https: browsers only allow the synthesized engine, tire and wind sounds there (and on localhost).

The folder has about 340 MB. A player downloads about 3.5 MB for the menu and then what the chosen track needs: 42 to 60 MB on High, 20 to 29 MB on Low. Files carry their version in the address, so after an update nobody drives with old ones from the browser cache.

**Auto** graphics starts on High on a computer, on Medium on one with a weak graphics chip, and on Medium or Low on phones and tablets. If the picture stutters all the same, the game offers the next lower level.

How the game gets to its own address, and how to take a release back: `docs/DEPLOYMENT.md`.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Gas | W, ↑ | RT |
| Brake, reverse | S, ↓ | LT |
| Steer | A D, ← → | Left stick, D-pad |
| Drift | Space (hold) | A, B |
| Boost | Shift (hold) | X, RB |
| Change view | C | Y |
| Reset car | R | Back |
| Photo mode | F | |
| Pause | Esc, P | Start |

On a phone, turn the device sideways. Touch buttons appear by themselves; their opacity and automatic gas are in **Settings**. A **Reset car** button appears when the car is stuck or faces the wrong way.

**Drift:** above roughly 60 to 75 km/h, depending on the car, steer and hold Space. **Boost** fills up with drifts and clean exits from them, overtakes, close passes, straight landings and clean lines. On a full meter, hold Shift to climb from *Breakaway* to *Windrunner* to *Limit Break*.

**Time Trial:** your best run drives along as a car of light. It touches nothing and fades when you get close to it.

## Languages

The game speaks English (default) and Vietnamese. Switch in the top right corner of the main menu or in **Settings**; every text changes at once, also in the middle of a paused race.

The texts are in `src/i18n/en.ts` and `src/i18n/vi.ts`. Names and descriptions of tracks and paints are written next to their data as `{ en, vi }`. If a text is missing in one language, the project does not compile. Names of places and drivers and the lettering on road signs stay Vietnamese.

## Structure

```
src/core       game loop, assets, input, save data, renderer
src/config     cars, weather, graphics levels, list of tracks
src/tracks     the six roads, and a folder with the world of each
src/world      road, terrain, forest, rocks, landmarks, sea, sky
src/vehicle    physics, drift, boost, suspension, car model
src/racing     race rules, checkpoints, opponents, racing line
src/camera     chase, cinematic and photo cameras
src/effects    smoke, sparks, skid marks, post-processing
src/audio      engine and sounds, synthesized entirely in code
src/ui         menus, HUD, results
src/i18n       English and Vietnamese texts
blender/       Python scripts for cars, terrain, plants, rocks, landmarks
public/        packed assets
dev/           preview pages for single systems, not part of the build
tools/         checks, screenshots, sound renders, texture compression
```

Everything on a track follows one centerline, `src/world/RoadPath.ts`: road surface, collisions, opponents, minimap, guardrails and the terrain built in Blender. Each road is a file like `src/tracks/HaiVan.ts`. After changing one, run `npm run track:export` and bake its land again, so that both fit together.

Cars are simulated in 120 steps a second on an analytic road surface, without Rapier. Barriers are checked by formula in every step, so a car cannot pass through them at any speed, and a whole race can run in an automated test without a browser.

## Add a track

Write a `TrackDefinition` in `src/tracks/`, add it to `TRACKS` in `src/config/GameConfig.ts`, and describe its world in `src/tracks/<id>/world.ts`. The engine stays as it is. `docs/BUILD_A_TRACK.md` goes through it step by step.

## Rebuild the assets

You need Blender 5.3 and [uv](https://docs.astral.sh/uv/). Each script says at the top how to run it, for example:

```bash
blender/vehicles/build.sh
```

`tools/pack-glb.sh` compresses a GLB with Meshopt and WebP. After changing a WebP, run `npm run textures`: it renews the compressed copies (KTX2) that Low, Medium and phones load. If an asset is missing, the game still runs with a simple stand-in.

## Tests

```bash
npm test
```

```bash
npm run typecheck
```

The tests drive whole races at all four difficulties and check that no car crosses a barrier, sinks into the road or gets stuck. Add `?debug` to the address to get the test tools as `vetnang` in the console.

The roadmap (in Vietnamese) is in `docs/ROADMAP.md`, notes for developers in `docs/ARCHITECTURE.md`. For every pass there are field notes (`docs/<ID>_REFERENCE.md`) and the composition of its track (`docs/WORLD_<ID>.md`).

## Licenses

The cars, roads, landscapes, textures and sounds were made for this game. It also contains three.js, meshoptimizer, the Basis Universal transcoder with its Zstandard decoder, and the fonts Archivo and Saira. Their licenses are in `THIRD-PARTY-LICENSES.txt`; the build carries the file along, and **Settings** links to it.

The field notes in `docs/` were worked out from OpenStreetMap (© OpenStreetMap contributors, ODbL) and SRTM heights.
