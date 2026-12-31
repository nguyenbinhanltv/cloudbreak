import type { GameEventMap, GameEventName, VehicleTelemetry } from '../../core/types';
import type { Recording } from './Recording';
import type { ReplayDirector } from './ReplayDirector';
import type { ReplayView } from './views';

/** What the page with the buttons may do with it. */
export interface ReplayControls {
  readonly from: number;
  readonly to: number;
  readonly time: number;
  readonly playing: boolean;
  /** 1 as fast as it was driven. */
  rate: number;
  view: ReplayView;
  toggle(): void;
  seek(time: number): void;
  /** Called with every picture that has moved, and when it stops at the end. */
  onMove: (() => void) | null;
}

/**
 * Plays the recording through the cars that are still on the track: it writes what was into the state that picture and sound
 * read, while the physics rests. What happened goes straight to effects and sound, never over the bus of the game: there it
 * would count again.
 */
export class Replay implements ReplayControls {
  time: number;
  playing = true;
  rate = 1;
  onMove: (() => void) | null = null;
  /** The next thing that happens. */
  private next = 0;

  constructor(
    private readonly recording: Recording,
    private readonly cars: readonly VehicleTelemetry[],
    private readonly player: VehicleTelemetry,
    readonly director: ReplayDirector,
    private readonly o: { happen<K extends GameEventName>(name: K, payload: GameEventMap[K]): void; leap(): void },
  ) {
    this.time = recording.from;
    director.restart();
    this.find();
  }

  get from(): number {
    return this.recording.from;
  }

  get to(): number {
    return this.recording.to;
  }

  get view(): ReplayView {
    return this.director.view;
  }

  set view(view: ReplayView) {
    this.director.view = view;
  }

  toggle(): void {
    // From the end it goes on at the beginning.
    if (!this.playing && this.time >= this.to) {
      this.seek(this.from);
      this.director.restart();
    }
    this.playing = !this.playing;
    this.onMove?.();
  }

  seek(time: number): void {
    this.time = Math.min(this.to, Math.max(this.from, time));
    this.find();
    this.o.leap();
    this.director.cut();
    this.onMove?.();
  }

  /** Every frame. `dt`: seconds of the race that have passed. */
  update(dt: number): void {
    const { recording } = this;
    if (this.playing && dt > 0) {
      this.time = Math.min(recording.to, this.time + dt);
      if (this.time >= recording.to) this.playing = false;
      this.onMove?.();
    }
    recording.show(this.time, this.cars);
    const { moments } = recording;
    while (this.next < moments.length && moments[this.next].time <= this.time) {
      const { name, payload } = moments[this.next++];
      if (name === 'respawn' && (payload as GameEventMap['respawn']).vehicle === this.player.id) this.director.cut();
      this.o.happen(name, payload);
    }
    this.director.update(this.playing ? dt : 0, this.player);
  }

  /** The first moment after the present one. */
  private find(): void {
    const { moments } = this.recording;
    this.next = moments.findIndex((m) => m.time > this.time);
    if (this.next < 0) this.next = moments.length;
  }
}
