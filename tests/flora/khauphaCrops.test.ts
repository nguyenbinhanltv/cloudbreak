import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AssetManager } from '../../src/core/AssetManager';
import { edgeDistance, fillField, inside, PATCH, type CropField, type CropPatch } from '../../src/tracks/khaupha/cropFields';
import { bundLines } from '../../src/tracks/khaupha/cropPlan';
import { TerraceMap } from '../../src/tracks/khaupha/terraceData';
import { cropFields } from '../../src/tracks/khaupha/terraceFields';
import { terraceGround } from '../../src/tracks/khaupha/terraceGround';

const area = (o: CropField['outline']): number => Math.abs(o.reduce((sum, [x, z], i) => sum + x * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * z, 0)) / 2;
const plant = (field: CropField): CropPatch[] => {
  const out: CropPatch[] = [];
  fillField(field, (p) => out.push({ ...p }));
  return out;
};
/** Share of the bed that stands under rice. */
const cover = (field: CropField, patches: readonly CropPatch[]): number => {
  let all = 0;
  let green = 0;
  const [xs, zs] = [field.outline.map((p) => p[0]), field.outline.map((p) => p[1])];
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.35) {
    for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.35) {
      if (!inside(field.outline, x, z) || edgeDistance(field.outline, x, z) < 0.25) continue;
      all++;
      if (patches.some((p) => {
        const [dx, dz] = [x - p.x, z - p.z];
        const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
        const half = (PATCH / 2) * p.size + 0.12;
        return Math.abs(c * dx - s * dz) < half && Math.abs(s * dx + c * dz) < half;
      })) green++;
    }
  }
  return green / all;
};

describe('a field of rice', () => {
  // A terrace as they lie on a slope: 5 m wide, both edges swinging.
  const south = Array.from({ length: 41 }, (_, i) => [i * 1.5, 3 * Math.sin(i * 0.17) + 0.6 * Math.sin(i * 0.5)] as const);
  const bent: CropField = { crop: 'gold', outline: [...south, ...south.map(([x, z]) => [x, z - 5 - Math.sin(x * 0.1)] as const).reverse()], rows: south, y: 12, seed: 3 };

  it('is covered without holes and without rice on the bund', () => {
    const patches = plant(bent);
    expect(cover(bent, patches)).toBeGreaterThan(0.93);
    for (const p of patches) {
      expect(inside(bent.outline, p.x, p.z)).toBe(true);
      expect(p.y).toBe(12);
      // Ears hang towards the east everywhere.
      expect(Math.abs(p.yaw)).toBeLessThanOrEqual(Math.PI / 4 + 1e-6);
    }
    expect(patches.length).toBeLessThan((area(bent.outline) / PATCH ** 2) * 1.25);
  });

  it('stands the same way every time', () => expect(plant(bent)).toEqual(plant(bent)));
});

describe('the terraces of Khau Phạ', () => {
  beforeAll(async () => {
    const file = (name: string): Buffer => readFileSync(`public/${name}`);
    const assets = {
      json: async (name: string) => JSON.parse(file(name).toString()),
      binary: async (name: string) => { const b = file(name); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
    } as unknown as AssetManager;
    terraceGround.map = await TerraceMap.read(assets, 'environments/khaupha/');
  });

  it('are planted close to the road', () => {
    const fields = cropFields();
    expect(fields.length).toBeGreaterThan(300);
    let [patches, ground] = [0, 0];
    const t0 = performance.now();
    for (const f of fields) {
      patches += plant(f).length;
      ground += area(f.outline);
    }
    console.log(`${fields.length} fields, ${Math.round(ground)} m2, ${patches} patches in ${(performance.now() - t0).toFixed(0)} ms, slowest`, fields.map((f) => { const t = performance.now(); plant(f); return [Math.round(performance.now() - t), Math.round(area(f.outline)), f.outline.length]; }).sort((a, b) => b[0] - a[0]).slice(0, 6));
    // The land may change; a field without rice may not.
    expect(patches).toBeGreaterThan((ground / PATCH ** 2) * 0.8);
  });

  it('carry grass on their bunds', () => {
    const lines = bundLines();
    expect(lines.length).toBeGreaterThan(200);
    for (const { line, y } of lines) expect(line.length > 1 && Number.isFinite(y) && y > 0).toBe(true);
  });
});
