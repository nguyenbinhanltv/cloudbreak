import { describe, expect, it } from 'vitest';
import { splitMesh, triangulate } from '../../src/world/shaders/terrainMesh';

function randomPoints(n: number, size: number, seed: number): [Float32Array, Float32Array] {
  let s = seed;
  const next = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // Snapped to eighths, like the points of the baked land, with a regular part full of cocircular points.
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const seen = new Set<string>();
  for (let i = 0; i < n; i++) {
    do {
      x[i] = i % 5 === 0 ? Math.round(next() * 100) * 2 : Math.round(next() * size * 8) / 8;
      y[i] = i % 5 === 0 ? Math.round(next() * 100) * 2 : Math.round(next() * size * 8) / 8;
    } while (seen.has(`${x[i]},${y[i]}`));
    seen.add(`${x[i]},${y[i]}`);
  }
  x.set([0, size, size, 0]);
  y.set([0, 0, size, size]);
  return [x, y];
}

describe('triangulate', () => {
  it('covers the square exactly once', () => {
    const size = 1000;
    const [x, y] = randomPoints(20000, size, 7);
    const t = triangulate(x, y);
    let sum = 0;
    let negative = 0;
    for (let k = 0; k < t.length; k += 3) {
      const [a, b, c] = [t[k], t[k + 1], t[k + 2]];
      const area = ((x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a])) / 2;
      if (area < 0) negative++;
      sum += Math.abs(area);
    }
    expect(sum).toBeCloseTo(size * size, 1);
    expect(negative === 0 || negative === t.length / 3).toBe(true);
    expect(new Set(t).size).toBe(20000);
  });

  it('leaves no point inside the circle of a triangle', () => {
    const [x, y] = randomPoints(600, 300, 3);
    const t = triangulate(x, y);
    let worst = 0;
    for (let k = 0; k < t.length; k += 3) {
      const [a, b, c] = [t[k], t[k + 1], t[k + 2]];
      const d = 2 * (x[a] * (y[b] - y[c]) + x[b] * (y[c] - y[a]) + x[c] * (y[a] - y[b]));
      const sq = (i: number): number => x[i] * x[i] + y[i] * y[i];
      const cx = (sq(a) * (y[b] - y[c]) + sq(b) * (y[c] - y[a]) + sq(c) * (y[a] - y[b])) / d;
      const cy = (sq(a) * (x[c] - x[b]) + sq(b) * (x[a] - x[c]) + sq(c) * (x[b] - x[a])) / d;
      const r = Math.hypot(x[a] - cx, y[a] - cy);
      for (let i = 0; i < x.length; i++) worst = Math.max(worst, (r - Math.hypot(x[i] - cx, y[i] - cy)) / r);
    }
    expect(worst).toBeLessThan(1e-6);
  });
});

describe('splitMesh', () => {
  it('keeps every triangle and respects the limits', () => {
    const [x, z] = randomPoints(8000, 2000, 5);
    const y = x.map((v, i) => Math.sin(v / 90) * 20 + z[i] * 0.01);
    const t = triangulate(x, z);
    const key = (k: number, a: Uint32Array): string => [a[k], a[k + 1], a[k + 2]].sort((p, q) => p - q).join();
    const before = new Set(Array.from({ length: t.length / 3 }, (_, k) => key(k * 3, t)));
    const pieces = splitMesh(t, x, y, z, 900, () => 700);
    const after = new Set(Array.from({ length: t.length / 3 }, (_, k) => key(k * 3, t)));
    expect(after).toEqual(before);
    expect(pieces.reduce((s, p) => s + p.count, 0)).toBe(t.length);
    let end = 0;
    for (const p of pieces) {
      expect(p.start).toBe(end);
      end += p.count;
      expect(p.count / 3).toBeLessThanOrEqual(900);
    }
  });
});
