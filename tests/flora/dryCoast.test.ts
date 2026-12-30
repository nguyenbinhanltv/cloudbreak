import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { QUAY, VILLAGE } from '../../src/tracks/vinhhy/layout';
import { RoadPath } from '../../src/world/RoadPath';
import { measurePlant, RoadField } from '../../src/world/shaders/foliageField';
import { F, Placement } from '../../src/world/shaders/foliagePlacement';
import { standIn } from '../../src/world/shaders/foliagePlants';
import { createTerrain, flora, track } from './dryCoast';

const path = new RoadPath(track);
const shapes = flora.plants.map((k) => {
  const levels = standIn(k);
  return measurePlant(levels[0], levels[1]);
});
const planting = new Placement({
  plan: flora, path, terrain: createTerrain(path), sunDirection: new Vector3(0.38, 0.91, -0.14).normalize(), water: true, density: 0.6, range: 420, shapes,
}).run();
const each = async (visit: (name: string, x: number, y: number, z: number, top: number) => void): Promise<void> => {
  const plants = await planting;
  for (let i = 0; i < plants.count; i++) {
    const v = (f: F): number => plants.get(i, f);
    visit(flora.plants[plants.kinds[i]].name, v(F.X), v(F.Y), v(F.Z), v(F.Y) + shapes[plants.kinds[i]].top * v(F.Scale) * v(F.Stretch));
  }
};

describe('the plants of Vĩnh Hy', () => {
  it('use every kind the plan loads', async () => {
    const found = new Set<string>();
    await each((name) => found.add(name));
    for (const { name } of flora.plants) expect(found.has(name), name).toBe(true);
  }, 120_000);

  it('leave the bay open: nothing on the left stands above the driver between the last block and the head of the bay', async () => {
    const field = new RoadField(path, 70);
    const eye = new Vector3();
    let near = 0;
    await each((name, x, y, z, top) => {
      const { s, d, dist } = field.find(x, z);
      if (d > 0 || dist > 60 || s < 2950 || s > 3520) return;
      near++;
      path.toWorld(s, 0, eye);
      expect(top - eye.y, `${name} at s ${Math.round(s)}, d ${d.toFixed(1)}, ${y.toFixed(1)}`).toBeLessThan(1.5);
    });
    expect(near).toBeGreaterThan(50);
  }, 120_000);

  it('keep off the asphalt, the houses and the quay', async () => {
    const field = new RoadField(path, 180);
    const doors = VILLAGE.houses.map((h) => {
      const p = new Vector3();
      path.toWorld(h.s, h.d + (Math.abs(h.yaw) < 0.5 ? 5 : 0), p);
      return [p.x, p.z] as const;
    });
    await each((name, x, _, z) => {
      const { s, d, dist } = field.find(x, z);
      const half = path.lookup(d < 0 ? path.halfLeft : path.halfRight, s);
      expect(dist, `${name} at s ${s.toFixed(0)}, d ${d.toFixed(1)}`).toBeGreaterThan(half);
      if (s > QUAY.from + 10 && s < QUAY.to && d < -18 && d > -29) expect.fail(`${name} on the quay at s ${s.toFixed(0)}, d ${d.toFixed(1)}`);
      if (s > 4200 && d > 14 && d < 170) for (const [hx, hz] of doors) expect(Math.hypot(hx - x, hz - z), `${name} in a house at s ${s.toFixed(0)}, d ${d.toFixed(1)}`).toBeGreaterThan(1.8);
    });
  }, 120_000);
});
