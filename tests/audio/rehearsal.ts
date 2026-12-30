/**
 * The real game without its picture: race simulation, rivals, events and cameras drive the AudioManager the way
 * src/core/Game.ts does. Intro, a whole race on the autopilot, finish, results, back to the menu.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import type { AudioFrame, AudioManager } from '../../src/audio/AudioManager';
import { Soundscape } from '../../src/audio/Soundscape';
import { ChaseCamera } from '../../src/camera/ChaseCamera';
import { CinematicCamera } from '../../src/camera/CinematicCamera';
import { FLOW } from '../../src/config/GameConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { GameEventMap, RawInput, VehicleTelemetry } from '../../src/core/types';
import { RaceManager } from '../../src/racing/RaceManager';
import { HaiVan } from '../../src/tracks/HaiVan';
import { sound } from '../../src/tracks/haivan/sound';
import type { TrackDefinition } from '../../src/tracks/types';
import type { SoundPlan } from '../../src/world/plans/sound';
import { RoadPath } from '../../src/world/RoadPath';

const STEP = 1 / 120;

export interface RehearsalPlace {
  track: TrackDefinition;
  sound: SoundPlan;
  /** Hải Vân has a train far below, the others have not. */
  train?: boolean;
}

export class Rehearsal {
  /** What the player heard about, for the log of the render tool. */
  readonly events: string[] = [];
  stage: 'intro' | 'race' | 'finish' | 'results' | 'menu' = 'intro';
  private readonly bus = new EventBus();
  private readonly path: RoadPath;
  private readonly camera = new PerspectiveCamera(52, 16 / 9, 0.1, 8000);
  private readonly chase: ChaseCamera;
  private readonly cinematic: CinematicCamera;
  private readonly soundscape: Soundscape;
  private readonly race: RaceManager;
  private readonly raw: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
  private readonly frame: AudioFrame;
  private readonly train = new Vector3();
  private time = 0;
  private rest = 0;
  private left = 9;

  constructor(private readonly audio: AudioManager, opponents = 7, private readonly place: RehearsalPlace = { track: HaiVan, sound, train: true }) {
    const { track } = place;
    this.path = new RoadPath(track);
    this.chase = new ChaseCamera(this.camera, this.path, DEFAULT_SETTINGS);
    this.cinematic = new CinematicCamera(this.camera, this.path);
    this.soundscape = new Soundscape(this.path, place.sound);
    const config = { ...DEFAULT_SELECTION, trackId: track.id, weatherId: track.weather, mode: 'quick' as const, opponents };
    this.race = new RaceManager(this.path, this.bus, config, DEFAULT_SETTINGS, null);
    this.race.autoDrive = true;
    const me = this.race.player.id;
    this.bus.tap((name, payload) => {
      audio.onEvent(name, payload);
      if ('vehicle' in payload && payload.vehicle !== me) return;
      this.events.push(`${this.time.toFixed(2)} ${name} ${JSON.stringify(payload, (key, v) => (key === 'point' || key === 'normal' || key === 'vehicle' ? undefined : typeof v === 'number' ? Math.round(v * 100) / 100 : v))}`);
      if (name === 'land') this.chase.land((payload as GameEventMap['land']).impact);
      else if (name === 'collision') this.chase.hit((payload as GameEventMap['collision']).impact);
      else if (name === 'boost:start' || name === 'boost:level') this.chase.kick(0.8);
      else if (name === 'respawn') this.chase.snap();
      else if (name === 'finish') {
        this.stage = 'finish';
        this.cinematic.playFinish(this.race.player.telemetry, FLOW.finishSlowMotion);
      }
    });
    this.race.frame(1);
    this.frame = {
      camera: this.camera, player: this.player, opponents: this.race.entries.filter((e) => !e.vehicle.isPlayer).map((e) => e.vehicle.telemetry),
      ocean: 0, forest: 0, rain: 0, tunnel: 0, wall: 0, train: null, paused: false, stacked: !place.train,
    };
    audio.startRace(opponents);
    this.cinematic.playIntro();
  }

  get player(): VehicleTelemetry {
    return this.race.player.telemetry;
  }

  step(dt: number): void {
    const { race, stage, player } = this;
    this.time += dt;
    if (stage === 'menu') return;
    const pace = stage === 'finish' ? FLOW.finishSlowMotion : 1;
    if (stage !== 'intro') for (this.rest += dt * pace; this.rest >= STEP; this.rest -= STEP) race.fixed(STEP, this.raw);
    race.frame(this.rest / STEP);
    const scripted = this.cinematic.update(dt, player);
    if (!scripted) this.chase.update(dt * pace, player);
    if (stage === 'intro' && !scripted) {
      this.stage = 'race';
      this.chase.snap();
      race.startCountdown();
    } else if (stage === 'finish' && this.cinematic.shot > 0) {
      this.stage = 'results';
      race.settle();
      race.frame(1);
    } else if (stage === 'results' && (this.left -= dt) < 0) {
      this.stage = 'menu';
      this.audio.stopRace();
      this.audio.menuAmbience(true);
      return;
    }
    this.audio.update(dt, this.listen());
  }

  /** As RaceSession.audio() does it, plus a train far below. */
  private listen(): AudioFrame {
    const { path, frame: f, player: t } = this;
    this.soundscape.listen(f);
    if (this.place.train && t.s > 1900 && t.s < 3000) {
      path.toWorld(2500 - (t.s - 1900) * 0.15, 170, this.train);
      this.train.y -= 45;
      f.train = this.train;
    } else f.train = null;
    return f;
  }
}
