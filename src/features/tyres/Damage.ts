import type { Vehicle } from '../../vehicle/Vehicle';

/** m/s into a wall or another car up to which nothing breaks. */
const SOLID = 8;
const BODY = 6;
/** m/s beyond that for the whole damage in one hit. */
const WRECK = 50;
/** Seconds in which one long hit counts as one. */
const SPELL = 0.4;
/** More air drag for a car that is as bent as it can get. */
const DRAG = 0.08;
/** How far a hit turns the wheel, as a share of full steering for the whole damage in one hit, the most of it, and the seconds it takes to come right again. */
const PULL = 0.1;
const PULL_MOST = 0.03;
const PULL_LASTS = 7;

const CARS = 16;

/** Soft damage: hard hits cost a little top speed for the rest of the race, and for a while the car pulls to the side that was hit. */
export class Damage {
  /** By vehicle id, 0..1. */
  readonly amount = new Float32Array(CARS);
  private readonly pull = new Float32Array(CARS);
  /** The hit that is going on, as a share of the whole damage. */
  private readonly spell = new Float32Array(CARS);

  /** Change of the air drag for this car. */
  drag(id: number): number {
    return DRAG * this.amount[id];
  }

  update(dt: number, cars: readonly Vehicle[]): void {
    const { amount, pull, spell } = this;
    const fade = Math.exp(-dt / SPELL);
    const ease = Math.exp(-dt / PULL_LASTS);
    for (let c = 0; c < cars.length; c++) {
      const { id, physics: car } = cars[c];
      const wall = (car.impact - SOLID) / WRECK;
      const hit = Math.min(1, Math.max(0, wall, (car.bump - BODY) / WRECK));
      pull[id] *= ease;
      spell[id] *= fade;
      if (hit > spell[id]) {
        const more = hit - spell[id];
        spell[id] = hit;
        amount[id] = Math.min(1, amount[id] + more);
        if (hit === wall) {
          // The normal points away from the wall.
          const side = car.impactNx * Math.cos(car.yaw) - car.impactNz * Math.sin(car.yaw) < 0 ? 1 : -1;
          pull[id] = Math.min(PULL_MOST, Math.max(-PULL_MOST, pull[id] + side * more * PULL));
        }
      }
      if (Math.abs(pull[id]) < 0.001) pull[id] = 0;
      car.pull = pull[id];
    }
  }
}
