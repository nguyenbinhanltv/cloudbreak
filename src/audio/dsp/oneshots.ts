import { clamp01, mix, Noise, Svf } from './core';
import { air, bamboo, degree, gong, monochord, pluck, ring, room, soften, swell, warm } from './instruments';

/**
 * Every short sound of the game, computed once into buffers. A builder returns one channel, or two for sounds that
 * carry their own room. `finish` brings all of them to the same peak, so loudness is decided only in the mixer.
 */
type Builder = (fs: number, noise: Noise) => Float32Array[];

const sketch = (fs: number, seconds: number): Float32Array => new Float32Array(Math.round(seconds * fs));

/** Shared recipe for hits: `weight` 0 tap .. 1 wreck, `metal` 0 concrete .. 1 sheet metal. */
function crash(fs: number, noise: Noise, weight: number, metal: number): Float32Array[] {
  const out = sketch(fs, mix(0.4, 1.5, weight));
  // The body of the car taking the blow.
  ring(out, fs, 0, mix(150, 96, weight), mix(0.03, 0.1, weight), mix(0.5, 1.1, weight), { to: mix(95, 44, weight), glide: 0.05, attack: 0.002 });
  ring(out, fs, 0.002, mix(260, 190, weight), mix(0.02, 0.05, weight), 0.5, { to: 120, glide: 0.04, attack: 0.0015 });
  // Structure giving way in several quick steps.
  const steps = Math.round(mix(1, 6, weight));
  let at = 0;
  for (let k = 0; k < steps; k++) {
    const g = 0.95 * 0.72 ** k * noise.range(0.7, 1.1);
    const centre = noise.range(420, 1300);
    air(out, fs, noise, at, mix(0.05, 0.17, weight) * noise.range(0.7, 1.3), g * 1.5, (x) => centre * (1.5 - x), 0.6, (x) => Math.min(1, x * 60) * (1 - x) ** 3);
    for (let m = 0; m < 5; m++) {
      const hz = 210 * 1.62 ** (m + noise.unit()) * mix(0.8, 1.15, metal);
      ring(out, fs, at, hz, noise.range(0.018, 0.075) * mix(0.7, 1.5, metal), g * mix(0.12, 0.34, metal) * (1 - 0.12 * m), { to: hz * noise.range(0.94, 1), glide: 0.03, phase: noise.unit() });
    }
    at += noise.range(0.012, 0.055);
  }
  // Splinters and small stones settling.
  const bits = Math.round(mix(0, 26, weight ** 1.3));
  for (let k = 0; k < bits; k++) {
    const t = 0.05 + (out.length / fs - 0.15) * noise.unit() ** 1.7;
    ring(out, fs, t, noise.range(1500, 5200), noise.range(0.004, 0.018), 0.16 * noise.range(0.3, 1) * (1 - 0.7 * (t * fs) / out.length));
  }
  if (weight > 0.4) air(out, fs, noise, 0.02, out.length / fs - 0.03, 0.3 * weight, (x) => 1700 - 900 * x, 0.6, (x) => Math.min(1, x * 20) * (1 - x) ** 2.5);
  warm(out, mix(1, 1.5, weight));
  return [out];
}

/** Notes of one reward: [seconds, degree, gain]. Bamboo for the attack, string for the glow. */
function motif(fs: number, noise: Noise, notes: readonly (readonly [number, number, number])[], seconds: number, wet = 0.16): Float32Array[] {
  const out = sketch(fs, seconds);
  for (const [t, n, g] of notes) {
    bamboo(out, fs, noise, t, degree(n), 0.6 * g);
    pluck(out, fs, noise, t, degree(n), Math.min(1.1, seconds - t), 0.62 * g, { bright: 0.55 });
  }
  return room(out, fs, wet, 0.6);
}

function sting(fs: number, noise: Noise, won: boolean): Float32Array[] {
  const out = sketch(fs, won ? 4.2 : 3.4);
  // A sweep across the strings, the gesture every zither player opens with ...
  const sweep = won ? 13 : 9;
  const first = won ? 3 : 5;
  for (let k = 0; k < sweep; k++) {
    const t = 0.5 * (k / sweep) ** 0.82;
    pluck(out, fs, noise, t, degree(first + k), 0.9, 0.24 + 0.012 * k, { bright: 0.62 });
  }
  // ... that lands on open strings and a gong.
  const land = 0.56;
  gong(out, fs, noise, land, degree(0), won ? 3.4 : 2.6, won ? 0.5 : 0.36);
  for (const [n, g] of won ? ([[0, 0.5], [3, 0.42], [5, 0.42], [8, 0.36], [10, 0.34]] as const) : ([[0, 0.42], [3, 0.36], [6, 0.32], [8, 0.3]] as const)) {
    pluck(out, fs, noise, land + 0.012 * n * 0.4, degree(n), 2.4, g, { bright: 0.5, vibrato: 0.003 });
  }
  if (won) monochord(out, fs, land + 0.16, [[0, degree(8)], [0.34, degree(9)], [0.62, degree(10)], [1.02, degree(13)]], 2.9, 0.34);
  else monochord(out, fs, land + 0.2, [[0, degree(8)], [0.45, degree(6)], [0.8, degree(5)]], 2.2, 0.26);
  return room(out, fs, 0.2, 0.76);
}

/** A reed horn chord with its echo from the mountain. */
function trainHorn(fs: number, noise: Noise): Float32Array[] {
  const dry = sketch(fs, 4.4);
  const chord = [311, 370, 440, 554];
  const length = 1.9;
  for (const hz of chord) {
    let phase = noise.unit();
    let breath = 0;
    const n = Math.round(length * fs);
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      const env = Math.min(1, t / 0.09) * Math.min(1, (length - t) / 0.16);
      breath += 0.03 * (noise.white() - breath);
      phase += (hz * (1 - 0.03 * Math.exp(-t / 0.06) - 0.035 * clamp01((t - length + 0.16) / 0.16) + 0.012 * breath)) / fs;
      const p = 2 * Math.PI * phase;
      dry[i] += 0.2 * env * (Math.sin(p) + 0.62 * Math.sin(2 * p) + 0.44 * Math.sin(3 * p) + 0.26 * Math.sin(4 * p) + 0.15 * Math.sin(5 * p) + 0.08 * Math.sin(7 * p));
    }
  }
  soften(dry, fs, 2300);
  const [left, right] = room(dry, fs, 0.22, 0.8);
  // Two late, dull answers from the slopes.
  const far = dry.slice();
  soften(far, fs, 800);
  for (const [delay, gl, gr] of [[0.62, 0.32, 0.12], [1.05, 0.08, 0.2]] as const) {
    const d = Math.round(delay * fs);
    for (let i = d; i < left.length; i++) { left[i] += gl * far[i - d]; right[i] += gr * far[i - d]; }
  }
  return [left, right];
}

/** Bends a sound into a ring: what is longer than `length` fades out over its beginning. */
function round(long: Float32Array, length: number): Float32Array {
  const over = long.length - length;
  const out = long.slice(0, length);
  for (let i = 0; i < over; i++) out[i] = long[i] * Math.sqrt(i / over) + long[length + i] * Math.sqrt(1 - i / over);
  return out;
}

/** Snow that comes down a mountain: a deep push, a roar that grows and thins out, and lumps rolling in it. */
function snowfall(fs: number, noise: Noise, seconds: number, weight: number, rise: number): Float32Array {
  const out = sketch(fs, seconds);
  air(out, fs, noise, 0, seconds, 1.5, (x) => 150 + 240 * weight * Math.sin(Math.PI * Math.min(1, x * 1.3)), 0.5, swell(rise, 1.7), 'low');
  air(out, fs, noise, 0, seconds, 0.5, (x) => 900 - 420 * x, 0.6, swell(rise * 1.2, 2.2));
  for (let k = 0; k < Math.round(seconds * 14 * weight); k++) {
    const x = noise.unit();
    const hz = noise.range(48, 120);
    ring(out, fs, x * (seconds - 0.4), hz, noise.range(0.03, 0.09), 0.5 * weight * noise.range(0.4, 1) * swell(rise, 1.6)(x), { to: hz * 0.7, glide: 0.05, attack: 0.006 });
  }
  return out;
}

export const SOUNDS = {
  // ---- interface
  uiMove: (fs, n) => {
    const out = sketch(fs, 0.16);
    bamboo(out, fs, n, 0, degree(13), 0.8, 0.45);
    return [out];
  },
  uiSelect: (fs, n) => motif(fs, n, [[0, 10, 0.8], [0.07, 13, 1]], 0.7, 0.12),
  uiBack: (fs, n) => motif(fs, n, [[0, 11, 0.8], [0.075, 8, 0.9]], 0.6, 0.1),
  uiStart: (fs, n) => {
    const out = sketch(fs, 1.9);
    for (let k = 0; k < 8; k++) pluck(out, fs, n, 0.034 * k, degree(5 + k), 0.8, 0.26 + 0.03 * k, { bright: 0.62 });
    gong(out, fs, n, 0.28, degree(0), 1.6, 0.42);
    ring(out, fs, 0.28, 118, 0.11, 0.7, { to: 62, glide: 0.05, attack: 0.002 });
    pluck(out, fs, n, 0.28, degree(13), 1.3, 0.4, { bright: 0.55, vibrato: 0.003 });
    return room(out, fs, 0.18, 0.74);
  },

  // ---- race signals
  count: (fs, n) => {
    const out = sketch(fs, 0.42);
    const hz = degree(10);
    ring(out, fs, 0, hz, 0.12, 0.55, { attack: 0.003 });
    ring(out, fs, 0, hz * 2, 0.07, 0.2, { attack: 0.003 });
    bamboo(out, fs, n, 0, hz, 0.5, 1.2);
    ring(out, fs, 0, 130, 0.04, 0.35, { to: 70, attack: 0.002 });
    return room(out, fs, 0.1, 0.5);
  },
  go: (fs, n) => {
    const out = sketch(fs, 1.8);
    for (const [k, g] of [[15, 0.5], [13, 0.34], [10, 0.34]] as const) {
      ring(out, fs, 0, degree(k), 0.34, g, { attack: 0.003 });
      ring(out, fs, 0, degree(k) * 2.001, 0.16, g * 0.3, { attack: 0.003 });
      pluck(out, fs, n, 0, degree(k), 1.4, g * 0.7, { bright: 0.65 });
    }
    gong(out, fs, n, 0, degree(5), 1.5, 0.3);
    ring(out, fs, 0, 140, 0.09, 0.7, { to: 58, glide: 0.04, attack: 0.002 });
    return room(out, fs, 0.16, 0.7);
  },
  checkpoint: (fs, n) => motif(fs, n, [[0, 8, 0.85], [0.1, 13, 1]], 1.1),
  /** Ahead of the personal best: one step further up. */
  checkpointFast: (fs, n) => motif(fs, n, [[0, 8, 0.8], [0.09, 10, 0.85], [0.18, 13, 0.95], [0.27, 15, 1]], 1.3),
  finish: (fs, n) => sting(fs, n, false),
  win: (fs, n) => sting(fs, n, true),
  zone: (fs, n) => {
    const out = sketch(fs, 2.1);
    monochord(out, fs, 0.03, [[0, degree(5)], [0.36, degree(6)]], 1.9, 0.5);
    pluck(out, fs, n, 0, degree(5), 1.4, 0.3, { bright: 0.3 });
    return room(out, fs, 0.26, 0.78);
  },
  placeLost: (fs, n) => motif(fs, n, [[0, 6, 0.7], [0.11, 4, 0.75]], 0.7, 0.12),
  wrongWay: (fs, n) => motif(fs, n, [[0, 7, 0.9], [0.16, 5, 0.9], [0.42, 7, 0.9], [0.58, 5, 0.9]], 1.2, 0.08),

  // ---- rewards
  drift: (fs, n) => motif(fs, n, [[0, 11, 0.8], [0.065, 13, 0.9], [0.13, 15, 1]], 0.8),
  cleanExit: (fs, n) => motif(fs, n, [[0, 10, 0.85], [0.08, 14, 1]], 0.75),
  overtake: (fs, n) => motif(fs, n, [[0, 8, 0.85], [0.06, 11, 0.9], [0.12, 13, 1]], 0.8),
  nearMiss: (fs, n) => motif(fs, n, [[0, 16, 1]], 0.5),
  landing: (fs, n) => motif(fs, n, [[0, 7, 0.9], [0.07, 10, 1]], 0.7),
  cleanLine: (fs, n) => motif(fs, n, [[0, 13, 0.9]], 0.55),

  // ---- the car
  shift: (fs, n) => {
    const out = sketch(fs, 0.18);
    ring(out, fs, 0, 128, 0.022, 0.9, { to: 74, glide: 0.02, attack: 0.0015 });
    air(out, fs, n, 0, 0.03, 0.8, () => 1500, 0.8, (x) => (1 - x) ** 3);
    for (const [hz, d, g] of [[620, 0.012, 0.3], [1370, 0.009, 0.26], [2480, 0.006, 0.18]] as const) ring(out, fs, 0.002, hz, d, g);
    ring(out, fs, 0.036, 900, 0.008, 0.2);
    return [out];
  },
  landSoft: (fs, n) => {
    const out = sketch(fs, 0.5);
    ring(out, fs, 0, 104, 0.05, 1, { to: 56, glide: 0.04, attack: 0.004 });
    ring(out, fs, 0.012, 235, 0.03, 0.3, { to: 170, attack: 0.002 });
    air(out, fs, n, 0, 0.16, 0.7, (x) => 620 - 300 * x, 0.6, (x) => Math.min(1, x * 25) * (1 - x) ** 3);
    air(out, fs, n, 0.1, 0.3, 0.12, (x) => 900 + 500 * x, 3, swell(0.3, 2));
    return [out];
  },
  landHard: (fs, n) => {
    const out = sketch(fs, 0.95);
    ring(out, fs, 0, 118, 0.085, 1.1, { to: 45, glide: 0.05, attack: 0.003 });
    ring(out, fs, 0.004, 300, 0.035, 0.45, { to: 180, attack: 0.0015 });
    for (const [t, hz, d, g] of [[0.006, 410, 0.05, 0.3], [0.007, 770, 0.035, 0.24], [0.01, 1480, 0.02, 0.18], [0.085, 340, 0.04, 0.22], [0.088, 980, 0.02, 0.14]] as const) ring(out, fs, t, hz, d, g);
    air(out, fs, n, 0, 0.24, 1.1, (x) => 900 - 500 * x, 0.6, (x) => Math.min(1, x * 40) * (1 - x) ** 3);
    air(out, fs, n, 0.09, 0.075, 0.5, () => 1900, 1, swell(0.2, 2));
    air(out, fs, n, 0.05, 0.85, 0.16, (x) => 1500 - 700 * x, 0.8, swell(0.05, 3));
    warm(out, 1.3);
    return [out];
  },
  ignite: (fs, n) => {
    const out = sketch(fs, 1.5);
    air(out, fs, n, 0, 0.09, 0.5, (x) => 500 + 2600 * x, 1.1, (x) => x ** 2);
    ring(out, fs, 0.075, 132, 0.17, 1.25, { to: 39, glide: 0.09, attack: 0.003 });
    air(out, fs, n, 0.075, 0.05, 1.5, () => 2300, 0.6, (x) => (1 - x) ** 3);
    air(out, fs, n, 0.075, 1.35, 1.7, (x) => 330 + 1250 * Math.exp(-x * 5), 0.6, (x) => Math.min(1, x * 45) * (1 - x) ** 2.6);
    air(out, fs, n, 0.08, 0.9, 0.38, (x) => 4200 - 2100 * x, 0.7, (x) => Math.min(1, x * 30) * (1 - x) ** 3);
    for (let k = 0; k < 9; k++) air(out, fs, n, 0.1 + 0.55 * n.unit() ** 1.4, 0.014, 0.9 * n.range(0.3, 1), () => n.range(900, 2600), 0.9, (x) => (1 - x) ** 2);
    warm(out, 1.4);
    return [out];
  },
  /** Climbing to the next boost level; played a fourth higher for level 3. */
  surge: (fs, n) => {
    const out = sketch(fs, 1.0);
    air(out, fs, n, 0, 0.95, 1.5, (x) => 420 + 2100 * x ** 0.7, 1, swell(0.16, 1.8));
    ring(out, fs, 0.05, 105, 0.13, 0.9, { to: 48, glide: 0.07, attack: 0.004 });
    for (const [ratio, g] of [[1, 0.3], [1.5, 0.22], [2, 0.16]] as const) ring(out, fs, 0.02, degree(5) * 0.75 * ratio, 0.24, g, { to: degree(5) * ratio, glide: 0.06, attack: 0.05 });
    warm(out, 1.2);
    return [out];
  },
  /** The third level: the air gives way. Deeper than everything else a car does. */
  limitBreak: (fs, n) => {
    const out = sketch(fs, 1.5);
    air(out, fs, n, 0, 0.05, 1.5, () => 2700, 0.6, (x) => (1 - x) ** 3);
    ring(out, fs, 0.004, 96, 0.34, 1.5, { to: 31, glide: 0.11, attack: 0.003 });
    ring(out, fs, 0.004, 150, 0.12, 0.6, { to: 52, glide: 0.06, attack: 0.002 });
    air(out, fs, n, 0.01, 0.5, 1.3, (x) => 900 * Math.exp(-x * 3) + 150, 0.7, (x) => Math.min(1, x * 60) * (1 - x) ** 2.2);
    air(out, fs, n, 0.06, 1.3, 0.55, (x) => 2400 - 1700 * x, 0.8, swell(0.12, 2.4));
    warm(out, 1.4);
    return [out];
  },
  /** Into a cloud: a soft blow, then the hiss of damp air along the sides. */
  tear: (fs, n) => {
    const out = sketch(fs, 1.25);
    ring(out, fs, 0.01, 74, 0.16, 0.8, { to: 42, glide: 0.1, attack: 0.02 });
    air(out, fs, n, 0, 1.15, 1.25, (x) => 480 + 1500 * Math.exp(-((x - 0.3) ** 2) * 22), 0.7, swell(0.22, 1.9));
    air(out, fs, n, 0.08, 0.9, 0.4, (x) => 5200 - 2600 * x, 0.6, swell(0.18, 2.2));
    warm(out, 1.1);
    return [out];
  },
  /** The floor of a car on asphalt. */
  skid: (fs, n) => {
    const out = sketch(fs, 0.75);
    air(out, fs, n, 0, 0.6, 1.1, (x) => 2900 - 900 * x, 1.6, (x) => Math.min(1, x * 50) * (1 - x) ** 1.8 * (0.55 + 0.45 * Math.sin(x * 190)));
    for (const [hz, g] of [[1730, 0.16], [2410, 0.12], [3380, 0.09]] as const) ring(out, fs, 0.005, hz, 0.11, g, { to: hz * 0.93 });
    air(out, fs, n, 0.02, 0.5, 0.5, () => 700, 0.8, swell(0.05, 2));
    warm(out, 1.3);
    return [out];
  },
  /** Paper shot into the air on both sides of the finish, and its rustle on the way down. */
  paper: (fs, n) => {
    const out = sketch(fs, 1.6);
    for (const [t, g] of [[0, 1], [0.055, 0.8]] as const) {
      ring(out, fs, t, 210, 0.05, 0.9 * g, { to: 92, glide: 0.03, attack: 0.002 });
      air(out, fs, n, t, 0.11, 1.2 * g, (x) => 2600 - 1400 * x, 0.7, (x) => (1 - x) ** 2.4);
    }
    for (let k = 0; k < 26; k++) air(out, fs, n, 0.15 + 1.2 * n.unit(), 0.03, 0.16 * n.range(0.4, 1), () => n.range(3000, 6500), 1.2, (x) => (1 - x) ** 2);
    air(out, fs, n, 0.05, 1.4, 0.2, (x) => 4300 - 1500 * x, 0.6, swell(0.1, 2));
    return [out];
  },
  boostEnd: (fs, n) => {
    const out = sketch(fs, 0.7);
    air(out, fs, n, 0, 0.65, 1.3, (x) => 1700 * (1 - x) ** 1.6 + 240, 0.9, swell(0.05, 2.2));
    ring(out, fs, 0.02, 84, 0.07, 0.6, { to: 50, attack: 0.004 });
    return [out];
  },
  driftStart: (fs, n) => {
    const out = sketch(fs, 0.5);
    air(out, fs, n, 0, 0.46, 1.1, (x) => 500 + 1500 * x, 1.2, swell(0.35, 1.8));
    ring(out, fs, 0.02, degree(2), 0.09, 0.42, { to: degree(3), glide: 0.05, attack: 0.02 });
    return [out];
  },
  driftRelease: (fs, n) => {
    const out = sketch(fs, 0.62);
    air(out, fs, n, 0, 0.55, 1.1, (x) => 2300 - 1500 * x, 1.1, swell(0.12, 2));
    ring(out, fs, 0.01, degree(3), 0.12, 0.45, { to: degree(5), glide: 0.05, attack: 0.012 });
    ring(out, fs, 0.01, degree(3) * 2, 0.09, 0.2, { to: degree(5) * 2, glide: 0.05, attack: 0.012 });
    return [out];
  },
  pass: (fs, n) => {
    const out = sketch(fs, 0.75);
    air(out, fs, n, 0, 0.72, 1.4, (x) => 1250 - 850 / (1 + Math.exp((0.42 - x) * 16)), 0.8, swell(0.4, 1.7));
    return [out];
  },
  respawn: (fs, n) => {
    const out = sketch(fs, 1.1);
    air(out, fs, n, 0, 0.8, 0.7, (x) => 600 + 2400 * x, 1.4, swell(0.5, 1.5));
    for (let k = 0; k < 4; k++) pluck(out, fs, n, 0.05 * k, degree(8 + k * 2), 0.8, 0.3, { bright: 0.4 });
    return room(out, fs, 0.22, 0.7);
  },

  // ---- hits: two of each, so that repeated ones differ
  tapA: (fs, n) => crash(fs, n, 0.06, 0.35),
  tapB: (fs, n) => crash(fs, n, 0.12, 0.5),
  hitA: (fs, n) => crash(fs, n, 0.45, 0.45),
  hitB: (fs, n) => crash(fs, n, 0.52, 0.6),
  wreckA: (fs, n) => crash(fs, n, 0.95, 0.5),
  wreckB: (fs, n) => crash(fs, n, 1, 0.7),
  carA: (fs, n) => crash(fs, n, 0.3, 1),
  carB: (fs, n) => crash(fs, n, 0.36, 0.85),

  // ---- the snow mode
  /** Through a heap: a soft blow, then powder over the glass. */
  heap: (fs, n) => {
    const out = sketch(fs, 0.85);
    ring(out, fs, 0, 92, 0.05, 1, { to: 46, glide: 0.04, attack: 0.005 });
    air(out, fs, n, 0, 0.2, 1.5, (x) => 900 - 560 * x, 0.6, (x) => Math.min(1, x * 30) * (1 - x) ** 2.4);
    air(out, fs, n, 0.05, 0.78, 0.55, (x) => 3400 - 2000 * x, 0.6, swell(0.12, 2.6));
    for (let k = 0; k < 12; k++) air(out, fs, n, 0.08 + 0.5 * n.unit() ** 1.5, 0.02, 0.5 * n.range(0.3, 1), () => n.range(700, 2600), 1, (x) => (1 - x) ** 2);
    return [out];
  },
  /** A village drum, struck in the middle: the skin bends down in pitch, and the stick is what small speakers have of it. */
  drum: (fs, n) => {
    const out = sketch(fs, 0.7);
    ring(out, fs, 0, 98, 0.13, 0.75, { to: 76, glide: 0.05, attack: 0.002 });
    for (const [ratio, level, life] of [[1.59, 0.7, 0.1], [2.14, 0.65, 0.085], [2.65, 0.6, 0.075], [3.6, 0.55, 0.06], [5.1, 0.45, 0.045], [7.4, 0.3, 0.03]] as const) ring(out, fs, 0, 98 * ratio, life, level, { to: 88 * ratio, glide: 0.03, attack: 0.001 });
    air(out, fs, n, 0, 0.03, 1.3, () => 1250, 0.8, (x) => (1 - x) ** 3);
    warm(out, 1.5);
    return [out];
  },
  /** The same drum on its wooden rim. */
  drumRim: (fs, n) => {
    const out = sketch(fs, 0.16);
    ring(out, fs, 0, 870, 0.022, 0.8, { attack: 0.0008 });
    ring(out, fs, 0, 1390, 0.016, 0.6, { attack: 0.0008 });
    ring(out, fs, 0, 2460, 0.008, 0.3, { attack: 0.0006 });
    air(out, fs, n, 0, 0.01, 0.5, () => 3100, 0.8, (x) => (1 - x) ** 3);
    return [out];
  },
  /** The hat of the snowman lands on the roof: a cork, then the sheet metal under it. */
  plop: (fs, n) => {
    const out = sketch(fs, 0.5);
    ring(out, fs, 0, 210, 0.05, 1, { to: 720, glide: 0.05, attack: 0.004 });
    air(out, fs, n, 0.05, 0.03, 0.7, () => 1700, 0.8, (x) => (1 - x) ** 2);
    ring(out, fs, 0.055, 318, 0.09, 0.55, { attack: 0.001 });
    ring(out, fs, 0.055, 871, 0.05, 0.28, { attack: 0.001 });
    return [out];
  },
  gift: (fs, n) => {
    const out = sketch(fs, 0.95);
    for (const [t, k, g] of [[0, 13, 0.7], [0.07, 15, 0.85], [0.14, 18, 0.7]] as const) {
      bamboo(out, fs, n, t, degree(k), 0.4 * g);
      ring(out, fs, t, degree(k) * 2, 0.2, 0.34 * g, { attack: 0.002 });
      ring(out, fs, t, degree(k) * 5.4, 0.07, 0.12 * g, { attack: 0.001 });
    }
    return room(out, fs, 0.2, 0.68);
  },
  treasure: (fs, n) => {
    const out = sketch(fs, 2);
    for (let k = 0; k < 9; k++) {
      const t = 0.045 * k;
      pluck(out, fs, n, t, degree(8 + k), 1, 0.26 + 0.02 * k, { bright: 0.66 });
      ring(out, fs, t, degree(8 + k) * 2, 0.24, 0.13, { attack: 0.002 });
    }
    gong(out, fs, n, 0.4, degree(5), 1.5, 0.34);
    for (const k of [15, 18, 20]) ring(out, fs, 0.42, degree(k), 0.42, 0.22, { attack: 0.003 });
    return room(out, fs, 0.24, 0.78);
  },
  ember: (fs, n) => {
    const out = sketch(fs, 0.9);
    air(out, fs, n, 0, 0.85, 1.3, (x) => 500 + 2200 * x ** 0.6, 0.8, swell(0.16, 2));
    for (const [t, k] of [[0.02, 8], [0.09, 13]] as const) ring(out, fs, t, degree(k), 0.16, 0.4, { attack: 0.008 });
    return room(out, fs, 0.12, 0.6);
  },
  /** Ice under the tyres: splinters, and a tone that slides away. */
  ice: (fs, n) => {
    const out = sketch(fs, 1.1);
    for (let k = 0; k < 26; k++) ring(out, fs, 0.4 * n.unit() ** 1.8, n.range(1900, 7200), n.range(0.01, 0.06), 0.3 * n.range(0.3, 1), { phase: n.unit() });
    air(out, fs, n, 0, 0.09, 1.2, () => 3600, 0.7, (x) => (1 - x) ** 3);
    ring(out, fs, 0.03, 1480, 0.3, 0.22, { to: 980, glide: 0.3, attack: 0.02 });
    return room(out, fs, 0.18, 0.6);
  },
  trail: (fs, n) => {
    const out = sketch(fs, 1.7);
    for (const [t, k] of [[0, 5], [0.13, 8], [0.26, 10], [0.39, 13]] as const) bamboo(out, fs, n, t, degree(k), 0.5, 1.2);
    monochord(out, fs, 0.42, [[0, degree(13)], [0.22, degree(15)]], 1.2, 0.4);
    return room(out, fs, 0.26, 0.76);
  },
  /** The slab breaks: a crack that comes back from the other side of the valley, and then all of it starts to move. */
  avalanche: (fs, n) => {
    const out = snowfall(fs, n, 4.6, 1, 0.42);
    for (const [t, g] of [[0, 1], [0.34, 0.34], [0.72, 0.2]] as const) {
      ring(out, fs, t, 88, 0.22, 1.5 * g, { to: 34, glide: 0.1, attack: 0.003 });
      air(out, fs, n, t, 0.16, 1.9 * g, (x) => (g === 1 ? 1500 : 600) - 300 * x, 0.5, (x) => Math.min(1, x * 60) * (1 - x) ** 3);
    }
    warm(out, 1.25);
    return room(out, fs, 0.24, 0.8);
  },
  /** A flock leaves: many wings, not in time with each other, and a few of them call. */
  birds: (fs, n) => {
    const out = sketch(fs, 2.6);
    for (let k = 0; k < 16; k++) {
      const [from, beat, hz] = [0.5 * n.unit(), n.range(0.085, 0.125), n.range(700, 1700)];
      const g = n.range(0.3, 0.9);
      for (let t = from; t < 2.2; t += beat * n.range(0.92, 1.1)) air(out, fs, n, t, 0.05, g * swell(0.4, 1.4)(t / 2.3), () => hz, 0.8, (x) => Math.sin(Math.PI * x) ** 2);
    }
    for (let k = 0; k < 7; k++) {
      const [t, hz] = [0.08 + 1.7 * n.unit(), n.range(1250, 1900)];
      for (let i = 0; i < 2; i++) ring(out, fs, t + 0.13 * i, hz, 0.045, 0.34 * n.range(0.5, 1), { to: hz * 0.72, glide: 0.05, attack: 0.012 });
    }
    return room(out, fs, 0.2, 0.7);
  },
  /** One heavy bird bursts out of the snow: short wings that beat hard, and three sharp calls. */
  wings: (fs, n) => {
    const out = sketch(fs, 1.7);
    air(out, fs, n, 0, 0.3, 1.1, (x) => 1400 - 700 * x, 0.7, (x) => Math.min(1, x * 30) * (1 - x) ** 2);
    for (let t = 0.03; t < 1.4; t += 0.062 + 0.02 * t) air(out, fs, n, t, 0.052, 1.15 * (1 - t / 1.55), () => n.range(380, 620), 0.9, (x) => Math.sin(Math.PI * x) ** 1.6);
    for (const [t, hz] of [[0.1, 1180], [0.24, 1320], [0.4, 1100]] as const) {
      ring(out, fs, t, hz, 0.05, 0.4, { to: hz * 1.35, glide: 0.04, attack: 0.006 });
      air(out, fs, n, t, 0.07, 0.5, () => hz * 1.9, 0.5, (x) => Math.sin(Math.PI * x));
    }
    return room(out, fs, 0.2, 0.7);
  },
  /** A feather caught: hardly more than a breath and one small, clear note. */
  feather: (fs, n) => {
    const out = sketch(fs, 0.6);
    air(out, fs, n, 0, 0.16, 0.4, (x) => 2400 + 1800 * x, 0.6, (x) => Math.sin(Math.PI * x) ** 2);
    ring(out, fs, 0.02, degree(13), 0.17, 0.5, { attack: 0.004 });
    ring(out, fs, 0.02, degree(13) * 3, 0.06, 0.14, { attack: 0.002 });
    return room(out, fs, 0.16, 0.6);
  },
  /** Far up something breaks. The valley answers, and then it is quiet again. */
  omen: (fs, n) => {
    const out = sketch(fs, 3);
    for (const [t, g] of [[0, 1], [0.16, 0.5], [0.66, 0.36], [1.12, 0.2]] as const) {
      ring(out, fs, t, 74, 0.26, 0.8 * g, { to: 38, glide: 0.12, attack: 0.004 });
      // The snap itself: a small speaker has nothing below it.
      ring(out, fs, t, 420, 0.05, 0.7 * g, { to: 170, glide: 0.05, attack: 0.001 });
      air(out, fs, n, t, 0.3, 3.2 * g, (x) => 1500 - 1100 * x, 0.7, (x) => Math.min(1, x * 60) * (1 - x) ** 2.4);
    }
    air(out, fs, n, 0.1, 2.7, 0.7, (x) => 420 - 200 * x, 0.6, swell(0.2, 2.2), 'low');
    warm(out, 1.2);
    return room(out, fs, 0.3, 0.84);
  },
  /** The dragon: a voice as deep as a horn, with snow and breath in it, and the valley says it once more. */
  roar: (fs, n) => {
    const seconds = 3.2;
    const out = sketch(fs, seconds + 0.6);
    const throats = [[430, 2.2, 1], [880, 2.6, 0.8], [1750, 3, 0.4]].map(([hz, q, gain]) => ({ filter: new Svf(fs, hz, q), hz, q, gain }));
    let [low, high, wild] = [0, 0, 0];
    for (let i = 0; i < seconds * fs; i++) {
      const x = i / (seconds * fs);
      // It opens its mouth, holds, and lets the breath go.
      const open = Math.min(1, x * 9) * (1 - clamp01((x - 0.55) / 0.45)) ** 1.6;
      const bend = 1 + 0.55 * Math.sin(Math.PI * Math.min(1, x * 1.5)) - 0.3 * x;
      wild += 0.004 * (n.white() - wild);
      low += (62 * bend * (1 + 2.2 * wild)) / fs;
      high += (93.4 * bend * (1 + 2.6 * wild)) / fs;
      const flutter = 0.72 + 0.28 * Math.sin(2 * Math.PI * (23 + 9 * x) * x * seconds);
      const voice = ((low % 1) * 2 - 1) * 0.8 + ((high % 1) * 2 - 1) * 0.5 + 0.5 * n.white();
      let sum = 0.35 * voice;
      for (const { filter, hz, q, gain } of throats) {
        filter.set(hz * (0.7 + 0.5 * open), q).step(voice);
        sum += gain * filter.band;
      }
      out[i] += open * flutter * sum;
    }
    ring(out, fs, 0.02, 58, 0.7, 1.1, { to: 41, glide: 0.5, attack: 0.05 });
    air(out, fs, n, 0, seconds, 0.9, (x) => 700 + 900 * Math.sin(Math.PI * Math.min(1, x * 1.3)), 0.6, swell(0.2, 2));
    warm(out, 1.5);
    return room(out, fs, 0.34, 0.86);
  },
  /** A long back goes through the snow beside the road. */
  delve: (fs, n) => {
    const out = snowfall(fs, n, 2.6, 0.7, 0.3);
    for (const [t, g] of [[0.1, 1], [0.95, 0.7], [1.7, 0.45]] as const) air(out, fs, n, t, 0.75, 1.3 * g, (x) => 500 + 900 * Math.sin(Math.PI * x), 0.7, swell(0.35, 1.8));
    ring(out, fs, 0.05, 66, 0.5, 0.7, { to: 48, glide: 0.4, attack: 0.08 });
    return room(out, fs, 0.2, 0.74);
  },
  /** A scale of ice: glass that is struck, and the strings of the zither answer. */
  scale: (fs, n) => {
    const out = sketch(fs, 2.4);
    for (const [t, k] of [[0, 13], [0.09, 15], [0.18, 18], [0.3, 20], [0.44, 23]] as const) {
      for (const [ratio, level, life] of [[1, 0.42, 0.5], [2.76, 0.2, 0.26], [5.4, 0.1, 0.12]] as const) ring(out, fs, t, degree(k) * ratio, life, level, { attack: 0.002 });
      pluck(out, fs, n, t, degree(k - 5), 1.4, 0.2, { bright: 0.6 });
    }
    gong(out, fs, n, 0.44, degree(8), 1.6, 0.24);
    return room(out, fs, 0.3, 0.82);
  },
  slide: (fs, n) => {
    const out = snowfall(fs, n, 1.9, 0.6, 0.16);
    return room(out, fs, 0.14, 0.66);
  },
  /** Under the snow: one heavy blow, and the world is far away. */
  buried: (fs, n) => {
    const out = snowfall(fs, n, 2.2, 1, 0.05);
    ring(out, fs, 0, 70, 0.24, 1.6, { to: 31, glide: 0.1, attack: 0.004 });
    soften(out, fs, 620);
    warm(out, 1.3);
    return [out];
  },
  escaped: (fs, n) => motif(fs, n, [[0, 8, 0.8], [0.09, 10, 0.85], [0.18, 13, 0.9], [0.27, 15, 0.95], [0.4, 18, 1]], 1.7, 0.24),
  /** Something that nobody expects to see: one string, very high, over a deep one. */
  saola: (fs, n) => {
    const out = sketch(fs, 4.6);
    gong(out, fs, n, 0, degree(0), 3.6, 0.34);
    for (const k of [5, 8, 10]) pluck(out, fs, n, 0.05 * k * 0.4, degree(k), 3, 0.22, { bright: 0.4, vibrato: 0.003 });
    monochord(out, fs, 0.3, [[0, degree(15)], [0.5, degree(18)], [1, degree(17)], [1.45, degree(15)], [2.1, degree(20)]], 4, 0.4);
    for (let k = 0; k < 9; k++) ring(out, fs, 0.5 + 0.34 * k, degree(18 + ((k * 3) % 5)) * 2, 0.3, 0.06, { attack: 0.01 });
    return room(out, fs, 0.32, 0.84);
  },
  /** Goes round and round while the avalanche is behind the car: the end runs into the beginning. */
  rumble: (fs, n) => {
    const long = sketch(fs, 5);
    air(long, fs, n, 0, 5, 1.6, (x) => 170 + 50 * Math.sin(x * 40), 0.5, () => 1, 'low');
    air(long, fs, n, 0, 5, 0.3, (x) => 620 + 160 * Math.sin(x * 57), 0.7, () => 1);
    for (let k = 0; k < 64; k++) {
      const hz = n.range(38, 95);
      ring(long, fs, 4.6 * n.unit(), hz, n.range(0.04, 0.12), 0.5 * n.range(0.3, 1), { to: hz * 0.75, glide: 0.06, attack: 0.01 });
    }
    return [round(long, Math.round(4.4 * fs))];
  },
  /** What else is in it when it is near: snow that grinds, wood that breaks. All that a small speaker has of an avalanche. */
  crush: (fs, n) => {
    const long = sketch(fs, 4.3);
    // It churns: never still, never even.
    const churn = (from: number) => (x: number): number => 0.5 + 0.28 * Math.sin(x * 61 + from) + 0.22 * Math.sin(x * 149 + 2 * from);
    air(long, fs, n, 0, 4.3, 1.1, (x) => 780 + 260 * Math.sin(x * 23), 0.7, churn(0));
    air(long, fs, n, 0, 4.3, 0.75, (x) => 1900 + 700 * Math.sin(x * 31 + 1), 0.6, churn(2));
    for (let k = 0; k < 46; k++) {
      const at = 4.1 * n.unit();
      const loud = n.range(0.3, 1);
      air(long, fs, n, at, n.range(0.012, 0.04), 1.5 * loud, () => 2400, 0.8, (x) => (1 - x) ** 3);
      ring(long, fs, at, n.range(620, 1700), n.range(0.008, 0.03), 0.7 * loud, { attack: 0.0008 });
    }
    return [round(long, Math.round(3.7 * fs))];
  },

  horn: trainHorn,

  /** Impulse response of a concrete tube, for the convolver. */
  tunnel: (fs, n) => [0, 1].map((side) => {
    const out = sketch(fs, 2);
    let dull = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / fs;
      dull += mix(0.55, 0.12, clamp01(t / 1.2)) * (n.white() - dull);
      out[i] = dull * Math.exp(-t / 0.38) * Math.min(1, t / 0.012);
    }
    // Slaps between the walls before the tail closes up.
    for (let k = 1; k < 9; k++) out[Math.round((0.0217 * k + 0.004 * side + 0.002 * n.unit()) * fs)] += 1.6 * 0.72 ** k * (k & 1 ? 1 : -1);
    return out;
  }),
} satisfies Record<string, Builder>;

export type SoundName = keyof typeof SOUNDS;
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];

/** Sounds that go round and round: their end meets their beginning instead of silence. */
export const LOOPS: ReadonlySet<SoundName> = new Set(['rumble', 'crush']);

/** Builds one sound: no offset, starts and ends at zero, peak at 0.9. The seed follows from the name. */
export function buildSound(name: SoundName, fs: number): Float32Array[] {
  let seed = 17;
  for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const channels = (SOUNDS[name] as Builder)(fs, new Noise(seed));
  const fade = Math.round(0.012 * fs);
  const loop = LOOPS.has(name);
  let peak = 0;
  for (const c of channels) {
    let mean = 0;
    for (let i = 0; i < c.length; i++) mean += c[i];
    mean /= c.length;
    for (let i = 0; i < c.length; i++) {
      const left = c.length - 1 - i;
      const edge = left < fade ? left / fade : 1;
      c[i] = (c[i] - mean) * (loop ? 1 : edge * edge * Math.min(1, i / 24));
      peak = Math.max(peak, Math.abs(c[i]));
    }
  }
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= 0.9 / peak;
  return channels;
}
