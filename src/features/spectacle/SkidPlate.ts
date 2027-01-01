import { Vector3 } from 'three';
import type { GameEventMap, GameEventName, VehicleTelemetry } from '../../core/types';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import { GOLD, Pulse, clamp, smoothstep } from '../../effects/fx-common';
import { GLINTS } from '../../effects/fx-glints';
import type { Place, SessionFeature } from '../SessionFeatures';

const SLOTS = 8;
/** m/s downwards from which the floor touches the road, and how long it drags at most. */
const TOUCHES = 5;
const DRAGS = 0.5;
/** Metres the body is pressed down when it touches without a jump. */
const BOTTOM = -0.028;
const FAR = 110;

const right = new Vector3();
const back = new Vector3();
const rnd = (a: number, b: number): number => a + (b - a) * Math.random();

/** A car that comes down hard drags its floor over the road: a tail of sparks for half a second. */
export class SkidPlate implements SessionFeature {
  private readonly drags = Array.from({ length: SLOTS + 1 }, () => ({ left: 0, force: 0, pulse: new Pulse() }));

  constructor(private readonly place: Place) {}

  start(): void {
    for (const drag of this.drags) drag.left = 0;
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name !== 'land') return;
    const { vehicle, impact } = payload as GameEventMap['land'];
    const drag = this.drags[vehicle];
    if (!drag || impact < TOUCHES) return;
    drag.force = clamp(impact / 11, 0.4, 1);
    drag.left = DRAGS * drag.force;
  }

  light(dt: number, { vehicles, camera }: EffectsFrame): void {
    if (dt <= 0) return;
    for (const car of vehicles) {
      const drag = this.drags[car.id];
      if (!drag) continue;
      if (drag.left <= 0 && car.grounded && car.bodyHeave < BOTTOM && car.speed > 24) {
        drag.force = clamp(-car.bodyHeave / 0.07, 0.4, 1);
        drag.left = 0.08;
      }
      if (drag.left <= 0) continue;
      drag.left -= dt;
      if (car.grounded && camera.position.distanceToSquared(car.position) < FAR * FAR) this.drag(dt, car, drag.force * smoothstep(0, 0.15, drag.left + dt), drag.pulse);
    }
  }

  update(): void {
    // All of it happens in light().
  }

  dispose(): void {
    // The sparks belong to the effects.
  }

  private drag(dt: number, car: VehicleTelemetry, force: number, pulse: Pulse): void {
    const { glints, amount } = this.place.effects.shared;
    const rolling = smoothstep(8, 30, car.speed) * (1 - 0.6 * car.wetness);
    right.set(1, 0, 0).applyQuaternion(car.quaternion);
    back.set(0, 0, 1).applyQuaternion(car.quaternion);
    const rear = (car.spec.dims.setback ?? 0) + car.spec.dims.length / 2 - 0.35;
    pulse.start(520 * force * rolling * Math.min(1, amount), dt);
    for (let f = pulse.next(); f >= 0; f = pulse.next()) {
      const across = (Math.random() < 0.5 ? -1 : 1) * rnd(0.2, 0.62);
      const along = rear - rnd(0, 0.5);
      const share = rnd(0.35, 0.9);
      const n = glints.next;
      n.age = (1 - f) * dt;
      n.x = car.position.x + right.x * across + back.x * along - car.velocity.x * n.age;
      n.y = car.position.y + 0.06;
      n.z = car.position.z + right.z * across + back.z * along - car.velocity.z * n.age;
      n.vx = car.velocity.x * share + right.x * rnd(-2.6, 2.6);
      n.vy = Math.max(0, car.velocity.y * share) + rnd(0.4, 4.2);
      n.vz = car.velocity.z * share + right.z * rnd(-2.6, 2.6);
      n.ground = car.position.y;
      n.slopeX = n.slopeZ = 0;
      n.life = rnd(0.8, 1.3);
      n.scale = rnd(0.7, 1.5);
      glints.emit(GLINTS.spark);
    }
    const light = 2.4 * force * rolling * rnd(0.6, 1);
    for (let side = -1; side < 2; side += 2) {
      glints.glow(
        car.position.x + back.x * rear + right.x * side * 0.42, car.position.y + 0.09, car.position.z + back.z * rear + right.z * side * 0.42,
        0.34, light * GOLD[0], light * GOLD[1], light * GOLD[2],
      );
    }
  }
}
