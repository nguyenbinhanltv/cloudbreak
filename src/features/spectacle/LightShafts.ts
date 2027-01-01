import { Vector3 } from 'three';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import { clamp, smoothstep } from '../../effects/fx-common';
import type { Air } from '../../world/atmosphere';
import type { Place, SessionFeature } from '../SessionFeatures';

const LENGTH = 17;
const FAR = 190;

const forward = new Vector3();
const right = new Vector3();
const lamp = new Vector3();
const end = new Vector3();

/** Headlamps draw their beams into rain, snow and mist. In clear air there is nothing for the light to fall on. */
export class LightShafts implements SessionFeature {
  constructor(private readonly place: Place) {}

  start(): void {
    // Nothing is kept from picture to picture.
  }

  light(_dt: number, { vehicles, camera, rain, snow }: EffectsFrame): void {
    const { effects, scene, beams } = this.place;
    const { shells } = effects.shared;
    if (!shells) return;
    const air = scene.fog as Air;
    for (const car of vehicles) {
      const far = camera.position.distanceTo(car.position);
      const power = beams(car.s);
      if (power <= 0 || far > FAR) continue;
      const { x, y, z } = car.position;
      const damp = clamp(0.1 + 0.75 * rain + 0.7 * snow + 90 * air.mist + 14 * air.thickness(x, y + 1, z), 0, 1);
      const strength = 0.6 * power * damp * (1 - smoothstep(FAR * 0.6, FAR, far));
      if (strength < 0.004) continue;
      forward.set(0, 0, -1).applyQuaternion(car.quaternion);
      right.set(1, 0, 0).applyQuaternion(car.quaternion);
      const { dims } = car.spec;
      const nose = dims.length / 2 - (dims.setback ?? 0) - 0.15;
      for (let side = -1; side < 2; side += 2) {
        lamp.copy(car.position).addScaledVector(forward, nose).addScaledVector(right, side * (dims.width / 2 - 0.32));
        lamp.y += 0.62;
        end.copy(lamp).addScaledVector(forward, LENGTH).addScaledVector(right, side * 0.9);
        end.y -= 0.15;
        shells.beam(lamp, end, 2.5, strength, strength * 0.93, strength * 0.8, car.id * 0.31 + side * 0.1, y);
      }
    }
  }

  update(): void {
    // All of it happens in light().
  }

  dispose(): void {
    // What it draws belongs to the effects.
  }
}
