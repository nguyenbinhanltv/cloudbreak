import { Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import { steps, walk, type Point, type ShapeBuilder, type Skin } from '../../world/landmarks/shapes';
import type { Site } from '../../world/landmarks/site';
import type { Ground2 } from '../../world/plans/flora';

/** Middle of the fort on the levelled saddle, the height of its court, and its size compared with the models. */
export const FORT = { x: -236.5, y: 240, z: -1386, scale: 1.28 };

/** Outline of the rampart in the model: half width, front, back, and how the foot of its walls lies. */
const RAMPART = { x: 13.2, front: 10.2, back: -10, foot: -5.72, lean: 0.9 / 5.77 };
const FRONT = FORT.z + RAMPART.front * FORT.scale;

/** From the terrace over the saddle and down to the court beside the road. */
export const PATH: readonly Ground2[] = [
  [FORT.x, FRONT - 0.5], [-236.8, -1362], [-239, -1357.4], [-244, -1354.6], [-252, -1354], [-259, -1356], [-264.5, -1360], [-267.8, -1366], [-269.5, -1373], [-270, -1380],
];
/** The court: stations and metres behind the barrier. */
export const COURT = { from: 1903, to: 1946, near: 0.75, far: 11.5 };

const STEP: Skin = { surface: 'dressed', tint: [0.95, 0.93, 0.88], moss: 0.14 };
const RISER: Skin = { surface: 'render', tint: [0.8, 0.77, 0.7], moss: 0.06 };
const EDGE: Skin = { surface: 'fieldstone', moss: 0.42 };
const PAVING: Skin = { surface: 'paving', moss: 0.12 };

/** The old gate with its terrace, bunkers, the stepped path and the court at the road. */
export function placeFort(kit: Kit): void {
  const { site, near: batch } = kit;
  const { x, z, scale } = FORT;
  const above = (dx: number, dy: number, dz: number): Vector3 => new Vector3(x + dx, FORT.y + dy, z + dz);
  const area = kit.area([above(0, 9, 0), above(12, 2, 9), above(-12, 2, 9), above(0, 2, -9)]);
  const y = site.landed ? site.land(x, z, FORT.y) : FORT.y;
  // Large and seen from close by: details change late.
  const big = { area, detail: 0.62, fade: 1 };
  const at = (name: string, dx: number, dy: number, dz: number, turn = 0): number => batch.place(name, site.free(x + dx * scale, y + dy * scale, z + dz * scale, turn, scale), big);
  at('rampart', 0, 0, 0);
  at('gate', 0, 0, 0);
  at('pavilion', 10.6, 4.3, -4.1);
  at('bunker_hex', 9.2, 0.05, 6.2, 0.35);
  at('bunker_brick', -9.6, 0.05, 4.6, 0.14);

  const shape = kit.shape();
  if (site.landed) foundation(shape, site, y);
  steps(shape, site, PATH, 3.3, STEP, RISER, EDGE, (_x, pz) => (pz < -1372 ? y : y - 12), (px, pz) => (px < -241 ? -Infinity : y + 0.05 - Math.max(0, pz - FRONT) * 0.66));
  court(shape, site);
  kit.raise('fort-path', shape, { area });

  // A shrine under the hill, benches of stone and flags on bamboo poles.
  const level = courtLevel(site);
  const beside = (name: string, s: number, out: number, turn: number, o: { lift?: number; scale?: number; detail?: number } = {}): void => {
    const m = site.beside(s, site.edge(s, 1) + out, { turn, scale: o.scale });
    m.elements[13] = level(s) + (o.lift ?? 0);
    batch.place(name, m, { area, detail: o.detail });
  };
  beside('shrine', 1916, 9.4, -Math.PI / 2, { detail: 0.8 });
  for (const [s, out] of [[1907, 10.6], [1925, 10.8], [1935, 10.8], [1944, 10.4]] as const) beside('festival', s, out, 0.5 + s * 0.7);
  for (const s of [1910, 1930, 1940]) beside('bench', s, 8.6, -Math.PI / 2);
}

/** Carries the leaning walls of the rampart down to wherever the hillside is. */
function foundation(out: ShapeBuilder, site: Site, y: number): void {
  const { x, z, scale } = FORT;
  const { front, back, foot, lean } = RAMPART;
  const wall: Skin = { surface: 'fieldstone', moss: 0.5 };
  // Point on side k at t = -1..1, `depth` metres under the court (model size).
  const point = (k: number, t: number, depth: number): Point => {
    const o = depth * lean;
    const w = RAMPART.x + o;
    const mid = (front + back) / 2;
    const h = (front - back) / 2 + o;
    const [px, pz] = [[t * w, mid + h], [w, mid - t * h], [-t * w, mid - h], [-w, mid + t * h]][k];
    return [x + px * scale, y - depth * scale, z + pz * scale];
  };
  const from = -foot - 0.1;
  for (let k = 0; k < 4; k++) {
    const n = 14;
    const reach = (t: number): number => {
      let d = from;
      while (d < 24) {
        const p = point(k, t, d);
        if (site.land(p[0], p[2]) > p[1] + 0.4) break;
        d += 0.4;
      }
      return d;
    };
    for (let i = 0; i < n; i++) {
      const t0 = -1 + (2 * i) / n;
      const t1 = -1 + (2 * (i + 1)) / n;
      const d0 = reach(t0);
      const d1 = reach(t1);
      if (Math.max(d0, d1) <= from) continue;
      out.quad(point(k, t0, d0), point(k, t1, d1), point(k, t1, from), point(k, t0, from), wall, [0.6, 0.6, 1, 1]);
    }
    // A course of dressed stone covers the joint.
    const edge = (t: number, d: number, by: number): Point => {
      const p = point(k, t * (1 + by * 0.05), d);
      const [nx, nz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][k];
      return [p[0] + nx * by, p[1], p[2] + nz * by];
    };
    const top = from - 0.2;
    const low = from + 0.12;
    out.quad(edge(-1, low, 0.14), edge(1, low, 0.14), edge(1, top, 0.14), edge(-1, top, 0.14), STEP, [0.7, 0.7, 1, 1]);
    out.quad(edge(-1, top, 0.14), edge(1, top, 0.14), edge(1, top, -0.1), edge(-1, top, -0.1), STEP);
  }
}

/** The court is level across and follows the road along it, a little above the highest ground it covers. */
function courtLevel(site: Site): (s: number) => number {
  const { from, to, near, far } = COURT;
  const STEP_S = 2;
  const n = Math.ceil((to - from) / STEP_S) + 1;
  const high = Array.from({ length: n }, (_, i) => {
    let y = -Infinity;
    for (let o = near; o <= far; o += 0.9) y = Math.max(y, site.ground(from + i * STEP_S, site.edge(from + i * STEP_S, 1) + o));
    return y;
  });
  const a = high.map((_, i) => Math.max(...high.slice(Math.max(0, i - 2), i + 3)));
  const soft = a.map((_, i) => {
    const part = a.slice(Math.max(0, i - 3), i + 4);
    return part.reduce((q, v) => q + v, 0) / part.length + 0.1;
  });
  return (s) => {
    const u = Math.max(0, Math.min(n - 1.001, (s - from) / STEP_S));
    const i = Math.floor(u);
    return soft[i] + (soft[i + 1] - soft[i]) * (u - i);
  };
}

function court(out: ShapeBuilder, site: Site): void {
  const { from, to, near, far } = COURT;
  const p = new Vector3();
  const level = courtLevel(site);
  const point = (s: number, o: number): Point => {
    site.path.toWorld(s, site.edge(s, 1) + o, p);
    return [p.x, level(s), p.z];
  };
  const down = (q: Point): Point => [q[0], q[1] - 1.6, q[2]];
  const columns = 1;
  const rows = 12;
  for (let i = 0; i < rows; i++) {
    const s0 = from + ((to - from) * i) / rows;
    const s1 = from + ((to - from) * (i + 1)) / rows;
    for (let k = 0; k < columns; k++) {
      const o0 = near + ((far - near) * k) / columns;
      const o1 = near + ((far - near) * (k + 1)) / columns;
      out.quad(point(s0, o0), point(s0, o1), point(s1, o1), point(s1, o0), PAVING);
    }
  }
  // Its edges towards the road and at both ends.
  for (let i = 0; i < rows; i++) {
    const a = point(from + ((to - from) * i) / rows, near);
    const b = point(from + ((to - from) * (i + 1)) / rows, near);
    out.quad(down(a), down(b), b, a, EDGE);
  }
  out.quad(down(point(from, far)), down(point(from, near)), point(from, near), point(from, far), EDGE);
  out.quad(down(point(to, near)), down(point(to, far)), point(to, far), point(to, near), EDGE);
  // Kerb and low wall towards the hill.
  const line = walk([[from, 0], [to, 0]], 3.6).map((q) => point(q.x, far));
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const up = (q: Point, h: number): Point => [q[0], q[1] + h, q[2]];
    const back = (q: Point, h: number): Point => {
      const r = site.path.nearest(q[0], q[2], 40);
      const heading = r ? site.heading(r.s) : 0;
      return [q[0] + Math.cos(heading) * 0.42, q[1] + h, q[2] - Math.sin(heading) * 0.42];
    };
    out.quad(up(b, -0.3), up(a, -0.3), up(a, 0.62), up(b, 0.62), EDGE, [0.6, 0.6, 1, 1]);
    out.quad(up(b, 0.62), up(a, 0.62), back(a, 0.62), back(b, 0.62), STEP);
    out.quad(back(a, -0.6), back(b, -0.6), back(b, 0.62), back(a, 0.62), EDGE, [0.6, 0.6, 1, 1]);
  }
}
