import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { RoadPath } from '../../src/world/RoadPath';
import { measurePlant, RoadField } from '../../src/world/shaders/foliageField';
import { F, Placement, type Planting } from '../../src/world/shaders/foliagePlacement';
import { standIn } from '../../src/world/shaders/foliagePlants';
import { createTerrain, flora, track } from './cloudForest';

const path = new RoadPath(track);
const field = new RoadField(path, 60);
const shapes = flora.plants.map((k) => {
  const levels = standIn(k);
  return measurePlant(levels[0], levels[1]);
});
let plants: Planting;
/** All plants of these kinds, with their place. */
function* standing(want: (habit: string, name: string) => boolean): Generator<{ name: string; x: number; y: number; z: number; s: number; d: number; dist: number; top: number }> {
  for (let i = 0; i < plants.count; i++) {
    const kind = flora.plants[plants.kinds[i]];
    if (!want(kind.habit, kind.name)) continue;
    const v = (f: F): number => plants.get(i, f);
    const [x, y, z] = [v(F.X), v(F.Y), v(F.Z)];
    const { s, d, dist } = field.find(x, z);
    yield { name: kind.name, x, y, z, s, d, dist, top: y + shapes[plants.kinds[i]].top * v(F.Scale) * v(F.Stretch) };
  }
}

describe('the plants of Ô Quy Hồ on a rough land', () => {
  beforeAll(async () => {
    plants = await new Placement({ plan: flora, path, terrain: createTerrain(path), sunDirection: new Vector3(0.93, 0.12, 0.35).normalize(), water: false, density: 0.5, range: 260, shapes }).run();
  }, 120_000);

  it('uses every kind it loads', () => {
    flora.plants.forEach((k, i) => expect(plants.kinds.subarray(0, plants.count).includes(i), k.name).toBe(true));
  });

  it('has a dense wood in the fog and none on the ridge', () => {
    let [forest, right, high] = [0, 0, 0];
    for (const t of standing((habit) => habit === 'tree')) {
      if (t.s < 1300 && t.dist < 60) forest++;
      if (t.s > 1480 && t.s < 2350 && t.d > 0 && t.dist < 150) right++;
      if (t.y > 460) high++;
    }
    expect(forest / (1440 * 0.12)).toBeGreaterThan(10);
    expect(right).toBe(0);
    expect(high).toBe(0);
  });

  it('puts the trees one remembers where the document wants them', () => {
    const at = (name: string, x: number, z: number, r: number): number => [...standing((_, n) => n === name)].filter((t) => Math.hypot(t.x - x, t.z - z) < r).length;
    for (const [x, z] of [[-386, -1061], [-271, -1094], [-420, -1007]]) expect(at('snag', x, z, 8), `snag at ${x}, ${z}`).toBe(1);
    expect(at('tsuga', 495, -1384, 3)).toBe(1);
    for (const [x, z] of [[477, -117], [614, 118], [717, 282]]) expect(at('tsuga', x, z, 11), `hemlocks at ${x}, ${z}`).toBeGreaterThanOrEqual(3);
    // Nine round the houses, and the row on the bank of the last straight, behind the ditch.
    expect(at('dao_rung', 510, 90, 75)).toBeGreaterThanOrEqual(15);
    for (const t of standing((_, n) => n === 'dao_rung')) if (t.s > 3950 && t.s < 4190) expect(Math.abs(t.d), `peach tree at s ${t.s.toFixed(0)}`).toBeGreaterThan(10.5);
    expect(at('fern_tree', -250, -649, 34)).toBeGreaterThan(5);
    expect(at('fern_tree', -430, -818, 34)).toBeGreaterThan(5);
  });

  it('keeps the bowl and the clouds in sight along the ridge', () => {
    const eye = { x: 0, y: 0, z: 0 };
    for (const t of standing(() => true)) {
      if (t.d < 0 || t.dist > 40 || t.s < 1712 || t.s > 2220) continue;
      path.toWorld(t.s, 0, eye);
      expect(t.top - eye.y, `${t.name} at s ${Math.round(t.s)}, d ${t.d.toFixed(1)}`).toBeLessThan(2.4);
    }
  });
});
