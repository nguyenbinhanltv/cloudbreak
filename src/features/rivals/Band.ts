import type { Vehicle } from '../../vehicle/Vehicle';
import type { Temper } from './Temper';

/** Seconds of driving between a rival and the player up to which nothing changes, and from which on it is as much as it gets. */
const NEAR = 3;
const FAR = 9;
/** Share of the speed in bends: rivals far behind try harder than those far ahead let go. */
const HARDER = 0.022;
const EASIER = 0.03;
/** Metres before the finish where it ends: a race is decided by driving. */
const HOME = 700;

/**
 * Holds a field together: rivals far ahead of the player take the bends a little easier, those far behind a little faster. It
 * changes how much of the tyres a driver uses, never what a car can do. Quick races only.
 */
export class Band {
  constructor(
    private readonly rivals: readonly { vehicle: Vehicle; temper: Temper }[],
    private readonly player: Vehicle,
    private readonly length: number,
  ) {}

  update(dt: number, racing: boolean): void {
    const me = this.player.physics;
    for (let i = 0; i < this.rivals.length; i++) {
      const { vehicle, temper } = this.rivals[i];
      const { s, speed } = vehicle.physics;
      const gap = (s - me.s) / Math.max(20, speed);
      const share = Math.min(1, Math.max(0, (Math.abs(gap) - NEAR) / (FAR - NEAR)));
      const wanted = !racing || Math.max(s, me.s) > this.length - HOME ? 0 : gap > 0 ? -EASIER * share : HARDER * share;
      temper.effort += (wanted - temper.effort) * Math.min(1, 0.5 * dt);
    }
  }
}
