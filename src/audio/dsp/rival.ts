import { clamp, clamp01, DcBlock, Diffuser, follow, lowpassCoef, mix, Noise, Svf, Wander } from './core';
import { RIVAL_ENGINES } from './engineProfiles';

export interface RivalControls {
  /** 0 idle .. 1 red line. */
  rpm: number;
  throttle: number;
  cut: number;
  /** Pitch factor from relative motion, 1 at rest. */
  doppler: number;
  /** 0..1 rush of air and tyres around the car. */
  air: number;
  /** Index into ENGINE_KINDS. Changing it swaps the engine, which is only inaudible while the voice is faded out. */
  kind: number;
}

const LINE = 1024;
const EVENTS = 32;

/** A rival's engine: one exhaust with two resonators and the rush of the passing car. A fraction of the player's cost. */
export class RivalSynth {
  private readonly noise: Noise;
  private readonly header = new Float32Array(LINE);
  private readonly tip = new Float32Array(LINE);
  private readonly rush: Svf;
  private readonly spread: Diffuser;
  private readonly dc: DcBlock;
  private readonly wobble: Wander;
  private profile = RIVAL_ENGINES[0];
  /** Differences between the cylinders: force, and arrival time in samples. */
  private readonly strength = new Float32Array(16);
  private readonly lag = new Float32Array(16);
  /** Impulses on their way, one slot per sample. */
  private readonly events = new Float32Array(EVENTS);
  private kind = -1;
  private i = 0;
  private firing = 0;
  private cylinder = 0;
  private inc = 0;
  private revs = 0;
  private load = 0;
  private flapCoef = 0.1;
  private airGain = 0;
  private p1 = 0;
  private p2 = 0;
  private p3 = 0;
  private headerLoss = 0;
  private tipLoss = 0;
  private f1 = 0;
  private f2 = 0;
  private rad = 0;

  constructor(private readonly fs: number, seed = 11) {
    this.noise = new Noise(seed);
    this.rush = new Svf(fs, 700, 0.6);
    this.spread = new Diffuser(fs, [0.9, 2.2, 4.4], 0.5);
    this.dc = new DcBlock(fs, 30);
    this.wobble = new Wander(this.noise, 5, 375);
  }

  render(out: Float32Array, c: RivalControls): void {
    const { fs, noise } = this;
    const n = out.length;
    const blocks = fs / n;
    this.i &= 0xffffff;
    if (c.kind !== this.kind) this.swap(c.kind);
    const p = this.profile;
    this.load += (clamp01(c.throttle) * (1 - clamp01(c.cut)) - this.load) * follow(0.045, blocks);
    const target = (p.idle + (p.redline - p.idle) * clamp(c.rpm, 0, 1.02)) * c.doppler * (1 + 0.003 * this.wobble.step());
    if (this.revs === 0) this.revs = target;
    this.revs += (target - this.revs) * follow(0.02, blocks);
    const r = clamp01(c.rpm);
    const incTo = (this.revs / 120) * (p.order.length / fs);
    if (this.inc === 0) this.inc = incTo;
    const dInc = (incTo - this.inc) / n;
    const load = this.load;
    const period = 2 / incTo;
    const cFront = 1 - Math.exp(-1 / (mix(0.0002, 0.00006, load) * fs));
    const cPulse = 1 - Math.exp(-1 / clamp(0.15 * period, 0.00035 * fs, 0.0011 * fs));
    const sound = mix(470, 580, load);
    const headerDelay = Math.round(((2 * p.header) / sound) * fs);
    const tipDelay = Math.min(LINE - 1, Math.round(((2 * (p.tip + 0.35)) / sound) * fs));
    const flapTo = lowpassCoef(700 * p.bright * 7 ** clamp01(0.15 + load * (0.45 + 0.4 * r)), fs);
    const dFlap = (flapTo - this.flapCoef) / n;
    const kLoss = lowpassCoef(3000, fs);
    const kRad = lowpassCoef(260, fs);
    const level = p.level * (0.5 + 0.5 * r);
    const dAir = (c.air - this.airGain) / n;
    this.rush.set(420 + 900 * c.air, 0.6);
    const power = (0.4 + 0.6 * load) * (1.35 / cPulse);

    for (let s = 0; s < n; s++) {
      const i = this.i++;
      this.inc += dInc;
      this.firing += this.inc;
      if (this.firing >= 1) {
        this.firing -= 1;
        const k = this.cylinder;
        const at = i - this.firing / this.inc + this.lag[k];
        const slot = Math.floor(at);
        this.cylinder = (k + 1) % p.order.length;
        // One side a little weaker than the other brings out the lower octave.
        const hit = power * this.strength[k] * (p.order[k] ? p.farSide : 1) * (1 + (0.05 + 0.12 * (1 - load)) * noise.bell());
        this.events[slot & (EVENTS - 1)] += hit * (1 - at + slot);
        this.events[(slot + 1) & (EVENTS - 1)] += hit * (at - slot);
      }
      const x = this.events[i & (EVENTS - 1)];
      this.events[i & (EVENTS - 1)] = 0;
      this.p1 += cPulse * (x - this.p1);
      this.p2 += cFront * (this.p1 - this.p2);
      this.p3 += cFront * (this.p2 - this.p3);
      const white = noise.white();
      this.headerLoss += kLoss * (this.header[(i - headerDelay) & (LINE - 1)] - this.headerLoss);
      const pipe = this.p3 * (1 + 0.16 * white) - 0.4 * this.headerLoss;
      this.header[i & (LINE - 1)] = pipe;
      this.flapCoef += dFlap;
      this.f1 += this.flapCoef * (pipe - this.f1);
      this.f2 += this.flapCoef * (this.f1 - this.f2);
      this.tipLoss += kLoss * (this.tip[(i - tipDelay) & (LINE - 1)] - this.tipLoss);
      const end = this.f2 + 0.45 * this.tipLoss;
      this.tip[i & (LINE - 1)] = end;
      this.rad += kRad * (end - this.rad);
      this.airGain += dAir;
      this.rush.step(white);
      out[s] = this.dc.step(this.spread.step(end - 0.9 * this.rad)) * level + this.airGain * 0.26 * this.rush.band;
    }
  }

  private swap(kind: number): void {
    this.kind = kind;
    this.profile = RIVAL_ENGINES[Math.abs(Math.round(kind)) % RIVAL_ENGINES.length];
    for (let k = 0; k < this.strength.length; k++) {
      this.strength[k] = 1 + this.profile.unevenness * this.noise.white();
      this.lag[k] = this.fs * (0.0001 + 0.00045 * this.profile.unevenness * this.noise.white());
    }
    this.cylinder = 0;
    this.revs = 0;
    this.inc = 0;
  }
}
