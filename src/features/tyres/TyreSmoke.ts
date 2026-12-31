import { Vector3 } from 'three';
import type { VehicleTelemetry } from '../../core/types';
import { Pulse, smoothstep } from '../../effects/fx-common';
import { PUFFS } from '../../effects/ParticleSystem';
import type { RaceManager } from '../../racing/RaceManager';
import type { Place, SessionFeature } from '../SessionFeatures';

/** Heat from which on a tyre smokes on its own, also while it only brakes. */
const SMOKES = 0.6;
/** Damage from which on it steams from the front. */
const STEAMS = 0.4;
/** Metres to the camera, squared, beyond which nobody would see it. */
const FAR = 70 * 70;
const CARS = 16;

const rnd = (a: number, b: number): number => a + (b - a) * Math.random();
const nose = new Vector3();

/** Smoke of tyres that are too hot, and steam from a badly bent front. It comes out of the pool of all the other smoke. */
export class TyreSmoke implements SessionFeature {
  private readonly tyres = Array.from({ length: CARS * 4 }, () => new Pulse());
  private readonly fronts = Array.from({ length: CARS }, () => new Pulse());

  constructor(private readonly place: Place) {}

  start(): void {}

  update(dt: number, race: RaceManager): void {
    if (dt === 0 || !race.rules) return;
    const { tyres, damage } = race.rules;
    if (!tyres || !damage) return;
    const eye = this.place.camera.position;
    for (let c = 0; c < race.entries.length; c++) {
      const { id, telemetry: car } = race.entries[c].vehicle;
      if (car.position.distanceToSquared(eye) > FAR) continue;
      // Water keeps the rubber from smoking, as in VehicleEffects.
      const dry = 1 - smoothstep(0.22, 0.62, car.wetness);
      for (let i = 0; i < 4 && dry > 0.02; i++) {
        const heat = (tyres.heat[id * 4 + i] - SMOKES) / (1 - SMOKES);
        const { contact, slip } = car.wheels[i];
        // It has to be worked to smoke: rolling along, the wind cools what one sees.
        const work = Math.max(slip, 0.6 * car.brake);
        if (heat > 0 && contact && car.speed > 8 && work > 0.25) this.smoke(dt, car, id * 4 + i, i, heat * work, dry);
      }
      const bent = (damage.amount[id] - STEAMS) / (1 - STEAMS);
      if (bent > 0) this.steam(dt, car, id, bent);
    }
  }

  dispose(): void {}

  private smoke(dt: number, car: VehicleTelemetry, pulse: number, wheel: number, strength: number, dry: number): void {
    const { puffs, amount } = this.place.effects.shared;
    const p = this.tyres[pulse];
    const { position } = car.wheels[wheel];
    p.start((8 + 26 * strength) * amount * dry, dt);
    for (let f = p.next(); f >= 0; f = p.next()) {
      const n = puffs.next;
      const age = (1 - f) * dt;
      n.x = position.x - car.velocity.x * age + rnd(-0.12, 0.12);
      n.z = position.z - car.velocity.z * age + rnd(-0.12, 0.12);
      n.ground = position.y;
      n.y = position.y + rnd(0.1, 0.4);
      n.vx = car.velocity.x * rnd(0.45, 0.65) + rnd(-0.5, 0.5);
      n.vy = car.velocity.y * 0.5 + rnd(0.5, 1.4);
      n.vz = car.velocity.z * rnd(0.45, 0.65) + rnd(-0.5, 0.5);
      n.slopeX = n.slopeZ = 0;
      n.age = age;
      n.size = rnd(0.2, 0.34);
      n.opacity = (0.18 + 0.3 * strength) * dry;
      n.scale = rnd(0.8, 1.3) * (car.isPlayer ? 1 : 0.65);
      puffs.emit(PUFFS.smoke);
    }
  }

  private steam(dt: number, car: VehicleTelemetry, id: number, strength: number): void {
    const { puffs, amount } = this.place.effects.shared;
    const p = this.fronts[id];
    const { length, height } = car.spec.dims;
    p.start((5 + 9 * strength) * amount, dt);
    for (let f = p.next(); f >= 0; f = p.next()) {
      const n = puffs.next;
      nose.set(rnd(-0.45, 0.45), height * 0.55, -length * 0.4).applyQuaternion(car.quaternion).add(car.position);
      n.x = nose.x;
      n.z = nose.z;
      n.ground = car.position.y;
      n.y = nose.y;
      n.vx = car.velocity.x * 0.72;
      n.vy = car.velocity.y * 0.72 + rnd(0.6, 1.3);
      n.vz = car.velocity.z * 0.72;
      n.slopeX = n.slopeZ = 0;
      n.age = 0;
      n.size = rnd(0.12, 0.22);
      n.opacity = 0.12 + 0.14 * strength;
      n.scale = rnd(0.5, 0.8);
      puffs.emit(PUFFS.smoke);
    }
  }
}
