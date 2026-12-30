import { clamp, clamp01, DcBlock, Diffuser, follow, lowpassCoef, mix, Noise, smoothstep, softClip, Svf, TAU, Wander } from './core';
import type { EngineProfile } from './engineProfiles';

export interface EngineControls {
  /** 0 idle .. 1 red line. */
  rpm: number;
  throttle: number;
  /** 0..1 extra gas while the gearbox matches revs on the way down. */
  blip: number;
  /** 1 while the ignition is cut during an upshift. */
  cut: number;
  /** -1 reverse, 0 neutral, 1..7. Only picks the gear teeth that whine. */
  gear: number;
  /** m/s, for the final drive. */
  speed: number;
  /** 0..3, sharpens and thickens the exhaust note. */
  boost: number;
  /** Pitch factor from motion relative to the ears, 1 behind the car. */
  doppler: number;
}

const HEADER = 1024;
const PIPE = 1024;
const TIP = 256;
const EVENTS = 32;
/** Input shaft teeth for reverse, neutral, 1..7: every gear sings its own note. */
const TEETH = [11, 0, 12, 15, 18, 21, 23, 25, 27];

/**
 * One exhaust side: gas pulses, the header (closed at the valve, open at the collector), the long pipe with its
 * silencer flap, the tailpipe and the open end.
 */
class ExhaustBank {
  readonly header = new Float32Array(HEADER);
  /** Impulses on their way, one slot per sample. */
  private readonly events = new Float32Array(EVENTS);
  /** Extra noise from late combustion in the pipe. */
  bang = 0;
  private readonly pipe = new Float32Array(PIPE);
  private readonly tip = new Float32Array(TIP);
  private p1 = 0;
  private p2 = 0;
  private p3 = 0;
  private h1 = 0;
  private h2 = 0;
  private h3 = 0;
  private headerLoss = 0;
  private pipeLoss = 0;
  private tipLoss = 0;
  private flap1 = 0;
  private flap2 = 0;
  private rad = 0;

  constructor(private readonly stretch: number, private readonly kLoss: number, private readonly kPipe: number, private readonly kTip: number, private readonly kRad: number) {}

  /** Adds a pulse at the exact time `at` (in samples, a little ahead of now) by sharing it between two samples. */
  fire(at: number, power: number): void {
    const k = Math.floor(at);
    this.events[k & (EVENTS - 1)] += power * (1 - at + k);
    this.events[(k + 1) & (EVENTS - 1)] += power * (at - k);
  }

  /** Pressure at the collector. */
  collect(i: number, white: number, cFront: number, cPulse: number, cPush: number, push: number, turbulence: number, delay: number): number {
    const slot = i & (EVENTS - 1);
    const x = this.events[slot];
    this.events[slot] = 0;
    this.p1 += cPulse * (x - this.p1);
    this.p2 += cFront * (this.p1 - this.p2);
    this.p3 += cFront * (this.p2 - this.p3);
    this.h1 += cPush * (x * push - this.h1);
    this.h2 += cPush * (this.h1 - this.h2);
    this.h3 += cPush * (this.h2 - this.h3);
    const flow = this.p3 + this.h3;
    const gas = flow + white * (flow * (turbulence + 0.13 * flow) + this.bang);
    const at = i - delay * this.stretch + HEADER;
    const k = at | 0;
    const a = this.header[k & (HEADER - 1)];
    const echo = a + (this.header[(k + 1) & (HEADER - 1)] - a) * (at - k);
    this.headerLoss += this.kLoss * (echo - this.headerLoss);
    const out = gas - 0.38 * this.headerLoss;
    this.header[i & (HEADER - 1)] = out;
    return out;
  }

  /** Sound leaving the tailpipe for the pressure `x` behind the crossover. */
  emit(i: number, x: number, delay: number, steepen: number, kFlap: number, tipDelay: number): number {
    // Loud parts of a pulse travel faster than quiet ones, so hard pulses arrive with steep fronts: the rasp of full load.
    const nominal = i - delay * this.stretch + PIPE;
    const at = nominal + steepen * clamp(this.pipe[(nominal | 0) & (PIPE - 1)], -4, 4);
    const k = at | 0;
    const a = this.pipe[k & (PIPE - 1)];
    const wave = a + (this.pipe[(k + 1) & (PIPE - 1)] - a) * (at - k);
    this.pipeLoss += this.kPipe * (wave - this.pipeLoss);
    this.pipe[i & (PIPE - 1)] = x + 0.5 * this.pipeLoss;
    this.flap1 += kFlap * (wave - this.flap1);
    this.flap2 += kFlap * (this.flap1 - this.flap2);
    this.tipLoss += this.kTip * (this.tip[(i - tipDelay) & (TIP - 1)] - this.tipLoss);
    const end = this.flap2 + 0.34 * this.tipLoss;
    this.tip[i & (TIP - 1)] = end;
    // An open end radiates the change of flow, not the flow itself.
    this.rad += this.kRad * (end - this.rad);
    return end - 0.9 * this.rad;
  }
}

/**
 * The player's engine. Every combustion is an event: a gas pulse with its own strength and timing is pushed through
 * two exhaust sides, while the intake, turbochargers and gears are driven by the same crankshaft phase.
 */
export class EngineSynth {
  private readonly noise: Noise;
  private readonly banks: readonly [ExhaustBank, ExhaustBank];
  private readonly slow: Wander;
  private readonly quick: Wander;
  private readonly drift: Wander;
  private readonly flutter: Wander;
  private readonly horn: readonly [Svf, Svf, Svf];
  private readonly tick: Svf;
  private readonly whoosh: Svf;
  private readonly valve: Svf;
  private readonly airMid: Diffuser;
  private readonly airSide: Diffuser;
  private readonly dcMid: DcBlock;
  private readonly dcSide: DcBlock;
  private readonly ground = new Float32Array(512);
  private readonly strength: Float32Array;
  private readonly lag: Float32Array;

  private i = 0;
  private firing = 0;
  private cylinder = 0;
  private inc = 0;
  private revs = 0;
  private manifold = 0;
  private fuel = 0;
  private heat = 0;
  private headerDelay = 0;
  private pipeDelay = 0;
  private flapCoef = 0.1;
  private intakeGain = 0;
  private intakeLevel = 1;
  private spool = 0;
  /** 0..1 while the turbos are still speeding up. */
  private rush = 0;
  private spoolHeld = 0;
  private blowOff = 0;
  private blowPhase = 0;
  private whistle = 0;
  private whistle2 = 0;
  private whistleGain = 0;
  private mesh = 0;
  private meshGain = 0;
  private finalDrive = 0;
  private finalGain = 0;
  private lift = 9;
  private cutHeld = 0;
  private limiterAge = 0;
  private limiterPhase = 0;
  private groundLoss = 0;
  private burst = 0;
  private thump = 0;

  constructor(private readonly fs: number, private readonly profile: EngineProfile, seed = 7) {
    const noise = (this.noise = new Noise(seed));
    const bank = (stretch: number): ExhaustBank =>
      new ExhaustBank(stretch, lowpassCoef(3600, fs), lowpassCoef(1300, fs), lowpassCoef(5200, fs), lowpassCoef(330, fs));
    this.banks = [bank(1), bank(1.012)];
    this.airMid = new Diffuser(fs, [0.77, 1.9, 3.5], 0.5);
    this.airSide = new Diffuser(fs, [0.86, 2.3, 4.1], 0.5);
    this.slow = new Wander(noise, 0.7, 375);
    this.quick = new Wander(noise, 7, 375);
    this.drift = new Wander(noise, 2.5, 375);
    this.flutter = new Wander(noise, 14, 375);
    const [f1, f2, f3] = profile.intakeFormants;
    this.horn = [new Svf(fs, f1, 2.2), new Svf(fs, f2, 3.4), new Svf(fs, f3, 4)];
    this.tick = new Svf(fs, 4300, 1.4);
    this.whoosh = new Svf(fs, 3000, 1.2);
    this.valve = new Svf(fs, 2000, 1.1);
    this.dcMid = new DcBlock(fs, 24);
    // The two exhaust sides fire in turns, which puts the deep orders in opposite phase left and right. Keep those in the
    // middle, or a single loudspeaker would lose them.
    this.dcSide = new DcBlock(fs, 420);
    const n = profile.order.length;
    this.strength = new Float32Array(n);
    this.lag = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      this.strength[k] = 1 + profile.unevenness * noise.white();
      // Header tubes are never equally long. Their few hundredths of a millisecond turn the clean overtones into a growl.
      this.lag[k] = fs * (0.0001 + 0.00045 * profile.unevenness * noise.white());
    }
  }

  render(left: Float32Array, right: Float32Array, c: EngineControls): void {
    const { fs, profile, noise } = this;
    const [bankL, bankR] = this.banks;
    const n = left.length;
    const blocks = fs / n;
    // A multiple of every delay line, and small enough to stay exact however long the race lasts.
    this.i &= 0xffffff;

    // ---- once per block: slow state
    const throttle = clamp01(Math.max(c.throttle, c.blip));
    this.manifold += (throttle - this.manifold) * follow(throttle > this.manifold ? 0.04 : 0.055, blocks);
    this.lift = throttle < 0.12 ? this.lift + 1 / blocks : 0;
    const limit = this.limiter(c.rpm, throttle, blocks);
    const cut = Math.max(clamp01(c.cut), limit);
    if (this.cutHeld > 0.5 && cut < 0.5) this.pop(limit > 0 || this.limiterAge > 0 ? 0.5 : 1);
    this.cutHeld = cut;

    const span = profile.redline - profile.idle;
    const wobble = 1 + 0.0024 * this.quick.step() + 0.011 * this.slow.step() * smoothstep(0.22, 0, c.rpm);
    const revsTarget = (profile.idle + span * clamp(c.rpm, 0, 1.02)) * wobble * (1 - 0.016 * limit) * c.doppler;
    if (this.revs === 0) this.revs = revsTarget;
    this.revs += (revsTarget - this.revs) * follow(0.018, blocks);
    const r = clamp01((this.revs / c.doppler - profile.idle) / span);
    const cylinders = profile.order.length;
    const incTo = (this.revs / 120) * (cylinders / fs);
    if (this.inc === 0) this.inc = incTo;
    const dInc = (incTo - this.inc) / n;

    // Below about twice idle speed the engine keeps itself running; above that a closed throttle means no fuel at all.
    const keepAlive = 0.3 * smoothstep(0.16, 0.05, r);
    this.fuel = Math.max(this.manifold, keepAlive) * (1 - cut) * (1 + 0.06 * c.boost);
    const load = Math.min(1.15, this.fuel);
    this.heat += (load - this.heat) * follow(0.35, blocks);

    // Hot gas carries sound faster, which shortens every resonance under load.
    const sound = mix(455, 590, this.heat);
    const headerTo = ((2 * profile.header) / sound) * fs;
    const pipeTo = Math.min(PIPE - 48, ((2 * profile.pipe) / sound) * fs);
    if (this.headerDelay === 0) { this.headerDelay = headerTo; this.pipeDelay = pipeTo; }
    const dHeader = (headerTo - this.headerDelay) / n;
    const dPipe = (pipeTo - this.pipeDelay) / n;
    const tipDelay = Math.round(((2 * profile.tip) / sound) * fs);

    const mood = this.drift.step();
    const open = clamp01(0.12 + load * (0.4 + 0.35 * r) + 0.3 * r + 0.05 * c.boost + 0.03 * mood);
    const flapTo = lowpassCoef(Math.min(16000, 850 * profile.bright * 9.5 ** open), fs);
    const dFlap = (flapTo - this.flapCoef) / n;
    const period = fs / (incTo * fs * 0.5); // samples between two pulses of one bank
    // Blow-down: a steep front when the valve opens on a full cylinder, soft at idle, then the pressure drains away,
    // sooner when there was little gas in the cylinder.
    const cFront = 1 - Math.exp(-1 / (mix(0.00014, 0.00005, Math.min(1, load) ** 0.6) * fs));
    const cPulse = 1 - Math.exp(-1 / clamp(0.15 * period * (0.5 + 0.5 * Math.min(1, load)), 0.0003 * fs, 0.0011 * fs));
    const cPush = 1 - Math.exp(-1 / (0.13 * period));
    this.pulseGain = 1.35 / cPulse;
    this.pushGain = cPulse / (1.35 * 0.2707 * cPush); // same peak as the pulse, scaled in `fire`
    const push = this.pushGain * (0.1 + 0.12 * r) / (0.42 + 0.58 * load);
    const closed = 1 - Math.min(1, load * 2);
    const turbulence = 0.07 + 0.24 * closed;
    const steepen = 1.4 + 2.2 * load;
    // Without fuel the cylinders only pump, each time a little differently: a rumble instead of a clean note.
    const roughness = 0.045 + 0.09 * smoothstep(0.2, 0, r) + (0.42 * closed + 0.1 * (1 - Math.min(1, load))) * smoothstep(0.05, 0.25, r);

    const intakeTo = profile.intake * this.manifold * this.manifold * (1 - 0.8 * cut) * (0.25 + 0.75 * r);
    const dIntake = (intakeTo - this.intakeGain) / n;

    this.turbo(load, r, throttle, blocks);
    const flutter = this.flutter.step();
    const whistleHz = (1500 + 3900 * this.spool ** 0.85) * (1 + 0.003 * flutter);
    // Clear while the turbos run up, then it steps back behind the exhaust: a steady tone up there gets tiring.
    const whistleTo = profile.turbo * 0.03 * this.spool ** 1.7 * (0.16 + 0.84 * this.rush);
    const dWhistle = (whistleTo - this.whistleGain) / n;
    const w1 = (whistleHz / fs) * TAU;
    const w2 = ((whistleHz * 1.013) / fs) * TAU;
    this.whoosh.set(whistleHz * 0.62, 1.3);
    const whooshGain = profile.turbo * 0.034 * this.spool ** 1.7;
    this.valve.set(620 + 2600 * this.blowOff, 0.9);
    const blowGain = profile.turbo * 0.5 * this.blowOff * this.blowOff;
    const flutterStep = (mix(17, 31, this.blowOff) / fs) * TAU;

    const teeth = TEETH[clamp(Math.round(c.gear) + 1, 0, TEETH.length - 1)];
    const meshStep = ((this.revs / 60) * teeth / fs) * TAU;
    const meshTo = teeth === 0 ? 0 : profile.whine * 0.011 * r * (0.35 + 0.65 * Math.abs(load - 0.25)) * (1 - 0.6 * cut);
    const dMesh = (meshTo - this.meshGain) / n;
    const finalStep = ((Math.abs(c.speed) * 31) / fs) * TAU;
    const finalTo = profile.whine * 0.0045 * smoothstep(8, 60, Math.abs(c.speed));
    const dFinal = (finalTo - this.finalGain) / n;

    const tickGain = 0.05 * (1 - 0.6 * load) * smoothstep(0.55, 0, r);
    const level = profile.level * (0.5 + 0.5 * r ** 1.4 + 0.35 * smoothstep(0.12, 0, r)) * (1 + 0.05 * c.boost) * (1 + 0.05 * mood);
    const drive = 0.62 + 0.1 * load;
    const kGround = lowpassCoef(2600, fs);
    const groundDelay = Math.round(0.00102 * fs);
    const decay = Math.exp(-1 / (0.0085 * fs));
    const thumpDecay = Math.exp(-1 / (0.03 * fs));
    const over = 0.34;

    // ---- every sample
    for (let s = 0; s < n; s++) {
      const i = this.i++;
      this.inc += dInc;
      this.firing += this.inc;
      if (this.firing >= 1) {
        this.firing -= 1;
        this.fire(i - this.firing / this.inc, load, r, roughness);
      }
      this.headerDelay += dHeader;
      this.pipeDelay += dPipe;
      this.flapCoef += dFlap;
      const whiteL = noise.white();
      const whiteR = noise.white();
      this.burst *= decay;
      this.thump *= thumpDecay;
      bankL.bang = bankR.bang = this.burst;

      const a = bankL.collect(i, whiteL, cFront, cPulse, cPush, push, turbulence, this.headerDelay);
      const b = bankR.collect(i, whiteR, cFront, cPulse, cPush, push, turbulence, this.headerDelay);
      const crossA = a + over * bankR.header[(i - 17) & (HEADER - 1)];
      const crossB = profile.farSide * (b + over * bankL.header[(i - 19) & (HEADER - 1)]);
      // A bang blows through the silencer: bright for a moment, whatever the flap does.
      const kFlap = Math.min(0.62, this.flapCoef + 0.32 * this.burst);
      const outA = bankL.emit(i, crossA, this.pipeDelay, steepen, kFlap, tipDelay);
      const outB = bankR.emit(i, crossB, this.pipeDelay, steepen, kFlap, tipDelay);

      // Intake: each side of the engine breathes in once per two combustions, the near side sounds louder.
      this.intakeGain += dIntake;
      const u = (this.firing + (this.cylinder & 1)) * 0.5;
      const near = 4 * u * (1 - u);
      const v = u < 0.5 ? u + 0.5 : u - 0.5;
      const far = 4 * v * (1 - v);
      const suck = (near * near * near + 0.5 * far * far * far) * this.intakeLevel * (1 + 0.5 * whiteL) - 0.686;
      const [h1, h2, h3] = this.horn;
      h1.step(suck);
      h2.step(suck);
      h3.step(suck);
      const intake = this.intakeGain * (h1.band + 0.9 * h2.band + 0.75 * h3.band);

      // Turbochargers, dump valve, gears, valve gear.
      this.whistleGain += dWhistle;
      this.whistle += w1;
      this.whistle2 += w2;
      this.whoosh.step(whiteR);
      let extra = this.whistleGain * (Math.sin(this.whistle) + 0.6 * Math.sin(this.whistle2)) + whooshGain * this.whoosh.band;
      if (blowGain > 1e-5) {
        this.blowPhase += flutterStep;
        this.valve.step(whiteL);
        extra += blowGain * (1 + 0.55 * Math.sin(this.blowPhase)) * (this.valve.band + 0.3 * this.valve.high);
      }
      this.meshGain += dMesh;
      this.finalGain += dFinal;
      this.mesh += meshStep;
      this.finalDrive += finalStep;
      extra += this.meshGain * (Math.sin(this.mesh) + 0.1 * Math.sin(2 * this.mesh)) + this.finalGain * Math.sin(this.finalDrive);
      if (tickGain > 1e-5) {
        this.tick.step(whiteR * near * near * near);
        extra += tickGain * this.tick.band;
      }

      // The road in front of the camera throws the sound back a millisecond later.
      const sum = 0.5 * (outA + outB) + intake;
      this.ground[i & 511] = sum;
      this.groundLoss += kGround * (this.ground[(i - groundDelay) & 511] - this.groundLoss);
      const mid = this.dcMid.step(this.airMid.step(softClip((sum + extra + 0.16 * this.groundLoss) * drive)) * level);
      const side = this.dcSide.step(this.airSide.step(0.3 * (outA - outB) * drive) * level);
      left[s] = mid + side;
      right[s] = mid - side;
    }
    // Keep the phases small so that sin() stays exact over a long race.
    this.whistle %= TAU;
    this.whistle2 %= TAU;
    this.mesh %= TAU * 1000;
    this.finalDrive %= TAU;
    this.blowPhase %= TAU;
  }

  private pulseGain = 1;
  private pushGain = 1;

  /** One combustion at the time `at` in samples. */
  private fire(at: number, load: number, r: number, roughness: number): void {
    const { noise, profile } = this;
    const k = this.cylinder;
    this.cylinder = (k + 1) % profile.order.length;
    const bank = this.banks[profile.order[k]];
    let power = (0.29 + 0.71 * load ** 0.8) * (1 - 0.45 * this.cutHeld) * this.strength[k] * (1 + roughness * noise.bell());
    // Closed throttle after a pull: unburnt mixture lights up in the pipes, a few times and in small groups.
    const crackle = smoothstep(0.3, 0.55, r) * Math.exp(-this.lift / 1.1) * smoothstep(0.03, 0.08, this.lift);
    if (this.lift > 0 && crackle > 0.02) {
      const rate = this.burst > 0.12 ? 0.2 : (15 * crackle) / (this.inc * this.fs);
      if (noise.unit() < rate) {
        const size = (0.3 + 0.7 * noise.unit() ** 2) * (0.5 + 0.5 * crackle) * profile.crackle;
        power += 1.5 * size;
        this.burst = Math.max(this.burst, 1.5 * size);
      }
    }
    if (this.thump > 0) { power += this.thump; this.thump = 0; }
    bank.fire(at + this.lag[k], power * this.pulseGain);
    this.intakeLevel = 1 + 0.5 * (this.strength[k] - 1) + 0.6 * roughness * noise.bell();
  }

  /** The crack when ignition returns after a cut. */
  private pop(size: number): void {
    this.thump = 1.1 * size;
    this.burst = Math.max(this.burst, 1.1 * size * this.profile.crackle);
  }

  /** Ignition cut pattern at the red line, 0 or 1. Bounces hard for a second, then holds the speed gently. */
  private limiter(rpm: number, throttle: number, blocks: number): number {
    if (rpm < 0.988 || throttle < 0.5) {
      this.limiterAge = Math.max(0, this.limiterAge - 3 / blocks);
      if (this.limiterAge === 0) this.limiterPhase = 0;
      return 0;
    }
    this.limiterAge = Math.min(1.6, this.limiterAge + 1 / blocks);
    this.limiterPhase = (this.limiterPhase + 14.5 / blocks) % 1;
    if (this.limiterAge < 0.12) return 0;
    const depth = mix(1, 0.3, smoothstep(0.8, 1.6, this.limiterAge));
    return this.limiterPhase < 0.4 ? depth : 0;
  }

  private turbo(load: number, r: number, throttle: number, blocks: number): void {
    const target = clamp01(load * (0.24 + 0.74 * r));
    this.rush += (clamp01((target - this.spool) * 5) - this.rush) * follow(0.25, blocks);
    this.spool += (target - this.spool) * follow(target > this.spool ? 0.42 : 0.3, blocks);
    // The dump valve opens when the throttle shuts on a spinning turbo, for shifts only a little.
    const closing = Math.max(this.cutHeld * 0.55, throttle < 0.25 ? 1 : 0);
    if (closing > 0 && this.spool > 0.4 && this.spoolHeld === 0) {
      this.blowOff = Math.max(this.blowOff, this.spool * closing);
      this.spoolHeld = 1;
      if (closing === 1) this.spool *= 0.7;
    } else if (closing === 0) this.spoolHeld = 0;
    this.blowOff *= 1 - follow(0.2, blocks);
    if (this.blowOff < 0.02) this.blowOff = 0;
  }
}
