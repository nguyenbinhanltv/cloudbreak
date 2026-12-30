/**
 * Numbers and pictures for sounds nobody can listen to in a headless session.
 *   node tools/audio-analyze.mjs <file.wav...> [--out dir] [--fmax 12000] [--log] [--from 0] [--to 30] [--range 80]
 * Prints loudness, peak, crest factor, spectral centroid, DC offset and band levels for each file and writes
 * <name>.png with the waveform, a spectrogram and the momentary loudness. Also imported by audio-render.mjs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));

// ---------------------------------------------------------------- WAV

export function readWav(path) {
  const b = readFileSync(path);
  let at = 12;
  let fmt = null;
  while (at + 8 <= b.length) {
    const id = b.toString('latin1', at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') fmt = { code: b.readUInt16LE(at + 8), ch: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bits: b.readUInt16LE(at + 22) };
    if (id === 'data') {
      const frames = Math.floor(size / (fmt.ch * (fmt.bits / 8)));
      const channels = Array.from({ length: fmt.ch }, () => new Float32Array(frames));
      let p = at + 8;
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < fmt.ch; c++) {
          if (fmt.bits === 32) { channels[c][i] = b.readFloatLE(p); p += 4; } else { channels[c][i] = b.readInt16LE(p) / 32768; p += 2; }
        }
      }
      return { sampleRate: fmt.rate, channels };
    }
    at += 8 + size + (size & 1);
  }
  throw new Error(`no data chunk in ${path}`);
}

/** 16-bit PCM by default, for people; `float` keeps every bit for later analysis. */
export function writeWav(path, channels, sampleRate, float = false) {
  const frames = channels[0].length;
  const bytes = float ? 4 : 2;
  const b = Buffer.alloc(44 + frames * channels.length * bytes);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16); b.writeUInt16LE(float ? 3 : 1, 20); b.writeUInt16LE(channels.length, 22);
  b.writeUInt32LE(sampleRate, 24); b.writeUInt32LE(sampleRate * channels.length * bytes, 28);
  b.writeUInt16LE(channels.length * bytes, 32); b.writeUInt16LE(bytes * 8, 34);
  b.write('data', 36, 'latin1'); b.writeUInt32LE(b.length - 44, 40);
  let p = 44;
  for (let i = 0; i < frames; i++) {
    for (const c of channels) {
      if (float) b.writeFloatLE(c[i], p);
      else b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(c[i] * 32767 + Math.random() - 0.5))), p);
      p += bytes;
    }
  }
  writeFileSync(path, b);
}

// ---------------------------------------------------------------- spectra

const plans = new Map();
/** In-place radix-2 FFT. */
export function fft(re, im) {
  const n = re.length;
  let plan = plans.get(n);
  if (!plan) {
    const cos = new Float64Array(n / 2);
    const sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
    const rev = new Uint32Array(n);
    for (let i = 1, bits = Math.log2(n); i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
    plans.set(n, (plan = { cos, sin, rev }));
  }
  const { cos, sin, rev } = plan;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const a = start + k;
        const b = a + half;
        const xr = re[b] * cos[w] - im[b] * sin[w];
        const xi = re[b] * sin[w] + im[b] * cos[w];
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

/** Amplitude spectrum (a full-scale sine reads 1) with a Blackman-Harris window, so that quiet lines stay visible next to loud ones. */
export function spectrum(x, start, size) {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let gain = 0;
  for (let i = 0; i < size; i++) {
    const p = (2 * Math.PI * i) / size;
    const w = 0.35875 - 0.48829 * Math.cos(p) + 0.14128 * Math.cos(2 * p) - 0.01168 * Math.cos(3 * p);
    gain += w;
    re[i] = (x[start + i] ?? 0) * w;
  }
  fft(re, im);
  const mag = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) mag[i] = (2 * Math.hypot(re[i], im[i])) / gain;
  return mag;
}

/** Average power spectrum over a time range, as amplitude per bin. */
export function averageSpectrum(x, from, to, size = 8192) {
  const sum = new Float64Array(size / 2);
  let count = 0;
  for (let at = from; at + size <= to; at += size / 2, count++) {
    const m = spectrum(x, at, size);
    for (let i = 0; i < m.length; i++) sum[i] += m[i] * m[i];
  }
  for (let i = 0; i < sum.length; i++) sum[i] = Math.sqrt(sum[i] / Math.max(1, count));
  return sum;
}

// ---------------------------------------------------------------- loudness (ITU-R BS.1770)

function biquad(x, b0, b1, b2, a1, a2) {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

function kWeight(x, fs) {
  let k = Math.tan((Math.PI * 1681.974450955533) / fs);
  const q1 = 0.7071752369554196, vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416;
  let a0 = 1 + k / q1 + k * k;
  const pre = biquad(x, (vh + (vb * k) / q1 + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q1 + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q1 + k * k) / a0);
  k = Math.tan((Math.PI * 38.13547087602444) / fs);
  const q2 = 0.5003270373238773;
  a0 = 1 + k / q2 + k * k;
  return biquad(pre, 1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q2 + k * k) / a0);
}

/** Momentary loudness every 100 ms (400 ms window) and the gated integrated value. */
export function loudness(channels, fs) {
  const step = Math.round(fs * 0.1);
  const weighted = channels.map((c) => kWeight(c, fs));
  const steps = Math.floor(channels[0].length / step);
  const energy = new Float64Array(steps);
  for (let s = 0; s < steps; s++) for (const w of weighted) for (let i = s * step; i < (s + 1) * step; i++) energy[s] += (w[i] * w[i]) / step;
  const blocks = [];
  for (let s = 0; s + 4 <= steps; s++) blocks.push((energy[s] + energy[s + 1] + energy[s + 2] + energy[s + 3]) / 4);
  const lufs = (e) => (e > 0 ? -0.691 + 10 * Math.log10(e) : -120);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  const loud = blocks.filter((e) => lufs(e) > -70);
  const gate = lufs(mean(loud)) - 10;
  return { momentary: blocks.map((e) => Math.max(-120, lufs(e))), integrated: Math.max(-120, lufs(mean(loud.filter((e) => lufs(e) > gate)))) };
}

// ---------------------------------------------------------------- summary

export const BANDS = [[20, 60], [60, 150], [150, 400], [400, 1000], [1000, 2500], [2500, 6000], [6000, 12000], [12000, 20000]];

export function measure(channels, fs) {
  const n = channels[0].length;
  let peak = 0, sum = 0, dc = 0, jump = 0, bad = 0;
  for (const c of channels) {
    let mean = 0;
    for (let i = 0; i < n; i++) {
      const v = c[i];
      if (!Number.isFinite(v)) { bad++; continue; }
      const a = Math.abs(v);
      if (a > peak) peak = a;
      sum += v * v;
      mean += v;
      if (i > 0) jump = Math.max(jump, Math.abs(v - c[i - 1]));
    }
    dc = Math.max(dc, Math.abs(mean / n));
  }
  const rms = Math.sqrt(sum / (n * channels.length));
  const mono = mixDown(channels);
  const size = 4096;
  const spec = averageSpectrum(mono, 0, n, size);
  let num = 0, den = 0;
  const bands = BANDS.map(() => 0);
  for (let i = 1; i < spec.length; i++) {
    const f = (i * fs) / size;
    const e = spec[i] * spec[i];
    num += f * e; den += e;
    const b = BANDS.findIndex(([lo, hi]) => f >= lo && f < hi);
    if (b >= 0) bands[b] += e;
  }
  // 10*log10(e/2/1.98): amplitude per bin to band power, corrected for the window's noise bandwidth.
  return {
    seconds: n / fs, peakDb: db(peak), rmsDb: db(rms), crestDb: db(peak) - db(rms), dcDb: db(dc), dc, maxStep: jump, bad,
    lufs: loudness(channels, fs).integrated, centroidHz: den > 0 ? num / den : 0,
    bandsDb: bands.map((e) => 10 * Math.log10(Math.max(e / 2 / 2.0, 1e-12))),
  };
}

export function mixDown(channels) {
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(channels[0].length);
  for (const c of channels) for (let i = 0; i < out.length; i++) out[i] += c[i] / channels.length;
  return out;
}

export function formatMeasure(m) {
  const f = (v, d = 1) => v.toFixed(d);
  return `${f(m.seconds)} s  peak ${f(m.peakDb)} dBFS  rms ${f(m.rmsDb)}  crest ${f(m.crestDb)} dB  ${f(m.lufs)} LUFS  centroid ${f(m.centroidHz, 0)} Hz  dc ${m.dc.toExponential(1)}  max step ${f(m.maxStep, 3)}` +
    `${m.bad ? `  BAD SAMPLES ${m.bad}` : ''}\n    bands ${BANDS.map(([lo, hi], i) => `${lo >= 1000 ? lo / 1000 + 'k' : lo}-${hi >= 1000 ? hi / 1000 + 'k' : hi} ${f(m.bandsDb[i])}`).join(' | ')}`;
}

/**
 * Clicks: samples whose third difference sticks out of its surroundings. Smooth sounds and band-limited hits stay
 * low, a jump in the waveform gives a single spike. Returns times (s) of the worst ones with their ratio.
 */
export function findClicks(x, fs, threshold = 14) {
  const n = x.length;
  const d = new Float64Array(n);
  for (let i = 3; i < n; i++) d[i] = Math.abs(x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3]);
  const w = Math.round(fs * 0.004);
  const acc = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) acc[i + 1] = acc[i] + d[i];
  const found = [];
  for (let i = w; i < n - w; i++) {
    if (d[i] < 0.004) continue;
    const around = (acc[i + w] - acc[i + 4] + acc[i - 3] - acc[i - w]) / (2 * w - 7);
    const ratio = d[i] / (around + 2e-4);
    if (ratio > threshold) {
      const last = found[found.length - 1];
      if (last && i / fs - last.t < 0.004) { if (ratio > last.ratio) { last.t = i / fs; last.ratio = ratio; last.size = d[i]; } } else found.push({ t: i / fs, ratio, size: d[i] });
    }
  }
  return found.sort((a, b) => b.ratio - a.ratio);
}

// ---------------------------------------------------------------- pictures

const FONT = '0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0008070300 001C224100 0041221C00 2A1C7F1C2A 08083E0808 0080703000 0808080808 0000606000 2010080402 3E5149453E 00427F4000 7249494946 2141494D33 1814127F10 2745454539 3C4A494931 4121110907 3649494936 464949291E 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3E415D594E 7C1211127C 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E41415173 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F021C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 2649494932 03017F0103 3F4040403F 1F2040201F 3F4038403F 6314081463 0304780403 6159494D43'
  .split(' ').map((g) => g.match(/../g).map((h) => parseInt(h, 16)));
const MAGMA = [[0, 0, 4], [28, 16, 68], [79, 18, 123], [129, 37, 129], [181, 54, 122], [229, 80, 100], [251, 135, 97], [254, 194, 135], [252, 253, 191]];

export class Picture {
  constructor(width, height, background = [250, 250, 248]) {
    this.w = width; this.h = height;
    this.px = new Uint8Array(width * height * 3);
    for (let i = 0; i < width * height; i++) this.px.set(background, i * 3);
  }
  dot(x, y, c, alpha = 1) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const p = (y * this.w + x) * 3;
    for (let k = 0; k < 3; k++) this.px[p + k] = this.px[p + k] * (1 - alpha) + c[k] * alpha;
  }
  line(x0, y0, x1, y1, c, alpha = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) this.dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, alpha);
  }
  text(x, y, value, c = [40, 40, 44], scale = 1) {
    for (const ch of String(value).toUpperCase()) {
      const glyph = FONT[ch.charCodeAt(0) - 32] ?? FONT[31];
      for (let cx = 0; cx < 5; cx++) for (let cy = 0; cy < 8; cy++) if ((glyph[cx] >> cy) & 1) for (let a = 0; a < scale; a++) for (let b = 0; b < scale; b++) this.dot(x + cx * scale + a, y + cy * scale + b, c);
      x += 6 * scale;
    }
  }
  save(path) {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++) Buffer.from(this.px.buffer, y * this.w * 3, this.w * 3).copy(raw, y * (this.w * 3 + 1) + 1);
    const chunk = (type, data) => {
      const out = Buffer.alloc(data.length + 12);
      out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); data.copy(out, 8);
      out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
      return out;
    };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(this.w, 0); head.writeUInt32BE(this.h, 4); head[8] = 8; head[9] = 2;
    writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  }
}

const magma = (t) => {
  const u = Math.max(0, Math.min(0.9999, t)) * (MAGMA.length - 1);
  const i = Math.floor(u);
  return [0, 1, 2].map((k) => MAGMA[i][k] + (MAGMA[i + 1][k] - MAGMA[i][k]) * (u - i));
};

/** Draws one spectrogram panel. `overlay(t)` may return frequencies to mark with thin dots. */
export function drawSpectrogram(pic, box, mono, fs, o) {
  const { x, y, w, h } = box;
  const size = o.fftSize ?? 4096;
  const from = Math.round((o.from ?? 0) * fs);
  const to = Math.min(mono.length, Math.round((o.to ?? mono.length / fs) * fs));
  const fmin = o.log ? 40 : 0;
  const fmax = o.fmax ?? 12000;
  const range = o.range ?? 80;
  const top = o.top ?? -12;
  const freq = (v) => (o.log ? fmin * (fmax / fmin) ** v : v * fmax);
  const place = (f) => (o.log ? Math.log(f / fmin) / Math.log(fmax / fmin) : f / fmax);
  for (let col = 0; col < w; col++) {
    const centre = from + ((col + 0.5) / w) * (to - from);
    const mag = spectrum(mono, Math.round(centre - size / 2), size);
    for (let row = 0; row < h; row++) {
      const a = Math.max(1, (freq(1 - (row + 1) / h) * size) / fs);
      const b = Math.max(a + 0.01, (freq(1 - row / h) * size) / fs);
      let v = 0;
      if (b - a < 1) { const i = Math.floor((a + b) / 2); const t = (a + b) / 2 - i; v = (mag[i] ?? 0) * (1 - t) + (mag[i + 1] ?? 0) * t; } else for (let i = Math.floor(a); i <= b; i++) v = Math.max(v, mag[i] ?? 0);
      pic.dot(x + col, y + row, magma((db(v) - top + range) / range));
    }
    if (o.overlay && col % 6 === 0) for (const f of o.overlay(centre / fs)) if (f > fmin && f < fmax) pic.dot(x + col, y + h - place(f) * h, [120, 255, 230], 0.9);
  }
  const marks = o.log ? [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000] : Array.from({ length: 20 }, (_, i) => (i + 1) * (fmax > 9000 ? 2000 : 1000));
  for (const f of marks) if (f < fmax) { const row = y + h - place(f) * h; pic.line(x - 4, row, x, row, [60, 60, 60]); pic.text(x - 34, row - 3, f >= 1000 ? `${f / 1000}K` : f); }
}

export function report(path, channels, fs, o = {}) {
  const W = o.width ?? 1500, left = 40, right = 10;
  const waveH = 130, specH = o.specHeight ?? 560, loudH = 110, gap = 18;
  const pic = new Picture(W, waveH + specH + loudH + gap * 4);
  const mono = mixDown(channels);
  const from = o.from ?? 0, to = Math.min(o.to ?? Infinity, mono.length / fs), w = W - left - right;
  let y = gap;
  pic.text(left, 4, `${o.title ?? basename(path)}   ${o.log ? 'LOG' : 'LINEAR'} FREQUENCY, ${o.range ?? 80} DB RANGE`);
  channels.slice(0, 2).forEach((c, k) => {
    const colour = k ? [214, 110, 60] : [50, 100, 170];
    for (let col = 0; col < w; col++) {
      const a = Math.floor((from + (col / w) * (to - from)) * fs), b = Math.max(a + 1, Math.floor((from + ((col + 1) / w) * (to - from)) * fs));
      let lo = 1, hi = -1;
      for (let i = a; i < b; i++) { const v = c[i] ?? 0; if (v < lo) lo = v; if (v > hi) hi = v; }
      pic.line(left + col, y + waveH / 2 - (hi * waveH) / 2, left + col, y + waveH / 2 - (lo * waveH) / 2, colour, 0.55);
    }
  });
  for (const v of [-1, 0, 1]) pic.line(left, y + waveH / 2 - (v * waveH) / 2, left + w, y + waveH / 2 - (v * waveH) / 2, [150, 150, 150], 0.5);
  y += waveH + gap;
  drawSpectrogram(pic, { x: left, y, w, h: specH }, mono, fs, { ...o, from, to });
  y += specH + 4;
  const stepT = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find((s) => (to - from) / s <= 16) ?? 10;
  for (let t = Math.ceil(from / stepT) * stepT; t <= to; t += stepT) { const col = left + ((t - from) / (to - from)) * w; pic.line(col, y - 4, col, y, [60, 60, 60]); pic.text(col - 6, y + 2, `${+t.toFixed(2)}`); }
  y += gap;
  const m = loudness(channels, fs).momentary;
  for (const v of [-50, -40, -30, -20, -10]) { const row = y + loudH * (-v / 60); pic.line(left, row, left + w, row, [205, 205, 205]); pic.text(4, row - 3, v); }
  let previous = null;
  m.forEach((v, i) => {
    const t = i * 0.1 + 0.2;
    if (t < from || t > to) return;
    const point = [left + ((t - from) / (to - from)) * w, y + loudH * Math.min(1, -v / 60)];
    if (previous) pic.line(...previous, ...point, [180, 40, 60]);
    previous = point;
  });
  pic.text(left + 4, y + 2, 'MOMENTARY LOUDNESS, LUFS');
  pic.save(path);
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const args = process.argv.slice(2);
  const files = [];
  const o = {};
  while (args.length) { const a = args.shift(); if (a === '--log') o.log = true; else if (a.startsWith('--')) o[a.slice(2)] = args.shift(); else files.push(a); }
  for (const key of ['fmax', 'from', 'to', 'range', 'top', 'fftSize', 'width', 'specHeight']) if (o[key] !== undefined) o[key] = Number(o[key]);
  for (const file of files) {
    const { channels, sampleRate } = readWav(file);
    console.log(`${basename(file)}  ${formatMeasure(measure(channels, sampleRate))}`);
    report(join(o.out ?? dirname(file), basename(file).replace(/\.wav$/, `${o.suffix ?? ''}.png`)), channels, sampleRate, o);
  }
}
