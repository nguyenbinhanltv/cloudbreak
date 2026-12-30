import { Color, Matrix4, Vector3 } from 'three';
import type { Area, Batch } from '../../world/landmarks/batch';
import type { Kit } from '../../world/landmarks/kit';
import type { Point, ShapeBuilder, Skin } from '../../world/landmarks/shapes';
import type { Ground2 } from '../../world/plans/flora';

/** Kinds of dry wall: length of one module, the models in the order in which they are drawn, how often each comes. */
const KINDS = {
  fence: { length: 2.8, models: ['fence_a', 'fence_b', 'fence_c', 'fence_d'], broken: 'fence_e' },
  row: { length: 3.6, models: ['row_a', 'row_b', 'row_c'], broken: null },
} as const;

export const DRY: Skin = { surface: 'drystone', tint: [0.96, 0.96, 0.94], moss: 0.04 };
export const COPING: Skin = { surface: 'limestone', tint: [0.84, 0.84, 0.82], moss: 0.06 };
export const TRODDEN: Skin = { surface: 'earth', tint: [0.86, 0.84, 0.82] };

export interface RunOptions {
  area: Area;
  batch?: Batch;
  detail?: number;
  /** Factor on the height of the wall. */
  height?: number;
  /** True where nothing stands: gates, houses, paths. */
  open?(x: number, z: number): boolean;
  /** Share of modules that have lost their top. */
  broken?: number;
}

/** Lays walls of field stones over the land: every module is sheared so that it follows the slope and its stones stay upright. */
export class Mason {
  private readonly tint = new Color();

  constructor(
    private readonly kit: Kit,
    private readonly random: () => number,
  ) {}

  /** A wall from a to b. `foot` = height of the ground it stands on. */
  run(kind: keyof typeof KINDS, a: Ground2, b: Ground2, foot: (x: number, z: number) => number, o: RunOptions): void {
    const { length, models, broken } = KINDS[kind];
    const way = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(way / length));
    const flip = this.random() < 0.5 ? -1 : 1;
    const [dx, dz] = [(b[0] - a[0]) / way, (b[1] - a[1]) / way];
    let last = -1;
    for (let i = 0; i < n; i++) {
      const at = (t: number): Ground2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const [p, q, m] = [at(i / n), at((i + 1) / n), at((i + 0.5) / n)];
      if (o.open?.(m[0], m[1])) continue;
      const [y0, y1] = [foot(p[0], p[1]), foot(q[0], q[1])];
      let pick = Math.floor(this.random() * models.length);
      if (pick === last) pick = (pick + 1) % models.length;
      last = pick;
      const name = broken && this.random() < (o.broken ?? 0.05) ? broken : models[pick];
      const k = way / n / length;
      const h = (o.height ?? 1) * (0.95 + 0.1 * this.random());
      const matrix = new Matrix4().makeBasis(
        new Vector3(dx * k, (y1 - y0) / length, dz * k).multiplyScalar(flip),
        new Vector3(0, h, 0),
        new Vector3(-dz, 0, dx).multiplyScalar(flip),
      );
      matrix.setPosition(m[0], (y0 + y1) / 2, m[1]);
      this.stone(name, matrix, o);
    }
  }

  /** A pier at a corner, an end or a gate. */
  pier([x, z]: Ground2, y: number, o: RunOptions, height = 1): void {
    this.stone('fence_end', this.kit.site.free(x, y, z, this.random() * 6.3, new Vector3(1, height * (0.96 + 0.1 * this.random()), 1)), o);
  }

  private stone(name: string, matrix: Matrix4, o: RunOptions): void {
    const shade = 0.9 + this.random() * 0.24;
    const warm = this.random() * 0.05;
    this.tint.setRGB(shade * (1 + warm), shade, shade * (1 - warm));
    (o.batch ?? this.kit.near).place(name, matrix, { area: o.area, detail: o.detail ?? 0.5, tint: this.tint.clone() });
  }
}

/**
 * One side of a terrace, from a to b, both on the rim of the level ground. Where the land falls away outside, a wall holds
 * the terrace up; where it rises, a wall holds the slope back. `out` points away from the level ground.
 * Returns how much higher the level is than the land outside, in metres (negative = the slope stands above it).
 */
export function hold(shape: ShapeBuilder, kit: Kit, a: Ground2, b: Ground2, level: number, out: Ground2, step = 3): number {
  const { site } = kit;
  const way = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.round(way / step));
  const land = (x: number, z: number, off: number): number => site.land(x + out[0] * off, z + out[1] * off, level - 1);
  // Seen from outside, a wall runs from left to right.
  const right = (b[0] - a[0]) * out[1] - (b[1] - a[1]) * out[0] > 0;
  let drop = 0;
  for (let i = 0; i < n; i++) {
    const at = (t: number): Ground2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const [p, q] = [at(i / n), at((i + 1) / n)];
    const [hp, hq] = [land(p[0], p[1], 1.3), land(q[0], q[1], 1.3)];
    const mean = level - (hp + hq) / 2;
    drop += mean / n;
    const point = ([x, z]: Ground2, off: number, y: number): Point => [x + out[0] * off, y, z + out[1] * off];
    const quad = (l0: Point, r0: Point, r1: Point, l1: Point, skin: Skin, shade: readonly [number, number, number, number]): void => {
      shape.quad(l0, r0, r1, l1, skin, shade);
    };
    if (mean > 0.3) {
      // Battered a little; the rim is of flat stones.
      const foot = (g: Ground2, h: number): Point => point(g, 0.34 + 0.12 * (level - h), Math.min(h, land(g[0], g[1], 0.6)) - 0.6);
      const [l, r, hl, hr] = right ? [p, q, hp, hq] : [q, p, hq, hp];
      quad(foot(l, hl), foot(r, hr), point(r, 0.34, level + 0.04), point(l, 0.34, level + 0.04), DRY, [0.45, 0.45, 1, 1]);
      quad(point(l, 0.34, level + 0.04), point(r, 0.34, level + 0.04), point(r, -0.45, level + 0.05), point(l, -0.45, level + 0.05), COPING, [1, 1, 0.8, 0.8]);
    } else if (mean < -0.35) {
      const [l, r, hl, hr] = right ? [q, p, hq, hp] : [p, q, hp, hq];
      const top = (h: number): number => Math.max(level + 0.3, h + 0.18);
      quad(point(l, -0.1, level - 0.5), point(r, -0.1, level - 0.5), point(r, 0.1, top(hr)), point(l, 0.1, top(hl)), DRY, [0.5, 0.5, 0.95, 0.95]);
      quad(point(l, 0.1, top(hl)), point(r, 0.1, top(hr)), point(r, 1.5, hr - 0.15), point(l, 1.5, hl - 0.15), COPING, [1, 1, 0.8, 0.8]);
    }
  }
  return drop;
}
