import type { PerspectiveCamera, Scene } from 'three';
import type { ChaseCamera } from '../camera/ChaseCamera';
import type { GameEventMap, GameEventName, Settings } from '../core/types';
import type { EffectsFrame, EffectsSystem } from '../effects/EffectsSystem';
import type { GhostRun } from '../racing/Ghost';
import type { RaceManager } from '../racing/RaceManager';
import type { RoadPath } from '../world/RoadPath';
import { BackfireFlames } from './feedback/BackfireFlames';
import { RoadFeel } from './feedback/RoadFeel';
import { FEATURE_FLAGS } from './flags';
import { TimeTrial } from './ghost/TimeTrial';
import { LineRibbon } from './racing-line/LineRibbon';
import { TowLook } from './slipstream/TowLook';
import { TyreSmoke } from './tyres/TyreSmoke';

/** What a feature finds in a loaded track. */
export interface Place {
  scene: Scene;
  camera: PerspectiveCamera;
  path: RoadPath;
  effects: EffectsSystem;
  chase: ChaseCamera;
}

/** The part of a feature that is seen. It is built once with the track and stays for all races on it. */
export interface SessionFeature {
  /** A fresh race is on the grid. `soak`: how wet the day is, see soakOf(). `run`: what the player drives against, if anything. */
  start(race: RaceManager, soak: number, run: GhostRun | null): void;
  /**
   * Every frame, after everything else has moved. `dt` is 0 while paused; `aside`: the camera shows something else than the
   * drive, a scripted shot or a photo. Nothing may be allocated in here.
   */
  update(dt: number, race: RaceManager, aside: boolean): void;
  /** Also in a replay: adds to the effects, just before they are drawn. The same rule holds. */
  light?(dt: number, frame: EffectsFrame): void;
  onEvent?<K extends GameEventName>(name: K, payload: GameEventMap[K]): void;
  setSettings?(settings: Settings): void;
  dispose(): void;
}

/** Runs the features of one session. One that fails is taken out, and the race goes on without it. */
export class SessionFeatures {
  private readonly list: SessionFeature[] = [];
  /** Null when it is switched off, or has failed. */
  trial: TimeTrial | null = null;

  constructor(place: Place, settings: Settings) {
    if (FEATURE_FLAGS.F01_SLIPSTREAM) this.add(() => new TowLook(place));
    if (FEATURE_FLAGS.F02_TYRES_DAMAGE) this.add(() => new TyreSmoke(place));
    if (FEATURE_FLAGS.F03_RACING_LINE) this.add(() => new LineRibbon(place, settings));
    if (FEATURE_FLAGS.F05_GHOST) this.add(() => (this.trial = new TimeTrial(place)));
    if (FEATURE_FLAGS.F10_FEEDBACK) {
      this.add(() => new RoadFeel(place));
      this.add(() => new BackfireFlames(place));
    }
  }

  start(race: RaceManager, soak: number, run: GhostRun | null): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      try {
        this.list[i].start(race, soak, run);
      } catch (error) {
        this.drop(i, error);
      }
    }
  }

  update(dt: number, race: RaceManager, aside: boolean): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      try {
        this.list[i].update(dt, race, aside);
      } catch (error) {
        this.drop(i, error);
      }
    }
  }

  light(dt: number, frame: EffectsFrame): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      try {
        this.list[i].light?.(dt, frame);
      } catch (error) {
        this.drop(i, error);
      }
    }
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    for (const feature of this.list) feature.onEvent?.(name, payload);
  }

  setSettings(settings: Settings): void {
    for (const feature of this.list) feature.setSettings?.(settings);
  }

  dispose(): void {
    for (const feature of this.list) feature.dispose();
    this.list.length = 0;
  }

  private add(build: () => SessionFeature): void {
    try {
      this.list.push(build());
    } catch (error) {
      console.error('A feature could not be built', error);
    }
  }

  private drop(index: number, error: unknown): void {
    const [feature] = this.list.splice(index, 1);
    if (feature === this.trial) this.trial = null;
    console.error('A feature is off until the track is loaded again', error);
    try {
      feature.dispose();
    } catch {
      // It is out already.
    }
  }
}
