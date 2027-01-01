import { Vector3 } from 'three';
import type { GameEventMap, GameEventName, VehicleTelemetry } from '../../core/types';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import { AMBER, smoothstep } from '../../effects/fx-common';
import { PUFFS } from '../../effects/ParticleSystem';
import type { Place, SessionFeature } from '../SessionFeatures';

const SLOTS = 3;
const LASTS = 0.75;
const FAR = 130;

const back = new Vector3();
const right = new Vector3();
const from = new Vector3();
const to = new Vector3();
const rnd = (a: number, b: number): number => a + (b - a) * Math.random();

/** The third level of the boost: a cone of vapour jumps off the car, and a ring of dust runs out over the road. */
export class LimitBreak implements SessionFeature {
  private readonly breaks = Array.from({ length: SLOTS }, () => ({ car: -1, age: LASTS, fresh: false, seed: 0 }));
  private next = 0;

  constructor(private readonly place: Place) {}

  start(): void {
    for (const b of this.breaks) b.age = LASTS;
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name !== 'boost:level') return;
    const { vehicle, level } = payload as GameEventMap['boost:level'];
    if (level < 3) return;
    const b = this.breaks[(this.next = (this.next + 1) % SLOTS)];
    b.car = vehicle;
    b.age = 0;
    b.fresh = true;
    b.seed = Math.random();
  }

  light(dt: number, { vehicles, camera, reducedMotion }: EffectsFrame): void {
    for (const b of this.breaks) {
      if (b.age >= LASTS) continue;
      for (const car of vehicles) {
        if (car.id !== b.car || camera.position.distanceToSquared(car.position) > FAR * FAR) continue;
        back.set(0, 0, 1).applyQuaternion(car.quaternion);
        right.set(1, 0, 0).applyQuaternion(car.quaternion);
        if (b.fresh && dt > 0) {
          b.fresh = false;
          this.ring(car);
          if (car.isPlayer && !reducedMotion) this.place.chase.kick(0.8);
        }
        this.show(car, b.age, b.seed);
      }
      b.age += dt;
    }
  }

  update(): void {
    // All of it happens in light().
  }

  dispose(): void {
    // What it draws belongs to the effects.
  }

  private show(car: VehicleTelemetry, age: number, seed: number): void {
    const { shells, glints } = this.place.effects.shared;
    const { dims } = car.spec;
    const tail = (dims.setback ?? 0) + dims.length / 2;
    const ground = car.position.y;
    // Two shells, one after the other: the second is what makes it look like a blow and not like a ring of smoke.
    for (let i = 0; i < 2; i++) {
      const t = (age - i * 0.09) / (LASTS - 0.09);
      if (t <= 0 || t >= 1) continue;
      const grown = 1 - (1 - t) ** 3;
      const cover = (i ? 0.5 : 0.9) * smoothstep(0, 0.06, t) * (1 - t) ** 1.6;
      const at = tail - 1.5 + (i ? 1.1 : 2.2) * grown;
      const r = dims.width * (0.5 + (i ? 0.55 : 1.15) * grown);
      from.copy(car.position).addScaledVector(back, at);
      from.y += 0.62;
      to.copy(from).addScaledVector(back, 0.7 + 1.5 * grown);
      shells?.vapour(from, to, r, r * 1.5 + 0.3, cover, seed + i * 0.37, ground);
    }
    const flash = Math.max(0, 1 - age / 0.22) ** 2 * 0.5;
    if (flash > 0) {
      from.copy(car.position).addScaledVector(back, tail + 0.5);
      glints.glow(from.x, from.y + 0.5, from.z, 1.7, flash * AMBER[0], flash * AMBER[1], flash * AMBER[2]);
    }
  }

  /** What lies on the road is blown out to all sides, and keeps most of the way of the car. */
  private ring(car: VehicleTelemetry): void {
    const { path, effects } = this.place;
    const { puffs, amount } = effects.shared;
    const snow = path.lookup(path.snow, car.s) > 0.2;
    const kind = snow ? PUFFS.powder : car.wetness > 0.4 ? PUFFS.spray : PUFFS.dust;
    const tail = (car.spec.dims.setback ?? 0) + car.spec.dims.length / 2;
    const count = Math.round(34 * Math.min(1, amount));
    for (let i = 0; i < count; i++) {
      const angle = ((i + Math.random()) / count) * Math.PI * 2;
      const push = rnd(7, 12);
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      const n = puffs.next;
      n.x = car.position.x + back.x * (tail - 0.6 + z * 0.8) + right.x * x;
      n.z = car.position.z + back.z * (tail - 0.6 + z * 0.8) + right.z * x;
      n.ground = car.position.y;
      n.y = n.ground + 0.14;
      n.slopeX = n.slopeZ = 0;
      n.vx = car.velocity.x * 0.72 + (right.x * x + back.x * z) * push;
      n.vy = car.velocity.y * 0.72 + rnd(0.1, 0.8);
      n.vz = car.velocity.z * 0.72 + (right.z * x + back.z * z) * push;
      n.size = rnd(0.2, 0.36);
      n.opacity = 0.42;
      n.age = Math.random() * 0.02;
      n.scale = rnd(0.55, 0.9);
      puffs.emit(kind);
    }
  }
}
