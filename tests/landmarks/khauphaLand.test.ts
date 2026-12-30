import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AssetManager } from '../../src/core/AssetManager';
import { KhauPha } from '../../src/tracks/KhauPha';
import { FIELD, WAY } from '../../src/tracks/khaupha/egrets';
import { CIRCLES } from '../../src/tracks/khaupha/paragliders';
import { HOUSES } from '../../src/tracks/khaupha/villages';
import { RoadPath } from '../../src/world/RoadPath';
import { loadLand, sampleLand } from '../../src/world/shaders/terrainData';

/** What stands and flies in Khau Phạ, against the land as it is baked: a new bake that moves the ground away shows here. */

const assets = {
  json: async (name: string) => JSON.parse(readFileSync(`public/${name}`).toString()),
  binary: async (name: string) => {
    const b = readFileSync(`public/${name}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  },
} as unknown as AssetManager;
const path = new RoadPath(KhauPha);
let y: (x: number, z: number) => number;
const show = (text: string): void => void (process.env.SHOW && process.stderr.write(`${text}\n`));

describe('the built and the flying things of Khau Phạ on their land', () => {
  beforeAll(async () => {
    const land = (await loadLand(assets, 'environments/khaupha/'))!;
    y = (x, z) => sampleLand(land.levels, x, z);
  });

  it('gives every house ground that its yard can level', () => {
    for (const [model, x, z] of HOUSES) {
      const around = Array.from({ length: 12 }, (_, i) => y(x + 5 * Math.cos(i / 1.91), z + 5 * Math.sin(i / 1.91)));
      const range = Math.max(...around) - Math.min(...around);
      if (range > 3) show(`${model} ${x}, ${z}: ${range.toFixed(1)} m`);
      expect(range, `${model} at ${x}, ${z}`).toBeLessThan(5.5);
    }
  });

  it('flies the paragliders clear of the slopes and of the cars', () => {
    for (const c of CIRCLES) {
      const free = Array.from({ length: 48 }, (_, i) => c.y - y(c.x + c.radius * Math.cos(i / 7.64), c.z + c.radius * Math.sin(i / 7.64)));
      show(`${c.wing} ${c.x}, ${c.z}: ${Math.min(...free).toFixed(0)} to ${Math.max(...free).toFixed(0)} m above the land`);
      expect(Math.min(...free), `${c.wing} at ${c.x}, ${c.z}`).toBeGreaterThan(14);
    }
  });

  it('lifts the egrets over the road, not into it', () => {
    const ground = y(FIELD.x, FIELD.z);
    for (let k = 0; k + 1 < WAY.length; k++) {
      for (let t = 0; t < 1; t += 0.05) {
        const [x, up, z] = WAY[k].map((v, i) => v + (WAY[k + 1][i] - v) * t);
        const n = path.nearest(x, z, 60);
        const free = ground + up - Math.max(y(x, z), n && Math.abs(n.d) < 12 ? path.lookup(path.y, n.s) : -99);
        if (n && Math.abs(n.d) < 6) show(`over the road at s ${n.s.toFixed(0)}: ${free.toFixed(1)} m`);
        expect(free, `${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(5.5);
      }
    }
  });
});
