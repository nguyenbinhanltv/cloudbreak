import { type Noise, smoothstep, TAU } from './core';

/** A cicada far up in the trees: a buzzing band that swells and rests. */
export class Cicada {
  level = 0;
  private wait: number;
  private t = 0;
  private length = 8;
  private pace = 3;
  private phase = 0;
  private beat = 0;
  private smooth = 0;

  constructor(private readonly noise: Noise, private readonly fs: number, private readonly hz: number, private readonly rate: number, readonly pan: number) {
    this.wait = noise.range(0, 9);
  }

  advance(dt: number): void {
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0) { this.t = 0; this.length = this.noise.range(6, 15); this.pace = this.noise.range(2.4, 6.5); }
      this.level = 0;
      return;
    }
    this.t += dt;
    const swell = 0.62 + 0.38 * Math.sin(this.t * this.pace);
    this.level = smoothstep(0, 2.2, this.t) * smoothstep(this.length, this.length - 2.5, this.t) * swell;
    if (this.t > this.length) this.wait = this.noise.range(3, 12);
  }

  step(white: number): number {
    this.smooth += 0.02 * (white - this.smooth);
    this.phase += (this.hz * (0.985 + 0.02 * this.level + 0.3 * this.smooth)) / this.fs;
    this.beat += this.rate / this.fs;
    if (this.phase >= 1) this.phase -= 1;
    if (this.beat >= 1) this.beat -= 1;
    const pulse = 4 * this.beat * (1 - this.beat);
    return Math.sin(TAU * this.phase) * pulse * pulse * this.level;
  }
}

/** Damped sine for water drops and rail joints. */
export class Ping {
  private re = 0;
  private im = 0;
  private cos = 1;
  private sin = 0;
  private bend = 0;
  private hz = 0;

  constructor(private readonly fs: number) {}

  /** `bend` > 0 lets the pitch rise while it rings, as in a drop falling into water. */
  strike(hz: number, seconds: number, gain: number, bend = 0): void {
    this.hz = hz;
    this.bend = bend;
    const d = Math.exp(-1 / (seconds * this.fs));
    this.cos = d * Math.cos((TAU * hz) / this.fs);
    this.sin = d * Math.sin((TAU * hz) / this.fs);
    this.im += gain;
  }

  get silent(): boolean {
    return Math.abs(this.re) + Math.abs(this.im) < 1e-6;
  }

  control(): void {
    if (this.bend === 0) return;
    const d = Math.hypot(this.cos, this.sin);
    this.hz *= 1 + this.bend;
    this.cos = d * Math.cos((TAU * this.hz) / this.fs);
    this.sin = d * Math.sin((TAU * this.hz) / this.fs);
  }

  step(): number {
    const re = this.re * this.cos - this.im * this.sin;
    this.im = this.re * this.sin + this.im * this.cos;
    this.re = re;
    return re;
  }
}
