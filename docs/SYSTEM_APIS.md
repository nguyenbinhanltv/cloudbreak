# System APIs

The game code calls exactly these. Add private members freely; keep these names and signatures.

## Driving — `src/config/VehicleConfig.ts`, `src/vehicle/*`, `src/racing/*`

```ts
// VehicleConfig.ts
export interface VehicleSpec extends VehicleCard { modelPath: string; dims: VehicleDims; tuning: VehicleTuning; mass: number; voice: EngineKind }
export const VEHICLES: readonly VehicleSpec[];
export const PAINTS: readonly PaintCard[];

// racing/field.ts — who drives what outside the championship
export function carFor(driver: string): VehicleSpec;
export function mixField<T extends { id: string }>(drivers: readonly T[], mine: VehicleSpec): T[];

// vehicle/Vehicle.ts — one car: owns VehiclePhysics, DriftSystem, NitroSystem, Suspension
export class Vehicle {
  readonly id: VehicleId; readonly isPlayer: boolean; readonly spec: VehicleSpec;
  readonly telemetry: VehicleTelemetry;                    // refreshed by interpolate()
  constructor(o: { id: VehicleId; isPlayer: boolean; spec: VehicleSpec; path: RoadPath; events: EventSink;
                   wetnessAt?: (s: number, d: number) => number });
  reset(s: number, d: number, speed?: number): void;       // grid placement and respawn; clears motion, keeps energy
  setEnergy(value: number): void;
  addEnergy(value: number): void;
  step(dt: number, input: DriverInput): void;              // fixed step, 1/120 s
  interpolate(alpha: number): void;                        // 0 = previous step, 1 = latest step
}
export function resolveVehicleCollisions(cars: readonly Vehicle[], events: EventSink): void;   // after every step
export function overlaps(a: Vehicle, b: Vehicle): boolean;                                     // whether the two outlines cut into each other

// vehicle/VehicleController.ts — device input to driver intent: steering ramps, speed sensitivity, optional assist
export class VehicleController {
  constructor(vehicle: Vehicle, path: RoadPath);
  update(dt: number, raw: RawInput, controls: Settings['controls']): DriverInput;
  reset(): void;
}

// racing/RacingLine.ts, racing/OpponentAI.ts, racing/OvertakeSystem.ts
export class RacingLine { constructor(path: RoadPath, spec: VehicleSpec, soak?: number); offsetAt(s: number): number; speedAt(s: number): number }
export function lineOf(path: RoadPath, spec: VehicleSpec, soak?: number): RacingLine;   // the same one in every race
export class OpponentAI {
  constructor(o: { vehicle: Vehicle; path: RoadPath; line: RacingLine; personality: Personality; difficulty: Difficulty; seed: number;
                   form?: number });                        // 0..1, place in the form of the day: on Easy the last ones are clearly slower
  readonly name: string;
  jammed: boolean;                                         // got nowhere for 8 s: RaceManager lets it through the others
  update(dt: number, cars: readonly Vehicle[]): DriverInput;
}
export const PERSONALITIES: readonly Personality[];        // 7, covering aggressive, technical, defensive, speed-focused
export class OvertakeSystem { constructor(events: EventSink); update(dt: number, cars: readonly Vehicle[]): void; reset(): void }
```

### The eight cars, and how to add a ninth

A car is one entry in `VEHICLES`. Nothing else in the code knows how many there are or how large they are: cameras, tyre marks, dust, shadows,
flames, contacts and the drivers' distances read `spec.dims` (`VehicleTelemetry.spec` carries the car to everything that only sees telemetry).

- **Model:** `public/models/vehicles/<id>.glb` with `_lod1` and `_lod2`. Only cars that stand in the garage or on the grid are loaded. `dims` are measured
  on the model: body without mirrors, wheels at their nodes, `tyreFront/Rear` about three quarters of the tyre's width, `setback` for a long tail.
- **Parts that move:** `dims.moves` names nodes of the model and what drives them: brake, boost, speed or steering (`Move` in `VehicleConfig.ts`). Each part
  costs a draw call on the finest model only; the coarser ones have them in the body. In the garage they show themselves. Flag F12.
- **Building one:** `blender/vehicles/kit/` makes a shell out of curves and keeps to the seams, the lamps, the floor and the names of parts and materials
  the game expects. `blender/vehicles/<id>/` holds the shape, and `blender/vehicles/check.py` measures the result: triangles of each level, holes, wheels, names.
- **Who drives what:** `carFor` in `src/racing/field.ts` gives every driver a car that suits him, and no two the same while there are enough. Four kinds of
  finest models at most are loaded before the start; the others begin with the middle one and are refined when a race gives time for it.
- **Tune:** starts from the one of the SAO LA. All forces are per unit of mass; `mass` only decides who gives way in a contact.
- **Balance:** `npx tsx tools/balance.ts` drives every car over every road (about a minute) and prints true numbers for the card. `tests/driving/cars.test.ts` holds the
  rules: best laps within a percent of each other on average, every car the quickest somewhere, and cards that tell the truth.
- **Voice:** `voice` names an engine in `src/audio/dsp/engineProfiles.ts`, for the player and for rivals. All voices cost the same.
- **Paint:** `paintId` is worn until the player chooses another one; every car remembers its own (`SaveData.paints`). One with `saola` has to be earned (`paintOpen` in `src/racing/finds.ts`): the garage shows the car in it, but does not choose it. `edge` makes it a pearl. Two-tone parts have the material `paint_dark`.
- **Hat:** `SaveData.hats` holds those that snowmen have lost, `SaveData.hat` the one that is worn, on every car and road (`RaceConfig.hat`). `RoofHat` puts it on `VehicleModel.roof`, in the garage and in a race.
- **Records:** one for each road, mode and car; see "Every car has records of its own" below.

### What hands feel

`Rumble` (`src/core/Rumble.ts`) shakes the gamepad that is played on, or else the phone (`Host.buzz`, `Host.hush`). `touchOf` in `Game.ts` says which event is
which knock; what comes closer, such as the avalanche, is `RaceSession.menace`, 0..1, once a frame. No effect is longer than a third of a second, so a page that is
put away cannot leave a gamepad shaking. `settings.vibration` turns all of it off.

### The best run of the day in the snow

`RaceSession` keeps it as a `GhostRun`. `GhostCar` drives it again and `BestTracks` (`src/effects/snow/`) lays its two grooves at the start of the run. Both
take the same run, so they come and go together; the postcard leaves both out.

### The silver pheasant

`flightOf` (`src/racing/pheasant.ts`) plans its way before the start, from the heaps and the prints of the day: a function from station to lane that no car needs
to brake for. The rules read it (`SnowHunt.chase`), `effects/snow/Pheasant.ts` draws it. A change to that way changes everybody's snow: count `RULES` up and make
the table of hard tasks anew (`tools/snow-hunt.ts hard`).

### The dragon under the snow

`DragonRun` (`src/racing/dragon.ts`) says what it does: two swims beside the road, a leap over Heaven's Gate that is a gate to drive through, the head in the
avalanche, the flight away. Each is a `Course`, a curve that stands still in the world while the body runs along it by metres, so the picture and the rules can
never disagree. At the gate it flies faster or slower to be over the road when the car comes, at any speed from a walk to the fastest car. It reads nothing but
the car: the snow of a day stays as it was, and only its points made `RULES` go up. `SnowHunt.stir` counts them, `effects/snow/DragonShow.ts` draws them with
`Dragon`, whose body is bent along forty points in the vertex shader (three draw calls, 42,000 triangles, one more pass for its shadow). The model is fetched
with the race, for four seconds at most; without it the race is the same, only nobody is seen.

`SaveData.scales` holds the days that brought a scale of ice, seven at most, and `SaveData.wake` whether their cloud follows the car (`RaceConfig.wake`, on
every road and every level of quality). `features/spectacle/DragonCloud.ts` draws it, and with all seven a second `Dragon` of the length of a car.

### Presents buried in the snow

Players leave each other things they have found, with a flag on each. Only where the place keeps them (`Host.gifts`, so far RUN): everywhere else no flag, no
button and no line of text is there. `racing/gifts.ts` holds the rules, `core/GiftPost.ts` asks for the latest sixty before a run needs them and remembers what
was dug out and told (`SaveData.gifts`), `effects/snow/Pennants.ts` draws the flags, `ui/BuryScreen.ts` is the page on which one is buried.

`layGifts` finds room for three at most, clear of everything that lies in the snow of the day. So the snow stays the same for everybody and `RULES` did not go up.
Points for presents (50 for each, 50 for every time an own one was found, 250 at most) come at the finish and only on the snow of today: the link to a friend and
the postcard leave them out, because nobody else has the same flags. Nothing waits for an answer: without one the run is as it was before there were any.

What others send is not trusted: `readGift` drops whatever is not a thing and a place this game knows, and takes signs out of a name that hide or turn it around.

## Car model — `src/vehicle/VehicleModel.ts`

```ts
export class VehicleModel {
  readonly root: Group;
  static load(assets: AssetManager, o: { modelPath: string; paintHex: string; detail: 'player' | 'opponent' | 'showroom'; quality: GraphicsPreset }): Promise<VehicleModel>;
  setPaint(hex: string): void;
  setHeadlights(on: boolean, strength?: number): void;   // strength of the light on the road, 1 in the night
  update(dt: number, t: VehicleTelemetry, cameraPosition: Vector3): void;   // transform, wheels, lean, lights, wing, LOD
  /** World positions of the exhaust tips and rear lights, for effects. */
  getExhausts(out: [Vector3, Vector3]): void;
  getTaillights(out: [Vector3, Vector3]): void;
  dispose(): void;
}
```

## Ghost car of the time trial — `src/racing/Ghost.ts`, `src/vehicle/GhostCar.ts`

```ts
export class GhostRecorder {}        // sample(...) during the run (10 Hz, 20 bytes a pose), encode() -> text for the save
export class RunRecorder {}          // src/features/ghost: the same in about 4 bytes a pose, with steering, brakes, boost and drift
export class GhostRun {}             // decode(text) of either kind, at(time), doings(time), duration
export class GhostCar {}             // the best run as a car of light; fades out within 5 to 16 m of the player
```

`RaceSession` records every time trial, `Game` stores the run next to a new record (`TrackRecord.ghost`).
Every car has records of its own (`SaveData.record(track, mode, car)`; without a car: the best of all). A run is measured against the record
of its car, or while there is none against the best of the others (`reference`); the ghost drives the car it was recorded in.

## Saves — `src/core/SaveData.ts`

One text in localStorage. The game may be open in several tabs: `save()` first takes over what another tab has stored (`adopt()`, which also runs when
the browser reports a change and before a finish is judged) and writes only what was changed in this one. A write that is refused changes nothing
in memory and is tried again with the next save; when all does not fit, the ghosts are left out first (24 of them take about 0.6 of 5 million characters).
`onRefused` tells the player once. `Settings.reducedMotion` is null until the player decides; whatever moves reads `motion.reduced` (`src/ui/motion.ts`),
his choice or else that of the operating system.

## Rules of a race — `src/racing/RaceManager.ts`

- **Drift Challenge:** only road beyond the furthest station so far pays points. A clean slide ends with 1.25 times its points, one that touched a wall
  or was broken off by a reset with 0.6 times.
- **Reset (R):** back on the road 4 m before the last good place, at 6 m/s. Slow on purpose: on no track is it quicker than the brakes.
  Other cars pass through it for 2.2 s, and longer while one of them still stands in the same place.
- **The field:** `RaceConfig.draw` and the track choose the rivals of a quick race, their order on the grid and their mood. `Game` draws a new number
  for every race and keeps it for a restart; without a number a race is always the same, which tests rely on. A season brings its own seed. The
  difficulty has no say in it: the same drivers dare more from level to level (`SKILL` in `OpponentAI.ts`), and nobody's speed is changed in a race.
- **Cars that stand in the road:** rivals choose a side early, keep to it, and never come faster than they can still stop until the way past is clear.
- **After the player's finish** `settle()` drives the rest of the race unseen, in steps of 1/60 s.

## Walls and ramps — `src/vehicle/VehiclePhysics.ts`

- **Touching a wall** costs next to nothing. **Leaning on it** in a bend brakes the car towards 65 % of the speed its tyres could hold there, and a
  **hard hit** takes speed by its closing speed (`collision.crash` in `VehicleConfig.ts`) and the drive for up to half a second. So no road is quicker
  along the walls than with the brakes; `tests/driving/walls.test.ts` drives every car over every road to make sure. A car that has nearly
  stopped may get going at once.
- **A ramp** lifts a car only as fast as it rises in the direction of travel. Its flanks throw nobody higher than the way over the front.

## Added features — `src/features/*`

Each has a switch in `src/features/flags.ts`, and `?f01=0&f03=1` in the address sets it for one visit. With its switch off, a feature is not built and
no rule of it counts; with all of them off, a race ends to the last digit as it did before they existed.

- **Rules** (`RaceRules.ts`) run in the fixed step, after the cars have moved and hit each other, for the player and the rivals alike, and only in races
  against others: a time trial, a drift, a snow or a free drive stays as it was, and with it every record and ghost. They reach the car through three
  numbers of `VehiclePhysics` that are 0 otherwise: `wind` (share of the drag added or taken off), `worn` (share of the grip that is gone) and
  `pull` (steering). They must come to the same result at 1/60 s as at 1/120 s, because of `settle()`. A rule that throws is dropped for the race.
- **What is seen** (`SessionFeatures.ts`) is built once with the track, gets `start` for every race and `update` for every frame, allocates nothing there,
  and is disposed of with the track. One that throws is taken out, and the game goes on.
- **Slipstream:** up to 17 % less drag right behind another car, fading out at 26 m between the bumpers, and up to 14 energy for the boost, a store that refills slowly.
- **Tires and damage:** a tire that slides or brakes for long gets hot (above 0.55 it loses up to 8 % of its grip, cool again within seconds) and wears
  (up to 3.5 % by the end). A hard hit costs up to 8 % more drag until the finish, and one against a wall pulls the steering for some seconds.
- **Rivals** (`rivals/Temper.ts`): with somebody close behind for some seconds a driver now and then brakes too late for a bend and runs wide, one to four
  times a race in the whole field, the aggressive ones most often. Drivers who attack brake later where they can pass. Both only change how much of the
  tires is used, and the balance of the levels stayed where it was. `rivals/Band.ts` is a rubber band for quick races. It breaks the rule above that nobody's
  speed is changed in a race, so its switch is off.
- **Service** (`service/Service.ts`): between two races of a season the crew has time for two of three jobs (tires, body, boost charge). `Championship` keeps
  the state of all cars with each race, so a race that is driven again starts with the same car. Nothing makes a car better than new: records stay comparable.
- **Time trial** (`ghost/`): runs are packed with an arithmetic coder into a seventh of the room, and the ghost shows its brakes and its boost. Old
  recordings are still read. The gap to the best run stands in the corner all the time, compared at the same place of the road.
- **Car setup** (`setup/`): four dials of five places for each car, rims and a livery, stored under `vetnang.setup.v1`. `tuned(spec, setup)` makes a copy of
  the car with other numbers, and is the very same object while every dial stands in the middle. A dial at its end moves a lap by less than a hundredth, less
  than the choice of the car, so records keep one table. The field of rivals is drawn by the car as it left the works. On the snow, which is the same for
  everybody, only the looks count. The livery is drawn by the paint, and by the parts where they are painted, from where a point lies on the car, and rims
  are a row in the table of the parts: neither needs a picture or a draw call, and choosing another compiles nothing.
- **Weather that changes** (`dynamic-weather/`): two more weathers with ids of their own, `coming-rain` and `nightfall`, each made of two of the common
  ones (`changes.ts`). A `Forecast` knows only the race clock and the draw of the race, so everybody drives in the same rain and a restart begins under the
  first sky. The world is loaded with both: `WeatherSystem.follow(forecast)` blends their numbers in place, the dome holds two skies, and `EnvironmentMix`
  mixes the pictures of what is mirrored, one side of the cube a frame. Sun direction, clouds, banks, shade and the number of lights are those of the first
  weather from start to end, because they are part of every shader: nothing is compiled in a race. `RoadWeather` makes the road wet for all cars alike,
  and rivals slow down for it as much as it costs.
- **Driving data** (`telemetry/`): pedals, wheel, revs and forces in the lower left corner, fed with `RaceManager.dash` instead of the snapshot, and the time
  of every stretch between two checkpoints. All that moves is a transform out of a table. Off until the player wants it (T or the settings), and never
  shown while the touch buttons are there.
- **Replay** (`replay/`): `Recording` keeps thirty pictures a second of all cars, about a megabyte for each car and at most the last four minutes, in
  arrays that are taken once for a track and written over by the next race. `PoseCodec` packs one car into 134 bytes; between two pictures the way
  is bent by their velocities, which stays within three centimeters of what was driven. In the stage `replay` the physics rests, and `Replay` writes the
  recorded state into the same telemetry that picture and sound read in a race, so models, smoke, tracks and engines need nothing of their own. What
  happened goes straight to them and never over the `EventBus`, where it would count again. `findPost` looks for a place beside the road that sees the car
  for the longest stretch: the line of sight has to stay over the road, where no rock stands. Such a camera is on the road like any other, so the tables
  of `ChunkManager` hold for it. No replay of the snow, whose heaps no recording of cars brings back, nor of a free drive, which has no end.
- **Feedback** (`feedback/`): `CarFeel` adds road, tyres, gears and boost to `src/core/Rumble.ts`, for gamepads only. That one is the single way to the
  hands: `knock` for what everybody feels, a phone as well, `strike` for a blow with motors, `update` for what lasts, eleven times a second at most.
  `RoadFeel` gives the view a twitch where a wheel hits an edge. `BackfireFlames` borrows the flames of the boost for a gear change and for the gas
  let go, in `SessionFeature.light`, which runs just before the effects are drawn.
- **Racing line:** the same `RacingLine` the rivals drive by, for the car of the player and the weather of the day, painted on the road ahead. Off until
  the player wants it (L, up on the D-pad, or the settings).
- **Lacquer** (`surface/`, F11): cars mirror the wall, the rail and the road they pass, out of a table of both roadsides that is built once (`Roadsides`), and
  `CarSkin` keeps what each of them has picked up: drops, dust, the heat of its brake discs. Only for the eye.
- **Great moments** (`spectacle/`, F13, F14, F16 to F20): each is a `SessionFeature`, is fed from the events of the race, and draws with the layers of
  `EffectsSystem.shared`. None is built on Low. What only the picture knows and the ears should hear goes out as the event `moment`.
  - *Clouds to tear:* `gates.ts` lists one or two clouds for every road, where it is straight after them and no jump lands; `tests/features/spectacle.test.ts`
    holds that. They are mist banks with billows in the same formula as the air (`airEgg` in `shaders/air.ts`), so every material, sprite and the sky agree
    about them. A car subtracts an egg of its own from them, its tunnel; two cars at a time can. A road without other mist gets by with one bank in the small
    array of the air, and only clouds within 420 m are asked for.
  - *Third level, beams, vapor:* `ShellSystem` draws hollow cones, all in one call and never more than 22. Beams need something in the air to fall on.
  - *Sparks, paper, gust:* the glints, the pool of `DebrisSystem`, and the streaks of `SpeedEffects` with a side.
  Cost on High (1600x900): 0.1 to 0.2 ms, and up to 0.6 ms for the second in which a cloud fills the picture.

## Pages and the Back button — `src/core/Game.ts`, `src/core/BackButton.ts`

The browser's Back does what Escape does: a page back, pause, go on. `BackButton` keeps as many entries in the browser's history as there are steps to go
back, and leaves the game from the main menu. A race pauses when the tab is hidden, the window loses the keyboard, the phone is held upright, the window
becomes too slim or the gamepad in use disappears, which a message then says. Loading can be left at any time: that raises `ticket`, the old load stops before its next part (never inside one, whose half-made
textures nobody could give back), and the next load waits for it.

## Sky, air, water, image — `src/config/WeatherPresets.ts`, `src/world/{atmosphere,SkyDome,WeatherSystem,WaterSystem}.ts`, `src/effects/PostProcessing.ts`

```ts
export const WEATHERS: readonly WeatherPreset[];           // id (names are in src/i18n), sun, sky, air, wetness, rain, exposure, grade
export function weatherOf(id: string, plan?: WeatherPlan): WeatherPreset;    // the common weather with the changes of a place
export function soakOf(id: string, plan?: WeatherPlan): number;                // how wet the road is against the track's own description (1 = default morning); scales grip
// atmosphere.ts — replaces three's fog chunks once, before any material compiles, so EVERY material gets the same aerial perspective
export function installAtmosphere(): void;
export class WeatherSystem {
  constructor(renderer: WebGLRenderer, scene: Scene, quality: GraphicsPreset, plan?: WeatherPlan, trackId?: string);   // the id brings the clouds across that road
  readonly sun: DirectionalLight; readonly sunDirection: Vector3;      // towards the sun
  readonly preset: WeatherPreset; readonly wetness: number; readonly rain: number;
  load(presetId: string): Promise<void>;                               // sky, environment map, lights, air
  settle(terrain, path: RoadPath): Promise<void>;                      // after terrain.prepare(), before the first picture: shade of the land, mist banks, wetness by station
  update(dt: number, camera: PerspectiveCamera, focus: Vector3, localMist: number, s?: number): void;   // shadow frustum follows `focus`
  readonly exposure: number; headlightsAt(s: number): number;           // with `along` they change on the way
  dispose(): void;
}
export class WaterSystem implements WorldSystem {}                     // reads the sea bed through ctx.terrain
export class PostProcessing {
  constructor(renderer: WebGLRenderer, quality: GraphicsPreset);
  setSize(width: number, height: number): void; // pixels of the picture; the canvas may have more
  setGrade(preset: WeatherPreset): void;
  render(scene: Scene, camera: PerspectiveCamera, dt: number, fx: { speed: number; boost: number; focus: Vector2; reducedMotion: boolean }): void;
  takeOver(before?: PostProcessing): void;      // from now on the pictures come from here, with the look of `before`
  ready(work: () => void): void;                // compile or draw something as this one would, while another one makes the pictures
  dispose(): void;
}
```

## Effects — `src/effects/{EffectsSystem,ParticleSystem,SkidMarks,SpeedEffects}.ts`

```ts
export interface EffectsFrame { camera: PerspectiveCamera; vehicles: readonly VehicleTelemetry[]; player: VehicleTelemetry;
  exhausts: ReadonlyMap<VehicleId, readonly [Vector3, Vector3]>; taillights: ReadonlyMap<VehicleId, readonly [Vector3, Vector3]>;
  sunDirection: Vector3; rain: number; canopy: number; reducedMotion: boolean }
export class EffectsSystem {
  constructor(o: { scene: Scene; path: RoadPath; quality: GraphicsPreset });
  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void;
  update(dt: number, frame: EffectsFrame): void;
  reset(): void;                                           // race restart
  dispose(): void;
}
```

## Audio — `src/audio/{AudioManager,EngineAudio}.ts`

```ts
export interface AudioFrame { camera: PerspectiveCamera; player: VehicleTelemetry; opponents: readonly VehicleTelemetry[];
  ocean: number; forest: number; rain: number; tunnel: number; /** nearest reflecting wall 0..1, and its side */ wall: number; wallSide?: number;
  /** what only this place sounds like, from Soundscape */ place?: PlaceControls; stacked?: boolean; train: Vector3 | null; paused: boolean }
export class AudioManager {
  constructor(options?: { light?: () => boolean });        // asked when the sound starts: 32 kHz instead of the rate of the device (Low)
  unlock(): Promise<void>;                                 // call from a user gesture; safe to call again
  setVolumes(v: Settings['volume']): void;
  startRace(opponents: number, engine?: EngineKind): void; stopRace(): void;
  update(dt: number, frame: AudioFrame): void;
  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void;
  ui(kind: 'move' | 'select' | 'back' | 'start'): void;
  menuAmbience(on: boolean): void;
  dispose(): void;
}
```

`src/audio/Soundscape.ts` turns the `SoundPlan` of a track, its zones and its streams into the values of a frame.

What may go wrong, and what happens then (`tests/audio/faults.test.ts`, live in `tools/audio-live.mjs`):

- A synth throws, or puts out something that is not a number: `SynthNode` builds a new one with the same values and connections, at once the first two times, then after 1 s and every 4 s. Connect with `synth.connect(target, output)`, never to the node inside, which changes.
- The limiter throws: a new one, after the third failure the compressor of the browser for the rest of the session. The compressor also does the work until the synths are loaded.
- The script of the synths does not arrive: four attempts in 13 s, four more with every race. It joins the race that is on. Until then the short sounds play.
- The worker of the short sounds is silent for 10 s: the page computes them.
- The clock of the context stands while the page is in view (a call, a change of the loudspeaker): `update()` asks once a second to go on.

## World of a track — `src/tracks/world.ts`, `src/world/{EnvironmentManager,types}.ts`

```ts
export const hasWorld: (id: string) => boolean;            // src/tracks/worlds.ts: every src/tracks/<id>/world.ts is found by its name
export function loadWorld(id: string): Promise<TrackWorld>;
export interface WorldSystem { load(ctx: WorldContext, onProgress?): Promise<void>; update(dt: number, view: WorldView): void; dispose(): void }
```

Every system reads its plan from `ctx.world.<part>`: `terrain`, `weather`, `water`, `streams`, `flora`, `rocks`, `road`, `landmarks`, `sound`.
`EnvironmentManager` loads them in the order weather, terrain, road, water, streams, rocks, landmarks, plants, extras. A system is on its list before its `load` begins: `dispose` may meet one that is half loaded.

## Championship — `src/racing/Championship.ts`, `src/config/Rivals.ts`

The rules stand at the top of `Championship.ts`. A new track or car needs nothing here: `seasonRoute` takes every track that is
`available` (Hải Vân first, Mã Pì Lèng last, the others by difficulty), `assignCars` spreads the cars over the rivals by their figures.

```ts
export class Championship {
  readonly route: readonly TrackCard[]; readonly offered: boolean;            // offered from three tracks on
  readonly season: Season | null; readonly next: TrackCard | null; readonly latest: SeasonRace | null;   // latest: may be driven again
  readonly missing: string[];                                                 // closed passes a saved season waits for; `season` is null meanwhile
  begin(difficulty: Difficulty): void; accept(): void; giveUp(): void;
  entry(next?: boolean): { trackId: string; entry: SeasonEntry } | null;      // goes into RaceConfig.season, RaceManager builds the grid from it;
                                                                              // while `latest` is open that race, with `next` the one after it.
                                                                              // Game calls accept() when that one is on the grid, not before
  submit(results: RaceResults): void;                                         // saves
  table(races?: number): SeasonRow[]; finish(): SeasonEnd | null;             // `last` keeps the end of the season for the ceremony
}
```

## Interface — `src/ui/*`

```ts
export interface UIActions {
  startRace(config: RaceConfig): void; startSeasonRace(next?: boolean): void; resume(): void; restart(): void; quitToMenu(): void; pause(): void;
  pageOpened(): void;                                         // one more page to go back from
  previewVehicle(vehicleId: string, paintId: string): void;   // the 3D garage behind the menu shows this car
  showWinner(vehicleId: string, paintHex: string): void;      // any car in any colour, for the ceremony
  setGarage(pose: 'menu' | 'cars' | 'tune' | 'garage' | 'podium'): void;   // where the garage camera stands; 'podium' brings the trophy
  applySettings(settings: Settings): void;
  photoMode(on: boolean): void; capturePhoto(): void;
  hasReplay(): boolean; openReplay(): ReplayControls | null; closeReplay(): void;   // from the results
  uiSound(kind: 'move' | 'select' | 'back' | 'start'): void;
}
export class UIManager {
  constructor(root: HTMLElement, o: { catalog: GameCatalog; actions: UIActions; settings: Settings; selection: RaceConfig;
              championship: Championship; records: (trackId: string, mode: GameMode, vehicleId?: string) => TrackRecord | null });
  showMenu(): void;                                        // main menu over the live 3D garage
  showLoading(track: TrackCard): void; setLoading(fraction: number, label: string): void; hideLoading(): void;
  showRaceIntro(track: TrackCard, config: RaceConfig): void;   // lower-third during the cinematic
  showHUD(): void; hideHUD(): void;
  setMinimap(road: MapRoad): void;                         // world x, z along the centreline, and whether legs are stacked
  updateHUD(snapshot: RaceSnapshot, dt: number, dash?: Dash): void;   // every frame; must not allocate or touch layout needlessly
  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void;
  showPause(): void; hidePause(): void;
  readonly depth: number; goBack(): boolean;               // pages below the open one; the same as Escape, false on the main menu
  say(text: string, action?: { label: string; go(): void }): void;   // one sentence for some seconds, if need be with a button
  offerQuality(level: QualityLevel): void;                 // while driving: the picture stutters, a button switches to this level
  showResults(results: RaceResults): void;
  /** Touch controls write here; InputManager merges it with keys and gamepad. */
  readonly touchInput: RawInput & { active: boolean };
  dispose(): void;
}
```

- **Too narrow:** an upright touch device, or an upright window of at most 800 px, shows a notice instead of the pages. Only `UIManager.narrow` decides
  that; the style sheet reads `data-turn`.
- **Season under way:** the main menu then has the line "Continue season" below "Race now".
- **First races:** the row of keys stays until the car is under way (`UIManager.showCoach`). `DriftLesson` says how to drift before each good bend, on touch
  with the button lit, until one drift has succeeded; at most 4 times in a race and 12 times in all. It keeps its count in `vetnang.drift.v1`.
  In the snow `SnowLesson` speaks first, each thing once, and only when all of it was read the drift follows, once in a run (`toTeach`).
  The loading screen shows the two general tips on drift and boost first (`drivingTip` in `text.ts`).
- **Pictures of the places:** `Still` shows `src/ui/stills/<id>.webp` behind the track list and the loading screen. A weather that
  turns the road into another place has its own, `<id>-<weather>.webp`: `stillOf` prefers it. The loading screen shows the one of the race, the card of the snow in the main menu the one of today.
- **First visit:** what "Race now" starts before anybody has chosen is `Host.first`: a quick race on the web, the snow of the day on RUN.
- **Results:** car and landscape stay visible in the middle, the table has a dark plate of its own. "Next" names the track it leads to and follows the order
  of `TRACKS`. The time in the air is listed only if there was any. On phones the medal still to be won stands beside the one that was won.
- **Photo mode** (`src/camera/PhotoCamera.ts`): everything on every device. Turn: drag, arrow keys, left stick. Closer: wheel, two fingers, Z and X, triggers.
  Shift: two fingers, W A S D, right stick. Lens (keys and gamepad only): Q and E, shoulder buttons. Escape, B, F, P and Start go back to the pause page.
- **Times:** two times are equal when they read the same, in whole milliseconds (`SaveData`, `ResultsScreen`). Numbers with thousands go through
  `formatInt`, or in the race display through `Digits` with `setSign`.
- **Names** of places, cars and drivers are Vietnamese in both languages: `named()` in `dom.ts` marks them for screen readers.
- **Race display:** the large figures at least 3 : 1 against the ground and 5.4 : 1 against the dark edge of the letters, measured over the brightest spots of all six places. The number of cars and the kilometres live by their edge (4.9 and 4.0 : 1 at worst). The shades of the corners stay small and fade smoothly, so that a clear sky stays clean.
