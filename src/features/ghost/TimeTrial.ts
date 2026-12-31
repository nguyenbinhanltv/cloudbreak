import type { GhostRun } from '../../racing/Ghost';
import type { RaceManager } from '../../racing/RaceManager';
import type { Place, SessionFeature } from '../SessionFeatures';
import { LiveDelta } from './LiveDelta';
import { RunRecorder } from './RunRecorder';

/** The time trial: runs are written down with what the car does, in a seventh of the room, and the gap to the best one is always there. */
export class TimeTrial implements SessionFeature {
  private readonly delta = new LiveDelta();
  private room: RunRecorder | null = null;
  private running = false;

  constructor(private readonly place: Place) {}

  /** For the run that begins now. */
  recorder(): RunRecorder {
    this.room ??= new RunRecorder();
    this.room.start();
    return this.room;
  }

  start(race: RaceManager, _soak: number, run: GhostRun | null): void {
    this.running = run !== null && race.config.mode === 'timeTrial';
    if (this.running) this.delta.start(run!, this.place.path);
  }

  update(_dt: number, race: RaceManager): void {
    if (!this.running || race.phase !== 'racing' || race.time < 0) return;
    race.snapshot.delta = this.delta.at(race.player.physics.s, race.time);
  }

  dispose(): void {
    this.room = null;
  }
}
