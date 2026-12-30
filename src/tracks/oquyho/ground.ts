import { Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import { walk, type Point, type ShapeBuilder, type Skin } from '../../world/landmarks/shapes';
import type { Site } from '../../world/landmarks/site';
import type { Ground2 } from '../../world/plans/flora';

/** Pads, aprons and stairs: everything that has to fit whatever land the bake left under it. */

export const FIELD: Skin = { surface: 'fieldstone', tint: [0.92, 0.9, 0.86], moss: 0.4 };
export const COPING: Skin = { surface: 'granite', tint: [0.86, 0.86, 0.84], moss: 0.3 };
export const FLAGS: Skin = { surface: 'paving', tint: [0.82, 0.82, 0.8], moss: 0.3 };
export const EARTH: Skin = { surface: 'earth', tint: [0.42, 0.37, 0.32], moss: 0.12 };
const TREAD: Skin = { surface: 'granite', tint: [0.72, 0.73, 0.71], moss: 0.34 };
const RISER: Skin = { surface: 'granite', tint: [0.46, 0.47, 0.44], moss: 0.5 };

/** Stairs in the spray: the stone of the cliff itself, wet and grown over, so that from the road they are a line in the rock. */
export const IN_SPRAY = {
  side: { surface: 'fieldstone', tint: [0.42, 0.43, 0.4], moss: 0.75 },
  tread: { surface: 'granite', tint: [0.4, 0.42, 0.39], moss: 0.6 },
  coping: { surface: 'granite', tint: [0.4, 0.42, 0.38], moss: 0.8 },
} satisfies Record<string, Skin>;

/** `turn` of a model whose front looks towards a compass bearing. */
export const facing = (bearing: number): number => Math.PI - (bearing * Math.PI) / 180;

/** A level rectangle: its middle, half sizes across and along its front, and the direction the front looks. */
export interface Yard {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  turn: number;
  y: number;
}

/** From the axes of a model (x to its left as it looks out, z to its front) to the world. */
export function local(yard: Pick<Yard, 'x' | 'z' | 'turn'>, a: number, b: number): Ground2 {
  const c = Math.cos(yard.turn);
  const s = Math.sin(yard.turn);
  return [yard.x + a * c + b * s, yard.z - a * s + b * c];
}

/**
 * A yard where the document wants one. Its height comes from the land in its middle: on a baked pad it lies just above it, on
 * a slope half of it is cut in and half of it is banked up.
 */
export function yardAt(site: Site, x: number, z: number, halfW: number, halfD: number, turn: number, designed: number): Yard {
  const yard = { x, z, halfW, halfD, turn, y: designed };
  if (!site.landed) return yard;
  const seen: number[] = [];
  for (let i = -4; i <= 4; i++) {
    for (let k = -4; k <= 4; k++) {
      const [px, pz] = local(yard, (halfW * i) / 7, (halfD * k) / 7);
      seen.push(site.land(px, pz, designed));
    }
  }
  seen.sort((a, b) => a - b);
  yard.y = seen[Math.floor(seen.length * 0.55)] + 0.06;
  return yard;
}

export interface YardLook {
  top: Skin;
  wall?: Skin;
  /** Metres of front without a retaining wall, for the way in: from and to along the front. */
  open?: readonly [number, number];
  /** A low wall round the parts that are banked up, metres above the yard. */
  rim?: number;
}

/** Paves a yard and holds the land: walls carry it where the ground falls away, and stand against the ground where it rises. */
export function terrace(out: ShapeBuilder, site: Site, yard: Yard, { top, wall = FIELD, open, rim = 0 }: YardLook): void {
  const { halfW, halfD, y } = yard;
  const at = (a: number, b: number, h: number): Point => {
    const [x, z] = local(yard, a, b);
    return [x, h, z];
  };
  const nx = Math.max(1, Math.round(halfW / 1.6));
  const nz = Math.max(1, Math.round(halfD / 1.6));
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      const [a0, a1] = [-halfW + (2 * halfW * i) / nx, -halfW + (2 * halfW * (i + 1)) / nx];
      const [b0, b1] = [-halfD + (2 * halfD * k) / nz, -halfD + (2 * halfD * (k + 1)) / nz];
      out.quad(at(a0, b1, y), at(a1, b1, y), at(a1, b0, y), at(a0, b0, y), top);
    }
  }
  const THICK = 0.45;
  // Front, east, back and west side: a point along the side, `o` metres outside of it.
  const sides: ((t: number, o: number) => readonly [number, number])[] = [
    (t, o) => [t * halfW, halfD + o], (t, o) => [halfW + o, -t * halfD], (t, o) => [-t * halfW, -halfD - o], (t, o) => [-halfW - o, t * halfD],
  ];
  sides.forEach((side, k) => {
    const long = k % 2 ? halfD : halfW;
    const n = Math.max(2, Math.round(long));
    for (let i = 0; i < n; i++) {
      const t0 = -1 + (2 * i) / n;
      const t1 = -1 + (2 * (i + 1)) / n;
      const ground = (t: number, o: number): number => {
        const [x, z] = local(yard, ...side(t, o));
        return site.land(x, z, y - 0.4);
      };
      const mid = ((t0 + t1) / 2) * long;
      const gate = k === 0 && open && mid > open[0] && mid < open[1];
      const high = Math.max(ground(t0, 0.7), ground(t1, 0.7));
      const low = Math.min(ground(t0, 0.3), ground(t1, 0.3));
      if (gate && high < y + 0.5) {
        out.quad(at(...side(t0, 0), low - 0.6), at(...side(t1, 0), low - 0.6), at(...side(t1, 0), y), at(...side(t0, 0), y), COPING, [0.6, 0.6, 1, 1]);
        continue;
      }
      // Against the hill the wall stands a little higher than the ground behind it.
      const crown = high > y + 0.12 ? Math.min(high + 0.22, y + 3.2) : low < y - 0.35 ? y + rim : y + 0.02;
      const foot = Math.min(low, y) - 0.7;
      const e0 = i === 0 ? t0 - THICK / long : t0;
      const e1 = i === n - 1 ? t1 + THICK / long : t1;
      if (crown > y + 0.05) out.quad(at(...side(t1, 0), y - 0.05), at(...side(t0, 0), y - 0.05), at(...side(t0, 0), crown), at(...side(t1, 0), crown), wall, [0.55, 0.55, 1, 1]);
      out.quad(at(...side(e0, THICK), foot), at(...side(e1, THICK), foot), at(...side(e1, THICK), crown), at(...side(e0, THICK), crown), wall, [0.5, 0.5, 1, 1]);
      out.quad(at(...side(e0, THICK + 0.04), crown), at(...side(e1, THICK + 0.04), crown), at(...side(t1, -0.04), crown + 0.02), at(...side(t0, -0.04), crown + 0.02), COPING);
    }
  });
}

/** Ground as one sees it beside the road: the strip of the road generator where it lies, the land elsewhere. */
export function seenGround(site: Site): (x: number, z: number) => number {
  return (x, z) => {
    const r = site.path.nearest(x, z, 24);
    if (!r) return site.land(x, z, 0);
    const side = r.d < 0 ? -1 : 1;
    const e = site.edge(r.s, side);
    return Math.abs(r.d) < e + 7.5 ? site.ground(r.s, r.d) : site.land(x, z, 0);
  };
}

export interface StairLook {
  width: number;
  /** Which sides carry a low wall: -1 left, 1 right of the way up. */
  walls?: readonly (-1 | 1)[];
  /** Its flanks where it lies above the ground. Default: field stone. */
  side?: Skin;
  tread?: Skin;
  /** Top of the low wall. */
  coping?: Skin;
  /** The ground; default is the land. */
  ground?: (x: number, z: number) => number;
}

/**
 * A stair of stone laid into a hillside. Every tread rests on the highest ground it covers; risers are as high as the slope
 * asks for, up to a comfortable 19 cm, then the treads get deeper into the hill. A low wall may run along it.
 */
export function stair(out: ShapeBuilder, site: Site, points: readonly Ground2[], { width, walls = [], side: flank = FIELD, tread = TREAD, coping = COPING, ground }: StairLook): number {
  const land = ground ?? ((x: number, z: number) => site.land(x, z, 0));
  const nodes = walk(points, 0.28);
  const last = nodes.length - 1;
  const raw = nodes.map((p) => {
    const [a, b, c] = [-0.45, 0, 0.45].map((k) => land(p.x - p.dz * width * k, p.z + p.dx * width * k));
    // Across a slope half of the width is cut in, half is banked up.
    return Math.max(b, 0.5 * (b + Math.max(a, c))) + 0.05;
  });
  // The mason levels what the land leaves rough.
  const level = raw.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let k = -3; k <= 3; k++) if (raw[i + k] !== undefined) (sum += raw[i + k]), n++;
    return Math.max(sum / n, raw[i] - 0.10);
  });
  const corner = (i: number, side: number, y: number, more = 0): Point => {
    const p = nodes[i];
    return [p.x - p.dz * side * (width / 2 + more), y, p.z + p.dx * side * (width / 2 + more)];
  };
  let count = 0;
  let before: number | null = null;
  for (let i0 = 0; i0 < last; ) {
    let i1 = i0 + 1;
    while (i1 < last && i1 - i0 < 5 && Math.abs(level[i1 + 1] - level[i0]) < 0.17) i1++;
    const y = Math.max(level[i0], level[i1]);
    const shade: [number, number, number, number] = [0.92, 0.92, 1, 1];
    out.quad(corner(i0, -1, y), corner(i0, 1, y), corner(i1, 1, y), corner(i1, -1, y), tread, shade);
    const low = Math.min(level[i0], level[i1], before ?? y) - 0.12;
    if (before === null || before < y) out.quad(corner(i0, -1, low), corner(i0, 1, low), corner(i0, 1, y), corner(i0, -1, y), RISER, [0.7, 0.7, 1, 1]);
    else if (before > y) out.quad(corner(i0, 1, y - 0.1), corner(i0, -1, y - 0.1), corner(i0, -1, before), corner(i0, 1, before), RISER, [0.7, 0.7, 1, 1]);
    for (const side of [-1, 1]) {
      const a = corner(i0, side, y);
      const b = corner(i1, side, y);
      const foot = (p: Point): Point => [p[0], Math.min(y - 0.3, land(p[0], p[2]) - 0.35), p[2]];
      if (side > 0) out.quad(foot(a), foot(b), b, a, flank, [0.5, 0.5, 0.95, 0.95]);
      else out.quad(foot(b), foot(a), a, b, flank, [0.5, 0.5, 0.95, 0.95]);
    }
    before = y;
    count++;
    i0 = i1;
  }
  for (const side of walls) {
    const HIGH = 0.62;
    const THICK = 0.34;
    const STEP = 5;
    for (let i = 0; i < last; i += STEP) {
      const j = Math.min(last, i + STEP);
      const top = (k: number): number => level[k] + HIGH;
      const inner = [corner(i, side, 0), corner(j, side, 0)];
      const outer = [corner(i, side, 0, THICK), corner(j, side, 0, THICK)];
      const put = (p: Point, y: number): Point => [p[0], y, p[2]];
      const foot = (p: Point, y: number): number => Math.min(y - 0.5, land(p[0], p[2]) - 0.4);
      const [ya, yb] = [top(i), top(j)];
      const flip = (a: Point, b: Point, c: Point, d: Point, skin: Skin, s?: [number, number, number, number]): void => {
        if (side > 0) out.quad(a, b, c, d, skin, s);
        else out.quad(b, a, d, c, skin, s);
      };
      flip(put(outer[0], foot(outer[0], ya)), put(outer[1], foot(outer[1], yb)), put(outer[1], yb), put(outer[0], ya), flank, [0.5, 0.5, 1, 1]);
      flip(put(inner[1], yb - HIGH - 0.2), put(inner[0], ya - HIGH - 0.2), put(inner[0], ya), put(inner[1], yb), flank, [0.6, 0.6, 1, 1]);
      flip(put(outer[0], ya), put(outer[1], yb), put(inner[1], yb + 0.02), put(inner[0], ya + 0.02), coping);
    }
  }
  return count;
}

/** Paves the ground between the back of the barrier and a structure that stands further out; `far` gives its line. */
export function apron(out: ShapeBuilder, site: Site, side: -1 | 1, from: number, to: number, far: (s: number) => Ground2, top: Skin, lift = 0.02): void {
  const p = new Vector3();
  const n = Math.max(2, Math.round((to - from) / 1.8));
  const rows = Array.from({ length: n + 1 }, (_, i) => {
    const s = from + ((to - from) * i) / n;
    site.path.toWorld(s, side * site.edge(s, side), p);
    const y = p.y + lift;
    site.path.toWorld(s, side * (site.edge(s, side) + 0.32), p);
    const [x, z] = far(s);
    return { near: [p.x, y, p.z] as Point, far: [x, y, z] as Point };
  });
  for (let i = 0; i < n; i++) {
    const [a, b] = [rows[i], rows[i + 1]];
    if (side > 0) out.quad(a.near, a.far, b.far, b.near, top);
    else out.quad(a.far, a.near, b.near, b.far, top);
  }
}

/** Where a line over the ground lies `d` metres to the right of the road (negative: to the left): that place and its direction. */
export function crossing(kit: Kit, line: readonly Ground2[], d: number, near: number): { x: number; z: number; dx: number; dz: number; s: number } | null {
  let before: { x: number; z: number; d: number } | null = null;
  for (const q of walk(line, 0.5)) {
    const r = kit.path.nearest(q.x, q.z, 60);
    if (!r || Math.abs(r.s - near) > 60) continue;
    if (before && (before.d - d) * (r.d - d) <= 0) return { x: q.x, z: q.z, dx: q.dx, dz: q.dz, s: r.s };
    before = { x: q.x, z: q.z, d: r.d };
  }
  return null;
}
