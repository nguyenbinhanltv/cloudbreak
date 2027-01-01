import { alongAt, type AlongRoad } from './plans/weather';
import type { BarrierKind, BarrierRun, BridgeDef, RampDef, Side, TrackDefinition, WidthKnot, ZoneDef } from '../tracks/types';

/** Everything known about the road at one station. */
export interface RoadSample {
  s: number;
  x: number;
  y: number;
  z: number;
  /** Radians, 0 = -Z, positive = left. */
  heading: number;
  /** 1/m, positive = left. */
  curvature: number;
  /** dy/ds. */
  grade: number;
  /** Radians, positive raises the right-hand edge (as in a left bend). */
  bank: number;
  halfLeft: number;
  halfRight: number;
}

export interface RoadCoord {
  s: number;
  d: number;
}

export function createRoadSample(): RoadSample {
  return { s: 0, x: 0, y: 0, z: 0, heading: 0, curvature: 0, grade: 0, bank: 0, halfLeft: 6, halfRight: 6 };
}

const DS = 1;
const SUBSTEPS = 8;
/** Metres of road in one block of the table of barriers. */
const RUNS = 16;

function lerpKnots(knots: readonly (readonly [number, number])[], s: number): number {
  if (s <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    const b = knots[i];
    if (s <= b[0]) {
      const a = knots[i - 1];
      return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]);
    }
  }
  return knots[knots.length - 1][1];
}

function widthAt(knots: readonly WidthKnot[], s: number, key: 'left' | 'right'): number {
  if (s <= knots[0].s) return knots[0][key];
  for (let i = 1; i < knots.length; i++) {
    if (s <= knots[i].s) {
      const a = knots[i - 1];
      const t = (s - a.s) / (knots[i].s - a.s);
      const e = t * t * (3 - 2 * t);
      return a[key] + (knots[i][key] - a[key]) * e;
    }
  }
  return knots[knots.length - 1][key];
}

/**
 * The authoritative centreline.
 *
 * The plan is integrated from a curvature profile (straight, transition curve, arc, transition curve), the way
 * real roads are set out, so corner radii are exact and curvature never jumps. Elevation is integrated from the
 * grade profile. Everything is resampled at one metre of arc length.
 */
export class RoadPath {
  readonly def: TrackDefinition;
  readonly ds = DS;
  readonly sMin: number;
  readonly sMax: number;
  readonly count: number;

  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly z: Float64Array;
  readonly heading: Float64Array;
  readonly curvature: Float64Array;
  readonly grade: Float64Array;
  readonly bank: Float64Array;
  readonly halfLeft: Float64Array;
  readonly halfRight: Float64Array;
  /** Zone values blended across zone borders, 0..1. */
  readonly canopy: Float64Array;
  readonly mist: Float64Array;
  readonly wetness: Float64Array;
  /** Snow on the road, 0..1. None but in a weather that brings it. */
  readonly snow: Float64Array;

  private wetnessList: AlongRoad | undefined;

  /** Barriers by block of RUNS metres: this is asked a few hundred thousand times while a track is built. */
  private readonly runs: Record<Side, BarrierRun[][]>;

  private readonly cellSize = 24;
  private readonly cells = new Map<number, number[]>();

  constructor(def: TrackDefinition) {
    this.def = def;
    this.sMin = -def.leadIn;
    this.sMax = def.length + def.runOff;
    this.count = Math.round((this.sMax - this.sMin) / DS) + 1;
    const n = this.count;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.z = new Float64Array(n);
    this.heading = new Float64Array(n);
    this.curvature = new Float64Array(n);
    this.grade = new Float64Array(n);
    this.bank = new Float64Array(n);
    this.halfLeft = new Float64Array(n);
    this.halfRight = new Float64Array(n);
    this.runs = { left: this.sortRuns('left'), right: this.sortRuns('right') };
    this.integrate();
    this.computeBank();
    this.canopy = this.blendZones('canopy', 30);
    this.mist = this.blendZones('mist', 70);
    this.wetness = this.blendZones('wetness', 40);
    this.snow = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const key = this.cellKey(this.x[i], this.z[i]);
      const cell = this.cells.get(key);
      if (cell) cell.push(i);
      else this.cells.set(key, [i]);
    }
  }

  /** Signed design curvature at a station. */
  private designCurvature(s: number): number {
    let k = 0;
    for (const b of this.def.bends) {
      if (s <= b.from || s >= b.to) continue;
      const ease = Math.min(b.ease ?? 30, (b.to - b.from) / 2);
      const k0 = 1 / b.radius;
      const k1 = 1 / (b.radiusEnd ?? b.radius);
      const hold = b.to - b.from - 2 * ease;
      let v: number;
      if (s < b.from + ease) v = (k0 * (s - b.from)) / ease;
      else if (s > b.to - ease) v = (k1 * (b.to - s)) / ease;
      else v = hold > 0 ? k0 + ((k1 - k0) * (s - b.from - ease)) / hold : k1;
      k += b.dir === 'L' ? v : -v;
    }
    return k;
  }

  private integrate(): void {
    const n = this.count;
    const h = DS / SUBSTEPS;
    let heading = 0;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < n; i++) {
      const s = this.sMin + i * DS;
      this.x[i] = x;
      this.y[i] = y;
      this.z[i] = z;
      this.heading[i] = heading;
      this.curvature[i] = this.designCurvature(s);
      this.grade[i] = lerpKnots(this.def.grade, s);
      this.halfLeft[i] = widthAt(this.def.width, s, 'left');
      this.halfRight[i] = widthAt(this.def.width, s, 'right');
      for (let j = 0; j < SUBSTEPS; j++) {
        const sm = s + (j + 0.5) * h;
        const mid = heading + this.designCurvature(s + (j + 0.25) * h) * h * 0.5;
        x -= Math.sin(mid) * h;
        z -= Math.cos(mid) * h;
        y += lerpKnots(this.def.grade, sm) * h;
        heading += this.designCurvature(sm) * h;
      }
    }
    // Move the start line to the origin with the requested heading and elevation.
    const i0 = Math.round(-this.sMin / DS);
    const turn = (this.def.startHeadingDeg * Math.PI) / 180 - this.heading[i0];
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const ox = this.x[i0];
    const oy = this.y[i0];
    const oz = this.z[i0];
    for (let i = 0; i < n; i++) {
      const dx = this.x[i] - ox;
      const dz = this.z[i] - oz;
      this.x[i] = dx * cos + dz * sin;
      this.z[i] = -dx * sin + dz * cos;
      this.y[i] += this.def.startElevation - oy;
      this.heading[i] += turn;
    }
  }

  private computeBank(): void {
    const n = this.count;
    const max = (this.def.maxBankDeg * Math.PI) / 180;
    const v2g = (this.def.bankSpeed * this.def.bankSpeed) / 9.81;
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const s = this.sMin + i * DS;
      const share = this.def.bends.find((b) => b.bank !== undefined && s >= b.from && s <= b.to)?.bank ?? 1;
      raw[i] = Math.max(-max, Math.min(max, this.curvature[i] * v2g * 0.45 * share));
    }
    // Two box passes give superelevation that runs in and out gently.
    const half = 14;
    const pass = (src: Float64Array, dst: Float64Array): void => {
      let sum = 0;
      const at = (i: number): number => src[Math.max(0, Math.min(n - 1, i))];
      for (let i = -half; i <= half; i++) sum += at(i);
      for (let i = 0; i < n; i++) {
        dst[i] = sum / (2 * half + 1);
        sum += at(i + half + 1) - at(i - half);
      }
    };
    const tmp = new Float64Array(n);
    pass(raw, tmp);
    pass(tmp, this.bank);
  }

  private blendZones(key: 'canopy' | 'mist' | 'wetness', half: number): Float64Array {
    const n = this.count;
    const out = new Float64Array(n);
    const at = (i: number): number => this.zoneAt(this.sMin + Math.max(0, Math.min(n - 1, i)) * DS)[key];
    let sum = 0;
    for (let i = -half; i <= half; i++) sum += at(i);
    for (let i = 0; i < n; i++) {
      out[i] = sum / (2 * half + 1);
      sum += at(i + half + 1) - at(i - half);
    }
    return out;
  }

  /** Puts a list of a weather in place of the wetness of the zones, or takes it away again. The road is built after it. */
  setWetness(list: AlongRoad | undefined): void {
    if (list === this.wetnessList) return;
    this.wetnessList = list;
    this.wetness.set(list ? this.wetness.map((_, i) => alongAt(list, this.sMin + i * DS, 0)) : this.blendZones('wetness', 40));
  }

  /** Lays snow along the road, or clears it. Like the wetness it is asked for when the road is built. */
  setSnow(list: AlongRoad | undefined): void {
    for (let i = 0; i < this.count; i++) this.snow[i] = alongAt(list, this.sMin + i * DS, 0);
  }

  get snowy(): boolean {
    return this.snow.some((v) => v > 0);
  }

  /** Linear lookup in one of the per-metre arrays. */
  lookup(values: Float64Array, s: number): number {
    const u = (this.clampS(s) - this.sMin) / DS;
    const i = Math.min(this.count - 2, Math.floor(u));
    return values[i] + (values[i + 1] - values[i]) * (u - i);
  }

  clampS(s: number): number {
    return s < this.sMin ? this.sMin : s > this.sMax ? this.sMax : s;
  }

  sampleAt(s: number, out: RoadSample = createRoadSample()): RoadSample {
    const u = (this.clampS(s) - this.sMin) / DS;
    const i = Math.min(this.count - 2, Math.floor(u));
    const t = u - i;
    const j = i + 1;
    const mix = (a: Float64Array): number => a[i] + (a[j] - a[i]) * t;
    out.s = s;
    out.x = mix(this.x);
    out.y = mix(this.y);
    out.z = mix(this.z);
    out.heading = mix(this.heading);
    out.curvature = mix(this.curvature);
    out.grade = mix(this.grade);
    out.bank = mix(this.bank);
    out.halfLeft = mix(this.halfLeft);
    out.halfRight = mix(this.halfRight);
    return out;
  }

  /** Curvature only, for look-ahead loops. */
  curvatureAt(s: number): number {
    const u = (this.clampS(s) - this.sMin) / DS;
    const i = Math.min(this.count - 2, Math.floor(u));
    return this.curvature[i] + (this.curvature[i + 1] - this.curvature[i]) * (u - i);
  }

  /** World position of road coordinates, on the banked road plane. */
  toWorld(s: number, d: number, out: { x: number; y: number; z: number }): void {
    const u = (this.clampS(s) - this.sMin) / DS;
    const i = Math.min(this.count - 2, Math.floor(u));
    const t = u - i;
    const h = this.heading[i] + (this.heading[i + 1] - this.heading[i]) * t;
    const bank = this.bank[i] + (this.bank[i + 1] - this.bank[i]) * t;
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * t + Math.cos(h) * d;
    out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * t + Math.tan(bank) * d;
    out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * t - Math.sin(h) * d;
  }

  /** Height of the drivable surface, including ramps. */
  surfaceY(s: number, d: number): number {
    const u = (this.clampS(s) - this.sMin) / DS;
    const i = Math.min(this.count - 2, Math.floor(u));
    const t = u - i;
    const bank = this.bank[i] + (this.bank[i + 1] - this.bank[i]) * t;
    return this.y[i] + (this.y[i + 1] - this.y[i]) * t + Math.tan(bank) * d + this.rampHeight(s, d);
  }

  rampHeight(s: number, d: number): number {
    let h = 0;
    for (const r of this.def.ramps) h = Math.max(h, rampProfile(r, s, d));
    return h;
  }

  /**
   * World position to road coordinates, searching from a hint. Because it never looks further than the
   * neighbourhood of the hint, stacked legs of a hairpin cannot steal each other's progress.
   */
  project(x: number, z: number, hint: number, out: RoadCoord): RoadCoord {
    let s = this.clampS(hint);
    for (let iter = 0; iter < 8; iter++) {
      const u = (s - this.sMin) / DS;
      const i = Math.min(this.count - 2, Math.floor(u));
      const t = u - i;
      const cx = this.x[i] + (this.x[i + 1] - this.x[i]) * t;
      const cz = this.z[i] + (this.z[i + 1] - this.z[i]) * t;
      const h = this.heading[i] + (this.heading[i + 1] - this.heading[i]) * t;
      const k = this.curvature[i] + (this.curvature[i + 1] - this.curvature[i]) * t;
      const sin = Math.sin(h);
      const cos = Math.cos(h);
      const dx = x - cx;
      const dz = z - cz;
      const along = -dx * sin - dz * cos;
      const d = dx * cos - dz * sin;
      // On a left bend (k > 0) points to the right run ahead of the centreline by (1 + k d).
      const stretch = Math.max(0.35, 1 + k * d);
      let step = along / stretch;
      if (step > 12) step = 12;
      else if (step < -12) step = -12;
      out.d = d;
      const next = this.clampS(s + step);
      const moved = Math.abs(next - s);
      s = next;
      if (moved < 1e-4) break;
    }
    out.s = s;
    const u = (s - this.sMin) / DS;
    const i = Math.min(this.count - 2, Math.floor(u));
    const t = u - i;
    const h = this.heading[i] + (this.heading[i + 1] - this.heading[i]) * t;
    out.d =
      (x - (this.x[i] + (this.x[i + 1] - this.x[i]) * t)) * Math.cos(h) -
      (z - (this.z[i] + (this.z[i + 1] - this.z[i]) * t)) * Math.sin(h);
    return out;
  }

  /**
   * Closest centreline sample to an arbitrary point, or null when none lies within `maxDist` on the plan. Where legs of
   * the road run above one another, the height `y` of the point tells which one is meant. Whoever knows the station
   * roughly asks `project` instead, which never leaves its leg.
   */
  nearest(x: number, z: number, maxDist: number, y?: number): (RoadCoord & { dist: number }) | null {
    const r = Math.ceil(maxDist / this.cellSize);
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const limit = maxDist * maxDist;
    let best = y === undefined ? limit : Infinity;
    let index = -1;
    for (let gx = cx - r; gx <= cx + r; gx++) {
      for (let gz = cz - r; gz <= cz + r; gz++) {
        const cell = this.cells.get(gx * 73856093 + gz);
        if (!cell) continue;
        for (const i of cell) {
          const flat = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
          const q = y === undefined ? flat : flat < limit ? flat + (this.y[i] - y) ** 2 : Infinity;
          if (q < best) {
            best = q;
            index = i;
          }
        }
      }
    }
    if (index < 0) return null;
    const h = this.heading[index];
    return {
      s: this.sMin + index * DS,
      d: (x - this.x[index]) * Math.cos(h) - (z - this.z[index]) * Math.sin(h),
      dist: Math.hypot(x - this.x[index], z - this.z[index]),
    };
  }

  private cellKey(x: number, z: number): number {
    return Math.floor(x / this.cellSize) * 73856093 + Math.floor(z / this.cellSize);
  }

  barrierAt(s: number, side: Side): BarrierKind {
    for (const b of this.runsNear(s, side)) if (s >= b.from && s < b.to) return b.kind;
    return 'parapet';
  }

  /** The barriers of one side that come within a metre of `s`, and a few more, in the order of the track's own list. */
  private runsNear(s: number, side: Side): readonly BarrierRun[] {
    const list = this.runs[side];
    return list[Math.max(0, Math.min(list.length - 1, Math.floor((s - this.sMin) / RUNS)))];
  }

  private sortRuns(side: Side): BarrierRun[][] {
    const own = this.def.barriers.filter((b) => b.side === side);
    const blocks = Math.ceil((this.sMax - this.sMin) / RUNS);
    // The first and the last block also answer for everything before and behind the road.
    return Array.from({ length: blocks }, (_, i) => own.filter((b) =>
      (i === blocks - 1 || b.from <= this.sMin + (i + 1) * RUNS + 1) && (i === 0 || b.to >= this.sMin + i * RUNS - 1)));
  }

  /** The bridge over whose opening a point of the road or beside it lies, or null. `margin` widens the opening at both ends. */
  bridgeAt(s: number, d = 0, margin = 0): BridgeDef | null {
    for (const b of this.def.bridges ?? []) {
      const along = s - (b.skew ?? 0) * d;
      if (along > b.from - margin && along < b.to + margin) return b;
    }
    return null;
  }

  /**
   * Height of the wall face on one side, metres above the road edge. 0 where the side is an open barrier.
   * Shared by the road mesh and the terrain bake so that the hillside meets the top of the wall.
   */
  wallHeight(s: number, side: Side): number {
    // Banks and concrete walls begin and end within two metres, so that their ramps are straight also where the road is
    // sampled more densely than the window below.
    const share = (q: number, kind: BarrierKind): number => {
      let covered = 0;
      for (const b of this.runsNear(q, side)) if (b.kind === kind) covered += Math.max(0, Math.min(q + 1, b.to) - Math.max(q - 1, b.from));
      return Math.min(1, covered / 2);
    };
    const target = (q: number): number => {
      const kind = this.barrierAt(q, side);
      const phase = side === 'left' ? 0 : 41.7;
      const wave = 0.5 * Math.sin(q * 0.031 + phase) + 0.32 * Math.sin(q * 0.083 + phase * 2.1) + 0.18 * Math.sin(q * 0.19 + phase * 0.7);
      if (kind === 'stonewall') return 2.7 + 0.75 * wave;
      if (kind === 'rockcut') return 6.6 + 2.1 * wave;
      const bank = share(q, 'bank'), concrete = share(q, 'concretewall');
      return bank * (1.9 + 0.6 * wave) + concrete * (3.8 + 0.5 * wave);
    };
    // A 16 m window ramps the wall up and down where the kind changes.
    let sum = 0;
    for (let i = -4; i <= 4; i++) sum += target(this.clampS(s + i * 2));
    return sum / 9;
  }

  zoneAt(s: number): ZoneDef {
    for (const z of this.def.zones) if (s >= z.from && s < z.to) return z;
    return s < 0 ? this.def.zones[0] : this.def.zones[this.def.zones.length - 1];
  }
}

/** Height of a ramp above the road. The surface starts tangent to the road and ends at a sharp lip. */
export function rampProfile(r: RampDef, s: number, d: number): number {
  if (s <= r.from || s > r.to || d <= r.dMin - r.flare || d >= r.dMax + r.flare) return 0;
  const u = (s - r.from) / (r.to - r.from);
  const h = r.height * Math.pow(u, 1.65);
  const edge = d < r.dMin ? (d - (r.dMin - r.flare)) / r.flare : d > r.dMax ? (r.dMax + r.flare - d) / r.flare : 1;
  return h * edge;
}
