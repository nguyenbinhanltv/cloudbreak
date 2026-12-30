import { Vector3 } from 'three';
import type { Side } from '../../tracks/types';
import type {
  FieldOptions, FloraKit, FloraPlan, KeepClear, PlantKind, Random, Rgb, RoadPoint, ScrubOptions, Site, SlopeOptions, Stance, VergeOptions, WallOptions,
} from '../plans/flora';
import type { RoadPath } from '../RoadPath';
import { valueNoise } from '../road/noise';
import type { TerrainMasks, TerrainQuery } from '../types';
import { LOWEST, lineDistance, nearPiece, piecesOf, RoadField, SECTORS, SLICE, SLICES, type Piece, type PlantShape } from './foliageField';

/**
 * The tools with which a track composes its plants (`FloraKit` in plans/flora.ts), and the table they fill.
 *
 * Trees come from a jittered grid over the slopes, thinned and mixed by the land's masks and by the plan of the track.
 * Everything within a few metres of the road is planted along it in beds of one leading kind each, the way real verges
 * grow, instead of being scattered. The tools keep the road, the views and whatever is built free of plants, and the result
 * is always the same.
 */

/** Nothing may come below this height above the road between the barriers. */
export const CLEARANCE = 5.6;
/** Plants up to this distance from the road are planted along it. */
const VERGE = 14;
const FIELDS = 18;
export const enum F { X, Y, Z, Scale, Yaw, Stretch, Sun, Sky, R, G, B, Phase, SlopeX, SlopeZ, LeanX, LeanZ, Off, Ground }

/** -1 left, 1 right of the road. */
type Sign = -1 | 1;
const signOf = (side: Side): Sign => (side === 'left' ? -1 : 1);
const sideOf = (sign: Sign): Side => (sign < 0 ? 'left' : 'right');

export interface PlacementOptions {
  plan: FloraPlan;
  path: RoadPath;
  terrain: TerrainQuery;
  sunDirection: Vector3;
  /** The air carries the shadow of the land: plants need not know it. */
  shaded?: boolean;
  /** Whether y = 0 is water: nothing grows in it or right beside it. */
  water: boolean;
  /** Multiplies the undergrowth; trees near the road always stay. */
  density: number;
  /** How far from the road trees are planted one by one. */
  range: number;
  /** One per kind of the plan. */
  shapes: readonly PlantShape[];
}

/** Plants as rows of FIELDS numbers. */
export class Planting {
  count = 0;
  kinds = new Uint8Array(4096);
  values = new Float32Array(4096 * FIELDS);

  add(kind: number): number {
    if (this.count === this.kinds.length) {
      const kinds = new Uint8Array(this.kinds.length * 2);
      kinds.set(this.kinds);
      this.kinds = kinds;
      const values = new Float32Array(this.values.length * 2);
      values.set(this.values);
      this.values = values;
    }
    this.kinds[this.count] = kind;
    return this.count++;
  }

  get(i: number, f: F): number {
    return this.values[i * FIELDS + f];
  }
}

export function createRandom(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const WHITE: Rgb = [1, 1, 1];
/** How far the plants of each habit follow the slope: on the verge, and in the scrub and woods. */
const ON_VERGE: Record<PlantKind['habit'], number> = { tree: 0, stem: 0, reed: 0.5, clump: 0.85, turf: 0.85, creeper: 0.85, mound: 0.85, hanging: 0.85 };
const ON_SLOPE: Record<PlantKind['habit'], number> = { tree: 0, stem: 0, reed: 0.4, clump: 0.8, turf: 0.8, creeper: 0.8, mound: 0.8, hanging: 0.8 };

interface View { x: number; y: number; z: number; sin: number; cos: number; side: Sign; tan: number }
/** A free line from (x, y, z) along dx, dz. `even`: the same width all along, instead of a cone. */
interface Ray { x: number; y: number; z: number; dx: number; dz: number; length: number; rise: number; r: number; even: boolean }
type Shape<S extends KeepClear['shape']> = Extract<KeepClear, { shape: S }>;

export class Placement implements FloraKit {
  readonly plants = new Planting();
  readonly nearest: RoadField;
  readonly path: RoadPath;
  readonly terrain: TerrainQuery;
  readonly sun: Vector3;
  readonly density: number;
  private readonly plan: FloraPlan;
  private readonly n: number;
  private readonly number = new Map<string, number>();
  private readonly tint: (Rgb | null)[];
  private readonly wallHeights: [Float32Array, Float32Array];
  private readonly openness: [Float32Array, Float32Array];
  private readonly views: View[] = [];
  private readonly sights: Ray[] = [];
  private readonly boxes: { x: number; z: number; halfX: number; halfZ: number; cos: number; sin: number }[] = [];
  private readonly discs: Shape<'disc'>[] = [];
  private readonly paths: (Piece & { half: number })[] = [];
  private readonly outlines: Shape<'where'>[] = [];
  private readonly spans: (Piece & { trees: number; half: number; y: number })[] = [];
  private readonly strips: { side: Sign; from: number; to: number; near: number; far: number }[] = [];
  private readonly signs: { side: Sign; from: number; to: number; step: number }[] = [];
  private readonly occupied = new Map<number, number[]>();
  private readonly sunGrid = new Map<number, number>();
  private readonly masks: TerrainMasks = { forest: 0, rock: 0, sand: 0, flow: 0 };
  private readonly normal = new Vector3();
  private readonly p = new Vector3();
  private readonly q = new Vector3();
  private slice = 0;
  private readonly calls = new Map<string, number>();
  private done = 0;
  private report: ((fraction: number) => void) | null = null;

  constructor(private readonly o: PlacementOptions) {
    const { path, plan, sunDirection: sun } = o;
    this.plan = plan;
    this.path = path;
    this.terrain = o.terrain;
    this.sun = sun;
    this.density = o.density;
    plan.plants.forEach((k, i) => this.number.set(k.name, i));
    this.tint = plan.plants.map((k) => {
      const own = plan.tints?.[k.name];
      return k.tint && own ? [k.tint[0] * own[0], k.tint[1] * own[1], k.tint[2] * own[2]] : own ?? k.tint ?? null;
    });
    this.nearest = new RoadField(path, o.range + 40);
    const n = (this.n = path.count);
    this.wallHeights = [new Float32Array(n), new Float32Array(n)];
    this.openness = [new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) {
      const s = path.sMin + i;
      this.wallHeights[0][i] = path.wallHeight(s, 'left');
      this.wallHeights[1][i] = path.wallHeight(s, 'right');
    }
    this.openViews();
    for (const g of plan.sights ?? []) {
      for (let s = g.from; s <= g.to; s += 14) {
        path.toWorld(s, 0, this.p);
        const dx = g.x - this.p.x;
        const dz = g.z - this.p.z;
        const length = Math.hypot(dx, dz);
        this.sights.push({ x: this.p.x, y: this.p.y + 2.3, z: this.p.z, dx: dx / length, dz: dz / length, length, rise: (g.y - this.p.y - 2.3) / length, r: g.radius, even: false });
      }
    }
    // Rays of the sun that must find their way to the middle of the road.
    const flat = Math.hypot(sun.x, sun.z);
    for (const { side, from, to } of plan.sunGaps ?? []) {
      for (let s = from; s <= to; s += 4) {
        const a = path.lookup(path.heading, s);
        if ((sun.x * Math.cos(a) - sun.z * Math.sin(a)) * signOf(side) <= 0) continue;
        path.toWorld(s, 0, this.p);
        this.sights.push({ x: this.p.x, y: this.p.y + 0.6, z: this.p.z, dx: sun.x / flat, dz: sun.z / flat, length: 62, rise: Math.max(0.2, sun.y / flat), r: 1.6, even: true });
      }
    }
    for (const c of (typeof plan.keepClear === 'function' ? plan.keepClear(path) : plan.keepClear) ?? []) this.reserve(c);
  }

  private openViews(): void {
    const { path } = this;
    for (const w of this.plan.views ?? path.def.views ?? []) {
      const side = signOf(w.side);
      const list = this.openness[side < 0 ? 0 : 1];
      // Groups of trees stand in a view that is not wholly open, about 40 m apart.
      const groups = w.open !== undefined && w.open < 1 ? Math.sin(Math.PI * (0.5 - w.open)) : null;
      for (let i = 0; i < this.n; i++) {
        const s = path.sMin + i;
        let v = smooth(w.from - 6, w.from + 6, s) * (1 - smooth(w.to - 6, w.to + 6, s));
        if (groups !== null) v *= smooth(groups - 0.25, groups + 0.2, Math.sin((s - w.from) * 0.157 + 0.6));
        list[i] = Math.max(list[i], v);
      }
      for (let s = w.from; s <= w.to; s += 12) {
        if (groups !== null && this.read(list, s) < 0.6) continue;
        path.toWorld(s, 0, this.p);
        const a = path.lookup(path.heading, s);
        this.views.push({ x: this.p.x, y: this.p.y + 2.3, z: this.p.z, sin: Math.sin(a), cos: Math.cos(a), side, tan: Math.tan((w.drop * Math.PI) / 180) });
      }
    }
  }

  private reserve(c: KeepClear): void {
    if (c.shape === 'box') {
      const a = ((c.yaw ?? 0) * Math.PI) / 180;
      this.boxes.push({ x: c.x, z: c.z, halfX: c.halfX, halfZ: c.halfZ, cos: Math.cos(a), sin: Math.sin(a) });
    } else if (c.shape === 'disc') this.discs.push(c);
    else if (c.shape === 'path') this.paths.push(...piecesOf(c.points).map((p) => ({ ...p, half: c.half })));
    else if (c.shape === 'where') this.outlines.push(c);
    else if (c.shape === 'span') this.spans.push(...piecesOf(c.points).map((p) => ({ ...p, trees: c.trees, half: c.half, y: c.y })));
    else if (c.shape === 'verge') this.strips.push({ side: signOf(c.side), from: c.from, to: c.to, near: c.near ?? -Infinity, far: c.far });
    else this.signs.push({ side: signOf(c.side), from: c.from, to: c.to ?? c.from, step: c.step ?? 1 });
  }

  /** Lets the track plant everything. */
  async run(report?: (fraction: number) => void): Promise<Planting> {
    this.slice = performance.now();
    this.report = report ?? null;
    await this.plan.compose(this);
    report?.(1);
    return this.plants;
  }

  // ---------------------------------------------------------------- numbers

  random(seed: number): Random {
    return createRandom(seed);
  }

  noise(x: number, y: number): number {
    return valueNoise(x, y);
  }

  smooth(a: number, b: number, v: number): number {
    return smooth(a, b, v);
  }

  profile(f: (s: number) => number): (s: number) => number {
    const list = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) list[i] = f(this.path.sMin + i);
    return (s) => this.read(list, s);
  }

  private read(list: Float32Array, s: number): number {
    return list[Math.min(this.n - 1, Math.max(0, Math.round(s - this.path.sMin)))];
  }

  private kind(name: string): number {
    const kind = this.number.get(name);
    if (kind === undefined) throw new Error(`"${name}" is not among the plants of this track`);
    return kind;
  }

  /** Gives the page a frame when a lot of work has been done. */
  private async breathe(): Promise<void> {
    if (performance.now() - this.slice < 14) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
    this.slice = performance.now();
  }

  /** Moves the seeds of a tool that is used a second time, so that it does not plant on the same spots again. */
  private again(tool: string): number {
    const times = this.calls.get(tool) ?? 0;
    this.calls.set(tool, times + 1);
    return times * 50021;
  }

  /** Progress of one layer. Nobody knows how many follow, so each takes half of what is left. */
  private layer(): (fraction: number) => void {
    const from = this.done;
    const share = (1 - from) / 2;
    this.done = from + share;
    return (f) => this.report?.(from + share * f);
  }

  // ---------------------------------------------------------------- the road

  /** Mean curvature over 50 m, positive where the road bends towards the mountain. */
  private bend(s: number): number {
    const { path, n } = this;
    const i = Math.min(n - 1, Math.max(0, Math.round(s - path.sMin)));
    let k = 0;
    for (let j = -24; j <= 24; j += 4) k += path.curvature[Math.min(n - 1, Math.max(0, i + j))];
    return (path.zoneAt(s).uphill === 'right' ? -k : k) / 13;
  }

  hollow(s: number): number {
    return smooth(0.0012, 0.0062, -this.bend(s));
  }

  spur(s: number): number {
    return smooth(0.0016, 0.0062, this.bend(s));
  }

  at(s: number, side: Side): RoadPoint {
    const { path } = this;
    const sign = signOf(side);
    return { s, side, open: this.openAt(s, sign), wall: this.wallAt(s, sign), canopy: path.lookup(path.canopy, s), wetness: path.lookup(path.wetness, s) };
  }

  start(s: number, side: Side): number {
    return this.startAt(s, signOf(side));
  }

  road(x: number, z: number): { readonly s: number; readonly d: number; readonly dist: number } {
    return this.nearest.find(x, z);
  }

  private edge(s: number, side: Sign): number {
    const { path } = this;
    return path.lookup(side < 0 ? path.halfLeft : path.halfRight, s) + path.def.shoulder;
  }

  private openAt(s: number, side: Sign): number {
    return this.read(this.openness[side < 0 ? 0 : 1], s);
  }

  private wallAt(s: number, side: Sign): number {
    return this.read(this.wallHeights[side < 0 ? 0 : 1], s);
  }

  /** Metres from the barrier face to the start of the open ground: behind the parapet, or behind the coping of the wall. */
  private startAt(s: number, side: Sign): number {
    const wall = this.wallAt(s, side);
    if (wall <= 0.4) return 0.42;
    return this.path.barrierAt(s, sideOf(side)) === 'rockcut' ? wall * 0.16 + 1.1 : wall * 0.1 + 0.56;
  }

  /** Height of the ground beside the road, the way RoadGenerator builds its strip. Leaves the place in `this.p`. */
  private ground(s: number, side: Sign, off: number): number {
    const { path, terrain } = this;
    const e = this.edge(s, side);
    path.toWorld(s, side * e, this.q);
    const edgeY = this.q.y;
    const wall = this.wallAt(s, side);
    const isWall = wall > 0.4;
    const start = isWall ? (path.barrierAt(s, sideOf(side)) === 'rockcut' ? wall * 0.16 + 0.9 : wall * 0.1 + 0.3) : 0.3;
    const base = edgeY + (isWall ? wall - 0.02 : -0.05);
    path.toWorld(s, side * (e + off), this.p);
    const r = Math.max(0, off - start);
    const land = terrain.heightAt(this.p.x, this.p.z);
    const t = Math.min(1, r / 4.6);
    const near = base + (isWall ? 0.3 : -0.03) * r;
    this.p.y = r > 5 ? land : near + (land - near) * t * t * (3 - 2 * t);
    return this.p.y;
  }

  // ---------------------------------------------------------------- what is free

  /** How much of a plant would stand over the road below the clearance, in metres past the barrier face. */
  private intrusion(kind: number, y: number, scale: number, stretch: number, yaw: number, lean: number, towards: number, limit: number): number {
    const { reach } = this.o.shapes[kind];
    let worst = 0;
    for (let k = 0; k < SLICES; k++) {
      const h = (LOWEST + k * SLICE) * scale * stretch;
      if (y + h > limit) break;
      if (h < -0.7) continue;
      const shift = lean * h;
      for (let a = 0; a < SECTORS; a++) {
        const r = reach[k * SECTORS + a];
        if (r <= 0) continue;
        const delta = Math.abs(((((a + 0.5) / SECTORS) * Math.PI * 2 + yaw - towards + Math.PI * 9) % (Math.PI * 2)) - Math.PI);
        const c = Math.cos(Math.max(0, delta - Math.PI / SECTORS));
        worst = Math.max(worst, r * scale * Math.max(0, c) + shift);
      }
    }
    return worst;
  }

  room(x: number, y: number, z: number, radius: number): number {
    let free = 99;
    for (const v of this.views) {
      const dx = x - v.x;
      const dz = z - v.z;
      const q = dx * dx + dz * dz;
      if (q > 170 * 170) continue;
      const ahead = -dx * v.sin - dz * v.cos;
      const right = (dx * v.cos - dz * v.sin) * v.side;
      if (ahead < -30 || right < 3 - 0.06 * Math.max(0, ahead)) continue;
      const dist = Math.sqrt(q);
      const over = v.y - 0.35 - Math.max(0, dist - 8) * v.tan - y;
      // Where the land itself stands in the view, low growth on it takes nothing away. Elsewhere shrubs may rise a little
      // above the line, but never to the horizon.
      const low = 1.2 + dist * 0.017;
      free = Math.min(free, over < -1 ? low : Math.max(over, Math.min(low, Math.max(0, dist - 10) * v.tan * 0.7)));
    }
    for (const g of this.sights) {
      const dx = x - g.x;
      const dz = z - g.z;
      const along = dx * g.dx + dz * g.dz;
      if (along < 4 || along > g.length + 6) continue;
      const across = Math.abs(dx * g.dz - dz * g.dx);
      if (across > radius + g.r * (g.even ? 1 : Math.min(1, along / g.length))) continue;
      const over = g.y + g.rise * along - y - 0.5;
      free = Math.min(free, over < -1 && !g.even ? 1.2 + along * 0.012 : over);
    }
    return free;
  }

  clear(x: number, z: number, margin: number): boolean {
    // Large places first: where fields cover half the land this answers most questions.
    if (this.outlines.some((c) => c.covers(x, z, margin))) return false;
    for (const b of this.boxes) {
      const dx = x - b.x;
      const dz = z - b.z;
      if (Math.abs(dx * b.cos - dz * b.sin) < b.halfX + margin && Math.abs(dx * b.sin + dz * b.cos) < b.halfZ + margin) return false;
    }
    for (const d of this.discs) if (Math.hypot(x - d.x, z - d.z) < d.radius + margin) return false;
    for (const p of this.paths) if (nearPiece(p, x, z, p.half + margin * 0.6) && lineDistance(p.points, x, z) < p.half + margin * 0.6) return false;
    return true;
  }

  /** Lay-bys and forecourts beside the road. */
  private paved(s: number, side: Sign, off: number): boolean {
    return this.strips.some((c) => c.side === side && s > c.from && s < c.to && off > c.near && off < c.far);
  }

  /** Room under bridges and lines, or -1 where no tree may stand at all. */
  private below(x: number, y: number, z: number): number {
    let free = 99;
    for (const c of this.spans) {
      if (!nearPiece(c, x, z, Math.max(c.trees, c.half))) continue;
      const away = lineDistance(c.points, x, z);
      if (away < c.trees) return -1;
      if (away < c.half) free = Math.min(free, Math.max(0, c.y - y));
    }
    return free;
  }

  /** Whether a plant would stand in front of a sign or curve board for the arriving driver. */
  private coversSign(s: number, side: Sign, off: number): boolean {
    if (off > 2.4) return false;
    for (const { side: q, from, to, step } of this.signs) {
      if (q !== side || s < from - 4 || s > to + 2) continue;
      const n = Math.round((to - from) / step);
      const gap = n > 0 ? (to - from) / n : 1;
      const at = from + Math.min(n, Math.max(0, Math.ceil((s - from - 0.8) / gap))) * gap;
      if (s > at - 3 && s < at + 0.8) return true;
    }
    return false;
  }

  /** Share of the direct sun that hills leave for a place, from a coarse grid. */
  private sunAt(x: number, z: number): number {
    const c = 20;
    const i = Math.floor(x / c);
    const k = Math.floor(z / c);
    const fx = x / c - i;
    const fz = z / c - k;
    const corner = (a: number, b: number): number => {
      const key = (a + 4000) * 8192 + b + 4000;
      let v = this.sunGrid.get(key);
      if (v === undefined) {
        const { terrain, sun } = this;
        const px = a * c;
        const pz = b * c;
        const y = terrain.heightAt(px, pz) + 9;
        v = 1;
        for (let t = 26; t < 1500 && v > 0; t *= 1.28) v = Math.min(v, 0.5 + (y + sun.y * t - terrain.heightAt(px + sun.x * t, pz + sun.z * t)) / (6 + t * 0.045));
        v = clamp01(v);
        this.sunGrid.set(key, v);
      }
      return v;
    };
    return (corner(i, k) * (1 - fx) + corner(i + 1, k) * fx) * (1 - fz) + (corner(i, k + 1) * (1 - fx) + corner(i + 1, k + 1) * fx) * fz;
  }

  taken(x: number, z: number, gap: number): boolean {
    const i = Math.floor(x / 6);
    const k = Math.floor(z / 6);
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = k - 1; b <= k + 1; b++) {
        const list = this.occupied.get((a + 4000) * 8192 + b + 4000);
        if (!list) continue;
        for (let q = 0; q < list.length; q += 2) if ((list[q] - x) ** 2 + (list[q + 1] - z) ** 2 < gap * gap) return true;
      }
    }
    return false;
  }

  take(x: number, z: number): void {
    const key = (Math.floor(x / 6) + 4000) * 8192 + Math.floor(z / 6) + 4000;
    const list = this.occupied.get(key);
    if (list) list.push(x, z);
    else this.occupied.set(key, [x, z]);
  }

  // ---------------------------------------------------------------- single plants

  top(name: string): number {
    return this.o.shapes[this.kind(name)].top;
  }

  hue(random: Random, rare = 1): Rgb {
    let r = random();
    for (const { share, colour, rare: odd } of this.plan.hues ?? []) {
      const w = odd ? share * rare : share;
      if (r < w) return colour;
      r -= w;
    }
    return WHITE;
  }

  put(name: string, x: number, y: number, z: number, scale: number, yaw: number, random: Random, stance: Stance = {}): void {
    this.set(this.kind(name), x, y, z, scale, yaw, random, stance);
  }

  private set(kind: number, x: number, y: number, z: number, scale: number, yaw: number, random: Random, o: Stance): void {
    const id = this.plants.add(kind);
    const v = this.plants.values;
    const at = id * FIELDS;
    const base = this.tint[kind];
    const light = Math.exp((random() + random() - 1) * (o.vary ?? 0.24));
    const warm = (random() - 0.5) * 0.16;
    const hue = o.colour ?? WHITE;
    v[at + F.X] = x;
    v[at + F.Y] = y;
    v[at + F.Z] = z;
    v[at + F.Scale] = scale;
    v[at + F.Yaw] = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    v[at + F.Stretch] = o.stretch ?? 0.92 + random() * 0.18;
    v[at + F.Sun] = this.o.shaded ? 1 : this.sunAt(x, z);
    v[at + F.Sky] = o.sky ?? 1;
    v[at + F.R] = hue[0] * light * (1 + warm) * (base?.[0] ?? 1);
    v[at + F.G] = hue[1] * light * (1 + warm * 0.3) * (base?.[1] ?? 1);
    v[at + F.B] = hue[2] * light * (1 - warm) * (base?.[2] ?? 1);
    v[at + F.Phase] = random();
    v[at + F.SlopeX] = o.slopeX ?? 0;
    v[at + F.SlopeZ] = o.slopeZ ?? 0;
    v[at + F.LeanX] = o.leanX ?? 0;
    v[at + F.LeanZ] = o.leanZ ?? 0;
    v[at + F.Off] = o.off ?? 0;
    v[at + F.Ground] = o.ground ?? 0;
  }

  /** Whether a plant of the slopes reaches over the barrier of the road it stands beside. */
  private overRoad(kind: number, y: number, size: number, yaw: number, s: number, side: Sign, off: number): boolean {
    const { path } = this;
    const a = path.lookup(path.heading, s);
    const limit = path.y[Math.round(s - path.sMin)] + CLEARANCE + 0.6;
    return this.intrusion(kind, y, size, 1.1, yaw, 0, Math.atan2(-side * Math.cos(a), side * Math.sin(a)), limit) > off;
  }

  plant(name: string, x: number, z: number, scale: number, random: Random, o: { gap?: number } & Stance = {}): boolean {
    const kind = this.kind(name);
    const info = this.plan.plants[kind];
    const holds = info.habit === 'tree' || info.habit === 'mound' || info.habit === 'stem';
    const y = this.terrain.heightAt(x, z);
    if (this.o.water && y < 1.4) return false;
    const { s, d, dist } = this.nearest.find(x, z);
    const side: Sign = d < 0 ? -1 : 1;
    const beside = Math.abs(Math.abs(d) - dist) < 1.5;
    const off = beside ? Math.abs(d) - this.edge(s, side) : dist;
    if (off < (beside ? this.startAt(s, side) : 16) || (beside && this.paved(s, side, off))) return false;
    if (!this.clear(x, z, info.height > 1 ? 1.5 : 0) || (holds && this.taken(x, z, o.gap ?? info.room * scale * 0.6))) return false;
    const under = info.habit === 'tree' ? this.below(x, y, z) : 99;
    const { top } = this.o.shapes[kind];
    const size = Math.min(scale, Math.min(under, this.room(x, y, z, info.room * scale * 0.7)) / top);
    if (size < scale * 0.55) return false;
    const yaw = random() * Math.PI * 2;
    if (beside && off < 12 && this.overRoad(kind, y, size, yaw, s, side, off)) return false;
    if (holds) this.take(x, z);
    const n = this.terrain.normalAt(x, z, this.normal);
    const hold = ON_SLOPE[info.habit];
    this.set(kind, x, y - 0.08 * size, z, size, yaw, random, { off: Math.max(0, dist - 8), slopeX: (-n.x / n.y) * hold, slopeZ: (-n.z / n.y) * hold, colour: holds ? this.hue(random) : undefined, ...o });
    return true;
  }

  tree(name: string, s: number, where: Side, off: number, scale: number, random: Random, o: { turn?: number; lean?: number; gap?: number } = {}): boolean {
    const { path } = this;
    const side = signOf(where);
    const kind = this.kind(name);
    if (this.paved(s, side, off)) return false;
    const y = this.ground(s, side, off);
    const { x, z } = this.p;
    const f = this.nearest.find(x, z);
    if (Math.abs(f.s - s) > 9 || !this.clear(x, z, 3) || this.taken(x, z, o.gap ?? 2.6)) return false;
    const a = path.lookup(path.heading, s);
    // Towards the road in world x, z.
    const tx = -side * Math.cos(a);
    const tz = side * Math.sin(a);
    const yaw = Math.atan2(-tz, tx) + (o.turn ?? (random() - 0.5) * 0.7);
    const lean = o.lean ?? 0;
    let size = scale;
    const limit = path.y[Math.round(s - path.sMin)] + CLEARANCE + 0.6;
    const towards = Math.atan2(tx, tz);
    for (let i = 0; ; i++) {
      const height = this.o.shapes[kind].top * size;
      const free = this.room(x, y, z, this.plan.plants[kind].room * size * 0.7);
      if (height <= free && this.intrusion(kind, y, size, 1.02, yaw, lean, towards, limit) <= off - 0.05) break;
      size *= 0.92;
      if (i > 3) return false;
    }
    this.take(x, z);
    this.set(kind, x, y - 0.1, z, size, yaw, random, { colour: this.hue(random, 0.35), leanX: tx * lean, leanZ: tz * lean, off, sky: 0.45, stretch: 0.96 + random() * 0.06 });
    return true;
  }

  low(name: string, s: number, where: Side, off: number, scale: number, random: Random): void {
    const { path } = this;
    const side = signOf(where);
    const kind = this.kind(name);
    const info = this.plan.plants[kind];
    const { habit } = info;
    const isTree = habit === 'tree';
    if (this.paved(s, side, off)) return;
    const y = this.ground(s, side, off);
    const { x, z } = this.p;
    if ((this.o.water && y < 1.5) || !this.clear(x, z, info.height > 1 ? 1.5 : 0)) return;
    const f = this.nearest.find(x, z);
    if (Math.abs(f.s - s) > 5) return;
    const masks = this.terrain.masksAt(x, z, this.masks);
    if (off > 5 && (random() > 1.2 - masks.rock || masks.rock > 0.55)) return;
    // Slope of the visible ground, along and across the road.
    const outer = this.ground(s, side, off + 0.5);
    const inner = this.ground(s, side, Math.max(0.45, off - 0.4));
    const across = Math.max(-1.1, Math.min(1.1, (outer - inner) / (off + 0.5 - Math.max(0.45, off - 0.4))));
    if (habit === 'creeper' && Math.abs(across) > 0.9) return;
    const along = path.lookup(path.grade, s);
    const a = path.lookup(path.heading, s);
    const tx = -side * Math.cos(a);
    const tz = side * Math.sin(a);
    const ox = -tx;
    const oz = -tz;
    let slopeX = -Math.sin(a) * along + ox * across;
    let slopeZ = -Math.cos(a) * along + oz * across;
    const hold = ON_VERGE[habit];
    slopeX *= hold;
    slopeZ *= hold;
    const yaw = random() * Math.PI * 2;
    const towards = Math.atan2(tx, tz);
    let size = scale;
    const lean = habit === 'reed' ? 0.12 * random() : 0;
    const sign = this.coversSign(s, side, off);
    const roadY = path.y[Math.round(s - path.sMin)];
    const height = this.o.shapes[kind].top;
    const open = this.openAt(s, side);
    let free = open > 0.1 ? Math.min(this.room(x, y, z, info.room * size), roadY + 1.85 - y - Math.max(0, off - 2) * 0.1 * open) : isTree ? this.room(x, y, z, info.room) : 99;
    if (sign) free = Math.min(free, roadY + Math.max(0, this.wallAt(s, side)) + 0.95 - y);
    if (free < 0.35) {
      if (off > 2.4 || habit === 'turf' || habit === 'creeper') return;
      free = 0.35;
    }
    size = Math.min(size, free / height);
    if (size < scale * 0.42 || size < 0.3) return;
    for (let i = 0; ; i++) {
      const over = this.intrusion(kind, y, size, 1.1, yaw, lean, towards, roadY + CLEARANCE) - (off - 0.02);
      // Leaves may lean over the coping, not past the barrier face.
      if (over <= 0) break;
      size *= 0.84;
      if (i > 4 || size < 0.3) return;
    }
    const canopy = path.lookup(path.canopy, s) * (1 - open);
    if (isTree) this.take(x, z);
    this.set(kind, x, y - 0.04, z, size, yaw, random, {
      slopeX, slopeZ, off, sky: 1 - 0.5 * Math.max(canopy, 0.55 * masks.forest * smooth(3, 8, off)), colour: isTree ? this.hue(random, 0) : undefined,
      leanX: tx * lean, leanZ: tz * lean,
    });
  }

  // ---------------------------------------------------------------- whole layers

  async walk(seed: number, stop: (s: number, side: Side, random: Random) => number): Promise<void> {
    const { path } = this;
    const report = this.layer();
    for (const side of [-1, 1] as const) {
      const random = createRandom(side < 0 ? seed : seed + 1);
      for (let s = path.sMin + 3; s < path.sMax - 4;) {
        s += stop(s, sideOf(side), random);
        await this.breathe();
      }
      report(side < 0 ? 0.5 : 1);
    }
  }

  /** A jittered grid that gets coarser with the distance from the road. */
  async slopes(o: SlopeOptions<string>): Promise<void> {
    const { nearest: field } = this;
    const { range } = this.o;
    const again = this.again('slopes');
    const report = this.layer();
    const wide = o.spacing ?? 1;
    const bands: readonly { from: number; to: number; step: number; size: number }[] = [
      { from: 0, to: 120, step: 5, size: 1 }, { from: 120, to: 420, step: 6, size: 1.1 }, { from: 420, to: range, step: 8.6, size: 1.32 },
    ];
    const site: Site = { x: 0, y: 0, z: 0, s: 0, d: 0, dist: 0, up: 1, forest: 0, rock: 0, sand: 0, flow: 0, grow: 1, pick: 0, vary: 0, inside: 1 };
    const cost = [0.45, 0.35, 0.2];
    let done = 0;
    for (const [b, band] of bands.entries()) {
      const step = band.step * wide;
      const i1 = Math.floor((field.w * field.cell) / step);
      const k1 = Math.floor((field.h * field.cell) / step);
      site.grow = band.size;
      for (let k = 0; k < k1; k++) {
        const random = createRandom(90001 + again + b * 7919 + k * 131);
        for (let i = 0; i < i1; i++) {
          const jx = random();
          const jz = random();
          const pick = random();
          site.x = field.x0 + (i + 0.5 + (k & 1) * 0.5 + (jx - 0.5) * 0.86) * step;
          site.z = field.z0 + (k + 0.5 + (jz - 0.5) * 0.86) * step;
          const f = field.find(site.x, site.z);
          if (f.dist < band.from || f.dist >= band.to) continue;
          site.s = f.s;
          site.d = f.d;
          site.dist = f.dist;
          this.slopeTree(o, site, pick, random);
        }
        if ((k & 7) === 0) {
          report(done + (cost[b] * k) / k1);
          await this.breathe();
        }
      }
      done += cost[b];
    }
  }

  private slopeTree(o: SlopeOptions<string>, site: Site, chance: number, random: Random): void {
    const { terrain } = this;
    const { x, z, s, d, dist } = site;
    const { shapes, water } = this.o;
    const side: Sign = d < 0 ? -1 : 1;
    const off = Math.abs(d) - this.edge(s, side);
    // The end of the road is not beside it.
    const beside = Math.abs(Math.abs(d) - dist) < 1.5;
    if (beside && off < this.startAt(s, side) + 3.6) return;
    if (!beside && dist < 16) return;
    if (!this.clear(x, z, 4) || (beside && this.paved(s, side, off - 2))) return;
    let y = terrain.heightAt(x, z);
    if (water && y < 3.5) return;
    if (beside && off < 7) y = this.ground(s, side, off);
    const m = terrain.masksAt(x, z, this.masks);
    const n = terrain.normalAt(x, z, this.normal);
    site.y = y;
    site.up = n.y;
    site.forest = m.forest;
    site.rock = m.rock;
    site.sand = m.sand;
    site.flow = m.flow;
    const woods = m.forest * (1 - m.rock * 0.9) * smooth(0.42, 0.62, n.y);
    if (chance > woods * (o.cover ? o.cover(site) : 0.97)) return;
    if (this.taken(x, z, 2.5)) return;
    const under = this.below(x, y, z);
    if (under < 0) return;
    site.vary = random();
    site.pick = random();
    const plant = o.species(site, random);
    if (!plant) return;
    let kind = this.kind(plant.kind);
    let info = this.plan.plants[kind];
    let { size } = plant;
    const free = Math.min(this.room(x, y, z, plant.radius ?? info.room * size * 0.7), under);
    // Away from the road the crowns close: only their heads show above the slope.
    let sunk = info.habit === 'tree' ? shapes[kind].top * size * (plant.sink ?? 0.17 + 0.25 * random()) * smooth(9, 46, dist) : 0;
    // Below an open view only what stays under the line of sight.
    if (shapes[kind].top * size - sunk > free) {
      sunk = 0;
      const other = o.under?.(site, free);
      if (!other) return;
      kind = this.kind(other);
      info = this.plan.plants[kind];
      size = Math.min(size * 1.1, (free / shapes[kind].top) * (0.86 + 0.14 * random()));
      if (size < 0.45) return;
    }
    const yaw = random() * Math.PI * 2;
    if (beside && off < 12 && this.overRoad(kind, y, size, yaw, s, side, off)) return;
    this.take(x, z);
    const isTree = info.habit === 'tree';
    const hold = info.habit === 'mound' ? 0.75 : ON_SLOPE[info.habit];
    this.set(kind, x, y - 0.15 - sunk, z, size, yaw, random, {
      colour: this.hue(random, isTree ? (dist < 45 ? 0.4 : 1) : 0), off: Math.max(0, dist - 8), vary: 0.32, ground: Math.min(15, sunk),
      slopeX: (-n.x / n.y) * hold, slopeZ: (-n.z / n.y) * hold,
      leanX: plant.leanX, leanZ: plant.leanZ, sky: isTree ? plant.sky ?? 1 - 0.62 * m.forest : 0.85,
    });
  }

  async scrub(o: ScrubOptions<string>): Promise<void> {
    const { terrain, density, nearest: field } = this;
    const { shapes, water } = this.o;
    const again = this.again('scrub');
    const report = this.layer();
    const site: Site = { x: 0, y: 0, z: 0, s: 0, d: 0, dist: 0, up: 1, forest: 0, rock: 0, sand: 0, flow: 0, grow: 1, pick: 0, vary: 0, inside: 0 };
    for (const [b, band] of [{ from: 12, to: 58, step: 2.1, size: 1 }, { from: 58, to: 230, step: 3.1, size: 1.25 }].entries()) {
      const far = b > 0;
      const step = ((o.spacing ?? 1) * band.step) / Math.sqrt(Math.min(1.15, 0.35 + 0.65 * density));
      const i1 = Math.floor((field.w * field.cell) / step);
      const k1 = Math.floor((field.h * field.cell) / step);
      site.grow = band.size;
      for (let k = 0; k < k1; k++) {
        const random = createRandom(310007 + again + b * 4001 + k * 71);
        for (let i = 0; i < i1; i++) {
          const x = field.x0 + (i + random()) * step;
          const z = field.z0 + (k + random()) * step;
          const pick = random();
          const vary = random();
          const f = field.find(x, z);
          const { dist } = f;
          if (dist < band.from || dist >= band.to || this.taken(x, z, far ? 1.3 : 1.7)) continue;
          const side: Sign = f.d < 0 ? -1 : 1;
          const off = dist < 24 ? Math.abs(f.d) - this.edge(f.s, side) : 99;
          if (this.paved(f.s, side, off)) continue;
          const y = terrain.heightAt(x, z);
          if ((water && y < 3) || !this.clear(x, z, 1.6)) continue;
          const m = terrain.masksAt(x, z, this.masks);
          const n = terrain.normalAt(x, z, this.normal);
          // Thickets with ragged edges that follow the gullies, single shrubs in the grass between them.
          const thicket = valueNoise(x * 0.034 + 41, z * 0.034 + 3) * 0.6 + valueNoise(x * 0.11 + 7, z * 0.11 + 53) * 0.4 + m.flow * 0.25 + m.forest * 0.1;
          let inside = far ? smooth(0.46, 0.58, thicket) : smooth(0.4, 0.55, thicket);
          Object.assign(site, { x, y, z, s: f.s, d: f.d, dist, up: n.y, forest: m.forest, rock: m.rock, sand: m.sand, flow: m.flow, pick, vary, inside });
          if (o.closed) inside = site.inside = o.closed(site);
          const ground = (1 - smooth(0.15, 0.55, m.rock)) * (1 - m.sand) * smooth(0.42, 0.66, n.y) * (o.cover ? o.cover(site) : 1);
          if (random() > ground * ((far ? 0.07 : dist < 34 ? 0.62 : 0.2) + (far ? 0.93 : dist < 34 ? 0.38 : 0.8) * inside)) continue;
          let kind = this.kind(o.shrub(site, far));
          let info = this.plan.plants[kind];
          let height = shapes[kind].top;
          let mound = info.habit === 'mound';
          // The middle of a thicket is higher than its rim.
          let size = band.size * (0.5 + 0.38 * vary + 0.42 * inside) * (mound ? 0.85 : 1);
          const free = this.room(x, y, z, info.room * size) - 0.2;
          let stretch: number | undefined;
          if (far && free < 4) {
            // Under a line of sight the thicket is a low, closed mat of very different width.
            if (o.mat) kind = this.kind(o.mat(site));
            info = this.plan.plants[kind];
            height = shapes[kind].top;
            mound = info.habit === 'mound';
            stretch = 0.75 + 0.15 * random();
            size = Math.min(size, (free * (0.62 + 0.38 * vary)) / height / stretch) * (mound ? 1.12 : 1);
          }
          if (free < height * 0.35 || (!far && inside < 0.1 && dist < 45)) {
            // No room for a shrub: a tuft in the meadow.
            if (far || free < -0.4 || n.y < 0.72) continue;
            const tuft = o.tuft?.(site, free);
            if (!tuft) continue;
            kind = this.kind(tuft.kind);
            info = this.plan.plants[kind];
            mound = false;
            size = tuft.size;
          } else size = Math.min(size, free / height);
          // Wide mats must not creep over the barrier.
          if (off < info.room * size * 1.3 + 0.3) continue;
          if (mound) this.take(x, z);
          const hold = ON_SLOPE[info.habit];
          this.set(kind, x, y - 0.08 * size, z, size, random() * 6.28, random, {
            off: dist - 8, vary: 0.34, slopeX: (-n.x / n.y) * hold, slopeZ: (-n.z / n.y) * hold, sky: 1 - 0.3 * m.forest, stretch, colour: far || mound ? this.hue(random, 0) : undefined,
          });
        }
        if ((k & 7) === 0) {
          report((b + k / k1) / 2);
          await this.breathe();
        }
      }
    }
  }

  async verges(o: VergeOptions<string>): Promise<void> {
    const { path } = this;
    const again = this.again('verges');
    const report = this.layer();
    for (const side of [-1, 1] as const) {
      const where = sideOf(side);
      const random = createRandom((side < 0 ? 5101 : 5102) + again);
      for (const [lane, { beds, weights, length: [least, most] }] of o.lanes.entries()) {
        const names = Object.keys(beds);
        let last = '';
        for (let s = path.sMin + 1; s < path.sMax - 2;) {
          const length = least + random() * (most - least);
          const w = weights(this.at(s + length / 2, where));
          let name = '';
          for (let i = 0; i < 4 && (!name || name === last); i++) name = choose(names, w, random);
          last = name;
          if (name) this.bed(beds[name], s, s + length, side, random);
          s += length * (0.88 + random() * 0.1);
          await this.breathe();
        }
        report((side < 0 ? 0 : 0.5) + ((lane + 1) / o.lanes.length) * 0.5);
      }
      if (!o.behind) continue;
      for (let s = path.sMin + 1; s < path.sMax - 2; s += 1.7) {
        const kind = o.behind(this.at(s, where), random);
        if (kind) this.low(kind, s + random(), where, 5.2 + random() * (VERGE - 5.2), 0.75 + random() * 0.6, random);
      }
    }
  }

  private bed(recipe: VergeOptions<string>['lanes'][number]['beds'][string], from: number, to: number, side: Sign, random: Random): void {
    for (const [rank, b] of recipe.entries()) {
      // The leading plants stay on weaker machines, their companions go first.
      const share = Math.min(1.35, this.density) ** (rank === 0 ? 0.6 : 1.2);
      const step = b.every / share;
      for (let s = from + random() * step; s < to; s += step * (0.6 + random() * 0.8)) {
        this.low(b.kind, s, sideOf(side), this.startAt(s, side) + b.o[0] + random() * (b.o[1] - b.o[0]), b.size[0] + random() * (b.size[1] - b.size[0]), random);
      }
    }
  }

  /** Face of the rock cut, the same shape RoadGenerator gives it. */
  private rockFace(s: number, side: Sign, t: number): number {
    const h = Math.max(0.2, this.wallAt(s, side));
    const y = -0.15 + t * (h + 0.15);
    const big = valueNoise(s * 0.11 + side * 31, y * 0.16 + 4);
    const mid = valueNoise(s * 0.43 + 9, y * 0.5 + side * 17);
    const small = valueNoise(s * 1.3 + 3, y * 1.5);
    const ledge = Math.abs(Math.sin((y + big * 2.4) * 1.35)) ** 6 * 0.35;
    return 0.04 + t * h * 0.16 + (big * 1.15 + mid * 0.55 + small * 0.16 + ledge) * Math.min(1, t * 2.2);
  }

  async walls(o: WallOptions<string>): Promise<void> {
    const { path, density } = this;
    const { curtains, ferns, spill, weeds } = o;
    const again = this.again('walls');
    const report = this.layer();
    for (const side of [-1, 1] as const) {
      const name = sideOf(side);
      const random = createRandom((side < 0 ? 6601 : 6602) + again);
      /** Hangs something on the side of the road, far enough back that only low ferns cross the line of the barriers. */
      const hang = (plant: string, s: number, at: number, lift: number, scale: number, turn = 0): void => {
        const kind = this.kind(plant);
        const e = this.edge(s, side);
        const { front } = this.o.shapes[kind];
        let off = at;
        for (let k = 0; k < SLICES; k++) {
          const h = lift + (LOWEST + (k + 1) * SLICE) * scale;
          if (front[k] > 0 && h > 0) off = Math.max(off, front[k] * scale - (h > 0.6 ? 0 : 0.3));
        }
        path.toWorld(s, side * (e + off), this.p);
        const { x, y, z } = this.p;
        const f = this.nearest.find(x, z);
        if (Math.abs(f.s - s) > 5) return;
        const a = path.lookup(path.heading, s);
        const tx = -side * Math.cos(a);
        const tz = side * Math.sin(a);
        const along = path.lookup(path.grade, s);
        const canopy = path.lookup(path.canopy, s);
        this.set(kind, x, y + lift, z, scale, Math.atan2(-tz, tx) + turn, random, {
          slopeX: -Math.sin(a) * along, slopeZ: -Math.cos(a) * along, off: 0, sky: 1 - 0.42 * canopy, stretch: 1,
        });
      };
      for (let s = path.sMin + 2; s < path.sMax - 2; s += 1.6) {
        const wall = this.wallAt(s, side);
        const lush = o.lush ? o.lush(s) : 0;
        const canopy = path.lookup(path.canopy, s);
        const wet = path.lookup(path.wetness, s);
        if (this.paved(s, side, 0)) continue;
        const patch = valueNoise(s * 0.055 + side * 9, 3.7);
        const barrier = path.barrierAt(s, name);
        if (wall < 0.4) {
          // Vines cross the parapet in tongues, not everywhere.
          if (spill && barrier === 'parapet' && (Math.round(s / 1.6) & 1) === 0 && patch > 0.56 - 0.18 * lush - 0.12 * canopy) hang(spill, s + random(), 0.03, 0.8, 0.8 + random() * 0.25);
          continue;
        }
        const cut = barrier === 'rockcut' && wall > 3.4;
        const wanted = 0.3 + 0.35 * lush + 0.25 * canopy + 0.2 * wet;
        // A fringe of overlapping curtains: long tongues here, a mere lip there, bare stone in between.
        if (curtains && wall > 1 && patch > 0.92 - wanted && random() < 0.86) {
          const tongue = valueNoise(s * 0.13 + side * 5, 11.3) * 0.75 + random() * 0.45;
          const drop = Math.min(cut ? 5 : wall + 0.05, wall * (0.2 + 0.85 * tongue * tongue));
          const b = drop < 1.5 || random() < 0.3;
          const scale = Math.min(1.4, Math.max(0.34, drop / (b ? 2 : 3.7)));
          const slip = (random() - 0.5) * 1.5;
          if (cut) hang(curtains[b ? 1 : 0], s + slip, this.rockFace(s + slip, side, 1) - 0.12, wall + 0.02, scale, (random() - 0.5) * 0.12);
          else hang(curtains[b ? 1 : 0], s + slip, wall * 0.1 - 0.02 + random() * 0.03, wall + 0.17, scale);
        }
        if (ferns) {
          // In rows at the foot, singly in the joints.
          if (random() < (0.35 + 0.45 * wet) * Math.min(1, density + 0.2)) hang(ferns, s + random() * 1.5, 0.02, 0.02, 0.55 + random() * 0.35, (random() - 0.5) * 0.5);
          if (random() < 0.34 * density) {
            const t = 0.25 + 0.6 * random();
            const off = cut ? this.rockFace(s, side, t) - 0.03 : 0.1 * wall * t - 0.02;
            hang(ferns, s + random(), off, wall * t, 0.36 + random() * 0.3, (random() - 0.5) * 0.4);
          }
        }
        if (weeds && random() < 0.3 * density) hang(weeds[random() < 0.5 ? 0 : 1], s + random() * 1.5, -0.1 - random() * 0.12, -0.12, 0.34 + random() * 0.22, random() * 6);
      }
      report(side < 0 ? 0.5 : 1);
      await this.breathe();
    }
  }

  async field(o: FieldOptions<string>): Promise<void> {
    const { terrain, density } = this;
    const random = createRandom(o.seed);
    const { outline } = o;
    const middle = outline.reduce((a, [x, z]) => [a[0] + x / outline.length, a[1] + z / outline.length], [0, 0]);
    const n = terrain.normalAt(middle[0], middle[1], this.normal);
    // Along the rows, in world x and z. Level rows run across the way water would take.
    const flat = Math.hypot(n.x, n.z);
    const a = ((o.heading ?? 0) * Math.PI) / 180;
    const [ux, uz] = o.heading === undefined && flat > 0.02 ? [-n.z / flat, n.x / flat] : [-Math.sin(a), -Math.cos(a)];
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of outline) {
      const u = (x - middle[0]) * ux + (z - middle[1]) * uz;
      const v = (z - middle[1]) * ux - (x - middle[0]) * uz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    // Weak machines get fewer plants, not fewer rows.
    const every = o.every / Math.min(1, density) ** 0.6;
    const loose = o.loose ?? 0.25;
    for (let v = v0 + o.rows / 2; v < v1; v += o.rows) {
      for (let u = u0 + random() * every; u < u1; u += every) {
        const along = u + (random() - 0.5) * loose * every;
        const across = v + (random() - 0.5) * loose * o.rows;
        const x = middle[0] + along * ux - across * uz;
        const z = middle[1] + along * uz + across * ux;
        const scale = o.size[0] + random() * (o.size[1] - o.size[0]);
        if (!inside(outline, x, z)) continue;
        const kind = o.kind(x, z, random);
        if (kind) this.plant(kind, x, z, scale, random, { gap: 0, colour: WHITE, off: Math.max(0, this.nearest.find(x, z).dist - 8) });
      }
      await this.breathe();
    }
  }
}

/** One of the names by its weight; empty when none has any. */
function choose(names: readonly string[], weights: Readonly<Record<string, number>>, random: Random): string {
  let sum = 0;
  for (const name of names) sum += Math.max(0, weights[name] ?? 0);
  let r = random() * sum;
  let last = '';
  for (const name of names) {
    const w = Math.max(0, weights[name] ?? 0);
    if (w <= 0) continue;
    last = name;
    r -= w;
    if (r <= 0) break;
  }
  return last;
}

function inside(outline: readonly (readonly [number, number])[], x: number, z: number): boolean {
  let odd = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}
