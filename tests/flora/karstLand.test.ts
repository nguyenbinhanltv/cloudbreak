import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { FIELDS, SIGHTS } from '../../src/tracks/mapileng/floraPlaces';
import { streams } from '../../src/tracks/mapileng/streams';
import { RoadPath } from '../../src/world/RoadPath';
import { measurePlant, RoadField } from '../../src/world/shaders/foliageField';
import { F, Placement, type Planting } from '../../src/world/shaders/foliagePlacement';
import { standIn } from '../../src/world/shaders/foliagePlants';
import { createTerrain, flora, track } from './karstLand';

const path = new RoadPath(track);
const terrain = createTerrain(path);
const field = new RoadField(path, 60);
const shapes = flora.plants.map((k) => {
  const levels = standIn(k);
  return measurePlant(levels[0], levels[1]);
});
const run = (density = 0.5): Promise<Planting> =>
  new Placement({ plan: flora, path, terrain, sunDirection: new Vector3(-0.88, 0.29, 0.37).normalize(), water: false, density, range: 260, shapes }).run();

interface Stood {
  name: string;
  habit: string;
  x: number;
  y: number;
  z: number;
  s: number;
  d: number;
  dist: number;
  top: number;
  size: number;
}
let all: Stood[] = [];
const list = (plants: Planting): Stood[] => Array.from({ length: plants.count }, (_, i) => {
  const v = (f: F): number => plants.get(i, f);
  const { name, habit } = flora.plants[plants.kinds[i]];
  const { s, d, dist } = field.find(v(F.X), v(F.Z));
  return { name, habit, x: v(F.X), y: v(F.Y), z: v(F.Z), s, d, dist, size: v(F.Scale), top: v(F.Y) + shapes[plants.kinds[i]].top * v(F.Scale) * v(F.Stretch) };
});
const near = (name: string, x: number, z: number, r: number): number => all.filter((t) => t.name === name && Math.hypot(t.x - x, t.z - z) < r).length;

describe('the plants of Mã Pì Lèng on a rough land', () => {
  beforeAll(async () => {
    all = list(await run());
  }, 240_000);

  it('uses every kind it loads', () => {
    const many = Object.fromEntries(flora.plants.map((k) => [k.name, all.filter((t) => t.name === k.name).length]));
    if (process.env.SHOW) process.stderr.write(`${all.length} ${JSON.stringify(many)}\n`);
    for (const [name, n] of Object.entries(many)) expect(n, name).toBeGreaterThan(0);
  });

  it('is a dry land: trees only where a farmer or a cleft protects them', () => {
    const tall = all.filter((t) => ['sa_moc', 'sa_moc2', 'hemlock', 'nghien', 'stone_oak'].includes(t.name));
    expect(tall.length).toBeLessThan(300);
    for (const [x, z, r] of [[600, -250, 30], [672, -284, 36], [1290, 330, 34], [-60, 60, 21]]) expect(near('nghien', x, z, r) + near('stone_oak', x, z, r), `copse at ${x}, ${z}`).toBeGreaterThanOrEqual(4);
    const hemlocks = all.filter((t) => t.name === 'hemlock');
    expect(hemlocks.length).toBeGreaterThanOrEqual(26);
    expect(hemlocks.length).toBeLessThanOrEqual(40);
    expect(near('stone_oak', 174, -92, 6)).toBe(1);
    // One or two fruit trees for each plot.
    const plums = all.filter((t) => t.name === 'plum_autumn').length;
    expect(plums).toBeGreaterThanOrEqual(9);
    expect(plums).toBeLessThanOrEqual(16);
    // The broad leaves of the damp ravine stay beside its brook and the shaded bends of the road there.
    const { course } = streams.streams[0];
    const toBrook = (x: number, z: number): number => Math.min(...course.slice(1).map(([bx, bz], i) => {
      const [ax, az] = course[i];
      const k = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
      return Math.hypot(ax + (bx - ax) * k - x, az + (bz - az) * k - z);
    }));
    for (const t of all.filter((q) => q.name === 'bush_A' || q.name === 'fern_bush')) if (t.s < 1820 || t.s > 2040) expect(toBrook(t.x, t.z), `${t.name} at s ${Math.round(t.s)}`).toBeLessThan(17);
  });

  it('puts the three crooked trees where one remembers them', () => {
    const at = { x: 0, y: 0, z: 0 };
    for (const [s, sign, name] of [[1352, 1, 'crag_tree'], [2050, -1, 'crag_tree'], [2443, -1, 'crag_tree2']] as const) {
      path.toWorld(s, sign * 8, at);
      expect(near(name, at.x, at.z, 6), `tree at s ${s}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('sows the fields and nothing tall in front of the last ones', () => {
    for (const f of FIELDS) {
      const inside = all.filter((t) => t.s > f.from && t.s < f.to && (f.side === 'right' ? t.d : -t.d) > f.near - 1 && (f.side === 'right' ? t.d : -t.d) < f.far + 1);
      const beds = inside.filter((t) => t.name.startsWith(f.crop === 'maize' ? 'corn' : 'buckwheat'));
      expect(beds.length / (((f.to - f.from) * (f.far - f.near)) / 100), `${f.crop} at s ${f.from}`).toBeGreaterThan(f.crop === 'maize' ? 1.5 : 4);
    }
    for (const t of all) if (t.d > 0 && t.d < 13 && t.s > 3075 && t.s < 3425) expect(shapes[flora.plants.findIndex((k) => k.name === t.name)].top * t.size, `${t.name} at s ${Math.round(t.s)}`).toBeLessThan(1.7);
  });

  it('keeps the road free', () => {
    for (const t of all) {
      const half = path.lookup(t.d < 0 ? path.halfLeft : path.halfRight, t.s) + track.shoulder;
      if (t.habit === 'tree') expect(t.dist, `${t.name} at s ${Math.round(t.s)}, d ${t.d.toFixed(1)}`).toBeGreaterThan(half + 0.3);
      else expect(t.dist, `${t.name} at s ${Math.round(t.s)}, d ${t.d.toFixed(1)}`).toBeGreaterThan(half - 0.75);
    }
  });

  it('leaves the depth, the gate and Ngọn Bút in sight', () => {
    const eye = { x: 0, y: 0, z: 0 };
    let below = 0;
    for (const t of all) {
      // Over the parapet of the great balcony.
      if (t.d < 0 && t.dist < 45 && t.s > 1362 && t.s < 1650) {
        below++;
        path.toWorld(t.s, 0, eye);
        expect(t.top - eye.y, `${t.name} at s ${Math.round(t.s)}, d ${t.d.toFixed(1)}`).toBeLessThan(1.6);
      }
    }
    expect(below).toBeGreaterThan(15);
    for (const g of SIGHTS) {
      for (let s = g.from; s <= g.to; s += 30) {
        path.toWorld(s, 0, eye);
        const [ex, ey, ez] = [eye.x, eye.y + 1.6, eye.z];
        const far = Math.hypot(g.x - ex, g.z - ez);
        for (const t of all) {
          const along = ((t.x - ex) * (g.x - ex) + (t.z - ez) * (g.z - ez)) / far;
          if (along < 12 || along > far - g.radius - 20) continue;
          const beside = Math.abs((t.x - ex) * (g.z - ez) - (t.z - ez) * (g.x - ex)) / far;
          if (beside > g.radius * (along / far) * 0.6) continue;
          const line = ey + ((g.y - ey) * along) / far;
          // Where the ground itself is in the way, grass on it changes nothing.
          if (terrain.heightAt(t.x, t.z) > line - 0.3) continue;
          expect(t.top, `${t.name} at ${Math.round(t.x)}, ${Math.round(t.z)} before (${g.x}, ${g.z}) from s ${s}`).toBeLessThan(line + 0.5 + 0.02 * along);
        }
      }
    }
  });

  it('comes out the same every time, and lighter on weaker machines', async () => {
    const [a, b] = [await run(0.3), await run(0.3)];
    expect(b.count).toBe(a.count);
    expect(b.values.subarray(0, b.count * 18)).toEqual(a.values.subarray(0, a.count * 18));
    expect(a.count).toBeLessThan(all.length);
  }, 240_000);
});
