import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Site } from './site';
import { COMMON, type SurfaceTable } from './surfaces';

/** Look of a face built at run time. */
export interface Skin {
  surface: string;
  /** Linear multiplier of the surface colour. */
  tint?: readonly [number, number, number];
  moss?: number;
  /** Baked shade of the whole face, 0..1. */
  shade?: number;
}

/** World or model coordinates in metres, y up. */
export type Point = readonly [number, number, number];

/** Geometry that has to follow the land (steps, lanes, galleries), in the vertex layout of the modelled pieces. */
export class ShapeBuilder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly surf: number[] = [];
  private readonly index: number[] = [];

  /** Take one from `Kit.shape()`: it knows the surfaces of the place. */
  constructor(private readonly surfaces: SurfaceTable = COMMON) {}

  /** Corners counter-clockwise seen from outside. Texture runs in world metres. */
  quad(a: Point, b: Point, c: Point, d: Point, skin: Skin, shade?: readonly [number, number, number, number]): this {
    const ux = b[0] - d[0];
    const uy = b[1] - d[1];
    const uz = b[2] - d[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = vy * uz - vz * uy;
    let ny = vz * ux - vx * uz;
    let nz = vx * uy - vy * ux;
    const l = Math.hypot(nx, ny, nz) || 1;
    // The cross product of the diagonals points inwards for this order.
    nx /= -l;
    ny /= -l;
    nz /= -l;
    const layer = this.surfaces.number(skin.surface) ?? 0;
    const tile = this.surfaces.layers[layer].tile || 1;
    const flat = Math.abs(ny) > 0.7;
    const h = Math.hypot(nx, nz) || 1;
    const tint = skin.tint ?? [1, 1, 1];
    const first = this.position.length / 3;
    [a, b, c, d].forEach((p, i) => {
      this.position.push(p[0], p[1], p[2]);
      this.normal.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0);
      if (flat) this.uv.push(p[0] / tile, p[2] / tile);
      else this.uv.push((p[0] * nz - p[2] * nx) / h / tile, p[1] / tile);
      for (const t of tint) this.color.push(Math.round(Math.sqrt(Math.min(1, t)) * 255));
      this.color.push(Math.round((shade?.[i] ?? skin.shade ?? 1) * 255));
      this.surf.push(layer, layer, 0, skin.moss ?? 0);
    });
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    return this;
  }

  get empty(): boolean {
    return this.index.length === 0;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(this.normal), 4, true));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Uint8Array(this.color), 4, true));
    g.setAttribute('aSurf', new BufferAttribute(new Float32Array(this.surf), 4));
    g.setIndex(new BufferAttribute(this.position.length / 3 > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index), 1));
    return g;
  }
}

/** Points every `step` metres along a polyline (x, z), with the direction at each. */
export function walk(points: readonly (readonly [number, number])[], step: number): { x: number; z: number; dx: number; dz: number; u: number }[] {
  const out: { x: number; z: number; dx: number; dz: number; u: number }[] = [];
  let u = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    const l = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(l / step));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      out.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, dx: (x1 - x0) / l, dz: (z1 - z0) / l, u: u + l * t });
    }
    u += l;
  }
  // Round the corners a little.
  for (let i = 1; i + 1 < out.length; i++) {
    const dx = out[i + 1].x - out[i - 1].x;
    const dz = out[i + 1].z - out[i - 1].z;
    const l = Math.hypot(dx, dz) || 1;
    out[i].dx = dx / l;
    out[i].dz = dz / l;
  }
  return out;
}

/** A lane laid over the land. */
export function lane(out: ShapeBuilder, site: Site, points: readonly (readonly [number, number])[], width: number, skin: Skin, o: { step?: number; lift?: number; designed?: number } = {}): void {
  const lift = o.lift ?? 0.12;
  let before: [Point, Point] | null = null;
  for (const p of walk(points, o.step ?? 8)) {
    const at = (side: number): Point => {
      const x = p.x - p.dz * side * width * 0.5;
      const z = p.z + p.dx * side * width * 0.5;
      return [x, site.land(x, z, o.designed ?? 3) + lift, z];
    };
    const now: [Point, Point] = [at(-1), at(1)];
    if (before) out.quad(before[0], before[1], now[1], now[0], skin);
    before = now;
  }
}

/**
 * A stepped path: level slabs with a riser wherever the ground has climbed by one step. The sides go down into the earth.
 * Walks from the first point to the last; works uphill and downhill. `least` lifts the steps off the land where they
 * have to be a staircase of their own.
 */
export function steps(out: ShapeBuilder, site: Site, points: readonly (readonly [number, number])[], width: number, tread: Skin, riser: Skin, side: Skin, designed: (x: number, z: number) => number, least?: (x: number, z: number) => number): void {
  const RISE = 0.17;
  const nodes = walk(points, 0.3);
  const height = (i: number): number => {
    const p = nodes[Math.min(nodes.length - 1, i)];
    let y = -Infinity;
    for (const k of [-0.42, 0, 0.42]) {
      const x = p.x - p.dz * width * k;
      const z = p.z + p.dx * width * k;
      y = Math.max(y, site.land(x, z, designed(x, z)));
    }
    return Math.max(y + 0.05, least?.(p.x, p.z) ?? -Infinity);
  };
  const corner = (i: number, s: number, y: number): Point => {
    const p = nodes[Math.min(nodes.length - 1, i)];
    return [p.x - p.dz * s * width * 0.5, y, p.z + p.dx * s * width * 0.5];
  };
  const last = nodes.length - 1;
  const ground = nodes.map((_, i) => height(i));
  for (let i0 = 0; i0 < last; ) {
    let i1 = i0 + 1;
    let y = Math.max(ground[i0], ground[i1]);
    while (i1 < last && i1 - i0 < 9 && Math.abs(ground[i1 + 1] - ground[i0]) < RISE) y = Math.max(y, ground[++i1]);
    const a = corner(i0, -1, y);
    const b = corner(i0, 1, y);
    const c = corner(i1, 1, y);
    const d = corner(i1, -1, y);
    const low = (p: Point): Point => [p[0], Math.min(p[1] - 0.9, site.land(p[0], p[2], p[1]) - 0.4), p[2]];
    out.quad(a, b, c, d, tread, [0.85, 0.85, 1, 1]);
    out.quad(low(b), low(c), c, b, side, [0.4, 0.4, 0.9, 0.9]);
    out.quad(low(d), low(a), a, d, side, [0.4, 0.4, 0.9, 0.9]);
    out.quad(low(a), low(b), b, a, riser, [0.7, 0.7, 1, 1]);
    out.quad(low(c), low(d), d, c, riser, [0.7, 0.7, 1, 1]);
    i0 = i1;
  }
}

/** A box between two points of a line, for galleries and copings; `y0`..`y1` are world heights. */
export function wallAlong(out: ShapeBuilder, a: Vector3, b: Vector3, half: number, y0: number, y1: number, side: Skin, top: Skin, ends = true): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  const rx = (-dz / l) * half;
  const rz = (dx / l) * half;
  const p = (q: Vector3, s: number, y: number): Point => [q.x + rx * s, y, q.z + rz * s];
  out.quad(p(a, 1, y1), p(b, 1, y1), p(b, -1, y1), p(a, -1, y1), top);
  out.quad(p(a, 1, y0), p(b, 1, y0), p(b, 1, y1), p(a, 1, y1), side, [0.5, 0.5, 1, 1]);
  out.quad(p(b, -1, y0), p(a, -1, y0), p(a, -1, y1), p(b, -1, y1), side, [0.5, 0.5, 1, 1]);
  if (!ends) return;
  out.quad(p(a, -1, y0), p(a, 1, y0), p(a, 1, y1), p(a, -1, y1), side);
  out.quad(p(b, 1, y0), p(b, -1, y0), p(b, -1, y1), p(b, 1, y1), side);
}
