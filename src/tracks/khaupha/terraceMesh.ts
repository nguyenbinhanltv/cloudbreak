import { ShapeUtils, Vector2 } from 'three';
import type { RoadPath } from '../../world/RoadPath';
import { Beside, bareEdge, besideOf, moveIn, outlinesOf, PLANTED, type Outline } from './terraceFields';
import { BUND, CROP_HEIGHT, LEAN, UP_UNIT, type TerraceMap } from './terraceData';

/** Turns the lines between the fields into bunds and faces, and the fields into beds of rice. No DOM, no scene. */

/** Side of a tile, metres. All tiles together are one draw call; each is left out or drawn simpler on its own. */
const TILE = 72;
/** Up to these distances from the road things get their fine and their middle shape. */
const FINE = 52;
const MIDDLE = 104;
/** Longest straight piece of a bund close to the road, metres. */
const STRIDE = 2.4;
/** A face higher than this gets a ledge half way up. */
const TALL = 2.4;
/** That ledge is modelled up to this distance from the road. */
const LEDGE = 80;

export interface Tile {
  key: string;
  /** Its part of the index, and the corners it uses: they lie together, and no other tile uses them. */
  start: number;
  count: number;
  from: number;
  corners: number;
  min: [number, number, number];
  max: [number, number, number];
  /** Metres to the road of its nearest part. */
  off: number;
}

export interface Built {
  position: Float32Array;
  normal: Int8Array;
  /** Banks: earth, light from the sky, wet, ripe rice. Crop: state, shade, heading of the rows, height above the soil. */
  data: Uint8Array;
  /** Metres along the line: runs on from one line to the next only by chance, the textures hide it. */
  run: Float32Array;
  index: Uint32Array;
  tiles: Tile[];
}

const tileOf = (x: number, z: number, size = TILE): string => `${Math.floor(x / size)} ${Math.floor(z / size)}`;

/** What one tile is made of. */
interface Part { position: number[]; normal: number[]; data: number[]; run: number[]; index: number[]; off: number }

/** Collects triangles by tile. */
class Mesh3 {
  private readonly tiles = new Map<string, Part>();
  private into!: Part;

  constructor(private readonly tile = TILE) {}

  /** Everything up to the next call belongs to the tile of this place. */
  open(x: number, z: number, off: number): void {
    const key = tileOf(x, z, this.tile);
    let t = this.tiles.get(key);
    if (!t) this.tiles.set(key, (t = { position: [], normal: [], data: [], run: [], index: [], off: 1e9 }));
    if (off < t.off) t.off = off;
    this.into = t;
  }

  /** The number it gives counts within the open tile. */
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, a: number, b: number, c: number, d: number, run: number): number {
    const t = this.into;
    t.position.push(x, y, z);
    t.normal.push(nx * 127, ny * 127, nz * 127, 0);
    t.data.push(a, b, c, d);
    return t.run.push(run) - 1;
  }

  face(a: number, b: number, c: number): void {
    this.into.index.push(a, b, c);
  }

  /** a, b on one side, c, d opposite: a-b-c, b-d-c. */
  quad(a: number, b: number, c: number, d: number): void {
    this.into.index.push(a, b, c, b, d, c);
  }

  build(): Built {
    const parts = [...this.tiles].sort(([, a], [, b]) => a.off - b.off);
    const corners = parts.reduce((n, [, t]) => n + t.run.length, 0);
    const out: Built = {
      position: new Float32Array(corners * 3), normal: new Int8Array(corners * 4), data: new Uint8Array(corners * 4), run: new Float32Array(corners),
      index: new Uint32Array(parts.reduce((n, [, t]) => n + t.index.length, 0)), tiles: [],
    };
    let from = 0;
    let start = 0;
    for (const [key, t] of parts) {
      const min: [number, number, number] = [Infinity, Infinity, Infinity];
      const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < t.position.length; i++) {
        const v = t.position[i];
        const c = i % 3;
        if (v < min[c]) min[c] = v;
        if (v > max[c]) max[c] = v;
      }
      out.position.set(t.position, from * 3);
      out.normal.set(t.normal, from * 4);
      out.data.set(t.data, from * 4);
      out.run.set(t.run, from);
      for (let i = 0; i < t.index.length; i++) out.index[start + i] = t.index[i] + from;
      out.tiles.push({ key, start, count: t.index.length, from, corners: t.run.length, min, max, off: t.off });
      from += t.run.length;
      start += t.index.length;
    }
    return out;
  }
}

/** The middle of the rice on one step of a high bank, from end to end. */
export interface StairRow { x: number[]; z: number[]; y: number[]; width: number[] }

/** Metres from a place to where the strip behind the barrier begins; 99 far from the road. */
export type Room = (x: number, z: number) => number;

/** Height of the ground people see beside the terraces: the strip the road lays behind its barrier, then the land. */
export function vergeHeight(path: RoadPath, land: (x: number, z: number) => number): ((x: number, z: number) => number) & { room: Room } {
  /** Where the strip begins, seen from the road: metres behind the barrier line. */
  const strip = (s: number, side: 'left' | 'right'): number => {
    const wall = path.wallHeight(s, side);
    const kind = path.barrierAt(s, side);
    return wall <= 0.4 ? 0.3 : kind === 'rockcut' ? wall * 0.16 + 0.9 : kind === 'bank' ? wall * 0.38 + 0.55 : wall * 0.1 + 0.3;
  };
  const room: Room = (x, z) => {
    const near = path.nearest(x, z, 24);
    if (!near) return 99;
    return near.dist - path.lookup(near.d < 0 ? path.halfLeft : path.halfRight, near.s) - path.def.shoulder - strip(near.s, near.d < 0 ? 'left' : 'right');
  };
  const height = (x: number, z: number): number => {
    const ground = land(x, z);
    const near = path.nearest(x, z, 24);
    if (!near) return ground;
    const side = near.d < 0 ? 'left' : 'right';
    const e = path.lookup(near.d < 0 ? path.halfLeft : path.halfRight, near.s) + path.def.shoulder;
    const wall = path.wallHeight(near.s, side);
    const isWall = wall > 0.4;
    const o = near.dist - e - strip(near.s, side);
    if (o > 5.3) return ground;
    const t = Math.min(1, Math.max(0, o / 4.6));
    const edge = path.lookup(path.y, near.s) + Math.tan(path.lookup(path.bank, near.s)) * (near.d < 0 ? -e : e);
    const level = edge + (isWall ? wall - 0.02 + 0.3 * o : -0.05 - 0.03 * o);
    return level + (ground - level) * t * t * (3 - 2 * t);
  };
  return Object.assign(height, { room });
}

const chance = (x: number, z: number): number => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
/** Soft bumps of some three metres, -1..1. */
const bumps = (x: number, z: number): number => 0.6 * Math.sin(x * 1.9 + 1.7 * Math.sin(z * 0.8)) + 0.4 * Math.sin(z * 2.7 + x * 0.6);

/** A point of a profile across a line: metres towards the upper field, height, earth 0..1, light from the sky 0..1, ripe rice 0..1. */
type Rib = readonly [o: number, y: number, earth: number, sky: number, rice?: number];

/** The outermost bank beside the road is cut into steps no higher than this, each with a row or two of rice on it; `off` = metres from the road up to which, `rice` = height of the skin between the plants. */
const STAIR = { high: 1.75, wide: 1.05, lean: 0.13, rice: 0.42, off: 16 };

/** A place on a line: its direction to the upper field, and 1 in `dip` where water runs through. */
interface Station { x: number; z: number; nx: number; nz: number; run: number; dip: number }

/**
 * The place that decides to which tile a line belongs. It hangs on its two ends alone: a map with fewer corners must put
 * it into the same tile, or it is missing where a fine tile lies beside a plain one.
 */
export function placeOf({ first, px, pz }: Pick<TerraceMap, 'first' | 'px' | 'pz'>, l: number): [x: number, z: number] {
  const [a, b] = [first[l], first[l + 1] - 1];
  return [(px[a] + px[b]) / 2, (pz[a] + pz[b]) / 2];
}

/** Bunds and faces along every line that touches a modelled field; `only` the tiles with these names. */
export function buildBanks(map: TerraceMap, drawn: (field: number) => boolean, ground: ((x: number, z: number) => number) & { room?: Room }, coarse: number, only?: ReadonlySet<string>, rows?: StairRow[]): Built {
  const { left, right, first, px, pz, y, off } = map;
  const out = new Mesh3();
  const spot = (i: number): number => Math.round((px[i] - map.x0) * 16) * 131072 + Math.round((pz[i] - map.z0) * 16);
  /** What a line is, seen from its upper side: 0 bund between equal fields, 1 step, 2 edge of the terraces or of the modelled part. */
  const kindOf = (l: number): { kind: number; flip: boolean; hi: number; lo: number } => {
    const a = drawn(left[l]) ? left[l] : 0;
    const b = drawn(right[l]) ? right[l] : 0;
    if (!a || !b) return { kind: 2, flip: !a, hi: a || b, lo: 0 };
    const d = y[a] - y[b];
    return Math.abs(d) < 0.12 ? { kind: 0, flip: false, hi: a, lo: b } : { kind: 1, flip: d < 0, hi: d > 0 ? a : b, lo: d > 0 ? b : a };
  };
  // Where a bund runs on from one line to the next, both take the same direction.
  const joints = new Map<number, [number, number]>();
  const count = left.length;
  const used: number[] = [];
  for (let l = 0; l < count; l++) {
    if (!drawn(left[l]) && !drawn(right[l])) continue;
    used.push(l);
    const { kind, flip } = kindOf(l);
    if (kind === 0) continue;
    const [a, b] = [first[l], first[l + 1] - 1];
    for (const [p, q] of [[a, a + 1], [b - 1, b]]) {
      let nx = pz[q] - pz[p];
      let nz = -(px[q] - px[p]);
      const len = Math.hypot(nx, nz) || 1;
      if (flip) { nx = -nx; nz = -nz; }
      const key = spot(p === a ? a : b) * 4 + kind;
      const j = joints.get(key);
      if (j) { j[0] += nx / len; j[1] += nz / len; }
      else joints.set(key, [nx / len, nz / len]);
    }
  }
  const ribs: Rib[] = [];
  for (const l of used) {
    const { kind, flip, hi, lo } = kindOf(l);
    const [a, b] = [first[l], first[l + 1] - 1];
    const near = Math.min(off[left[l]], off[right[l]]) * coarse;
    const mid = (a + b) >> 1;
    const place = placeOf(map, l);
    if (only && !only.has(tileOf(...place))) continue;
    out.open(...place, Math.min(off[left[l]], off[right[l]]));
    const closed = b - a > 2 && spot(a) === spot(b);
    let before: number[] | null = null;
    let wall: number[] | null = null;
    let run = chance(px[a], pz[a]) * 40;
    // One field in six lets its water down to the next through a notch in the bund.
    let length = 0;
    for (let i = a; i < b; i++) length += Math.hypot(px[i + 1] - px[i], pz[i + 1] - pz[i]);
    let notch = kind === 1 && near < FINE * 1.4 && length > 9 && chance(px[mid] * 0.37, pz[mid] * 0.61) < 0.17 ? length * (0.3 + 0.4 * chance(pz[mid], px[mid])) : -1;
    const stations: Station[] = [];
    for (let i = a; i <= b; i++) {
      const p = i > a ? i - 1 : closed ? b - 1 : i;
      const q = i < b ? i + 1 : closed ? a + 1 : i;
      if (i > a) {
        const l = Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
        if (notch >= 0 && notch < l) {
          const at = Math.min(l - 0.55, Math.max(0.55, notch));
          let nx = (pz[i] - pz[i - 1]) / l;
          let nz = -(px[i] - px[i - 1]) / l;
          if (flip) { nx = -nx; nz = -nz; }
          if (l > 1.6) {
            for (const [o, dip] of [[-0.42, 0], [-0.15, 1], [0.15, 1], [0.42, 0]]) {
              const t = (at + o) / l;
              stations.push({ x: px[i - 1] + (px[i] - px[i - 1]) * t, z: pz[i - 1] + (pz[i] - pz[i - 1]) * t, nx, nz, run: run + at + o, dip });
            }
          }
          notch = -1;
        } else {
          notch -= l;
          const parts = kind && near < FINE ? Math.ceil(l / STRIDE) : 1;
          if (parts > 1) {
            let nx = (pz[i] - pz[i - 1]) / l;
            let nz = -(px[i] - px[i - 1]) / l;
            if (flip) { nx = -nx; nz = -nz; }
            for (let k = 1; k < parts; k++) {
              const t = k / parts;
              stations.push({ x: px[i - 1] + (px[i] - px[i - 1]) * t, z: pz[i - 1] + (pz[i] - pz[i - 1]) * t, nx, nz, run: run + l * t, dip: 0 });
            }
          }
        }
        run += l;
      }
      let nx = pz[q] - pz[p];
      let nz = -(px[q] - px[p]);
      let len = Math.hypot(nx, nz) || 1;
      nx /= len;
      nz /= len;
      if (flip) { nx = -nx; nz = -nz; }
      const joint = (i === a || i === b) && kind ? joints.get(spot(i) * 4 + kind) : undefined;
      if (joint && Math.hypot(...joint) > 0.5) {
        len = Math.hypot(...joint);
        nx = joint[0] / len;
        nz = joint[1] / len;
      }
      stations.push({ x: px[i], z: pz[i], nx, nz, run, dip: 0 });
    }
    // All stations of a line share one number of ribs.
    const high = kind === 2 && stations.some((p) => y[hi] - ground(p.x - p.nx * 1.5, p.z - p.nz * 1.5) > TALL);
    const tall = high && near < LEDGE;
    // In the plain version too: the driver sees them coming from far away.
    const stairs = high && ground.room && Math.min(off[left[l]], off[right[l]]) < STAIR.off ? stairsOf(stations, y[hi], ground, ground.room, !closed) : null;
    const steps3: StairRow[] = stairs && rows ? Array.from({ length: stairs.count }, () => ({ x: [], z: [], y: [], width: [] })) : [];
    rows?.push(...steps3);
    for (const [n, { x, z, nx, nz, run: at, dip }] of stations.entries()) {
      const wave = bumps(x, z);
      const top = y[hi];
      const crest = top + BUND.height + 0.045 * wave;
      ribs.length = 0;
      if (kind === 0) {
        const s = Math.max(top, y[lo]);
        if (near < MIDDLE) ribs.push([0.32, s - 0.1, 0.5, 0.5], [0.13, s + 0.13 + 0.03 * wave, 0.1, 1], [-0.13, s + 0.13 + 0.03 * wave, 0.1, 1], [-0.32, s - 0.1, 0.5, 0.5]);
        else ribs.push([0.3, s - 0.1, 0.4, 0.5], [0, s + 0.16, 0, 1], [-0.3, s - 0.1, 0.4, 0.5]);
      } else if (kind === 1) {
        const foot = y[lo];
        const high = top - foot;
        const lean = LEAN * high;
        if (near < LEDGE && high > TALL) {
          // Higher than a man: people cut such a bank in two and walk along the ledge.
          const out1 = 0.09 * bumps(x * 0.6 + 31, z * 0.6);
          const share = 0.5 + 0.13 * bumps(x * 0.21, z * 0.21 + 5);
          const ledge = -0.1 - lean * (1 - share) * 0.7;
          ribs.push(
            [0.62, top - 0.1, 0.5, 0.5], [0.42, crest - 0.03, 0.1, 1], [out1, crest, 0, 1],
            [ledge, foot + high * share + 0.1, 0.35 + 0.3 * wave, 0.8], [ledge - 0.4, foot + high * share - 0.06, 0.05, 0.9],
            [-0.2 - lean, foot + 0.3, 0.4 + 0.3 * wave, 0.55], [-0.34 - lean, foot - 0.12, 0.3, 0.36],
          );
        } else if (near < FINE) {
          // Trodden and mended for generations: no two metres have the same edge, the grass hangs over it, and the foot runs out in a small berm.
          const out1 = 0.09 * bumps(x * 0.6 + 31, z * 0.6);
          const belly = 0.12 * bumps(z * 0.55, x * 0.55 + 7) * Math.min(1, high);
          ribs.push(
            [0.66, top - 0.1, 0.6, 0.4], [0.46, crest - 0.06, 0.12, 1], [0.08 + out1, crest, 0, 1], [-0.1 + out1, crest - 0.12, 0.02, 0.98],
            [-0.12 - lean * 0.34 + belly, foot + high * 0.66, 0.3 + 0.3 * wave, 0.82], [-0.1 - lean * 0.72 + belly * 0.6, foot + high * 0.27, 0.42 + 0.34 * wave, 0.62],
            [-0.3 - lean, foot - 0.12, 0.3, 0.36],
          );
        } else if (near < MIDDLE) ribs.push([0.62, top - 0.1, 0.5, 0.5], [0.42, crest, 0.1, 1], [-0.05, crest, 0, 1], [-0.08 - lean, foot - 0.1, 0.35, 0.55]);
        else ribs.push([0.62, crest - 0.06, 0.05, 1], [-0.05, crest, 0, 1], [-0.05 - lean, foot - 0.1, 0.3, 0.55]);
      } else {
        const edge = ground(x - nx * 0.15, z - nz * 0.15);
        const wide = Math.min(1.5, 0.62 + 0.55 * Math.abs(edge - top));
        const beyond = ground(x - nx * wide, z - nz * wide);
        // Lines meet at their ends but their profiles do not: a wall of earth right on the line closes what gapes there.
        const under = Math.min(top, edge) - 2.4;
        const over = Math.max(top, edge - 0.04);
        const next = [under, over].flatMap((h) => [-1, 1].map((s) => out.vertex(x, h, z, nx * s, 0.1, nz * s, 130, 100, 0, 0, at)));
        if (wall) {
          for (const s of [0, 1]) {
            if ((s === 1) === flip) out.quad(wall[s], next[s], wall[s + 2], next[s + 2]);
            else out.quad(next[s], wall[s], next[s + 2], wall[s + 2]);
          }
        }
        wall = next;
        if (stairs) {
          const { count: steps, foot, width } = stairs;
          const down = (top - foot[n]) / (steps + 1);
          const rice = STAIR.rice * Math.min(1, Math.max(0, (down - 0.45) / 0.6)) * Math.min(1, Math.max(0, (width[n] - 0.18) / 0.3));
          ribs.push([0.6, top - 0.1, 0.5, 0.5], [0.4, crest - 0.03, 0.08, 1], [-0.02 + 0.07 * wave, crest - 0.02, 0, 1]);
          let o = -0.02;
          for (let k = 1; k <= steps; k++) {
            // No two of them run quite parallel.
            const h = top - down * k + 0.14 * bumps(x * 0.13 + k * 9, z * 0.13);
            o -= STAIR.lean * down;
            ribs.push([o, h, 0.4 + 0.3 * wave, 0.55], [o - 0.05, h + rice, 0, 0.8, 1], [o - width[n] + 0.12 + 0.06 * wave, h + rice * 0.92, 0, 1, 1], [o - width[n] + 0.02 + 0.05 * wave, h + 0.14, 0.05, 0.95]);
            const row = steps3[k - 1];
            if (row) {
              const mid = o - width[n] * 0.46;
              row.x.push(x + nx * mid);
              row.z.push(z + nz * mid);
              row.y.push(h);
              row.width.push(width[n]);
            }
            o -= width[n];
          }
          o -= STAIR.lean * down;
          ribs.push([o, foot[n] - 0.12, 0.35 + 0.3 * wave, 0.6], [o - 0.35, foot[n] - 0.7, 0.2, 0.6]);
        } else if (edge > top + 0.12) {
          ribs.push([0.42, top - 0.1, 0.5, 0.5], [0.06, top + 0.04, 0.2, 0.7], [-0.14, edge + 0.03, 0.1, 1]);
          if (tall) for (const t of [0.33, 0.67]) ribs.push([-0.14 - (wide - 0.14) * t, edge + (beyond - edge) * t + 0.03, 0.05, 1]);
          ribs.push([-wide, beyond - 0.12, 0, 1], [-wide - 0.35, beyond - 0.7, 0.2, 0.6]);
        } else if (tall) {
          const share = 0.52 + 0.14 * bumps(x * 0.21, z * 0.21 + 5);
          const at = beyond + (top - beyond) * share;
          const step = Math.min(1, Math.max(0, top - beyond) / TALL);
          ribs.push(
            [0.6, top - 0.1, 0.5, 0.5], [0.4, crest - 0.03, 0.08, 1], [-0.02 + 0.07 * wave, crest - 0.02, 0, 1],
            [-0.3 * wide, at + 0.1 * step, 0.3 + 0.3 * wave, 0.8], [-0.62 * wide, at - 0.06 * step, 0.05, 0.9], [-wide, beyond - 0.12, 0.35 + 0.3 * wave, 0.6], [-wide - 0.35, beyond - 0.7, 0.2, 0.6],
          );
        } else ribs.push([0.6, top - 0.1, 0.5, 0.5], [0.4, crest - 0.03, 0.08, 1], [-0.02, crest - 0.02, 0, 1], [-wide, beyond - 0.12, 0.05, 0.9], [-wide - 0.35, beyond - 0.7, 0.2, 0.6]);
      }
      const row: number[] = [];
      for (let k = 0; k < ribs.length; k++) {
        const [o, h, earth, sky, rice = 0] = ribs[k];
        const u = ribs[Math.max(0, k - 1)];
        const v = ribs[Math.min(ribs.length - 1, k + 1)];
        // Square to the profile, upwards or outwards.
        let ny = u[0] - v[0];
        let no = -(u[1] - v[1]);
        const m = Math.hypot(ny, no) || 1;
        ny /= m;
        no /= m;
        const y1 = dip && h > top - 0.05 ? top - 0.05 : h;
        row.push(out.vertex(x + nx * o, y1, z + nz * o, nx * no, ny, nz * no, Math.max(0, earth) * 255, sky * 255, dip * 255, rice * 255, at));
      }
      if (before) {
        for (let k = 0; k + 1 < Math.min(row.length, before.length); k++) {
          // Uphill lies to the left of the way (to the right when flipped).
          if (flip) out.quad(row[k], row[k + 1], before[k], before[k + 1]);
          else out.quad(before[k], before[k + 1], row[k], row[k + 1]);
        }
      }
      before = row;
    }
  }
  return out.build();
}

/**
 * Steps for a high bank: how many, and at every place the height of its foot and the width there is for each. Null where they do not
 * fit. With `ends` they run out into the bank within a metre of both ends, for which two stations are added.
 */
function stairsOf(stations: Station[], top: number, ground: (x: number, z: number) => number, room: Room, ends: boolean): { count: number; foot: number[]; width: number[] } | null {
  let most = 0;
  for (const p of stations) {
    if (ground(p.x - p.nx * 0.15, p.z - p.nz * 0.15) > top + 0.12) return null;
    most = Math.max(most, top - ground(p.x - p.nx * 1.5, p.z - p.nz * 1.5));
  }
  const count = Math.min(3, Math.ceil(most / STAIR.high) - 1);
  if (count < 1) return null;
  if (ends) {
    for (const [end, next] of [[0, 1], [stations.length - 1, stations.length - 2]]) {
      const [p, q] = [stations[end], stations[next]];
      const t = 0.9 / Math.hypot(q.x - p.x, q.z - p.z);
      if (!(t < 0.7)) continue;
      const mix = (a: number, b: number): number => a + (b - a) * t;
      const n = Math.hypot(mix(p.nx, q.nx), mix(p.nz, q.nz)) || 1;
      stations.splice(Math.max(end, next), 0, { x: mix(p.x, q.x), z: mix(p.z, q.z), nx: mix(p.nx, q.nx) / n, nz: mix(p.nz, q.nz) / n, run: mix(p.run, q.run), dip: 0 });
    }
  }
  const foot: number[] = [];
  const width: number[] = [];
  for (const [n, p] of stations.entries()) {
    let w = ends && (n === 0 || n === stations.length - 1) ? 0.1 : STAIR.wide;
    let y = ground(p.x - p.nx * 1.5, p.z - p.nz * 1.5);
    for (let round = 0; round < 2; round++) {
      const lean = STAIR.lean * (top - y);
      w = Math.min(w, Math.max(0.1, (room(p.x, p.z) - 0.3 - lean) / count));
      const o = lean + w * count;
      y = Math.min(top - 0.3, ground(p.x - p.nx * o, p.z - p.nz * o));
    }
    foot.push(y);
    width.push(w);
  }
  return Math.max(...width) > 0.3 ? { count, foot, width } : null;
}

/** Side of its squares, metres. */
const CELLAR = 12;

/**
 * A dark sheet under the modelled fields, lower than the soil of all of them: where bunds meet at a corner a slit may stay
 * open between two of their faces, and behind it there has to be earth, not the sky. `ground` = everything one can stand
 * on, the road too: the sheet must not show above any of it.
 */
export function buildCellar(map: TerraceMap, drawn: (field: number) => boolean, ground: (x: number, z: number) => number): Built {
  const out = new Mesh3(TILE * 4);
  const [nx, nz] = [Math.floor(((map.nx - 2) * map.cell) / CELLAR), Math.floor(((map.nz - 2) * map.cell) / CELLAR)];
  const low = new Float32Array((nx + 1) * (nz + 1)).fill(NaN);
  const used = new Uint8Array(nx * nz);
  const each = CELLAR / map.cell;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let inside = 0;
      for (let v = 0; v <= each; v += 2) for (let u = 0; u <= each; u += 2) if (drawn(map.field[(j * each + v) * map.nx + i * each + u])) inside++;
      if (inside) used[j * nx + i] = 1;
    }
  }
  const [mx, mz] = [nx * 3 + 7, nz * 3 + 7];
  const spots = new Float32Array(mx * mz).fill(NaN);
  /** Lowest ground at a corner of the 4 m grid. */
  const spotAt = (i: number, j: number): number => {
    const k = (j + 3) * mx + i + 3;
    if (spots[k] !== spots[k]) {
      const [x, z] = [map.x0 + (i * CELLAR) / 3, map.z0 + (j * CELLAR) / 3];
      spots[k] = map.at(x, z)?.y ?? ground(x, z);
    }
    return spots[k];
  };
  const height = (i: number, j: number): number => {
    const k = j * (nx + 1) + i;
    if (low[k] === low[k]) return low[k];
    let y = Infinity;
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) y = Math.min(y, spotAt(i * 3 + u, j * 3 + v));
    return (low[k] = y - 0.6);
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!used[j * nx + i]) continue;
      const [x, z] = [map.x0 + i * CELLAR, map.z0 + j * CELLAR];
      out.open(x + CELLAR / 2, z + CELLAR / 2, 0);
      const corner = (u: number, v: number): number => out.vertex(x + u * CELLAR, height(i + u, j + v), z + v * CELLAR, 0, 1, 0, 255, 26, 0, 0, 0);
      out.quad(corner(0, 0), corner(0, 1), corner(1, 0), corner(1, 1));
    }
  }
  return out.build();
}

/** The rice as a closed skin: its top, a rounded rim towards the bunds, and the stalks below it. Harvested fields are bare soil. */
export function buildCrop(map: TerraceMap, drawn: (field: number) => boolean, coarse: number, only?: ReadonlySet<string>): Built {
  const out = new Mesh3();
  const { y, state, shade, rows, off } = map;
  for (const [field, loops] of outlinesOf(map, drawn)) {
    const crop = state[field];
    const cut = crop === 3;
    /** Seen from afar only: without what stands against the next step, and one slope instead of a rim and stalks. */
    const plain = off[field] * coarse > MIDDLE;
    const soil = y[field];
    const high = cut ? 0.02 : CROP_HEIGHT[crop] + (shade[field] / 255 - 0.5) * 0.07;
    const rim = !cut;
    const paint = [(crop + (off[field] <= PLANTED && !cut ? 4 : 0)) * 32, shade[field], (((rows[field] / Math.PI) % 1) + 1) % 1 * 255] as const;
    if (only && !only.has(tileOf(loops[0].x[0], loops[0].z[0]))) continue;
    const pieces = split(loops);
    out.open(loops[0].x[0], loops[0].z[0], off[field]);
    for (const piece of pieces) {
      const flat = triangulate(piece);
      const kinds = piece.map((o) => o.beside.map((b) => besideOf(map, field, b)));
      const room = piece.map((o) => (i: number): number => {
        const r = bareEdge(map, field, o.beside[i]);
        if (cut) return 0;
        if (kinds[piece.indexOf(o)][i] !== Beside.Higher) return r;
        // From afar the crop simply runs into the face of the next step.
        return plain ? Math.max(0.04, LEAN * (y[o.beside[i]] - soil - high) - 0.06) : r * 0.62;
      });
      const outer = settle(piece, flat, (o, i, k) => room[k](i) * o);
      const inner = rim ? settle(piece, flat, (o, i, k) => (room[k](i) + (kinds[k][i] === Beside.Higher ? 0.1 : plain ? 0.3 : 0.5)) * o) : outer;
      // The top.
      const ids: number[] = [];
      piece.forEach((o, k) => {
        for (let i = 0; i < o.x.length; i++) {
          ids.push(out.vertex(inner[k].x[i], soil + high, inner[k].z[i], 0, 1, 0, ...paint, (high / UP_UNIT) * 255, 0));
        }
      });
      for (const [a, b, c] of flat.faces) if (flat.area(inner, a, b, c) > 1e-4) out.face(ids[a], ids[b], ids[c]);
      if (cut) continue;
      let base = 0;
      piece.forEach((o, k) => {
        const n = o.x.length;
        const ring = outer[k];
        const low = plain ? 0.2 : high * 0.62;
        const [out1, up1] = plain ? [0.86, 0.5] : [0.72, 0.69];
        const shoulder: number[] = [];
        const foot: number[] = [];
        let run = 0;
        for (let i = 0; i <= n; i++) {
          const j = i % n;
          const p = (j + n - 1) % n;
          const q = (j + 1) % n;
          if (i) run += Math.hypot(o.x[j] - o.x[i - 1], o.z[j] - o.z[i - 1]);
          // Outwards: to the right of the way.
          let nx = -(ring.z[q] - ring.z[p]);
          let nz = ring.x[q] - ring.x[p];
          const l = Math.hypot(nx, nz) || 1;
          nx /= l;
          nz /= l;
          const [x, z] = [ring.x[j], ring.z[j]];
          shoulder.push(out.vertex(x, soil + low, z, nx * out1, up1, nz * out1, ...paint, (low / UP_UNIT) * 255, run));
          if (!plain) foot.push(out.vertex(x, soil - 0.12, z, nx * 0.97, 0.24, nz * 0.97, ...paint, 0, run));
        }
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const kind = kinds[k][i];
          if (plain && kind === Beside.Higher) continue;
          out.quad(shoulder[i], shoulder[i + 1], ids[base + i], ids[base + j]);
          // Nobody sees the stalks that stand against the face of the next step.
          if (plain || (kind === Beside.Higher && y[o.beside[i]] - soil > high - 0.12)) continue;
          out.quad(foot[i], foot[i + 1], shoulder[i], shoulder[i + 1]);
        }
        base += n;
      });
    }
  }
  return out.build();
}

/** Outer lines with the holes that lie in them. */
function split(loops: Outline[]): Outline[][] {
  const pieces = loops.filter((o) => o.area > 0).map((o) => [o]);
  for (const hole of loops) if (hole.area < 0) pieces[0].push(hole);
  return pieces;
}

interface Flat {
  /** Corners counted through all lines of the piece; anticlockwise seen from above. */
  faces: [number, number, number][];
  area(at: { x: ArrayLike<number>; z: ArrayLike<number> }[], a: number, b: number, c: number): number;
}

function triangulate(piece: Outline[]): Flat {
  const line = (o: Outline): Vector2[] => o.x.map((x, i) => new Vector2(x, o.z[i]));
  const faces = ShapeUtils.triangulateShape(line(piece[0]), piece.slice(1).map(line)) as [number, number, number][];
  const starts = [0];
  for (const o of piece) starts.push(starts[starts.length - 1] + o.x.length);
  const area: Flat['area'] = (at, a, b, c) => {
    const k = (i: number): [number, number] => {
      let n = 0;
      while (i >= starts[n + 1]) n++;
      return [at[n].x[i - starts[n]], at[n].z[i - starts[n]]];
    };
    const [ax, az] = k(a);
    const [bx, bz] = k(b);
    const [cx, cz] = k(c);
    return (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  };
  for (const f of faces) if (area(piece, f[0], f[1], f[2]) < 0) [f[1], f[2]] = [f[2], f[1]];
  return { faces, area };
}

/** Moves all lines of a piece inwards; where a field is too narrow for it, less. */
function settle(piece: Outline[], flat: Flat, room: (share: number, edge: number, line: number) => number): { x: Float64Array; z: Float64Array }[] {
  const starts = [0];
  for (const o of piece) starts.push(starts[starts.length - 1] + o.x.length);
  const share = new Float32Array(starts[piece.length]).fill(1);
  const full = piece.map((o, k) => moveIn(o, (i) => room(1, i, k)));
  let at = full;
  for (let round = 0; round < 4; round++) {
    let bad = 0;
    for (const f of flat.faces) {
      if (flat.area(piece, f[0], f[1], f[2]) < 0.02 || flat.area(at, f[0], f[1], f[2]) > 0) continue;
      bad++;
      for (const v of f) share[v] *= 0.6;
    }
    if (!bad) break;
    at = piece.map((o, k) => {
      const x = new Float64Array(o.x.length);
      const z = new Float64Array(o.x.length);
      for (let i = 0; i < x.length; i++) {
        const t = share[starts[k] + i];
        x[i] = o.x[i] + (full[k].x[i] - o.x[i]) * t;
        z[i] = o.z[i] + (full[k].z[i] - o.z[i]) * t;
      }
      return { x, z };
    });
  }
  return at;
}
