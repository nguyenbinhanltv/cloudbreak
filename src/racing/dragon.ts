import type { RoadPath } from '../world/RoadPath';

/**
 * Something sleeps under the snow of the pass, and the car wakes it. First only a back shows beside the road; over Heaven's
 * Gate it leaps across and its body is a gate to drive through; before the hairpin it comes back; its eyes are in the
 * avalanche. Whoever gets away from that sees it fly off, and it leaves a scale of ice behind. Made up for this game.
 * Where it is and what it brings follows from the car alone, so the snow of a day stays as it was.
 */
export const DRAGON = {
  /** Stations of the car at which it comes up beside the road. */
  first: 424,
  again: 2262,
  /** Where its body stands over the road, between two rows of heaps. */
  gate: 1837,
  /** Seconds before the car gets there at which it leaves the snow. */
  lead: 5,
  /** From the head to where the body ends, metres. */
  length: 45,
  /** Metres behind the end of the avalanche at which the scale hangs over the road. */
  scale: 120,
  /** Metres before it from which on it comes to meet the car. */
  calls: 45,
} as const;

/** How many of its scales somebody can have, one a day. With each the cloud behind the car grows. */
export const SCALES = 7;

/** One point of its way: station, metres to the right of the middle, metres over the road. */
type Point = readonly [s: number, d: number, up: number];
export type Spot = { x: number; y: number; z: number };

const FINE = 16;

/** A way through the air and the snow that stays where it is while the dragon runs along it, by metres from its beginning. */
export class Course {
  readonly length: number;
  private readonly at: Float64Array;
  private readonly far: Float64Array;

  constructor(path: RoadPath, private readonly points: readonly Point[]) {
    const nodes = points.map(([s, d, up]) => {
      const spot = { x: 0, y: 0, z: 0 };
      path.toWorld(s, d, spot);
      // The road leans in a bend, the air over it does not.
      const middle = { x: 0, y: 0, z: 0 };
      path.toWorld(s, 0, middle);
      return [spot.x, middle.y + up, spot.z];
    });
    const count = (nodes.length - 1) * FINE + 1;
    this.at = new Float64Array(count * 3);
    this.far = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const k = Math.min(nodes.length - 2, Math.floor(i / FINE));
      const t = i / FINE - k;
      const [a, b, c, e] = [nodes[Math.max(0, k - 1)], nodes[k], nodes[k + 1], nodes[Math.min(nodes.length - 1, k + 2)]];
      for (let q = 0; q < 3; q++) this.at[i * 3 + q] = b[q] + 0.5 * t * (c[q] - a[q] + t * (2 * a[q] - 5 * b[q] + 4 * c[q] - e[q] + t * (3 * (b[q] - c[q]) + e[q] - a[q])));
      if (i) this.far[i] = this.far[i - 1] + Math.hypot(this.at[i * 3] - this.at[i * 3 - 3], this.at[i * 3 + 1] - this.at[i * 3 - 2], this.at[i * 3 + 2] - this.at[i * 3 - 1]);
    }
    this.length = this.far[count - 1];
  }

  /** Metres from the beginning to the given point of the list. */
  to(point: number): number {
    return this.far[point * FINE];
  }

  /** Metres at which it passes a station for the first time. Only for a way that runs along the road. */
  passes(s: number): number {
    const { points } = this;
    const k = points.findIndex((p) => p[0] > s);
    if (k < 1) return k < 0 ? this.length : 0;
    const [a, b] = [points[k - 1][0], points[k][0]];
    return this.to(k - 1) + (this.to(k) - this.to(k - 1)) * ((s - a) / (b - a));
  }

  /** Before its beginning and behind its end it goes straight on. */
  spot(metres: number, out: Spot): void {
    const { far, at } = this;
    let [lo, hi] = [0, far.length - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (far[mid] > metres) hi = mid;
      else lo = mid;
    }
    const f = (metres - far[lo]) / (far[hi] - far[lo]);
    out.x = at[lo * 3] + (at[hi * 3] - at[lo * 3]) * f;
    out.y = at[lo * 3 + 1] + (at[hi * 3 + 1] - at[lo * 3 + 1]) * f;
    out.z = at[lo * 3 + 2] + (at[hi * 3 + 2] - at[lo * 3 + 2]) * f;
  }
}

/** Beside the road, `side` of it, up and down like a dolphin. `rises`: how high the middle of its body comes at each hump. */
function swim(path: RoadPath, from: number, side: number, away: number, rises: readonly number[]): Point[] {
  const points: Point[] = [[from - 30, 0, -14], [from - 12, 0, -7]];
  const WAVE = 32;
  for (let k = 0; k < rises.length; k++) points.push([from + k * WAVE, 0, rises[k]], [from + (k + 0.5) * WAVE, 0, -3.4]);
  const end = from + (rises.length - 0.5) * WAVE;
  points.push([end + 14, 0, -9], [end + 34, 0, -16]);
  return points.map(([s, , up]) => [s, side * (path.lookup(side < 0 ? path.halfLeft : path.halfRight, s) + away), up]);
}

/** Out of the slope on the left, over the road, and into the snow on the right, towards those who come. */
const leap = (s: number): Point[] => [
  [s + 48, -43, -30], [s + 40, -34, -16], [s + 32, -24, -4], [s + 23, -16, 3.6], [s + 12, -8.6, 7.6], [s, 0, 8.9], [s - 9, 7.3, 7], [s - 17, 12, 2.6], [s - 26, 15.5, -6], [s - 34, 17.5, -17],
];
/** Which of them is over the road. */
const TOP = 5;

/** Out of the avalanche, past the car over the valley on its left, and up over the clouds. */
const leave = (s: number): Point[] => [
  [s - 62, -1, -5], [s - 48, -2, 0.5], [s - 34, -5.5, 3.6], [s - 10, -10.5, 4], [s + 30, -12, 3.4], [s + 70, -13.5, 3.8], [s + 110, -17, 5.4], [s + 150, -23, 8.5], [s + 190, -32, 14], [s + 235, -46, 23], [s + 290, -68, 38], [s + 360, -104, 62], [s + 440, -155, 98],
];

export type Act = 'sleeps' | 'swims' | 'leaps' | 'hunts' | 'leaves';

/** What it does, and how far its head has come. */
export class DragonRun {
  act: Act = 'sleeps';
  /** Metres of its head along `course`. */
  head = 0;
  /** Metres a second. */
  speed = 0;
  course: Course;
  /** The scale it leaves: where it hangs, and the time at which the car had it, -1 before. */
  readonly scale: { s: number; d: number; caught: number } = { s: Infinity, d: 0, caught: -1 };
  /** Whether the car came under it while it stood over the road. Null before that. */
  passed: boolean | null = null;

  private readonly courses: readonly [first: Course, gate: Course, again: Course, away: Course];
  /** Which of its first three turns comes next. */
  private turn = 0;
  /** Metres on the first and the third way between the head and the car that it tries to keep. */
  private ahead = 0;
  private readonly over: number;

  constructor(path: RoadPath, private readonly ends: number) {
    const { first, again, gate } = DRAGON;
    this.courses = [
      new Course(path, swim(path, first + 36, -1, 1.9, [1.6, 3.6, 4.4, 1])),
      new Course(path, leap(gate)),
      new Course(path, swim(path, again + 34, 1, 2.4, [3, 4.8, 1.4])),
      new Course(path, leave(ends)),
    ];
    this.over = this.courses[1].to(TOP);
    this.course = this.courses[0];
  }

  /** 0..1 how much of the body has come over the road, for the gate; null while there is none. */
  get gate(): number | null {
    return this.act === 'leaps' ? (this.head - this.over) / DRAGON.length : null;
  }

  private begin(act: Act, course: number, head: number, speed: number): void {
    this.act = act;
    this.course = this.courses[course];
    this.head = head;
    this.speed = speed;
  }

  /** `front`: station of the nose of the car. Returns what has just happened. */
  update(dt: number, s: number, front: number, speed: number, hunting: boolean): 'swims' | 'leaps' | 'gate' | 'missed' | null {
    const { first, again, gate, lead, length } = DRAGON;
    let news: ReturnType<DragonRun['update']> = null;
    const due = [first, gate - Math.max(45, speed * lead), again][this.turn];
    if (s >= due) {
      const turn = this.turn++;
      // Whoever is put back on the road behind it has missed it.
      if (s < due + 60) {
        if (turn === 1) this.begin('leaps', 1, 6, 24);
        else {
          this.ahead = 18;
          this.begin('swims', turn, this.courses[turn].passes(s + 12), speed + 4);
        }
        news = turn === 1 ? 'leaps' : 'swims';
      }
    }
    if (hunting) this.act = 'hunts';
    else if (this.act === 'hunts') this.act = 'sleeps';
    if (this.act === 'swims') {
      // It races the car, and wins.
      this.ahead = Math.min(46, this.ahead + 9 * dt);
      const want = speed + 1.6 * (this.course.passes(s + this.ahead) - this.head);
      this.speed += (Math.min(70, Math.max(14, want)) - this.speed) * (1 - Math.exp(-dt / 0.25));
    } else if (this.act === 'leaps' && this.passed === null) {
      // It waits for the car as far as a dragon can: most of it is over when the car comes.
      const time = Math.max(0.15, (gate - front) / Math.max(6, speed));
      const want = (this.over + 0.74 * length - this.head) / time;
      this.speed += (Math.min(34, Math.max(11, want)) - this.speed) * (1 - Math.exp(-dt / 0.3));
      if (front >= gate) {
        const u = this.gate!;
        this.passed = u > 0 && u < 1;
        news = this.passed ? 'gate' : 'missed';
      }
    } else if (this.act === 'leaps') this.speed += (30 - this.speed) * (1 - Math.exp(-dt / 0.4));
    else if (this.act === 'leaves') this.speed += (Math.max(60, speed + 31) - this.speed) * (1 - Math.exp(-dt / 0.5));
    if (this.act !== 'sleeps' && this.act !== 'hunts') {
      this.head += this.speed * dt;
      if (this.head > this.course.length + length + 8) this.act = 'sleeps';
    }
    return news;
  }

  /** The car has got away: it shoots out of the snow at `from`, and lets go of a scale. */
  leave(from: number, speed: number): void {
    this.begin('leaves', 3, this.courses[3].passes(from), speed + 16);
    this.scale.s = this.ends + DRAGON.scale;
  }

  /** The scale comes to meet the car. True when it has just been caught. */
  reach(dt: number, time: number, front: number, d: number): boolean {
    const { scale } = this;
    if (scale.caught >= 0 || front < scale.s - DRAGON.calls) return false;
    scale.d += Math.max(-11 * dt, Math.min(11 * dt, d - scale.d));
    if (front < scale.s) return false;
    scale.caught = time;
    return true;
  }
}
