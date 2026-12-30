import { describe, expect, it } from 'vitest';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { AmbienceSynth, type AmbienceControls } from '../../src/audio/dsp/ambience';
import { EngineSynth, type EngineControls } from '../../src/audio/dsp/engine';
import { ENGINE_KINDS, ENGINES, RIVAL_ENGINES, type EngineKind } from '../../src/audio/dsp/engineProfiles';
import { degree, pluck } from '../../src/audio/dsp/instruments';
import { Noise } from '../../src/audio/dsp/core';
import { Limiter } from '../../src/audio/dsp/limiter';
import { buildSound, LOOPS, SOUND_NAMES } from '../../src/audio/dsp/oneshots';
import { RivalSynth, type RivalControls } from '../../src/audio/dsp/rival';
import { RoadSynth, type RoadControls } from '../../src/audio/dsp/road';
import { SPEC } from '../../src/audio/worklet/spec';
// @ts-expect-error a plain script without types
import { fft } from '../../tools/audio-analyze.mjs';

const FS = 48000;
const BLOCK = 128;

// The parameter table of the worklet has to offer every control of the synths; this line fails to compile otherwise.
const REST: { engine: EngineControls; rival: RivalControls; road: RoadControls; ambience: AmbienceControls } = {
  engine: SPEC['vn-engine'], rival: SPEC['vn-rival'], road: SPEC['vn-road'], ambience: SPEC['vn-ambience'],
};

type Drive<C> = (t: number, controls: C) => void;

/** Renders blocks of 128 samples like the browser does. `outputs` channels are handed to `render`. */
function run<C>(seconds: number, outputs: number, rest: C, render: (out: Float32Array[], c: C) => void, drive: Drive<C>): Float32Array[] {
  const n = Math.floor((seconds * FS) / BLOCK) * BLOCK;
  const out = Array.from({ length: outputs }, () => new Float32Array(n));
  const controls = { ...rest };
  for (let i = 0; i < n; i += BLOCK) {
    drive(i / FS, controls);
    render(out.map((c) => c.subarray(i, i + BLOCK)), controls);
  }
  return out;
}

const engine = (seconds: number, drive: Drive<EngineControls>, kind: EngineKind = 'v8', silentNoise = false): Float32Array[] => {
  const synth = new EngineSynth(FS, ENGINES[kind]);
  if (silentNoise) (synth as unknown as { noise: Noise }).noise.white = () => 0;
  return run(seconds, 2, REST.engine, ([l, r], c) => synth.render(l, r, c), drive);
};
const road = (seconds: number, drive: Drive<RoadControls>): Float32Array[] => {
  const synth = new RoadSynth(FS);
  return run(seconds, 4, REST.road, ([l, r, bl, br], c) => synth.render(l, r, bl, br, c), drive);
};
const ambience = (seconds: number, drive: Drive<AmbienceControls>): Float32Array[] => {
  const synth = new AmbienceSynth(FS);
  return run(seconds, 2, REST.ambience, ([l, r], c) => synth.render(l, r, c), drive);
};
const rival = (seconds: number, drive: Drive<RivalControls>): Float32Array[] => {
  const synth = new RivalSynth(FS);
  return run(seconds, 1, REST.rival, ([out], c) => synth.render(out, c), drive);
};

const rms = (x: Float32Array, from = 0, to = x.length / FS): number => {
  let sum = 0;
  const a = Math.round(from * FS), b = Math.round(to * FS);
  for (let i = a; i < b; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / (b - a));
};
const peak = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const mean = (x: Float32Array): number => x.reduce((m, v) => m + v, 0) / x.length;
const db = (x: number): number => 20 * Math.log10(x + 1e-12);

/** Magnitudes in dB with a window whose side lobes stay below -90 dB. */
function spectrum(x: Float32Array, from: number, size = 32768): Float64Array {
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const p = (2 * Math.PI * i) / size;
    re[i] = x[Math.round(from * FS) + i] * (0.35875 - 0.48829 * Math.cos(p) + 0.14128 * Math.cos(2 * p) - 0.01168 * Math.cos(3 * p));
  }
  fft(re, im);
  return Float64Array.from({ length: size / 2 }, (_, i) => db(Math.hypot(re[i], im[i]) / (size * 0.18)));
}
const loudestHz = (s: Float64Array, lo: number, hi: number): number => {
  const bin = FS / (s.length * 2);
  let best = Math.ceil(lo / bin);
  for (let i = best; i < hi / bin; i++) if (s[i] > s[best]) best = i;
  // Parabola through the three highest points.
  const [a, b, c] = [s[best - 1], s[best], s[best + 1]];
  return (best + (0.5 * (a - c)) / (a - 2 * b + c)) * bin;
};

/** Every channel is finite, stays inside the range and carries no offset. */
function expectClean(channels: Float32Array[], limit = 1): void {
  for (const c of channels) {
    expect(c.every(Number.isFinite)).toBe(true);
    expect(peak(c)).toBeLessThan(limit);
    expect(Math.abs(mean(c))).toBeLessThan(2e-3);
  }
}

describe('engine', () => {
  it.each(ENGINE_KINDS)('%s survives a wild ride without overload or offset', (kind) => {
    expectClean(engine(12, (t, c) => {
      c.rpm = Math.min(1, Math.max(0, (t * 0.31) % 1.1));
      c.throttle = Math.sin(t * 3) > -0.4 ? 1 : 0;
      c.blip = Math.sin(t * 9) > 0.95 ? 0.8 : 0;
      c.cut = (t * 1.7) % 1 < 0.06 ? 1 : 0;
      c.gear = 1 + (Math.floor(t) % 7);
      c.speed = t * 6;
      c.boost = Math.floor(t / 3) % 4;
      c.doppler = 1 + 0.2 * Math.sin(t);
    }, kind));
  });

  it.each([0.3, 0.6, 0.9])('sings the firing order at rpm %d', (rpm) => {
    const { idle, redline, order } = ENGINES.v8;
    const [left, right] = engine(2.2, (_, c) => { c.rpm = rpm; c.throttle = 1; });
    const firing = ((idle + (redline - idle) * rpm) / 120) * order.length;
    const hz = loudestHz(spectrum(left.map((v, i) => v + right[i]), 1.4), firing * 0.8, firing * 1.2);
    expect(Math.abs(hz / firing - 1)).toBeLessThan(0.012);
  });

  it('is much louder and brighter under load than with a closed throttle', () => {
    const [on] = engine(2, (_, c) => { c.rpm = 0.7; c.throttle = 1; });
    const [off] = engine(4, (_, c) => { c.rpm = 0.7; });
    expect(db(rms(on, 1, 2)) - db(rms(off, 3, 4))).toBeGreaterThan(5);
  });

  it('cuts the torque during a shift and answers with a crack', () => {
    const [x] = engine(2, (t, c) => { c.rpm = 0.95; c.throttle = 1; c.cut = t > 1.5 && t < 1.57 ? 1 : 0; });
    const before = rms(x, 1.3, 1.5);
    expect(rms(x, 1.54, 1.57)).toBeLessThan(before * 0.45);
    expect(rms(x, 1.575, 1.6)).toBeGreaterThan(before * 0.8);
  });

  it('crackles on the overrun', () => {
    const [x] = engine(3, (t, c) => { c.rpm = 0.8 - Math.max(0, t - 1) * 0.12; c.throttle = t < 1 ? 1 : 0; });
    // Peaks far above the average level: single bangs, not a steady tone.
    const tail = x.subarray(Math.round(1.25 * FS), Math.round(2.6 * FS));
    expect(peak(tail) / rms(tail)).toBeGreaterThan(5);
  });

  it('does not fold overtones back below 18 kHz', () => {
    const rpm = 0.83;
    // The V10: without turbochargers nothing but the crankshaft makes a tone.
    const [x] = engine(2.2, (_, c) => { c.rpm = rpm; c.throttle = 1; }, 'v10', true);
    const cycle = (ENGINES.v10.idle + (ENGINES.v10.redline - ENGINES.v10.idle) * rpm) / 120;
    const s = spectrum(x, 1.4);
    const bin = FS / 32768;
    let line = -200, between = -200;
    for (let i = 20; i < 18000 / bin; i++) {
      const place = (i * bin) / cycle;
      const off = Math.abs(place - Math.round(place));
      if (off < 0.1) line = Math.max(line, s[i]);
      // Real overtones sit on multiples of the engine cycle, mirrored ones anywhere.
      else if (off > 0.3) between = Math.max(between, s[i]);
    }
    expect(line - between).toBeGreaterThan(55);
  });

  it('bounces off the limiter only when revving freely at the red line', () => {
    const level = (rpm: number): number => {
      const [x] = engine(2, (_, c) => { c.rpm = rpm; c.throttle = 1; });
      let lowest = 1;
      for (let t = 0.5; t < 1.4; t += 0.01) lowest = Math.min(lowest, rms(x, t, t + 0.02) / rms(x, 0.3, 1.4));
      return lowest;
    };
    expect(level(1)).toBeLessThan(0.6);
    expect(level(0.96)).toBeGreaterThan(0.75);
  });
});

describe('the voices of the cars', () => {
  interface Heard {
    /** dB. */
    loud: number;
    /** Share of the sound below 300 Hz. */
    deep: number;
    /** Hz: where its middle lies. */
    middle: number;
    /** dB: what sounds beside the notes of the two exhaust sides and of both together. */
    rough: number;
  }
  /** A car at full throttle. */
  const hear = ({ voice }: { voice: EngineKind }, rpm: number): Heard => {
    const { idle, redline, order } = ENGINES[voice];
    const [left, right] = engine(2.2, (_, c) => { c.rpm = rpm; c.throttle = 1; }, voice, true);
    const s = spectrum(left.map((v, i) => (v + right[i]) / 2), 1.4);
    const bin = FS / 32768;
    const cycle = (idle + (redline - idle) * rpm) / 120;
    let all = 0, low = 0, sum = 0, notes = 0, others = 0;
    for (let i = Math.round(20 / bin); i < 8000 / bin; i++) {
      const e = 10 ** (s[i] / 10);
      const place = (i * bin) / cycle;
      const near = Math.round(place);
      all += e;
      sum += e * i * bin;
      if (i * bin < 300) low += e;
      if (Math.abs(place - near) < 0.3 && near % (order.length / 2) === 0) notes += e;
      else others += e;
    }
    return { loud: 10 * Math.log10(all), deep: low / all, middle: sum / all, rough: 10 * Math.log10(others / notes) };
  };
  const [SAOLA, BAOGAM, TRISAO, BOTOT] = ['saola', 'baogam', 'trisao', 'botot'].map((id) => VEHICLES.find((v) => v.id === id)!);
  const over = (car: { voice: EngineKind }, of: keyof Heard): number =>
    [0.3, 0.45, 0.6, 0.75, 0.9].reduce((sum, rpm) => sum + hear(car, rpm)[of], 0) / 5;

  it('are equally loud, for the player and as rivals', () => {
    for (const levels of [
      VEHICLES.map((car) => over(car, 'loud')),
      VEHICLES.map((car) => [0.4, 0.6, 0.8].reduce((sum, rpm) => {
        const [x] = rival(2, (_, c) => { c.kind = ENGINE_KINDS.indexOf(car.voice); c.rpm = rpm; c.throttle = 1; });
        return sum + db(rms(x, 1, 2)) / 3;
      }, 0)),
    ]) expect(Math.max(...levels) - Math.min(...levels), levels.map((l) => l.toFixed(1)).join(' ')).toBeLessThan(4);
  });

  it('BÒ TÓT is the deepest, BÁO GẤM and TRĨ SAO sound higher than the SAO LA', () => {
    for (const car of [SAOLA, BAOGAM, TRISAO]) expect(over(BOTOT, 'deep'), car.name).toBeGreaterThan(over(car, 'deep'));
    for (const car of [BAOGAM, TRISAO]) expect(over(car, 'middle'), car.name).toBeGreaterThan(over(SAOLA, 'middle') * 1.05);
    expect(over(BOTOT, 'middle')).toBeLessThan(over(SAOLA, 'middle') * 0.9);
  });

  it('TRĨ SAO hums on one note, BÁO GẤM is the roughest', () => {
    for (const car of [SAOLA, BAOGAM, BOTOT]) expect(over(TRISAO, 'rough'), car.name).toBeLessThan(over(car, 'rough') - 4);
    for (const car of [SAOLA, TRISAO, BOTOT]) expect(over(BAOGAM, 'rough'), car.name).toBeGreaterThan(over(car, 'rough') + 1);
  });
});

describe('rivals', () => {
  it('every engine is clean, follows the revs and shifts with the Doppler factor', () => {
    RIVAL_ENGINES.forEach(({ idle, redline, order }, kind) => {
      const tone = (doppler: number): number => {
        const channels = rival(2.2, (_, c) => { c.kind = kind; c.rpm = 0.7; c.throttle = 0.9; c.doppler = doppler; c.air = 0.5; });
        expectClean(channels);
        const firing = ((idle + (redline - idle) * 0.7) / 120) * order.length * doppler;
        return loudestHz(spectrum(channels[0], 1.4), firing * 0.85, firing * 1.15) / firing;
      };
      expect(Math.abs(tone(1) - 1)).toBeLessThan(0.012);
      expect(Math.abs(tone(1.2) - 1)).toBeLessThan(0.012);
    });
  });
});

describe('road', () => {
  const at = (drive: Drive<RoadControls>): Float32Array[] => {
    const out = road(2.5, drive);
    expectClean(out);
    return out.map((c) => c.subarray(FS));
  };

  it('is silent at rest and grows with speed', () => {
    expect(peak(at(() => undefined)[0])).toBeLessThan(1e-4);
    const slow = db(rms(at((_, c) => { c.speed = 20; })[0]));
    const fast = db(rms(at((_, c) => { c.speed = 65; })[0]));
    expect(fast - slow).toBeGreaterThan(10);
  });

  it('adds spray on wet asphalt', () => {
    const top = (wet: number): number => {
      const s = spectrum(at((_, c) => { c.speed = 45; c.wet = wet; })[0], 0.2);
      let sum = 0;
      for (let i = Math.round((3000 * 32768) / FS); i < (6000 * 32768) / FS; i++) sum += 10 ** (s[i] / 10);
      return 10 * Math.log10(sum);
    };
    expect(top(1) - top(0)).toBeGreaterThan(6);
  });

  it('squeals only when the tyres really slide', () => {
    const level = (slip: number): number => db(rms(at((_, c) => { c.speed = 35; c.slip0 = c.slip1 = slip * 0.6; c.slip2 = c.slip3 = slip; })[0]));
    expect(level(0.15) - level(0)).toBeLessThan(1.5);
    expect(level(0.85) - level(0)).toBeGreaterThan(8);
  });

  it('the burner is silent without boost and climbs with every level', () => {
    const levels = [0, 1, 2, 3].map((boost) => rms(at((_, c) => { c.boost = boost; })[2]));
    expect(levels[0]).toBe(0);
    for (let i = 1; i < 4; i++) expect(levels[i]).toBeGreaterThan(levels[i - 1] * 1.1);
  });
});

describe('ambience', () => {
  it('is silent when everything is off and clean when everything is on', () => {
    expect(peak(ambience(2, () => undefined)[0])).toBeLessThan(1e-6);
    expectClean(ambience(30, (_, c) => { c.sea = c.forest = c.rain = c.breeze = c.train = 1; }));
  });

  it.each(['sea', 'forest', 'rain', 'breeze', 'train'] as const)('%s can be heard on its own', (part) => {
    const [left, right] = ambience(12, (_, c) => { c[part] = 1; });
    expect(db(rms(left, 2, 12))).toBeGreaterThan(-62);
    expect(db(rms(right, 2, 12))).toBeGreaterThan(-62);
  });
});

describe('the voices of single places', () => {
  const VOICES = ['pines', 'cicadas', 'crickets', 'wind', 'river', 'fall', 'bells', 'village', 'boat', 'pipe'] as const;
  /** Share of the energy between two frequencies. */
  const share = (x: Float32Array, lo: number, hi: number): number => {
    let part = 0;
    let all = 0;
    for (const from of [4, 7, 10, 13]) {
      const s = spectrum(x, from);
      for (let i = 14; i < s.length; i++) {
        const e = 10 ** (s[i] / 10);
        all += e;
        if (i * FS / 32768 >= lo && i * FS / 32768 < hi) part += e;
      }
    }
    return part / all;
  };

  it('are clean all at once, and never louder than the surf by much', () => {
    const all = ambience(24, (_, c) => { for (const key of VOICES) c[key] = 1; c.fallNear = 1; c.fallSize = 1; });
    expectClean(all);
    const [sea] = ambience(24, (_, c) => { c.sea = 1; });
    expect(db(rms(all[0], 4, 24)) - db(rms(sea, 4, 24))).toBeLessThan(9);
  });

  it.each(VOICES)('%s can be heard on both sides', (part) => {
    const [left, right] = ambience(20, (_, c) => { c[part] = 1; });
    expect(db(rms(left, 2, 20))).toBeGreaterThan(-62);
    expect(db(rms(right, 2, 20))).toBeGreaterThan(-62);
  });

  it('sound like what they are: insects high, a river and a ridge low, pines in between', () => {
    const alone = (part: (typeof VOICES)[number]): Float32Array => ambience(15, (_, c) => { c[part] = 1; })[0];
    expect(share(alone('cicadas'), 4000, 8000)).toBeGreaterThan(0.9);
    expect(share(alone('crickets'), 2500, 5200)).toBeGreaterThan(0.9);
    expect(share(alone('river'), 0, 1000)).toBeGreaterThan(0.55);
    expect(share(alone('wind'), 0, 1000)).toBeGreaterThan(0.75);
    expect(share(alone('pines'), 300, 6000)).toBeGreaterThan(0.7);
    expect(share(alone('village'), 200, 2500)).toBeGreaterThan(0.8);
    expect(share(alone('boat'), 60, 700)).toBeGreaterThan(0.7);
    expect(share(alone('pipe'), 60, 700)).toBeGreaterThan(0.85);
  });

  it('wind on a ridge rises and falls, but never dies down', () => {
    const [left, right] = ambience(60, (_, c) => { c.wind = 1; });
    const levels: number[] = [];
    for (let t = 3; t < 58; t += 1.5) levels.push(db(Math.hypot(rms(left, t, t + 1.5), rms(right, t, t + 1.5))));
    const range = Math.max(...levels) - Math.min(...levels);
    expect(range).toBeGreaterThan(5);
    expect(range).toBeLessThan(18);
  });

  it('come on top of the common ones without touching them', () => {
    const wood = (c: AmbienceControls): void => { c.forest = 0.8; c.sea = 0.4; c.breeze = 0.5; };
    const [plain] = ambience(6, (_, c) => wood(c));
    const [extra] = ambience(6, (_, c) => { c.pines = c.bells = 0.7; });
    const [both] = ambience(6, (_, c) => { wood(c); c.pines = c.bells = 0.7; });
    let worst = 0;
    for (let i = 0; i < both.length; i++) worst = Math.max(worst, Math.abs(both[i] - plain[i] - extra[i]));
    expect(worst).toBeLessThan(1e-6);
  });

  it('a waterfall swells when one passes, and moves from ahead to the side', () => {
    const [left, right] = ambience(8, (t, c) => {
      const near = Math.max(0, 1 - Math.abs(t - 4) / 4);
      c.fall = 0.15 + 0.8 * near ** 2;
      c.fallNear = near;
      c.fallPan = -0.8 * near;
      c.fallSize = 0.9;
    });
    expect(db(rms(left, 3.8, 4.2)) - db(rms(left, 0.5, 1))).toBeGreaterThan(8);
    expect(db(rms(left, 3.8, 4.2)) - db(rms(right, 3.8, 4.2))).toBeGreaterThan(5);
  });

  it('fade out completely', () => {
    const [x] = ambience(16, (t, c) => { for (const key of VOICES) c[key] = t < 3 ? 1 : 0; });
    expect(peak(x.subarray(15 * FS))).toBeLessThan(1e-5);
  });
});

describe('limiter', () => {
  const master = (input: (i: number) => number, seconds = 1.5): Float32Array => {
    const limiter = new Limiter(FS);
    const n = Math.floor((seconds * FS) / BLOCK) * BLOCK;
    const x = Float32Array.from({ length: n }, (_, i) => input(i));
    const out = new Float32Array(n), other = new Float32Array(n);
    for (let i = 0; i < n; i += BLOCK) limiter.process(x.subarray(i, i + BLOCK), x.subarray(i, i + BLOCK), out.subarray(i, i + BLOCK), other.subarray(i, i + BLOCK));
    expect(other).toEqual(out);
    return out;
  };

  it('never lets a sample past the ceiling', () => {
    const noise = new Noise(3);
    const cases: ((i: number) => number)[] = [
      () => 4 * noise.white(),
      (i) => 3 * Math.sin(i * 0.13),
      (i) => (i % 5000 === 77 ? 9 : 0.1 * noise.white()),
      (i) => (i > 30000 ? 6 : 0) * Math.sin(i * 0.02),
    ];
    for (const input of cases) expect(peak(master(input))).toBeLessThanOrEqual(0.8901);
  });

  it('leaves quiet sound alone, only a little later', () => {
    const x = (i: number): number => 0.12 * Math.sin(i * 0.05);
    const out = master(x);
    let delay = 0;
    for (let d = 0; d < 128; d++) if (Math.abs(out[30000] - x(30000 - d)) < 1e-5 && Math.abs(out[30001] - x(30001 - d)) < 1e-5) { delay = d; break; }
    expect(delay).toBeGreaterThan(0);
    for (let i = 20000; i < 20200; i++) expect(Math.abs(out[i] - x(i - delay))).toBeLessThan(1e-5);
  });

  it('lets go again after a peak', () => {
    const out = master((i) => (i > 10000 && i < 12000 ? 5 : 0.1) * Math.sin(i * 0.09), 4);
    expect(rms(out, 3.5, 4) / (0.1 / Math.SQRT2)).toBeGreaterThan(0.97);
  });
});

describe('one-shot sounds', () => {
  it.each([...LOOPS])('%s goes round without a jump', (name) => {
    const [c] = buildSound(name, FS);
    const steps = c.map((v, i) => (i ? Math.abs(v - c[i - 1]) : 0));
    expect(Math.abs(c[0] - c[c.length - 1])).toBeLessThan(peak(steps));
    expect(peak(c)).toBeCloseTo(0.9, 3);
    // As loud at the seam as in the middle.
    const part = Math.round(0.4 * FS);
    expect(rms(c.subarray(0, part)) / rms(c.subarray(part * 4, part * 5))).toBeGreaterThan(0.6);
    expect(rms(c.subarray(c.length - part)) / rms(c.subarray(part * 4, part * 5))).toBeGreaterThan(0.6);
  });

  it.each(SOUND_NAMES.filter((name) => !LOOPS.has(name)))('%s starts and ends in silence at full level', (name) => {
    const channels = buildSound(name, FS);
    expect(channels.length === 1 || channels.length === 2).toBe(true);
    for (const c of channels) {
      expect(c.every(Number.isFinite)).toBe(true);
      expect(Math.abs(c[0])).toBe(0);
      expect(Math.abs(c[c.length - 1])).toBeLessThan(1e-4);
      expect(Math.abs(mean(c))).toBeLessThan(2e-3);
      expect(c.length / FS).toBeLessThan(5);
    }
    expect(Math.max(...channels.map(peak))).toBeCloseTo(0.9, 3);
  });

  it('is the same every time and works at other rates', () => {
    expect(buildSound('hitA', FS)).toEqual(buildSound('hitA', FS));
    expect(buildSound('count', 44100)[0].length).toBeCloseTo(0.42 * 44100, -1);
  });

  it('plays its strings in tune', () => {
    for (const n of [3, 5, 8, 10, 13, 16]) {
      const out = new Float32Array(FS);
      pluck(out, FS, new Noise(5), 0, degree(n), 1, 0.6);
      const hz = loudestHz(spectrum(out, 0.12), degree(n) * 0.95, degree(n) * 1.05);
      expect(Math.abs(1200 * Math.log2(hz / degree(n)))).toBeLessThan(4);
    }
  });
});
