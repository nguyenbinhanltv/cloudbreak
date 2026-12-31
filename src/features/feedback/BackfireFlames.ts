import { Vector3 } from 'three';
import { ENGINES } from '../../audio/dsp/engineProfiles';
import type { GameEventMap, GameEventName, VehicleId, VehicleTelemetry } from '../../core/types';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import type { Place, SessionFeature } from '../SessionFeatures';

const SLOTS = 8;
/** Seconds from the gear change to the bang that is heard: the ignition is cut for that long. */
const CUT = 0.068;
const LASTS = 0.06;
/** Metres from the eye beyond which it is only a spark. */
const FAR = 60;
/** Gas gone, revs up: for this long the pipes go on popping, about so many times a second. */
const OVERRUN = 1.1;
const POPS = 7;
const AMBER = [1, 0.42, 0.09] as const;

interface Bang {
  car: VehicleId;
  wait: number;
  left: number;
  size: number;
  seed: number;
}

const back = new Vector3();

/**
 * Short flames out of the exhausts: with every gear going up, and while the revs fall after the gas is let go. They use the
 * flames of the boost, of which there are enough for every car, so nothing new is drawn.
 */
export class BackfireFlames implements SessionFeature {
  private readonly bangs: Bang[] = Array.from({ length: SLOTS }, () => ({ car: -1, wait: 0, left: 0, size: 0, seed: 0 }));
  /** Seconds since each car let the gas go, by its id. */
  private readonly lift = new Float32Array(SLOTS + 1);
  private next = 0;

  constructor(private readonly place: Place) {}

  start(): void {
    this.lift.fill(0);
    for (const bang of this.bangs) bang.wait = bang.left = 0;
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name !== 'gear') return;
    const { vehicle, up } = payload as GameEventMap['gear'];
    if (up) this.bang(vehicle, CUT, 1);
  }

  /** Just before the effects are drawn: a flame belongs to the pipe where it is now. */
  light(dt: number, frame: EffectsFrame): void {
    for (const car of frame.vehicles) this.listen(dt, car);
    for (const bang of this.bangs) {
      if (bang.wait > 0) {
        bang.wait -= dt;
        if (bang.wait > 0) continue;
        bang.left = LASTS;
      }
      if (bang.left <= 0) continue;
      this.burn(bang, frame);
      bang.left -= dt;
    }
  }

  update(): void {
    // All of it happens in light().
  }

  dispose(): void {
    // The flames belong to the effects.
  }

  private listen(dt: number, car: VehicleTelemetry): void {
    const { lift } = this;
    if (car.id >= lift.length) return;
    if (car.throttle > 0.1 || car.rpm < 0.5) {
      lift[car.id] = 0;
      return;
    }
    lift[car.id] += dt;
    if (lift[car.id] > 0.04 && lift[car.id] < OVERRUN && Math.random() < dt * POPS * car.rpm) this.bang(car.id, 0.001, 0.55 + 0.3 * Math.random());
  }

  private bang(car: VehicleId, wait: number, size: number): void {
    const bang = this.bangs[(this.next = (this.next + 1) % SLOTS)];
    bang.car = car;
    bang.wait = wait;
    bang.left = 0;
    bang.size = size;
    bang.seed = Math.random() * 10;
  }

  private burn({ car: id, left, size, seed }: Bang, { vehicles, exhausts, camera }: EffectsFrame): void {
    const pipes = exhausts.get(id);
    if (!pipes) return;
    for (const car of vehicles) {
      if (car.id !== id) continue;
      // The boost has a flame of its own, and a car that rolls into the next gear makes none.
      if (car.boostLevel > 0 || (size === 1 && car.throttle < 0.3)) return;
      if (camera.position.distanceToSquared(car.position) > FAR * FAR) return;
      const { flames, glints } = this.place.effects.shared;
      const power = size * ENGINES[car.spec.voice].crackle;
      const fade = left / LASTS;
      back.set(0, 0, 1).applyQuaternion(car.quaternion);
      const light = 0.2 * power * fade;
      for (let i = 0; i < 2; i++) {
        const pipe = pipes[i];
        flames.add(pipe, back, (0.24 + 0.16 * fade) * power, 0.055 * power, (0.5 + 0.7 * fade) * power, 0.2, seed + i * 3.7, 1.3);
        glints.glow(pipe.x + back.x * 0.1, pipe.y + back.y * 0.1, pipe.z + back.z * 0.1, 0.26, light * AMBER[0], light * AMBER[1], light * AMBER[2]);
      }
      return;
    }
  }
}
