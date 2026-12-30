import type { BridgeDef } from '../../tracks/types';
import type { RoadPath } from '../RoadPath';
import type { MeshBuilder } from './MeshBuilder';

/**
 * Plain concrete bridges: the slab under the road, and upright abutment walls at the ends of an opening. Models of the place
 * may take the place of both (see BridgeDef).
 */

/** The grid of the land begins to fall this many metres before an upright abutment (UPRIGHT + 3 in blender/environments/terrain). */
export const BEHIND_WALL = 5.6;
/** The slab reaches this far beyond the barrier line. */
const LEDGE = 0.5;
const COPING = { over: 0.08, thick: 0.24, back: 0.5, up: 0.12 };

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Which station to ask for the height of the land beside `s`: close behind an upright abutment the grid cannot hold the step. */
export function firmGround(path: RoadPath, s: number, d: number): number {
  for (const b of path.def.bridges ?? []) {
    if (!b.walls) continue;
    const shift = (b.skew ?? 0) * d;
    const along = s - shift;
    if (along > b.from - BEHIND_WALL && along <= b.from + 0.01) return b.from - BEHIND_WALL + shift;
    if (along >= b.to - 0.01 && along < b.to + BEHIND_WALL) return b.to + BEHIND_WALL + shift;
  }
  return s;
}

/** Soffit, edges and ledges of the slab between the stations `from` and `to`. */
export function deck(out: MeshBuilder, path: RoadPath, b: BridgeDef, stations: readonly number[], from: number, to: number): void {
  const thick = b.deck ?? 0;
  if (thick <= 0) return;
  // Its ends rest in the abutments.
  const rest = 0.7 + Math.abs(b.skew ?? 0) * 9;
  const a = Math.max(from, b.from - rest);
  const z = Math.min(to, b.to + rest);
  if (z - a < 0.05) return;
  const list = [a, ...stations.filter((s) => s > a + 0.3 && s < z - 0.3), z];
  const p: Spot = { x: 0, y: 0, z: 0 };
  let previous: number[] | null = null;
  for (const s of list) {
    const h = path.lookup(path.heading, s);
    const right = [Math.cos(h), 0, -Math.sin(h)] as const;
    const l = -(path.lookup(path.halfLeft, s) + path.def.shoulder + LEDGE);
    const r = path.lookup(path.halfRight, s) + path.def.shoulder + LEDGE;
    const at = (d: number, drop: number, n: readonly [number, number, number], v: number, shade: number): number => {
      path.toWorld(s, d, p);
      return out.vertex(p.x, p.y - drop, p.z, n[0], n[1], n[2], s, v, shade, shade * 0.985, shade * 0.95, 0);
    };
    const left = [-right[0], 0, -right[2]] as const;
    const up = [0, 1, 0] as const;
    const down = [0, -1, 0] as const;
    const ring = [
      at(l + LEDGE - 0.2, 0.045, up, 0, 0.6), at(l, 0.045, up, 0.3, 0.92),
      at(l, 0.045, left, 0.3, 0.95), at(l, thick, left, 0.3 + thick, 0.6),
      at(l, thick, down, 0, 0.42), at(r, thick, down, r - l, 0.42),
      at(r, thick, right, 0.3 + thick, 0.6), at(r, 0.045, right, 0.3, 0.95),
      at(r, 0.045, up, 0.3, 0.92), at(r - LEDGE + 0.2, 0.045, up, 0, 0.6),
    ];
    if (previous) for (let k = 0; k < ring.length; k += 2) out.face(previous[k], previous[k + 1], ring[k + 1], ring[k], true);
    previous = ring;
  }
}

/**
 * One upright wall under the end of the opening, with wings and a coping. `strip(side)` are the last points of the ground
 * strip there, from the barrier outwards; `land` the height of the ground.
 */
export function abutment(
  out: MeshBuilder,
  path: RoadPath,
  b: BridgeDef,
  end: 'from' | 'to',
  strip: (side: -1 | 1) => { d: number; at: Spot }[],
  land: (x: number, z: number) => number,
): void {
  const turn = end === 'from' ? 1 : -1;
  const skew = b.skew ?? 0;
  const base = b[end];
  const place = (d: number, t: number): Spot => {
    const p = { x: 0, y: 0, z: 0 };
    path.toWorld(base + skew * d + turn * t, d, p);
    return p;
  };
  const h = path.lookup(path.heading, base);
  const along = [-Math.sin(h) * turn, 0, -Math.cos(h) * turn] as const;
  /** Offset, height of the top, and whether a coping runs along it (not under the slab). */
  const tops: { d: number; y: number; open: boolean }[] = [];
  const edge = { [-1]: path.lookup(path.halfLeft, base) + path.def.shoulder, 1: path.lookup(path.halfRight, base) + path.def.shoulder };
  for (const side of [-1, 1] as const) {
    const row = strip(side);
    const far = Math.max(b.wings ?? 6, Math.abs(row[row.length - 1].d) - edge[side] + 0.3);
    const list = [
      { d: side * edge[side] * 0.5, y: place(side * edge[side] * 0.5, 0).y - 0.06, open: false },
      { d: side * (edge[side] + LEDGE - 0.02), y: place(side * edge[side], 0).y - 0.06, open: false },
    ];
    for (const q of [edge[side] + LEDGE - 0.01, ...row.map((r) => Math.abs(r.d)).filter((d) => d > edge[side] + LEDGE + 0.1), edge[side] + far]) {
      // Between the points of the strip, and beyond them the ground a little further back.
      let y = 0;
      const k = row.findIndex((r) => Math.abs(r.d) >= q - 1e-3);
      if (k > 0 && k < row.length - 1) {
        const [m, n] = [row[k - 1], row[k]];
        y = m.at.y + ((n.at.y - m.at.y) * (q - Math.abs(m.d))) / Math.max(1e-3, Math.abs(n.d) - Math.abs(m.d));
      } else if (k === 0) y = row[0].at.y;
      else {
        const back = place(side * q, -BEHIND_WALL);
        y = land(back.x, back.z) + place(side * q, 0).y - back.y;
      }
      list.push({ d: side * q, y: y + COPING.up, open: true });
    }
    if (side < 0) tops.unshift(...list.reverse());
    else tops.push(...list);
  }
  const vertex = (p: Spot, y: number, n: readonly [number, number, number], u: number, v: number, c: number): number =>
    out.vertex(p.x, y, p.z, n[0], n[1], n[2], u, v, c, c * 0.985, c * 0.94, 0);
  // Seen from the opening the offsets run from right to left at the far end.
  const flip = turn > 0;
  for (let i = 0; i + 1 < tops.length; i++) {
    const [m, n] = [tops[i], tops[i + 1]];
    if (n.d - m.d < 0.03) continue;
    const pm = place(m.d, 0);
    const pn = place(n.d, 0);
    const foot = (p: Spot, d: number): number => {
      const front = place(d, 1.8);
      return Math.min(land(front.x, front.z), p.y - 0.5) - 0.9;
    };
    const [fm, fn] = [foot(pm, m.d), foot(pn, n.d)];
    const rows = [0, 0.35, 0.8, 1];
    const shade = [0.45, 0.72, 0.9, 0.82];
    for (let k = 0; k < 3; k++) {
      const q = (p: Spot, low: number, high: number, d: number, r: number): number => {
        const y = low + (high - low) * rows[r];
        return vertex(p, y, along, d, high - y, shade[r]);
      };
      out.face(q(pm, fm, m.y, m.d, k), q(pn, fn, n.y, n.d, k), q(pn, fn, n.y, n.d, k + 1), q(pm, fm, m.y, m.d, k + 1), flip);
    }
    if (!m.open || !n.open) continue;
    const front = [place(m.d, COPING.over), place(n.d, COPING.over)];
    const back = [place(m.d, -COPING.back), place(n.d, -COPING.back)];
    const lift = [m.y, n.y];
    const quad = (n4: readonly [number, number, number], a: [Spot, number, number], c: [Spot, number, number], e: [Spot, number, number], g: [Spot, number, number], c4: number): void => {
      out.face(vertex(a[0], a[1], n4, m.d, a[2], c4), vertex(c[0], c[1], n4, n.d, c[2], c4), vertex(e[0], e[1], n4, n.d, e[2], c4), vertex(g[0], g[1], n4, m.d, g[2], c4), flip);
    };
    const t = COPING.thick;
    quad([0, 1, 0], [front[0], lift[0], 0], [front[1], lift[1], 0], [back[1], lift[1], 0.6], [back[0], lift[0], 0.6], 1);
    quad(along, [front[0], lift[0] - t, 0], [front[1], lift[1] - t, 0], [front[1], lift[1], t], [front[0], lift[0], t], 0.94);
    quad([0, -1, 0], [pm, lift[0] - t, 0], [pn, lift[1] - t, 0], [front[1], lift[1] - t, 0.1], [front[0], lift[0] - t, 0.1], 0.35);
    quad([-along[0], 0, -along[2]], [back[0], lift[0], 0], [back[1], lift[1], 0], [back[1], lift[1] - 0.5, 0.5], [back[0], lift[0] - 0.5, 0.5], 0.7);
  }
  // The outer ends of the wings.
  for (const side of [-1, 1] as const) {
    const tip = side < 0 ? tops[0] : tops[tops.length - 1];
    const f = place(tip.d, COPING.over);
    const g = place(tip.d, -COPING.back);
    const out2 = [Math.cos(h) * side, 0, -Math.sin(h) * side] as const;
    const low = Math.min(land(f.x, f.z), land(g.x, g.z), tip.y) - 1.4;
    out.face(vertex(f, low, out2, 0, 3, 0.5), vertex(g, low, out2, 0.6, 3, 0.5), vertex(g, tip.y, out2, 0.6, 0, 0.9), vertex(f, tip.y, out2, 0, 0, 0.9), (side > 0) === flip);
  }
}
