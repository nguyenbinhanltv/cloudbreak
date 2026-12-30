import { Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import type { Point, ShapeBuilder, Skin } from '../../world/landmarks/shapes';

/**
 * The three bridges: plain concrete girders on wall piers, and the heads of the culverts. They are built where the road runs,
 * so they follow its width, bend, slope and crossfall; piers and abutments go down to whatever land lies below. The road
 * itself brings the parapets.
 */
interface Bridge {
  from: number;
  to: number;
  piers: readonly number[];
  /** Picture on the plates at its ends. */
  plate: string;
}

export const BRIDGES: readonly Bridge[] = [
  { from: 604, to: 644, piers: [614, 636], plate: 'bridge_1' },
  { from: 954, to: 1002, piers: [962, 990], plate: 'bridge_2' },
  { from: 2616, to: 2696, piers: [2632, 2648, 2664, 2680], plate: 'bridge_3' },
];

/** Where water passes under the road: station, height of the water. */
const CULVERTS: readonly (readonly [s: number, water: number])[] = [[701, 57.9], [1975, 61.5], [2291, 45.5], [3110, 18.1], [3540, 13.3]];

/** Heights below the edge of the road: underside of the slab, underside of the girders. */
const SLAB = 0.5;
const GIRDER = SLAB + 1.1;
const CAP = 0.85;
/** The slab reaches this far beyond the barrier line and hides under the foot of the parapet. */
const LEDGE = 0.52;

const concrete = (shade: number, moss = 0.12, tint: readonly [number, number, number] = [0.96, 0.93, 0.87]): Skin => ({ surface: 'concrete', shade, moss, tint });
const hash = (n: number): number => {
  const q = Math.sin(n * 91.17) * 43758.5453;
  return q - Math.floor(q);
};

export function buildBridges(kit: Kit): void {
  for (const b of BRIDGES) buildBridge(kit, b);
  buildCulverts(kit);
}

function buildBridge(kit: Kit, b: Bridge): void {
  const { path, site } = kit;
  const p = { x: 0, y: 0, z: 0 };
  /** World place at a station, metres right of the middle and metres below the road. */
  const at = (s: number, d: number, down: number): Point => {
    path.toWorld(s, d, p);
    return [p.x, p.y - down, p.z];
  };
  const land = (s: number, d: number): number => {
    path.toWorld(s, d, p);
    return Math.min(site.land(p.x, p.z, p.y - 7), p.y - GIRDER - 0.4);
  };
  const reach = (s: number, side: number): number => site.edge(s, side) + LEDGE;
  const middle = (b.from + b.to) / 2;
  const tops = [b.from, middle, b.to].map((s) => new Vector3(...at(s, 0, -1)));
  const area = kit.area(tops);

  // ---------------------------------------------------------------- slab and girders, span by span

  const deck = kit.shape();
  const ends = [b.from - 0.5, ...b.piers, b.to + 0.5];
  for (let k = 0; k + 1 < ends.length; k++) {
    const [a, z] = [ends[k] + 0.025, ends[k + 1] - 0.025];
    const n = Math.max(2, Math.round((z - a) / 4));
    const pour = 0.92 + 0.1 * hash(k + b.from);
    for (let i = 0; i < n; i++) {
      const s0 = a + ((z - a) * i) / n;
      const s1 = a + ((z - a) * (i + 1)) / n;
      const tone = pour * (0.95 + 0.1 * hash(i * 7 + k + b.from));
      const tint = [0.96 * tone, 0.93 * tone, 0.87 * tone] as const;
      for (const side of [-1, 1]) {
        const e0 = reach(s0, side);
        const e1 = reach(s1, side);
        strip(deck, side, at(s0, side * (e0 - 0.26), 0.13), at(s1, side * (e1 - 0.26), 0.13), at(s1, side * e1, 0.15), at(s0, side * e0, 0.15), concrete(0.9, 0.5, tint));
        // Rain has drawn dark lines from the ledge down the face of the slab.
        strip(deck, side, at(s0, side * e0, 0.15), at(s1, side * e1, 0.15), at(s1, side * e1, SLAB), at(s0, side * e0, SLAB), concrete(1, 0.3, tint), [0.72, 0.78, 1, 0.92]);
        strip(deck, side, at(s0, side * e0, SLAB), at(s1, side * e1, SLAB), at(s1, side * (e1 - 1.25), SLAB + 0.1), at(s0, side * (e0 - 1.25), SLAB + 0.1), concrete(0.5, 0.05, tint));
      }
      const wide = (s: number): number => reach(s, 1) + reach(s, -1) - 2.5;
      const left = (s: number, j: number): number => -reach(s, -1) + 1.25 + ((wide(s) - 0.46) * j) / 4;
      for (let j = 0; j < 5; j++) {
        const l0 = left(s0, j);
        const l1 = left(s1, j);
        const outer = [j === 0, j === 4];
        const top = outer[0] || outer[1] ? 0.5 : 0.2;
        deck.quad(at(s1, l1, GIRDER), at(s0, l0, GIRDER), at(s0, l0, SLAB + 0.02), at(s1, l1, SLAB + 0.02), concrete(1, 0.08, tint), outer[0] ? [0.95, 0.95, top, top] : [0.4, 0.4, 0.18, 0.18]);
        deck.quad(at(s0, l0 + 0.46, GIRDER), at(s1, l1 + 0.46, GIRDER), at(s1, l1 + 0.46, SLAB + 0.02), at(s0, l0 + 0.46, SLAB + 0.02), concrete(1, 0.08, tint), outer[1] ? [0.95, 0.95, top, top] : [0.4, 0.4, 0.18, 0.18]);
        deck.quad(at(s0, l0, GIRDER), at(s1, l1, GIRDER), at(s1, l1 + 0.46, GIRDER), at(s0, l0 + 0.46, GIRDER), concrete(0.55, 0, tint));
        if (j < 4) deck.quad(at(s0, l0 + 0.46, SLAB + 0.02), at(s1, l1 + 0.46, SLAB + 0.02), at(s1, left(s1, j + 1), SLAB + 0.02), at(s0, left(s0, j + 1), SLAB + 0.02), concrete(0.2, 0, tint));
      }
    }
    // Spouts that drain the road, with what they have washed down the girder below them.
    for (let s = a + 2.6; s < z - 1; s += 5.8) {
      for (const side of [-1, 1]) {
        const e = reach(s, side) + 0.02;
        const pipe: Skin = { surface: 'steel', tint: [0.34, 0.35, 0.34], shade: 0.8 };
        for (const [o, w] of [[0, 0.055], [0.11, 0.055]] as const) strip(deck, side, at(s - w, side * (e + o), 0.2), at(s + w, side * (e + o), 0.2), at(s + w, side * (e + o), 0.95), at(s - w, side * (e + o), 0.95), pipe);
        const g = reach(s, side) - 1.23;
        strip(deck, side, at(s - 0.14, side * g, SLAB + 0.1), at(s + 0.2, side * g, SLAB + 0.1), at(s + 0.28, side * g, GIRDER - 0.02), at(s - 0.2, side * g, GIRDER - 0.02), concrete(0.42, 0.75, [0.6, 0.62, 0.5]));
      }
    }
  }
  kit.raise(`bridge-deck-${b.from}`, deck, { area });

  // ---------------------------------------------------------------- piers

  const piers = kit.shape();
  for (const s of b.piers) {
    const half = [reach(s, -1) - 1.05, reach(s, 1) - 1.05];
    const body = half.map((h) => h - 0.9);
    const foot = Math.min(...[-1, 0, 1].flatMap((k) => [-1, 1].map((q) => land(s + q, k * body[0]))));
    // Bearings: a hand's breadth of shadow between girders and cap.
    const top = GIRDER + 0.09;
    const ring = (h: readonly number[], t: number, nose: number): [number, number][] => [
      [-t, h[1]], [0, h[1] + nose], [t, h[1]], [t, -h[0]], [0, -h[0] - nose], [-t, -h[0]],
    ];
    const level = (s0: number, d0: number, y: number): Point => {
      const [x, , z] = at(s + s0, d0, 0);
      return [x, y, z];
    };
    const road = at(s, 0, 0)[1];
    const capTop = road - top;
    // The cap: straight ends, its underside rising towards them.
    const w = 0.66;
    const cross = [[-half[0], capTop - 0.45], [-body[0], capTop - CAP], [body[1], capTop - CAP], [half[1], capTop - 0.45]] as const;
    const face = (t: number): Point[] => [...cross.map(([d, y]) => level(t, d, y)), level(t, half[1], capTop), level(t, -half[0], capTop)];
    for (const t of [-w, w]) {
      const f = face(t);
      const quads: [Point, Point, Point, Point][] = [[f[0], f[1], level(t, -body[0], capTop), f[5]], [f[1], f[2], level(t, body[1], capTop), level(t, -body[0], capTop)], [f[2], f[3], f[4], level(t, body[1], capTop)]];
      for (const [i, q] of quads.entries()) (t < 0 ? piers.quad(q[0], q[1], q[2], q[3], concrete(0.88, 0.2), [0.85, 0.85, 0.5, 0.5]) : piers.quad(q[1], q[0], q[3], q[2], concrete(0.88, 0.2 + 0.04 * i), [0.85, 0.85, 0.5, 0.5]));
    }
    const [m, q] = [face(-w), face(w)];
    for (let i = 0; i < 3; i++) piers.quad(q[i], q[i + 1], m[i + 1], m[i], concrete(0.4, 0.1));
    piers.quad(q[5], q[0], m[0], m[5], concrete(0.85, 0.35));
    piers.quad(q[3], q[4], m[4], m[3], concrete(0.85, 0.35));
    piers.quad(m[5], m[4], q[4], q[5], concrete(0.35, 0.5));
    for (let j = 0; j < 5; j++) {
      const d = -reach(s, -1) + 1.48 + ((reach(s, 1) + reach(s, -1) - 2.96) * j) / 4;
      box(piers, (a, c, y) => level(a, d + c, y), 0.42, 0.2, capTop, capTop + 0.1, { surface: 'steel', tint: [0.16, 0.16, 0.16] });
    }
    // The wall: pointed towards the water on both sides, darker and greener towards its foot.
    const rows = [foot - 1.6, foot + 0.35, foot + 1.3, capTop - CAP + 0.01];
    const look = [[0.78, 0.4, [0.74, 0.72, 0.66]], [0.88, 0.14, [0.86, 0.84, 0.79]], [0.95, 0.06, [0.95, 0.92, 0.86]]] as const;
    const outline = ring(body, 0.45, 0.5);
    for (let r = 0; r < 3; r++) {
      if (rows[r + 1] <= rows[r]) continue;
      for (let i = 0; i < 6; i++) {
        const [a, c] = [outline[i], outline[(i + 1) % 6]];
        const [shade, moss, tint] = look[r];
        const up = r === 2 ? 0.62 : 1;
        piers.quad(level(a[0], a[1], rows[r]), level(c[0], c[1], rows[r]), level(c[0], c[1], rows[r + 1]), level(a[0], a[1], rows[r + 1]), concrete(shade, moss, tint), [shade, shade, shade * up, shade * up]);
      }
    }
    const base = ring(body.map((h) => h + 0.5), 0.95, 0.5);
    for (let i = 0; i < 6; i++) {
      const [a, c] = [base[i], base[(i + 1) % 6]];
      const [e, g] = [outline[i], outline[(i + 1) % 6]];
      piers.quad(level(a[0], a[1], foot - 1.7), level(c[0], c[1], foot - 1.7), level(c[0], c[1], foot + 0.12), level(a[0], a[1], foot + 0.12), concrete(0.8, 0.45, [0.7, 0.68, 0.62]));
      piers.quad(level(a[0], a[1], foot + 0.12), level(c[0], c[1], foot + 0.12), level(g[0], g[1], foot + 0.18), level(e[0], e[1], foot + 0.18), concrete(0.9, 0.45, [0.7, 0.68, 0.62]));
    }
  }
  kit.raise(`bridge-piers-${b.from}`, piers, { area });

  // ---------------------------------------------------------------- abutments

  for (const end of [b.from, b.to]) {
    const turn = end === b.from ? 1 : -1;
    const out = kit.shape();
    const side = [-reach(end, -1) + 0.02, reach(end, 1) - 0.02] as const;
    const put = (t: number, d: number, y: number): Point => {
      const [x, , z] = at(end + turn * t, d, 0);
      return [x, y, z];
    };
    const road = at(end, 0, 0)[1];
    const shelf = road - GIRDER - 0.09;
    const front = 1.15;
    const foot = Math.min(land(end + turn * 1.6, side[0]), land(end + turn * 1.6, 0), land(end + turn * 1.6, side[1]), shelf - 0.8) - 1.2;
    const wall = (t: number, y0: number, y1: number, look: Skin, shades: readonly [number, number, number, number]): void => {
      const [l, r] = turn > 0 ? [side[1], side[0]] : [side[0], side[1]];
      out.quad(put(t, l, y0), put(t, r, y0), put(t, r, y1), put(t, l, y1), look, shades);
    };
    wall(front, foot, shelf - 0.9, concrete(0.7, 0.6, [0.72, 0.7, 0.6]), [0.6, 0.6, 0.8, 0.8]);
    wall(front, shelf - 0.9, shelf, concrete(0.8, 0.25), [0.8, 0.8, 0.6, 0.6]);
    wall(0.3, shelf, road - SLAB, concrete(0.3, 0.1), [0.35, 0.35, 0.2, 0.2]);
    const flat = (t0: number, t1: number, y: number, look: Skin): void => {
      const q = [put(t0, side[0], y), put(t0, side[1], y), put(t1, side[1], y), put(t1, side[0], y)] as const;
      if (turn > 0) out.quad(q[0], q[1], q[2], q[3], look);
      else out.quad(q[1], q[0], q[3], q[2], look);
    };
    flat(0.3, front, shelf, concrete(0.4, 0.6));
    // Cheeks close the ends of the girders; behind them wings run back into the slope and sink into it.
    for (const [i, d] of side.entries()) {
      const sign = i ? 1 : -1;
      const quad = (t0: number, t1: number, d1: number, lo0: number, lo1: number, hi0: number, hi1: number, look: Skin): void => {
        const q = [put(t0, d, lo0), put(t1, d1, lo1), put(t1, d1, hi1), put(t0, d, hi0)] as const;
        if (sign * turn > 0) out.quad(q[0], q[1], q[2], q[3], look, [0.75, 0.75, 0.95, 0.95]);
        else out.quad(q[1], q[0], q[3], q[2], look, [0.75, 0.75, 0.95, 0.95]);
      };
      const grade = -(at(end + turn * 5, d, 0)[1] - at(end, d, 0)[1]) / 5;
      const lip = at(end, d, 0.13)[1];
      quad(-0.6, front, d, foot, foot, lip, shelf, concrete(1, 0.3));
      quad(-5.5, -0.6, d, lip - 2.4, foot, lip + grade * 5 - 0.35, lip, { surface: 'fieldstone', tint: [0.95, 0.9, 0.8], moss: 0.35 });
    }
    // Stones set into the slope in front of it.
    if (site.landed) {
      const ground = (t: number, d: number): Point => {
        const [x, y, z] = put(t, d, 0);
        void y;
        return [x, Math.min(site.land(x, z) + 0.07, shelf - 0.15), z];
      };
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 5; j++) {
          const d = (k: number): number => side[0] + 0.6 + ((side[1] - side[0] - 1.2) * k) / 5;
          const t = (k: number): number => front - 0.1 + k * 1.5;
          const q = [ground(t(i), d(j)), ground(t(i), d(j + 1)), ground(t(i + 1), d(j + 1)), ground(t(i + 1), d(j))] as const;
          const look: Skin = { surface: 'fieldstone', tint: [0.8, 0.76, 0.68], moss: 0.4, shade: 0.55 + 0.1 * i };
          if (turn > 0) out.quad(q[0], q[1], q[2], q[3], look);
          else out.quad(q[1], q[0], q[3], q[2], look);
        }
      }
    }
    kit.raise(`bridge-abutment-${end}`, out, { area });
    // The name of the bridge for whoever arrives, on both sides of the road.
    for (const s of [-1, 1]) {
      const station = end - turn * 3.2;
      const model = kit.library.variant('bridge_plate', { face: b.plate });
      kit.near.place(model, site.beside(station, s * (site.edge(station, s) + 0.72), { turn: turn > 0 ? 0 : Math.PI, lift: -0.05 }), { area, fade: 5 });
    }
  }
}

/** A quad on the outer side of the bridge: from the road's point of view s runs forward, then outwards or down. */
function strip(out: ShapeBuilder, side: number, a: Point, b: Point, c: Point, d: Point, skin: Skin, shade?: readonly [number, number, number, number]): void {
  if (side > 0) out.quad(d, c, b, a, skin, shade && [shade[3], shade[2], shade[1], shade[0]]);
  else out.quad(c, d, a, b, skin, shade && [shade[2], shade[3], shade[0], shade[1]]);
}

function box(out: ShapeBuilder, at: (a: number, c: number, y: number) => Point, a: number, c: number, y0: number, y1: number, skin: Skin): void {
  const ring = [[-a, c], [a, c], [a, -c], [-a, -c]] as const;
  for (let i = 0; i < 4; i++) {
    const [p, q] = [ring[i], ring[(i + 1) % 4]];
    out.quad(at(p[0], p[1], y0), at(q[0], q[1], y0), at(q[0], q[1], y1), at(p[0], p[1], y1), skin);
  }
}

/** Heads of the culverts, on both sides where the slope of the road has come down to the water. */
function buildCulverts(kit: Kit): void {
  const { path, site } = kit;
  if (!site.landed) return;
  const p = { x: 0, y: 0, z: 0 };
  for (const [s, water] of CULVERTS) {
    for (const side of [-1, 1]) {
      const e = site.edge(s, side);
      for (let d = e + 1.4; d < e + 18; d += 0.4) {
        path.toWorld(s, side * d, p);
        const y = site.land(p.x, p.z);
        // Above the pipe the ground still has to cover it.
        if (y > water + 1.6) continue;
        const m = site.free(p.x, Math.max(y + 1.3, water + 1.85), p.z, site.heading(s) + (side * Math.PI) / 2, 1.15);
        kit.near.place('culvert', m, { area: kit.areaAt(s), detail: 0.8 });
        break;
      }
    }
  }
}
