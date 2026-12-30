import { describe, expect, it } from 'vitest';
import { HaiVan } from '../../src/tracks/HaiVan';
import type { StreamDef } from '../../src/world/plans/streams';
import { RoadPath } from '../../src/world/RoadPath';
import { followStream, type Course } from '../../src/world/shaders/streamCourse';
import { splitWater } from '../../src/world/shaders/streamSplit';
import { RiverCourse } from '../../src/world/shaders/waterCourse';

const follow = (def: StreamDef, heightAt: (x: number, z: number) => number, path: RoadPath | null = null): Course & { said: string[] } => {
  const said: string[] = [];
  return { ...followStream(def, 1, { heightAt }, path, (text) => said.push(text)), said };
};
/** Falling towards +z with a cliff at z = 0. */
const cliff = (height: number) => (x: number, z: number): number => 200 - z * 0.12 - height * Math.min(1, Math.max(0, z / (height * 0.1))) + Math.abs(x) * 0.05;
const down: StreamDef = { course: [[0, -120], [6, -60], [0, 0], [-6, 60], [0, 120]] };

describe('streams', () => {
  it('never runs uphill, not even over bumps', () => {
    const { reaches } = follow(down, (x, z) => 100 - z * 0.1 + Math.sin(z * 0.9) * 0.3 + Math.sin(x) * 0.2);
    for (const { rows } of reaches) for (let i = 1; i < rows.length; i++) expect(rows[i].y).toBeLessThanOrEqual(rows[i - 1].y + 1e-6);
    expect(reaches.length).toBeGreaterThan(0);
  });

  it.each([5, 20, 60])('falls where the ground drops %i m', (height) => {
    const { falls } = follow(down, cliff(height));
    expect(falls).toHaveLength(1);
    const [fall] = falls;
    expect(fall.height).toBeGreaterThan(height * 0.95);
    expect(fall.dz).toBeGreaterThan(0.95);
    const { rows } = fall;
    for (let i = 1; i < rows.length; i++) expect(rows[i].y).toBeLessThan(rows[i - 1].y);
    // As fast as a body that fell so far, less what the air and the rock took.
    const free = Math.sqrt(2 * 9.81 * height);
    expect(rows[rows.length - 1].speed).toBeLessThan(Math.min(25, free * 1.1));
    expect(rows[rows.length - 1].speed).toBeGreaterThan(Math.min(12, free * 0.6));
    const { data } = splitWater(fall, 3);
    expect(data.some((v) => v > 0)).toBe(true);
  });

  it('says so when a line climbs', () => {
    expect(follow(down, (_x, z) => 100 + z * 0.1).said[0]).toContain('climbs');
    expect(follow(down, cliff(20)).said).toEqual([]);
  });

  it('makes clean steps from given heights', () => {
    const course: [number, number, number, number][] = [];
    for (let k = 0; k < 5; k++) course.push([0, k * 12, 0.6, 50 - k * 1.5], [0, k * 12 + 11.8, 0.6, 50 - k * 1.5]);
    const { falls, reaches } = follow({ kind: 'channel', course }, () => 0);
    expect(falls).toHaveLength(4);
    for (const f of falls) expect(f.height).toBeCloseTo(1.5, 1);
    expect(reaches).toHaveLength(5);
  });

  it('disappears under the road', () => {
    const path = new RoadPath(HaiVan);
    const p = path.sampleAt(900);
    const n = path.sampleAt(901);
    const l = Math.hypot(n.x - p.x, n.z - p.z);
    const [rx, rz] = [-(n.z - p.z) / l, (n.x - p.x) / l];
    const at = (d: number): [number, number] => [p.x + rx * d, p.z + rz * d];
    const { reaches } = follow({ course: [at(-40), at(0), at(40)], seek: 0 }, (x, z) => 100 - ((x - p.x) * rx + (z - p.z) * rz) * 0.1, path);
    expect(reaches.length).toBeGreaterThanOrEqual(2);
    for (const { rows } of reaches) {
      for (const row of rows) {
        const near = path.nearest(row.x, row.z, 60)!;
        const q = path.sampleAt(near.s);
        expect(Math.abs(near.d)).toBeGreaterThan(near.d < 0 ? q.halfLeft : q.halfRight);
      }
    }
  });
});

describe('river course', () => {
  it('goes through its points and knows left from right', () => {
    const course = new RiverCourse([[0, 0], [0, -500], [300, -900]]);
    expect(course.length).toBeGreaterThan(995);
    expect(course.length).toBeLessThan(1060);
    const middle = course.at(100, 0, { x: 0, z: 0, dx: 0, dz: 0 });
    const right = course.at(100, 10, { x: 0, z: 0, dx: 0, dz: 0 });
    // Heading north, the right hand is east.
    expect(middle.dz).toBeLessThan(-0.95);
    expect(right.x - middle.x).toBeCloseTo(10, 0);
  });
});
