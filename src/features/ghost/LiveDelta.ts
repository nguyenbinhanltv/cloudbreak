import { Vector3 } from 'three';
import type { GhostRun } from '../../racing/Ghost';
import type { RoadCoord, RoadPath } from '../../world/RoadPath';

/** Metres from the grid from which on there is something to compare. */
const OFF = 1;

/** How far ahead of a recorded run somebody is at any moment, not only at the checkpoints. */
export class LiveDelta {
  /** How far along the road the recorded run had come at each of its poses. It never goes back. */
  private stations = new Float32Array(0);
  private step = 0;
  /** The pose of the recording that had not yet been where the player is now. */
  private next = 0;
  private furthest = -Infinity;

  /** Learns a run and begins at its start. */
  start(run: GhostRun, path: RoadPath): void {
    this.stations = new Float32Array(run.count);
    this.step = run.step;
    this.next = 0;
    this.furthest = -Infinity;
    const at: RoadCoord = { s: 0, d: 0 };
    const place = new Vector3();
    let s = -Infinity;
    for (let i = 0; i < run.count; i++) {
      run.place(i, place);
      path.project(place.x, place.z, at.s, at);
      // Only the first time counts: whoever is put back comes past the same place twice.
      this.stations[i] = s = Math.max(s, at.s);
    }
  }

  /** Seconds behind it, negative when ahead, for somebody who is at `s` after `time` seconds. Null on the grid, and past its end. */
  at(s: number, time: number): number | null {
    const { stations } = this;
    this.furthest = Math.max(this.furthest, s);
    if (this.furthest < stations[0] + OFF) return null;
    while (this.next < stations.length && stations[this.next] < this.furthest) this.next++;
    const i = this.next;
    if (i === stations.length) return null;
    const before = stations[i - 1];
    return time - this.step * (i - 1 + (this.furthest - before) / (stations[i] - before));
  }
}
