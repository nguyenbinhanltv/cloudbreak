/** One stroke, `in` seconds from now. `level` in decibels below the loudest. */
export interface Stroke {
  in: number;
  sound: 'drum' | 'drumRim';
  level: number;
  rate: number;
}

/** Seconds ahead of the clock for which strokes are handed out, so that a slow picture does not shake the beat. */
const AHEAD = 0.14;
/** Strokes a minute, twice to the beat: with the avalanche far behind, and at the bumper. */
const SLOW = 208;
const FAST = 324;
/** A bar of eight: `B` the middle of the skin, `b` the same softly, `r` the wooden rim, `.` nothing. */
const BARS = ['Bb..Bb..', 'B.rbB.br', 'BrbrBbBb'] as const;
/** From how near on the second and the third are played. */
const NEAR = [0.3, 0.62] as const;

/** The drum that beats while the avalanche is behind the car: the closer it comes, the faster and the denser. */
export class Drums {
  private at = 0;
  private step = 0;
  private bar: string = BARS[0];
  private playing = false;

  /** The strokes that are due from now on and were not handed out yet. `near`: 0 far .. 1 at the bumper, null while nothing comes. */
  due(now: number, near: number | null): readonly Stroke[] {
    if (near === null) {
      this.playing = false;
      return [];
    }
    if (!this.playing || this.at < now - 0.5) {
      this.playing = true;
      this.at = now;
      this.step = 0;
    }
    const out: Stroke[] = [];
    while (this.at < now + AHEAD) {
      // The figure only changes where a bar does.
      if (this.step % 8 === 0) this.bar = BARS[near < NEAR[0] ? 0 : near < NEAR[1] ? 1 : 2];
      const sign = this.bar[this.step % 8];
      if (sign !== '.') out.push({ in: Math.max(0, this.at - now), sound: sign === 'r' ? 'drumRim' : 'drum', level: sign === 'B' ? 0 : sign === 'b' ? -6 : -7, rate: sign === 'b' ? 1.06 : 1 });
      this.step++;
      this.at += 60 / (SLOW + (FAST - SLOW) * near);
    }
    return out;
  }
}
