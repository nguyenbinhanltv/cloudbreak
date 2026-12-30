import type { RaceSnapshot } from '../core/types';
import type { MapRoad } from './Minimap';

/** Stored on the device: how many more times the line may appear. 0 once a drift has succeeded. */
const KEY = 'vetnang.drift.v1';
/** Who has seen it this often without drifting does not want to. */
const TIMES = 12;
const PER_RACE = 4;
/** In the snow the drift is not what the run is about, and there is more to read. */
const PER_HUNT = 1;

/** A bend worth a drift: the road turns by this much within so many metres. */
const TURN = (26 * Math.PI) / 180;
const REACH = 60;
/** Faster than every car needs for a drift, so that the advice works at once. */
const FAST = 80;
/** Seconds before the bend at which the line appears, and from when on it would come too late to be read. */
const EARLY = 1.9;
const LATE = 1.1;
/** Seconds it stays, and the least pause before the next one. */
const STAY = 4.5;
const PAUSE = 7;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Says how a drift is started whenever a good bend comes near, until the player has done it once. */
export class DriftLesson {
  private left = TIMES;
  private inRace = 0;
  /** Counts down: positive while the line stands, negative during the pause after it. */
  private clock = 0;
  /** Stations at which such bends begin, in order. */
  private bends: number[] = [];

  constructor(private readonly store: Store | null) {
    try {
      const stored = Number(store?.getItem(KEY) ?? TIMES);
      if (stored >= 0 && stored < TIMES) this.left = Math.floor(stored);
    } catch {
      // Private browsing: the lesson begins anew with every visit.
    }
  }

  /** The player has not drifted yet. */
  get open(): boolean {
    return this.left > 0;
  }

  /** The line stands over the road at this moment. */
  get speaking(): boolean {
    return this.clock > 0;
  }

  setRoad({ points, start }: MapRoad): void {
    this.bends = bendsOf(points, start);
  }

  restart(): void {
    this.inRace = 0;
    this.clock = 0;
  }

  /** Every frame of a race. True while the line is to be seen. */
  update(s: RaceSnapshot, dt: number): boolean {
    // Nobody reads about drifting with an avalanche behind them.
    const busy = s.drifting || s.phase !== 'racing' || (s.hunt?.gap ?? null) !== null;
    if (this.clock > 0) {
      this.clock -= dt;
      if (this.clock > 0 && !busy) return true;
      this.clock = -PAUSE;
      return false;
    }
    if (this.clock < 0) this.clock = Math.min(0, this.clock + dt);
    if (this.clock < 0 || !this.left || this.inRace >= (s.hunt ? PER_HUNT : PER_RACE) || busy || s.wrongWay || s.speedKmh < FAST) return false;
    const speed = s.speedKmh / 3.6;
    if (!this.bends.some((at) => at > s.distance + speed * LATE && at < s.distance + speed * EARLY)) return false;
    this.inRace++;
    this.keep(this.left - 1);
    this.clock = STAY;
    return true;
  }

  /** As if the player had never drifted. */
  again(): void {
    this.restart();
    this.keep(TIMES);
  }

  /** The player has finished a drift that was worth something. */
  learnt(): void {
    this.clock = 0;
    if (this.left) this.keep(0);
  }

  private keep(left: number): void {
    this.left = left;
    try {
      this.store?.setItem(KEY, String(left));
    } catch {
      // As above.
    }
  }
}

/** Stations where a bend begins that is worth a drift. */
export function bendsOf(points: MapRoad['points'], start: number): number[] {
  const at: number[] = [];
  const heading: number[] = [];
  let s = start;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][1] - points[i - 1][1];
    let angle = Math.atan2(dx, dz);
    const last = heading[heading.length - 1] ?? angle;
    angle += Math.round((last - angle) / (2 * Math.PI)) * 2 * Math.PI;
    at.push(s);
    heading.push(angle);
    s += Math.hypot(dx, dz);
  }
  const bends: number[] = [];
  let inside = false;
  for (let i = 0, j = 0; i < at.length; i++) {
    while (j < at.length - 1 && at[j] < at[i] + REACH) j++;
    const turns = Math.abs(heading[j] - heading[i]) >= TURN;
    if (turns && !inside) bends.push(at[i]);
    inside = turns;
  }
  return bends;
}
