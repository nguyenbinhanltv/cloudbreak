import type { RoadPath } from '../RoadPath';
import type { Side } from '../../tracks/types';
import type { LandSketch } from '../plans/terrain';
import { COVER_CHANNELS, sampleLand, type CoverChannel, type Land, type LandLevel, type LandPoints } from './terrainData';

/**
 * The land without its baked files: the coast and the ridges of the plan's sketch, but straight-sided slopes and folded
 * noise in place of erosion. Without a sketch a mountainside that follows the road. Built in about a second.
 */

type Line = readonly (readonly number[])[];

/** The road bends the land this far out. */
const REACH = 360;
const NX = 257;
const NZ = 513;

const smooth = (a: number, b: number, v: number): number => {
  const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a);
  return t * t * (3 - 2 * t);
};

function hash(i: number, j: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const fu = u * u * (3 - 2 * u);
  const fv = v * v * (3 - 2 * v);
  const a = hash(i, j) * (1 - fu) + hash(i + 1, j) * fu;
  const b = hash(i, j + 1) * (1 - fu) + hash(i + 1, j + 1) * fu;
  return a * (1 - fv) + b * fv;
}

/** Sharp-edged folds, 0 at the bottom of a gully and 1 on a nose. */
const folds = (x: number, z: number): number => Math.abs(noise(x, z) * 2 - 1);

/** Signed distance to a closed outline, positive inside. */
function outline(points: Line): (x: number, z: number) => number {
  return (x, z) => {
    let best = Infinity;
    let inside = false;
    for (let n = 0, m = points.length - 1; n < points.length; m = n++) {
      const [ax, az] = points[m];
      const [bx, bz] = points[n];
      const ex = bx - ax;
      const ez = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
      const q = (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2;
      if (q < best) best = q;
      if (az > z !== bz > z && x < ax + (ex * (z - az)) / ez) inside = !inside;
    }
    return inside ? Math.sqrt(best) : -Math.sqrt(best);
  };
}

type Box = NonNullable<LandSketch['detail']>;

/** The part of the map with the road, and `margin` metres around it. */
function roadBox(path: RoadPath, margin = 0): Box {
  const box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (let i = 0; i < path.count; i++) {
    box.x0 = Math.min(box.x0, path.x[i]);
    box.x1 = Math.max(box.x1, path.x[i]);
    box.z0 = Math.min(box.z0, path.z[i]);
    box.z1 = Math.max(box.z1, path.z[i]);
  }
  return { x0: box.x0 - margin, z0: box.z0 - margin, x1: box.x1 + margin, z1: box.z1 + margin };
}

/** Height of the bare mountains, distance to the water, and 0..1 how much a place is a gully. */
type Raw = (x: number, z: number) => [height: number, shore: number, gully: number];

const foldsAt = (x: number, z: number): number => 0.62 * folds(x / 310, z / 310) + 0.38 * folds(x / 118 + 7, z / 118);

function sketched(sketch: LandSketch): Raw {
  const coasts = sketch.coasts.map(outline);
  const segments = sketch.ridges.flatMap((line) => line.slice(1).map((b, n) => [line[n], b] as const));
  return (x, z) => {
    const shore = coasts.length ? Math.max(...coasts.map((c) => c(x, z))) : 1e4;
    if (shore < 0) return [Math.max(-34, shore * 0.09 - 0.3), shore, 0];
    let top = 0;
    for (const [a, b] of segments) {
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)));
      const d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
      const crest = a[2] + (b[2] - a[2]) * t;
      // Convex crests, slopes of about 30 degrees, a gentle foot.
      const h = crest - 0.6 * (Math.sqrt(d * d + 900) - 30) + 0.00012 * d * d;
      if (d < 2200 && h > top) top = h;
    }
    const fold = foldsAt(x, z);
    const h = top * (0.80 + 0.34 * fold) + 9 * fold * smooth(20, 120, top);
    return [Math.min(h, 1.2 + shore * 0.62) + 0.4, shore, 1 - fold];
  };
}

/** Rises on the uphill side of the road and falls on the other, as far as the lowest ground. */
function hillside(path: RoadPath): Raw {
  const stations: { x: number; z: number; y: number; rightX: number; rightZ: number; rise: number }[] = [];
  for (let i = 0; i < path.count; i += 24) {
    const uphill = path.def.zones.find((z) => path.sMin + i < z.to)?.uphill;
    stations.push({
      x: path.x[i], z: path.z[i], y: path.y[i], rightX: Math.cos(path.heading[i]), rightZ: -Math.sin(path.heading[i]),
      rise: uphill === 'right' ? 1 : uphill === 'left' ? -1 : 0,
    });
  }
  return (x, z) => {
    let sum = 0;
    let weight = 0;
    let slope = 0;
    let near = Infinity;
    for (const s of stations) {
      const dx = x - s.x;
      const dz = z - s.z;
      const q = dx * dx + dz * dz;
      const w = 1 / (q * q + 1e4);
      near = Math.min(near, q);
      weight += w;
      sum += s.y * w;
      slope += s.rise * (dx * s.rightX + dz * s.rightZ) * w;
    }
    const side = slope / weight;
    const fold = foldsAt(x, z);
    const h = sum / weight + 0.55 * Math.max(-900, Math.min(700, side)) + (fold - 0.5) * 70 * smooth(40, 400, Math.sqrt(near));
    return [Math.max(0.6, h), 1e4, 1 - fold];
  };
}

/** Three grids around the road, the finest with some 350 m to spare. */
function gridsAround(path: RoadPath): LandSketch['grids'] {
  const box = roadBox(path);
  const cell = Math.max(5, Math.ceil(Math.max((box.x1 - box.x0 + 700) / (NX - 1), (box.z1 - box.z0 + 700) / (NZ - 1))));
  return [cell, cell * 3, cell * 10].map((c) => ({ x0: (box.x0 + box.x1 - (NX - 1) * c) / 2, z0: (box.z0 + box.z1 - (NZ - 1) * c) / 2, cell: c }));
}

/** Distance to the road, smooth enough for choosing detail, from a table of 64 m cells. */
function roadDistance(path: RoadPath, { x0, z0, x1, z1 }: Box): (x: number, z: number) => number {
  const cell = 64;
  const nx = Math.ceil((x1 - x0) / cell);
  const nz = Math.ceil((z1 - z0) / cell);
  const table = new Float32Array(nx * nz);
  for (let j = 0, k = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++, k++) {
      let best = Infinity;
      for (let n = 0; n < path.count; n += 12) best = Math.min(best, (path.x[n] - x0 - i * cell) ** 2 + (path.z[n] - z0 - j * cell) ** 2);
      table[k] = Math.sqrt(best);
    }
  }
  return (x, z) => {
    const u = (x - x0) / cell;
    const v = (z - z0) / cell;
    if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) return 1e6;
    const i = u | 0;
    const j = v | 0;
    const k = j * nx + i;
    const a = table[k] + (table[k + 1] - table[k]) * (u - i);
    const b = table[k + nx] + (table[k + nx + 1] - table[k + nx]) * (u - i);
    return a + (b - a) * (v - j);
  };
}

/** The road's own ground strip begins this far behind the barrier (see `Barriers.crest`). */
function stripStart(path: RoadPath, s: number, side: Side, wall: number): number {
  if (wall <= 0.4) return 0.3;
  const kind = path.barrierAt(s, side);
  if (kind === 'rockcut') return wall * 0.16 + 0.9;
  if (kind === 'bank') return wall * 0.38 + 0.55;
  if (kind === 'concretewall') return wall * 0.06 + 0.4;
  return wall * 0.1 + 0.3;
}

export function buildLand(path: RoadPath, sketch?: LandSketch): Land {
  const raw = sketch ? sketched(sketch) : hillside(path);
  const shoreAt = sketch?.shoreAt ?? (() => ({ rock: 1, sand: 0 }));
  const wallL = new Float32Array(path.count);
  const wallR = new Float32Array(path.count);
  for (let i = 0; i < path.count; i++) {
    wallL[i] = path.wallHeight(path.sMin + i, 'left');
    wallR[i] = path.wallHeight(path.sMin + i, 'right');
  }

  // How far the bare mountains miss the road, smoothed along it: the whole hillside is moved by that much.
  const miss = new Float32Array(path.count);
  for (let i = 0; i < path.count; i += 10) miss[i] = path.y[i] - raw(path.x[i], path.z[i])[0];
  const shift = Float32Array.from(miss, (_, i) => {
    let sum = 0;
    let n = 0;
    for (let k = Math.round(i / 10) - 5; k <= Math.round(i / 10) + 5; k++) {
      if (k < 0 || k * 10 >= path.count) continue;
      sum += miss[k * 10];
      n++;
    }
    return sum / n;
  });

  /** Cut and fill beside the road. `i` is the nearest station. */
  const beside = (x: number, z: number, h: number, i: number): number => {
    const dist = Math.hypot(x - path.x[i], z - path.z[i]);
    const s = path.sMin + i;
    const left = (x - path.x[i]) * Math.cos(path.heading[i]) - (z - path.z[i]) * Math.sin(path.heading[i]) < 0;
    const side: Side = left ? 'left' : 'right';
    const wall = (left ? wallL : wallR)[i];
    const e = (left ? path.halfLeft : path.halfRight)[i] + path.def.shoulder;
    const o = Math.max(0, dist - e);
    const edge = path.y[i] + Math.tan(path.bank[i]) * (left ? -e : e);
    const start = stripStart(path, s, side, wall);
    const q = Math.max(0, o - start);
    const isWall = wall > 0.4;
    const strip = isWall ? edge + wall - 0.02 + 0.3 * q : edge - 0.05 - 0.03 * q;
    const wave = 0.3 * (noise(x / 40, z / 40) - 0.5) * o;
    const high = isWall ? strip + 0.45 * Math.max(0, q - 3) + wave : strip - 0.2 * Math.max(0, q - 3) + 0.1 * wave;
    const low = isWall ? strip - 0.2 - 0.6 * Math.max(0, q - 5) : strip - 0.2 - 0.62 * q;
    const moved = h + shift[i] * (1 - smooth(REACH * 0.3, REACH, dist));
    const shaped = Math.max(low, Math.min(high, moved));
    const keep = 1 - smooth(60, 190, dist);
    const mixed = moved + (shaped - moved) * keep;
    return mixed + (strip - mixed) * (1 - smooth(2.6, 6, q));
  };

  const levels = (sketch?.grids ?? gridsAround(path)).map(({ x0, z0, cell }): LandLevel => {
    const coverNx = (NX + 1) >> 1;
    const coverNz = (NZ + 1) >> 1;
    const cover = Object.fromEntries(COVER_CHANNELS.map((c) => [c, new Uint8Array(coverNx * coverNz)])) as Record<CoverChannel, Uint8Array>;
    const heights = new Float32Array(NX * NZ);
    const station = nearestStations(path, x0, z0, cell);
    for (let j = 0, k = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++, k++) {
        const x = x0 + i * cell;
        const z = z0 + j * cell;
        const [h, shore, gully] = raw(x, z);
        heights[k] = shore > 0 && station[k] ? beside(x, z, h, station[k] - 1) : h;
        if (i & 1 || j & 1) continue;
        const c = (j >> 1) * coverNx + (i >> 1);
        const patch = noise(x / 170 + 3, z / 170);
        const sand = shore > -60 && h < 4 ? 1 - smooth(30, 50, shore) : 0;
        const made = shoreAt(x, z);
        cover.sand[c] = 255 * sand * smooth(0.45, 0.6, noise(x / 420, z / 420) + made.sand);
        cover.rock[c] = 255 * (1 - cover.sand[c] / 255) * (shore > 0 ? made.rock * (1 - smooth(14, 40, shore)) : 0);
        cover.grass[c] = (255 - cover.sand[c] - cover.rock[c]) * smooth(0.66, 0.8, patch + 0.1 * noise(x / 30, z / 30)) * 0.9;
        cover.vine[c] = 255 * smooth(0.6, 0.85, gully) * smooth(0.4, 0.6, noise(x / 230, z / 230 + 9));
        cover.flow[c] = 255 * smooth(0.78, 0.98, gully);
        cover.ao[c] = 255 * (1 - 0.45 * smooth(0.5, 1, gully));
      }
    }
    return { x0, z0, cell, nx: NX, nz: NZ, heights, coverNx, coverNz, cover, extra: [] };
  });
  // The finer grids end on the coarser ones.
  for (const k of [1, 0]) {
    const l = levels[k];
    const outer = levels.slice(k + 1);
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const rim = Math.min(i, j, NX - 1 - i, NZ - 1 - j);
        if (rim >= 12) continue;
        const w = 1 - smooth(0, 12, rim);
        const at = j * NX + i;
        l.heights[at] += (sampleLand(outer, l.x0 + i * l.cell, l.z0 + j * l.cell) - l.heights[at]) * w;
      }
    }
  }
  return { levels, points: scatter(path, levels, wallL, wallR, sketch?.detail ?? roadBox(path, 3000)), roofs: [], extras: [], outside: sketch?.coasts.length ? -60 : 0, road: [], source: 'procedural' };
}

/** Nearest station plus one for every sample within reach of the road, else 0. */
function nearestStations(path: RoadPath, x0: number, z0: number, cell: number): Uint16Array {
  const out = new Uint16Array(NX * NZ);
  const best = new Float32Array(NX * NZ).fill(REACH * REACH);
  const mark = (s: number, reach: number): void => {
    const i1 = Math.min(NX - 1, Math.floor((path.x[s] + reach - x0) / cell));
    const j1 = Math.min(NZ - 1, Math.floor((path.z[s] + reach - z0) / cell));
    for (let j = Math.max(0, Math.ceil((path.z[s] - reach - z0) / cell)); j <= j1; j++) {
      const dz = (z0 + j * cell - path.z[s]) ** 2;
      for (let i = Math.max(0, Math.ceil((path.x[s] - reach - x0) / cell)); i <= i1; i++) {
        const q = (x0 + i * cell - path.x[s]) ** 2 + dz;
        const k = j * NX + i;
        if (q < best[k]) {
          best[k] = q;
          out[k] = s + 1;
        }
      }
    }
  };
  // Every station counts beside the road, a few of them are enough further out.
  for (let s = 0; s < path.count; s++) mark(s, s % 16 === 0 ? REACH : 24);
  return out;
}

/** Rows along the road, and nested square nets that get wider with the distance from it. */
function scatter(path: RoadPath, levels: LandLevel[], wallL: Float32Array, wallR: Float32Array, detail: Box): LandPoints {
  const x: number[] = [];
  const y: number[] = [];
  const z: number[] = [];
  const put = (px: number, py: number, pz: number): void => {
    x.push(Math.round(px * 8) / 8);
    y.push(py);
    z.push(Math.round(pz * 8) / 8);
  };
  const land = (px: number, pz: number): number => sampleLand(levels, px, pz);
  for (let i = 0; i < path.count; i++) {
    const tight = Math.abs(path.curvature[i]) > 1 / 130;
    if (i % 9 === 0) put(path.x[i], path.y[i] - 2.6, path.z[i]);
    if (!tight && i & 1) continue;
    for (const side of ['left', 'right'] as const) {
      const sign = side === 'left' ? -1 : 1;
      const wall = (sign < 0 ? wallL : wallR)[i];
      const e = (sign < 0 ? path.halfLeft : path.halfRight)[i] + path.def.shoulder;
      const start = stripStart(path, path.sMin + i, side, wall);
      const edge = path.y[i] + Math.tan(path.bank[i]) * sign * e;
      const at = (o: number, height: (px: number, pz: number) => number): void => {
        const px = path.x[i] + Math.cos(path.heading[i]) * sign * (e + o);
        const pz = path.z[i] - Math.sin(path.heading[i]) * sign * (e + o);
        const n = path.nearest(px, pz, 60);
        if (n && n.dist > (e + o) * 0.94) put(px, height(px, pz), pz);
      };
      at(Math.max(3.05, start + 2.8), () => edge - 2.3);
      at(start + 4.3, land);
      if (i % 4 === 0) at(start + 9, land);
      if (i % 8 === 4) at(start + 17, land);
    }
  }
  const away = roadDistance(path, detail);
  const box = roadBox(path);
  const outer = levels[levels.length - 1];
  const x1 = outer.x0 + (outer.nx - 1) * outer.cell;
  const z1 = outer.z0 + (outer.nz - 1) * outer.cell;
  for (let step = 512; step >= 8; step /= 2) {
    // A point belongs to the widest net whose lines cross in it.
    const reach = step === 512 ? 1e9 : step * 26;
    for (let pz = Math.ceil(outer.z0 / step) * step; pz <= z1; pz += step) {
      for (let px = Math.ceil(outer.x0 / step) * step; px <= x1; px += step) {
        if (step < 512 && (px / step) % 2 === 0 && (pz / step) % 2 === 0) continue;
        if (step < 512 && (px < box.x0 - reach || px > box.x1 + reach || pz < box.z0 - reach || pz > box.z1 + reach)) continue;
        const dist = away(px, pz);
        if ((step < 512 && dist > reach) || dist < 34) continue;
        put(px, land(px, pz), pz);
      }
    }
  }
  return { x: Float32Array.from(x), y: Float32Array.from(y), z: Float32Array.from(z), groups: [{ limit: 48, count: x.length }] };
}
