import type { RaceManager } from '../../racing/RaceManager';
import type { Place, SessionFeature } from '../SessionFeatures';

/** Metres a second at which a spring gives way before the view feels it, and at which it feels all of it. */
const SOFT = 0.5;
const HARD = 1.8;
/** Seconds between two jolts: a rough stretch is not a drill. */
const REST = 0.15;

/** The view trembles while the car rubs along a barrier, and twitches when a wheel hits an edge in the road. */
export class RoadFeel implements SessionFeature {
  private readonly before = [0, 0, 0, 0];
  private rest = 0;
  private fresh = true;

  constructor(private readonly place: Place) {}

  start(): void {
    this.fresh = true;
    this.rest = 0;
  }

  update(dt: number, race: RaceManager, aside: boolean): void {
    if (dt <= 0) return;
    const { wheels, scraping, speed, grounded } = race.player.telemetry;
    let jolt = 0;
    for (let i = 0; i < 4; i++) {
      const now = wheels[i].suspension;
      if (!this.fresh && wheels[i].contact) jolt = Math.max(jolt, Math.abs(now - this.before[i]) / dt);
      this.before[i] = now;
    }
    this.fresh = aside;
    this.rest -= dt;
    if (aside) return;
    const { chase } = this.place;
    if (scraping > 0) chase.rumble(0.8 * Math.min(1, scraping) * Math.min(1, speed / 20), dt);
    // A landing has a movement of its own.
    if (jolt < SOFT || this.rest > 0 || !grounded) return;
    this.rest = REST;
    chase.hit(3 + 3 * Math.min(1, (jolt - SOFT) / (HARD - SOFT)));
  }

  dispose(): void {
    // Nothing of its own.
  }
}
