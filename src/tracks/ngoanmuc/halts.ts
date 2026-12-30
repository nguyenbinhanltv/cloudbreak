import type { Kit } from '../../world/landmarks/kit';
import type { KeepClear } from '../../world/plans/flora';
import type { Side } from '../types';
import { CONCRETE, highest, layFloor, local, RUBBLE, type Floor } from './ground';

/**
 * Two places to stop on the outside of the open hairpins, where every driver looks while braking: a spirit house for the
 * travellers over the ravine of the old piers, and a stall with coconuts, stools and parked motorbikes at the fourth hairpin.
 */
interface Halt {
  s: number;
  side: Side;
  halfW: number;
  halfD: number;
  /** Metres from the barrier to its front edge. */
  out: number;
  /** Model, metres to its left and to its front, turn, size, board of a stall. */
  things: readonly (readonly [model: string, a: number, b: number, turn: number, scale?: number, board?: string])[];
}

const HALTS: readonly Halt[] = [
  {
    s: 1606, side: 'left', halfW: 3.6, halfD: 2.5, out: 0.7,
    things: [['shrine', 0, -0.6, 0, 1.15], ['festival', -3.0, 0.6, 0.5], ['festival', 3.0, 0.4, 0.7]],
  },
  {
    s: 2244, side: 'left', halfW: 8.2, halfD: 3.2, out: 0.7,
    things: [
      ['stall_tarp', -3.4, -0.7, 0.1, 1.1, 'coconut'], ['chairs_table', 1.2, -0.6, 0.5], ['chairs_table', 4.0, -1.0, 1.9], ['bench', 2.6, -2.7, Math.PI],
      ['motorbike_c', 5.9, 1.2, 0.5], ['motorbike_a', 7.1, 0.9, 0.7], ['festival', -7.6, 0.6, 0.4], ['festival', 7.8, -2.4, 0.4],
    ],
  },
];

/** Plants keep off their floors. */
export const haltsClear: readonly KeepClear[] = HALTS.map(({ s, side, halfW, halfD, out }) => ({ shape: 'verge', side, from: s - halfW - 0.6, to: s + halfW + 0.6, near: out - 0.4, far: out + 2 * halfD + 0.8 }));

export function placeHalts(kit: Kit): void {
  const { near, path, site, library } = kit;
  const p = { x: 0, y: 0, z: 0 };
  HALTS.forEach((halt, k) => {
    const { s, side, halfW, halfD, out: gap, things } = halt;
    const sign = side === 'left' ? -1 : 1;
    const edge = site.edge(s, sign);
    path.toWorld(s, sign * edge, p);
    const road = p.y;
    path.toWorld(s, sign * (edge + gap + halfD), p);
    const floor: Floor = { at: [p.x, p.z], halfW, halfD, turn: site.heading(s) + (sign > 0 ? -Math.PI / 2 : Math.PI / 2), y: road };
    floor.y = Math.max(road - 0.12, Math.min(road + 0.3, highest(kit, floor) + 0.04));
    const area = kit.areaAt(s);
    const shape = kit.shape();
    layFloor(kit, shape, floor, CONCRETE, RUBBLE, [0, 0.5, 0.5, 0.5]);
    kit.raise(`ngoanmuc:halt-${k}`, shape, { area });
    for (const [model, a, b, turn, scale = 1, board] of things) {
      const [x, z] = local(floor, a, b);
      near.place(board ? library.variant(model, { board }) : model, site.free(x, floor.y, z, floor.turn + turn, scale), { area, detail: 1.3 });
    }
  });
}
