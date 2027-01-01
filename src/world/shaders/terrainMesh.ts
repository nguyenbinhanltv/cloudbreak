/** Delaunay triangulation and the split of a large mesh into pieces for frustum culling. No DOM. */
import { atOnce, type Steps } from '../../core/pace';

const EPS = 1e-12;

/**
 * Triangulates scattered points with a radial sweep: points are added in the order of their distance from a first
 * triangle, each new one is joined to the visible part of the hull, and edges are flipped until every circle is empty.
 * Returns vertex indices, three per triangle, all turning the same way.
 */
export const triangulate = (xs: Float32Array | Float64Array, ys: Float32Array | Float64Array): Uint32Array => atOnce(triangulating(xs, ys));

/** The same in steps. */
export function* triangulating(xs: Float32Array | Float64Array, ys: Float32Array | Float64Array): Steps<Uint32Array> {
  const n = xs.length;
  if (n < 3) return new Uint32Array(0);
  const area = (a: number, b: number, c: number): number => (ys[a] - ys[c]) * (xs[b] - xs[c]) - (xs[a] - xs[c]) * (ys[b] - ys[c]);

  // First triangle: a point near the middle, its nearest neighbour, and the third point with the smallest circle.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (ys[i] < minY) minY = ys[i];
    if (ys[i] > maxY) maxY = ys[i];
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const nearest = (x: number, y: number, skip: number): number => {
    let best = Infinity;
    let index = -1;
    for (let i = 0; i < n; i++) {
      if (i === skip) continue;
      const d = (xs[i] - x) ** 2 + (ys[i] - y) ** 2;
      if (d < best && d > 0) {
        best = d;
        index = i;
      }
    }
    return index;
  };
  yield;
  const i0 = nearest(midX, midY, -1);
  let i1 = nearest(xs[i0], ys[i0], i0);
  let i2 = -1;
  let smallest = Infinity;
  for (let i = 0; i < n; i++) {
    if (i === i0 || i === i1) continue;
    const r = circle(xs[i1] - xs[i0], ys[i1] - ys[i0], xs[i] - xs[i0], ys[i] - ys[i0])[2];
    if (r < smallest) {
      smallest = r;
      i2 = i;
    }
  }
  if (!Number.isFinite(smallest)) return new Uint32Array(0);
  if (area(i0, i1, i2) < 0) [i1, i2] = [i2, i1];
  const [ox, oy] = circle(xs[i1] - xs[i0], ys[i1] - ys[i0], xs[i2] - xs[i0], ys[i2] - ys[i0]);
  const cx = xs[i0] + ox;
  const cy = ys[i0] + oy;

  yield;
  const distance = new Float64Array(n);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    distance[i] = (xs[i] - cx) ** 2 + (ys[i] - cy) ** 2;
    order[i] = i;
  }
  order.sort((a, b) => distance[a] - distance[b]);

  const triangles = new Uint32Array(Math.max(1, 2 * n - 5) * 3);
  const twin = new Int32Array(triangles.length);
  let count = 0;
  const hashSize = Math.ceil(Math.sqrt(n));
  const hullPrev = new Uint32Array(n);
  const hullNext = new Uint32Array(n);
  /** Half-edge that lies on the hull and starts at this point. */
  const hullEdge = new Uint32Array(n);
  const hullHash = new Int32Array(hashSize).fill(-1);
  const hashOf = (x: number, y: number): number => {
    const dx = x - cx;
    const dy = y - cy;
    const p = dx / (Math.abs(dx) + Math.abs(dy) || 1);
    return Math.floor(((dy > 0 ? 3 - p : 1 + p) / 4) * hashSize) % hashSize;
  };
  const link = (a: number, b: number): void => {
    twin[a] = b;
    if (b !== -1) twin[b] = a;
  };
  const add = (a: number, b: number, c: number, ta: number, tb: number, tc: number): number => {
    const t = count;
    triangles[t] = a;
    triangles[t + 1] = b;
    triangles[t + 2] = c;
    link(t, ta);
    link(t + 1, tb);
    link(t + 2, tc);
    count += 3;
    return t;
  };

  const stack = new Uint32Array(1024);
  let hullStart = i0;
  /** Flips the edge `a` and everything behind it until the circles are empty again. Returns the last edge next to the new point. */
  const settle = (first: number): number => {
    let a = first;
    let depth = 0;
    let ar = 0;
    for (;;) {
      const b = twin[a];
      const a0 = a - (a % 3);
      ar = a0 + ((a + 2) % 3);
      if (b === -1) {
        if (depth === 0) break;
        a = stack[--depth];
        continue;
      }
      const b0 = b - (b % 3);
      const al = a0 + ((a + 1) % 3);
      const bl = b0 + ((b + 2) % 3);
      const p0 = triangles[ar];
      const pr = triangles[a];
      const pl = triangles[al];
      const p1 = triangles[bl];
      if (insideCircle(xs[p0], ys[p0], xs[pr], ys[pr], xs[pl], ys[pl], xs[p1], ys[p1])) {
        triangles[a] = p1;
        triangles[b] = p0;
        const hbl = twin[bl];
        if (hbl === -1) {
          // The flipped edge was on the hull: repair the reference to it.
          let e = hullStart;
          do {
            if (hullEdge[e] === bl) {
              hullEdge[e] = a;
              break;
            }
            e = hullPrev[e];
          } while (e !== hullStart);
        }
        link(a, hbl);
        link(b, twin[ar]);
        link(ar, bl);
        if (depth < stack.length) stack[depth++] = b0 + ((b + 1) % 3);
      } else {
        if (depth === 0) break;
        a = stack[--depth];
      }
    }
    return ar;
  };

  hullNext[i0] = hullPrev[i2] = i1;
  hullNext[i1] = hullPrev[i0] = i2;
  hullNext[i2] = hullPrev[i1] = i0;
  hullEdge[i0] = 0;
  hullEdge[i1] = 1;
  hullEdge[i2] = 2;
  hullHash[hashOf(xs[i0], ys[i0])] = i0;
  hullHash[hashOf(xs[i1], ys[i1])] = i1;
  hullHash[hashOf(xs[i2], ys[i2])] = i2;
  add(i0, i1, i2, -1, -1, -1);

  let lastX = NaN;
  let lastY = NaN;
  yield;
  for (let k = 0; k < n; k++) {
    if ((k & 1023) === 1023) yield;
    const i = order[k];
    const x = xs[i];
    const y = ys[i];
    if (Math.abs(x - lastX) <= EPS && Math.abs(y - lastY) <= EPS) continue;
    lastX = x;
    lastY = y;
    if (i === i0 || i === i1 || i === i2) continue;

    // Some hull point near this direction, then the first hull edge that the new point can see.
    let start = 0;
    const key = hashOf(x, y);
    for (let j = 0; j < hashSize; j++) {
      start = hullHash[(key + j) % hashSize];
      if (start !== -1 && start !== hullNext[start]) break;
    }
    start = hullPrev[start];
    let e = start;
    let q = hullNext[e];
    while (area(i, e, q) >= 0) {
      e = q;
      if (e === start) {
        e = -1;
        break;
      }
      q = hullNext[e];
    }
    if (e === -1) continue;
    let t = add(e, i, hullNext[e], -1, -1, hullEdge[e]);
    hullEdge[i] = settle(t + 2);
    hullEdge[e] = t;

    let next = hullNext[e];
    q = hullNext[next];
    while (area(i, next, q) < 0) {
      t = add(next, i, q, hullEdge[i], -1, hullEdge[next]);
      hullEdge[i] = settle(t + 2);
      hullNext[next] = next;
      next = q;
      q = hullNext[next];
    }
    if (e === start) {
      q = hullPrev[e];
      while (area(i, q, e) < 0) {
        t = add(q, i, e, -1, hullEdge[e], hullEdge[q]);
        settle(t + 2);
        hullEdge[q] = t;
        hullNext[e] = e;
        e = q;
        q = hullPrev[e];
      }
    }
    hullStart = hullPrev[i] = e;
    hullNext[e] = hullPrev[next] = i;
    hullNext[i] = next;
    hullHash[hashOf(x, y)] = i;
    hullHash[hashOf(xs[e], ys[e])] = e;
  }
  return triangles.slice(0, count);
}

/** Centre of the circle through the origin and two points, relative to the origin, and its squared radius. */
function circle(dx: number, dy: number, ex: number, ey: number): [number, number, number] {
  const bl = dx * dx + dy * dy;
  const cl = ex * ex + ey * ey;
  const d = 0.5 / (dx * ey - dy * ex);
  const x = (ey * bl - dy * cl) * d;
  const y = (dx * cl - ex * bl) * d;
  const r = x * x + y * y;
  return [x, y, Number.isFinite(r) && bl > 0 && cl > 0 ? r : Infinity];
}

function insideCircle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, px: number, py: number): boolean {
  const dx = ax - px;
  const dy = ay - py;
  const ex = bx - px;
  const ey = by - py;
  const fx = cx - px;
  const fy = cy - py;
  const ap = dx * dx + dy * dy;
  const bp = ex * ex + ey * ey;
  const cp = fx * fx + fy * fy;
  return dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) < 0;
}

export interface MeshPiece {
  /** First index and number of indices. */
  start: number;
  count: number;
  min: [number, number, number];
  max: [number, number, number];
}

/**
 * Sorts triangles into compact pieces by halving the set along its longer side again and again. Going on far below the
 * size of a piece also puts neighbours next to each other in the index buffer, which the vertex cache likes.
 * `index` is reordered in place. `widest(x, z)` limits the size of the piece around a place.
 */
export const splitMesh = (...of: Parameters<typeof splitting>): MeshPiece[] => atOnce(splitting(...of));

/** The same in steps. */
export function* splitting(
  index: Uint32Array,
  x: Float32Array,
  y: Float32Array,
  z: Float32Array,
  mostTriangles: number,
  widest: (x: number, z: number) => number,
): Steps<MeshPiece[]> {
  const n = index.length / 3;
  const cx = new Float32Array(n);
  const cz = new Float32Array(n);
  const order = new Uint32Array(n);
  for (let t = 0; t < n; t++) {
    const a = index[t * 3];
    const b = index[t * 3 + 1];
    const c = index[t * 3 + 2];
    cx[t] = (x[a] + x[b] + x[c]) / 3;
    cz[t] = (z[a] + z[b] + z[c]) / 3;
    order[t] = t;
  }
  const pieces: MeshPiece[] = [];
  const leaf = 24;
  const work: [from: number, to: number, settled: boolean][] = [[0, n, false]];
  let since = 0;
  while (work.length) {
    const [from, to, settled] = work.pop()!;
    since += to - from;
    if (since > 40000) {
      since = 0;
      yield;
    }
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let k = from; k < to; k++) {
      const t = order[k];
      if (cx[t] < x0) x0 = cx[t];
      if (cx[t] > x1) x1 = cx[t];
      if (cz[t] < z0) z0 = cz[t];
      if (cz[t] > z1) z1 = cz[t];
    }
    let done = settled;
    if (!done && to - from <= mostTriangles && Math.max(x1 - x0, z1 - z0) <= widest((x0 + x1) / 2, (z0 + z1) / 2)) {
      pieces.push({ start: from, count: to - from, min: [0, 0, 0], max: [0, 0, 0] });
      done = true;
    }
    if (to - from <= leaf) {
      if (!done) pieces.push({ start: from, count: to - from, min: [0, 0, 0], max: [0, 0, 0] });
      continue;
    }
    const mid = (from + to) >> 1;
    select(order, x1 - x0 > z1 - z0 ? cx : cz, from, to - 1, mid);
    work.push([mid, to, done], [from, mid, done]);
  }
  const sorted = new Uint32Array(index.length);
  for (let k = 0; k < n; k++) {
    const t = order[k] * 3;
    sorted[k * 3] = index[t];
    sorted[k * 3 + 1] = index[t + 1];
    sorted[k * 3 + 2] = index[t + 2];
  }
  index.set(sorted);
  yield;
  for (const p of pieces) {
    p.start *= 3;
    p.count *= 3;
    const lo: [number, number, number] = [Infinity, Infinity, Infinity];
    const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let k = p.start; k < p.start + p.count; k++) {
      const v = index[k];
      if (x[v] < lo[0]) lo[0] = x[v];
      if (x[v] > hi[0]) hi[0] = x[v];
      if (y[v] < lo[1]) lo[1] = y[v];
      if (y[v] > hi[1]) hi[1] = y[v];
      if (z[v] < lo[2]) lo[2] = z[v];
      if (z[v] > hi[2]) hi[2] = z[v];
    }
    p.min = lo;
    p.max = hi;
  }
  return pieces;
}

/** Partial sort: afterwards everything before `k` is not larger than everything after it. */
function select(order: Uint32Array, key: Float32Array, left: number, right: number, k: number): void {
  while (right > left) {
    const pivot = key[order[(left + right) >> 1]];
    let i = left;
    let j = right;
    while (i <= j) {
      while (key[order[i]] < pivot) i++;
      while (key[order[j]] > pivot) j--;
      if (i <= j) {
        const t = order[i];
        order[i] = order[j];
        order[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) right = j;
    else if (k >= i) left = i;
    else return;
  }
}
