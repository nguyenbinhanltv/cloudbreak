import { follow } from './core';

const LOOK = 96;
const LINE = 128;

/**
 * Last stage before the speakers. A slow, shallow compressor holds the mix together, then a look-ahead limiter
 * keeps every sample at or below the ceiling without distorting it.
 */
export class Limiter {
  /** Current gain reduction as a factor, 1 = none. */
  reduction = 1;
  private readonly left = new Float32Array(LINE);
  private readonly right = new Float32Array(LINE);
  /** Monotonic queue of the smallest gains inside the look-ahead window. */
  private readonly queueGain = new Float32Array(LINE * 2);
  private readonly queueAt = new Float64Array(LINE * 2);
  private head = 0;
  private tail = 0;
  private readonly window = new Float32Array(LOOK);
  private sum = LOOK;
  private held = 1;
  private energy = 0;
  private glue = 1;
  private i = 0;
  private readonly kRelease: number;

  constructor(private readonly fs: number, private readonly ceiling = 0.89, private readonly threshold = 0.2) {
    this.window.fill(1);
    this.kRelease = follow(0.11, fs);
  }

  process(inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array): void {
    const { left, right, window, queueGain, queueAt, ceiling } = this;
    const n = outL.length;
    const size = LINE * 2;

    let power = 0;
    for (let s = 0; s < n; s++) power += inL[s] * inL[s] + inR[s] * inR[s];
    power /= 2 * n;
    const blocks = this.fs / n;
    this.energy += (power - this.energy) * follow(power > this.energy ? 0.03 : 0.3, blocks);
    const rms = Math.sqrt(this.energy);
    // Two to one above the threshold.
    const glueTo = rms > this.threshold ? Math.sqrt(this.threshold / rms) : 1;
    const dGlue = (glueTo - this.glue) / n;

    for (let s = 0; s < n; s++) {
      const i = this.i++;
      this.glue += dGlue;
      const l = inL[s] * this.glue;
      const r = inR[s] * this.glue;
      const peak = Math.max(Math.abs(l), Math.abs(r));
      const need = peak > ceiling ? ceiling / peak : 1;
      // Smallest gain needed by any sample still in the delay line.
      while (this.tail > this.head && queueGain[(this.tail - 1) % size] >= need) this.tail--;
      queueGain[this.tail % size] = need;
      queueAt[this.tail % size] = i;
      this.tail++;
      if (queueAt[this.head % size] <= i - LOOK) this.head++;
      const least = queueGain[this.head % size];
      this.held = Math.min(least, this.held + (1 - this.held) * this.kRelease);
      // Averaging over the window turns the steps into ramps that arrive exactly in time.
      const slot = i % LOOK;
      this.sum += this.held - window[slot];
      window[slot] = this.held;
      const gain = Math.min(this.sum / LOOK, 1);
      const back = (i - LOOK + 1) & (LINE - 1);
      const dl = left[back];
      const dr = right[back];
      left[i & (LINE - 1)] = l;
      right[i & (LINE - 1)] = r;
      outL[s] = dl * gain;
      outR[s] = dr * gain;
      this.reduction = gain * this.glue;
    }
    // Rounding would let the running sum drift over hours.
    if ((this.i & 0xffff) < n) this.sum = window.reduce((a, b) => a + b, 0);
    if (this.head > 1e8) {
      this.tail -= this.head - (this.head % size);
      this.head %= size;
    }
  }
}
