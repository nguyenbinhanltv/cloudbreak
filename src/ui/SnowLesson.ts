import type { RaceSnapshot } from '../core/types';
import type { DriftLesson } from './DriftLesson';

/** What a snow run has to teach, the most important first when several things come at once. */
export const SNOW_LESSONS = ['double', 'rock', 'trail', 'gift', 'ice', 'ghost'] as const;
export type SnowThing = (typeof SNOW_LESSONS)[number];
/** The others wait for something that may not come. */
const EVERY_RUN: readonly SnowThing[] = ['rock', 'trail', 'gift', 'ice'];

/** Stored on the device: the names of those that have been read. */
const KEY = 'vetnang.snow.v1';
/** Seconds a line stays, what it takes to have been read, and the least pause before the next one. */
const STAY = 3.2;
const READ = 1.8;
const PAUSE = 0.9;
/** A thing is explained when it is this many seconds away, or as many metres for a car that has hardly started. */
const EARLY = 3.4;
const LATE = 1.3;
const NEAR = 45;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Explains the things in the snow, each one when it comes near for the first time. */
export class SnowLesson {
  private readonly known = new Set<string>();
  private line: SnowThing | null = null;
  /** Seconds the line has stood; below zero during the pause. */
  private clock = 0;

  constructor(private readonly store: Store | null) {
    try {
      for (const name of (store?.getItem(KEY) ?? '').split(',')) if (name) this.known.add(name);
    } catch {
      // Private browsing: everything is explained anew with every visit.
    }
  }

  /** Everything that every run has was explained: there is room for other lines. */
  get done(): boolean {
    return EVERY_RUN.every((name) => this.known.has(name));
  }

  restart(): void {
    this.line = null;
    this.clock = 0;
  }

  /** Everything is explained once more. */
  again(): void {
    this.restart();
    this.known.clear();
    this.keep();
  }

  /** Every frame of a race. The thing to explain now, if any. */
  update(s: RaceSnapshot, dt: number): SnowThing | null {
    const { hunt } = s;
    // Nobody reads with an avalanche behind them.
    const calm = hunt && s.phase === 'racing' && !s.wrongWay && hunt.gap === null && hunt.fled === null && !hunt.buried && !hunt.leaps;
    this.clock += dt;
    if (this.line) {
      if (calm && this.clock < STAY) return this.line;
      if (this.clock >= READ) {
        this.known.add(this.line);
        this.keep();
      }
      this.line = null;
      this.clock = -PAUSE;
    }
    if (!calm || this.clock < 0) return null;
    const speed = s.speedKmh / 3.6;
    const comes = (metres: number): boolean => metres > speed * LATE && metres < Math.max(NEAR, speed * EARLY);
    this.line = SNOW_LESSONS.find((name) => !this.known.has(name) && (name === 'double' ? hunt.multiplier > 1 : name === 'ghost' ? hunt.lead !== null : comes(hunt.ahead[name]))) ?? null;
    if (this.line) this.clock = 0;
    return this.line;
  }

  private keep(): void {
    try {
      this.store?.setItem(KEY, [...this.known].join(','));
    } catch {
      // As above.
    }
  }
}

/** Which line stands over the road, if any. One after the other: how to drift waits until the snow is explained. */
export function toTeach(s: RaceSnapshot, dt: number, snow: SnowLesson, drift: DriftLesson): 'drift' | SnowThing | null {
  if (s.hunt && !drift.speaking) {
    const thing = snow.update(s, dt);
    if (thing || !snow.done) return thing;
  }
  return drift.update(s, dt) ? 'drift' : null;
}
