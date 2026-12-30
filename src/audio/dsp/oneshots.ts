import { clamp01, mix, Noise } from './core';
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

/** Builds one sound: no offset, starts and ends at zero, peak at 0.9. The seed follows from the name. */
export function buildSound(name: SoundName, fs: number): Float32Array[] {
  let seed = 17;
  for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const channels = (SOUNDS[name] as Builder)(fs, new Noise(seed));
  const fade = Math.round(0.012 * fs);
  let peak = 0;
  for (const c of channels) {
    let mean = 0;
    for (let i = 0; i < c.length; i++) mean += c[i];
    mean /= c.length;
    for (let i = 0; i < c.length; i++) {
      const left = c.length - 1 - i;
      const edge = left < fade ? left / fade : 1;
      c[i] = (c[i] - mean) * edge * edge * Math.min(1, i / 24);
      peak = Math.max(peak, Math.abs(c[i]));
    }
  }
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= 0.9 / peak;
  return channels;
}
