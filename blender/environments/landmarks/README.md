# Everything people built: models, surfaces and printed pictures

How the files are made that a `LandmarkPlan` (`src/world/plans/landmarks.ts`) loads. All work is original: no downloaded
models or photographs, no brands. Lettering in the world is Vietnamese.

| What | Made by | Goes to |
| --- | --- | --- |
| Shared models | `signs.py poles.py farm.py street.py houses.py` | `public/models/landmarks/` |
| Models of every road | `furniture.py roadside.py` (`furniture.glb`, `gantry.glb`) | `public/models/landmarks/` |
| Models of Hải Vân | `fort.py viaduct.py train.py village.py boats.py` | `public/models/landmarks/` |
| Models of another place | `places/<id>/<name>.py` | `public/models/<id>/<name>.glb` |
| Common print sheet | `prints.mjs` | `public/textures/landmarks/prints.{webp,json}` |
| Print sheet of a place | `places/<id>/prints.mjs` | `public/textures/<id>/prints.{webp,json}` |
| Surfaces every place has | `surfaces.py` | `public/textures/landmarks/` |
| Surfaces of villages and farms | `country.py`, through `surfaces.py --set country` | `public/textures/landmarks/country/` |
| Surfaces of a place | `places/<id>/surfaces.py` | the `folder` of its `SurfaceSet` |

A track loads only what its plan lists. Nothing here changes the files of Hải Vân, as long as `furniture`, `gantry`,
`surfaces.py` without `--set` and `prints.mjs` are left alone.

## Commands

```bash
blender/environments/landmarks/build.sh signs.py houses.py              # shared models: Blender, then packing
blender/environments/landmarks/build.sh places/vinhhy/village.py        # models of a place
tools/heavy.sh node blender/environments/landmarks/places/vinhhy/prints.mjs [preview.png]
uv run --with numpy --with scipy --with pillow python blender/environments/landmarks/surfaces.py --set vinhhy --sheet look.png [layer ...]
```

Look at the result (the dev server must run):

- `/dev/landmarks.html?files=houses,vinhhy/village&place=vinhhy`, then `row(['house_coast', 'sign_triangle|face=w202a'], { az: 25, el: 8, lod: 0 })`
- `/dev/roadside.html?track=vinhhy` shows the road with its furniture before there is any land;
  `&things=house_tile@200r5/-90` tries a model beside it.

## A new place, step by step

1. **Print sheet**, `places/<id>/prints.mjs`. It exists for all five places: add pictures there.

   ```js
   import { Sheet, placeName, shop } from '../../sheet.mjs';
   const sheet = new Sheet('vinhhy');                      // 1024 x 1024; new Sheet('vinhhy', 1024, 2048) for more
   sheet.signs('w202a', 'p127_60', 's502_100');            // QCVN 41 by number; the common sheet has w201a, w201b, w202, w219, w228
   sheet.stones({ road: 'ĐT.702', towns: [['VĨNH HY', 36]], back: ['BÌNH TIÊN', 56], from: 47, to: 43 });
   sheet.add('place', 512, 82, placeName('VĨNH HY'));      // `place` also replaces the one on the start gantry
   sheet.add('shop', 400, 92, shop(400, 92, 'HẢI SẢN', 'Tôm hùm · Ốc · Mực', { bg: '#1c4f78' }), { age: 0.7 });
   await sheet.save();
   ```

2. **Surfaces**, only if the 20 common layers and the 8 of `COUNTRY` do not do. Write `src/tracks/<id>/surfaces.ts` with one
   `export const NAME: SurfaceSet`, one layer per line as in `src/world/landmarks/surfaces.ts`, and `places/<id>/surfaces.py`
   with a function for each layer (tools in `paint.py`, examples in `country.py`) and `PAINTERS = { 'name': function }`.

3. **Models**, `places/<id>/<name>.py`.

   ```python
   import sys
   from pathlib import Path
   sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
   from housekit import *  # noqa: E402,F403   (or kit and parts alone)

   book = Book('village', place='vinhhy')
   blue = House(w=8, d=6, h=2.9, wall='render', paint=srgb('#9cc4cf'), roof='tile', posts=4, holes=[Hole('S', 0, 'shutters', w=1.4, h=2.2, z=.05)])
   book.put('house_blue', *(blue.build(i) for i in range(3)), rays=32, reach=2.4, extras={'lamps': [lamp(0, -3.6, 2.3)]})
   book.save()
   ```

4. **Plan**, `src/tracks/<id>/landmarks.ts`.

   ```ts
   export const landmarks: LandmarkPlan = {
     models: ['furniture', 'gantry', 'signs', 'poles', 'street', 'houses', 'vinhhy/village'],
     surfaces: [COUNTRY],
     prints: 'vinhhy',
     roadside: (path) => {
       const set = layOutRoadside(path, {
         stones: { s: 400, km: 47, count: -1 },
         line: { models: ['pole_coast_a', 'pole_coast_b'], end: 'pole_coast_lamp', every: ['pole_coast_lamp', 6] },
         spare: [{ from: 2440, to: 2520, side: 'left' }],
       });
       set.signs.push({ sign: 'name_view', s: 2380, side: 'left' });
       set.things.push({ model: 'house_shop', s: 3000, side: 'right', out: 7, turn: -Math.PI / 2, pad: [3, 6, 6], pictures: { board: 'shop' } });
       return set;
     },
     build(kit) {
       kit.near.place('house_blue', kit.site.onLand(1820, -640, 0.4, 4), { area: kit.areaAt(3000) });
     },
   };
   ```

   The plants leave the same ground free with `keepClear(landmarks, path)` from `src/world/landmarks/clear.ts`.

## Rules for models

- Metres, Blender axes: Z up, the front looks to -Y, at the arriving driver. Origin on the ground. On the right of the road
  the asphalt lies towards -X. A model that faces the road on the right side needs `turn: -Math.PI / 2`, on the left `Math.PI / 2`.
- Foundations go 0.5 to 1.5 m into the ground. On a slope give a `RoadThing` a `pad`, so that it stands on the highest ground under it.
- `book.put(name, lod0, lod1, lod2)`: the second level begins below 95 pixels of height, the third below 30. Aim at
  a quarter and a fifteenth of the triangles.
- A picture is `'goods'`, or a slot with a default: `'board=stall'`. The plan fills slots with `pictures: { board: 'shop' }`. `'board='` is blank until then.
- `extras`: `lamps` = lamps at night (`lamp(x, y, z, 'warm' | 'tube' | 'red' | 'sodium', size)`), `wires` and `groups` for poles, `overRoad` for
  street lamps, which then turn round by themselves on the left side, `windows` to light windows.
- Files built with `Book(name, named=True)` or `place=` carry names of surfaces and pictures, so sheets and sets may grow without
  rebuilding them. The old files of Hải Vân carry positions on the common sheet: **do not move pictures there**.

## What there is

| File | Models |
| --- | --- |
| `signs` | `sign_triangle`, `sign_round`, `sign_board` (each also `…_plate`), `sign_name`, `sign_timber`, `milestone`, `reflector`, `culvert` |
| `poles` | `pole_coast_a`, `_b`, `_lamp` (concrete, eleven wires), `pole_wood_a`, `_b`, `_c` (timber, `_c` with a lamp), `lamp_old` |
| `farm` | `gate_timber`, `fence_timber`, `haystack_a`, `_b`, `firewood`, `coop`, `clothesline` |
| `street` | `motorbike_a` to `_e`, `chairs_table`, `stall_tarp` (slot `board`) |
| `houses` | `house_earth_a`, `_b`, `house_plank`, `house_stilt_a`, `_b`, `house_coast`, `house_shop` (slot `board`), `house_tile`, `house_hut` |

`housekit.py` puts further houses together: walls `earth plank bamboo render brick`, roofs `greytile tile fibro tin thatch`, on a plinth or on stilts.
`parts.py` has the small things: posts, insulators, lattice beams, stools, tables, openings, water tanks.

## Limits and costs

- 90 000 triangles in view on High for all landmarks together. A house has 600 to 2 700 near by, a motorbike 2 500: at most five bikes in one spot.
- Draw calls: 6 to 17 for the landmarks of a road, shadows included, however many things stand there; two more for each `kit.moving`.
  A second print sheet costs no further call. Measure with `stats()` on `/dev/roadside.html` or `/dev/world.html`.
- Loading: a print sheet of a place about 170 KB, `COUNTRY` 1.2 MB, the shared model files 240 to 510 KB each.
- Every surface layer takes 2.7 MB of video memory, the eight of `COUNTRY` 21 MB. Two or three layers of its own are plenty for a place.
