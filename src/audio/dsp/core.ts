/**
 * Building blocks shared by every synth. Plain TypeScript without Web Audio types, so the same code runs in the
 * audio worklet, on the main thread (one-shot buffers) and in Node (tests).
 */

export const TAU = Math.PI * 2;

export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 0 below `a`, 1 above `b`, smooth in between. Also works with a > b. */
export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Per-step coefficient of a one-pole follower that covers 63 % of a step in `seconds`. */
export const follow = (seconds: number, stepsPerSecond: number): number => 1 - Math.exp(-1 / (seconds * stepsPerSecond));

/** Coefficient of a one-pole low-pass at `hz`. */
export const lowpassCoef = (hz: number, fs: number): number => 1 - Math.exp((-TAU * hz) / fs);

export const midi = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/** Cheap curve with the shape of tanh: linear for small values, never beyond ±1. */
export function softClip(x: number): number {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const q = x * x;
  return (x * (27 + q)) / (27 + 9 * q);
}

/** Seeded linear congruential generator, one multiply per value. */
export class Noise {
  private state: number;

  constructor(seed: number) {
    this.state = (Math.imul(seed, 0x9e3779b1) ^ 0x5bd1e995) | 0;
    for (let i = 0; i < 8; i++) this.white();
  }

  /** Uniform in -1..1. */
  white(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) | 0;
    return this.state * 4.656612873077393e-10;
  }

  /** Uniform in 0..1. */
  unit(): number {
    return this.white() * 0.5 + 0.5;
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.unit();
  }

  /** Bell-shaped, standard deviation 1, never beyond ±3. */
  bell(): number {
    return this.white() + this.white() + this.white();
  }
}

/** Random value that wanders smoothly around 0 (standard deviation about 1). Step it once per block. */
export class Wander {
  private a = 0;
  private b = 0;
  private readonly k: number;
  private readonly gain: number;

  constructor(private readonly noise: Noise, hz: number, stepsPerSecond: number) {
    this.k = lowpassCoef(hz, stepsPerSecond);
    this.gain = 3.46 / Math.sqrt(this.k);
  }

  step(): number {
    this.a += this.k * (this.noise.white() * this.gain - this.a);
    this.b += this.k * (this.a - this.b);
    return this.b;
  }
}

/** Trapezoidal state variable filter. Keeps still when its frequency moves, which plain biquads do not. */
export class Svf {
  low = 0;
  /** Scaled so that the peak has gain 1. */
  band = 0;
  high = 0;
  private z1 = 0;
  private z2 = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private k = 1;

  constructor(private readonly fs: number, hz = 1000, q = 0.707) {
    this.set(hz, q);
  }

  set(hz: number, q: number): this {
    const g = Math.tan((Math.PI * Math.min(hz, this.fs * 0.45)) / this.fs);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
    return this;
  }

  step(x: number): void {
    const v3 = x - this.z2;
    const v1 = this.a1 * this.z1 + this.a2 * v3;
    const v2 = this.z2 + this.a2 * this.z1 + this.a3 * v3;
    this.z1 = 2 * v1 - this.z1;
    this.z2 = 2 * v2 - this.z2;
    this.low = v2;
    this.band = this.k * v1;
    this.high = x - this.k * v1 - v2;
  }
}

/** Removes slow offsets: a gentle first-order high-pass. */
export class DcBlock {
  private x1 = 0;
  private y1 = 0;
  private readonly r: number;

  constructor(fs: number, hz = 18) {
    this.r = Math.exp((-TAU * hz) / fs);
  }

  step(x: number): number {
    this.y1 = x - this.x1 + this.r * this.y1;
    this.x1 = x;
    return this.y1;
  }
}

/**
 * Short chain of all-pass filters: keeps the spectrum but spreads every pulse over a few milliseconds, the way
 * ground, body and surroundings do. Without it a pulse train sounds like a synth next to a microphone.
 */
export class Diffuser {
  private readonly line = new Float32Array(1024);
  private readonly d1: number;
  private readonly d2: number;
  private readonly d3: number;
  private i = 0;

  constructor(fs: number, ms: readonly [number, number, number], private readonly g: number) {
    [this.d1, this.d2, this.d3] = ms.map((v) => Math.round((v / 1000) * fs)) as [number, number, number];
  }

  step(x: number): number {
    // Three delay lines share one buffer, in separate regions of 256, 256 and 512 samples.
    const { line, g } = this;
    const i = this.i++;
    const a = line[(i - this.d1) & 255];
    const va = x - g * a;
    line[i & 255] = va;
    const y1 = a + g * va;
    const b = line[256 + ((i - this.d2) & 255)];
    const vb = y1 - g * b;
    line[256 + (i & 255)] = vb;
    const y2 = b + g * vb;
    const c = line[512 + ((i - this.d3) & 511)];
    const vc = y2 - g * c;
    line[512 + (i & 511)] = vc;
    return c + g * vc;
  }
}
