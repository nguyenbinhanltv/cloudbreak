import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, RepeatWrapping, Vector4 } from 'three';
import type { MapLine } from '../plans/water';
import type { TerrainQuery } from '../types';
import { WAVE_COUNT } from './waterBake';

/** A part of the map as a grid of texels. */
export interface Area {
  x: number;
  z: number;
  width: number;
  depth: number;
  columns: number;
  rows: number;
}

/** The rectangle round some points plus a margin, in texels of about `cell` metres. */
export function areaRound(xs: ArrayLike<number>, zs: ArrayLike<number>, margin: number, cell: number): Area {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    x0 = Math.min(x0, xs[i]);
    x1 = Math.max(x1, xs[i]);
    z0 = Math.min(z0, zs[i]);
    z1 = Math.max(z1, zs[i]);
  }
  const width = x1 - x0 + margin * 2;
  const depth = z1 - z0 + margin * 2;
  return { x: x0 - margin, z: z0 - margin, width, depth, columns: Math.ceil(width / cell), rows: Math.ceil(depth / cell) };
}

/** Corner and inverse size, as the shaders want it. */
export const areaUniform = (a: Area): Vector4 => new Vector4(a.x, a.z, 1 / a.width, 1 / a.depth);

/** Waves of a light breeze: steepness spread evenly over the octaves, directions gathered round the wind. */
export function openSea(shortest: number): { waves: Vector4[]; height: number } {
  let seed = 20291;
  const random = (): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const waves: Vector4[] = [];
  let steepness = 0;
  let height = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const n = 5 * Math.pow(shortest / 5, (i + random()) / WAVE_COUNT);
    // Two thirds run with the wind (towards -x), the rest crosses it.
    const spread = (random() + random() + random() - 1.5) * (i % 3 === 0 ? 2.6 : 0.95);
    const x = -Math.round(Math.cos(spread) * n) || -1;
    const z = Math.round(Math.sin(spread) * n);
    const steep = 0.7 + 0.6 * random();
    waves.push(new Vector4(x, z, steep, random() * Math.PI * 2));
    steepness += (steep * steep) / 2;
    height += ((steep * steep) / 2) / (x * x + z * z);
  }
  const scale = 1 / Math.sqrt(steepness);
  for (const w of waves) w.z *= scale;
  return { waves, height: 1 / (3 * Math.sqrt(height) * scale) };
}

function insideOf(polygon: MapLine, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[i];
    const [bx, bz] = polygon[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

/**
 * Terrain heights as half floats, with the calm of the lagoon in the second channel. Asking the terrain is slow,
 * so only blocks near the water line or on uneven ground are read cell by cell; the rest is interpolated.
 */
export async function readBed(terrain: TerrainQuery, area: Area, lagoon: MapLine): Promise<Uint16Array<ArrayBuffer>> {
  const { columns, rows } = area;
  const B = 8;
  const bx = Math.ceil(columns / B) + 1;
  const bz = Math.ceil(rows / B) + 1;
  const sx = area.width / columns;
  const sz = area.depth / rows;
  const at = (i: number, j: number): number => terrain.heightAt(area.x + (i + 0.5) * sx, area.z + (j + 0.5) * sz);
  let slept = performance.now();
  const breathe = async (): Promise<void> => {
    if (performance.now() - slept < 8) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
    slept = performance.now();
  };

  const corners = new Float32Array(bx * bz);
  const calm = new Float32Array(bx * bz);
  for (let j = 0; j < bz; j++) {
    for (let i = 0; i < bx; i++) {
      corners[j * bx + i] = at(i * B, j * B);
      calm[j * bx + i] = lagoon.length && insideOf(lagoon, area.x + i * B * sx, area.z + j * B * sz) ? 1 : 0;
    }
    await breathe();
  }
  const data = new Uint16Array(columns * rows * 2);
  const half = DataUtils.toHalfFloat;
  for (let j = 0; j < bz - 1; j++) {
    for (let i = 0; i < bx - 1; i++) {
      const k = j * bx + i;
      const h00 = corners[k], h10 = corners[k + 1], h01 = corners[k + bx], h11 = corners[k + bx + 1];
      const lo = Math.min(h00, h10, h01, h11);
      const hi = Math.max(h00, h10, h01, h11);
      const smooth = lo > 14 || hi < -24 || (hi - lo < 1.2 && (lo > 0.8 || hi < -0.8));
      const same = calm[k] === calm[k + 1] && calm[k] === calm[k + bx] && calm[k] === calm[k + bx + 1];
      for (let y = 0; y < B && j * B + y < rows; y++) {
        for (let x = 0; x < B && i * B + x < columns; x++) {
          const u = x / B;
          const v = y / B;
          const to = ((j * B + y) * columns + i * B + x) * 2;
          const height = smooth ? (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v : at(i * B + x, j * B + y);
          data[to] = half(Math.max(-2000, Math.min(2000, height)));
          data[to + 1] = half(same ? calm[k] : (calm[k] * (1 - u) + calm[k + 1] * u) * (1 - v) + (calm[k + bx] * (1 - u) + calm[k + bx + 1] * u) * v);
        }
      }
    }
    await breathe();
  }
  return data;
}

/** Skyline seen from the middle of the lagoon: tangent of its height and how far away it is, by azimuth. */
export function skylineOf(terrain: TerrainQuery, lagoon: MapLine): DataTexture {
  const count = 192;
  const data = new Uint16Array(count * 2);
  if (lagoon.length) {
    const cx = lagoon.reduce((sum, p) => sum + p[0], 0) / lagoon.length;
    const cz = lagoon.reduce((sum, p) => sum + p[1], 0) / lagoon.length;
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count) * Math.PI * 2;
      let highest = 0;
      let distance = 1000;
      for (let r = 700; r < 13000; r *= 1.12) {
        const tangent = terrain.heightAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r) / r;
        if (tangent > highest) {
          highest = tangent;
          distance = r;
        }
      }
      data[i * 2] = DataUtils.toHalfFloat(highest);
      data[i * 2 + 1] = DataUtils.toHalfFloat(distance);
    }
  }
  const texture = new DataTexture(data, count, 1, RGFormat, HalfFloatType);
  texture.wrapS = RepeatWrapping;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
