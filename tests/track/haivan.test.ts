import { describe, expect, it } from 'vitest';
import { HaiVan } from '../../src/tracks/HaiVan';
import { RoadPath } from '../../src/world/RoadPath';

// What every track has to keep is in tracks.test.ts. Here is what only this one promises.
const path = new RoadPath(HaiVan);
const at = (values: ArrayLike<number>, s: number): number => path.lookup(values as Parameters<RoadPath['lookup']>[0], s);

describe('Hải Vân', () => {
  it('is gentler than the rules ask', () => {
    for (let s = path.sMin; s < path.sMax - 1; s++) {
      expect(Math.abs(at(path.heading, s + 1) - at(path.heading, s))).toBeLessThan(1 / 27);
      expect(Math.abs(at(path.curvature, s + 1) - at(path.curvature, s))).toBeLessThan(0.0025);
      expect(Math.abs(at(path.y, s + 1) - at(path.y, s))).toBeLessThan(0.1);
      expect(Math.abs(at(path.grade, s + 1) - at(path.grade, s))).toBeLessThan(0.002);
    }
  });

  it('has the length and the widths of the design', () => {
    expect(HaiVan.length).toBe(3600);
    for (let s = path.sMin; s <= path.sMax; s += 5) {
      const width = at(path.halfLeft, s) + at(path.halfRight, s);
      expect(width).toBeGreaterThanOrEqual(11.9);
      expect(width).toBeLessThanOrEqual(16.1);
    }
  });

  it('leaves a clear lane of more than 8 m beside the ramp', () => {
    for (const r of HaiVan.ramps) expect(r.dMin - r.flare + at(path.halfLeft, r.from)).toBeGreaterThan(8);
  });

  it('launches the ramp smoothly and drops back to the road behind the lip', () => {
    const r = HaiVan.ramps[0];
    const middle = (r.dMin + r.dMax) / 2;
    let last = 0;
    for (let s = r.from - 2; s < r.to; s += 0.1) {
      const h = path.rampHeight(s, middle);
      expect(h).toBeGreaterThanOrEqual(last - 1e-9);
      expect(h - last).toBeLessThan(0.03);
      last = h;
    }
    expect(last).toBeCloseTo(r.height, 1);
    expect(path.rampHeight(r.to + 0.2, middle)).toBe(0);
    expect(path.rampHeight((r.from + r.to) / 2, r.dMin - r.flare - 0.1)).toBe(0);
  });
});
