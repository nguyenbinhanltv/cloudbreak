import { createHash } from 'node:crypto';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HaiVan } from '../../src/tracks/HaiVan';
import { flora } from '../../src/tracks/haivan/flora';
import { RoadPath } from '../../src/world/RoadPath';
import { measurePlant, RoadField } from '../../src/world/shaders/foliageField';
import { Placement } from '../../src/world/shaders/foliagePlacement';
import { standIn } from '../../src/world/shaders/foliagePlants';
import type { TerrainQuery } from '../../src/world/types';

/** Uneven land with every kind of ground, so that each rule of the composition has something to decide. */
const wave = (x: number, y: number): number => 0.5 + 0.5 * Math.sin(x * 1.7 + Math.sin(y * 2.3) * 1.3) * Math.cos(y * 1.1 + Math.sin(x * 0.7));
function land(path: RoadPath): TerrainQuery {
  const field = new RoadField(path, 500);
  return {
    heightAt: (x, z) => {
      const { s, d } = field.find(x, z);
      return path.y[Math.min(path.count - 1, Math.max(0, Math.round(s - path.sMin)))] - Math.sign(d) * Math.min(Math.abs(d), 400) * 0.33 + 9 * wave(x / 60, z / 60) - 4.5;
    },
    normalAt: (x, z, out) => out.set(0.6 * wave(x / 90, z / 70), 0.9, 0.5 * wave(z / 90, x / 50) - 0.25).normalize(),
    masksAt: (x, z, out) => Object.assign(out, { forest: wave(x / 130, z / 110) ** 0.5, rock: wave(x / 40 + 3, z / 45) ** 4, sand: wave(x / 200, z / 300 + 5) ** 9, flow: wave(x / 35, z / 80) ** 3 }),
  };
}

describe('the plants of Hải Vân', () => {
  // Taken from the planting as it was when its places still stood in the engine. A new hash means that the plants of the
  // finished track moved: only change it on purpose.
  it.each([
    [1, 1150, 245968, '97fe64413e6d0953', '9cccc1ccb220a63c'],
    [0.3, 620, 141591, '48dd04428335894d', '2c63159a173f2f32'],
  ])('stand where they always stood at density %d', async (density, range, count, kinds, values) => {
    const path = new RoadPath(HaiVan);
    const shapes = flora.plants.map((k) => {
      const levels = standIn(k);
      return measurePlant(levels[0], levels[1]);
    });
    const sunDirection = new Vector3(0.9244948859623155, 0.35836794954530027, 0.12992928295123593);
    const plants = await new Placement({ plan: flora, path, terrain: land(path), sunDirection, water: true, density, range, shapes }).run();
    const hash = (a: Uint8Array | Float32Array): string => createHash('sha256').update(new Uint8Array(a.buffer, 0, a.byteLength)).digest('hex').slice(0, 16);
    expect(plants.count).toBe(count);
    expect(hash(plants.kinds.slice(0, plants.count))).toBe(kinds);
    // -0 and 0 are the same place.
    expect(hash(plants.values.slice(0, plants.count * 18).map((v) => v + 0))).toBe(values);
  }, 60_000);
});
