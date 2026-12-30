import { Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import type { Point, ShapeBuilder, Skin } from '../../world/landmarks/shapes';
import type { KeepClear } from '../../world/plans/flora';
import type { Side } from '../types';
import { CONCRETE, RUBBLE } from './ground';

/**
 * The walls that carry the road on its open side: rubble with a coping that is whitewashed on the outside, one below the other
 * down the mountain. From the road itself only its dusty top shows behind the barrier; from the legs below, and from the air, they draw the hairpins
 * on the slope. No wall where the pipes cross and where a culvert opens.
 */
const WALLS: readonly { side: Side; from: number; to: number }[] = [
  { side: 'left', from: 640, to: 690 }, { side: 'left', from: 704, to: 925 },
  { side: 'right', from: 1072, to: 1240 }, { side: 'right', from: 1254, to: 1402 }, { side: 'right', from: 1432, to: 1500 },
  { side: 'left', from: 1622, to: 1724 }, { side: 'left', from: 1754, to: 1826 },
  { side: 'right', from: 1926, to: 2050 }, { side: 'right', from: 2078, to: 2196 },
  { side: 'left', from: 2268, to: 2392 }, { side: 'left', from: 2420, to: 2550 }, { side: 'left', from: 2564, to: 2744 },
  { side: 'right', from: 2842, to: 3052 },
];

/** Metres from the barrier to the face, length of a piece, height of the coping and how far below the road its top lies. */
const OUT = 3.3;
const STEP = 4;
const COPING = 0.6;
const BELOW = 0.62;
const LIME: Skin = { surface: 'pipe', tint: [0.86, 0.85, 0.82] };

/** From the road one sees its top: bare, dusty concrete, which stays quiet behind the barrier. */
const TOP: Skin = { ...CONCRETE, tint: [0.78, 0.7, 0.56] };

/** The plants keep off the coping. */
export const wallsClear: readonly KeepClear[] = WALLS.map(({ side, from, to }) => ({ shape: 'verge', side, from, to, near: OUT - 0.2, far: OUT + 0.3 }));

/** A quad whose front looks along `out` (x, z), or up when that is null, whatever the order of its corners. */
function face(shape: ShapeBuilder, a: Point, b: Point, c: Point, d: Point, skin: Skin, out: readonly [number, number] | null, shade?: readonly [number, number, number, number]): void {
  const [ux, uy, uz] = [b[0] - d[0], b[1] - d[1], b[2] - d[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [-(vy * uz - vz * uy), -(vz * ux - vx * uz), -(vx * uy - vy * ux)];
  if ((out ? n[0] * out[0] + n[2] * out[1] : n[1]) > 0) shape.quad(a, b, c, d, skin, shade);
  else shape.quad(b, a, d, c, skin, shade && [shade[1], shade[0], shade[3], shade[2]]);
}

export function buildRoadWalls(kit: Kit): void {
  const { path, site } = kit;
  const p = { x: 0, y: 0, z: 0 };
  WALLS.forEach(({ side, from, to }, k) => {
    const shape = kit.shape();
    const sign = side === 'left' ? -1 : 1;
    const n = Math.round((to - from) / STEP);
    /** A point `off` metres outside the barrier; without a height that of the visible ground. */
    const at = (s: number, off: number, y: number): Point => {
      path.toWorld(s, sign * (site.edge(s, sign) + off), p);
      return [p.x, y, p.z];
    };
    const rows = Array.from({ length: n + 1 }, (_, i) => {
      const s = from + ((to - from) * i) / n;
      path.toWorld(s, sign * site.edge(s, sign), p);
      // The ends run into the ground.
      const end = Math.min(1, (Math.min(i, n - i) + 0.35) / 2.35);
      const land = site.ground(s, sign * (site.edge(s, sign) + OUT));
      const foot = Math.min(land, site.ground(s, sign * (site.edge(s, sign) + OUT + 1.2))) - 0.5;
      const full = p.y - BELOW;
      const top = end < 1 ? Math.min(full, land + 0.25) + (full - Math.min(full, land + 0.25)) * end : full;
      return { s, top, foot: Math.min(foot, top - COPING - 0.2) };
    });
    const crest = rows.filter((_, i) => i % 9 === 4 || n < 12).map(({ s, top }) => new Vector3(...at(s, OUT + 0.3, top + 0.6)));
    const [t0, t1] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
    for (let i = 0; i < n; i++) {
      const [a, b] = [rows[i], rows[i + 1]];
      path.toWorld(a.s, 0, t0);
      path.toWorld(a.s, sign * 10, t1);
      const out: readonly [number, number] = [t1.x - t0.x, t1.z - t0.z];
      // Leaning against the slope, a tenth of its height.
      const lean = (y: number, top: number): number => OUT + (top - y) * 0.1;
      const [ma, mb] = [a.top - COPING, b.top - COPING];
      face(shape, at(a.s, lean(a.foot, a.top), a.foot), at(b.s, lean(b.foot, b.top), b.foot), at(b.s, OUT, mb), at(a.s, OUT, ma), RUBBLE, out, [0.62, 0.62, 1, 1]);
      face(shape, at(a.s, OUT + 0.14, ma), at(b.s, OUT + 0.14, mb), at(b.s, OUT + 0.14, b.top), at(a.s, OUT + 0.14, a.top), LIME, out);
      face(shape, at(a.s, OUT + 0.14, a.top), at(b.s, OUT + 0.14, b.top), at(b.s, OUT - 0.22, b.top), at(a.s, OUT - 0.22, a.top), TOP, null);
      face(shape, at(a.s, OUT - 0.22, a.top - 0.5), at(b.s, OUT - 0.22, b.top - 0.5), at(b.s, OUT - 0.22, b.top), at(a.s, OUT - 0.22, a.top), TOP, [-out[0], -out[1]], [0.6, 0.6, 1, 1]);
    }
    // Far things throw no shadow; the grid and the forest, from where no hill lets one see them, do not pay for them.
    kit.raise(`ngoanmuc:roadwall-${k}`, shape, { batch: kit.far, area: kit.area(crest), fade: 0.5 });
  });
}
