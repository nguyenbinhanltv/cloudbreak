import type { EventSink, TrackRecord, VehicleTelemetry } from '../core/types';
import type { RoadPath } from '../world/RoadPath';
import { headingOf } from '../camera/ChaseCamera';
import { wrapAngle } from '../camera/springs';

/** Split times, zone changes and wrong-way detection for the player. */
export class CheckpointSystem {
  readonly splits: number[] = [];
  wrongWay = false;
  zoneId = '';
  /** Station to put the car back at after a respawn. */
  safeS = 0;

  private next = 0;
  private wrongFor = 0;

  constructor(
    private readonly path: RoadPath,
    private readonly events: EventSink,
    private readonly best: TrackRecord | null,
  ) {}

  update(dt: number, t: VehicleTelemetry, time: number): void {
    const points = this.path.def.checkpoints;
    while (this.next < points.length && t.s >= points[this.next]) {
      this.splits.push(time);
      const reference = this.best?.splits[this.next];
      this.events.emit('checkpoint', {
        index: this.next,
        total: points.length,
        time,
        delta: reference === undefined ? null : time - reference,
      });
      this.next++;
    }
    const zone = this.path.zoneAt(t.s);
    if (zone.id !== this.zoneId) {
      this.zoneId = zone.id;
      this.events.emit('zone', { id: zone.id, name: zone.name });
    }
    if (t.grounded) this.safeS = t.s;

    const off = Math.abs(wrapAngle(headingOf(t.quaternion) - this.path.lookup(this.path.heading, t.s)));
    const wrong = (off > 1.9 && t.forwardSpeed > 2.5) || (off > 2.4 && t.speed < 2.5);
    this.wrongFor = wrong ? Math.min(1.2, this.wrongFor + dt) : Math.max(0, this.wrongFor - dt * 3);
    this.warn(this.wrongWay ? this.wrongFor > 0.05 : this.wrongFor > 0.9);
  }

  /** The car was put back on the road and points the right way again. */
  turnedRound(): void {
    this.wrongFor = 0;
    this.warn(false);
  }

  private warn(active: boolean): void {
    if (active === this.wrongWay) return;
    this.wrongWay = active;
    this.events.emit('wrongWay', { active });
  }
}
