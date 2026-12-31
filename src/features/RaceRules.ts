import type { CarCondition, EventSink } from '../core/types';
import type { Vehicle } from '../vehicle/Vehicle';
import { FEATURE_FLAGS } from './flags';
import type { Worn } from './service/Service';
import { Slipstream } from './slipstream/Slipstream';
import { Damage } from './tyres/Damage';
import { Tyres } from './tyres/Tyres';

/**
 * What the features add to the driving. Each step it reads the cars as they are after the collisions and leaves three numbers
 * in the physics of each one, for its next step. Everybody drives under the same rules.
 *
 * Only races against others have them: in the time trial and the challenges a run is measured against older ones.
 */
export class RaceRules {
  readonly slipstream: Slipstream | null;
  readonly tyres: Tyres | null;
  readonly damage: Damage | null;
  private broken = false;

  private constructor(events: EventSink) {
    this.slipstream = FEATURE_FLAGS.F01_SLIPSTREAM ? new Slipstream(events) : null;
    this.tyres = FEATURE_FLAGS.F02_TYRES_DAMAGE ? new Tyres() : null;
    this.damage = FEATURE_FLAGS.F02_TYRES_DAMAGE ? new Damage() : null;
  }

  /** Null when none of them is switched on, or nobody else drives. */
  static of(events: EventSink, cars: number): RaceRules | null {
    if (cars < 2 || !(FEATURE_FLAGS.F01_SLIPSTREAM || FEATURE_FLAGS.F02_TYRES_DAMAGE)) return null;
    return new RaceRules(events);
  }

  /** Call once per physics step, after the collisions. See Slipstream.update() for `solid` and `tell`. */
  update(dt: number, cars: readonly Vehicle[], solid: readonly Vehicle[], tell = true): void {
    if (this.broken) return;
    try {
      this.slipstream?.update(dt, cars, solid, tell);
      this.tyres?.update(dt, cars);
      this.damage?.update(dt, cars);
      for (let i = 0; i < cars.length; i++) {
        const { id, physics } = cars[i];
        physics.wind = (this.slipstream?.drag(id) ?? 0) + (this.damage?.drag(id) ?? 0);
      }
    } catch (error) {
      // An added rule must never stop a race.
      this.broken = true;
      for (const { physics } of cars) physics.wind = physics.worn = physics.pull = 0;
      console.error('The added rules are off for this race', error);
    }
  }

  /** Puts a car on the grid as the last race has left it. */
  prepare(id: number, car: Worn): void {
    this.tyres?.wear.fill(car.wear, id * 4, id * 4 + 4);
    if (this.damage) this.damage.amount[id] = car.damage;
  }

  /** What the race has done to a car. */
  wornOf(id: number): Worn {
    return { wear: this.tyres?.wearOf(id) ?? 0, damage: this.damage?.amount[id] ?? 0 };
  }

  condition(): CarCondition {
    return { tow: 0, heat: new Float32Array(4), wear: 0, damage: 0 };
  }

  /** Writes down how a car is doing. */
  report(id: number, out: CarCondition): void {
    const { slipstream, tyres, damage } = this;
    out.tow = slipstream?.depth[id] ?? 0;
    if (!tyres || !damage) return;
    for (let i = 0; i < 4; i++) out.heat[i] = tyres.heat[id * 4 + i];
    out.wear = tyres.wearOf(id);
    out.damage = damage.amount[id];
  }
}
