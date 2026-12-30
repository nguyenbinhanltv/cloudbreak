import { mix, type Noise, TAU } from './core';

/** One sung note: pitch glides start -> middle -> end, optional trill, optional rough edge. */
interface Note {
  /** Seconds of silence before the note. */
  gap: number;
  length: number;
  from: number;
  via: number;
  to: number;
  gain: number;
  /** Amplitude beats per second, 0 for a clear note. */
  trill: number;
  /** Share of the second harmonic. */
  bright: number;
}

type Song = (n: Noise) => Note[];

const note = (gap: number, length: number, from: number, via: number, to: number, gain = 1, trill = 0, bright = 0.06): Note => ({ gap, length, from, via, to, gain, trill, bright });

/** Songs are written new for every phrase, so no two calls are the same. Pitches in Hz. */
const SONGS: readonly Song[] = [
  // Dove: soft, low, four beats.
  (n) => {
    const f = n.range(500, 590);
    const phrase = (gap: number): Note[] => [
      note(gap, 0.17, f * 0.97, f * 1.03, f, 0.75, 0, 0.1), note(0.1, 0.16, f, f * 1.05, f * 0.98, 0.8, 0, 0.1),
      note(0.12, 0.46, f * 1.02, f * 1.09, f * 0.93, 1, 24, 0.12), note(0.13, 0.24, f, f * 0.98, f * 0.9, 0.7, 0, 0.1),
    ];
    return n.unit() < 0.6 ? [...phrase(0), ...phrase(n.range(0.7, 1.1))] : phrase(0);
  },
  // Koel: a rising double whistle, each one a little higher and louder.
  (n) => {
    const f = n.range(820, 960);
    const count = 3 + Math.floor(n.unit() * 4);
    return Array.from({ length: count }, (_, i): Note[] => {
      const k = f * 1.035 ** i;
      const g = mix(0.45, 1, i / (count - 1));
      return [note(i ? n.range(0.42, 0.55) : 0, 0.13, k, k * 1.05, k * 1.08, g * 0.7), note(0.03, 0.34, k * 1.16, k * 1.38, k * 1.6, g, 0, 0.12)];
    }).flat();
  },
  // Barbet: a hollow, steady knock.
  (n) => {
    const f = n.range(930, 1120);
    const beat = n.range(0.2, 0.25);
    return Array.from({ length: 5 + Math.floor(n.unit() * 7) }, (_, i): Note[] => [
      note(i ? beat : 0, 0.07, f * 1.04, f, f * 0.98, 0.7, 0, 0.16), note(0.05, 0.1, f * 0.93, f * 0.9, f * 0.88, 0.9, 0, 0.16),
    ]).flat();
  },
  // Thrush: a short, free melody of clear glides.
  (n) => {
    let f = n.range(1900, 2600);
    return Array.from({ length: 3 + Math.floor(n.unit() * 4) }, (_, i) => {
      const from = f;
      f = Math.min(3900, Math.max(1700, f * [0.75, 0.84, 1.12, 1.26, 1.5][Math.floor(n.unit() * 5)]));
      return note(i ? n.range(0.04, 0.16) : 0, n.range(0.08, 0.27), from, mix(from, f, 0.7) * n.range(0.95, 1.1), f, n.range(0.6, 1), n.unit() < 0.2 ? n.range(24, 38) : 0, 0.04);
    });
  },
  // Sunbird: quick high chips, falling away.
  (n) => {
    const f = n.range(4900, 6200);
    const count = 4 + Math.floor(n.unit() * 6);
    return Array.from({ length: count }, (_, i) => note(i ? n.range(0.055, 0.08) : 0, 0.035, f * 1.12, f, f * 0.86, mix(0.9, 0.35, i / count), 0, 0));
  },
];
/** Upper bounds for the dice: how often each song is heard. */
const ODDS = [0.17, 0.33, 0.49, 0.82, 1];

/** Sings one phrase at a time, somewhere between near and far. */
export class Bird {
  busy = false;
  pan = 0;
  /** 0 near .. 1 far: quieter, darker, more echo. */
  distance = 0.5;
  private notes: Note[] = [];
  private index = 0;
  private t = 0;
  private phase = 0;
  private dull = 0;

  constructor(private readonly fs: number, private readonly noise: Noise) {}

  /** Starts a phrase, never the song in `not`, and returns which one it became. */
  begin(not: number): number {
    const n = this.noise;
    const dice = n.unit();
    let song = ODDS.findIndex((p) => dice <= p);
    if (song === not) song = (song + 1 + Math.floor(n.unit() * 3)) % SONGS.length;
    this.notes = SONGS[song](n);
    this.index = 0;
    this.t = 0;
    this.pan = n.range(-0.85, 0.85);
    this.distance = n.range(0.3, 1);
    this.busy = true;
    return song;
  }

  step(): number {
    const note = this.notes[this.index];
    this.t += 1 / this.fs;
    const x = (this.t - note.gap) / note.length;
    if (x < 0) return 0;
    if (x >= 1) {
      this.t = 0;
      this.phase = 0;
      if (++this.index >= this.notes.length) this.busy = false;
      return 0;
    }
    const y = 1 - x;
    const hz = y * y * note.from + 2 * x * y * note.via + x * x * note.to;
    this.phase += hz / this.fs;
    const p = TAU * this.phase;
    // Fast but soft attack, longer release.
    const window = Math.min(1, x * 9) * Math.min(1, y * 3.2);
    let a = window * window * (3 - 2 * window) * note.gain;
    if (note.trill > 0) a *= 0.62 + 0.38 * Math.cos(TAU * note.trill * (this.t - note.gap));
    const tone = Math.sin(p) + note.bright * Math.sin(2 * p);
    this.dull += (1 - 0.55 * this.distance) * (tone - this.dull);
    return this.dull * a * (1 - 0.72 * this.distance);
  }
}
