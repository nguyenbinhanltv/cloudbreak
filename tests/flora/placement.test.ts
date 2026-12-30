import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HaiVan } from '../../src/tracks/HaiVan';
import { RoadPath } from '../../src/world/RoadPath';
import type { TerrainQuery } from '../../src/world/types';
import { flora } from '../../src/tracks/haivan/flora';
import { measurePlant, RoadField } from '../../src/world/shaders/foliageField';
import { F, Placement, type Planting } from '../../src/world/shaders/foliagePlacement';
import { standIn } from '../../src/world/shaders/foliagePlants';
import { pine } from '../../src/world/shaders/foliageSets/pine';

const path = new RoadPath(HaiVan);
const field = new RoadField(path, 400);
/** A wooded slope that rises to the left of the road and falls to the right of it. */
const terrain: TerrainQuery = {
  heightAt: (x, z) => {
    const { s, d } = field.find(x, z);
    return path.y[Math.min(path.count - 1, Math.max(0, Math.round(s - path.sMin)))] - d * 0.4;
  },
  normalAt: (_x, _z, out) => out.set(0.37, 0.93, 0),
  masksAt: (_x, _z, out) => Object.assign(out, { forest: 0.8, rock: 0, sand: 0, flow: 0.1 }),
};
const meshes = flora.plants.map((k) => standIn(k));
const plant = (): Promise<Planting> =>
  new Placement({ plan: flora, path, terrain, sunDirection: new Vector3(0.92, 0.36, 0.13).normalize(), water: true, density: 0.4, range: 60, shapes: meshes.map((m) => measurePlant(m[0], m[1])) }).run();

describe('planting along the road', () => {
  it('is the same every time', async () => {
    const [a, b] = [await plant(), await plant()];
    expect(a.count).toBeGreaterThan(5000);
    expect(b.count).toBe(a.count);
    expect(b.kinds.subarray(0, b.count)).toEqual(a.kinds.subarray(0, a.count));
    expect(b.values.subarray(0, b.count * 18)).toEqual(a.values.subarray(0, a.count * 18));
  }, 60_000);

  it('keeps the space between the barriers free from 0.6 m to 5 m above the road', async () => {
    const plants = await plant();
    const at = new Vector3();
    const inside: string[] = [];
    let checked = 0;
    for (let i = 0; i < plants.count; i++) {
      const v = (f: F): number => plants.get(i, f);
      const kind = plants.kinds[i];
      const { s, dist } = field.find(v(F.X), v(F.Z));
      if (dist > 24 || s < path.sMin + 6 || s > path.sMax - 6) continue;
      checked++;
      const p = meshes[kind][0].getAttribute('position');
      const c = Math.cos(v(F.Yaw));
      const n = Math.sin(v(F.Yaw));
      const scale = v(F.Scale);
      let worst = 0;
      for (let j = 0; j < p.count; j++) {
        const y = p.getY(j) * scale * v(F.Stretch);
        const x = (c * p.getX(j) + n * p.getZ(j)) * scale + v(F.LeanX) * y;
        const z = (c * p.getZ(j) - n * p.getX(j)) * scale + v(F.LeanZ) * y;
        const q = field.find(v(F.X) + x, v(F.Z) + z);
        const side = q.d < 0 ? -1 : 1;
        const face = path.lookup(side < 0 ? path.halfLeft : path.halfRight, q.s) + path.def.shoulder;
        path.toWorld(q.s, q.d, at);
        const height = v(F.Y) + y + x * v(F.SlopeX) + z * v(F.SlopeZ) - at.y;
        if (height > 0.6 && height < 5) worst = Math.max(worst, face - Math.abs(q.d));
      }
      if (worst > 0.08) inside.push(`${flora.plants[kind].name} at s ${Math.round(s)}: ${worst.toFixed(2)} m`);
    }
    expect(checked).toBeGreaterThan(3000);
    expect(inside).toEqual([]);
  }, 60_000);
});

describe('a planted field', () => {
  const [w, h, rows, every] = [40, 24, 1.5, 0.8];
  const outline = [[300, 0], [300 + w, 0], [300 + w, h], [300, h]] as const;
  const plantField = (heading?: number, loose = 0): Promise<Planting> =>
    new Placement({
      plan: { plants: pine, compose: (kit) => kit.field({ outline, rows, every, size: [1, 1], heading, loose, seed: 5, kind: (x) => (x < 310 ? null : 'straw') }) },
      path, terrain, sunDirection: new Vector3(0, 1, 0), water: false, density: 1, range: 60,
      shapes: pine.map((k) => measurePlant(standIn(k)[0], standIn(k)[1])),
    }).run();

  it('stands in rows of the given distance, only inside its outline and where the plan wants it', async () => {
    const plants = await plantField(90);
    // Rows run along x here, so every z belongs to one of 16 rows.
    const lines = new Set<string>();
    for (let i = 0; i < plants.count; i++) {
      const [x, z] = [plants.get(i, F.X), plants.get(i, F.Z)];
      expect(x).toBeGreaterThanOrEqual(310);
      expect(x).toBeLessThanOrEqual(300 + w);
      lines.add(z.toFixed(2));
    }
    expect(lines.size).toBe(h / rows);
    expect(plants.count).toBeGreaterThan(((w - 10) * h) / rows / every - 40);
    expect(plants.count).toBeLessThan(((w - 10) * h) / rows / every + 40);
  });

  it('runs level along the slope when no heading is given', async () => {
    const plants = await plantField();
    // The test land rises towards x: level rows run along z.
    const lines = new Set<string>();
    for (let i = 0; i < plants.count; i++) lines.add(plants.get(i, F.X).toFixed(2));
    expect(lines.size).toBe(Math.round((w - 10) / rows));
  });
});

it('leaves ground free that the plan works out from the road', async () => {
  const at = new Vector3();
  path.toWorld(900, 30, at);
  const beside = (keep: boolean): Promise<Planting> =>
    new Placement({
      plan: {
        plants: pine,
        keepClear: (road) => {
          expect(road).toBe(path);
          return keep ? [{ shape: 'disc', x: at.x, z: at.z, radius: 6 }] : [];
        },
        compose: async (kit) => void kit.plant('pine_young', at.x, at.z, 1, kit.random(1)),
      },
      path, terrain, sunDirection: new Vector3(0, 1, 0), water: false, density: 1, range: 60,
      shapes: pine.map((k) => measurePlant(standIn(k)[0], standIn(k)[1])),
    }).run();
  expect((await beside(false)).count).toBe(1);
  expect((await beside(true)).count).toBe(0);
});
