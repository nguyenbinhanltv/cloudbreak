import type { Side } from '../../tracks/types';
import type { Rgb } from '../plans/road';
import type { RoadPath } from '../RoadPath';
import type { MeshBuilder } from './MeshBuilder';

/** -1 left, 1 right. */
/** `plain` = fewer bevels and longer pieces, for the lowest graphics level; `far` = outlines and colours only. */
export type Detail = 'full' | 'plain' | 'far';
export type SideSign = -1 | 1;
export const sideName = (side: SideSign): Side => (side < 0 ? 'left' : 'right');

/** A frame at the face of the barrier: position, outward direction (away from the road) and forward direction. */
export interface EdgeFrame {
  x: number;
  y: number;
  z: number;
  ox: number;
  oz: number;
  fx: number;
  fz: number;
}

/** Points of a cross-section from the road side over the top: metres outwards from the barrier face, metres above the road edge. */
export type Profile = readonly (readonly [outward: number, up: number])[];
/** Colour and share of paint. */
export type Paint = readonly [r: number, g: number, b: number, a: number];

/** Draws things along the line `half + shoulder` where barriers and walls stand. */
export class EdgeSweep {
  private readonly frame: EdgeFrame = { x: 0, y: 0, z: 0, ox: 0, oz: 0, fx: 0, fz: 0 };

  constructor(readonly path: RoadPath) {}

  /** The frame at a station. The object is used again by the next call. */
  edge(s: number, side: SideSign): EdgeFrame {
    const p = this.path;
    const heading = p.lookup(p.heading, s);
    const half = p.lookup(side < 0 ? p.halfLeft : p.halfRight, s);
    const d = side * (half + p.def.shoulder);
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const f = this.frame;
    f.x = p.lookup(p.x, s) + cos * d;
    f.z = p.lookup(p.z, s) - sin * d;
    f.y = p.lookup(p.y, s) + Math.tan(p.lookup(p.bank, s)) * d;
    f.ox = cos * side;
    f.oz = -sin * side;
    f.fx = -sin;
    f.fz = -cos;
    return f;
  }

  /**
   * Sweeps a profile along the edge, with hard edges between its faces. `shift` moves the texture up by so many metres,
   * `slant` by that much more per metre of road.
   */
  sweep(
    out: MeshBuilder,
    stations: readonly number[],
    side: SideSign,
    profile: (s: number) => Profile,
    color: (s: number, point: number, face: number) => Paint,
    slant = 0,
    shift = 0,
  ): void {
    let previous: number[] | null = null;
    for (const s of stations) {
      const f = this.edge(s, side);
      const pts = profile(s);
      const ring: number[] = [];
      let v = shift + slant * s;
      for (let k = 0; k < pts.length - 1; k++) {
        const [o0, y0] = pts[k];
        const [o1, y1] = pts[k + 1];
        const no = -(y1 - y0);
        const ny = o1 - o0;
        const len = Math.hypot(no, ny) || 1;
        for (let j = 0; j < 2; j++) {
          const o = j ? o1 : o0;
          const y = j ? y1 : y0;
          const [r, g, b, a] = color(s, k + j, k);
          ring.push(out.vertex(f.x + f.ox * o, f.y + y, f.z + f.oz * o, f.ox * no, ny, f.oz * no, s, v + (j ? len : 0), r, g, b, a));
        }
        v += len;
      }
      if (previous) {
        for (let k = 0; k < ring.length; k += 2) out.face(previous[k], previous[k + 1], ring[k + 1], ring[k], side < 0);
      }
      previous = ring;
    }
  }

  /**
   * Closes the end of something swept. `dir` is 1 for the far end, -1 for the near end. The outline must be convex seen from
   * its last point. `inward` turns the visible side to the inside.
   */
  cap(out: MeshBuilder, s: number, side: SideSign, profile: Profile, dir: -1 | 1, color: (y: number) => Paint, inward = false): void {
    const f = this.edge(s, side);
    const ids = profile.map(([o, y]) => {
      const [r, g, b, a] = color(y);
      return out.vertex(f.x + f.ox * o, f.y + y, f.z + f.oz * o, f.fx * dir, 0, f.fz * dir, o, y, r, g, b, a);
    });
    const last = ids[ids.length - 1];
    for (let k = 0; k < ids.length - 2; k++) out.triangle(ids[k], ids[k + 1], last, (side > 0) !== (dir > 0) !== inward);
  }

  /** An upright box: `o0`..`o1` outwards, `y0`..`y1` up, `half` metres to both sides along the road. */
  box(out: MeshBuilder, s: number, side: SideSign, o0: number, o1: number, y0: number, y1: number, half: number, c: Rgb): void {
    const f = this.edge(s, side);
    const at = (o: number, y: number, l: number, nx: number, ny: number, nz: number): number =>
      out.vertex(f.x + f.ox * o + f.fx * l, f.y + y, f.z + f.oz * o + f.fz * l, nx, ny, nz, o, y, c[0], c[1], c[2], 1);
    const flip = side < 0;
    const quad = (n: [number, number, number], a: [number, number, number], b: [number, number, number], d: [number, number, number], e: [number, number, number]): void => {
      out.face(at(...a, ...n), at(...b, ...n), at(...d, ...n), at(...e, ...n), flip);
    };
    quad([-f.ox, 0, -f.oz], [o0, y0, -half], [o0, y1, -half], [o0, y1, half], [o0, y0, half]);
    quad([f.ox, 0, f.oz], [o1, y0, half], [o1, y1, half], [o1, y1, -half], [o1, y0, -half]);
    quad([0, 1, 0], [o0, y1, -half], [o1, y1, -half], [o1, y1, half], [o0, y1, half]);
    quad([-f.fx, 0, -f.fz], [o1, y0, -half], [o1, y1, -half], [o0, y1, -half], [o0, y0, -half]);
    quad([f.fx, 0, f.fz], [o0, y0, half], [o0, y1, half], [o1, y1, half], [o1, y0, half]);
  }
}
