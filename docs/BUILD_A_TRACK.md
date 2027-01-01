# Building a track

The practical guide: what to write, in which order, how to look at it, what it may cost. The idea behind the file layout is in `MULTITRACK.md`, the general rules (units, axes, tools, budgets) in `ARCHITECTURE.md`. Every plan type is documented field by field where it is defined, in `src/world/plans/*.ts`: read the comments there, they carry units and defaults. This guide says how the pieces go together.

All six tracks are examples to copy from; take the one nearest to your place: a coast (`src/tracks/haivan/`, `vinhhy/`), a canyon with a river (`mapileng/`), terraced fields (`khaupha/`), cloud forest and a bare ridge (`oquyho/`), pines and stacked hairpins (`ngoanmuc/`). A complete flora plan of 190 lines is in `tests/flora/pineHill.ts`.

The engine never names a place. If you feel like editing a file in `src/world/`, `src/audio/` or an engine file in `blender/environments/`, something is missing in a plan type: extend the plan with an option that defaults to today's behaviour, so that the other tracks do not change.

## Order of work

Each step can be looked at before the next one begins. Do not start on plants while the land is wrong.

| # | Step | You write | You see it with |
|---|---|---|---|
| 1 | Road | `src/tracks/<Name>.ts`, listed in `src/config/GameConfig.ts` | `tools/check-track.ts`, `/dev/drive.html?track=<id>` |
| 2 | Export the road | nothing, a command | the printed table |
| 3 | Land, rough | `blender/environments/terrain/places/<id>.py` | `preview`, a map from above |
| 4 | World file with all parts, small | `src/tracks/<id>/world.ts` and one file per part | `/dev/world.html?track=<id>` |
| 5 | Land, finished; ground, rock faces, water | the same place file, `terrain.ts`, `water.ts`, `streams.ts` | `&only=terrain,water,streams` |
| 6 | Light and air | `weather.ts` | the same page, all seven weathers |
| 7 | Road surface, walls, rocks | `road.ts`, `rocks.ts` | `/dev/road.html?track=<id>`, then the world page |
| 8 | Buildings and road furniture | `landmarks.ts`, own models | `/dev/roadside.html?track=<id>`, `/dev/landmarks.html` |
| 9 | Plants | `flora.ts`, own plant set if needed | `/dev/flora.html`, then the world page |
| 10 | Sound | `sound.ts` | `/dev/audio.html` |
| 11 | Race it, measure it, tune it | `tools/scenes/<id>.json` | the game with `?debug` |
| 12 | Open it | `available: true` | the menu |

Steps 7 to 10 are independent of each other once the land stands. After **every** change of the road: export again, bake again.

Commands are run from the project root. Bakes, Blender and headless browsers always go through `tools/heavy.sh`, which lets only a few of them run at once. The picture tools need the address of the dev server (`npm run dev`): `export DEV_URL=http://127.0.0.1:5317`.

## 1. The road

A `TrackDefinition` (`src/tracks/types.ts`) holds the road and all that the menu needs: bends, grade, width, zones, barriers, views, checkpoints, ramps, bridges, intro shots, tips, weather, medals. Everything else about a place lives in its world file. Add the definition to `TRACKS` in `src/config/GameConfig.ts`. The list runs from easy to hard, like the season: the button after a race leads to the next entry.

The menu also needs one picture of the place, `src/ui/stills/<id>.webp`: 1600 x 900, less than 200 kB (`cwebp -q 62`), best the finished opening shot without the interface. A weather that turns the road into another place may have its own, `<id>-<weather>.webp`. The track list and the loading screen show it, and the race then opens with the same view. `tests/ui/stills.test.ts` misses it until it is there.

```bash
npx tsx tools/check-track.ts MaPiLeng plan.svg            # broken rules, bends with speeds, races of the computer drivers
npx tsx tools/export-track.ts mapileng                    # public/tracks/mapileng.json, the road for Python
npx tsx tools/sim-race.ts normal 5 2 good --track mapileng
```

What later steps take from it, so set it with care:

- **`barriers`** decide where walls stand and how high (`RoadPath.wallHeight`): `stonewall` 2 to 3.5 m, `rockcut` 4.5 to 8.7 m, `bank` 1.9 to 2.5 m, `concretewall` 3.8 to 4.3 m; open side `parapet`, `wbeam`, `blocks`, `stoneparapet`, `fence`. The land is cut to fit them, signs and plants keep to them, the sound is thrown back by them. Both sides must be covered from `-leadIn` to `length + runOff`.
- **`views`** are the open windows. Land, trees and rocks stay below `drop` degrees there, and the road furniture leaves them free. Without a view the engine closes the open side with trees.
- **`zones`**: `uphill` tells the bake on which side the mountain is; `canopy`, `mist` and `wetness` run through light, sound, grip and the look of the asphalt.
- **`bridges`**: stretches where the land passes under the road.
- **`intro`**: the eye points also tell the bake where the mesh has to be fine from the air.

The road with 300 m around it has to fit into 1.8 x 3.6 km, or 2.5 x 2.5 km, or another shape of that size.

## 2. The land

`blender/environments/terrain/places/<id>.py` holds one class `Here(Place)`. The top of `place.py` lists every value with unit and default. World metres, x east, z south (north is **minus** z), heights above the water of the place.

```python
from place import Place

class Here(Place):
    ridges = {
        'west': [(-900, 900, 330), (-760, 300, 430), (-820, -300, 540), (-900, -900, 620), (-1150, -1700, 640)],
        'spur_1': [(-820, -300, 540), (-450, -235, 250), (-190, -255, 104)],        # ends where a bend runs round it
        'east': [(760, 700, 260), (640, -300, 420), (560, -1200, 390), (420, -2100, 330)],
    }
    streams = {'brook': [(-690, -500, 330), (-470, -440, 165), (-290, -412, 54), (-120, -470, 26), (58, -560, 1)]}
    rivers = [dict(line=[(-260, -2300), (10, -1200), (60, -500), (95, -120), (120, 300), (140, 1700)], width=34)]   # water at y = 0
    outside = 200.0                                                                  # height beyond the largest grid
```

```bash
export TERRAIN_CACHE=<scratch folder>/<id>       # one per place and per trial, or two runs overwrite each other's stages
BAKE="tools/heavy.sh uv run -q --with numpy --with scipy --with pillow python blender/environments/terrain/bake.py <id>"
$BAKE far middle near shape preview              # a map of the land from above in the cache folder, about 3 minutes
$BAKE masks mesh export                          # from the cache: public/environments/<id>/
$BAKE                                            # everything, 4 to 6 minutes
```

(In zsh write `${=BAKE}`, or a small script.)

- **The land must carry the road.** Put a ridge or a spur under it at about its height. Where nothing is designed, the road ends up on a dam or in a trench. With the mountain on the left, left-hand bends run round spurs and right-hand bends sit in hollows, where the streams come down.
- Ridge lines first, streams second, everything else later. Six to ten lines make a convincing valley.
- `design(land)` adds what lines cannot say: `land.section(...)` for canyon walls and cliffs along a line, `land.tower(...)` for peaks, `land.road_line(from, to)` for the line of the road itself. Set `walls = True` for a place with high faces, and declare rock beside the road in `cuts` and `drops`, otherwise it slides away as soil.
- A coast needs `land = [(outline, closed)]`: an outline that goes all the way round the land, behind the mountains and outside of the largest grid. Sand only appears where `shore_kinds` or `beaches` say so.
- Up to four `extra_masks`, painted in `paint`, reach the ground shader as `extra`.
- Buildings need level ground: `pads`, about 12 x 10 m for a house with a yard.

Read the log: hillside that "slid away" must be made rock or flatter; "above / below the limit" should stay below 0.1 % of the samples; a large "gap to strip" is normal behind a parapet with a cliff below it.

One height per point: no overhangs, no caves, nothing steeper than about 79 degrees. Such things are rock models.

## 3. The world file

Vite finds `src/tracks/<id>/world.ts` by itself, nothing has to be registered. Write all parts small at once, so that the whole place can be seen from the first day:

```ts
import type { TrackWorld } from '../world';
import { flora } from './flora';
/* … landmarks, road, rocks, sound, streams, terrain, water, weather */

const world: TrackWorld = {
  terrain, weather, water, streams, flora, rocks, road, landmarks, sound,
  wind: { x: 0.8, z: 0.6 },                     // air over the road, m/s: dust, smoke, leaves
  extras: () => [new Pipelines()],              // code for what only this place has, see below
  loading: { terrain: { en: 'Raising the limestone towers', vi: 'Dựng rừng núi đá' } },
};
export default world;
```

Smallest valid parts: `terrain: {}`, `weather: {}`, `water: null`, `road: {}`, `rocks: { look: { surface: 'granite' } }`, `sound: {}`, `flora: { plants: [], async compose() {} }`, `landmarks: { models: ['furniture', 'gantry', 'signs'], roadside: layOutRoadside }`.
Leave out `legs`: `'stacked'` is the default and right for every road that climbs above itself.

When the place is finished, `node tools/place-files.mjs <build> <id>` writes down what it fetches; with `import files from './files.json'` and `files` in the world it asks for all of it at once and loads faster.

## 4. The plans

### Terrain: `TerrainPlan`

What the ground is made of. `ground` sets texture, tile and tint for `floor`, `grass`, `soil`, `sand`, `rock`; anything left out is a wet tropical mountain. `canopy` is the forest seen from afar: it must match the trees, or hills behind the pines show rainforest (`canopy: { surface: 'canopy_pine', height: 23, red: 1.3 }`). `faces.beds` and `faces.flutes` make a wall of several hundred metres read as rock; leave them out for low granite cliffs. `wet` 0 to 1. `coarser: 1.6` before anything else when there are too many triangles. `shader` takes GLSL of the place (`cover`, `surface`), `overlay` ground made by code of the place, such as real terraces.

Ground textures, name and tile in metres: `SURFACES` in `src/world/road/surfaces.ts`. Each set is 2 to 5 MB to download, so use few. A new one goes into `GROUND` in `tools/ktx2.py`, and into `ONLY_GROUND` if neither road nor rocks wear it (High then loads a quarter of the pixels); then, as after every new or changed WebP, `npm run textures`.

### Weather: `WeatherPlan`

The seven weathers are shared; the plan changes any value of any of them. `turn` rotates the whole sky so that the light falls onto the slope the road is on. `horizon` is what cars and wet asphalt mirror and must describe this place: without it you get a wooded slope in the west and the sea in the east. `shade: {}` lets mountains shade the road, the plants and the air; needed in canyons. `air.deck` is a flat layer of mist up to a height (`top`, in metres); the road may run above it, through its top and below it. `air.clouds` puts a sea of clouds between the land, with `air.deck: null` beside it. `along` changes values on the way, by station: mist, haze, exposure, headlights, lamps, wetness, and `banks` of mist that stand at one place. Without it, mist and wetness come from the zones.

The zones hold the wetness of the default weather. Under `rainy-road` and `wet-night` the whole road has to be wet, or rain falls on dry asphalt: give both the same list in `along.wetness`, 0.55 to 0.85, more where the road is low (`tests/world/along.test.ts` checks it). Under a very blue sky red cars look pink, because their clear coat mirrors it: `shade.coat` takes the blue out of that mirror picture alone, 0.8 at Vĩnh Hy and Ô Quy Hồ.

Check the plan against the real land: sun against slope, haze over real distances. Then look at all seven weathers, not only the default.

### Water at y = 0: `WaterPlan`, or null

`kind: 'sea'`, with `reef` for clear shallow water and `lagoon` for a sheltered part of its own colour; or `kind: 'river'` along a `course`. The water lies wherever the land is below zero, so shape the bed in the bake. The course of a river here and in the place file must be the same line.

### Streams: `StreamsPlan`

Brooks, channels and falls above y = 0, from lines on the map. A brook looks for the lowest ground beside its line; a fall appears where the ground is steeper than 51 degrees. Give the bed 0.5 to 1 m of depth in the bake. Where a line crosses the road it goes through a culvert. They are heard by themselves; do not list them in the sound plan.

### Road: `RoadLook`

Asphalt, lines, what gathers at the edges, shoulders, masonry. `{}` is a decent road. Four options exist only to keep Hải Vân as it was, never copy them: `parapet.openEnds`, `wings: false`, `shoulder.flush: false`, `coarseFrom: Infinity`. `masonry.mural` paints a ribbed `concretewall` with waves, boats and fish, as fishing villages do (Vĩnh Hy); without it the concrete stays bare. Compare the asphalt with land and verge from the driver's seat: when all three have one tone, nobody can read the road at speed.

Where the road should show water or a valley on the outside of a bend, set `bank: 0` for that bend: five degrees of banking raise the outer edge enough to hide it.

### Rocks: `RockPlan`

`look` is the stone (surface set, tint, moss, streaks, seepage). `cuts` are modelled faces in front of `rockcut` barriers, `loose` the boulders: by hand (`groups`, `compose`), strewn (`slopes`), along a shore (`coast`). Model sets are in `src/world/rocks/models.ts` and go with any surface. More: `blender/environments/rocks/kinds/`.

### Landmarks: `LandmarkPlan`

`layOutRoadside(path, rules)` derives signs, chevrons, posts, stones, mirrors, power line, flags and gantries from the road. The result is plain data: add, move or remove what you like, then return it. `build(kit)` puts up what stands away from the road. Houses beside it are `things` with a `pad`. The complete guide with all shared models and the commands for new ones is `blender/environments/landmarks/README.md`.

### Plants: `FloraPlan`

`plants` lists the kinds in use (only their models and atlases are loaded), `compose(kit)` plants them. Order matters: what comes first takes its place, everything later goes round it. So: single trees that make the picture, then `slopes`, `scrub`, `verges`, `walls`, `field`. Always `kit.random(seed)`, never `Math.random`. In open woods set `sink` to about 0.03 so that trunks show. `farther` (default 1) moves the distance at which trees disappear altogether, 1150 m on High, for a place that is seen across open water.

By default plants keep off everything the landmark plan puts beside the road and off the beds of the streams. What `build` puts up has to be listed in `keepClear` of the landmark plan.

New species: a folder `blender/environments/flora/sets/<set>/`, then `WORK=<scratch> blender/environments/flora/build.sh <set>`, then `src/world/shaders/foliageSets/<set>.ts` with the numbers the build prints.

### Sound: `SoundPlan`

`everywhere`, then differences by zone id, then `points` (herd, village, waterfall without a stream). Two or three things at a time, between 0.2 and 0.7. `forest` is 1 unless you say otherwise: set it low in dry places.

### Extras

A class with `load`, `update`, `dispose` (`WorldSystem`), for what no plan can describe. Loaded last, so it can stand on everything else. It must dispose what it creates, also when its `load` got only half way because the player left or a file was missing, and mark meshes that move with `userData.moving = true`; everything else is hidden by the visibility tables when the road cannot see it.

## 5. Looking at it

| Page | For |
|---|---|
| `/dev/world.html?track=<id>` | the place without the game. `&only=terrain,water,streams,flora,rocks,landmarks,extras`, `&weather=`, `&quality=`, `&post=1` for the final look |
| `/dev/drive.html?track=<id>&s=1200` | driving the bare road |
| `/dev/road.html?track=<id>`, `/dev/surfaces.html` | road, barriers, rocks; ground textures |
| `/dev/roadside.html?track=<id>`, `/dev/landmarks.html?files=houses,<id>/village&place=<id>` | furniture on the bare road; models on a turntable |
| `/dev/flora.html?set=<set>` | plants on a turntable |
| `/dev/sky.html?track=<id>&weather=…` | the weathers over a stand-in landscape |
| `/dev/streams.html`, `/dev/water-kinds.html` | falls, brooks, rivers, reefs on invented land |
| `/dev/audio.html` | the sound of every track |
| `/?debug` | the game with unfinished tracks open, and `window.vetnang` |

Helpers of the world page: `view(s, d, {back, height, yaw, pitch, fov, car})` the driver's camera, `fly([eye], [target], fov)`, `play(seconds, s)`, `stats()`. Several pictures from one page load:

```bash
tools/heavy.sh node tools/shot.mjs "/dev/world.html?track=<id>&post=1" /abs/60.png --size 1600x900 --timeout 120000 --ready "window.ready===true" \
  --eval "view(60)" --out /abs/900.png --eval "view(900,0,{yaw:-20})" --out /abs/air.png --eval "fly([300,200,-900],[-200,60,-1300],50)"
```

An `--eval` belongs to the picture named **before** it. Use absolute paths, otherwise the files land in the project.

Look along the whole road, every 200 m, from the driver's seat; then into every view; then from the air at the intro shots. Judge in the default weather with `&post=1`, then the other six weathers, then Low. A picture that is good on High and empty on Low is not finished.

## 6. Budgets

High, in the picture: 1,000,000 triangles and 350 draw calls for the whole frame, 60 fps at 1080p. Land 220k, plants 380k, rocks 80k, landmarks 90k, road 60k, streams up to 40k. Download: aim for 45 MB for a track, shared files included; the six tracks need 42 to 60 MB.

- `stats()` on the world page counts the whole frame, shadows included. Measure one part with `&only=`.
- Expensive things: surface sets (2 to 5 MB each), surface layers of buildings (2.7 MB of video memory each), plant atlases (one material each), pictured plant kinds (they share one atlas: fewer are sharper), motorbikes (2,500 triangles), sea of clouds (2 to 3 ms on High, and two texture units of every material: stay at 14 of your own).
- Triangles of the land: `coarser` first, then a shorter list of ridges. Of the road: `coarseFrom: 220` where legs are stacked.

## 7. In the game

```bash
tools/heavy.sh node tools/scenes.mjs <out dir> --track <id>          # grid, launch, hairpin, drift, signature view, finish, results …
npx vitest run tests/track tests/race tests/landmarks                # the rules of all tracks
npx tsc --noEmit
```

The stations are derived from the road; `tools/scenes/<id>.json` names better ones (format at the top of `tools/scenes.mjs`).
In the page with `?debug`: `vetnang.race({ trackId: '<id>' })`, `vetnang.until(s)`, `vetnang.memory()`, and **`await vetnang.cycle(4)`**, which drives all tracks that have a world in turn: textures, geometries and programs of a track must be the same in every round.

Before setting `available: true`: all rules kept, tests green, no console errors in a full race with restart, all weathers, all four quality levels; budgets kept at the worst station; memory level over `cycle(4)`; texts and signs read by somebody who speaks Vietnamese.

## Common mistakes

- **Baked from an old road.** Walls hang in the air or the road runs through a slope: export and bake again.
- **The page shows a simple green land.** `public/environments/<id>/` is missing and the emergency land has taken its place.
- **North is minus z.** A map copied with z upwards is mirrored.
- **Road on a dam.** No ridge or spur under it.
- **The horizon of another place** in the reflections of the cars: `horizon` was left out of the weather plan.
- **Rainforest behind pines:** `canopy` was left out of the terrain plan.
- **Half-buried houses:** no `pad`, or no level ground in the bake.
- **A model facing away:** on the right side of the road it needs `turn: -Math.PI / 2`, on the left `Math.PI / 2`.
- **`Math.random` in a plan:** the place changes from race to race and pictures can no longer be compared.
- **Everything is important.** One thing per stretch. Decide in the composition (`docs/WORLD_<ID>.md`) what the driver sees, and take away what competes with it.
