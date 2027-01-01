import { t } from '../i18n';
import { PerspectiveCamera, Scene, Vector2, Vector3 } from 'three';
import { CHASE, ChaseCamera } from '../camera/ChaseCamera';
import { CinematicCamera } from '../camera/CinematicCamera';
import { PhotoCamera } from '../camera/PhotoCamera';
import { smoothstep } from '../camera/springs';
import type { AudioFrame } from '../audio/AudioManager';
import { Soundscape } from '../audio/Soundscape';
import { soakOf } from '../config/WeatherPresets';
import type { AssetManager } from '../core/AssetManager';
import type { EventBus } from '../core/EventBus';
import { GameLoop } from '../core/GameLoop';
import type { TrackWorld } from '../tracks/world';
import type { Renderer } from '../core/Renderer';
import { showUnseen } from '../core/unseen';
import type { DayRun, GameEventMap, GameEventName, HuntResults, Postcard, RaceConfig, RawInput, Settings, TrackRecord, VehicleId, VehicleTelemetry } from '../core/types';
import { EffectsSystem, type EffectsFrame } from '../effects/EffectsSystem';
import { SkyClock } from '../features/dynamic-weather/SkyClock';
import { FEATURE_FLAGS } from '../features/flags';
import type { RunRecorder } from '../features/ghost/RunRecorder';
import { Recording } from '../features/replay/Recording';
import { Replay, type ReplayControls } from '../features/replay/Replay';
import { ReplayDirector } from '../features/replay/ReplayDirector';
import { CarSkin } from '../features/surface/CarSkin';
import { Roadsides } from '../features/surface/Roadsides';
import { SessionFeatures } from '../features/SessionFeatures';
import { NEUTRAL } from '../features/setup/setup';
import { Dragon } from '../effects/snow/Dragon';
import { RoofHat } from '../effects/snow/RoofHat';
import { SnowScene } from '../effects/snow/SnowScene';
import { mirrorBox } from '../ui/mirrorBox';
import { motion } from '../ui/motion';
import { GhostCar } from '../vehicle/GhostCar';
import { VehicleModel } from '../vehicle/VehicleModel';
import { EnvironmentManager } from '../world/EnvironmentManager';
import type { RoadPath } from '../world/RoadPath';
import { GhostRecorder, GhostRun } from './Ghost';
import { Photographer } from './Photographer';
import { RaceManager } from './RaceManager';

export { bakeFxAhead } from '../effects/fx-atlas';

type Pair = [Vector3, Vector3];
/** What falls on the car that is being looked at. */
const overhead = { rain: 0, canopy: 0 };
/** So many kinds of cars, the player's and those that stand nearest, are waited for in full. */
const FINE_KINDS = 4;
/** Seconds the others get for their finest models before the race goes on without them. */
const FINE_PATIENCE = 1.5;
/** Size of the dragon that flies round the car of somebody who has all its scales. */
const YOUNG = 0.115;
/** And for the dragon under the snow. */
const DRAGON_PATIENCE = 4;
interface Body {
  key: string;
  model: VehicleModel;
  /** Dust, water, glowing discs, and what it passes. */
  skin: CarSkin;
}

/** How much of the loading bar the world takes. */
const WORLD_SHARE = 0.84;

/**
 * One loaded track with everything that moves on it. The world, the cars' models and the shaders stay in memory
 * between races, so a restart takes no loading at all.
 */
export class RaceSession {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(CHASE.fovCruise, 16 / 9, 0.35, 32000);
  readonly environment: EnvironmentManager;
  readonly chase: ChaseCamera;
  readonly cinematic: CinematicCamera;
  race!: RaceManager;
  photo: PhotoCamera | null = null;

  private readonly effects: EffectsSystem;
  /** What src/features adds to the picture. */
  private readonly features: SessionFeatures;
  /** The whole race with all its cars, to be seen again after the finish, and what shows it while that goes on. */
  private readonly recording = FEATURE_FLAGS.F09B_REPLAY ? new Recording() : null;
  private replay: Replay | null = null;
  /** Null while the weather stays as it is. */
  private sky: SkyClock | null = null;
  private readonly bodies = new Map<VehicleId, Body>();
  /** What the cars mirror beside the road. */
  private readonly roadsides: Roadsides;
  private readonly exhausts = new Map<VehicleId, Pair>();
  private readonly taillights = new Map<VehicleId, Pair>();
  /** Time trial and the snow of a day: the best run drives along, and this run is written down. */
  private ghost: GhostCar | null = null;
  private recorder: Pick<RunRecorder, 'sample' | 'encode'> | null = null;
  /** Snow mode only: heaps, avalanche and saola. */
  private snow: SnowScene | null = null;
  /** Its model, asked for as soon as snow lies on the road. */
  private dragon: Promise<Dragon | null> | null = null;
  /** What the player has chosen in the garage for the roof. */
  private hat: RoofHat | null = null;
  /** Snow mode only: takes the picture for the postcard, with a camera of its own. */
  private photographer: Photographer | null = null;
  private subject: ReturnType<Photographer['due']> = null;
  private readonly lens = new PerspectiveCamera(46, 16 / 9, 0.35, 32000);
  /** 0..1 how much of the rear-view mirror is there, and pictures since it was last drawn anew. */
  private glass = 0;
  private glassAge = 0;
  private vehicles: VehicleTelemetry[] = [];
  private opponents: VehicleTelemetry[] = [];
  /** Settles when the world stands; null as long as nobody has asked for it. */
  private standing: Promise<void> | null = null;
  private readonly fx = { speed: 0, boost: 0, focus: new Vector2(0.5, 0.5), reducedMotion: false };
  private readonly effectsFrame: EffectsFrame;
  private readonly audioFrame: AudioFrame;
  private readonly soundscape: Soundscape;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly renderer: Renderer,
    private readonly assets: AssetManager,
    private readonly events: EventBus,
    private settings: Settings,
    readonly path: RoadPath,
    readonly world: TrackWorld,
    readonly weatherId: string,
  ) {
    const { gl, quality } = renderer;
    this.roadsides = new Roadsides(path, world.road);
    this.environment = new EnvironmentManager(gl, this.scene, path, world, assets, quality);
    this.chase = new ChaseCamera(this.camera, path, settings);
    this.cinematic = new CinematicCamera(this.camera, path);
    this.effects = new EffectsSystem({ scene: this.scene, path, quality, wind: world.wind });
    this.scene.add(this.camera);
    this.features = new SessionFeatures({ scene: this.scene, camera: this.camera, path, effects: this.effects, chase: this.chase, quality, events, youngDragon: () => Dragon.load(this.assets, YOUNG), beams: (s) => this.environment.weather.beamsAt(s) }, settings);
    this.effectsFrame = {
      camera: this.camera, vehicles: this.vehicles, player: null as unknown as VehicleTelemetry, exhausts: this.exhausts,
      taillights: this.taillights, sunDirection: this.environment.weather.sunDirection, rain: 0, snow: 0, gale: 0, canopy: 0, reducedMotion: false, mirror: null,
    };
    this.audioFrame = {
      camera: this.camera, player: null as unknown as VehicleTelemetry, opponents: this.opponents, ocean: 0, forest: 0, rain: 0, tunnel: 0,
      wall: 0, train: null, paused: false, stacked: world.legs !== 'apart',
    };
    this.soundscape = new Soundscape(path, world.sound);
    this.offs.push(renderer.onResize(() => {
      this.camera.aspect = renderer.aspect;
      this.camera.updateProjectionMatrix();
    }));
  }

  /**
   * The world without any car, by far the longest part of `load`, which takes up what this has begun. Rejects at the next
   * good moment once `left` says that nobody waits any more; the session can then be disposed.
   */
  build(onProgress: (fraction: number, label: string) => void, left: () => boolean): Promise<void> {
    return (this.standing ??= this.environment.load(this.weatherId, (f, label) => onProgress(f * WORLD_SHARE, label), left)
      .then(() => this.soundscape.addWater(this.environment.streams.sounds)));
  }

  /** Builds the world, then the grid for `config`, then draws the whole route once so that nothing stalls while racing. Rejects as `build` does. */
  async load(config: RaceConfig, best: TrackRecord | null, rival: DayRun | null, onProgress: (fraction: number, label: string) => void, left: () => boolean): Promise<void> {
    if (config.mode === 'snow') this.dragon ??= Dragon.load(this.assets);
    await this.build(onProgress, left);
    if (left()) throw new Error('left');
    onProgress(WORLD_SHARE, t.loading.grid);
    await this.newRace(config, best, rival);
    await this.warmUp((f) => onProgress(0.9 + f * 0.1, t.loading.warmUp), left);
  }

  /** Puts a fresh field of cars on the grid. Models are reused where the car is the same. */
  /** `rival`: the best run on the snow of the day. */
  async newRace(config: RaceConfig, best: TrackRecord | null, rival: DayRun | null = null): Promise<void> {
    this.race?.dispose();
    this.closePhoto();
    this.replay = null;
    this.effects.reset();
    const soak = soakOf(config.weatherId, this.world.weather);
    this.sky = SkyClock.of(config);
    this.race = new RaceManager(this.path, this.events, config, this.settings, best, soak);
    const { entries } = this.race;
    const wanted = new Set(entries.map((e) => e.vehicle.id));
    for (const [id, body] of this.bodies) {
      if (wanted.has(id)) continue;
      body.model.root.removeFromParent();
      body.model.dispose();
      this.bodies.delete(id);
      this.exhausts.delete(id);
      this.taillights.delete(id);
    }
    // The player starts at the back. Kinds of cars that stand far ahead come without their finest model at first.
    const near = new Set([...entries].reverse().map((e) => e.vehicle.spec.modelPath).filter((path, i, all) => all.indexOf(path) === i).slice(0, FINE_KINDS));
    await Promise.all(
      entries.map(async ({ vehicle, paintHex }) => {
        const detail = vehicle.isPlayer ? 'player' : 'opponent';
        const key = `${vehicle.spec.modelPath}|${detail}`;
        let body = this.bodies.get(vehicle.id);
        if (body && body.key !== key) {
          body.model.root.removeFromParent();
          body.model.dispose();
          body = undefined;
        }
        if (!body) {
          const model = await VehicleModel.load(this.assets, {
            modelPath: vehicle.spec.modelPath, paintHex, detail, quality: this.renderer.quality, snowed: vehicle.isPlayer && this.path.snowy, outside: true, plain: !near.has(vehicle.spec.modelPath),
          });
          body = { key, model, skin: new CarSkin(model, this.roadsides) };
          this.bodies.set(vehicle.id, body);
          this.scene.add(model.root);
        } else {
          body.model.setPaint(paintHex);
          body.skin.reset();
        }
        if (vehicle.isPlayer) body.model.setLooks(config.setup ?? NEUTRAL);
        const { headlights } = this.environment.weather.preset;
        body.model.setHeadlights(headlights > 0, headlights);
        this.exhausts.set(vehicle.id, [new Vector3(), new Vector3()]);
        this.taillights.set(vehicle.id, [new Vector3(), new Vector3()]);
      }),
    );
    // From the second race on they are there at once. On a slow connection nobody waits for them: they come when they come.
    const finer = Promise.all([...this.bodies.values()].map(({ model }) => model.refine(this.assets)));
    await Promise.race([finer, new Promise((resolve) => setTimeout(resolve, FINE_PATIENCE * 1000))]);
    const daily = config.mode === 'snow' && config.daily !== undefined;
    const run = await this.prepareGhost(config.mode === 'timeTrial' || daily, daily ? rival : best);
    if (this.race.hunt) this.race.hunt.rival = config.duel ? config.duel.marks : rival?.marks ?? null;
    if (this.race.hunt && !this.snow) {
      const { level, post } = this.renderer.quality;
      // Nobody waits long for it: without the model the run is the same, only that there is nothing to see of it.
      const dragon = await Promise.race([(this.dragon ??= Dragon.load(this.assets)), new Promise<null>((resolve) => setTimeout(resolve, DRAGON_PATIENCE * 1000, null))]);
      this.snow = new SnowScene(this.scene, this.path, this.effects.shared, { heaps: level === 'low' ? 1 : 2, mirror: post }, (x, z) => this.environment.groundAt(x, z), dragon);
    }
    this.dress();
    this.features.start(this.race, soak, run);
    this.photographer = this.race.hunt && new Photographer(this.race.hunt, this.path);
    this.subject = null;
    this.glass = 0;
    this.vehicles.length = 0;
    this.opponents.length = 0;
    for (const { vehicle } of entries) {
      this.vehicles.push(vehicle.telemetry);
      if (!vehicle.isPlayer) this.opponents.push(vehicle.telemetry);
    }
    // The snow hides and shows things that no recording of cars brings back, and a free drive has no end.
    this.recording?.start(this.race.hunt || config.mode === 'free' ? 0 : entries.length);
    const player = this.race.player.telemetry;
    this.effectsFrame.player = player;
    this.audioFrame.player = player;
    this.cinematic.skip();
    this.chase.snap();
    this.race.frame(1);
  }

  private async warmUp(onProgress: (fraction: number) => void, left: () => boolean): Promise<void> {
    // Whatever a stretch has of its own (plants, buildings, water) stands somewhere in its zone.
    const { length, zones } = this.path.def;
    const stations = [0, ...zones.map(({ from, to }) => (Math.max(0, from) + Math.min(length, to)) / 2), length];
    // Another look into the widest gaps where a road has few zones.
    while (stations.length < 10) {
      const gaps = stations.slice(1).map((s, i) => s - stations[i]);
      const i = gaps.indexOf(Math.max(...gaps));
      stations.splice(i + 1, 0, stations[i] + gaps[i] / 2);
    }
    const eye = this.camera.position;
    const spot = new Vector3();
    const emptied = this.effects.showAll();
    for (let i = 0; i < stations.length; i++) {
      // The menu is on the screen by then.
      if (left()) throw new Error('left');
      const s = stations[i];
      this.path.toWorld(s, 0, spot);
      const heading = this.path.lookup(this.path.heading, s);
      eye.set(spot.x + Math.sin(heading) * 6, spot.y + 2.3, spot.z + Math.cos(heading) * 6);
      this.camera.lookAt(spot.x, spot.y + 1.2, spot.z);
      this.camera.updateMatrixWorld();
      this.environment.update(0, this.camera, { position: spot, s, speed: 0, free: false, pixels: this.renderer.picture.y });
      if (i === 0) {
        this.snow?.showAll(this.path.snowy ? spot.setY(spot.y + 0.4) : spot);
        await this.renderer.prepare(this.scene, this.camera);
        if (left()) throw new Error('left');
      }
      this.renderer.beginFrame();
      this.renderer.render(this.scene, this.camera, 1 / 60, this.fx);
      // The mirror would be drawn for the first time just as the avalanche breaks loose.
      if (i === 0 && this.snow) this.renderer.mirror(this.scene, this.camera, mirrorBox(this.renderer.width, this.renderer.height), 1, true);
        // And the first picture for the postcard would be a wait.
        if (i === 0 && this.snow) void this.renderer.photograph(this.scene, this.lens).catch(() => undefined);
      this.renderer.endFrame(1, false);
      onProgress((i + 1) / stations.length);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    // A fall behind the trees, the blur of a fast wheel: no station has shown them.
    const { gl } = this.renderer;
    const back = showUnseen(this.scene, (m) => (gl.properties.get(m) as { __version?: number }).__version !== undefined);
    this.renderer.beginFrame();
    this.renderer.render(this.scene, this.camera, 1 / 60, this.fx);
    this.renderer.endFrame(1, false);
    back();
    emptied();
    this.environment.landmarks.reset?.();
    this.dress();
    this.chase.snap();
  }

  /** The snow of a new run, and the player's own hat back on the roof. */
  private dress(): void {
    const { model } = this.bodies.get(this.race.player.id)!;
    this.snow?.start(this.race.hunt, model, this.ghost?.run);
    const { hat } = this.race.config;
    if (hat) {
      this.hat ??= new RoofHat();
      this.hat.dress(hat);
      this.hat.sit(model.roof, false);
    } else this.hat?.mesh.removeFromParent();
  }

  setSettings(settings: Settings): void {
    this.settings = settings;
    this.chase.setSettings(settings);
    this.features.setSettings(settings);
    this.race?.setSettings(settings);
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (this.race && !this.replay) this.recording?.note(this.race.time, name, payload);
    this.effects.onEvent(name, payload);
    this.features.onEvent(name, payload);
    if (this.race) this.snow?.onEvent(name, payload, this.race.player.telemetry);
    this.photographer?.onEvent(name, payload);
    if (name === 'snow:pile' && (payload as GameEventMap['snow:pile']).kind === 'rock') this.chase.hit(9);
    else if (name === 'snow:avalanche') {
      const { phase } = payload as GameEventMap['snow:avalanche'];
      if (phase === 'buried') this.chase.hit(14);
      // The wind of it pushes the car out of the picture's middle and lets go.
      else if (phase !== 'start') this.chase.kick(phase === 'close' ? 2.6 : 1.6);
    }
    else if (name === 'snow:dragon') {
      const { phase } = payload as GameEventMap['snow:dragon'];
      const blow = { swims: 2, leaps: 5, gate: 7, missed: 0, leaves: 8, scale: 2 }[phase];
      if (blow) this.chase.hit(blow);
    } else if (name === 'snow:man' && (payload as GameEventMap['snow:man']).phase === 'hit') this.chase.hit(6);
    else if (name === 'snow:dig') this.chase.hit((payload as GameEventMap['snow:dig']).phase === 'free' ? 5 : 2.5);
    else if (name === 'snow:omen' && (payload as GameEventMap['snow:omen']).phase === 'crack') this.chase.hit(5);
    const me = this.race?.player.id;
    if (!('vehicle' in payload) || payload.vehicle !== me) return;
    const { chase } = this;
    if (name === 'land') chase.land((payload as GameEventMap['land']).impact);
    else if (name === 'collision') chase.hit((payload as GameEventMap['collision']).impact);
    else if (name === 'boost:start') chase.kick(0.6);
    else if (name === 'boost:level') chase.kick(1);
    else if (name === 'respawn') chase.snap();
  }

  fixed(dt: number, raw: RawInput): void {
    const { race, recorder } = this;
    race.fixed(dt, raw);
    this.recording?.sample(race.time, this.vehicles);
    if (!recorder || race.time < 0) return;
    const { telemetry } = race.player;
    recorder.sample(race.time, telemetry.position, telemetry.quaternion, telemetry);
  }

  /** The run just driven, for the record. Null where nobody drives against it. */
  recordedRun(): string | null {
    return this.recorder?.encode() ?? null;
  }

  /** What is left of the race goes by unseen: the recording ends here. */
  settle(): void {
    this.recording?.close();
    this.race.settle();
  }

  /** Whether the race just driven can be seen again. */
  get replayable(): boolean {
    return this.recording?.ready ?? false;
  }

  /** The race once more. Until closeReplay() the cars show what they did then. `hear` gets what happens, for the ears. */
  openReplay(hear: <K extends GameEventName>(name: K, payload: GameEventMap[K]) => void): ReplayControls | null {
    if (!this.replayable) return null;
    this.cinematic.skip();
    this.effects.reset();
    if (this.ghost) this.ghost.root.visible = false;
    this.replay = new Replay(this.recording!, this.vehicles, this.race.player.telemetry, new ReplayDirector(this.camera, this.path, this.chase), {
      happen: (name, payload) => {
        this.onEvent(name, payload);
        hear(name, payload);
      },
      leap: () => {
        this.effects.reset();
        this.sky?.leap();
      },
    });
    return this.replay;
  }

  closeReplay(): void {
    if (!this.replay) return;
    this.replay = null;
    this.effects.reset();
    this.sky?.leap();
    this.race.frame(1);
    this.chase.snap();
    this.cinematic.playOrbit();
  }

  private async prepareGhost(solo: boolean, best: { ghost?: string; vehicleId: string } | null): Promise<GhostRun | null> {
    // The snow of the day keeps to the plain recording.
    this.recorder = solo ? (this.race.hunt ? null : this.features.trial?.recorder()) ?? new GhostRecorder() : null;
    const run = solo ? GhostRun.decode(best?.ghost) : null;
    // The record may have been driven in another car than the one before it.
    if (run && this.ghost?.vehicleId !== best!.vehicleId) {
      this.ghost?.dispose();
      this.ghost = await GhostCar.load(this.assets, this.renderer.quality, best!.vehicleId);
      this.scene.add(this.ghost.root);
    }
    this.ghost?.start(run, this.race.hunt !== null);
    return run;
  }

  openPhoto(): void {
    this.photo ??= new PhotoCamera(this.camera, this.path, this.renderer.canvas, this.race.player.telemetry);
  }

  closePhoto(): void {
    if (!this.photo) return;
    this.photo.dispose();
    this.photo = null;
    this.chase.snap();
  }

  /** `dt` is simulated time (0 while paused), `real` is wall-clock time, `alpha` the interpolation factor. */
  frame(dt: number, real: number, alpha: number): void {
    const { race, camera, replay } = this;
    if (replay) replay.update(dt);
    else race.frame(alpha);
    const me = race.player.telemetry;
    const { reduced } = motion;
    let focus = me.position;
    let s = me.s;
    let scripted = false;
    let aloft = false;
    if (this.photo) this.photo.update(real);
    else if (replay) {
      scripted = replay.director.shot !== 'chase';
      s = replay.director.s;
    } else {
      scripted = this.cinematic.update(real, me);
      this.chase.lookAt(this.snow?.wonder(me.s) ?? null);
      if (!scripted) this.chase.update(dt, me);
      else if (camera.position.distanceToSquared(me.position) > 60 * 60) {
        // Aerial shots: light and detail belong where the camera looks.
        aloft = true;
        focus = this.cinematic.subject;
        s = this.path.nearest(focus.x, focus.z, 600, this.world.legs === 'apart' ? undefined : focus.y)?.s ?? s;
      }
    }

    const { weather } = this.environment;
    const { along } = weather.preset;
    for (const { vehicle } of race.entries) {
      const { model, skin } = this.bodies.get(vehicle.id)!;
      if (along?.headlights || weather.changing) model.dimHeadlights(weather.headlightsAt(vehicle.telemetry.s));
      model.update(dt, vehicle.telemetry, camera.position);
      overhead.rain = weather.rain;
      overhead.canopy = this.path.lookup(this.path.canopy, vehicle.telemetry.s);
      skin.update(dt, vehicle.telemetry, overhead, camera.position.distanceTo(vehicle.telemetry.position));
      model.getExhausts(this.exhausts.get(vehicle.id)!);
      model.getTaillights(this.taillights.get(vehicle.id)!);
    }
    // The clock stands at the end of the last step, the picture `1 - alpha` of a step before it.
    if (!replay) this.ghost?.update(dt, race.time - (1 - alpha) * GameLoop.STEP, camera, me.position);
    if (this.features.trial && !replay) this.ghost?.shine(this.effects.shared.glints);
    const { environment } = this;
    // Shots beside the car stand on the road like the chase camera: with legs one below the other, what the mountain hides stays out.
    const free = this.photo !== null || aloft || (scripted && !replay && this.world.legs === 'apart');
    if (this.sky) weather.follow(this.sky.at(replay ? replay.time : race.time, real));
    environment.update(dt, camera, { position: focus, s, speed: me.speed, free, pixels: this.renderer.picture.y });

    if (weather.changing) {
      environment.road.setWetness(Math.max(0.15, weather.wetness));
      this.renderer.post.setGrade(weather.preset);
    }
    if (along || weather.changing) this.renderer.post.adapt(weather.exposure);

    const canopy = this.path.lookup(this.path.canopy, s);
    const e = this.effectsFrame;
    e.canopy = canopy;
    e.rain = environment.weather.rain;
    e.snow = environment.weather.snowfall;
    e.gale = environment.weather.gale;
    e.reducedMotion = reduced;
    e.mirror = this.glass > 0 && this.snow ? this.snow.backward : null;
    this.features.light(dt, e);
    this.effects.update(dt, e);
    this.snow?.update(dt, camera.position, me);
    if (this.hat?.mesh.parent) this.hat.update(dt, me);
    if (race.hunt && dt > 0) this.chase.rumble(this.menace, dt);

    // They look at the rules of the race, which has long been over in a replay.
    if (!replay) this.features.update(dt, race, scripted || this.photo !== null);

    if (dt > 0 && !scripted && !this.photo) this.subject = this.photographer?.due(dt, me.s) ?? this.subject;

    const fast = smoothstep(90, 250, me.speed * 3.6);
    const { fx } = this;
    fx.speed = scripted || this.photo ? 0 : Math.min(1, fast + 0.25 * this.effects.rush);
    fx.boost = scripted || this.photo ? 0 : fx.boost + (me.boostLevel / 3 - fx.boost) * Math.min(1, dt * 7);
    fx.focus.copy(this.chase.focus);
    fx.reducedMotion = reduced;
  }

  /** `bare`: the race display is away, and the mirror goes with it. */
  render(real: number, bare = false): void {
    const { post } = this.renderer;
    this.environment.road.setSceneHistory(post.historyColor, post.historyDepth, post.historyViewProjection);
    if (this.subject) this.photograph(this.subject);
    this.renderer.render(this.scene, this.camera, real, this.fx);
    this.renderMirror(real, bare);
  }

  private photograph(subject: NonNullable<typeof this.subject>): void {
    this.subject = null;
    const { photographer, lens, ghost } = this;
    const { position, quaternion, s, d } = this.race.player.telemetry;
    const { at, look, fov } = photographer!.view(subject, s, d);
    const place = ([right, up, ahead]: readonly [number, number, number]): Vector3 => new Vector3(right, up, -ahead).applyQuaternion(quaternion).add(position);
    lens.position.copy(place(at));
    lens.lookAt(place(look));
    lens.fov = fov;
    lens.updateMatrixWorld();
    // The run of before has nothing to do on this one's postcard.
    const past = [ghost?.root, this.snow?.best.mesh].filter((part) => part?.visible);
    for (const part of past) part!.visible = false;
    this.renderer.photograph(this.scene, lens).then((picture) => photographer!.keep(subject, picture), () => undefined);
    for (const part of past) part!.visible = true;
  }

  /** The best moment of the run just driven. */
  postcard(hunt: HuntResults): Postcard | null {
    return this.photographer?.best(hunt) ?? null;
  }

  /** While the avalanche is behind the car, a mirror shows how near it is. */
  private renderMirror(real: number, bare: boolean): void {
    const { snow, renderer } = this;
    if (!snow || !renderer.quality.post) return;
    const box = mirrorBox(renderer.width, renderer.height);
    const on = !bare && this.photo === null && !this.cinematic.playing && snow.lookBack(this.race.player.telemetry, box.width / box.height);
    this.glass = Math.min(1, Math.max(0, this.glass + (on ? real : -real) * 4));
    if (this.glass === 0) return;
    // Where pictures are dear, the mirror shows every other one.
    const fresh = on && (renderer.quality.level === 'medium' ? ++this.glassAge % 2 === 0 : true);
    renderer.mirror(this.scene, snow.backward, box, this.glass, fresh);
  }

  /** What the ears get, from where the camera is. */
  /** 0..1 how much the ground shakes: the avalanche behind the car, or a slide beside it. */
  get menace(): number {
    const { hunt } = this.race;
    return hunt ? Math.max(hunt.snapshot.danger, 0.8 * hunt.tremor) : 0;
  }

  audio(paused: boolean): AudioFrame {
    const f = this.audioFrame;
    f.rain = this.environment.weather.rain;
    this.soundscape.listen(f, this.environment.weather.gale);
    f.avalanche = this.race.hunt?.snapshot.gap == null ? null : this.race.hunt.snapshot.danger;
    f.train = this.environment.landmarks.trainPosition;
    f.paused = paused;
    return f;
  }

  dispose(): void {
    this.closePhoto();
    this.race?.dispose();
    for (const { model } of this.bodies.values()) model.dispose();
    this.bodies.clear();
    this.ghost?.dispose();
    this.ghost = null;
    this.snow?.dispose();
    // One that came too late stands in no scene.
    void this.dragon?.then((dragon) => dragon?.dispose());
    this.hat?.dispose();
    this.renderer.putCameraAway();
    this.features.dispose();
    this.effects.dispose();
    this.environment.dispose();
    for (const off of this.offs) off();
    this.scene.clear();
  }
}
