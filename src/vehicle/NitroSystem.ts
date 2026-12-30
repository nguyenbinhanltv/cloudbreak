import { airDrag, type VehicleTuning } from '../config/VehicleConfig';
import type { BoostLevel } from '../core/types';
import type { RoadPath } from '../world/RoadPath';
import type { VehiclePhysics } from './VehiclePhysics';

/**
 * ĐÀ, the boost. Holding the button climbs from BỨT TỐC (1) to VƯỢT GIÓ (2) and PHÁ GIỚI HẠN (3), as far as the energy
 * at the moment of lighting allows. Letting go stops it and keeps what is left.
 */
export class NitroSystem {
  /** 0..100 */
  energy = 0;
  level: BoostLevel = 0;
  /** Level before this step, to announce changes. */
  previous: BoostLevel = 0;
  private ceiling: BoostLevel = 0;
  private held = 0;
  /** An empty tank must not stutter: the button has to be released before it lights again. */
  private spent = false;
  private readonly tuning: VehicleTuning['boost'];
  /** Thrust that balances air drag at the top speed of each level. */
  private readonly hold: readonly number[];

  constructor({ engine, boost }: VehicleTuning) {
    this.tuning = boost;
    const drag = airDrag(engine);
    this.hold = boost.levels.map(({ topSpeed: v }) => drag * v * v + engine.rolling - engine.power / v);
  }

  /** Highest level the stored energy would reach. */
  ready(energy = this.energy): BoostLevel {
    const [a, b, c] = this.tuning.need;
    return energy >= c ? 3 : energy >= b ? 2 : energy >= a ? 1 : 0;
  }

  add(value: number): void {
    this.energy = Math.min(100, Math.max(0, this.energy + value));
  }

  stop(): void {
    this.level = this.previous = 0;
    this.held = 0;
  }

  step(dt: number, wanted: boolean): void {
    const t = this.tuning;
    this.previous = this.level;
    if (!wanted) {
      this.level = 0;
      this.spent = false;
      return;
    }
    if (this.level === 0) {
      if (this.spent || this.ready() === 0) return;
      this.ceiling = this.ready();
      this.held = 0;
      this.level = 1;
    }
    this.held += dt;
    if (this.level < this.ceiling && this.held >= t.climb[this.level - 1]) this.level++;
    this.energy = Math.max(0, this.energy - t.levels[this.level - 1].drain * dt);
    if (this.energy === 0) {
      this.level = 0;
      this.spent = true;
    }
  }

  get topSpeed(): number {
    return this.level > 0 ? this.tuning.levels[this.level - 1].topSpeed : 0;
  }

  /** Extra acceleration at a speed: full push, fading over the last 6 m/s to what holds the level's top speed. */
  thrust(speed: number): number {
    if (this.level === 0) return 0;
    const { thrust, topSpeed } = this.tuning.levels[this.level - 1];
    const hold = this.hold[this.level - 1];
    return Math.max(0, hold + (thrust - hold) * Math.min(1, (topSpeed - speed) / 6));
  }
}

/**
 * The slow income: a whole bend driven the way a racing line wants it, over the inside at the apex, quick and without
 * touching anything. Drifting pays through the drift itself, so a bend that was drifted does not count here.
 */
export class CornerJudge {
  /** Mean speed through the last judged bend, m/s. */
  meanSpeed = 0;
  private bend = -1;
  private apex = 0;
  private time = 0;
  private faulty = false;

  constructor(private readonly path: RoadPath) {}

  reset(): void {
    this.bend = -1;
  }

  /** Returns the energy for a bend that was completed cleanly in this step, else 0. */
  step(dt: number, car: VehiclePhysics, drifting: boolean): number {
    const { bends } = this.path.def;
    let now = -1;
    for (let i = 0; i < bends.length; i++) if (car.s >= bends[i].from && car.s < bends[i].to) now = i;
    let paid = 0;
    if (now !== this.bend) {
      const b = this.bend >= 0 ? bends[this.bend] : null;
      if (b && !this.faulty && car.s >= b.to && this.time > 0.5) {
        this.meanSpeed = (b.to - b.from) / this.time;
        const limit = Math.sqrt(car.grip * Math.min(b.radius, b.radiusEnd ?? b.radius));
        if (this.apex > 0.35 && this.meanSpeed > Math.min(0.88 * limit, 52)) paid = Math.min(6, Math.max(3, (b.to - b.from) / 40));
      }
      this.bend = now;
      this.apex = this.time = 0;
      this.faulty = now >= 0 && car.s > bends[now].from + 15;
    }
    if (now >= 0) {
      const b = bends[now];
      this.time += dt;
      if (drifting || car.scraping > 0) this.faulty = true;
      const middle = Math.abs(car.s - (b.from + b.to) / 2) < (b.to - b.from) * 0.3;
      const side = b.dir === 'L' ? -1 : 1;
      if (middle) this.apex = Math.max(this.apex, (side * car.d) / car.halfAt(car.s, side));
    }
    return paid;
  }
}
