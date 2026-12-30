import type { Kit } from '../../world/landmarks/kit';
import type { Point, ShapeBuilder, Skin } from '../../world/landmarks/shapes';
import type { Ground2 } from '../../world/plans/flora';

/** What has to fit whatever land the bake left: floors with their edges, stepped drains, the bed of the old line. */

export const CONCRETE: Skin = { surface: 'oldcrete', tint: [1, 0.97, 0.9] };
export const PALE: Skin = { surface: 'oldcrete', tint: [1.0, 0.99, 0.95] };
export const RUBBLE: Skin = { surface: 'rubble', tint: [1, 0.96, 0.88] };
export const EARTH: Skin = { surface: 'earth', tint: [0.6, 0.44, 0.29] };

/** A level rectangle: its middle, half sizes across and along its front, the direction the front looks, its height. */
export interface Floor {
  at: Ground2;
  halfW: number;
  halfD: number;
  turn: number;
  y: number;
}

/** From the axes of a model (`a` to its left as it looks out, `b` to its front) to the world. */
export function local(floor: Pick<Floor, 'at' | 'turn'>, a: number, b: number): Ground2 {
  const [c, s] = [Math.cos(floor.turn), Math.sin(floor.turn)];
  return [floor.at[0] + a * c + b * s, floor.at[1] - a * s + b * c];
}

/** The highest land under a rectangle, so that no grass grows through its floor. */
export function highest(kit: Kit, floor: Floor): number {
  if (!kit.site.landed) return floor.y;
  let top = -Infinity;
  for (let a = -1; a <= 1; a += 0.25) for (let b = -1; b <= 1; b += 0.25) top = Math.max(top, kit.site.land(...local(floor, a * floor.halfW, b * floor.halfD)));
  return top;
}

/** A floor with a low edge that goes down to the land on all sides. `parapet` raises a wall on the sides named: front, left, back, right. */
export function layFloor(kit: Kit, out: ShapeBuilder, floor: Floor, top: Skin | null, edge: Skin, parapet: readonly [front: number, left: number, back: number, right: number] = [0, 0, 0, 0]): void {
  const { halfW, halfD, y } = floor;
  const at = (a: number, b: number, h: number): Point => {
    const [x, z] = local(floor, a, b);
    return [x, h, z];
  };
  const [nx, nz] = [Math.max(1, Math.round(halfW / 2)), Math.max(1, Math.round(halfD / 2))];
  // Without a skin of its own the land itself is the floor, and only its edge is laid.
  for (let i = 0; top && i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      const [a0, a1, b0, b1] = [(2 * i) / nx - 1, (2 * (i + 1)) / nx - 1, (2 * k) / nz - 1, (2 * (k + 1)) / nz - 1];
      out.quad(at(a0 * halfW, b1 * halfD, y), at(a1 * halfW, b1 * halfD, y), at(a1 * halfW, b0 * halfD, y), at(a0 * halfW, b0 * halfD, y), top);
    }
  }
  const THICK = 0.42;
  const sides: ((t: number, o: number) => readonly [number, number])[] = [(t, o) => [t * halfW, halfD + o], (t, o) => [halfW + o, -t * halfD], (t, o) => [-t * halfW, -halfD - o], (t, o) => [-halfW - o, t * halfD]];
  sides.forEach((side, k) => {
    const long = k % 2 ? halfD : halfW;
    const n = Math.max(2, Math.round(long / 1.2));
    const crown = y + (parapet[k] || 0.02);
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [(2 * i) / n - 1, (2 * (i + 1)) / n - 1];
      const e0 = i === 0 ? t0 - THICK / long : t0;
      const e1 = i === n - 1 ? t1 + THICK / long : t1;
      const foot = Math.min(...[t0, t1].map((t) => kit.site.land(...local(floor, ...side(t, THICK)), y - 0.5)), y) - 0.6;
      out.quad(at(...side(e0, THICK), foot), at(...side(e1, THICK), foot), at(...side(e1, THICK), crown), at(...side(e0, THICK), crown), edge, [0.6, 0.6, 1, 1]);
      out.quad(at(...side(e0, THICK), crown), at(...side(e1, THICK), crown), at(...side(t1, 0), crown), at(...side(t0, 0), crown), PALE);
      if (parapet[k]) out.quad(at(...side(t1, 0), y - 0.05), at(...side(t0, 0), y - 0.05), at(...side(t0, 0), crown), at(...side(t1, 0), crown), edge, [0.7, 0.7, 1, 1]);
    }
  });
}

/** A stepped drain of concrete, 0.8 m wide, from the slope above a wall down its face into the channel beside the road. */
export function steppedDrain(kit: Kit, out: ShapeBuilder, s: number, side: -1 | 1, up = 13): void {
  const { path, site } = kit;
  const wall = path.wallHeight(s, side < 0 ? 'left' : 'right');
  const edge = site.edge(s, side);
  const p = { x: 0, y: 0, z: 0 };
  const at = (along: number, off: number, y: number): Point => {
    path.toWorld(s + along, side * (edge + off), p);
    return [p.x, y, p.z];
  };
  const quad = (a: Point, b: Point, c: Point, d: Point, skin: Skin, shade?: readonly [number, number, number, number]): void => {
    if (side > 0) out.quad(a, b, c, d, skin, shade);
    else out.quad(b, a, d, c, skin, shade && [shade[1], shade[0], shade[3], shade[2]]);
  };
  const DARK: Skin = { surface: 'oldcrete', tint: [0.5, 0.46, 0.4] };
  const first = wall * 0.1 + 0.25;
  path.toWorld(s, side * edge, p);
  const road = p.y;
  const ground = (off: number): number => site.ground(s, side * (edge + off));
  // On the face of the wall: two ribs with the dark, wet strip between them.
  const lean = (h: number): number => h * 0.1;
  const top = road + wall + 0.1;
  for (const [a, b, o, skin] of [[-0.55, -0.4, 0.2, PALE], [0.4, 0.55, 0.2, PALE], [-0.4, 0.4, 0.06, DARK]] as const) {
    quad(at(a, -o, road - 0.1), at(b, -o, road - 0.1), at(b, lean(wall) - o, top), at(a, lean(wall) - o, top), skin, [0.7, 0.7, 1, 1]);
    if (skin !== DARK) {
      quad(at(b, -o, road - 0.1), at(b, 0.1, road - 0.1), at(b, lean(wall) + 0.1, top), at(b, lean(wall) - o, top), skin, [0.6, 0.6, 0.9, 0.9]);
      quad(at(a, 0.1, road - 0.1), at(a, -o, road - 0.1), at(a, lean(wall) - o, top), at(a, lean(wall) + 0.1, top), skin, [0.6, 0.6, 0.9, 0.9]);
    }
  }
  let y = top - 0.05;
  for (let off = first - 0.3; off < up; off += 0.6) {
    const next = Math.max(y, Math.max(ground(off + 0.6), ground(off + 0.1)) - 0.16);
    quad(at(-0.4, off, y), at(0.4, off, y), at(0.4, off, next), at(-0.4, off, next), PALE, [0.6, 0.6, 1, 1]);
    quad(at(-0.4, off, next), at(0.4, off, next), at(0.4, off + 0.62, next), at(-0.4, off + 0.62, next), DARK);
    for (const [a, b] of [[-0.55, -0.4], [0.4, 0.55]] as const) {
      const [c0, c1] = [Math.max(y, ground(off)) + 0.16, next + 0.24];
      quad(at(a, off, c0), at(b, off, c0), at(b, off + 0.6, c1), at(a, off + 0.6, c1), PALE);
      quad(at(b, off, c0 - 0.9), at(b, off + 0.6, c1 - 0.9), at(b, off + 0.6, c1), at(b, off, c0), PALE, [0.5, 0.5, 1, 1]);
      quad(at(a, off + 0.6, c1 - 0.9), at(a, off, c0 - 0.9), at(a, off, c0), at(a, off + 0.6, c1), PALE, [0.5, 0.5, 1, 1]);
      quad(at(a, off, c0 - 0.9), at(b, off, c0 - 0.9), at(b, off, c0), at(a, off, c0), PALE, [0.6, 0.6, 1, 1]);
    }
    y = next;
  }
}
