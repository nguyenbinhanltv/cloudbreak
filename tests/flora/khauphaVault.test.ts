import { readFileSync } from 'node:fs';
import { Vector3, type BufferGeometry } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AssetManager } from '../../src/core/AssetManager';
import { KhauPha } from '../../src/tracks/KhauPha';
import { flora } from '../../src/tracks/khaupha/flora';
import { vault } from '../../src/tracks/khaupha/floraPlaces';
import { SUN_GAPS, VAULT } from '../../src/tracks/khaupha/vault';
import type { TerrainQuery } from '../../src/world/types';
import { RoadPath } from '../../src/world/RoadPath';
import { measurePlant, RoadField } from '../../src/world/shaders/foliageField';
import { F, Placement, type Planting } from '../../src/world/shaders/foliagePlacement';
import { loadPlant, standIn } from '../../src/world/shaders/foliagePlants';
import { loadLand, sampleLand } from '../../src/world/shaders/terrainData';

/** The vault with its real models on the real land: does it close over the road, and does it keep clear of it? */

const bytes = (name: string): ArrayBuffer => {
  const b = readFileSync(`public/${name}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const assets = {
  json: async (name: string) => JSON.parse(readFileSync(`public/${name}`).toString()),
  binary: async (name: string) => bytes(name),
  model: async (name: string) => loader.parseAsync(bytes(name), ''),
} as unknown as AssetManager;

const path = new RoadPath(KhauPha);
const field = new RoadField(path, 60);
const HALF = 5;
const CELL = 0.5;
const rows = Math.ceil((VAULT.to - VAULT.from) / CELL);
const cols = (HALF * 2) / CELL;
/** Layers of leaves over each spot of the road, and the lowest height above it at which anything hangs. */
const layers = new Uint16Array(rows * cols);
let lowest = Infinity;
let planted: Planting;

describe('the bamboo vault', () => {
  beforeAll(async () => {
    const land = (await loadLand(assets, 'environments/khaupha/'))!;
    const y = (x: number, z: number): number => sampleLand(land.levels, x, z);
    const terrain: TerrainQuery = {
      heightAt: y,
      normalAt: (x, z, out) => out.set(y(x - 1, z) - y(x + 1, z), 2, y(x, z - 1) - y(x, z + 1)).normalize(),
      masksAt: (_x, _z, out) => Object.assign(out, { forest: 0.5, rock: 0, sand: 0, flow: 0.1 }),
    };
    const near: (BufferGeometry | null)[] = [];
    const shapes = [];
    for (const kind of flora.plants) {
      const levels = kind.name.startsWith('tre') || kind.name.startsWith('truc') ? await loadPlant(assets, kind) : null;
      near.push(levels?.[0] ?? null);
      const [a, b] = levels ?? standIn(kind);
      shapes.push(measurePlant(a, b));
    }
    planted = await new Placement({
      plan: { ...flora, compose: async (kit) => vault(kit) }, path, terrain, sunDirection: new Vector3(-0.94, 0.3, 0.15).normalize(), water: false, density: 1, range: 260, shapes,
    }).run();
    const at = new Vector3();
    if (process.env.SHOW) {
      const list = Array.from({ length: planted.count }, (_, i) => ({ name: flora.plants[planted.kinds[i]].name, scale: planted.get(i, F.Scale), y: planted.get(i, F.Y), ...((q) => ({ s: q.s, d: q.d }))(field.find(planted.get(i, F.X), planted.get(i, F.Z))) }));
      for (const side of [-1, 1]) process.stderr.write(`${list.filter((t) => t.name === 'tre_vom' && t.d * side > 0).sort((a, b) => a.s - b.s).map((t) => `${t.s.toFixed(0)}/${t.d.toFixed(0)}/${t.scale.toFixed(2)}/${(t.y - path.lookup(path.y, t.s)).toFixed(1)}`).join(' ')}\n`);
    }
    for (let i = 0; i < planted.count; i++) {
      const v = (f: F): number => planted.get(i, f);
      const g = near[planted.kinds[i]];
      if (!g || field.find(v(F.X), v(F.Z)).dist > 24) continue;
      const p = g.getAttribute('position');
      const index = g.index!;
      const [c, n, size] = [Math.cos(v(F.Yaw)), Math.sin(v(F.Yaw)), v(F.Scale)];
      const corner = (k: number): [number, number, number] | null => {
        const up = p.getY(k) * size * v(F.Stretch);
        const x = v(F.X) + (c * p.getX(k) + n * p.getZ(k)) * size + v(F.LeanX) * up;
        const z = v(F.Z) + (c * p.getZ(k) - n * p.getX(k)) * size + v(F.LeanZ) * up;
        const q = field.find(x, z);
        if (q.dist > 12) return null;
        path.toWorld(q.s, q.d, at);
        return [q.s, q.d, v(F.Y) + up - at.y];
      };
      for (let t = 0; t < index.count; t += 3) {
        const [a, b, d] = [corner(index.getX(t)), corner(index.getX(t + 1)), corner(index.getX(t + 2))];
        if (!a || !b || !d) continue;
        for (const q of [a, b, d]) {
          const side = q[1] < 0 ? path.halfLeft : path.halfRight;
          if (Math.abs(q[1]) < path.lookup(side, q[0]) && q[2] > 0) lowest = Math.min(lowest, q[2]);
        }
        // Spots under the triangle.
        const area = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
        if (Math.abs(area) < 1e-6) continue;
        const [s0, s1, d0, d1] = [Math.min(a[0], b[0], d[0]), Math.max(a[0], b[0], d[0]), Math.min(a[1], b[1], d[1]), Math.max(a[1], b[1], d[1])];
        for (let k = Math.max(0, Math.ceil((s0 - VAULT.from) / CELL)); k < rows && VAULT.from + k * CELL <= s1; k++) {
          for (let j = Math.max(0, Math.ceil((d0 + HALF) / CELL)); j < cols && j * CELL - HALF <= d1; j++) {
            const [ps, pd] = [VAULT.from + k * CELL, j * CELL - HALF];
            const u = ((b[0] - ps) * (d[1] - pd) - (b[1] - pd) * (d[0] - ps)) / area;
            const w = ((d[0] - ps) * (a[1] - pd) - (d[1] - pd) * (a[0] - ps)) / area;
            if (u >= 0 && w >= 0 && u + w <= 1) layers[k * cols + j]++;
          }
        }
      }
    }
  }, 120_000);

  it('keeps the space of the cars free', () => {
    expect(planted.count).toBeGreaterThan(200);
    expect(lowest).toBeGreaterThan(4.9);
  });

  it('closes over the road, but for the lanes of the sun', () => {
    const share = (from: number, to: number, least: number): number => {
      let [n, all] = [0, 0];
      for (let k = Math.ceil((from - VAULT.from) / CELL); k < (to - VAULT.from) / CELL; k++) for (let j = 0; j < cols; j++) {
        all++;
        if (layers[k * cols + j] >= least) n++;
      }
      return n / all;
    };
    const parts = [];
    for (let s = VAULT.from + 6; s + 20 < VAULT.to; s += 20) {
      parts.push({ s, once: +share(s, s + 20, 1).toFixed(2), thrice: +share(s, s + 20, 3).toFixed(2), gap: SUN_GAPS.some((g) => s + 20 > g.from - 6 && s < g.to + 6) });
    }
    if (process.env.SHOW) process.stderr.write(`${planted.count} plants, lowest ${lowest.toFixed(1)} m\n${parts.map((p) => `${p.s}${p.gap ? '*' : ''} ${p.once} ${p.thrice}`).join('\n')}\n`);
    // Leaves cover a third to a half of their cards: three layers and the sky is gone.
    for (const p of parts) expect(p.once, `s ${p.s}`).toBeGreaterThan(p.gap ? 0.5 : 0.85);
  });
});
