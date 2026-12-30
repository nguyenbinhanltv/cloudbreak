import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, type Vector3 } from 'three';
import { clamp01, smooth, valueNoise } from '../../src/world/road/noise';
import type { RoadPath } from '../../src/world/RoadPath';
import type { TerrainMasks, TerrainQuery } from '../../src/world/types';

/**
 * A rough land drawn from the tables of a world document, to test a composition of plants before the real land is baked, and
 * without it: ridges, streams and shores hold their heights, everything between them is stretched like a cloth.
 */
type Point = readonly number[];

/** All points like (12, −340, 56) of a text. */
export const pointsOf = (text: string): Point[] =>
  [...text.matchAll(/\(([^()]+)\)/g)].map((m) => m[1].replaceAll('−', '-').split(',').map(Number)).filter((p) => p.length > 1 && p.every(Number.isFinite));

export const sectionOf = (doc: string, name: string): string => doc.split(`\n## ${name}\n`)[1].split('\n## ')[0];

/** Ridges and streams: the rows of the tables that begin with a name in code quotes. */
export const linesOf = (section: string): Map<string, Point[]> =>
  new Map(section.split('\n').filter((l) => l.startsWith('| `')).map((l) => [l.split('`')[1], pointsOf(l).filter((p) => p.length === 3)]));

export interface Sketch {
  /** Corners of the piece of land. */
  box: readonly [x0: number, x1: number, z0: number, z1: number];
  lines: Iterable<readonly Point[]>;
  /** Whether a place is under water, and how high level ground is. NaN: neither. */
  level?(x: number, z: number): number;
  masks(x: number, y: number, z: number, up: number, out: TerrainMasks): void;
  extra?(name: string, x: number, y: number, z: number): number;
  /** Linear colour of the ground. */
  colour(x: number, y: number, z: number, masks: TerrainMasks): readonly [number, number, number];
}

const CELL = 12;

export class SketchTerrain implements TerrainQuery {
  private readonly w: number;
  private readonly h: number;
  private readonly heights: Float32Array;

  constructor(private readonly path: RoadPath, private readonly sketch: Sketch) {
    const [x0, x1, z0, z1] = sketch.box;
    const w = (this.w = Math.ceil((x1 - x0) / CELL) + 1);
    const h = (this.h = Math.ceil((z1 - z0) / CELL) + 1);
    const y = new Float32Array(w * h);
    const held = new Uint8Array(w * h);
    const hold = (x: number, z: number, v: number): void => {
      const i = Math.round((x - x0) / CELL);
      const k = Math.round((z - z0) / CELL);
      if (i < 0 || k < 0 || i >= w || k >= h) return;
      y[k * w + i] = v;
      held[k * w + i] = 1;
    };
    if (sketch.level) for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
      const v = sketch.level(x0 + i * CELL, z0 + k * CELL);
      if (!Number.isNaN(v)) hold(x0 + i * CELL, z0 + k * CELL, v);
    }
    for (const line of sketch.lines) for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.6));
      for (let k = 0; k <= n; k++) hold(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n);
    }
    const p = { x: 0, y: 0, z: 0 };
    for (let s = path.sMin; s <= path.sMax; s += 5) {
      path.toWorld(s, 0, p);
      hold(p.x, p.z, p.y);
    }
    // From coarse to fine, so that heights reach across the wide gaps between the lines.
    let guess: Float32Array | null = null;
    let gw = 0;
    let gh = 0;
    for (const f of [32, 16, 8, 4, 2, 1]) {
      const cw = Math.ceil(w / f);
      const ch = Math.ceil(h / f);
      const v = new Float32Array(cw * ch);
      const n = new Float32Array(cw * ch);
      for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) if (held[k * w + i]) {
        const q = Math.floor(k / f) * cw + Math.floor(i / f);
        v[q] += y[k * w + i];
        n[q]++;
      }
      for (let k = 0; k < ch; k++) for (let i = 0; i < cw; i++) {
        const q = k * cw + i;
        v[q] = n[q] ? v[q] / n[q] : guess ? guess[Math.min(gh - 1, k >> 1) * gw + Math.min(gw - 1, i >> 1)] : 100;
      }
      for (let round = 0; round < 50; round++) for (let k = 0; k < ch; k++) for (let i = 0; i < cw; i++) {
        const q = k * cw + i;
        if (n[q]) continue;
        const mean = (v[q - (i > 0 ? 1 : 0)] + v[q + (i < cw - 1 ? 1 : 0)] + v[q - (k > 0 ? cw : 0)] + v[q + (k < ch - 1 ? cw : 0)]) / 4;
        v[q] += (mean - v[q]) * 1.55;
      }
      guess = v;
      gw = cw;
      gh = ch;
    }
    this.heights = guess!;
  }

  private land(x: number, z: number): number {
    const { w, h, heights } = this;
    const [x0, , z0] = this.sketch.box;
    const u = Math.min(w - 1.001, Math.max(0, (x - x0) / CELL));
    const v = Math.min(h - 1.001, Math.max(0, (z - z0) / CELL));
    const i = Math.floor(u);
    const k = Math.floor(v);
    const q = k * w + i;
    const top = heights[q] + (heights[q + 1] - heights[q]) * (u - i);
    const low = heights[q + w] + (heights[q + w + 1] - heights[q + w]) * (u - i);
    const y = top + (low - top) * (v - k);
    return y < 0.5 ? y : y + (valueNoise(x * 0.03 + 7, z * 0.03 + 90) - 0.5) * Math.min(9, y * 0.25) + (valueNoise(x * 0.13 + 3, z * 0.13) - 0.5) * Math.min(1.4, y * 0.1);
  }

  heightAt(x: number, z: number): number {
    const { path } = this;
    const y = this.land(x, z);
    const n = path.nearest(x, z, 45);
    if (!n) return y;
    const side = n.d < 0 ? 'left' : 'right';
    const off = Math.abs(n.d) - path.lookup(n.d < 0 ? path.halfLeft : path.halfRight, n.s) - path.def.shoulder;
    const wall = path.wallHeight(n.s, side);
    const road = path.sampleAt(n.s).y;
    if (off < 0.3 + wall * 0.15) return road - 0.5;
    const edge = road + (wall > 0.4 ? wall + 0.3 * (off - wall * 0.15) : -0.1 - 0.16 * off);
    return edge + (y - edge) * smooth(2, 30, off);
  }

  normalAt(x: number, z: number, out: Vector3): Vector3 {
    return out.set(this.heightAt(x - 2, z) - this.heightAt(x + 2, z), 4, this.heightAt(x, z - 2) - this.heightAt(x, z + 2)).normalize();
  }

  masksAt(x: number, z: number, out: TerrainMasks): TerrainMasks {
    const c = 6;
    const y = this.land(x, z);
    const up = 1 / Math.hypot(1, (this.land(x + c, z) - y) / c, (this.land(x, z + c) - y) / c);
    out.forest = out.rock = out.sand = out.flow = 0;
    this.sketch.masks(x, y, z, up, out);
    return out;
  }

  maskAt(name: string, x: number, z: number): number {
    return this.sketch.extra?.(name, x, this.land(x, z), z) ?? 0;
  }

  /** The land in plain colours, and a strip of asphalt with its walls. */
  ground(cell = 8): Object3D {
    const { path, sketch } = this;
    const group = new Group();
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: 2 });
    const masks: TerrainMasks = { forest: 0, rock: 0, sand: 0, flow: 0 };
    const add = (name: string, nu: number, nv: number, at: (i: number, k: number, out: number[]) => void): void => {
      const position = new Float32Array(nu * nv * 3);
      const colour = new Float32Array(nu * nv * 3);
      const index: number[] = [];
      const q = [0, 0, 0, 0, 0, 0];
      for (let k = 0; k < nv; k++) for (let i = 0; i < nu; i++) {
        const a = k * nu + i;
        at(i, k, q);
        position.set(q.slice(0, 3), a * 3);
        colour.set(q.slice(3), a * 3);
        if (i && k) index.push(a - nu - 1, a - 1, a - nu, a - nu, a - 1, a);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(position, 3));
      geometry.setAttribute('color', new BufferAttribute(colour, 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    };
    const paint = (x: number, y: number, z: number, out: number[]): void => {
      const c = sketch.colour(x, y, z, this.masksAt(x, z, masks));
      const k = 0.72 + 0.3 * valueNoise(x * 0.35, z * 0.35) + 0.26 * valueNoise(x * 1.7, z * 1.7);
      [out[0], out[1], out[2], out[3], out[4], out[5]] = [x, y, z, c[0] * k, c[1] * k, c[2] * k];
    };
    const [x0, x1, z0, z1] = sketch.box;
    add('land', Math.floor((x1 - x0) / cell), Math.floor((z1 - z0) / cell), (i, k, out) => {
      const x = x0 + i * cell;
      const z = z0 + k * cell;
      const near = path.nearest(x, z, 45);
      paint(x, this.heightAt(x, z) - (near && Math.abs(near.d) < 32 ? 6 : 0), z, out);
    });
    const p = { x: 0, y: 0, z: 0 };
    for (const side of [-1, 1] as const) {
      const name = side < 0 ? 'left' : 'right';
      const outs = [0, 0.5, 1.4, 2.6, 4, 6, 8.5, 11.5, 15, 19, 24, 30, 38];
      const rows = Math.floor((path.sMax - path.sMin) / 2);
      add(name, outs.length + 2, rows, (i, k, out) => {
        const s = path.sMin + k * 2;
        const edge = path.lookup(side < 0 ? path.halfLeft : path.halfRight, s) + path.def.shoulder;
        const wall = path.wallHeight(s, name);
        if (i < 2) {
          path.toWorld(s, side * edge * i, p);
          [out[0], out[1], out[2], out[3], out[4], out[5]] = [p.x, p.y, p.z, 0.2, 0.2, 0.2];
          return;
        }
        path.toWorld(s, side * (edge + outs[i - 2] + wall * 0.16), p);
        const y = i === 2 ? path.sampleAt(s).y + wall : this.heightAt(p.x, p.z);
        paint(p.x, y, p.z, out);
      });
    }
    return group;
  }
}

/** 1 inside a closed line of points. */
export function inside(outline: readonly Point[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

export const blend = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};
