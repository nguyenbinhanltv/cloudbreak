import type { Vector4 } from 'three';
import type { BarrierKind, Side } from '../../tracks/types';
import type { RoadLook, Rgb } from '../../world/plans/road';
import type { RoadPath } from '../../world/RoadPath';
import { surfaceMean } from '../../world/road/surfaces';

/** Metres between two entries. */
const STEP = 2;
/** Height of the wall; lower and upper edge of a rail; colour; 1 where single blocks stand. */
const WIDTH = 7;

const SIDES: readonly Side[] = ['left', 'right'];

const times = (a: readonly number[], b: readonly number[] = [1, 1, 1], f = 1): Rgb => [a[0] * b[0] * f, a[1] * b[1] * f, a[2] * b[2] * f];

/** What stands along both edges of a road, as simple as a car mirrors it. Built once, asked by every car in every frame. */
export class Roadsides {
  private readonly rows: readonly [Float32Array, Float32Array];
  readonly road: Rgb;
  readonly dust: { colour: Rgb; amount: number };

  constructor(readonly path: RoadPath, look: RoadLook) {
    const { masonry = {}, asphalt = {}, edge } = look;
    const moss = masonry.moss ?? 0.4;
    const green = masonry.mossColour ?? [0.055, 0.075, 0.022];
    // Moss lies on a good third of a wall at most.
    const grown = (c: Rgb): Rgb => c.map((v, i) => v + (green[i] - v) * 0.4 * moss) as unknown as Rgb;
    const block = masonry.blocks?.paint ?? surfaceMean('concrete');
    const kinds: Record<BarrierKind, { rail?: readonly [number, number]; hue: Rgb; apart?: boolean }> = {
      parapet: { rail: [-0.2, 0.76], hue: times(masonry.parapet?.paint ?? [0.66, 0.65, 0.6], undefined, 0.85), apart: true },
      wbeam: { rail: [0.43, 0.74], hue: [0.42, 0.43, 0.44] },
      blocks: { rail: [-0.2, masonry.blocks?.height ?? 0.6], hue: times(block, undefined, 0.9), apart: true },
      stoneparapet: { rail: [-0.2, 0.7], hue: times(surfaceMean(masonry.fieldstone ?? 'fieldstone'), masonry.fieldstoneTint) },
      fence: { rail: [0.1, 1.05], hue: times(surfaceMean('fence'), undefined, 0.7), apart: true },
      stonewall: { hue: grown(times(surfaceMean(masonry.stone ?? 'stonewall'), masonry.stoneTint)) },
      rockcut: { hue: grown(times(surfaceMean('granite'))) },
      bank: { hue: times(surfaceMean(masonry.earth ?? 'soil'), masonry.earthTint) },
      concretewall: { hue: grown(times(surfaceMean('concrete'), masonry.concreteTint)) },
    };
    const count = Math.ceil((path.sMax - path.sMin) / STEP) + 1;
    const rows = SIDES.map((side) => {
      const out = new Float32Array(count * WIDTH);
      for (let i = 0; i < count; i++) {
        const s = path.sMin + i * STEP;
        const { rail = [0, 0], hue, apart } = kinds[path.barrierAt(s, side)];
        out.set([path.wallHeight(s, side), rail[0], rail[1], ...hue, apart ? 1 : 0], i * WIDTH);
      }
      return out;
    });
    this.rows = [rows[0], rows[1]];
    this.road = times(surfaceMean('asphalt'), asphalt.tint, 0.8);
    const { colour = edge ? times(edge.colour, undefined, 1.8) : [0.2, 0.17, 0.13], amount = 0 } = asphalt.dust ?? {};
    this.dust = { colour: times(colour), amount: Math.min(1, 0.55 + amount) };
  }

  /** What stands at a station, `side` 0 left, 1 right. `face` and `hue` as in `CarSurface`. */
  at(s: number, side: 0 | 1, face: Vector4, hue: Vector4): void {
    const { path } = this;
    const rows = this.rows[side];
    const u = (path.clampS(s) - path.sMin) / STEP;
    const i = Math.min(rows.length / WIDTH - 2, Math.floor(u));
    const f = u - i;
    const a = i * WIDTH;
    const mix = (k: number): number => rows[a + k] + (rows[a + WIDTH + k] - rows[a + k]) * f;
    face.set(path.lookup(side ? path.halfRight : path.halfLeft, s) + path.def.shoulder, mix(0), mix(1), mix(2));
    hue.set(mix(3), mix(4), mix(5), mix(6));
  }
}
