import type { Difficulty } from '../../core/types';
import type { DrivingStyle, Personality } from '../../racing/OpponentAI';
import type { Vehicle } from '../../vehicle/Vehicle';
import { createRandom } from '../../world/road/noise';
import type { RoadPath } from '../../world/RoadPath';
import { FEATURE_FLAGS } from '../flags';

/** Chance of a mistake in a bend, with somebody close behind for a while. */
const SLIPS: Record<Difficulty, number> = { easy: 0.34, normal: 0.26, hard: 0.17, expert: 0.1 };
/** Who risks much in a bend loses it more often. */
const NERVES: Record<DrivingStyle, number> = { aggressive: 1.3, speed: 1.1, technical: 0.75, defensive: 0.5 };
/** Metres behind and beside within which a car is felt, and the seconds until it tells. */
const CLOSE = 14;
const BESIDE = 5;
const PATIENCE = 3;
/** Bends with a larger radius, metres, need no brakes. */
const TIGHT = 190;
/** Seconds before a bend in which its brakes are used. */
const BEFORE = 1.6;

/** A mistake: too late on the brakes for so many seconds, by this share of the speed, and so far outwards, metres. */
const LATE = 1.1;
const TOO_FAST = 0.035;
const WIDE = 0.8;
/** Then back to order: a moment off the throttle. */
const SORRY = 0.7;
const TOO_SLOW = 0.07;
/** Seconds until the next one. */
const REST = 8;

/** Whoever attacks brakes later than usual beside or right behind a car, by this share of the speed at most. */
const BOLD = 0.028;
const ATTACKS = 0.7;
const REACH = 16;

/**
 * What the others do to a driver: mistakes with somebody right on the bumper, and later braking where there is a place to win.
 * The two numbers it leaves are read by OpponentAI. It has a random generator of its own, so that everything else a driver
 * decides stays as it is without it.
 */
export class Temper {
  /** Factor on the speed the driver would take. */
  pace = 1;
  /** Metres to the right of where the car would drive. */
  aside = 0;
  /** From outside, see Band: a little more or less effort. */
  effort = 0;

  private readonly random: () => number;
  private readonly slips: number;
  private readonly attack: number;
  /** Seconds that somebody has been close behind, and since the last mistake began. */
  private pressed = 0;
  private since = REST;
  private outwards = 0;
  /** The last bend for which the dice were thrown. */
  private asked = -1;

  /** Null when the feature is switched off. */
  static of(personality: Personality, difficulty: Difficulty, path: RoadPath, seed: number): Temper | null {
    return FEATURE_FLAGS.F04_RIVALS ? new Temper(personality, difficulty, path, seed) : null;
  }

  private constructor(personality: Personality, difficulty: Difficulty, private readonly path: RoadPath, seed: number) {
    this.random = createRandom(seed ^ 0x5bd1e995);
    this.slips = SLIPS[difficulty] * NERVES[personality.style];
    this.attack = personality.attack;
  }

  update(dt: number, me: Vehicle, cars: readonly Vehicle[]): void {
    const { s, d, speed } = me.physics;
    let behind = false;
    let ahead = false;
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i].physics;
      if (cars[i] === me || Math.abs(o.d - d) > BESIDE) continue;
      const gap = o.s - s;
      if (gap < -2 && gap > -CLOSE && o.roadSpeed > speed - 6) behind = true;
      else if (gap > -4 && gap < REACH && o.roadSpeed > 12) ahead = true;
    }
    this.pressed = behind ? Math.min(PATIENCE + 1, this.pressed + dt) : Math.max(0, this.pressed - dt);
    this.since += dt;

    const bend = this.bendAhead(s, speed);
    if (bend >= 0 && bend !== this.asked) {
      this.asked = bend;
      if (this.pressed > PATIENCE && this.since > REST && this.random() < this.slips) {
        this.since = 0;
        this.outwards = this.path.def.bends[bend].dir === 'L' ? WIDE : -WIDE;
      }
    }

    let pace = 1 + this.effort;
    let aside = 0;
    if (this.since < LATE) {
      pace += TOO_FAST;
      aside = this.outwards;
    } else if (this.since < LATE + SORRY) {
      pace -= TOO_SLOW;
      aside = this.outwards;
    } else if (bend >= 0 && ahead && this.attack >= ATTACKS) pace += BOLD * this.attack;
    this.pace += (pace - this.pace) * Math.min(1, 6 * dt);
    this.aside += (aside - this.aside) * Math.min(1, 2.5 * dt);
    if (aside === 0 && Math.abs(this.aside) < 0.01) this.aside = 0;
  }

  /** The tight bend whose braking zone the car is in, or -1. */
  private bendAhead(s: number, speed: number): number {
    const { bends } = this.path.def;
    for (let i = 0; i < bends.length; i++) {
      const { from, radius, radiusEnd = radius } = bends[i];
      if (from > s && from - s < speed * BEFORE && Math.min(radius, radiusEnd) < TIGHT) return i;
    }
    return -1;
  }
}
