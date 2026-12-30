import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import type { MapLine, RiverBoat } from '../plans/water';
import type { Area } from './waterMaps';

/** Metres after which the way along the river starts again in the map; patterns in the shader repeat in whole parts of it. */
export const COURSE_TURN = 512;
/** Metres between two points of the rounded line. */
const STEP = 6;

/** A place on the river. The direction is that of the current. */
export interface CoursePoint {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** The middle of a river as a smooth line with a point every few metres. */
export class RiverCourse {
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly length: number;

  constructor(line: MapLine) {
    const fine: [number, number][] = [];
    const at = (i: number): readonly [number, number] => line[Math.max(0, Math.min(line.length - 1, i))];
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const parts = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 3));
      for (let k = 0; k < parts; k++) {
        const t = k / parts;
        const spline = (n: 0 | 1): number =>
          b[n] + 0.5 * t * (c[n] - a[n] + t * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n] + t * (3 * (b[n] - c[n]) + d[n] - a[n])));
        fine.push([spline(0), spline(1)]);
      }
    }
    fine.push([...at(line.length - 1)]);
    const way = [0];
    for (let i = 1; i < fine.length; i++) way.push(way[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
    this.length = way[way.length - 1];
    const count = Math.max(2, Math.floor(this.length / STEP) + 1);
    this.x = new Float64Array(count);
    this.z = new Float64Array(count);
    for (let i = 0, k = 0; i < count; i++) {
      const s = (i / (count - 1)) * this.length;
      while (k < way.length - 2 && way[k + 1] < s) k++;
      const t = (s - way[k]) / Math.max(1e-6, way[k + 1] - way[k]);
      this.x[i] = fine[k][0] + (fine[k + 1][0] - fine[k][0]) * t;
      this.z[i] = fine[k][1] + (fine[k + 1][1] - fine[k][1]) * t;
    }
  }

  /** The point `s` metres along the river, `offset` metres to the right of the middle. */
  at(s: number, offset: number, out: CoursePoint): CoursePoint {
    const n = this.x.length;
    const f = (Math.max(0, Math.min(this.length, s)) / this.length) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const t = f - i;
    // The direction turns evenly from point to point.
    const tangent = (k: number): [number, number] => {
      const a = Math.max(0, k - 1);
      const b = Math.min(n - 1, k + 1);
      const l = Math.hypot(this.x[b] - this.x[a], this.z[b] - this.z[a]) || 1;
      return [(this.x[b] - this.x[a]) / l, (this.z[b] - this.z[a]) / l];
    };
    const [ax, az] = tangent(i);
    const [bx, bz] = tangent(i + 1);
    const dx = ax + (bx - ax) * t;
    const dz = az + (bz - az) * t;
    const l = Math.hypot(dx, dz) || 1;
    out.dx = dx / l;
    out.dz = dz / l;
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * t - out.dz * offset;
    out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * t + out.dx * offset;
    return out;
  }

  /**
   * The river as a map: cosine and sine of the way along it (one turn every COURSE_TURN metres) and the offset from
   * its middle, 1 = `reach` metres to the right. `cell` = metres per pixel; everything in it is smooth.
   */
  map(area: Area, reach: number, cell = 8): DataTexture {
    const columns = Math.max(2, Math.ceil(area.width / cell));
    const rows = Math.max(2, Math.ceil(area.depth / cell));
    const sx = area.width / columns;
    const sz = area.depth / rows;
    const data = new Uint16Array(columns * rows * 4);
    const best = new Float32Array(columns * rows).fill(Infinity);
    const half = DataUtils.toHalfFloat;
    const { x, z } = this;
    const step = this.length / (x.length - 1);
    const margin = reach * 1.5;
    for (let k = 0; k < x.length - 1; k++) {
      const ex = x[k + 1] - x[k];
      const ez = z[k + 1] - z[k];
      const i0 = Math.max(0, Math.floor((Math.min(x[k], x[k + 1]) - margin - area.x) / sx));
      const i1 = Math.min(columns - 1, Math.ceil((Math.max(x[k], x[k + 1]) + margin - area.x) / sx));
      const j0 = Math.max(0, Math.floor((Math.min(z[k], z[k + 1]) - margin - area.z) / sz));
      const j1 = Math.min(rows - 1, Math.ceil((Math.max(z[k], z[k + 1]) + margin - area.z) / sz));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const px = area.x + (i + 0.5) * sx - x[k];
          const pz = area.z + (j + 0.5) * sz - z[k];
          const t = Math.max(0, Math.min(1, (px * ex + pz * ez) / (ex * ex + ez * ez)));
          const q = (px - ex * t) ** 2 + (pz - ez * t) ** 2;
          const o = j * columns + i;
          if (q >= best[o]) continue;
          best[o] = q;
          const angle = (((k + t) * step) / COURSE_TURN) * Math.PI * 2;
          const side = Math.sign(pz * ex - px * ez) * Math.sqrt(q);
          data[o * 4] = half(Math.cos(angle));
          data[o * 4 + 1] = half(Math.sin(angle));
          data[o * 4 + 2] = half(side / reach);
          data[o * 4 + 3] = half(1);
        }
      }
    }
    const texture = new DataTexture(data, columns, rows, RGBAFormat, HalfFloatType);
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }
}

/** Where a boat is after `time` seconds (WorldView.time) and where its bow points; it turns round at both ends. */
export function riverBoat(course: RiverCourse, boat: RiverBoat, time: number, out: CoursePoint): CoursePoint {
  const way = Math.abs(boat.to - boat.from);
  const run = (time * boat.speed) % (2 * way || 1);
  const back = run > way;
  const sign = Math.sign(boat.to - boat.from) || 1;
  const turned = back ? -sign : sign;
  course.at(boat.from + sign * (back ? 2 * way - run : run), boat.offset ?? 0, out);
  out.dx *= turned;
  out.dz *= turned;
  return out;
}
