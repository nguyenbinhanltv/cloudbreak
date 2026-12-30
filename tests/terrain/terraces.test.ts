import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import type { AssetManager } from '../../src/core/AssetManager';
import { KhauPha } from '../../src/tracks/KhauPha';
import { CROP_HEIGHT, type TerraceMap } from '../../src/tracks/khaupha/terraceData';
import { cropFields, outlinesOf } from '../../src/tracks/khaupha/terraceFields';
import { terraceGround } from '../../src/tracks/khaupha/terraceGround';
import { buildBanks, buildCellar, buildCrop, placeOf, vergeHeight, type Built } from '../../src/tracks/khaupha/terraceMesh';
import { terrain as plan } from '../../src/tracks/khaupha/terrain';
import world from '../../src/tracks/khaupha/world';
import { RoadPath } from '../../src/world/RoadPath';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

const PUBLIC = join(import.meta.dirname, '../../public');
const files = {
  json: async (p: string) => JSON.parse(readFileSync(join(PUBLIC, p), 'utf8')),
  binary: async (p: string) => new Uint8Array(readFileSync(join(PUBLIC, p))).buffer,
} as unknown as AssetManager;

const path = new RoadPath(KhauPha);
const terrain = new TerrainGenerator();
let map: TerraceMap;
const drawn = (f: number): boolean => terraceGround.isModelled(f);

beforeAll(async () => {
  plan.overlay = terraceGround;
  await terrain.prepare({ assets: files, path, quality: GRAPHICS.high, world });
  map = terraceGround.map!;
});

describe('the rice terraces of Khau Phạ', () => {
  it('are there, in the shares the document asks for', () => {
    expect(map.count).toBeGreaterThan(3000);
    const share = [0, 0, 0, 0];
    for (let f = 1; f <= map.count; f++) share[map.state[f]] += 1 / map.count;
    expect(share[0]).toBeGreaterThan(0.5);
    for (const s of share) expect(s).toBeGreaterThan(0.03);
  });

  it('keep clear of the road and of its barriers', () => {
    for (let i = 0; i < path.count; i++) {
      const cos = Math.cos(path.heading[i]);
      const sin = Math.sin(path.heading[i]);
      for (const sign of [-1, 1]) {
        const e = (sign < 0 ? path.halfLeft : path.halfRight)[i] + KhauPha.shoulder;
        for (const o of [0, 1, 1.8]) {
          const d = sign * (e + o);
          expect(map.at(path.x[i] + cos * d, path.z[i] - sin * d), `s ${path.sMin + i}, ${d.toFixed(1)} m`).toBeNull();
        }
      }
    }
  });

  it('have level soil, bunds a hand high and no walls', () => {
    const off: number[] = [];
    for (let j = 8; j < map.nz - 8; j += 9) {
      for (let i = 8; i < map.nx - 8; i += 9) {
        const [x, z] = [map.x0 + i * 2 + 0.7, map.z0 + j * 2 + 0.3];
        const s = map.at(x, z);
        if (!s || s.room < 1) continue;
        const soil = map.y[s.field];
        const y = terrain.heightAt(x, z);
        expect(y).toBeGreaterThan(soil - 0.01);
        expect(y).toBeLessThan(soil + 5);
        off.push(Math.abs(soil - terrain.landAt(x, z)));
      }
    }
    expect(off.length).toBeGreaterThan(3000);
    // The fields lie on the land: half a step above or below it, a little more where a bank or a bed was cut.
    off.sort((a, b) => a - b);
    const share = (q: number): number => off[Math.floor(off.length * q)];
    expect(share(0.5)).toBeLessThan(0.6);
    expect(share(0.98)).toBeLessThan(2.5);
    expect(off[off.length - 1]).toBeLessThan(6);
  });

  it('close every outline that is drawn, with the field on its left', () => {
    const loops = outlinesOf(map, drawn);
    let wanted = 0;
    for (let f = 1; f <= map.count; f++) if (drawn(f)) wanted++;
    expect(loops.size).toBe(wanted);
    for (const [, list] of loops) expect(list[0].area).toBeGreaterThan(0);
  });

  const upright = (b: Built, x: number): number => {
    // Share of the triangles whose winding agrees with their normals.
    let good = 0;
    let all = 0;
    for (let t = 0; t < b.index.length; t += 3 * x) {
      const [i, j, k] = [b.index[t], b.index[t + 1], b.index[t + 2]];
      const p = (v: number, c: number): number => b.position[v * 3 + c];
      const u = [p(j, 0) - p(i, 0), p(j, 1) - p(i, 1), p(j, 2) - p(i, 2)];
      const v = [p(k, 0) - p(i, 0), p(k, 1) - p(i, 1), p(k, 2) - p(i, 2)];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (Math.hypot(...n) < 1e-3) continue;
      all++;
      if (n[0] * b.normal[i * 4] + n[1] * b.normal[i * 4 + 1] + n[2] * b.normal[i * 4 + 2] > 0) good++;
    }
    return good / all;
  };

  it('are built with their outer sides out', () => {
    expect(upright(buildBanks(map, drawn, vergeHeight(path, terraceGround.land), 1), 7)).toBeGreaterThan(0.97);
    expect(upright(buildCrop(map, drawn, 1), 7)).toBeGreaterThan(0.97);
  });

  it('put a line into the same tile near and far', () => {
    const plain = Object.assign(Object.create(Object.getPrototypeOf(map)) as TerraceMap, map);
    plain.thin(() => 0.3);
    expect(plain.px.length).toBeLessThan(map.px.length);
    for (let l = 0; l < map.left.length; l++) expect(placeOf(plain, l)).toEqual(placeOf(map, l));
  });

  it('hide the sheet below them under the road and under every field', () => {
    const b = buildCellar(map, drawn, (x, z) => terrain.heightAt(x, z));
    const cells = new Map<string, number[]>();
    for (let t = 0; t < b.index.length; t += 6) {
      const at = [0, 1, 2, 4].map((k) => b.index[t + k] * 3);
      const x = Math.min(...at.map((k) => b.position[k]));
      const z = Math.min(...at.map((k) => b.position[k + 2]));
      cells.set(`${Math.round(x)} ${Math.round(z)}`, [Math.max(...at.map((k) => b.position[k + 1]))]);
    }
    let over = 0;
    for (let i = 0; i < path.count; i += 2) {
      for (const d of [-12, -9, -6, -3, 0, 3, 6, 9, 12]) {
        const x = path.x[i] + Math.cos(path.heading[i]) * d;
        const z = path.z[i] - Math.sin(path.heading[i]) * d;
        const high = cells.get(`${Math.round(map.x0 + Math.floor((x - map.x0) / 12) * 12)} ${Math.round(map.z0 + Math.floor((z - map.z0) / 12) * 12)}`);
        if (!high) continue;
        over++;
        expect(high[0], `s ${path.sMin + i}, ${d} m`).toBeLessThan(terrain.heightAt(x, z) - 0.25);
      }
    }
    expect(over).toBeGreaterThan(100);
  });

  it('hand the near fields to whoever plants them', () => {
    const fields = cropFields();
    expect(fields.length).toBeGreaterThan(300);
    for (const f of fields) {
      expect(f.outline.length).toBeGreaterThan(2);
      expect(typeof f.y).toBe('number');
    }
    expect(CROP_HEIGHT[0]).toBeLessThan(1);
  });
});
