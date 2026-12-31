# Development

[Tiếng Việt](DEVELOPMENT.vi.md) | [Back to the README](../README.md)

How to run and build the game is in the [README](../README.md#run-it). This page has what a developer needs next. How the systems work together is in [ARCHITECTURE.md](ARCHITECTURE.md).

## The folders

```
src/core       game loop, assets, input, save data, renderer
src/config     cars, weather, graphics levels, list of tracks
src/tracks     the six roads, and a folder with the world of each
src/world      road, terrain, forest, rocks, landmarks, sea, sky
src/vehicle    physics, drift, boost, suspension, car model
src/racing     race rules, checkpoints, opponents, racing line
src/camera     chase, cinematic and photo cameras
src/effects    smoke, sparks, skid marks, post-processing
src/features   added features, each with a switch in flags.ts
src/audio      engine and sounds, synthesized entirely in code
src/ui         menus, HUD, results
src/i18n       English and Vietnamese texts
src/host       what differs between the open web, itch.io and the frame of RUN
blender/       Python scripts for cars, terrain, plants, rocks, landmarks
public/        packed assets
dev/           preview pages for single systems, not part of the build
tools/         checks, screenshots, sound renders, texture compression
tests/         automated tests, among them whole races
deploy/, k8s/  the image and the cluster
itch/          the version for itch.io, see itch/README.md
run/           the version for run.world, see run/README.md
```

## Publish it anywhere

Copy everything in `dist/` to any web server, into any folder. It is static files with relative paths and needs no special settings. Opening `index.html` directly does not work: browsers load the game's code only from a web server. Use https: browsers only allow the synthesized engine, tire and wind sounds there (and on localhost).

The folder has about 360 MB. A player downloads 1.2 to 1.6 MB before the menu shows, and then what the chosen track needs: 29 to 45 MB on High, 16 to 25 MB on Low. Files carry their version in the address, so after an update nobody drives with old ones from the browser cache.

The game's own address is served by a cluster. A push to `main` is tested, packed into an image, tried out and published, and Argo CD brings it there. [DEPLOYMENT.md](DEPLOYMENT.md) describes the way there and the way back.

## Graphics levels

**Auto** graphics starts on High on a computer, on Medium on one with a weak graphics chip, and on Medium or Low on phones and tablets. If the picture stutters all the same, the game offers the next lower level.

## Languages

The game speaks English (default) and Vietnamese. Switch in the top right corner of the main menu or in **Settings**; every text changes at once, also in the middle of a paused race.

The texts are in `src/i18n/en.ts` and `src/i18n/vi.ts`. Names and descriptions of tracks and paints are written next to their data as `{ en, vi }`. If a text is missing in one language, the project does not compile. Names of places and drivers and the lettering on road signs stay Vietnamese.

## Physics

The game has no physics engine such as Rapier. The road surface and the barriers are formulas along the centerline in [`src/world/RoadPath.ts`](../src/world/RoadPath.ts), and the cars in `src/vehicle/` drive on those. That is why a whole race can run in a test without a browser.

## Change a road or add one

Each road is a file like `src/tracks/HaiVan.ts`. After changing one, run `npm run track:export` and bake its land again, so that both fit together.

For a new track, write a `TrackDefinition` in `src/tracks/`, add it to `TRACKS` in `src/config/GameConfig.ts`, and describe its world in `src/tracks/<id>/world.ts`. The engine stays as it is. [BUILD_A_TRACK.md](BUILD_A_TRACK.md) goes through it step by step. How a track is divided into files: [MULTITRACK.md](MULTITRACK.md). What the game code calls: [SYSTEM_APIS.md](SYSTEM_APIS.md).

## Rebuild the assets

You need Blender 5.3 and [uv](https://docs.astral.sh/uv/). Each script says at the top how to run it, for example:

```bash
blender/vehicles/build.sh
```

`tools/pack-glb.sh` compresses a GLB with Meshopt and WebP. After changing a WebP, run `npm run textures`: it renews the compressed copies (KTX2) that Low, Medium and phones load. If an asset is missing, the game still runs with a simple stand-in.

## Tests

```bash
npm run typecheck
npm test
```

The first command checks the types, the second runs all tests. `npm test -- tests/driving` runs one folder. The tools for looking at a track, racing on it and measuring it are listed in [ARCHITECTURE.md](ARCHITECTURE.md#tools).

Add `?debug` to the address to get the test tools as `vetnang` in the console.

## Notes on the real passes

For every pass there are notes on the real place and the composition of its track:

| Pass | The real place | Track |
|---|---|---|
| Hải Vân | [Notes](HAIVAN_REFERENCE.md) | [Track](WORLD_HAIVAN.md) |
| Khau Phạ | [Notes](KHAUPHA_REFERENCE.md) | [Track](WORLD_KHAUPHA.md) |
| Vĩnh Hy | [Notes](VINHHY_REFERENCE.md) | [Track](WORLD_VINHHY.md) |
| Ô Quy Hồ | [Notes](OQUYHO_REFERENCE.md) | [Track](WORLD_OQUYHO.md) |
| Ngoạn Mục | [Notes](NGOANMUC_REFERENCE.md) | [Track](WORLD_NGOANMUC.md) |
| Mã Pì Lèng | [Notes](MAPILENG_REFERENCE.md) | [Track](WORLD_MAPILENG.md) |

They use OpenStreetMap data (© OpenStreetMap contributors, ODbL), SRTM heights, and published articles and photographs.
