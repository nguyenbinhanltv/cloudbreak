import { Bird } from './birds';
import { clamp01, DcBlock, follow, lowpassCoef, mix, Noise, smoothstep, Svf, Wander } from './core';
import { PlaceSynth, type PlaceControls } from './places';
import { Cicada, Ping } from './voices';

export interface AmbienceControls extends PlaceControls {
  /** All 0..1. */
  sea: number;
  forest: number;
  rain: number;
  breeze: number;
  /** Loudness of the distant train, its direction and how dull it sounds. */
  train: number;
  trainPan: number;
}

/** One swell: draws near, breaks with a wash of foam, runs out. Every one has its own length and size. */
class Swell {
  level = 0;
  foam = 0;
  size = 1;
  private t: number;
  private period: number;

  constructor(private readonly noise: Noise, start: number, readonly pan: number) {
    this.t = start;
    this.period = noise.range(8, 13);
  }

  advance(dt: number): void {
    this.t += dt / this.period;
    if (this.t >= 1) {
      this.t -= 1;
      this.period = this.noise.range(7.5, 13.5);
      this.size = this.noise.range(0.55, 1.1);
    }
    const t = this.t;
    this.level = this.size * smoothstep(0, 0.48, t) * (1 - smoothstep(0.48, 0.95, t));
    this.foam = this.size * smoothstep(0.4, 0.5, t) * (1 - smoothstep(0.5, 1, t)) ** 2;
  }
}

/** Four crossed delay lines: the soft echo among the trunks. */
class ForestEcho {
  left = 0;
  right = 0;
  private readonly lines = [1423, 1873, 2417, 3001].map((n) => new Float32Array(n));
  private readonly at = [0, 0, 0, 0];
  private readonly damp = [0, 0, 0, 0];

  step(l: number, r: number): void {
    const { lines, at, damp } = this;
    const a = lines[0][at[0]];
    const b = lines[1][at[1]];
    const c = lines[2][at[2]];
    const d = lines[3][at[3]];
    this.left = a + c;
    this.right = b + d;
    const half = 0.5 * (a + b + c + d);
    damp[0] += 0.34 * (half - a - damp[0]);
    damp[1] += 0.34 * (half - b - damp[1]);
    damp[2] += 0.3 * (half - c - damp[2]);
    damp[3] += 0.3 * (half - d - damp[3]);
    lines[0][at[0]] = l + 0.8 * damp[0];
    lines[1][at[1]] = r + 0.8 * damp[1];
    lines[2][at[2]] = r + 0.76 * damp[2];
    lines[3][at[3]] = l + 0.76 * damp[3];
    for (let k = 0; k < 4; k++) if (++at[k] >= lines[k].length) at[k] = 0;
  }
}

/** Seconds between axles over one rail joint: two axles, a short gap, two axles of the next bogie, then a long gap. */
const JOINTS = [0.14, 0.25, 0.14, 0.72];

/** The pass around the car. Everything here is written as it plays, so nothing ever loops. */
export class AmbienceSynth {
  private readonly noise: Noise;
  private readonly swells: readonly Swell[];
  private readonly deep: readonly Svf[];
  private readonly foam: readonly [Svf, Svf];
  private readonly cicadas: readonly Cicada[];
  private readonly birds: readonly [Bird, Bird];
  private readonly drops: readonly Ping[];
  private readonly dropPan = [0, 0, 0];
  private readonly echo = new ForestEcho();
  private readonly leaves: readonly [Svf, Svf];
  private readonly shower: readonly [Svf, Svf];
  private readonly patter: readonly [Svf, Svf];
  private readonly rails: Svf;
  private readonly bridge: Svf;
  private readonly clacks: readonly Ping[];
  private readonly gust: Wander;
  private readonly dcL: DcBlock;
  private readonly dcR: DcBlock;
  /** Voices of single places, with dice of their own: they never change what the common ones play. */
  private readonly places: PlaceSynth;
  private sea = 0;
  private forest = 0;
  private rain = 0;
  private breeze = 0;
  private train = 0;
  private pan = 0;
  private lastSong = -1;
  private birdWait = 1.2;
  private dropWait = 0.5;
  private jointWait = 0;
  private joint = 0;
  private railDull = 0;
  private surfL = 0;
  private surfR = 0;
  private mistL = 0;
  private mistR = 0;

  constructor(private readonly fs: number, seed = 21) {
    const noise = (this.noise = new Noise(seed));
    const pair = (hz: number, q: number): [Svf, Svf] => [new Svf(fs, hz, q), new Svf(fs, hz, q)];
    this.swells = [new Swell(noise, 0.1, -0.5), new Swell(noise, 0.45, 0.6), new Swell(noise, 0.8, 0.1)];
    this.deep = this.swells.map(() => new Svf(fs, 260, 0.6));
    this.foam = pair(1500, 0.5);
    this.cicadas = [new Cicada(noise, fs, 4350, 118, -0.6), new Cicada(noise, fs, 5150, 143, 0.75), new Cicada(noise, fs, 4720, 96, 0.15)];
    this.birds = [new Bird(fs, noise), new Bird(fs, noise)];
    this.drops = [new Ping(fs), new Ping(fs), new Ping(fs)];
    this.leaves = pair(1700, 0.5);
    this.shower = pair(3600, 0.45);
    this.patter = pair(2300, 1.4);
    this.rails = new Svf(fs, 520, 0.6);
    this.bridge = new Svf(fs, 105, 1.2);
    this.clacks = [new Ping(fs), new Ping(fs), new Ping(fs)];
    this.gust = new Wander(noise, 0.18, 375);
    this.dcL = new DcBlock(fs, 25);
    this.dcR = new DcBlock(fs, 25);
    this.places = new PlaceSynth(fs, seed + 1000);
  }

  render(left: Float32Array, right: Float32Array, c: AmbienceControls): void {
    const { fs, noise } = this;
    const n = left.length;
    const blocks = fs / n;
    const dt = n / fs;
    const slow = follow(0.35, blocks);
    const from = { sea: this.sea, forest: this.forest, rain: this.rain, breeze: this.breeze, train: this.train };
    this.sea += (clamp01(c.sea) - this.sea) * slow;
    this.forest += (clamp01(c.forest) - this.forest) * slow;
    this.rain += (clamp01(c.rain) - this.rain) * slow;
    this.breeze += (clamp01(c.breeze) - this.breeze) * slow;
    this.train += (clamp01(c.train) - this.train) * slow;
    this.pan += (c.trainPan - this.pan) * slow;
    const gust = Math.max(0.15, 0.6 + 0.35 * this.gust.step());

    for (const s of this.swells) s.advance(dt);
    for (let k = 0; k < 3; k++) this.deep[k].set(150 + 330 * this.swells[k].level, 0.65);
    const wash = this.swells[0].foam + this.swells[1].foam + this.swells[2].foam;
    const lean = this.swells[1].foam - this.swells[0].foam;
    for (const f of this.foam) f.set(900 + 700 * Math.min(1.2, wash), 0.5);

    for (const cicada of this.cicadas) cicada.advance(dt);
    this.schedule(dt);
    for (const f of this.leaves) f.set(1100 + 1000 * gust, 0.5);

    const seaOn = this.sea > 1e-4;
    const forestOn = this.forest > 1e-4;
    const rainOn = this.rain > 1e-4;
    const breezeOn = this.breeze > 1e-4;
    const trainOn = this.train > 1e-4;
    const kRail = lowpassCoef(mix(500, 2200, this.train), fs);
    const kSurf = lowpassCoef(2300, fs);
    const kMist = lowpassCoef(5200, fs);
    const [birdA, birdB] = this.birds;

    for (let s = 0; s < n; s++) {
      const t = s / n;
      const wa = noise.white();
      const wb = noise.white();
      let l = 0;
      let r = 0;

      if (seaOn) {
        const g = mix(from.sea, this.sea, t);
        for (let k = 0; k < 3; k++) {
          const w = this.swells[k];
          this.deep[k].step(k === 0 ? wa : k === 1 ? wb : wa - wb);
          const x = this.deep[k].low * (0.3 + 0.9 * w.level);
          l += g * x * (0.6 - 0.4 * w.pan);
          r += g * x * (0.6 + 0.4 * w.pan);
        }
        this.foam[0].step(wb);
        this.foam[1].step(wa);
        const f = g * 0.1 * (0.12 + wash);
        // A hundred metres of air between the surf and the road take the sparkle away.
        this.surfL += kSurf * (f * this.foam[0].band * (1 - 0.3 * lean) - this.surfL);
        this.surfR += kSurf * (f * this.foam[1].band * (1 + 0.3 * lean) - this.surfR);
        l += this.surfL;
        r += this.surfR;
      }

      if (forestOn) {
        const g = mix(from.forest, this.forest, t);
        let dryL = 0;
        let dryR = 0;
        let sendL = 0;
        let sendR = 0;
        for (const cicada of this.cicadas) {
          if (cicada.level === 0) continue;
          const x = 0.016 * cicada.step(wa);
          dryL += x * (0.6 - 0.4 * cicada.pan);
          dryR += x * (0.6 + 0.4 * cicada.pan);
        }
        for (const bird of [birdA, birdB] as const) {
          if (!bird.busy) continue;
          const x = 0.16 * bird.step();
          const direct = x * (1 - 0.5 * bird.distance);
          dryL += direct * (0.6 - 0.4 * bird.pan);
          dryR += direct * (0.6 + 0.4 * bird.pan);
          const send = x * (0.35 + 0.65 * bird.distance);
          sendL += send * (0.6 - 0.3 * bird.pan);
          sendR += send * (0.6 + 0.3 * bird.pan);
        }
        for (let k = 0; k < 3; k++) {
          const drop = this.drops[k];
          if (drop.silent) continue;
          const x = drop.step();
          dryL += x * (0.6 - 0.4 * this.dropPan[k]);
          dryR += x * (0.6 + 0.4 * this.dropPan[k]);
          sendL += 0.5 * x;
          sendR += 0.5 * x;
        }
        this.echo.step(sendL, sendR);
        l += g * (dryL + 0.42 * this.echo.left);
        r += g * (dryR + 0.42 * this.echo.right);
      }

      if (breezeOn) {
        const g = mix(from.breeze, this.breeze, t) * 0.05 * gust;
        this.leaves[0].step(wa);
        this.leaves[1].step(wb);
        l += g * this.leaves[0].band;
        r += g * this.leaves[1].band;
      }

      if (rainOn) {
        const g = mix(from.rain, this.rain, t);
        this.shower[0].step(wb);
        this.shower[1].step(wa);
        const dropA = wa * wa;
        const dropB = wb * wb;
        this.patter[0].step(dropA * dropA * dropA * wa);
        this.patter[1].step(dropB * dropB * dropB * wb);
        this.mistL += kMist * (0.11 * this.shower[0].band + 0.32 * this.patter[0].band - this.mistL);
        this.mistR += kMist * (0.11 * this.shower[1].band + 0.32 * this.patter[1].band - this.mistR);
        l += g * this.mistL;
        r += g * this.mistR;
      }

      if (trainOn) {
        const g = mix(from.train, this.train, t);
        this.rails.step(wa);
        this.bridge.step(wb);
        let x = 0.12 * this.rails.band + 0.7 * this.bridge.band;
        for (const clack of this.clacks) if (!clack.silent) x += clack.step();
        this.railDull += kRail * (x - this.railDull);
        l += g * this.railDull * (0.6 - 0.4 * this.pan);
        r += g * this.railDull * (0.6 + 0.4 * this.pan);
      }

      left[s] = this.dcL.step(l);
      right[s] = this.dcR.step(r);
    }
    this.places.add(left, right, c);
  }

  /** Starts birds, drops and rail joints. */
  private schedule(dt: number): void {
    const { noise } = this;
    if (this.forest > 0.05) {
      this.birdWait -= dt;
      if (this.birdWait <= 0) {
        const free = this.birds.find((b) => !b.busy);
        if (free) this.lastSong = free.begin(this.lastSong);
        // Sometimes an answer comes quickly, mostly there is room.
        this.birdWait = noise.unit() < 0.22 ? noise.range(0.5, 1.4) : noise.range(3.5, 9);
      }
      this.dropWait -= dt;
      if (this.dropWait <= 0) {
        const k = Math.floor(noise.unit() * 3);
        this.drops[k].strike(noise.range(850, 2700), noise.range(0.012, 0.034), 0.05 * noise.unit() ** 2 + 0.006, 0.006);
        this.dropPan[k] = noise.white();
        this.dropWait = noise.range(0.08, 1.1);
      }
    }
    for (const drop of this.drops) if (!drop.silent) drop.control();
    if (this.train > 1e-3) {
      this.jointWait -= dt;
      if (this.jointWait <= 0) {
        const g = noise.range(0.75, 1.1) * (this.joint % 2 ? 0.8 : 1);
        this.clacks[0].strike(215, 0.05, 0.3 * g);
        this.clacks[1].strike(640 * noise.range(0.97, 1.03), 0.028, 0.22 * g);
        this.clacks[2].strike(1480 * noise.range(0.97, 1.03), 0.014, 0.16 * g);
        this.jointWait += JOINTS[this.joint] * noise.range(0.98, 1.02);
        this.joint = (this.joint + 1) % JOINTS.length;
      }
    }
  }
}
