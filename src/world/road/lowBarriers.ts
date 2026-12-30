import type { BarrierKind } from '../../tracks/types';
import type { MasonryLook, Rgb } from '../plans/road';
import type { RoadPath } from '../RoadPath';
import { sideName, type Detail, type EdgeSweep, type Paint, type Profile, type SideSign } from './EdgeSweep';
import type { MeshBuilder } from './MeshBuilder';
import { hash1 } from './noise';

/** What the builders below work with: the pieces between `from` and `to` belong to this chunk of road. */
export interface LowBarrier {
  sweeper: EdgeSweep;
  side: SideSign;
  from: number;
  to: number;
  stations: readonly number[];
  look: MasonryLook;
  detail: Detail;
}

export const WHITEWASH: Rgb = [0.66, 0.65, 0.6];
const BARE: Rgb = [0.92, 0.91, 0.88];

/** The whole stretches of one kind on one side, so that pieces can be fitted to their exact length. */
function runs(path: RoadPath, side: SideSign, kind: BarrierKind, from: number, to: number): { from: number; to: number; seed: number }[] {
  return path.def.barriers
    .filter((b) => b.kind === kind && b.side === sideName(side) && b.to > from && b.from < to)
    .map((b) => ({ from: Math.max(path.sMin, b.from), to: Math.min(path.sMax, b.to), seed: b.from * 0.37 + side * 11 }));
}

/** The stations of a chunk that lie in a stretch, with its exact ends. */
function within(stations: readonly number[], from: number, to: number): number[] {
  const a = Math.max(from, stations[0]);
  const b = Math.min(to, stations[stations.length - 1]);
  if (b - a < 0.02) return [];
  return [a, ...stations.filter((s) => s > a + 0.05 && s < b - 0.05), b];
}

// -------------------------------------------------------------------------------------------------- separate blocks

const BLOCK = { length: 1.6, gap: 0.5 };
const BLOCK_PROFILE: Profile = [[0, -0.14], [0.035, 0.5], [0.095, 0.6], [0.31, 0.6], [0.37, -0.25]];
const BLOCK_SHADE = [0.5, 0.96, 1.02, 1, 0.5];

/** A row of separate concrete blocks: every one settled, tilted and worn in its own way. */
export function blocks(out: MeshBuilder, o: LowBarrier): void {
  const { sweeper, side, look } = o;
  const far = o.detail === 'far';
  const { paint = WHITEWASH, top = null, height = 0.6, gap = BLOCK.gap } = look.blocks ?? {};
  const tall = height / 0.6;
  const pitch = BLOCK.length + gap;
  for (const run of runs(sweeper.path, side, 'blocks', o.from, o.to)) {
    const length = run.to - run.from;
    const count = Math.floor((length + gap) / pitch);
    // What is left over goes into the gaps.
    const step = count > 1 ? (length - BLOCK.length) / (count - 1) : 0;
    for (let i = 0; i < count; i++) {
      const s0 = run.from + i * step;
      if (s0 < o.from || s0 >= o.to) continue;
      const s1 = s0 + BLOCK.length;
      const h = (n: number): number => hash1(i * 13.7 + run.seed + n * 3.1);
      const settle = (h(1) - 0.7) * 0.07;
      const tilt = (h(2) - 0.5) * 0.05;
      const lean = (h(3) - 0.35) * 0.07 + (h(4) > 0.95 ? 0.1 : 0);
      // One corner in five has been knocked off by a wheel or a stone.
      const chip = [h(5), h(6)].map((v) => (v > 0.8 ? 0.05 + (v - 0.8) * 0.5 : 0));
      const wear = 0.55 + 0.45 * h(7);
      const tone = 0.88 + 0.14 * h(8);
      const shape = (s: number): Profile => {
        const t = (s - s0) / (s1 - s0);
        const end = Math.min(t, 1 - t) < 0.001;
        const broken = end && !far ? chip[t < 0.5 ? 0 : 1] : 0;
        const bevel = end && !far ? 0.03 : 0;
        return BLOCK_PROFILE.map(([out0, y], k) => {
          const back = k === 0 ? bevel : k < 3 ? bevel + broken : -bevel;
          const low = k === 1 ? broken * 1.6 : k === 2 ? bevel + broken * 0.9 : k === 3 ? bevel : 0;
          // It leans away from the road or a little towards it, but never stands in front of the barrier line.
          return [Math.max(0, out0 + back + lean * Math.max(0, y)), (y > 0 ? y * tall : y) - low + settle + tilt * (t - 0.5) * 1.6];
        });
      };
      const colour = (c: Rgb, k: number): Paint => {
        const v = BLOCK_SHADE[k] * tone;
        return [c[0] * v, c[1] * v, c[2] * v, paint ? (k === 0 || k === 4 ? 0.2 : wear) : 0];
      };
      const body = paint ?? BARE;
      const bevel = 0.08;
      sweeper.sweep(out, far ? [s0, s1] : [s0, s0 + bevel, s1 - bevel, s1], side, shape, (_s, k, face) => colour(top && face > 0 && face < 3 ? top : body, k));
      const closed = (y: number): Paint => colour(body, y < 0.1 ? 0 : 1);
      sweeper.cap(out, s0, side, shape(s0), -1, closed);
      sweeper.cap(out, s1, side, shape(s1), 1, closed);
    }
  }
}

// -------------------------------------------------------------------------------------------------- low stone wall

/** The body stands a little behind the coping, which marks the barrier line. */
const PARAPET_BODY: Profile = [[0.03, -0.16], [0.045, 0.58], [0.38, 0.58], [0.4, -0.35]];
const PARAPET_SHADE = [0.55, 0.92, 0.9, 0.6];
/** Tilts the courses of the texture a little: the wall is lower than the tile, so every stretch then shows another part of it. */
export const SLANT = 0.13;

/** Mortared field stones under a coping of rough flat ones. */
export function stoneParapet(out: MeshBuilder, o: LowBarrier): void {
  const { sweeper, side } = o;
  const longer = { full: 1, plain: 2, far: 7 }[o.detail];
  const tone = (v: number): Paint => [v, v, v * 0.99, 0];
  for (const run of runs(sweeper.path, side, 'stoneparapet', o.from, o.to)) {
    const list = within(o.stations, run.from, run.to);
    if (!list.length) continue;
    sweeper.sweep(out, list, side, () => PARAPET_BODY, (_s, k) => tone(PARAPET_SHADE[k]), SLANT);
    if (list[0] === run.from) sweeper.cap(out, run.from, side, PARAPET_BODY, -1, (y) => tone(y < 0 ? 0.5 : 0.9));
    if (list[list.length - 1] === run.to) sweeper.cap(out, run.to, side, PARAPET_BODY, 1, (y) => tone(y < 0 ? 0.5 : 0.9));
    // Coping stones, numbered from the start of the stretch.
    let s = run.from;
    for (let i = 0; s < run.to - 0.05 && s < o.to; i++) {
      const h = (n: number): number => hash1(i * 7.9 + run.seed + n * 5.3);
      let length = (0.62 + 0.55 * h(1)) * longer;
      if (run.to - s - length < 0.5) length = run.to - s;
      if (s >= o.from) {
        const a = s + 0.012;
        const b = s + length - 0.012;
        const thick = 0.085 + 0.045 * h(2);
        const end = (n: number): Profile => {
          const front = 0.018 * h(n);
          const lift = 0.02 * (h(n + 1) - 0.5);
          return [
            [front, 0.562], [front + 0.02 * h(n + 2), 0.58 + thick + lift], [0.395 + 0.03 * h(n + 3), 0.575 + thick + lift + 0.03 * (h(n + 4) - 0.5)], [0.43, 0.555],
          ];
        };
        const near = end(10);
        const far = end(20);
        const shade = 0.86 + 0.3 * h(3);
        const c = (k: number): Paint => tone(shade * [0.86, 1.04, 1.02, 0.7][k]);
        // Every stone shows its own piece of the texture.
        sweeper.sweep(out, [a, b], side, (q) => (q === a ? near : far), (_s, k) => c(k), 0, h(4) * 3);
        if (longer < 7) {
          sweeper.cap(out, a, side, near, -1, () => c(3));
          sweeper.cap(out, b, side, far, 1, () => c(3));
        }
      }
      s += length;
    }
  }
}

// -------------------------------------------------------------------------------------------------- fence

/** The surface set `fence` holds 24 strips of split bamboo in its lower part and 4 of weathered round timber above; the grain runs along u. */
const FENCE = { tile: 2, strips: 24, strip: 1 / 32, logs: 4, log: 1 / 16, timber: 0.75 };
const KERB: Profile = [[0, -0.14], [0.02, 0.15], [0.27, 0.16], [0.31, -0.3]];
const BAY = 2;
/** Metres from pale to pale, and a factor on their width that keeps the fence equally dense. */
const PALES: Record<Detail, readonly [pitch: number, wider: number]> = { full: [0.142, 1], plain: [0.26, 1.7], far: [0.5, 3.2] };

/** Split bamboo nailed to two rails between timber posts, on a low kerb of field stones. */
export function fence(kerb: MeshBuilder, wood: MeshBuilder, o: LowBarrier): void {
  const { sweeper, side } = o;
  const [pitch, wider] = PALES[o.detail];
  const flip = side < 0;
  const tone = (v: number): Paint => [v, v, v * 0.99, 0];
  for (const run of runs(sweeper.path, side, 'fence', o.from, o.to)) {
    const list = within(o.stations, run.from, run.to);
    if (list.length) {
      sweeper.sweep(kerb, list, side, () => KERB, (_s, k) => tone([0.55, 0.95, 0.9, 0.6][k]), SLANT);
      if (list[0] === run.from) sweeper.cap(kerb, run.from, side, KERB, -1, () => tone(0.8));
      if (list[list.length - 1] === run.to) sweeper.cap(kerb, run.to, side, KERB, 1, () => tone(0.8));
    }
    const count = Math.max(1, Math.round((run.to - run.from) / BAY));
    const bay = (run.to - run.from) / count;
    for (let i = 0; i <= count; i++) {
      const s0 = Math.min(run.to, run.from + i * bay);
      if (s0 < o.from || s0 >= o.to) continue;
      const h = (n: number): number => hash1(i * 19.3 + run.seed + n * 2.7);
      const near = { ...sweeper.edge(s0, side) };
      post(wood, near, h, flip, i === 0 ? 0.06 : i === count ? -0.06 : 0);
      if (i === count) continue;
      const far = { ...sweeper.edge(s0 + bay, side) };
      /** Point `t` of the way along the bay, `out0` metres behind the barrier line. */
      const at = (t: number, out0: number, y: number): [number, number, number] => [
        near.x + (far.x - near.x) * t + near.ox * out0, near.y + (far.y - near.y) * t + y, near.z + (far.z - near.z) * t + near.oz * out0,
      ];
      /** One flat piece; the grain runs from the first to the second point. */
      const strip = (points: [number, number, number][], normals: [number, number, number][], u0: number, u1: number, v0: number, v1: number, shade: Rgb, turned = false): void => {
        const ids = points.map((p, k) =>
          wood.vertex(p[0], p[1], p[2], normals[k][0], normals[k][1], normals[k][2], k === 0 || k === 3 ? u0 : u1, k < 2 ? v0 : v1, shade[0], shade[1], shade[2], 1));
        wood.face(ids[0], ids[1], ids[2], ids[3], flip !== turned);
      };
      const out0 = (n: number, up: number): [number, number, number] => [near.ox * n, up, near.oz * n];
      // Two rails of split bamboo on the road side, their round backs outwards.
      for (const [r, y] of [[0, 0.4], [1, 0.86]] as const) {
        const cane = Math.floor(h(30 + r) * FENCE.strips);
        const v0 = cane * FENCE.strip + 0.004;
        const v1 = (cane + 1) * FENCE.strip - 0.004;
        const vm = (v0 + v1) / 2;
        const y0 = y + 0.04 * (h(40 + r) - 0.5);
        const y1 = y + 0.04 * (h(50 + r) - 0.5);
        const u = h(60 + r);
        const w = 0.034;
        const c = 0.85 + 0.2 * h(70 + r);
        const shade: Rgb = [c, c, c];
        const low = out0(-0.6, -0.8);
        const mid = out0(-1, 0);
        const high = out0(-0.6, 0.8);
        if (o.detail === 'far') {
          strip([at(0, 0.06, y0 - w), at(1, 0.06, y1 - w), at(1, 0.06, y1 + w), at(0, 0.06, y0 + w)], [mid, mid, mid, mid], u, u + bay / FENCE.tile, v0, v1, shade, true);
          continue;
        }
        strip([at(-0.03, 0.082, y0 - w), at(1.03, 0.082, y1 - w), at(1.03, 0.052, y1), at(-0.03, 0.052, y0)], [low, low, mid, mid], u, u + bay / FENCE.tile, v0, vm, shade, true);
        strip([at(-0.03, 0.052, y0), at(1.03, 0.052, y1), at(1.03, 0.082, y1 + w), at(-0.03, 0.082, y0 + w)], [mid, mid, high, high], u, u + bay / FENCE.tile, vm, v1, shade, true);
      }
      const pales = Math.max(3, Math.round(bay / pitch));
      for (let k = 0; k < pales; k++) {
        const g = (n: number): number => hash1(i * 31.1 + k * 5.7 + run.seed + n * 1.9);
        if (g(9) > 0.985) continue;
        const width = (0.066 + 0.036 * g(1)) * wider * 0.5 / bay;
        const middle = (k + 0.5 + (g(2) - 0.5) * 0.35) / pales;
        const tilt = ((g(3) - 0.5) * 0.09) / bay;
        const top = 1.02 + 0.13 * (g(4) - 0.3) + (g(8) > 0.9 ? -0.12 : 0);
        const foot = 0.15 + 0.03 * g(5);
        const depth = 0.092 + 0.014 * g(6);
        const cane = Math.floor(g(7) * FENCE.strips);
        const v0 = cane * FENCE.strip + 0.003;
        const v1 = (cane + 1) * FENCE.strip - 0.003;
        const u = g(10);
        const c = 0.72 + 0.42 * g(11);
        const shade: Rgb = [c, c * (0.97 + 0.05 * g(12)), c * (0.92 + 0.12 * g(13))];
        // Rounded across: the two edges look away from each other.
        const l: [number, number, number] = [-near.ox - near.fx * 0.5, 0.05, -near.oz - near.fz * 0.5];
        const r: [number, number, number] = [-near.ox + near.fx * 0.5, 0.05, -near.oz + near.fz * 0.5];
        strip(
          [at(middle - width, depth, foot), at(middle - width + tilt, depth, top), at(middle + width + tilt, depth, top - 0.01), at(middle + width, depth, foot)],
          [l, l, r, r], u, u + (top - foot) / FENCE.tile, v0, v1, shade,
        );
      }
    }
  }
}

/** A round post, four-sided in the mesh. */
function post(out: MeshBuilder, f: { x: number; y: number; z: number; ox: number; oz: number; fx: number; fz: number }, h: (n: number) => number, flip: boolean, shift: number): void {
  const radius = 0.05 + 0.014 * h(1);
  const top = 1.12 + 0.12 * h(2);
  const lean = [(h(3) - 0.5) * 0.07, (h(4) - 0.5) * 0.09];
  const turn = 0.4 + h(5) * 0.7;
  const log = FENCE.timber + Math.floor(h(6) * FENCE.logs) * FENCE.log;
  const u = h(7);
  const c = 0.8 + 0.35 * h(8);
  const corner = (k: number, y: number): [number, number, number, number, number, number] => {
    const a = turn + (k * Math.PI) / 2;
    const l = Math.cos(a) * radius + shift + lean[0] * y;
    // In line with the pales, and never in front of the barrier line.
    const o = 0.125 + Math.sin(a) * radius + lean[1] * y * 0.5;
    return [f.x + f.fx * l + f.ox * o, f.y + y, f.z + f.fz * l + f.oz * o, f.fx * Math.cos(a) + f.ox * Math.sin(a), 0, f.fz * Math.cos(a) + f.oz * Math.sin(a)];
  };
  const ring: number[][] = [];
  for (const y of [0.05, top]) {
    ring.push([0, 1, 2, 3, 4].map((k) => {
      const [x, py, z, nx, ny, nz] = corner(k, y);
      const s = y < 0.1 ? c * 0.7 : c;
      return out.vertex(x, py, z, nx, ny, nz, u + y / FENCE.tile, log + ((k + 0.5) / 5) * FENCE.log, s, s, s, 1);
    }));
  }
  for (let k = 0; k < 4; k++) out.face(ring[0][k], ring[0][k + 1], ring[1][k + 1], ring[1][k], !flip);
  const cut = [0, 1, 2, 3].map((k) => {
    const [x, y, z] = corner(k, top);
    return out.vertex(x, y, z, 0, 1, 0, u + k * 0.01, log + 0.03, c * 1.1, c * 1.05, c * 0.95, 1);
  });
  out.face(cut[0], cut[1], cut[2], cut[3], !flip);
}
