import type { CropField, Ground2 } from './cropFields';
import { CROPS, LEAN, type TerraceMap } from './terraceData';
import { terraceGround } from './terraceGround';

/** The fields as outlines: put together from the lines that neighbours share, and handed to whoever plants or builds on them. */

/** What lies on the other side of an edge. */
export const enum Beside { Open, Same, Lower, Higher }

export interface Outline {
  field: number;
  /** Corners, counterclockwise as seen from above: the field lies on the left. */
  x: number[];
  z: number[];
  /** For the edge from corner i to corner i + 1: its neighbour, 0 = open ground. */
  beside: number[];
  /** Twice the area; negative for a hole. */
  area: number;
}

/** All outlines, the holes of a field after its outer line. */
export function outlinesOf(map: TerraceMap, wanted: (field: number) => boolean): Map<number, Outline[]> {
  const { left, right, first, px, pz } = map;
  const spot = (i: number): number => Math.round((px[i] - map.x0) * 16) * 131072 + Math.round((pz[i] - map.z0) * 16);
  /** Directed pieces by field: line number, negative (~) when it is walked backwards. */
  const pieces = new Map<number, number[]>();
  const give = (field: number, piece: number): void => {
    if (!wanted(field)) return;
    const list = pieces.get(field);
    if (list) list.push(piece);
    else pieces.set(field, [piece]);
  };
  for (let i = 0; i < left.length; i++) {
    if (left[i]) give(left[i], i);
    if (right[i]) give(right[i], ~i);
  }
  const out = new Map<number, Outline[]>();
  for (const [field, list] of pieces) {
    const starts = new Map<number, number[]>();
    for (const p of list) {
      const key = spot(p < 0 ? first[~p + 1] - 1 : first[p]);
      const q = starts.get(key);
      if (q) q.push(p);
      else starts.set(key, [p]);
    }
    const loops: Outline[] = [];
    for (const begin of list) {
      const loop: Outline = { field, x: [], z: [], beside: [], area: 0 };
      let p: number | undefined = begin;
      const origin = spot(begin < 0 ? first[~begin + 1] - 1 : first[begin]);
      while (p !== undefined) {
        const key = spot(p < 0 ? first[~p + 1] - 1 : first[p]);
        const q = starts.get(key);
        const at = q ? q.indexOf(p) : -1;
        if (at < 0) break;
        q!.splice(at, 1);
        const line = p < 0 ? ~p : p;
        const [a, b] = [first[line], first[line + 1] - 1];
        const other = p < 0 ? left[line] : right[line];
        if (p < 0) for (let i = b; i > a; i--) { loop.x.push(px[i]); loop.z.push(pz[i]); loop.beside.push(other); }
        else for (let i = a; i < b; i++) { loop.x.push(px[i]); loop.z.push(pz[i]); loop.beside.push(other); }
        const end = spot(p < 0 ? a : b);
        if (end === origin) break;
        p = starts.get(end)?.[0];
      }
      const n = loop.x.length;
      if (n < 3) continue;
      for (let i = 0, k = n - 1; i < n; k = i++) loop.area += loop.x[i] * loop.z[k] - loop.x[k] * loop.z[i];
      loops.push(loop);
    }
    loops.sort((a, b) => b.area - a.area);
    if (loops.length && loops[0].area > 8) out.set(field, loops);
  }
  return out;
}

export function besideOf(map: TerraceMap, field: number, other: number): Beside {
  if (!other) return Beside.Open;
  const d = map.y[other] - map.y[field];
  return d > 0.12 ? Beside.Higher : d < -0.12 ? Beside.Lower : Beside.Same;
}

/**
 * The outline moved inwards, edge by edge: `room(i)` metres for the edge from corner i to corner i + 1. Corners stay where the
 * two moved edges meet, or as near to it as is sensible.
 */
export function moveIn(o: Outline, room: (edge: number) => number): { x: Float64Array; z: Float64Array } {
  const n = o.x.length;
  const x = new Float64Array(n);
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n;
    const q = (i + 1) % n;
    let ax = o.x[i] - o.x[p];
    let az = o.z[i] - o.z[p];
    let bx = o.x[q] - o.x[i];
    let bz = o.z[q] - o.z[i];
    const al = Math.hypot(ax, az) || 1;
    const bl = Math.hypot(bx, bz) || 1;
    ax /= al; az /= al; bx /= bl; bz /= bl;
    // To the left of the way, seen from above with z pointing down the page.
    const [anx, anz, bnx, bnz] = [az, -ax, bz, -bx];
    const ra = room(p);
    const rb = room(i);
    const det = anx * bnz - anz * bnx;
    const cos = anx * bnx + anz * bnz;
    let dx: number;
    let dz: number;
    if (Math.abs(det) > 0.25 && cos > -0.75) {
      dx = (ra * bnz - rb * anz) / det;
      dz = (anx * rb - bnx * ra) / det;
      const l = Math.hypot(dx, dz);
      const most = Math.max(ra, rb) * 1.9 + 0.05;
      if (l > most) { dx *= most / l; dz *= most / l; }
    } else {
      const l = Math.hypot(anx + bnx, anz + bnz) || 1;
      const r = (ra + rb) / 2 / Math.max(0.4, l / 2);
      dx = ((anx + bnx) / l) * r;
      dz = ((anz + bnz) / l) * r;
    }
    x[i] = o.x[i] + dx;
    z[i] = o.z[i] + dz;
  }
  return { x, z };
}

/** Bare ground between the edge of a field and its outermost plants, metres. */
export function bareEdge(map: TerraceMap, field: number, other: number): number {
  switch (besideOf(map, field, other)) {
    case Beside.Open: return 0.58;
    case Beside.Same: return 0.3;
    case Beside.Lower: return 0.6;
    // The foot of the face above.
    case Beside.Higher: return LEAN * (map.y[other] - map.y[field]) + 0.1;
  }
}

/** How far from the road plants stand one by one. Beyond, the skin of the fields does it alone. */
export const PLANTED = 60;

/**
 * The planted beds within `reach` metres of the road, for `Crops`. Ready once the terrain is prepared, that is before
 * plants, buildings and extras are loaded.
 */
export function cropFields(reach = PLANTED): CropField[] {
  const { map } = terraceGround;
  if (!map) return [];
  const out: CropField[] = [];
  for (const [field, loops] of outlinesOf(map, (f) => map.off[f] <= reach)) {
    const o = loops[0];
    const bed = moveIn(o, (i) => bareEdge(map, field, o.beside[i]));
    const outline: Ground2[] = Array.from(bed.x, (x, i) => [x, bed.z[i]] as const);
    // Rows follow the bund on the valley side: the longest run of edges with lower ground beyond.
    const n = o.x.length;
    let best: Ground2[] = [];
    let most = 0;
    const low = o.beside.map((b) => { const k = besideOf(map, field, b); return k === Beside.Lower || k === Beside.Open; });
    const from = low.findIndex((v, i) => v && !low[(i + n - 1) % n]);
    for (let i = 0, run: Ground2[] = [], length = 0; i <= n; i++) {
      const k = ((from < 0 ? 0 : from) + i) % n;
      if (i < n && low[k]) {
        if (!run.length) run.push(outline[k]);
        const q = outline[(k + 1) % n];
        length += Math.hypot(q[0] - run[run.length - 1][0], q[1] - run[run.length - 1][1]);
        run.push(q);
      } else {
        if (length > most) { most = length; best = run; }
        run = [];
        length = 0;
      }
    }
    out.push({ crop: CROPS[map.state[field]], outline, y: map.y[field], rows: best.length > 1 ? best : Math.atan2(-Math.cos(map.rows[field]), -Math.sin(map.rows[field])), seed: field * 7919 });
  }
  return out;
}
