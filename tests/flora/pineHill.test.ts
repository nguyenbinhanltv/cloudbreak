import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { RoadPath } from '../../src/world/RoadPath';
import { measurePlant, RoadField } from '../../src/world/shaders/foliageField';
import { F, Placement, type Planting } from '../../src/world/shaders/foliagePlacement';
import { standIn } from '../../src/world/shaders/foliagePlants';
import { createTerrain, flora, track } from './pineHill';

const path = new RoadPath(track);
const shapes = flora.plants.map((k) => {
  const levels = standIn(k);
  return measurePlant(levels[0], levels[1]);
});
const plant = (water = false): Promise<Planting> =>
  new Placement({
    plan: flora, path, terrain: createTerrain(path), sunDirection: new Vector3(0.6, 0.7, 0.2).normalize(), water, density: 0.5, range: 260,
    shapes,
  }).run();

describe('a plan of another place: the pine hill', () => {
  it('plants an open wood of its own kinds, the same every time', async () => {
    const [a, b] = [await plant(), await plant()];
    expect(b.count).toBe(a.count);
    expect(b.values.subarray(0, b.count * 18)).toEqual(a.values.subarray(0, a.count * 18));
    const many = flora.plants.map((_, k) => a.kinds.subarray(0, a.count).filter((q) => q === k).length);
    // Every kind the plan loads is really used.
    flora.plants.forEach((k, i) => expect(many[i], k.name).toBeGreaterThan(0));
    const pines = many.slice(0, 5).reduce((n, q) => n + q, 0);
    expect(pines).toBeGreaterThan(500);
    expect(a.count).toBeGreaterThan(pines * 4);
  }, 60_000);

  it('takes the windows from the views of the track', async () => {
    const plants = await plant();
    const field = new RoadField(path, 60);
    const eye = new Vector3();
    let near = 0;
    for (let i = 0; i < plants.count; i++) {
      const v = (f: F): number => plants.get(i, f);
      const { s, d, dist } = field.find(v(F.X), v(F.Z));
      if (d < 0 || dist > 40 || s < 490 || s > 600) continue;
      near++;
      path.toWorld(s, 0, eye);
      const top = v(F.Y) + shapes[plants.kinds[i]].top * v(F.Scale) * v(F.Stretch);
      expect(top - eye.y, `${flora.plants[plants.kinds[i]].name} at s ${Math.round(s)}, d ${d.toFixed(1)}`).toBeLessThan(2.4);
    }
    expect(near).toBeGreaterThan(50);
  }, 60_000);
});
