import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import type { AssetManager } from '../../src/core/AssetManager';
import { NgoanMuc } from '../../src/tracks/NgoanMuc';
import { flora } from '../../src/tracks/ngoanmuc/flora';
import { pipeY, plan } from '../../src/tracks/ngoanmuc/pipes';
import world from '../../src/tracks/ngoanmuc/world';
import { RoadPath } from '../../src/world/RoadPath';
import { measurePlant, RoadField } from '../../src/world/shaders/foliageField';
import { F, Placement } from '../../src/world/shaders/foliagePlacement';
import { standIn } from '../../src/world/shaders/foliagePlants';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

const PUBLIC = join(import.meta.dirname, '../../public');
const files = {
  json: async (p: string) => (existsSync(join(PUBLIC, p)) ? JSON.parse(readFileSync(join(PUBLIC, p), 'utf8')) : null),
  binary: async (p: string) => (existsSync(join(PUBLIC, p)) ? new Uint8Array(readFileSync(join(PUBLIC, p))).buffer : null),
} as unknown as AssetManager;

const path = new RoadPath(NgoanMuc);
const field = new RoadField(path, 200);
const terrain = new TerrainGenerator();
const shapes = flora.plants.map((k) => {
  const levels = standIn(k);
  return measurePlant(levels[0], levels[1]);
});

interface Stood { name: string; habit: string; x: number; y: number; z: number; s: number; d: number; dist: number; top: number; wide: number }
let all: Stood[] = [];
let trees: Stood[] = [];

/** What stands between two points: the land, or the crown of a tree (its upper half) or trunk. */
function blocked(a: Vector3, b: Vector3): 'land' | 'tree' | null {
  const n = Math.ceil(a.distanceTo(b) / 3);
  const p = new Vector3();
  for (let i = 1; i < n - 1; i++) {
    p.lerpVectors(a, b, i / n);
    if (terrain.heightAt(p.x, p.z) > p.y + 0.3) return 'land';
  }
  const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
  const flat = dx * dx + dz * dz;
  for (const t of trees) {
    const q = ((t.x - a.x) * dx + (t.z - a.z) * dz) / flat;
    if (q <= 0.01 || q >= 0.99) continue;
    const off = Math.hypot(a.x + dx * q - t.x, a.z + dz * q - t.z);
    const y = a.y + dy * q;
    if (off < t.wide * 0.7 && y < t.top && y > t.y + (t.top - t.y) * 0.5) return 'tree';
  }
  return null;
}
/** Eyes of the driver's camera, 2.4 m over the road. */
function eye(s: number, d = 0): Vector3 {
  const p = { x: 0, y: 0, z: 0 };
  path.toWorld(s, d, p);
  return new Vector3(p.x, p.y + 2.4, p.z);
}
const pipe = (u: number): Vector3 => {
  const [x, z] = plan(u);
  return new Vector3(x, pipeY(u) + 0.8, z);
};

describe('the plants of Ngoạn Mục on its land', () => {
  beforeAll(async () => {
    await terrain.prepare({ assets: files, path, quality: GRAPHICS.high, world });
    const plants = await new Placement({ plan: flora, path, terrain, sunDirection: new Vector3(-0.91, 0.29, 0.3).normalize(), water: false, density: 1, range: 1150, shapes }).run();
    all = Array.from({ length: plants.count }, (_, i) => {
      const v = (f: F): number => plants.get(i, f);
      const { name, habit, room } = flora.plants[plants.kinds[i]];
      const { s, d, dist } = field.find(v(F.X), v(F.Z));
      return { name, habit, x: v(F.X), y: v(F.Y), z: v(F.Z), s, d, dist, wide: room * v(F.Scale), top: v(F.Y) + shapes[plants.kinds[i]].top * v(F.Scale) * v(F.Stretch) };
    });
    trees = all.filter((t) => t.habit === 'tree');
  }, 280_000);

  it('uses every kind it loads', () => {
    const many = Object.fromEntries(flora.plants.map((k) => [k.name, all.filter((t) => t.name === k.name).length]));
    if (process.env.SHOW) process.stderr.write(`${all.length} ${JSON.stringify(many)}\n`);
    for (const [name, n] of Object.entries(many)) expect(n, name).toBeGreaterThan(0);
  });

  it('leaves the road free', () => {
    const on = all.filter((t) => t.s > path.sMin + 3 && t.s < path.sMax - 3 && t.dist < 60 && Math.abs(Math.abs(t.d) - t.dist) < 0.5
      && Math.abs(t.d) < (t.d < 0 ? path.lookup(path.halfLeft, t.s) : path.lookup(path.halfRight, t.s)));
    expect(on.map((t) => `${t.name} s ${t.s.toFixed(0)} d ${t.d.toFixed(1)}`)).toEqual([]);
  });

  it('stands on the ground', () => {
    for (const t of trees) {
      const y = terrain.heightAt(t.x, t.z);
      // Beside the road the strip of the road is the ground, not the land.
      if (t.dist > 25) expect(Math.abs(t.y - y), `${t.name} at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`).toBeLessThan(t.name === 'pine_edge' ? 9 : 2.5);
    }
  });

  it('is a wall of pines above and a rust-red wood below', () => {
    const pines = trees.filter((t) => t.name.startsWith('pine'));
    for (const side of [-1, 1]) expect(pines.filter((t) => t.s > 0 && t.s < 290 && t.d * side > 0 && t.dist < 20).length, `side ${side}`).toBeGreaterThan(60);
    const low = trees.filter((t) => t.y > 32 && t.y < 85 && t.dist < 300);
    const dry = low.filter((t) => t.name.startsWith('dry_tree'));
    if (process.env.SHOW) process.stderr.write(`low ${low.length}, dry ${dry.length}\n`);
    expect(dry.length / low.length).toBeGreaterThan(0.85);
    expect(dry.length).toBeGreaterThan(1200);
    for (const t of trees) if (t.name === 'palm_dua') expect(t.y).toBeLessThan(32);
  });

  it('hides the pipes before the hairpin and shows them after it', () => {
    const share = (stations: readonly number[], us: readonly number[], d: number): number => {
      let seen = 0;
      const by = { land: 0, tree: 0 };
      for (const s of stations) for (const u of us) {
        const b = blocked(eye(s, d), pipe(u));
        if (b) by[b]++;
        else seen++;
      }
      if (process.env.SHOW) process.stderr.write(`s ${stations.join(' ')}: seen ${seen} land ${by.land} tree ${by.tree}\n`);
      return seen / (stations.length * us.length);
    };
    const line = [-120, -95, -70, -45, 20, 45, 70, 95, 120];
    expect(share([700, 780, 860, 920, 960, 1000, 1025], line, 0)).toBeLessThan(0.12);
    expect(share([1090, 1130, 1180, 1230], line, 2)).toBeGreaterThan(0.75);
  });
});
