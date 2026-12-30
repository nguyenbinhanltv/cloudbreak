import type { AssetManager } from '../../core/AssetManager';

/**
 * The rice terraces as numbers: which field lies where and how high (made by blender/environments/terraces/bake.py).
 *
 * `level` is a smooth height counted in steps. Field 2m of a slope lies where it is between 2m and 2m + 2 * pinch, field 2m + 1
 * from there to 2m + 2; where `pinch` is 0 or 1 one of the two has run out and its bund has joined the next. `room` counts the
 * metres to the edge of the terraced ground. The shaders read the same maps, so drawn and modelled steps agree.
 */

/** Order of the crop states in the files and shaders. */
export const CROPS = ['gold', 'half', 'green', 'cut'] as const;
/** Height of the ears above the soil by state, metres. */
export const CROP_HEIGHT = [0.86, 0.9, 0.82, 0.16] as const;
/** The face leans back: metres outwards for every metre down. */
export const LEAN = 0.32;
/** Heights above the soil are stored in bytes up to this many metres. */
export const UP_UNIT = 1.28;
/** Bund: width of its crown, and its height above the soil. */
export const BUND = { width: 0.44, height: 0.3 };

interface TerraceFile {
  version: number;
  x0: number; z0: number; cell: number; nx: number; nz: number;
  base: number; unit: number;
  fields: number; lines: number; points: number;
  parts: { name: string; at: number; size: number }[];
  areas: { name: string; step: number; heights: number[] }[];
}

/** What stands under a point of the terraced ground. The object is used again. */
export interface Spot {
  /** Number of the field, from 1. */
  field: number;
  /** Height of its soil. */
  y: number;
  /** Metres to its lower and to its upper edge along the slope, and to the edge of the terraced ground. */
  below: number;
  above: number;
  room: number;
  /** Direction uphill. */
  upX: number;
  upZ: number;
  /** Height of the next fields up and down the slope. */
  yUp: number;
  yDown: number;
}

const inflate = async (data: ArrayBuffer): Promise<Uint8Array> =>
  new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

const signed = (v: number): number => (v >>> 1) ^ -(v & 1);

export class TerraceMap {
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly nx: number;
  readonly nz: number;
  /** Maps, one value per sample. `level` in 1/512 steps, `room` 128 + 16 per metre, `bund` in 0.35 m. */
  level!: Uint16Array;
  pinch!: Uint8Array;
  room!: Uint8Array;
  field!: Uint16Array;
  bund!: Uint8Array;
  /** One entry per field; entry 0 is the open ground. */
  readonly count: number;
  readonly y: Float32Array;
  readonly area: Uint8Array;
  readonly state: Uint8Array;
  /** Heading of the rows: angle of the direction (cos, sin) in (x, z). */
  readonly rows: Float32Array;
  readonly shade: Uint8Array;
  /** Metres to the barrier of the road. */
  readonly off: Uint16Array;
  readonly index: Uint16Array;
  readonly step: Float32Array;
  /** Lines between fields: number of the field on the left and right, first point, points. */
  readonly left: Uint16Array;
  readonly right: Uint16Array;
  first: Uint32Array;
  px: Float32Array;
  pz: Float32Array;
  readonly heights: number[][];
  private readonly spot: Spot = { field: 0, y: 0, below: 0, above: 0, room: 0, upX: 0, upZ: 0, yUp: 0, yDown: 0 };

  static async read(assets: AssetManager, folder: string): Promise<TerraceMap | null> {
    const [meta, data] = await Promise.all([assets.json<TerraceFile>(`${folder}terraces.json`), assets.binary(`${folder}terraces.bin`)]);
    if (!meta || !data || meta.version !== 1) return null;
    try {
      const parts = new Map<string, Uint8Array>();
      await Promise.all(meta.parts.map(async (p) => parts.set(p.name, await inflate(data.slice(p.at, p.at + p.size)))));
      return new TerraceMap(meta, parts);
    } catch (error) {
      console.warn(`[terraces] cannot be used: ${String(error)}`);
      return null;
    }
  }

  private constructor(meta: TerraceFile, parts: Map<string, Uint8Array>) {
    ({ x0: this.x0, z0: this.z0, cell: this.cell, nx: this.nx, nz: this.nz } = meta);
    const { nx, nz } = this;
    const n = nx * nz;
    const plane = (name: string, bytes: number, out: Uint16Array | Uint8Array): void => {
      const b = parts.get(name)!;
      const q = new Int32Array(n);
      for (let j = 0, k = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++, k++) {
          const guess = j === 0 ? (i === 0 ? 0 : q[k - 1]) : i === 0 ? q[k - nx] : q[k - 1] + q[k - nx] - q[k - nx - 1];
          let v = b[k];
          for (let c = 1; c < bytes; c++) v |= b[c * n + k] << (8 * c);
          out[k] = q[k] = guess + signed(v);
        }
      }
    };
    const row = (name: string, bytes: number, out: Uint16Array | Uint8Array): void => {
      const b = parts.get(name)!;
      for (let k = 0, last = 0; k < n; k++) {
        if (k % nx === 0) last = 0;
        let v = b[k];
        for (let c = 1; c < bytes; c++) v |= b[c * n + k] << (8 * c);
        out[k] = last += signed(v);
      }
    };
    plane('level', 3, (this.level = new Uint16Array(n)));
    plane('pinch', 2, (this.pinch = new Uint8Array(n)));
    plane('room', 2, (this.room = new Uint8Array(n)));
    row('field', 3, (this.field = new Uint16Array(n)));
    row('bund', 1, (this.bund = new Uint8Array(n)));

    const count = (this.count = meta.fields);
    const f = parts.get('fields')!;
    const column = (c: number, i: number): number => f[c * 2 * count + i] | (f[(c * 2 + 1) * count + i] << 8);
    this.heights = meta.areas.map((a) => a.heights);
    this.y = new Float32Array(count + 1);
    this.area = new Uint8Array(count + 1);
    this.state = new Uint8Array(count + 1);
    this.rows = new Float32Array(count + 1);
    this.shade = new Uint8Array(count + 1);
    this.off = new Uint16Array(count + 1).fill(9999);
    this.index = new Uint16Array(count + 1);
    this.step = new Float32Array(count + 1);
    for (let i = 0; i < count; i++) {
      this.y[i + 1] = meta.base + column(0, i) / 100;
      this.area[i + 1] = column(1, i) >> 2;
      this.state[i + 1] = column(1, i) & 3;
      this.rows[i + 1] = (column(2, i) / 65535) * Math.PI;
      this.shade[i + 1] = column(3, i);
      this.off[i + 1] = column(4, i);
      this.index[i + 1] = column(5, i);
      this.step[i + 1] = meta.areas[this.area[i + 1] - 1].step;
    }

    const l = parts.get('lines')!;
    const m = meta.lines;
    const word = (c: number, i: number): number => l[c * 2 * m + i] | (l[(c * 2 + 1) * m + i] << 8);
    this.left = new Uint16Array(m);
    this.right = new Uint16Array(m);
    this.first = new Uint32Array(m + 1);
    for (let i = 0; i < m; i++) {
      this.left[i] = word(0, i);
      this.right[i] = word(1, i);
      this.first[i + 1] = this.first[i] + word(2, i);
    }
    const total = meta.points;
    const at = m * 6;
    const read = (from: number, origin: number): Float32Array => {
      const out = new Float32Array(total);
      let q = 0;
      for (let i = 0; i < total; i++) {
        q += signed(l[from + i] | (l[from + total + i] << 8) | (l[from + 2 * total + i] << 16));
        out[i] = origin + q * meta.unit;
      }
      return out;
    };
    this.px = read(at, meta.x0);
    this.pz = read(at + total * 3, meta.z0);
  }

  /** Leaves out points of the lines that lie less than `most(metres to the road)` beside the line without them. */
  thin(most: (off: number) => number): void {
    const { first, px, pz, left, right, off } = this;
    const lines = left.length;
    const starts = new Uint32Array(lines + 1);
    const keep = new Uint8Array(px.length);
    const stack: number[] = [];
    let n = 0;
    for (let l = 0; l < lines; l++) {
      const limit = most(Math.min(off[left[l]], off[right[l]]));
      const [a, b] = [first[l], first[l + 1] - 1];
      keep[a] = keep[b] = 1;
      // A closed line keeps a third and a fourth corner.
      const closed = px[a] === px[b] && pz[a] === pz[b];
      if (closed) for (const k of [1, 2]) keep[a + Math.floor(((b - a) * k) / 3)] = 1;
      let last = a;
      for (let i = a + 1; i <= b; i++) {
        if (!keep[i]) continue;
        stack.push(last, i);
        last = i;
      }
      while (stack.length) {
        const j = stack.pop()!;
        const i = stack.pop()!;
        const dx = px[j] - px[i];
        const dz = pz[j] - pz[i];
        const len = Math.hypot(dx, dz) || 1;
        let far = limit;
        let at = -1;
        for (let k = i + 1; k < j; k++) {
          const q = Math.abs((px[k] - px[i]) * dz - (pz[k] - pz[i]) * dx) / len;
          if (q > far) { far = q; at = k; }
        }
        if (at >= 0) { keep[at] = 1; stack.push(i, at, at, j); }
      }
      for (let i = a; i <= b; i++) n += keep[i];
      starts[l + 1] = n;
    }
    const x = new Float32Array(n);
    const z = new Float32Array(n);
    for (let i = 0, k = 0; i < px.length; i++) if (keep[i]) { x[k] = px[i]; z[k++] = pz[i]; }
    this.first = starts;
    this.px = x;
    this.pz = z;
  }

  /** What lies at a place, or null outside of the terraces. The object is used again. */
  at(x: number, z: number): Spot | null {
    const { nx, nz, level, pinch, room, field, spot } = this;
    const u = (x - this.x0) / this.cell;
    const v = (z - this.z0) / this.cell;
    if (!(u >= 0 && v >= 0 && u < nx - 1 && v < nz - 1)) return null;
    const i = u | 0;
    const j = v | 0;
    const k = j * nx + i;
    const fu = u - i;
    const fv = v - j;
    const a = (1 - fu) * (1 - fv);
    const b = fu * (1 - fv);
    const c = (1 - fu) * fv;
    const d = fu * fv;
    const r = (room[k] * a + room[k + 1] * b + room[k + nx] * c + room[k + nx + 1] * d - 128) / 16;
    if (r <= 0) return null;
    const l00 = level[k];
    const l10 = level[k + 1];
    const l01 = level[k + nx];
    const l11 = level[k + nx + 1];
    const l = (l00 * a + l10 * b + l01 * c + l11 * d) / 512;
    const p = (pinch[k] * a + pinch[k + 1] * b + pinch[k + nx] * c + pinch[k + nx + 1] * d) / 255;
    const gx = ((l10 - l00) * (1 - fv) + (l11 - l01) * fv) / 512 / this.cell;
    const gz = ((l01 - l00) * (1 - fu) + (l11 - l10) * fu) / 512 / this.cell;
    const g = Math.max(1e-3, Math.hypot(gx, gz));
    const pair = Math.floor(l / 2) * 2;
    const middle = pair + 2 * p;
    const upper = l >= middle;
    const index = pair + (upper ? 1 : 0);
    // Of the four samples around, the nearest one that lies on the same level tells the number of the field.
    let best = 0;
    let weight = -1;
    let any = 0;
    let most = -1;
    for (let q = 0; q < 4; q++) {
      const w = q === 0 ? a : q === 1 ? b : q === 2 ? c : d;
      const f = field[k + (q & 1) + (q >> 1) * nx];
      if (!f) continue;
      if (w > most) { most = w; any = f; }
      if (w > weight && this.index[f] === index) { weight = w; best = f; }
    }
    if (!best) best = any;
    if (!best) return null;
    const heights = this.heights[this.area[best] - 1];
    const high = (n: number): number => heights[Math.min(heights.length - 1, Math.max(0, n))];
    spot.field = best;
    spot.y = this.y[best];
    spot.room = r;
    spot.below = (l - (upper ? middle : pair)) / g;
    spot.above = ((upper ? pair + 2 : middle) - l) / g;
    spot.upX = gx / g;
    spot.upZ = gz / g;
    // A field whose neighbour has run out borders on the one behind it.
    spot.yUp = high(upper ? (p < 0.02 ? index + 2 : index + 1) : p > 0.98 ? index + 2 : index + 1);
    spot.yDown = high(upper ? (p < 0.02 ? index - 2 : index - 1) : p > 0.98 ? index - 2 : index - 1);
    return spot;
  }

  /** Height of soil, bund or face at a place; `land` outside of the terraces. */
  heightAt(x: number, z: number, land: number): number {
    const s = this.at(x, z);
    if (!s) return land;
    if (s.below < BUND.width) return s.y + BUND.height;
    const foot = LEAN * (s.yUp - s.y);
    if (s.above < foot && s.yUp > s.y) return s.yUp - s.above / LEAN;
    // At the edge of the terraced ground the field ends in a low bund and slopes to the land.
    if (s.room < 0.4) return s.y + 0.15;
    return s.y;
  }
}
