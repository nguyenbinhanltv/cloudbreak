import { clamp, clamp01, DcBlock, follow, lowpassCoef, mix, Noise, smoothstep, Svf, TAU, Wander } from './core';
import { Cicada, Ping } from './voices';

/** Sounds that only some places have. Levels 0..1, pans -1 left .. 1 right. */
export interface PlaceControls {
  pines: number;
  cicadas: number;
  crickets: number;
  wind: number;
  river: number;
  /** Falling water: level, direction, 0..1 how near it is, and 0 a rill .. 1 a tall fall. */
  fall: number;
  fallPan: number;
  fallNear: number;
  fallSize: number;
  /** Life in the distance: bells of a herd, a village, and where they are. */
  bells: number;
  village: number;
  lifePan: number;
  /** The motor of a boat. */
  boat: number;
  /** Water rushing through a steel pipe. */
  pipe: number;
}

export const silentPlace = (): PlaceControls => ({
  pines: 0, cicadas: 0, crickets: 0, wind: 0, river: 0, fall: 0, fallPan: 0, fallNear: 0, fallSize: 0.5, bells: 0, village: 0, lifePan: 0, boat: 0, pipe: 0,
});

/** A level that glides to its target within a block and says whether it is worth computing. */
class Level {
  from = 0;
  to = 0;

  step(target: number, k: number): boolean {
    this.from = this.to;
    this.to += (clamp01(target) - this.to) * k;
    if (this.to < 1e-5 && target <= 0) this.to = 0;
    return this.from > 0 || this.to > 0;
  }
}

/** Field cricket: bursts of a few pulses, a short rest, again; every one keeps its own time. */
class Cricket {
  private phase = 0;
  private t = 0;
  private period = 0.6;
  private pulses = 4;
  private rest: number;

  constructor(private readonly noise: Noise, private readonly fs: number, private readonly hz: number, private readonly rate: number, readonly pan: number, readonly gain: number) {
    this.rest = noise.range(0, 2);
  }

  step(): number {
    this.t += 1 / this.fs;
    if (this.rest > 0) {
      this.rest -= 1 / this.fs;
      if (this.rest <= 0) this.t = 0;
      return 0;
    }
    const beat = this.t * this.rate;
    if (beat >= this.pulses) {
      if (this.t > this.period) {
        this.t = 0;
        this.pulses = this.noise.unit() < 0.7 ? 4 : 3;
        this.period = this.noise.range(0.42, 0.56);
        if (this.noise.unit() < 0.07) this.rest = this.noise.range(0.8, 3.5);
      }
      return 0;
    }
    this.phase += this.hz / this.fs;
    if (this.phase >= 1) this.phase -= 1;
    const u = (beat % 1) * 1.45;
    if (u >= 1) return 0;
    const pulse = 4 * u * (1 - u);
    return Math.sin(TAU * this.phase) * pulse * (0.7 + 0.3 * Math.min(1, beat));
  }
}

/** One sung or shouted tone of an animal: a glide with a few overtones. */
interface Tone {
  gap: number;
  length: number;
  from: number;
  to: number;
  gain: number;
}

/** A cock or a dog, a few hundred metres away: one phrase at a time. */
class Voice {
  busy = false;
  private notes: Tone[] = [];
  private index = 0;
  private t = 0;
  private phase = 0;
  private rough = 0;

  constructor(private readonly fs: number, private readonly noise: Noise) {}

  crow(): void {
    const f = this.noise.range(560, 680);
    this.rough = 0;
    this.begin([
      { gap: 0, length: 0.17, from: f * 0.92, to: f * 1.08, gain: 0.7 }, { gap: 0.06, length: 0.16, from: f * 1.2, to: f * 1.3, gain: 0.85 },
      { gap: 0.04, length: 0.42, from: f * 1.42, to: f * 1.36, gain: 1 }, { gap: 0.02, length: 0.75, from: f * 1.3, to: f * 0.88, gain: 0.85 },
    ]);
  }

  bark(): void {
    const f = this.noise.range(330, 430);
    this.rough = 0.55;
    this.begin(Array.from({ length: 2 + Math.floor(this.noise.unit() * 3) }, (_, i) => ({ gap: i ? this.noise.range(0.22, 0.5) : 0, length: 0.11, from: f * 1.25, to: f * 0.8, gain: this.noise.range(0.7, 1) })));
  }

  private begin(notes: Tone[]): void {
    this.notes = notes;
    this.index = 0;
    this.t = 0;
    this.busy = true;
  }

  step(white: number): number {
    const note = this.notes[this.index];
    this.t += 1 / this.fs;
    const x = (this.t - note.gap) / note.length;
    if (x < 0) return 0;
    if (x >= 1) {
      this.t = 0;
      if (++this.index >= this.notes.length) this.busy = false;
      return 0;
    }
    this.phase += mix(note.from, note.to, x) / this.fs;
    if (this.phase >= 1) this.phase -= 1;
    const p = TAU * this.phase;
    const window = Math.min(1, x * 7) * Math.min(1, (1 - x) * 3.5);
    return (Math.sin(p) + 0.55 * Math.sin(2 * p) + 0.32 * Math.sin(3 * p)) * (1 + this.rough * white) * window * note.gain;
  }
}

/** Partials of a bell of beaten metal and of one made from a bamboo tube: hertz, seconds, gain. */
const METAL = [[742, 0.24, 1], [1186, 0.13, 0.6], [1893, 0.07, 0.35]] as const;
const BAMBOO = [[436, 0.055, 1], [1050, 0.03, 0.5], [1620, 0.016, 0.25]] as const;

/** An animal grazing with a bell on its neck: a few uneven strokes, then it stands and chews. */
class Bell {
  private readonly pings: readonly Ping[];
  private wait: number;
  private strokes = 0;

  constructor(fs: number, private readonly noise: Noise, private readonly partials: readonly (readonly [number, number, number])[], private readonly tune: number, readonly pan: number, private readonly gain: number) {
    this.pings = partials.map(() => new Ping(fs));
    this.wait = noise.range(0.2, 3);
  }

  advance(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    const { noise } = this;
    if (this.strokes <= 0) this.strokes = 2 + Math.floor(noise.unit() * 4);
    const force = this.gain * noise.range(0.45, 1);
    this.partials.forEach(([hz, seconds, gain], i) => this.pings[i].strike(hz * this.tune * noise.range(0.997, 1.003), seconds, force * gain));
    this.wait = --this.strokes > 0 ? noise.range(0.16, 0.52) : noise.range(1.2, 5);
  }

  step(): number {
    let x = 0;
    for (const ping of this.pings) if (!ping.silent) x += ping.step();
    return x;
  }
}

/**
 * The voices that make one place sound different from the next: wind in pines, the insects of noon and of the fields,
 * wind on a ridge, a river far below, falling water, bells and a village. A voice at level 0 costs nothing, and with all
 * of them at 0 nothing at all is computed.
 */
export class PlaceSynth {
  private readonly noise: Noise;
  private readonly dice: Noise;
  private readonly levels = {
    pines: new Level(), cicadas: new Level(), crickets: new Level(), wind: new Level(), river: new Level(), fall: new Level(), bells: new Level(), village: new Level(), boat: new Level(), pipe: new Level(),
  };
  // Two slow winds, one a little later than the other: gusts travel across the picture.
  private readonly gustA: Wander;
  private readonly gustB: Wander;
  private readonly flutter: Wander;
  private windA = 0;
  private windB = 0;
  private readonly crown: readonly [Svf, Svf];
  private readonly needles: readonly [Svf, Svf];
  private readonly sough: readonly [Svf, Svf];
  private readonly shrill: readonly Cicada[];
  private readonly choir: readonly [Svf, Svf];
  private choirBeat = 0;
  private readonly field: readonly Cricket[];
  private trillA = 0;
  private trillB = 0;
  private trillBeat = 0;
  /** The far choir comes and goes and drifts in pitch: a steady tone would only ring in the ears. */
  private readonly tideA: Wander;
  private readonly tideB: Wander;
  private readonly hollow: readonly [Svf, Svf];
  private readonly whistle: Svf;
  private readonly deep: readonly [Svf, Svf];
  private readonly rapids: readonly [Svf, Svf];
  private readonly swirl: Wander;
  private readonly body: readonly [Svf, Svf];
  private readonly roar: readonly [Svf, Svf];
  private readonly spray: readonly [Svf, Svf];
  private readonly bubbles: readonly Ping[];
  private readonly bubblePan = [0, 0, 0, 0, 0];
  private bubble = 0;
  private bubbleWait = 0;
  private fallPan = 0;
  private fallNear = 0;
  private fallSize = 0.5;
  private readonly herd: readonly Bell[];
  private readonly voice: Voice;
  private readonly knocks: readonly [Ping, Ping];
  private readonly thuds: readonly [Ping, Ping, Ping];
  private thudWait = 0;
  /** The pipe rings at its own notes, the water in it drives them. */
  private readonly steel: readonly [Svf, Svf, Svf];
  private knockWait = 2;
  private knocksLeft = 0;
  private callWait = 1.5;
  private lifePan = 0;
  private farL = 0;
  private farR = 0;
  /** Two short echoes from the slopes round a village. */
  private readonly slope = new Float32Array(16384);
  private at = 0;
  private readonly dcL: DcBlock;
  private readonly dcR: DcBlock;

  constructor(private readonly fs: number, seed: number) {
    this.noise = new Noise(seed);
    const dice = (this.dice = new Noise(seed + 1));
    const pair = (hz: number, q: number): [Svf, Svf] => [new Svf(fs, hz, q), new Svf(fs, hz, q)];
    this.gustA = new Wander(dice, 0.11, 375);
    this.gustB = new Wander(dice, 0.09, 375);
    this.flutter = new Wander(dice, 1.3, 375);
    this.crown = pair(430, 0.6);
    this.needles = pair(1900, 0.8);
    this.sough = pair(1050, 3.2);
    this.shrill = [new Cicada(dice, fs, 5480, 131, -0.7), new Cicada(dice, fs, 6120, 104, 0.6), new Cicada(dice, fs, 4980, 152, 0.05)];
    this.choir = pair(5600, 5);
    this.field = [
      new Cricket(dice, fs, 4520, 31, -0.65, 1), new Cricket(dice, fs, 4710, 34, 0.5, 0.75), new Cricket(dice, fs, 4380, 28, 0.85, 0.5), new Cricket(dice, fs, 4890, 36, -0.15, 0.4),
    ];
    this.tideA = new Wander(dice, 0.16, 375);
    this.tideB = new Wander(dice, 0.13, 375);
    this.hollow = pair(320, 1.5);
    this.whistle = new Svf(fs, 640, 14);
    this.deep = pair(210, 0.55);
    this.rapids = pair(620, 0.6);
    this.swirl = new Wander(dice, 0.35, 375);
    this.body = pair(150, 0.6);
    this.roar = pair(900, 0.45);
    this.spray = pair(4600, 0.5);
    this.bubbles = this.bubblePan.map(() => new Ping(fs));
    this.herd = [new Bell(fs, dice, METAL, 1, -0.25, 1), new Bell(fs, dice, METAL, 1.19, 0.3, 0.7), new Bell(fs, dice, BAMBOO, 1, 0.05, 1.5)];
    this.voice = new Voice(fs, dice);
    this.knocks = [new Ping(fs), new Ping(fs)];
    this.thuds = [new Ping(fs), new Ping(fs), new Ping(fs)];
    this.steel = [new Svf(fs, 92, 9), new Svf(fs, 187, 12), new Svf(fs, 410, 2.2)];
    this.dcL = new DcBlock(fs, 30);
    this.dcR = new DcBlock(fs, 30);
  }

  /** Adds one block to what is in the buffers. */
  add(left: Float32Array, right: Float32Array, c: PlaceControls): void {
    const { fs, noise, levels } = this;
    const n = left.length;
    const blocks = fs / n;
    const dt = n / fs;
    const slow = follow(0.35, blocks);
    const fast = follow(0.06, blocks);
    const pinesOn = levels.pines.step(c.pines, slow);
    const cicadasOn = levels.cicadas.step(c.cicadas, slow);
    const cricketsOn = levels.crickets.step(c.crickets, slow);
    const windOn = levels.wind.step(c.wind, slow);
    const riverOn = levels.river.step(c.river, slow);
    const fallOn = levels.fall.step(c.fall, fast);
    const bellsOn = levels.bells.step(c.bells, slow);
    const villageOn = levels.village.step(c.village, slow);
    const boatOn = levels.boat.step(c.boat, slow);
    const pipeOn = levels.pipe.step(c.pipe, slow);
    const lifeOn = bellsOn || villageOn || boatOn || pipeOn;
    if (!(pinesOn || cicadasOn || cricketsOn || windOn || riverOn || fallOn || lifeOn)) return;

    this.windA = clamp(0.5 + 0.34 * this.gustA.step(), 0.06, 1.25);
    this.windB += 0.004 * (clamp(0.5 + 0.34 * this.gustB.step(), 0.06, 1.25) * 0.4 + this.windA * 0.6 - this.windB);
    const { windA, windB } = this;
    if (pinesOn) {
      this.crown[0].set(300 + 260 * windA, 0.6);
      this.crown[1].set(300 + 260 * windB, 0.6);
      this.needles[0].set(1300 + 1300 * windA, 0.75);
      this.needles[1].set(1300 + 1300 * windB, 0.75);
      this.sough[0].set(760 + 420 * windA, 3);
      this.sough[1].set(800 + 420 * windB, 3);
    }
    if (cicadasOn) for (const cicada of this.shrill) cicada.advance(dt);
    const tideA = cricketsOn ? clamp(this.tideA.step(), -2, 2) : 0;
    const tideB = cricketsOn ? clamp(this.tideB.step(), -2, 2) : 0;
    const farA = 0.007 * clamp(0.45 + 0.45 * tideA, 0, 1);
    const farB = 0.006 * clamp(0.45 + 0.45 * tideB, 0, 1);
    const flutter = windOn ? this.flutter.step() : 0;
    if (windOn) {
      this.hollow[0].set(210 + 230 * windA + 18 * flutter, 1.6);
      this.hollow[1].set(210 + 230 * windB - 18 * flutter, 1.6);
      this.whistle.set(430 + 420 * windA + 14 * flutter, 16);
    }
    const swirl = riverOn ? 1 + 0.12 * clamp(this.swirl.step(), -2, 2) : 1;
    if (fallOn) {
      const pan = clamp(c.fallPan, -1, 1);
      this.fallPan += (pan - this.fallPan) * fast;
      this.fallNear += (clamp01(c.fallNear) - this.fallNear) * fast;
      this.fallSize += (clamp01(c.fallSize) - this.fallSize) * slow;
      const size = this.fallSize;
      for (const f of this.body) f.set(mix(420, 130, size), 0.6);
      for (const f of this.roar) f.set(mix(1500, 780, size), 0.45);
      for (const f of this.spray) f.set(mix(2600, 5200, this.fallNear), 0.5);
      this.gurgle(dt);
    }
    if (lifeOn) {
      this.lifePan += (clamp(c.lifePan, -1, 1) - this.lifePan) * follow(0.15, blocks);
      if (bellsOn) for (const bell of this.herd) bell.advance(dt);
      if (villageOn) this.live(dt);
      if (boatOn) this.chug(dt);
    }

    const { fallPan, fallNear, fallSize, lifePan, slope } = this;
    const gustA = 0.22 + 0.78 * windA * windA;
    const gustB = 0.22 + 0.78 * windB * windB;
    // On a ridge it never dies down: a lull would fall into the few seconds in which the view opens.
    const howlA = 0.7 * (1 + windA * windA);
    const howlB = 0.7 * (1 + windB * windB);
    // Only a gust whistles.
    const whistling = 0.28 * windA ** 4;
    const kFar = lowpassCoef(2100, fs);
    const fallL = 0.72 - 0.55 * fallPan;
    const fallR = 0.72 + 0.55 * fallPan;
    const lifeL = 0.6 - 0.4 * lifePan;
    const lifeR = 0.6 + 0.4 * lifePan;
    const early = Math.round(0.083 * fs);
    const late = Math.round(0.211 * fs);
    const size = slope.length - 1;

    for (let s = 0; s < n; s++) {
      const t = s / n;
      const wa = noise.white();
      const wb = noise.white();
      let l = 0;
      let r = 0;

      if (pinesOn) {
        const g = mix(levels.pines.from, levels.pines.to, t);
        for (let k = 0; k < 2; k++) {
          const w = k ? wb : wa;
          this.crown[k].step(w);
          this.needles[k].step(w);
          this.sough[k].step(w);
          const x = g * (k ? gustB : gustA) * (0.12 * this.crown[k].band + 0.085 * this.needles[k].band + 0.1 * this.sough[k].band);
          if (k) r += x;
          else l += x;
        }
      }

      if (cicadasOn) {
        const g = mix(levels.cicadas.from, levels.cicadas.to, t);
        this.choirBeat += 47 / fs;
        if (this.choirBeat >= 1) this.choirBeat -= 1;
        const rattle = 0.62 + 0.38 * Math.sin(TAU * this.choirBeat);
        this.choir[0].step(wa);
        this.choir[1].step(wb);
        l += g * 0.08 * rattle * this.choir[0].band;
        r += g * 0.08 * rattle * this.choir[1].band;
        for (const cicada of this.shrill) {
          if (cicada.level === 0) continue;
          const x = g * 0.042 * cicada.step(wa);
          l += x * (0.6 - 0.4 * cicada.pan);
          r += x * (0.6 + 0.4 * cicada.pan);
        }
      }

      if (cricketsOn) {
        const g = mix(levels.crickets.from, levels.crickets.to, t);
        for (const cricket of this.field) {
          const x = g * 0.05 * cricket.gain * cricket.step();
          l += x * (0.6 - 0.4 * cricket.pan);
          r += x * (0.6 + 0.4 * cricket.pan);
        }
        // The many others: two endless trills far out in the field.
        this.trillA += (2860 + 24 * tideB) / fs;
        this.trillB += (3240 + 30 * tideA) / fs;
        this.trillBeat += 44 / fs;
        if (this.trillA >= 1) this.trillA -= 1;
        if (this.trillB >= 1) this.trillB -= 1;
        if (this.trillBeat >= 1) this.trillBeat -= 1;
        const beat = 4 * this.trillBeat * (1 - this.trillBeat);
        l += g * farA * beat * Math.sin(TAU * this.trillA);
        r += g * farB * (1 - 0.7 * beat) * Math.sin(TAU * this.trillB);
      }

      if (windOn) {
        const g = mix(levels.wind.from, levels.wind.to, t);
        this.hollow[0].step(wa);
        this.hollow[1].step(wb);
        this.whistle.step(wa + wb);
        const thin = whistling * this.whistle.band;
        l += g * (howlA * this.hollow[0].band + thin);
        r += g * (howlB * this.hollow[1].band + 0.7 * thin);
      }

      if (riverOn) {
        const g = mix(levels.river.from, levels.river.to, t);
        for (let k = 0; k < 2; k++) {
          const w = k ? wb : wa;
          this.deep[k].step(w);
          this.rapids[k].step(w);
          const x = g * (0.42 * this.deep[k].band + 0.11 * swirl * this.rapids[k].band);
          if (k) r += x;
          else l += x;
        }
      }

      if (fallOn) {
        const g = mix(levels.fall.from, levels.fall.to, t);
        // Water falls in lumps: the noise of the spray is grainy.
        const lump = wa * wb;
        const grain = 3 * lump * lump * wa;
        for (let k = 0; k < 2; k++) {
          const w = k ? wb : wa;
          this.body[k].step(w);
          this.roar[k].step(w);
          this.spray[k].step(w + (k ? -grain : grain));
          const x = g * (0.46 * fallSize * this.body[k].band + (0.09 + 0.1 * fallSize) * this.roar[k].band + (0.022 + 0.085 * fallNear) * this.spray[k].band);
          if (k) r += x * fallR;
          else l += x * fallL;
        }
        for (let k = 0; k < this.bubbles.length; k++) {
          const bubble = this.bubbles[k];
          if (bubble.silent) continue;
          const x = g * bubble.step();
          l += x * (fallL - 0.25 * this.bubblePan[k]);
          r += x * (fallR + 0.25 * this.bubblePan[k]);
        }
      }

      if (lifeOn) {
        let mono = 0;
        let dl = 0;
        let dr = 0;
        if (bellsOn) {
          const g = 0.2 * mix(levels.bells.from, levels.bells.to, t);
          for (const bell of this.herd) {
            const x = g * bell.step();
            mono += x;
            dl += x * (0.5 - 0.4 * bell.pan);
            dr += x * (0.5 + 0.4 * bell.pan);
          }
        }
        if (villageOn) {
          const g = 4 * mix(levels.village.from, levels.village.to, t);
          let x = 0;
          if (this.voice.busy) x += 0.035 * this.voice.step(wa);
          for (const knock of this.knocks) if (!knock.silent) x += knock.step();
          mono += g * x;
          dl += g * x * 0.55;
          dr += g * x * 0.55;
        }
        if (boatOn) {
          const g = 4.8 * mix(levels.boat.from, levels.boat.to, t);
          let x = 0;
          for (const thud of this.thuds) if (!thud.silent) x += thud.step();
          mono += g * x * 0.5;
          dl += g * x * 0.6;
          dr += g * x * 0.6;
        }
        if (pipeOn) {
          const [low, high, rush] = this.steel;
          low.step(wa);
          high.step(wb);
          rush.step(wa);
          const x = mix(levels.pipe.from, levels.pipe.to, t) * (0.9 * low.band + 0.6 * high.band + 0.07 * rush.band);
          mono += x * 0.3;
          dl += x;
          dr += x;
        }
        const back = 0.5 * slope[(this.at - early) & size] + 0.4 * slope[(this.at - late) & size];
        slope[this.at & size] = mono + 0.35 * back;
        this.at++;
        // Air and distance take the brilliance.
        this.farL += kFar * (dl * 2 * lifeL + 0.5 * back - this.farL);
        this.farR += kFar * (dr * 2 * lifeR + 0.42 * back - this.farR);
        l += this.farL;
        r += this.farR;
      }

      left[s] += this.dcL.step(l);
      right[s] += this.dcR.step(r);
    }
  }

  /** Bubbles of small water: the smaller, the more of them ring. */
  private gurgle(dt: number): void {
    const { dice, bubbles } = this;
    for (const b of bubbles) if (!b.silent) b.control();
    this.bubbleWait -= dt;
    const calm = 1 - smoothstep(0.15, 0.75, this.fallSize);
    if (this.bubbleWait > 0 || calm <= 0) return;
    const k = (this.bubble = (this.bubble + 1) % bubbles.length);
    bubbles[k].strike(dice.range(380, 1500), dice.range(0.01, 0.03), calm * this.fallNear * (0.012 + 0.05 * dice.unit() ** 3), 0.004);
    this.bubblePan[k] = dice.white();
    this.bubbleWait = dice.range(0.01, 0.075);
  }

  /** One cylinder, six or seven strokes a second, none quite as strong as the next: the exhaust thuds, the hull answers. */
  private chug(dt: number): void {
    const { dice, thuds } = this;
    this.thudWait -= dt;
    if (this.thudWait > 0) return;
    const force = 0.05 * dice.range(0.72, 1);
    thuds[0].strike(98 * dice.range(0.97, 1.03), 0.045, force);
    thuds[1].strike(214 * dice.range(0.96, 1.04), 0.024, force * 0.8);
    thuds[2].strike(560 * dice.range(0.9, 1.1), 0.009, force * 0.45);
    this.thudWait += 0.148 * dice.range(0.97, 1.03);
    if (this.thudWait < 0) this.thudWait = 0;
  }

  /** Somebody mends a roof, a cock crows, a dog answers. Mostly nothing happens. */
  private live(dt: number): void {
    const { dice, voice } = this;
    this.callWait -= dt;
    if (this.callWait <= 0 && !voice.busy) {
      if (dice.unit() < 0.55) voice.crow();
      else voice.bark();
      this.callWait = dice.range(5, 13);
    }
    this.knockWait -= dt;
    if (this.knockWait > 0) return;
    if (this.knocksLeft <= 0) this.knocksLeft = 4 + Math.floor(dice.unit() * 6);
    const force = 0.05 * dice.range(0.6, 1);
    this.knocks[0].strike(410 * dice.range(0.98, 1.02), 0.03, force);
    this.knocks[1].strike(1130 * dice.range(0.98, 1.02), 0.012, force * 0.6);
    this.knockWait = --this.knocksLeft > 0 ? dice.range(0.5, 0.62) : dice.range(4, 11);
  }
}
