import type { Site } from '../../world/landmarks/site';
import type { Ground2 } from '../../world/plans/flora';

const CELL = 6;
/** The eight neighbours and the eight knight's moves: a path that may turn by less than 45 degrees. */
const MOVES: readonly (readonly [number, number])[] = [
  [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1],
];

/** What a metre of path costs at this slope: one in two is still climbed on steps, beyond that people walk round. */
const cost = (slope: number): number => 1 + (slope / 0.5) ** 2 + (slope > 0.6 ? 60 * (slope - 0.6) : 0);

/**
 * The way people have trodden through these places: over the land it takes the slope at an angle and turns back where that
 * runs out. Search over a grid from point to point; nothing but the heights decides where the path goes.
 */
export function findWay(site: Site, through: readonly Ground2[]): Ground2[] {
  const xs = through.map((p) => p[0]);
  const zs = through.map((p) => p[1]);
  const margin = 420;
  const x0 = Math.min(...xs) - 130;
  const z0 = Math.min(...zs) - 90;
  const nx = Math.ceil((Math.max(...xs) + margin - x0) / CELL);
  const nz = Math.ceil((Math.max(...zs) + 60 - z0) / CELL);
  const height = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) height[j * nx + i] = site.land(x0 + i * CELL, z0 + j * CELL);
  const node = ([x, z]: Ground2): number => Math.round((z - z0) / CELL) * nx + Math.round((x - x0) / CELL);
  const line: Ground2[] = [];
  for (let k = 0; k + 1 < through.length; k++) {
    const part = search(height, nx, nz, node(through[k]), node(through[k + 1]));
    line.push(...part.slice(k ? 1 : 0).map((n): Ground2 => [x0 + (n % nx) * CELL, z0 + Math.floor(n / nx) * CELL]));
  }
  // Feet round off what the grid leaves angular, but they keep the turns.
  let way = line;
  for (let pass = 0; pass < 2; pass++) {
    way = way.map((p, i): Ground2 => (i === 0 || i === way.length - 1 ? p : [(way[i - 1][0] + 2 * p[0] + way[i + 1][0]) / 4, (way[i - 1][1] + 2 * p[1] + way[i + 1][1]) / 4]));
  }
  return way;
}

/** Dijkstra with a binary heap; the field is small. */
function search(height: Float32Array, nx: number, nz: number, from: number, to: number): number[] {
  const best = new Float32Array(nx * nz).fill(Infinity);
  const before = new Int32Array(nx * nz).fill(-1);
  const heap: [number, number][] = [[0, from]];
  best[from] = 0;
  const push = (item: [number, number]): void => {
    let i = heap.push(item) - 1;
    for (; i > 0; ) {
      const up = (i - 1) >> 1;
      if (heap[up][0] <= item[0]) break;
      heap[i] = heap[up];
      i = up;
    }
    heap[i] = item;
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const item = heap.pop()!;
    if (!heap.length) return top;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= heap.length) break;
      if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
      if (heap[c][0] >= item[0]) break;
      heap[i] = heap[c];
      i = c;
    }
    heap[i] = item;
    return top;
  };
  while (heap.length) {
    const [far, n] = pop();
    if (n === to) break;
    if (far > best[n]) continue;
    const x = n % nx;
    const z = (n - x) / nx;
    for (const [dx, dz] of MOVES) {
      if (x + dx < 0 || z + dz < 0 || x + dx >= nx || z + dz >= nz) continue;
      const m = n + dz * nx + dx;
      // Nobody walks on the water.
      if (height[m] < 0.6) continue;
      const l = Math.hypot(dx, dz) * CELL;
      const total = far + l * cost(Math.abs(height[m] - height[n]) / l);
      if (total >= best[m]) continue;
      best[m] = total;
      before[m] = n;
      push([total, m]);
    }
  }
  const out = [to];
  for (let n = to; before[n] >= 0; ) out.push((n = before[n]));
  return out.reverse();
}
