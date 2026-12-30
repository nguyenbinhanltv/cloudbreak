import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import type { KeepClear } from '../../world/plans/flora';
import type { Side } from '../types';

/**
 * What people have put up along the empty first kilometre and at the cut: basket boats set on edge to dry, a spirit house for the
 * travellers, a coffee stall at the viewpoint, and the flags of the holiday at the end of April. All of it is higher than the guard
 * rail, or nobody would see it from the road.
 */
type Thing = readonly [model: string, s: number, d: number, turn: number, scale?: number, pictures?: Readonly<Record<string, string>>];

const THINGS: readonly Thing[] = [
  // On the level ground before the first bend: incense for a safe journey.
  ['shrine', 421, -11.4, 0.55, 1.5],
  ['festival', 417.6, -10.9, 0.5],
  ['festival', 425, -10.9, 0.7],
  // Mũi San Hô, past the benches: coffee with a view of the bay, and the motorbikes of those who drink it.
  ['stall_tarp', 874.6, -12.7, 0.5, 1.05, { board: 'shop3' }],
  ['parasol_a', 866.5, -11.6, 1.2],
  ['parasol_b', 881.4, -11.8, 1.9],
  ['chairs_table', 870, -11.5, 0.4],
  ['chairs_table', 884.8, -11.6, 2.1],
  ['motorbike_b', 888, -10.9, 0.5],
  ['motorbike_d', 889.5, -10.9, 0.62],
  ['motorbike_a', 891.1, -11, 0.45],
];

/** Basket boats on edge: station, metres right of the middle, direction their mouth looks to, how far they lean back. */
const BOATS: readonly (readonly [model: string, s: number, d: number, turn: number, lean: number])[] = [
  ['coracle_b', 214, -10.6, 0.5, 0.36], ['coracle_b', 217.6, -10.9, 0.8, 0.42], ['coracle_b', 221.4, -10.6, 0.35, 0.34], ['coracle_b', 232, -10.7, 0.7, 0.4], ['coracle_b', 235.4, -10.5, 0.45, 0.36],
];

/** National flags on bamboo poles: on the bank beside the first straight, before the cut and where it lets go of the bay. */
const FLAGS: readonly (readonly [side: Side, from: number, to: number, step: number, out: number])[] = [
  ['right', 134, 414, 28, 2.1], ['right', 2476, 2524, 16, 2.1], ['left', 2952, 3000, 16, 0.8],
];

/** Plants keep off all of it. */
export const stopsClear: readonly KeepClear[] = [
  { shape: 'verge', side: 'left', from: 211, to: 238, near: 0, far: 4 },
  { shape: 'verge', side: 'left', from: 416, to: 427, near: 0, far: 4.5 },
  { shape: 'verge', side: 'left', from: 863, to: 894, near: 0, far: 4.5 },
];

const UP = new Vector3(0, 1, 0);
const ACROSS = new Vector3(1, 0, 0);

export function placeStops(kit: Kit): void {
  const { near, path, site, library } = kit;
  const p = new Vector3();
  for (const [model, s, d, turn, scale = 1, pictures] of THINGS) {
    near.place(pictures ? library.variant(model, pictures) : model, site.beside(s, d, { turn, scale }), { area: kit.areaAt(s), detail: 1.2 });
  }
  for (const [model, s, d, turn, lean] of BOATS) {
    path.toWorld(s, d, p);
    p.y = site.ground(s, d) + 0.9;
    const q = new Quaternion().setFromAxisAngle(UP, site.heading(s) + turn).multiply(new Quaternion().setFromAxisAngle(ACROSS, Math.PI / 2 - lean));
    near.place(model, new Matrix4().compose(p, q, new Vector3(1, 1, 1)), { area: kit.areaAt(s), detail: 1.2 });
  }
  // The cloth of the model is square: drawn out to two by three.
  const flag = library.variant('festival', { festival: 'flag_vn' });
  const stretched = new Vector3(1.5, 1, 1);
  for (const [side, from, to, step, out] of FLAGS) {
    const sign = side === 'left' ? -1 : 1;
    for (let s = from; s <= to; s += step) {
      const d = sign * (site.edge(s, sign) + out);
      path.toWorld(s, d, p);
      near.place(flag, site.free(p.x, site.ground(s, d) - 0.1, p.z, site.heading(s) + 0.35 * Math.sin(s), stretched), { area: kit.areaAt(s), detail: 1.2 });
    }
  }
}
