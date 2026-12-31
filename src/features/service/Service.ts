import { FEATURE_FLAGS } from '../flags';

/**
 * The crew between two races of a season. A car goes to the next pass as it came down from the last one, and there is time
 * for two of three jobs: new tyres, the body, charging the boost. What is left out goes along. Every rival has the same choice.
 *
 * Nothing makes a car better than new, so a time set in a season is worth as much as any other.
 */
export const JOBS = ['tyres', 'body', 'boost'] as const;
export type Job = (typeof JOBS)[number];

/** What a race has done to a car, 0..1. */
export interface Worn {
  wear: number;
  damage: number;
}

/** How a car stands on the grid. */
export interface CarStart extends Worn {
  /** Boost energy, 0..100. */
  energy: number;
}

/** Boost energy on every other grid, and without the charge. */
export const FULL_START = 30;
export const EMPTY_START = 0;

/** Seconds that each job left out costs, measured over all six passes: for the whole wear, the whole damage, and the charge. */
const COST = { wear: 0.7, damage: 0.45, boost: 0.3 };
/** Wear of the way to the next pass, on top of that of the race. */
const TRANSFER = 0.25;

/** Whether cars carry anything from race to race. */
export const serviced = (): boolean => FEATURE_FLAGS.F06_SERVICE && FEATURE_FLAGS.F02_TYRES_DAMAGE;

/** A car as it reaches the crew. Rounded, because it is saved. */
export function arriving(car: Worn): Worn {
  const round = (x: number): number => Math.round(Math.min(1, Math.max(0, x)) * 100) / 100;
  return { wear: round(car.wear + TRANSFER), damage: round(car.damage) };
}

/** What leaving out this job costs, in seconds. */
export function costOf(job: Job, car: Worn): number {
  return job === 'tyres' ? COST.wear * car.wear : job === 'body' ? COST.damage * car.damage : COST.boost;
}

/** The job that is missed least. */
export function leastOf(car: Worn): Job {
  return JOBS.reduce((least, job) => (costOf(job, car) < costOf(least, car) ? job : least));
}

/** The car after the crew has done everything but one job. */
export function afterService(car: Worn, skip: Job): CarStart {
  return { wear: skip === 'tyres' ? car.wear : 0, damage: skip === 'body' ? car.damage : 0, energy: skip === 'boost' ? EMPTY_START : FULL_START };
}
