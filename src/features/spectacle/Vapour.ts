import { Vector3 } from 'three';
import type { VehicleId, VehicleTelemetry } from '../../core/types';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import { approach, smoothstep } from '../../effects/fx-common';
import { ANCHORS, TrailHistory } from '../../effects/fx-trails';
import type { Place, SessionFeature } from '../SessionFeatures';

const FAR = 90;
/** Sideways force at which the air behind a wing begins to condense, and where there is no more to come, m/s². */
const PULLS = [8.5, 12.5] as const;

const right = new Vector3();
const up = new Vector3();
const back = new Vector3();

interface Wing {
  history: TrailHistory;
  tips: Vector3[];
  strength: number;
}

/** Thin white ribbons off the ends of the wing while a car corners hard and fast, longer and thicker in damp air. */
export class Vapour implements SessionFeature {
  private readonly wings = new Map<VehicleId, Wing>();

  constructor(private readonly place: Place) {}

  start(): void {
    for (const wing of this.wings.values()) {
      wing.history.clear();
      wing.strength = 0;
    }
  }

  onEvent(name: string, payload: unknown): void {
    if (name === 'respawn') this.wings.get((payload as { vehicle: VehicleId }).vehicle)?.history.clear();
  }

  light(dt: number, { vehicles, camera, rain }: EffectsFrame): void {
    for (const car of vehicles) {
      let wing = this.wings.get(car.id);
      if (!wing) this.wings.set(car.id, (wing = { history: new TrailHistory(), tips: Array.from({ length: ANCHORS }, () => new Vector3()), strength: 0 }));
      if (camera.position.distanceToSquared(car.position) > FAR * FAR) {
        wing.history.clear();
        continue;
      }
      this.trail(dt, car, wing, rain);
    }
  }

  update(): void {
    // All of it happens in light().
  }

  dispose(): void {
    this.wings.clear();
  }

  private trail(dt: number, car: VehicleTelemetry, wing: Wing, rain: number): void {
    const { uniforms: u, trails } = this.place.effects.shared;
    const { dims } = car.spec;
    const damp = Math.max(rain, car.wetness);
    const pull = smoothstep(PULLS[0] - 1.5 * damp, PULLS[1] - 1.5 * damp, Math.abs(car.latAccel));
    const wanted = car.grounded ? pull * smoothstep(30, 50, car.speed) * (0.65 + 0.35 * damp) : 0;
    wing.strength += (wanted - wing.strength) * approach(wanted > wing.strength ? 7 : 4, dt);
    right.set(1, 0, 0).applyQuaternion(car.quaternion);
    up.set(0, 1, 0).applyQuaternion(car.quaternion);
    back.set(0, 0, 1).applyQuaternion(car.quaternion);
    const across = dims.width / 2 - 0.16;
    const high = dims.height * 0.76 + car.bodyHeave;
    const rear = (dims.setback ?? 0) + dims.length / 2 - 0.22;
    for (let a = 0; a < ANCHORS; a++) {
      const side = a % 2 ? 1 : -1;
      wing.tips[a].copy(car.position).addScaledVector(right, side * across).addScaledVector(up, high).addScaledVector(back, rear);
    }
    wing.history.record(wing.tips);
    const s = wing.strength;
    if (s < 0.02) return;
    const sun = u.uSunLight.value;
    const sky = u.uSkyLight.value;
    // Lit like a cloud, and never so bright that it reads as a lamp.
    const light = (0.5 * s) / u.uGlow.value;
    for (let a = 0; a < 2; a++) {
      // The outer side of the car, which carries the load, trails more.
      const load = (a ? 1 : -1) * car.latAccel < 0 ? 1 : 0.55;
      const k = light * load;
      trails.add(wing.history, a, (2.2 + 4.2 * s) * load, 0.035 + 0.02 * damp, k * (sun.r + 2 * sky.r), k * (sun.g + 2 * sky.g), k * (sun.b + 2 * sky.b), 2.2);
    }
  }
}
