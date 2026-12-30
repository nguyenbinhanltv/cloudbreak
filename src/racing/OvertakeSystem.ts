import type { EventSink } from '../core/types';
import type { Vehicle } from '../vehicle/Vehicle';

/** Metres along the road from one car to the other: clear of each other, and well past. */
const CLEAR = 4.7;
const PAST = 7;
/** Seconds before the same two cars can pay again, so that trading places all the way down a straight earns little. */
const REST = 6;
/** Slower cars than this, m/s, are standing in the way rather than racing. */
const RACING_SPEED = 12;
/** A near miss: this little air between the doors, at this much more speed. */
const MISS_GAP = 0.75;
const MISS_SPEED = 8;
const MISS_ENERGY = 6;
/** Energy for passing door to door, and with a lane or more in between. */
const CLOSE_ENERGY = 14;
const WIDE_ENERGY = 6;

/** One car's view of another one. */
interface Watch {
  /** Metres it is ahead of the other, in the step before. */
  lead: number;
  /** It has been clearly behind and may complete a pass. */
  chasing: boolean;
  /** Least air between the two cars while side by side, metres. */
  gap: number;
  touched: boolean;
  rest: number;
}

/** Pays boost energy for passing: more for less room, nothing for leaning on the other car. Same rules for everybody. */
export class OvertakeSystem {
  private watches: Watch[] = [];

  constructor(private readonly events: EventSink) {}

  reset(): void {
    this.watches = [];
  }

  /** Call once per physics step, after the collisions. */
  update(dt: number, cars: readonly Vehicle[]): void {
    const n = cars.length;
    if (this.watches.length !== n * n) {
      this.watches = Array.from({ length: n * n }, () => ({ lead: NaN, chasing: false, gap: Infinity, touched: false, rest: 0 }));
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) this.follow(this.watches[i * n + j], cars[i], cars[j], dt);
  }

  private follow(w: Watch, me: Vehicle, other: Vehicle, dt: number): void {
    const a = me.physics;
    const b = other.physics;
    const before = w.lead;
    const lead = (w.lead = a.s - b.s);
    w.rest = Math.max(0, w.rest - dt);
    // Somebody was put back on the road.
    if (!(Math.abs(lead - before) < 3)) w.chasing = false;
    if (lead < -CLEAR) {
      w.chasing = true;
      w.touched = false;
      w.gap = Infinity;
      return;
    }
    if (!w.chasing) return;
    if (lead < CLEAR) {
      w.gap = Math.min(w.gap, Math.abs(a.d - b.d) - a.halfWidth - b.halfWidth);
      if (a.bump > 1 && b.bump > 1) w.touched = true;
      const faster = a.roadSpeed - b.roadSpeed;
      if (before < 0 && lead >= 0 && faster > MISS_SPEED && w.gap < MISS_GAP && !w.touched && w.rest === 0) {
        this.pay(me, 'nearMiss', MISS_ENERGY, w.gap);
      }
    } else if (lead > PAST) {
      w.chasing = false;
      if (w.rest === 0 && !w.touched && a.roadSpeed > RACING_SPEED && b.roadSpeed > RACING_SPEED * 0.5) {
        w.rest = REST;
        const room = Math.min(1, Math.max(0, w.gap - 0.5) / 2.5);
        this.pay(me, 'overtake', CLOSE_ENERGY + (WIDE_ENERGY - CLOSE_ENERGY) * room, w.gap);
      }
    }
  }

  private pay(who: Vehicle, kind: 'overtake' | 'nearMiss', energy: number, gap: number): void {
    who.addEnergy(energy);
    this.events.emit('reward', { vehicle: who.id, kind, energy, value: Math.max(0, gap) });
  }
}
