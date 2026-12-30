import { clamp01, DcBlock, follow, lowpassCoef, mix, Noise, smoothstep, softClip, Svf, TAU, Wander } from './core';

export interface RoadControls {
  /** m/s */
  speed: number;
  /** 0..1 water on the asphalt. */
  wet: number;
  /** 0 smooth asphalt .. 1 concrete gutter and ramp. */
  rough: number;
  /** 0..1 share of the tyres that touch the ground. */
  contact: number;
  /** 0..1 slide of each tyre: FL, FR, RL, RR. */
  slip0: number;
  slip1: number;
  slip2: number;
  slip3: number;
  /** 0..1 bodywork against a barrier, and the side it is on. */
  scrape: number;
  side: number;
  /** 0..3 */
  boost: number;
}

/** Smooth gain that is linear within a block, so that nothing steps. */
class Ramp {
  value = 0;
  step = 0;
  aim(target: number, coef: number, n: number): void {
    this.step = ((target - this.value) * coef) / n;
  }
  get idle(): boolean {
    return this.value < 1e-5 && this.step < 1e-9;
  }
}

/**
 * One sliding tyre: rubber that sticks and slips. A tone with an unsteady pitch, rough around the edges.
 * Front and rear sit a fifth apart, left and right beat slowly against each other.
 */
class Squeal {
  private phase = 0;
  private readonly amp = new Ramp();
  private jitter = 0;
  private flutter = 0;
  private tired = 0;
  private hz: number;
  private inc = 0;
  private dInc = 0;

  constructor(private readonly fs: number, private readonly noise: Noise, private readonly base: number) {
    this.hz = base;
  }

  control(slip: number, speed: number, wet: number, drift: number, n: number): boolean {
    const blocks = this.fs / n;
    const bite = smoothstep(0.24, 0.8, slip) * smoothstep(3, 15, speed) * (1 - 0.72 * wet);
    // A long slide settles below its first bite, so that a big drift never turns into an alarm.
    this.tired += ((bite > 0.15 ? 1 : 0) - this.tired) * follow(bite > 0.15 ? 1.6 : 0.5, blocks);
    const target = bite * (1 - 0.45 * this.tired);
    this.amp.aim(target, follow(target > this.amp.value ? 0.045 : 0.085, blocks), n);
    this.hz = this.base * (1.06 - 0.2 * slip * slip + 0.0012 * speed) * (1 + 0.017 * drift);
    this.dInc = (this.hz / this.fs - this.inc) / n;
    if (this.inc === 0) { this.inc = this.hz / this.fs; this.dInc = 0; }
    return !this.amp.idle;
  }

  step(white: number, kJitter: number, kFlutter: number): number {
    this.jitter += kJitter * (white - this.jitter);
    this.flutter += kFlutter * (this.noise.white() - this.flutter);
    this.inc += this.dInc;
    this.amp.value += this.amp.step;
    this.phase += this.inc * (1 + 0.42 * this.jitter);
    if (this.phase >= 1) this.phase -= 1;
    const s = Math.sin(TAU * this.phase);
    return softClip(3 * s + 1.5 * s * s - 0.7) * this.amp.value * (0.8 + 5 * this.flutter);
  }
}

/**
 * Everything the car does to the road and the air: rolling, spray, sliding tyres, scraping, wind, and the burner.
 * The burner has its own output so that the mixer can treat it separately.
 */
export class RoadSynth {
  private readonly noise: Noise;
  private readonly rumble: readonly [Svf, Svf];
  private readonly roar: readonly [Svf, Svf];
  private readonly grit: Svf;
  private readonly spray: readonly [Svf, Svf];
  private readonly scrub: readonly [Svf, Svf];
  private readonly squealTone: readonly [Svf, Svf];
  private readonly wind: readonly [Svf, Svf];
  private readonly edge: Svf;
  private readonly metal: readonly Svf[];
  private readonly grind: Svf;
  private readonly tyres: readonly Squeal[];
  private readonly sub: Svf;
  private readonly flame: readonly [Svf, Svf];
  private readonly jet: readonly [Svf, Svf];
  private readonly throat: Svf;
  private readonly dc: readonly DcBlock[];
  private readonly gust: Wander;
  private readonly buffet: Wander;
  private readonly sway: Wander;
  private readonly slowPitch: Wander;

  private readonly gRumble = new Ramp();
  private readonly gRoar = new Ramp();
  private readonly gGrit = new Ramp();
  private readonly gSpray = new Ramp();
  private readonly gScrub = new Ramp();
  private readonly gWind = new Ramp();
  private readonly gMetal = new Ramp();
  private readonly gBoost = new Ramp();
  private speed = 0;
  private boost = 0;
  private flicker = 0;
  private chatter = 0;
  private splash = 0;
  private dullL = 0;
  private dullR = 0;
  private mistL = 0;
  private mistR = 0;
  private smokeL = 0;
  private smokeR = 0;
  private howl1 = 0;
  private howl2 = 0;
  private howlInc = 0;

  constructor(private readonly fs: number, seed = 5) {
    const noise = (this.noise = new Noise(seed));
    const pair = (hz: number, q: number): [Svf, Svf] => [new Svf(fs, hz, q), new Svf(fs, hz, q)];
    this.rumble = pair(90, 0.7);
    this.roar = pair(800, 0.55);
    this.grit = new Svf(fs, 1900, 0.8);
    this.spray = pair(4300, 0.6);
    this.scrub = pair(1300, 0.7);
    this.squealTone = pair(2000, 0.5);
    this.wind = pair(500, 0.6);
    this.edge = new Svf(fs, 1200, 5);
    this.metal = [740, 1270, 2130, 3490].map((hz, i) => new Svf(fs, hz, 16 - i * 2));
    this.grind = new Svf(fs, 170, 0.8);
    this.tyres = [880, 893, 587, 594].map((hz) => new Squeal(fs, noise, hz));
    this.sub = new Svf(fs, 78, 0.8);
    this.flame = pair(300, 0.7);
    this.jet = pair(3200, 0.8);
    this.throat = new Svf(fs, 900, 0.8);
    this.dc = [0, 1, 2, 3].map(() => new DcBlock(fs, 22));
    this.gust = new Wander(noise, 0.6, 375);
    this.buffet = new Wander(noise, 9, 375);
    this.sway = new Wander(noise, 0.25, 375);
    this.slowPitch = new Wander(noise, 4, 375);
  }

  render(left: Float32Array, right: Float32Array, boostL: Float32Array, boostR: Float32Array, c: RoadControls): void {
    const { fs, noise } = this;
    const n = left.length;
    const blocks = fs / n;
    this.speed += (Math.abs(c.speed) - this.speed) * follow(0.05, blocks);
    const v = this.speed;
    // 1 at 270 km/h, the fastest a boost gets.
    const vn = v / 75;
    const wet = clamp01(c.wet);
    const rough = clamp01(c.rough);
    const quick = follow(0.03, blocks);

    // Rolling: a dull rumble from the carcass, the roar of the tread around 1 kHz, stones on rough ground.
    const roll = clamp01(c.contact) * smoothstep(0.3, 4, v) * vn ** 1.35;
    this.gRumble.aim(roll * (0.62 + 1.5 * rough), quick, n);
    this.gRoar.aim(roll * 0.15 * (1 + 0.5 * rough) * (1 - 0.25 * wet), quick, n);
    this.gGrit.aim(roll * (0.03 + 0.5 * rough), quick, n);
    this.gSpray.aim(roll * wet * 0.105, quick, n);
    for (const f of this.rumble) f.set(72 + 50 * vn, 0.8);
    for (const f of this.roar) f.set(560 + 520 * vn, 0.5);
    this.grit.set(1300 + 1500 * vn, 0.8);
    const kSplash = lowpassCoef(22, fs);

    // Sliding
    const drift = this.slowPitch.step();
    const slips = [c.slip0, c.slip1, c.slip2, c.slip3];
    let squealing = false;
    let slide = 0;
    for (let k = 0; k < 4; k++) {
      const slip = clamp01(slips[k]) * clamp01(c.contact);
      slide += slip * 0.25;
      if (this.tyres[k].control(slip, v, wet, drift, n)) squealing = true;
    }
    this.gScrub.aim(smoothstep(0.08, 0.8, slide) * smoothstep(2, 22, v) * (0.13 + 0.05 * wet), follow(0.06, blocks), n);
    for (const f of this.scrub) f.set(mix(950, 1700, wet) * (1 - 0.25 * slide), 0.7);
    const kRubber = lowpassCoef(mix(2100, 3000, wet), fs);
    const kMist = lowpassCoef(5200, fs);
    const kJitter = lowpassCoef(38, fs);
    const kFlutter = lowpassCoef(26, fs);

    // Wind grows with the square of the speed and gets brighter.
    const breath = 1 + 0.2 * this.gust.step() + 0.1 * this.buffet.step();
    this.gWind.aim(0.5 * vn * vn * Math.max(0.3, breath), follow(0.05, blocks), n);
    for (const f of this.wind) f.set(170 + 950 * vn ** 1.3, 0.6);
    this.edge.set(700 + 800 * vn + 60 * this.sway.step(), 4.5);

    // Barrier
    this.gMetal.aim(clamp01(c.scrape) * smoothstep(1, 25, v), follow(c.scrape > this.gMetal.value ? 0.015 : 0.06, blocks), n);
    const scraping = !this.gMetal.idle;
    if (scraping) for (let k = 0; k < 4; k++) this.metal[k].set([740, 1270, 2130, 3490][k] * (0.92 + 0.16 * vn + 0.02 * drift * (k - 1)), 16 - k * 2);
    const kChatter = lowpassCoef(42, fs);
    const panL = 0.5 - 0.35 * c.side;
    const panR = 0.5 + 0.35 * c.side;

    // Burner
    this.boost += (c.boost - this.boost) * follow(c.boost > this.boost ? 0.13 : 0.2, blocks);
    const b = this.boost;
    this.gBoost.aim(0.6 * Math.min(1, b) + 0.2 * Math.max(0, b - 1), follow(0.05, blocks), n);
    const burning = !this.gBoost.idle;
    const rise = Math.max(0, b - 1);
    if (burning) {
      this.sub.set(66 + 14 * rise, 0.9);
      for (const f of this.flame) f.set(250 * (1 + 0.3 * rise), 0.62);
      for (const f of this.jet) f.set(1900 + 800 * rise, 0.8);
      this.throat.set(620 + 330 * rise, 0.9);
    }
    // Each level lifts the howl by a fourth.
    const howlTo = (146.8 * 2 ** ((5 * rise) / 12)) / fs;
    if (this.howlInc === 0) this.howlInc = howlTo;
    const dHowl = (howlTo - this.howlInc) / n;
    const kFlicker = lowpassCoef(46, fs);

    for (let s = 0; s < n; s++) {
      const wa = noise.white();
      const wb = noise.white();
      const wm = 0.7 * (wa + wb);
      let l = 0;
      let r = 0;
      let hissL = 0;
      let hissR = 0;

      this.gRumble.value += this.gRumble.step;
      this.gRoar.value += this.gRoar.step;
      this.gGrit.value += this.gGrit.step;
      this.rumble[0].step(wa + 0.6 * wb);
      this.rumble[1].step(wb + 0.6 * wa);
      this.roar[0].step(wa);
      this.roar[1].step(wb);
      this.grit.step(wm * wm * wm);
      const grit = this.gGrit.value * this.grit.band;
      l += this.gRumble.value * this.rumble[0].low + this.gRoar.value * this.roar[0].band + grit;
      r += this.gRumble.value * this.rumble[1].low + this.gRoar.value * this.roar[1].band + 0.8 * grit;

      this.gSpray.value += this.gSpray.step;
      if (this.gSpray.value > 1e-5) {
        this.splash += kSplash * (wm - this.splash);
        const wave = this.gSpray.value * (1 + 6 * this.splash);
        this.spray[0].step(wb);
        this.spray[1].step(wa);
        hissL = wave * this.spray[0].band;
        hissR = wave * this.spray[1].band;
      }

      this.gScrub.value += this.gScrub.step;
      if (this.gScrub.value > 1e-5) {
        this.scrub[0].step(wa);
        this.scrub[1].step(wb);
        l += this.gScrub.value * this.scrub[0].band;
        r += this.gScrub.value * this.scrub[1].band;
      }
      // Rubber and road swallow the top end; without this the whole mix turns to hiss.
      this.dullL += kRubber * (l - this.dullL);
      this.dullR += kRubber * (r - this.dullR);
      this.mistL += kMist * (hissL - this.mistL);
      this.mistR += kMist * (hissR - this.mistR);
      l = this.dullL + this.mistL;
      r = this.dullR + this.mistR;
      if (squealing) {
        const t = this.tyres;
        const near = t[0].step(wa, kJitter, kFlutter) + t[2].step(wb, kJitter, kFlutter);
        const far = t[1].step(wb, kJitter, kFlutter) + t[3].step(wa, kJitter, kFlutter);
        this.squealTone[0].step(near);
        this.squealTone[1].step(far);
        const a = 0.105 * (this.squealTone[0].band + 0.2 * near);
        const d = 0.105 * (this.squealTone[1].band + 0.2 * far);
        l += a + 0.45 * d;
        r += d + 0.45 * a;
      }

      this.gWind.value += this.gWind.step;
      this.wind[0].step(wb + 0.35 * wa);
      this.wind[1].step(wa - 0.35 * wb);
      this.edge.step(wa);
      const whistle = 0.05 * this.edge.band;
      l += this.gWind.value * (this.wind[0].low + whistle);
      r += this.gWind.value * (this.wind[1].low - whistle);

      if (scraping) {
        this.gMetal.value += this.gMetal.step;
        this.chatter += kChatter * (wb - this.chatter);
        const strike = wa * wa * wa * (0.5 + 9 * Math.abs(this.chatter));
        const g = this.gMetal.value;
        let m = 0;
        for (let k = 0; k < 4; k++) { this.metal[k].step(strike); m += this.metal[k].band; }
        this.grind.step(wb * (1 + 6 * this.chatter));
        const noiseBed = 0.55 * m + 0.5 * this.grind.low;
        l += g * noiseBed * 2 * panL;
        r += g * noiseBed * 2 * panR;
      }
      left[s] = this.dc[0].step(l);
      right[s] = this.dc[1].step(r);

      if (burning) {
        this.gBoost.value += this.gBoost.step;
        const g = this.gBoost.value;
        this.flicker += kFlicker * (wa - this.flicker);
        const flame = 0.75 + 7 * this.flicker;
        this.sub.step(wm);
        this.flame[0].step(wa * flame);
        this.flame[1].step(wb * flame);
        this.jet[0].step(wb);
        this.jet[1].step(wa);
        this.howlInc += dHowl;
        this.howl1 += this.howlInc;
        this.howl2 += this.howlInc * 1.504;
        if (this.howl1 >= 1) this.howl1 -= 1;
        if (this.howl2 >= 1) this.howl2 -= 1;
        this.throat.step(softClip(2.6 * Math.sin(TAU * this.howl1)) + 0.7 * softClip(2.6 * Math.sin(TAU * this.howl2)));
        const centre = 0.95 * this.sub.low + 0.075 * this.throat.band * (1 + 3 * this.flicker);
        const hiss = 0.075 + 0.035 * rise;
        this.smokeL += kMist * (0.5 * this.flame[0].band + hiss * this.jet[0].band - this.smokeL);
        this.smokeR += kMist * (0.5 * this.flame[1].band + hiss * this.jet[1].band - this.smokeR);
        boostL[s] = this.dc[2].step(g * (centre + this.smokeL));
        boostR[s] = this.dc[3].step(g * (centre + this.smokeR));
      } else {
        boostL[s] = 0;
        boostR[s] = 0;
      }
    }
    if (!burning) this.gBoost.value = 0;
    if (!scraping) this.gMetal.value = 0;
  }
}
