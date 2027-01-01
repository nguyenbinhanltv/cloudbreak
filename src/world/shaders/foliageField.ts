import type { BufferGeometry } from 'three';
import { atOnce, type Steps } from '../../core/pace';
import type { Ground2 } from '../plans/flora';
import type { RoadPath } from '../RoadPath';

/** What the placement of plants measures with: the shapes of the plants and the way to the road. */

/** How far a plant reaches sideways, by height and direction. Taken from the two meshes that are seen from close by. */
export interface PlantShape {
  reach: Float32Array;
  /** How far a plant that hangs on a wall stands out from it, by height. */
  front: Float32Array;
  /** Height above the ground up to which each half metre is tabled. */
  top: number;
}

/** Height of one row of the table, height of the lowest row, rows and directions. */
export const SLICE = 0.5;
export const LOWEST = -4.5;
export const SLICES = 60;
export const SECTORS = 24;

export function measurePlant(...levels: BufferGeometry[]): PlantShape {
  const reach = new Float32Array(SLICES * SECTORS);
  const front = new Float32Array(SLICES);
  let top = 0;
  for (const [level, geometry] of levels.entries()) {
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      if (level === 0) top = Math.max(top, y);
      const k = Math.min(SLICES - 1, Math.max(0, Math.floor((y - LOWEST) / SLICE)));
      const a = Math.floor(((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * SECTORS) % SECTORS;
      const r = Math.hypot(x, z);
      // Triangles join vertices of different heights, so the neighbours count too.
      for (let j = Math.max(0, k - 1); j <= Math.min(SLICES - 1, k + 1); j++) {
        reach[j * SECTORS + a] = Math.max(reach[j * SECTORS + a], r);
        front[j] = Math.max(front[j], x);
      }
    }
  }
  return { reach, front, top };
}

export function lineDistance(line: readonly Ground2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    best = Math.min(best, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
  }
  return best;
}

/** A short stretch of a line and the box round it. */
export interface Piece {
  points: readonly Ground2[];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Cuts a line into stretches, so that only those near a place have to be measured. */
export function piecesOf(line: readonly Ground2[], length = 5): Piece[] {
  const pieces: Piece[] = [];
  for (let i = 0; i < line.length - 1; i += length) {
    const points = line.slice(i, i + length + 1);
    const x = points.map((p) => p[0]);
    const z = points.map((p) => p[1]);
    pieces.push({ points, x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z) });
  }
  return pieces;
}

/** Whether a place lies within `r` metres of the box round a stretch. */
export const nearPiece = ({ x0, x1, z0, z1 }: Piece, x: number, z: number, r: number): boolean => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r;

/** Nearest point of the road for any place, from a grid filled once. */
export class RoadField {
  readonly cell = 8;
  readonly x0: number;
  readonly z0: number;
  readonly w: number;
  readonly h: number;
  private readonly near: Int32Array;
  s = 0;
  d = 0;
  dist = 0;

  /** The same as `new`, in steps. */
  static *made(path: RoadPath, margin: number): Steps<RoadField> {
    const field = new RoadField(path, margin, true);
    yield* field.spread();
    return field;
  }

  /** `begun`: the caller sees to the rest. */
  constructor(private readonly path: RoadPath, margin: number, begun = false) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < path.count; i++) {
      x0 = Math.min(x0, path.x[i]);
      x1 = Math.max(x1, path.x[i]);
      z0 = Math.min(z0, path.z[i]);
      z1 = Math.max(z1, path.z[i]);
    }
    this.x0 = x0 - margin;
    this.z0 = z0 - margin;
    this.w = Math.ceil((x1 - x0 + margin * 2) / this.cell);
    this.h = Math.ceil((z1 - z0 + margin * 2) / this.cell);
    this.near = new Int32Array(this.w * this.h).fill(-1);
    if (!begun) atOnce(this.spread());
  }

  /** Every cell gets the nearest station of the road, handed on from cell to cell. */
  private *spread(): Steps<void> {
    const { path, near, w, h, cell } = this;
    const gap = (i: number, k: number, n: number): number => (path.x[n] - (this.x0 + (i + 0.5) * cell)) ** 2 + (path.z[n] - (this.z0 + (k + 0.5) * cell)) ** 2;
    for (let n = 0; n < path.count; n++) {
      const i = Math.floor((path.x[n] - this.x0) / cell);
      const k = Math.floor((path.z[n] - this.z0) / cell);
      const c = k * w + i;
      if (near[c] < 0 || gap(i, k, n) < gap(i, k, near[c])) near[c] = n;
    }
    const pull = (i: number, k: number, di: number, dk: number): void => {
      const a = i + di;
      const b = k + dk;
      if (a < 0 || b < 0 || a >= w || b >= h) return;
      const n = near[b * w + a];
      if (n < 0) return;
      const c = k * w + i;
      if (near[c] < 0 || gap(i, k, n) < gap(i, k, near[c])) near[c] = n;
    };
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < h; k++) {
        if (k % 32 === 0) yield;
        for (let i = 0; i < w; i++) { pull(i, k, -1, 0); pull(i, k, 0, -1); pull(i, k, -1, -1); pull(i, k, 1, -1); }
        for (let i = w - 1; i >= 0; i--) pull(i, k, 1, 0);
      }
      for (let k = h - 1; k >= 0; k--) {
        if (k % 32 === 0) yield;
        for (let i = w - 1; i >= 0; i--) { pull(i, k, 1, 0); pull(i, k, 0, 1); pull(i, k, 1, 1); pull(i, k, -1, 1); }
        for (let i = 0; i < w; i++) pull(i, k, -1, 0);
      }
    }
  }

  /** Sets s, d and dist for a place. */
  find(x: number, z: number): this {
    const { path, cell } = this;
    const i = Math.min(this.w - 1, Math.max(0, Math.floor((x - this.x0) / cell)));
    const k = Math.min(this.h - 1, Math.max(0, Math.floor((z - this.z0) / cell)));
    let n = this.near[k * this.w + i];
    const gap = (q: number): number => (path.x[q] - x) ** 2 + (path.z[q] - z) ** 2;
    let best = gap(n);
    for (let step = 1; step >= -1; step -= 2) {
      while (n + step >= 0 && n + step < path.count) {
        const g = gap(n + step);
        if (g >= best) break;
        best = g;
        n += step;
      }
    }
    const a = path.heading[n];
    this.s = path.sMin + n;
    this.d = (x - path.x[n]) * Math.cos(a) - (z - path.z[n]) * Math.sin(a);
    this.dist = Math.sqrt(best);
    return this;
  }
}
