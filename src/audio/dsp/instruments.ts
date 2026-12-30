import { clamp01, lowpassCoef, midi, mix, type Noise, softClip, Svf, TAU } from './core';

/**
 * Struck and plucked voices, rendered into buffers ahead of time. The game's musical signs borrow the colours of
 * Vietnamese instruments (zither, bamboo xylophone, bossed gong, monochord) and one five-note mode, so that any two
 * of them sound right together.
 */

/** Hò Xự Xang Xê Cống on D, from D3 upwards: degree 0 = D3, 5 = D4, 10 = D5 ... */
const STEPS = [0, 2, 5, 7, 9];
export function degree(n: number): number {
  const octave = Math.floor(n / 5);
  return midi(50 + 12 * octave + STEPS[n - octave * 5]);
}

/** Damped sine with an optional pitch glide; the workhorse of every hit. */
export function ring(out: Float32Array, fs: number, at: number, hz: number, decay: number, gain: number, o: { attack?: number; to?: number; glide?: number; phase?: number } = {}): void {
  const start = Math.round(at * fs);
  const end = Math.min(out.length, start + Math.ceil(decay * 7 * fs));
  const attack = (o.attack ?? 0.0006) * fs;
  const to = o.to ?? hz;
  const kGlide = 1 - Math.exp(-1 / ((o.glide ?? 0.05) * fs));
  const loss = Math.exp(-1 / (decay * fs));
  let f = hz;
  let phase = o.phase ?? 0;
  let env = gain;
  for (let i = start; i < end; i++) {
    const t = i - start;
    f += (to - f) * kGlide;
    phase += f / fs;
    env *= loss;
    out[i] += Math.sin(TAU * phase) * env * (t < attack ? t / attack : 1);
  }
}

/** Filtered noise whose centre and loudness follow simple curves. `shape(x)` gives the envelope for x = 0..1. */
export function air(out: Float32Array, fs: number, noise: Noise, at: number, seconds: number, gain: number,
  hz: (x: number) => number, q: number, shape: (x: number) => number, mode: 'band' | 'low' | 'high' = 'band'): void {
  const start = Math.round(at * fs);
  const n = Math.min(out.length - start, Math.round(seconds * fs));
  const f = new Svf(fs, hz(0), q);
  for (let i = 0; i < n; i++) {
    const x = i / n;
    if ((i & 31) === 0) f.set(hz(x), q);
    f.step(noise.white());
    out[start + i] += f[mode] * shape(x) * gain;
  }
}

/** Envelope with a rise over the share `a` of the time and a curved fall to zero. */
export const swell = (a: number, curve = 2) => (x: number): number => {
  const rise = clamp01(x / a);
  const fall = clamp01((1 - x) / (1 - a));
  return rise * rise * (3 - 2 * rise) * (x < a ? 1 : fall ** curve);
};

/** Plucked silk or steel string: a travelling wave in a loop that slowly loses its edge. */
export function pluck(out: Float32Array, fs: number, noise: Noise, at: number, hz: number, seconds: number, gain: number,
  o: { bright?: number; vibrato?: number; from?: number; slide?: number } = {}): void {
  const size = 2048;
  const line = new Float32Array(size);
  const bright = o.bright ?? 0.6;
  const period = fs / hz;
  const pick = Math.max(2, Math.round(period * 0.13));
  let dull = 0;
  const burst = new Float32Array(Math.ceil(period));
  for (let i = 0; i < burst.length; i++) { dull += (0.12 + 0.8 * bright) * (noise.white() - dull); burst[i] = dull; }
  const start = Math.round(at * fs);
  const n = Math.min(out.length - start, Math.round(seconds * fs));
  const loss = 10 ** (-3 / (hz * seconds * 0.9));
  const damp = mix(0.42, 0.12, bright);
  const release = 0.02 * fs;
  let last = 0;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    phase += 5.6 / fs;
    const shake = o.vibrato ? o.vibrato * Math.min(1, Math.max(0, t - 0.16) * 4) * Math.sin(TAU * phase) : 0;
    const bend = o.from ? (o.from / hz - 1) * Math.exp(-t / (o.slide ?? 0.04)) : 0.007 * Math.exp(-t / 0.03);
    // The damping filter adds a delay of its own; take it off the string to stay in tune.
    const delay = period / (1 + bend + shake) - damp / (1 - damp);
    const pos = i - delay + size;
    const k = pos | 0;
    const a = line[k & (size - 1)];
    const wave = a + (line[(k + 1) & (size - 1)] - a) * (pos - k);
    last = wave * (1 - damp) + last * damp;
    let x = last * loss;
    if (i < burst.length) x += burst[i];
    if (i >= pick && i - pick < burst.length) x -= 0.8 * burst[i - pick];
    line[i & (size - 1)] = x;
    out[start + i] += x * gain * Math.min(1, (n - i) / release);
  }
}

/** Tuned bamboo tube: a round, short tone with a woody knock. */
export function bamboo(out: Float32Array, fs: number, noise: Noise, at: number, hz: number, gain: number, length = 1): void {
  const d = 0.17 * length * Math.sqrt(700 / hz);
  ring(out, fs, at, hz, d, gain, { attack: 0.0012 });
  ring(out, fs, at, hz * 1.004, d * 0.8, gain * 0.4, { attack: 0.0012, phase: 0.2 });
  ring(out, fs, at, hz * 2.74, d * 0.28, gain * 0.3);
  ring(out, fs, at, hz * 5.32, d * 0.12, gain * 0.13);
  air(out, fs, noise, at, 0.012, gain * 0.7, () => Math.min(4200, hz * 3.1), 1.2, (x) => (1 - x) ** 3);
}

/** Bossed gong: a clear pitch that settles, over a slowly beating cloud. */
export function gong(out: Float32Array, fs: number, noise: Noise, at: number, hz: number, seconds: number, gain: number): void {
  const partials: readonly (readonly [number, number, number])[] = [
    [1, 1, 1], [1.006, 0.45, 0.9], [1.49, 0.3, 0.55], [2.01, 0.42, 0.62], [2.022, 0.22, 0.5], [2.71, 0.16, 0.36], [3.43, 0.13, 0.26], [4.18, 0.09, 0.2], [5.4, 0.06, 0.12],
  ];
  for (const [ratio, level, life] of partials) {
    ring(out, fs, at, hz * ratio * 0.972, seconds * 0.24 * life, gain * level, { to: hz * ratio, glide: 0.07, attack: 0.004 + 0.006 / ratio, phase: noise.unit() });
  }
  air(out, fs, noise, at, 0.09, gain * 0.8, () => hz * 6, 0.8, (x) => (1 - x) ** 4);
}

/** Monochord: a singing string whose pitch is bent from note to note by hand. `notes` are [seconds, Hz]. */
export function monochord(out: Float32Array, fs: number, at: number, notes: readonly (readonly [number, number])[], seconds: number, gain: number): void {
  const start = Math.round(at * fs);
  const n = Math.min(out.length - start, Math.round(seconds * fs));
  let hz = notes[0][1];
  let phase = 0;
  let beat = 0;
  const kSlide = 1 - Math.exp(-1 / (0.035 * fs));
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    let target = notes[0][1];
    let since = t;
    for (const [when, f] of notes) if (t >= when) { target = f; since = t - when; }
    hz += (target - hz) * kSlide;
    beat += 5.4 / fs;
    phase += (hz * (1 + 0.011 * Math.min(1, since * 3.5) * Math.sin(TAU * beat))) / fs;
    const p = TAU * phase;
    const env = Math.min(1, t / 0.008) * Math.exp(-t / (seconds * 0.42)) * Math.min(1, (n - i) / (0.08 * fs));
    out[start + i] += gain * env * (Math.sin(p) + 0.42 * Math.exp(-t * 2.2) * Math.sin(2 * p) + 0.2 * Math.exp(-t * 4) * Math.sin(3 * p) + 0.1 * Math.exp(-t * 7) * Math.sin(5 * p));
  }
}

/** Gentle saturation of a finished buffer. */
export function warm(out: Float32Array, drive: number): void {
  for (let i = 0; i < out.length; i++) out[i] = softClip(out[i] * drive);
}

/** One-pole low-pass over a finished buffer. */
export function soften(out: Float32Array, fs: number, hz: number): void {
  const k = lowpassCoef(hz, fs);
  let y = 0;
  for (let i = 0; i < out.length; i++) { y += k * (out[i] - y); out[i] = y; }
}

/** Turns a mono sketch into stereo with a small room around it. */
export function room(dry: Float32Array, fs: number, amount: number, decay = 0.72): [Float32Array, Float32Array] {
  const left = new Float32Array(dry.length);
  const right = new Float32Array(dry.length);
  const lines = [0.0293, 0.0371, 0.0433, 0.0531].map((s) => new Float32Array(Math.round(s * fs)));
  const at = [0, 0, 0, 0];
  const damp = [0, 0, 0, 0];
  const pre = Math.round(0.009 * fs);
  for (let i = 0; i < dry.length; i++) {
    const v = lines.map((l, k) => l[at[k]]);
    const half = 0.5 * (v[0] + v[1] + v[2] + v[3]);
    const x = i >= pre ? dry[i - pre] : 0;
    for (let k = 0; k < 4; k++) {
      damp[k] += 0.42 * (half - v[k] - damp[k]);
      lines[k][at[k]] = x * (k & 1 ? -1 : 1) + decay * damp[k];
      if (++at[k] >= lines[k].length) at[k] = 0;
    }
    left[i] = dry[i] + amount * (v[0] + v[2]);
    right[i] = dry[i] + amount * (v[1] - v[3]);
  }
  return [left, right];
}
