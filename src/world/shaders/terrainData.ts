import { breathe, inSteps, type Steps } from '../../core/pace';
import type { AssetManager } from '../../core/AssetManager';

/** Mask channels, 0..255, stored at twice the spacing of the heights. */
export const COVER_CHANNELS = ['ao', 'grass', 'vine', 'rock', 'sand', 'soil', 'flow'] as const;
export type CoverChannel = (typeof COVER_CHANNELS)[number];

/** One regular grid of the land. Sample [j * nx + i] lies at (x0 + i * cell, z0 + j * cell). */
export interface LandLevel {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  heights: Float32Array;
  coverNx: number;
  coverNz: number;
  cover: Record<CoverChannel, Uint8Array>;
  /** Masks only this place has, in the order of `Land.extras`. */
  extra: Uint8Array[];
}

/** Vertices of the mesh, the important ones first. */
export interface LandPoints {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** `count` points are needed to keep the error below `limit` screen pixels. */
  groups: { limit: number; count: number }[];
}

/** A strip of hillside over a tunnel mouth: rows of `columns` points. */
export interface LandRoof {
  columns: number;
  points: number[][];
}

export interface Land {
  /** Finest first. Each level lies inside the next one and agrees with it along its border. */
  levels: LandLevel[];
  points: LandPoints;
  roofs: LandRoof[];
  /** Names of the masks only this place has. */
  extras: string[];
  /** Height of the ground beyond the largest level. */
  outside: number;
  /** s, x, y, z of the road this land was made for. */
  road: number[][];
  source: 'baked' | 'procedural';
}

interface LandFile {
  version: number;
  levels: {
    x0: number; z0: number; cell: number; nx: number; nz: number; base: number; step: number;
    height: string; cover: string; coverNx: number; coverNz: number;
  }[];
  cover: { name: string; steps: number }[];
  points: { file: string; x0: number; z0: number; unit: number; unitY: number; groups: { limit: number; count: number }[] };
  roofs: number[][][];
  roofColumns: number;
  road: number[][];
  outside?: number;
}

/** Reads the baked land from its folder inside `public/`. Null when any part of it is missing or unreadable. */
export async function loadLand(assets: AssetManager, folder: string): Promise<Land | null> {
  const meta = await assets.json<LandFile>(`${folder}land.json`);
  if (!meta || meta.version !== 1) return null;
  try {
    const read = async (name: string): Promise<Uint8Array> => {
      const data = await assets.binary(folder + name);
      if (!data) throw new Error(`${name} is missing`);
      return inflate(data);
    };
    const [pointBytes, ...files] = await Promise.all([
      read(meta.points.file),
      ...meta.levels.flatMap((l) => [read(l.height), read(l.cover)]),
    ]);
    const extras = meta.cover.map((c) => c.name).filter((name) => !(COVER_CHANNELS as readonly string[]).includes(name));
    const levels: LandLevel[] = [];
    for (const [k, l] of meta.levels.entries()) {
      await breathe();
      const masks = await inSteps(readCover(files[k * 2 + 1], l.coverNx, l.coverNz, meta.cover));
      levels.push({
        x0: l.x0, z0: l.z0, cell: l.cell, nx: l.nx, nz: l.nz,
        heights: readHeights(files[k * 2], l.nx, l.nz, l.base, l.step),
        coverNx: l.coverNx, coverNz: l.coverNz,
        cover: masks as Record<CoverChannel, Uint8Array>,
        extra: extras.map((name) => masks[name]),
      });
    }
    await breathe();
    return {
      levels,
      points: readPoints(pointBytes, meta.points, levels),
      roofs: meta.roofs.map((points) => ({ columns: meta.roofColumns, points })),
      extras,
      outside: meta.outside ?? -60,
      road: meta.road,
      source: 'baked',
    };
  } catch (error) {
    console.warn(`[terrain] baked land cannot be used: ${String(error)}`);
    return null;
  }
}

async function inflate(data: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** 0, -1, 1, -2, 2 … were stored as 0, 1, 2, 3, 4 … */
const signed = (v: number): number => (v >>> 1) ^ -(v & 1);

function readHeights(bytes: Uint8Array, nx: number, nz: number, base: number, step: number): Float32Array {
  const n = nx * nz;
  const q = new Int32Array(n);
  const out = new Float32Array(n);
  for (let j = 0, k = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++, k++) {
      const guess = j === 0 ? (i === 0 ? 0 : q[k - 1]) : i === 0 ? q[k - nx] : q[k - 1] + q[k - nx] - q[k - nx - 1];
      q[k] = guess + signed(bytes[k] | (bytes[n + k] << 8));
      out[k] = base + q[k] * step;
    }
  }
  return out;
}

function* readCover(bytes: Uint8Array, nx: number, nz: number, channels: LandFile['cover']): Steps<Record<string, Uint8Array>> {
  const n = nx * nz;
  const out: Record<string, Uint8Array> = {};
  const q = new Int16Array(n);
  for (const [c, { name, steps }] of channels.entries()) {
    const a = new Uint8Array(n);
    const scale = 255 / steps;
    for (let j = 0, k = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const guess = j === 0 ? (i === 0 ? 0 : q[k - 1]) : i === 0 ? q[k - nx] : (q[k - 1] + q[k - nx]) >> 1;
        q[k] = guess + signed(bytes[c * n + k]);
        a[k] = Math.round(q[k] * scale);
      }
    }
    out[name] = a;
    yield;
  }
  return out;
}

function readPoints(bytes: Uint8Array, meta: LandFile['points'], levels: LandLevel[]): LandPoints {
  const total = meta.groups.reduce((sum, g) => sum + g.count, 0);
  const x = new Float32Array(total);
  const y = new Float32Array(total);
  const z = new Float32Array(total);
  const groups: LandPoints['groups'] = [];
  let at = 0;
  let first = 0;
  for (const g of meta.groups) {
    const n = g.count;
    let qx = 0;
    let qz = 0;
    let qy = 0;
    for (let k = 0; k < n; k++) {
      qx += signed(bytes[at + k] | (bytes[at + n + k] << 8) | (bytes[at + 2 * n + k] << 16));
      qz += signed(bytes[at + 3 * n + k] | (bytes[at + 4 * n + k] << 8) | (bytes[at + 5 * n + k] << 16));
      qy += signed(bytes[at + 6 * n + k] | (bytes[at + 7 * n + k] << 8));
      const i = first + k;
      x[i] = meta.x0 + qx * meta.unit;
      z[i] = meta.z0 + qz * meta.unit;
      y[i] = sampleLand(levels, x[i], z[i]) + qy * meta.unitY;
    }
    at += n * 8;
    first += n;
    groups.push({ limit: g.limit, count: first });
  }
  return { x, y, z, groups };
}

/** Height of the bare grids, without the road. */
export function sampleLand(levels: readonly LandLevel[], x: number, z: number, outside = -60): number {
  for (let n = 0; n < levels.length; n++) {
    const l = levels[n];
    const u = (x - l.x0) / l.cell;
    const v = (z - l.z0) / l.cell;
    if (u < 0 || v < 0 || u > l.nx - 1 || v > l.nz - 1) continue;
    const i = u >= l.nx - 1 ? l.nx - 2 : u | 0;
    const j = v >= l.nz - 1 ? l.nz - 2 : v | 0;
    const fu = u - i;
    const fv = v - j;
    const k = j * l.nx + i;
    const h = l.heights;
    const a = h[k];
    const b = h[k + l.nx];
    return (a + (h[k + 1] - a) * fu) * (1 - fv) + (b + (h[k + l.nx + 1] - b) * fu) * fv;
  }
  return outside;
}
