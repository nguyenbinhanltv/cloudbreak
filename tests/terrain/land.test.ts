import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import type { AssetManager } from '../../src/core/AssetManager';
import { HaiVan } from '../../src/tracks/HaiVan';
import world from '../../src/tracks/haivan/world';
import type { Side } from '../../src/tracks/types';
import { RoadPath } from '../../src/world/RoadPath';
import { DETAIL, landSurface, TerrainGenerator } from '../../src/world/TerrainGenerator';
import { loadLand, sampleLand, type Land } from '../../src/world/shaders/terrainData';
import { buildLand } from '../../src/world/shaders/terrainFallback';

const PUBLIC = join(import.meta.dirname, '../../public');
const files = {
  json: async (p: string) => (existsSync(join(PUBLIC, p)) ? JSON.parse(readFileSync(join(PUBLIC, p), 'utf8')) : null),
  binary: async (p: string) => (existsSync(join(PUBLIC, p)) ? new Uint8Array(readFileSync(join(PUBLIC, p))).buffer : null),
} as unknown as AssetManager;
const nothing = { json: async () => null, binary: async () => null } as unknown as AssetManager;

const path = new RoadPath(HaiVan);
const sides: Side[] = ['left', 'right'];

interface Station {
  i: number;
  side: Side;
  sign: number;
  e: number;
  edge: number;
  wall: number;
  start: number;
}

function* stations(step = 1): Generator<Station> {
  for (let i = 0; i < path.count; i += step) {
    for (const side of sides) {
      const sign = side === 'left' ? -1 : 1;
      const e = (side === 'left' ? path.halfLeft : path.halfRight)[i] + HaiVan.shoulder;
      const s = path.sMin + i;
      const wall = path.wallHeight(s, side);
      const start = wall > 0.4 ? (path.barrierAt(s, side) === 'rockcut' ? wall * 0.16 + 0.9 : wall * 0.1 + 0.3) : 0.3;
      yield { i, side, sign, e, edge: path.y[i] + Math.tan(path.bank[i]) * sign * e, wall, start };
    }
  }
}

const place = (q: Station, o: number): [number, number] => {
  const d = q.sign * (q.e + o);
  return [path.x[q.i] + Math.cos(path.heading[q.i]) * d, path.z[q.i] - Math.sin(path.heading[q.i]) * d];
};

/** Height of the road's own ground strip (RoadGenerator.groundStrip). */
function strip(q: Station, o: number, land: number): number {
  const wall = q.wall > 0.4;
  const r = Math.max(0, o - q.start);
  const near = q.edge + (wall ? q.wall - 0.02 + 0.3 * r : -0.05 - 0.03 * r);
  const t = Math.min(1, r / 4.6);
  const w = t * t * (3 - 2 * t);
  return near + (land - near) * w - (r >= 5.3 ? 0.4 : r > 3.9 ? (0.4 * (r - 3.9)) / 1.4 : 0);
}

/** Looks up mesh heights close to the road. */
function meshHeights(land: Land, error: number): { at: (x: number, z: number) => number | null; triangles: number } {
  const { x, y, z, index } = landSurface(land, error);
  const cell = 6;
  const key = (i: number, j: number): number => i * 100003 + j;
  const wanted = new Set<number>();
  for (let i = 0; i < path.count; i += 2) {
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) wanted.add(key(Math.floor(path.x[i] / cell) + a, Math.floor(path.z[i] / cell) + b));
  }
  const table = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const x0 = Math.min(x[a], x[b], x[c]);
    const x1 = Math.max(x[a], x[b], x[c]);
    const z0 = Math.min(z[a], z[b], z[c]);
    const z1 = Math.max(z[a], z[b], z[c]);
    if (x1 < -1300 || x0 > 150 || z1 < -3050 || z0 > 260) continue;
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) {
      for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
        const k = key(i, j);
        if (!wanted.has(k)) continue;
        const list = table.get(k);
        if (list) list.push(t);
        else table.set(k, [t]);
      }
    }
  }
  const at = (px: number, pz: number): number | null => {
    for (const t of table.get(key(Math.floor(px / cell), Math.floor(pz / cell))) ?? []) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
      const det = (z[b] - z[c]) * (x[a] - x[c]) + (x[c] - x[b]) * (z[a] - z[c]);
      const u = ((z[b] - z[c]) * (px - x[c]) + (x[c] - x[b]) * (pz - z[c])) / det;
      const v = ((z[c] - z[a]) * (px - x[c]) + (x[a] - x[c]) * (pz - z[c])) / det;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return u * y[a] + v * y[b] + (1 - u - v) * y[c];
    }
    return null;
  };
  return { at, triangles: index.length / 3 };
}

const terrain = new TerrainGenerator();
let land: Land;
beforeAll(async () => {
  await terrain.prepare({ assets: files, path, quality: GRAPHICS.high, world });
  land = (await loadLand(files, 'environments/haivan/'))!;
});

describe('baked land', () => {
  it('exists, fits the present track and stays small', () => {
    expect(land).not.toBeNull();
    for (const [s, x, y, z] of land.road) {
      const i = Math.round(s - path.sMin);
      expect(Math.hypot(path.x[i] - x, path.y[i] - y, path.z[i] - z)).toBeLessThan(0.4);
    }
    const folder = join(PUBLIC, 'environments/haivan');
    const bytes = readdirSync(folder).filter((f) => /\.(bin|json)$/.test(f)).reduce((sum, f) => sum + statSync(join(folder, f)).size, 0);
    expect(bytes).toBeLessThan(12e6);
  });

  it('keeps the limits of the brief beside the road', () => {
    const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);
    let over = 0;
    let under = 0;
    let samples = 0;
    let worst = 0;
    for (const q of stations()) {
      for (let o = q.start + 0.1; o <= 40; o += 1) {
        const [x, z] = place(q, o);
        // Between the legs of the hairpin the nearer leg decides.
        const n = path.nearest(x, z, 70)!;
        if (Math.abs(n.s - path.sMin - q.i) > 6) continue;
        const y = terrain.heightAt(x, z);
        const wall = q.wall > 0.4;
        const high = wall ? q.edge + q.wall + tan(58) * o : o <= 14 ? q.edge : q.edge + tan(58) * (o - 14);
        const low = wall ? -Infinity : q.edge - 0.35 - tan(38) * o;
        samples++;
        if (y > high + 0.15) over++;
        if (y < low - 0.15) under++;
        worst = Math.max(worst, y - high, low - y);
      }
    }
    expect(over / samples).toBeLessThan(0.003);
    expect(under / samples).toBeLessThan(0.003);
    expect(worst).toBeLessThan(2);
  });

  it('answers with the road surface between the barriers', () => {
    for (let i = 0; i < path.count; i += 7) {
      for (const d of [-5, -2, 0, 2, 5]) {
        const x = path.x[i] + Math.cos(path.heading[i]) * d;
        const z = path.z[i] - Math.sin(path.heading[i]) * d;
        expect(Math.abs(terrain.heightAt(x, z) - (path.y[i] + Math.tan(path.bank[i]) * d))).toBeLessThan(0.12);
      }
    }
  });

  it('opens the views', () => {
    // The gate stands on its knoll right beside the road up to s = 1980; behind it the view opens. Left of the hairpin
    // the window faces the flank of P2 from s = 1640 on.
    const windows: [Side, number, number][] = [
      ['right', 1010, 1170], ['right', 1310, 1425], ['left', 1500, 1640], ['right', 1980, 2110], ['right', 2160, 2400], ['right', 2700, 3150], ['right', 3160, 3900],
    ];
    for (const [side, from, to] of windows) {
      let blocked = 0;
      let all = 0;
      for (const q of stations(5)) {
        const s = path.sMin + q.i;
        if (q.side !== side || s < from || s > to) continue;
        const eye = path.y[q.i] + 2.3;
        let top = -Infinity;
        for (let o = 2; o < 160; o += 2) {
          const [x, z] = place(q, o);
          top = Math.max(top, (terrain.heightAt(x, z) - eye) / (q.e + o));
        }
        all++;
        if (top > 0) blocked++;
      }
      expect(blocked / all, `${side} ${from}-${to}`).toBeLessThan(0.08);
    }
  });

  it('has no step where one grid hands over to the next', () => {
    let worst = 0;
    for (const k of [0, 1]) {
      const l = land.levels[k];
      const x1 = l.x0 + (l.nx - 1) * l.cell;
      const z1 = l.z0 + (l.nz - 1) * l.cell;
      for (let t = 0; t < 1; t += 0.002) {
        const x = l.x0 + t * (x1 - l.x0);
        const z = l.z0 + t * (z1 - l.z0);
        const h = 0.05;
        for (const [ax, az, bx, bz] of [[x, l.z0 + h, x, l.z0 - h], [x, z1 - h, x, z1 + h], [l.x0 + h, z, l.x0 - h, z], [x1 - h, z, x1 + h, z]]) {
          worst = Math.max(worst, Math.abs(sampleLand(land.levels, ax, az) - sampleLand(land.levels, bx, bz)));
        }
      }
    }
    // A step of the 6 m grid against the 20 m grid, kilometres away.
    expect(worst).toBeLessThan(1);
  });

  it('gives masks between 0 and 1 and unit normals', () => {
    const m = { forest: 0, rock: 0, sand: 0, flow: 0 };
    const n = new Vector3();
    for (let k = 0; k < 4000; k++) {
      const x = -9000 + ((k * 7919) % 12000);
      const z = -12000 + ((k * 104729) % 20000);
      terrain.masksAt(x, z, m);
      for (const v of Object.values(m)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(terrain.normalAt(x, z, n).length()).toBeCloseTo(1, 4);
      expect(n.y).toBeGreaterThan(0);
    }
  });

  it('is quick to ask', () => {
    const t0 = performance.now();
    let sum = 0;
    for (let k = 0; k < 400000; k++) sum += terrain.heightAt(-700 + (k % 997), -2900 + ((k * 13) % 2999));
    const each = ((performance.now() - t0) / 400000) * 1000;
    expect(Number.isFinite(sum)).toBe(true);
    expect(each).toBeLessThan(1.5);
  });
});

describe.each([
  ['baked, ultra', () => land, DETAIL.ultra.error],
  ['baked, high', () => land, DETAIL.high.error],
  ['baked, medium', () => land, DETAIL.medium.error],
  ['baked, low', () => land, DETAIL.low.error],
  ['procedural', () => buildLand(path, world.terrain.sketch), DETAIL.low.error],
] as const)('mesh beside the road: %s', (name, make, error) => {
  it('hides below the road and its strips, and meets them outside', () => {
    const source = make();
    const mesh = meshHeights(source, error);
    let high = 0;
    let through = 0;
    let slits = 0;
    let holes = 0;
    let count = 0;
    const where: string[] = [];
    const real = { from: 0, to: path.count - 1 };
    for (const q of stations()) {
      if (q.i < real.from + 2 || q.i > real.to - 2) continue;
      for (let o = -q.e + 0.2; o <= 3; o += 0.4) {
        const y = mesh.at(...place(q, o));
        count++;
        if (y === null) holes++;
        else if (y > q.edge - 1.5) {
          high++;
          if (where.length < 6) where.push(`s=${path.sMin + q.i} ${q.side} o=${o.toFixed(1)} ${(y - q.edge).toFixed(2)}`);
        }
      }
      for (let o = q.start; o <= q.start + 3.8; o += 0.35) {
        const [x, z] = place(q, o);
        const y = mesh.at(x, z);
        count++;
        if (y !== null && y > strip(q, o, sampleLand(source.levels, x, z)) + 0.12) {
          through++;
          if (where.length < 6) where.push(`strip s=${path.sMin + q.i} ${q.side} o=${(o - q.start).toFixed(1)} ${(y - strip(q, o, sampleLand(source.levels, x, z))).toFixed(2)}`);
        }
      }
      const [x, z] = place(q, q.start + 5.25);
      const y = mesh.at(x, z);
      if (y !== null && y < strip(q, q.start + 5.25, sampleLand(source.levels, x, z)) - 0.05) slits++;
    }
    console.log(`${name}: ${mesh.triangles} triangles, ${count} samples, ${high} above the hidden level, ${through} through a strip, ${slits} slits, ${holes} without mesh`, where);
    expect(holes).toBe(0);
    expect(high / count).toBeLessThan(0.0005);
    expect(through / count).toBeLessThan(0.002);
    expect(slits / (path.count * 2)).toBeLessThan(0.02);
  });
});

describe.each(['low', 'medium', 'high', 'ultra'] as const)('shore lines: %s', (level) => {
  it('shows water where there is water and land where there is land', () => {
    // The lagoon, the sandbar and the coast below the road. A coarse triangle over shallow water would lie there as a bank of sand.
    const { x, y, z, index } = landSurface(land, DETAIL[level].error);
    const [x0, z0, cell, nx, nz] = [-5600, -7600, 24, 280, 330];
    const top = new Float32Array(nx * nz).fill(-99);
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
      const det = (z[b] - z[c]) * (x[a] - x[c]) + (x[c] - x[b]) * (z[a] - z[c]);
      const i0 = Math.max(0, Math.ceil((Math.min(x[a], x[b], x[c]) - x0) / cell));
      const i1 = Math.min(nx - 1, Math.floor((Math.max(x[a], x[b], x[c]) - x0) / cell));
      const j0 = Math.max(0, Math.ceil((Math.min(z[a], z[b], z[c]) - z0) / cell));
      const j1 = Math.min(nz - 1, Math.floor((Math.max(z[a], z[b], z[c]) - z0) / cell));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const [px, pz] = [x0 + i * cell, z0 + j * cell];
          const u = ((z[b] - z[c]) * (px - x[c]) + (x[c] - x[b]) * (pz - z[c])) / det;
          const v = ((z[c] - z[a]) * (px - x[c]) + (x[a] - x[c]) * (pz - z[c])) / det;
          if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) top[j * nx + i] = u * y[a] + v * y[b] + (1 - u - v) * y[c];
        }
      }
    }
    let water = 0;
    let bank = 0;
    let ground = 0;
    let hole = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const real = sampleLand(land.levels, x0 + i * cell, z0 + j * cell);
        const drawn = top[j * nx + i];
        if (real < -0.6) {
          water++;
          if (drawn > 0) bank++;
        } else if (real > 0.8) {
          ground++;
          if (drawn < 0) hole++;
        }
      }
    }
    console.log(`${level}: ${bank} of ${water} water samples show land, ${hole} of ${ground} land samples show water`);
    expect(water).toBeGreaterThan(20000);
    expect(bank / water).toBeLessThan(0.004);
    expect(hole / ground).toBeLessThan(0.004);
  });
});

describe('without the baked files', () => {
  it('still builds a land', async () => {
    const plain = new TerrainGenerator();
    const t0 = performance.now();
    await plain.prepare({ assets: nothing, path, quality: GRAPHICS.low, world });
    console.log(`procedural land in ${(performance.now() - t0).toFixed(0)} ms`);
    // The sea in the east, the mountain in the west, the lagoon in the north-west.
    expect(plain.heightAt(1500, -1000)).toBeLessThan(-5);
    expect(plain.heightAt(-1250, -1350)).toBeGreaterThan(550);
    expect(plain.heightAt(-3200, -4200)).toBeLessThan(0);
    for (const q of stations(20)) {
      const [x, z] = place(q, q.start + 2);
      expect(Math.abs(plain.heightAt(x, z) - (q.edge + (q.wall > 0.4 ? q.wall : 0)))).toBeLessThan(3);
    }
  });
});
