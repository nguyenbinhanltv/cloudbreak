import type { MasonryLook, Rgb } from '../plans/road';
import { sideName, type Detail, type EdgeSweep, type Paint, type Profile, type SideSign } from './EdgeSweep';
import type { MeshBuilder } from './MeshBuilder';
import { hash1, valueNoise } from './noise';

/** What the builders below work with. `back` = metres the foot of the wall stands behind the barrier line. */
export interface HighWall {
  sweeper: EdgeSweep;
  side: SideSign;
  stations: readonly number[];
  look: MasonryLook;
  detail: Detail;
  back(s: number): number;
}

// -------------------------------------------------------------------------------------------------- earth bank

export const BANK_ROWS = 6;

/** How far the face of a bank lies behind its foot at a share `t` of its height: about 65 degrees, with gullies and bulges. */
export function bankDepth(s: number, t: number, h: number, side: SideSign): number {
  const y = t * h;
  const bulge = valueNoise(s * 0.23 + side * 13, y * 0.6 + 2);
  const lump = valueNoise(s * 0.9 + 7, y * 1.4 + side * 5);
  // Rain cuts gullies that are deepest below the turf.
  const gully = Math.pow(valueNoise(s * 0.62 + side * 29, 3.5 + y * 0.12), 2.2) * Math.min(1, t * 1.6);
  return 0.38 * h * Math.pow(Math.max(0, t), 0.88) + (bulge * 0.42 + lump * 0.2 + gully * 0.4) * Math.min(1, Math.max(0, t) * 2.6) * Math.min(1, h);
}

export const bankShade = (s: number, t: number, h: number, side: SideSign): Paint => {
  const v = 0.62 + 0.38 * Math.min(1, t * 2.2) - 0.18 * valueNoise(s * 0.9 + 7, t * h * 1.4 + side * 5) - 0.22 * Math.max(0, t - 0.8) * 5;
  return [v, v, v, 0];
};

/** The surface set `turf` (2 m): grass that stands on an edge and hangs over it, above; roots and thatch hanging from one, below. */
const TURF = { tile: 2, crest: 1.45, roots: 0.95 };

/** A fringe of grass along the top of a bank, standing up and hanging over, and the roots below it. */
export function bankTurf(out: MeshBuilder, o: HighWall): void {
  const { sweeper, side, stations } = o;
  const tint: Rgb = o.look.turf ?? [1, 1, 1];
  const height = (s: number): number => o.sweeper.path.wallHeight(s, sideName(side));
  const layer = (rows: (s: number, h: number) => readonly (readonly [out0: number, y: number, v: number, shade: number])[], shift: number): void => {
    let previous: number[] | null = null;
    for (const s of stations) {
      const h = height(s);
      if (h < 0.5) {
        previous = null;
        continue;
      }
      const f = sweeper.edge(s, side);
      const back = o.back(s);
      const tone = 0.85 + 0.3 * valueNoise(s * 0.37 + side * 3, 7);
      const ring = rows(s, h).map(([o0, y, v, shade]) => {
        const c = shade * tone;
        return out.vertex(f.x + f.ox * (back + o0), f.y + y, f.z + f.oz * (back + o0), -f.ox * 0.55, 0.85, -f.oz * 0.55, (s + shift) / TURF.tile, v / TURF.tile, tint[0] * c, tint[1] * c, tint[2] * c, 1);
      });
      if (previous) for (let r = 0; r < ring.length - 1; r++) out.face(previous[r], previous[r + 1], ring[r + 1], ring[r], side < 0);
      previous = ring;
    }
  };
  const face = (s: number, y: number, h: number): number => bankDepth(s, y / h, h, side);
  layer((s, h) => {
    const low = Math.max(0.12, h - 0.9);
    const mid = Math.max(0.2, h - 0.42);
    return [
      [face(s, low, h) - 0.05, low, TURF.roots - (h - 0.04 - low), 0.75], [face(s, mid, h) - 0.07, mid, TURF.roots - (h - 0.04 - mid), 0.9], [face(s, h, h) - 0.05, h - 0.04, TURF.roots, 0.8],
    ];
  }, 0.63);
  layer((s, h) => {
    const low = Math.max(0.1, h - 0.36);
    return [[face(s, low, h) - 0.1, low, TURF.crest - (h - low), 0.8], [face(s, h, h) - 0.1, h, TURF.crest, 1], [face(s, h, h) + 0.04, h + 0.42 * (0.55 + 0.7 * valueNoise(s * 0.8 + side * 41, 3)), TURF.crest + 0.42, 1.0]];
  }, 0);
}

// -------------------------------------------------------------------------------------------------- concrete retaining wall

/** Metres the face leans back per metre of height. */
export const WALL_BATTER = 0.06;
const RIBS = { pitch: 4, rib: 0.42, recess: 0.15 };
const PANELS = { pitch: 3, rib: 0, recess: 0.03 };

/**
 * Cast retaining wall under a cap beam: ribs with recessed fields, or flat panels. Alpha 1 marks the fields, where the
 * material adds drain holes with their stains (see `drains` in roadsideMaterials.ts).
 */
export function concreteWall(out: MeshBuilder, o: HighWall): void {
  const { sweeper, side, stations } = o;
  const name = sideName(side);
  const { pitch, rib, recess } = o.look.concreteWall === 'panels' ? PANELS : RIBS;
  const top = (s: number): number => Math.max(0.2, sweeper.path.wallHeight(s, name));
  const first = stations[0];
  const last = stations[stations.length - 1];
  const rows = [0, 0.16, 0.6, 1];
  const shade = [0.5, 0.86, 0.96, 0.9];
  const face = (s: number, depth: number): Profile => {
    const h = top(s) - 0.12;
    const back = o.back(s) + depth;
    return rows.map((t) => [back + WALL_BATTER * Math.max(0, t * h), -0.15 + t * (h + 0.15)] as const);
  };
  // Panels are never set quite in line.
  const depthOf = (i: number): number => hash1(i * 7.1 + side) * recess;
  for (let i = Math.floor(first / pitch); i * pitch < last; i++) {
    const tone = 0.93 + 0.12 * hash1(i * 3.3 + side);
    const clip = (s: number): number => Math.min(last, Math.max(first, s));
    const a = i * pitch;
    const spans: [number, number, number, number][] = rib ? [[a, a + rib, 0, 0], [a + rib, a + pitch, recess, 1]] : [[a, a + pitch, depthOf(i), 1]];
    for (const [s0, s1, depth, field] of spans) {
      const [p, q] = [clip(s0), clip(s1)];
      if (q - p < 0.01) continue;
      const between = stations.filter((s) => s > p + 0.05 && s < q - 0.05);
      sweeper.sweep(out, [p, ...between, q], side, (s) => face(s, depth), (_s, k) => {
        const v = shade[k] * tone * (field ? 0.95 : 1.04);
        return [v, v, v * 0.99, field];
      });
    }
    // Between two panels: the edge of the one that stands further out. Without it light shines through from behind.
    if (!rib && a + pitch < last + 0.001) {
      const [here, next] = [depthOf(i), depthOf(i + 1)];
      if (next !== here) flank(out, sweeper, a + pitch, side, next > here ? 1 : -1, face(a + pitch, Math.min(here, next)), face(a + pitch, Math.max(here, next)));
    }
    // Both flanks of the rib.
    if (rib && o.detail !== 'far') {
      for (const [s, dir] of [[a, -1], [a + rib, 1]] as const) if (s > first - 0.001 && s < last + 0.001) flank(out, sweeper, s, side, dir, face(s, 0), face(s, recess));
    }
  }
  const cap = (s: number): Profile => {
    const h = top(s);
    const lip = o.back(s) + Math.max(0, WALL_BATTER * h - 0.07);
    return [[lip + 0.3, h - 0.27], [lip, h - 0.26], [lip, h - 0.02], [lip + 0.03, h], [lip + 0.42, h + 0.01], [lip + 1.3, h - 0.12]];
  };
  sweeper.sweep(out, stations, side, cap, (_s, k) => {
    const v = [0.4, 0.75, 1.02, 1.06, 0.9, 0.8][k];
    return [v, v, v * 0.98, 0];
  });
}

/** The strip across the road axis between a face and one that stands further back, with the very points of both: no gap can open. */
function flank(out: MeshBuilder, sweeper: EdgeSweep, s: number, side: SideSign, dir: -1 | 1, front: Profile, behind: Profile): void {
  const f = sweeper.edge(s, side);
  const at = ([o, y]: readonly [number, number], deep: number): number => {
    const v = deep ? 0.8 : 1;
    return out.vertex(f.x + f.ox * o, f.y + y, f.z + f.oz * o, f.fx * dir, 0, f.fz * dir, s + deep, y + 0.15, v, v, v, 0);
  };
  const deep = behind[0][0] - front[0][0];
  for (let k = 0; k < front.length - 1; k++) out.face(at(front[k], 0), at(front[k + 1], 0), at(behind[k + 1], deep), at(behind[k], deep), (side > 0) !== (dir > 0));
}

/** Closes the end of a wall towards a neighbour that stands further back: a plane across the road axis, up to the ground behind the wall. */
export function endWall(out: MeshBuilder, sweeper: EdgeSweep, s: number, side: SideSign, dir: -1 | 1, face: Profile, hillside: Profile, colour: Paint): void {
  const [top] = face[face.length - 1];
  const behind = hillside.filter(([o]) => o > top && o < top + 4);
  const last = behind[behind.length - 1] ?? face[face.length - 1];
  sweeper.cap(out, s, side, [...face, ...behind, [last[0], -0.3]], dir, () => colour);
}
