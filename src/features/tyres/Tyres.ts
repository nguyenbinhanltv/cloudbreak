import type { Vehicle } from '../../vehicle/Vehicle';

/** Heat a second for a tyre that slides at speed, and for one that brakes as hard as it can. */
const SLIDING = 0.25;
const BRAKING = 0.12;
/** Slip that every tyre has in a bend. It warms nothing. */
const ROLLING = 0.2;
/** Seconds in which a tyre loses two thirds of its heat. */
const COOLING = 6;
/** Heat from which on a tyre lacks grip, and what it lacks when it cannot get any hotter. */
const TOO_HOT = 0.55;
const HOT_LOSS = 0.08;
/** Wear a second: sliding, braking, and rolling over the stones beside the asphalt. A tyre that is too hot wears twice as fast. */
const WEAR_SLIDING = 0.022;
const WEAR_BRAKING = 0.005;
const WEAR_STONES = 0.02;
/** What a tyre lacks that is worn out. */
const WORN_LOSS = 0.035;
/** What soft tyres have more of both, and hard ones less. */
const SOFT_HEAT = 0.12;
const SOFT_WEAR = 0.4;

const CARS = 16;

/** Share of the speed in a bend that a driver can still plan with on tyres this worn. */
export const paceOn = (wear: number): number => Math.sqrt(1 - WORN_LOSS * wear);

/** Heat and wear of the tyres. A slide or two costs nothing; whoever slides and brakes without a break has less grip. */
export class Tyres {
  /** Four for each vehicle id, in the order of the wheels: FL, FR, RL, RR. 0..1 */
  readonly heat = new Float32Array(CARS * 4);
  readonly wear = new Float32Array(CARS * 4);
  /** By vehicle id: how fast its tyres heat up and wear. */
  private readonly heating = new Float32Array(CARS).fill(1);
  private readonly wearing = new Float32Array(CARS).fill(1);

  /** `soft`: -1 for the hardest tyres, 1 for the softest. */
  fit(id: number, soft: number): void {
    this.heating[id] = 1 + SOFT_HEAT * soft;
    this.wearing[id] = 1 + SOFT_WEAR * soft;
  }

  update(dt: number, cars: readonly Vehicle[]): void {
    const { heat, wear } = this;
    const kept = Math.exp(-dt / COOLING);
    for (let c = 0; c < cars.length; c++) {
      const { id, physics: car } = cars[c];
      const quick = Math.min(1, car.speed / 30);
      const brake = car.brake * Math.min(1, car.speed / 45);
      const stones = car.surface === 'shoulder' ? quick : 0;
      let loss = 0;
      for (let i = 0; i < 4; i++) {
        const k = id * 4 + i;
        const down = car.touches(i);
        const slide = down ? Math.max(0, (car.wheelSlip[i] - ROLLING) / (1 - ROLLING)) * quick : 0;
        // The front wheels do most of the braking.
        const stop = down ? brake * (i < 2 ? 1 : 0.6) : 0;
        const rest = (SLIDING * slide + BRAKING * stop) * COOLING * this.heating[id];
        heat[k] = Math.min(1, rest + (heat[k] - rest) * kept);
        const over = Math.max(0, (heat[k] - TOO_HOT) / (1 - TOO_HOT));
        wear[k] = Math.min(1, wear[k] + dt * this.wearing[id] * (1 + over) * (WEAR_SLIDING * slide + WEAR_BRAKING * stop + WEAR_STONES * stones));
        loss += HOT_LOSS * over * over * (3 - 2 * over) + WORN_LOSS * wear[k];
      }
      car.worn = loss / 4;
    }
  }

  /** Mean wear of the four tyres of a car. */
  wearOf(id: number): number {
    const { wear } = this;
    const k = id * 4;
    return (wear[k] + wear[k + 1] + wear[k + 2] + wear[k + 3]) / 4;
  }
}
