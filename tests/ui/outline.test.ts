import { describe, expect, it } from 'vitest';
import { layoutPlan, regionEnds } from '../../src/ui/outline';

const numbers = (path: string): [number, number][] => [...path.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe('layoutPlan', () => {
  const road: [number, number][] = [[0.9, 0.1], [0.7, 0.2], [0.8, 0.5], [0.4, 0.6], [0.2, 0.95]];

  it('lays the road level, start on the left', () => {
    const plan = layoutPlan(road, 1000, 240, 16)!;
    expect(plan.start[1]).toBeCloseTo(plan.finish[1], 6);
    expect(plan.start[0]).toBeLessThan(plan.finish[0]);
  });

  it('keeps every point inside the box', () => {
    for (const [width, height] of [[1000, 240], [300, 300], [120, 400]]) {
      for (const [x, y] of numbers(layoutPlan(road, width, height, 16)!.path)) {
        expect(x).toBeGreaterThanOrEqual(15.9);
        expect(x).toBeLessThanOrEqual(width - 15.9);
        expect(y).toBeGreaterThanOrEqual(15.9);
        expect(y).toBeLessThanOrEqual(height - 15.9);
      }
    }
  });

  it('does not stretch the road', () => {
    const plan = numbers(layoutPlan(road, 1000, 240)!.path);
    const ratio = (p: readonly (readonly number[])[]): number =>
      Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) / Math.hypot(p[4][0] - p[0][0], p[4][1] - p[0][1]);
    expect(ratio(plan)).toBeCloseTo(ratio(road), 2);
  });

  it('leaves a circuit the way it is drawn', () => {
    const square: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0.05]];
    const plan = numbers(layoutPlan(square, 100, 100)!.path);
    expect(plan[0][1]).toBeCloseTo(plan[1][1], 1);
  });

  it('has nothing to draw for a road that is not built yet', () => {
    expect(layoutPlan([], 100, 100)).toBeNull();
    expect(layoutPlan([[0, 0]], 100, 100)).toBeNull();
  });
});

describe('regionEnds', () => {
  it('finds both ends of a pass', () => {
    expect(regionEnds('Đà Nẵng → Lăng Cô')).toEqual(['Đà Nẵng', 'Lăng Cô']);
    expect(regionEnds('Đồng Văn – Mèo Vạc')).toEqual(['Đồng Văn', 'Mèo Vạc']);
  });

  it('gives up on anything else', () => {
    expect(regionEnds('Hà Giang')).toBeNull();
    expect(regionEnds('')).toBeNull();
  });
});
