import type { GameEventMap } from '../../core/types';

/** One stretch of the road between two checkpoints: how long it took, and against the same stretch of the best run. */
export interface Sector {
  time: number;
  delta: number | null;
}

/** Turns times and gaps since the start into those of each stretch alone. */
export class Sectors {
  private time = 0;
  private delta = 0;

  restart(): void {
    this.time = this.delta = 0;
  }

  /** `time` since the start, `delta` against the best run at the same place, null without one. */
  pass({ time, delta }: Pick<GameEventMap['checkpoint'], 'time' | 'delta'>): Sector {
    const sector = { time: time - this.time, delta: delta === null ? null : delta - this.delta };
    this.time = time;
    this.delta = delta ?? 0;
    return sector;
  }
}
