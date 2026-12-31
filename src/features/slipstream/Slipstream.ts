import type { EventSink } from '../../core/types';
import type { Vehicle } from '../../vehicle/Vehicle';
import type { VehiclePhysics } from '../../vehicle/VehiclePhysics';

/** Metres of air between the bumpers: up to here the wake is as strong as it gets, and from there on nothing is left. */
const FULL = 9;
const GONE = 26;
/** Metres from the middle of one car to the middle of the other, sideways: right behind it, and out of its wake. */
const BEHIND = 1.1;
const ASIDE = 2.3;
/** m/s. The air only counts for cars that are quick, both of them. */
const SLOW = 28;
const QUICK = 38;
/** Share of the air drag that the wake takes away at most. */
const CUT = 0.17;
/** Seconds to get into the wake, and those for which it still carries a car that pulls out. */
const RISE = 0.35;
const FALL = 0.55;
/** Boost energy a second at full depth. A car that never leaves the wake gets no more than the store, which fills up again on its own. */
const CHARGE = 5;
const STORE = 14;
const REFILL = 0.8;
/** Less energy than this is not worth a line on the screen. */
const WORTH = 2;

/** More cars than any grid holds. */
const CARS = 16;

const ramp = (from: number, to: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * The hole a quick car leaves in the air: whoever drives in it has less drag and charges the boost. Measured along the road,
 * so that a car on another leg of the pass, right above or below, has no part in it. The same rule for everybody.
 */
export class Slipstream {
  /** By vehicle id. 0..1 how deep the car is in a wake. */
  readonly depth = new Float32Array(CARS);
  private readonly store = new Float32Array(CARS).fill(STORE);
  private readonly gained = new Float32Array(CARS);
  private readonly seconds = new Float32Array(CARS);

  constructor(private readonly events: EventSink) {}

  /** Change of the air drag for this car. */
  drag(id: number): number {
    return -CUT * this.depth[id];
  }

  /** `solid`: the cars that do not just pass through the others at the moment. `tell`: rewards are announced. */
  update(dt: number, cars: readonly Vehicle[], solid: readonly Vehicle[], tell: boolean): void {
    const { depth, store, gained, seconds } = this;
    const rise = 1 - Math.exp(-dt / RISE);
    const fall = 1 - Math.exp(-dt / FALL);
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const { id, physics } = car;
      let aim = 0;
      if (physics.wheelsDown > 0 && physics.roadSpeed > SLOW && solid.includes(car)) {
        for (let k = 0; k < solid.length; k++) if (solid[k] !== car) aim = Math.max(aim, wake(physics, solid[k].physics));
      }
      depth[id] += (aim - depth[id]) * (aim > depth[id] ? rise : fall);
      if (aim === 0 && depth[id] < 0.004) depth[id] = 0;

      if (aim > 0.1) {
        seconds[id] += dt;
        // Burning and braking are no time to save up.
        if (car.nitro.level === 0 && physics.brake < 0.1) {
          const gain = Math.min(store[id], CHARGE * depth[id] * dt);
          store[id] -= gain;
          gained[id] += gain;
          car.addEnergy(gain);
        }
        continue;
      }
      store[id] = Math.min(STORE, store[id] + REFILL * dt);
      if (seconds[id] === 0 || depth[id] > 0.3) continue;
      if (tell && gained[id] >= WORTH) this.events.emit('reward', { vehicle: id, kind: 'slipstream', energy: gained[id], value: seconds[id] });
      seconds[id] = gained[id] = 0;
    }
  }
}

/** How deep `a` is in the wake of `b`, 0..1. */
function wake(a: VehiclePhysics, b: VehiclePhysics): number {
  const air = b.s - a.s - a.halfLength - b.halfLength;
  // Overlapping a little counts as well: in a bend the bumpers are not parallel. Side by side they are too far apart sideways.
  if (air < -2 || air > GONE) return 0;
  return (1 - ramp(FULL, GONE, air)) * (1 - ramp(BEHIND, ASIDE, Math.abs(a.d - b.d))) * ramp(SLOW, QUICK, Math.min(a.roadSpeed, b.roadSpeed));
}
