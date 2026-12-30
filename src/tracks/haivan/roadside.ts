import type { Side } from '../types';
import type { PoleSpot, RoadsideSet, StoneSpot } from '../../world/plans/landmarks';
import type { Ground2 } from '../../world/plans/flora';

const LEFT = 'left';
const RIGHT = 'right';

/**
 * The power line. It keeps to the mountain side wherever the sea opens up and crosses the road at bends, where the
 * wires then run across the view. a = plain, b = with transformer, c = with lamp and stay.
 */
const LINES: readonly (readonly (readonly [s: number, side: Side, kind: 'a' | 'b' | 'c'])[])[] = [
  [
    [-128, LEFT, 'a'], [-88, LEFT, 'a'], [-48, LEFT, 'a'], [-10, LEFT, 'c'], [32, LEFT, 'a'], [74, LEFT, 'a'], [116, LEFT, 'a'], [160, LEFT, 'b'],
    [204, LEFT, 'a'], [246, LEFT, 'a'], [290, LEFT, 'a'], [332, LEFT, 'a'], [374, LEFT, 'a'], [416, LEFT, 'a'], [458, LEFT, 'a'], [500, LEFT, 'c'],
    [540, LEFT, 'a'], [580, LEFT, 'a'], [622, LEFT, 'b'], [662, LEFT, 'a'], [704, RIGHT, 'a'], [744, RIGHT, 'c'], [786, LEFT, 'a'], [828, LEFT, 'a'],
    [868, LEFT, 'a'], [906, LEFT, 'a'], [946, LEFT, 'a'], [986, LEFT, 'b'], [1026, LEFT, 'a'], [1068, LEFT, 'a'], [1110, LEFT, 'a'],
    [1152, LEFT, 'a'], [1194, LEFT, 'a'], [1234, LEFT, 'a'], [1272, LEFT, 'c'],
  ],
  [
    [1490, RIGHT, 'c'], [1528, RIGHT, 'a'], [1566, RIGHT, 'a'], [1606, RIGHT, 'a'], [1646, RIGHT, 'a'], [1688, RIGHT, 'a'], [1708, LEFT, 'b'],
    [1748, LEFT, 'a'], [1790, LEFT, 'a'], [1832, LEFT, 'a'], [1874, LEFT, 'a'], [1916, LEFT, 'a'], [1958, LEFT, 'a'], [2000, LEFT, 'a'],
    [2044, LEFT, 'a'], [2088, LEFT, 'a'], [2130, LEFT, 'a'], [2172, LEFT, 'a'], [2212, LEFT, 'b'], [2252, LEFT, 'a'], [2292, LEFT, 'a'],
    [2332, LEFT, 'a'], [2374, LEFT, 'a'], [2416, RIGHT, 'a'], [2456, RIGHT, 'a'], [2496, RIGHT, 'a'], [2536, RIGHT, 'a'], [2576, LEFT, 'a'],
    [2618, LEFT, 'a'], [2660, LEFT, 'a'], [2702, LEFT, 'b'], [2746, LEFT, 'a'], [2790, LEFT, 'a'], [2834, LEFT, 'a'], [2878, LEFT, 'a'],
    [2922, LEFT, 'a'], [2966, LEFT, 'a'], [3010, LEFT, 'a'], [3054, LEFT, 'a'], [3098, LEFT, 'a'], [3142, LEFT, 'a'], [3184, LEFT, 'a'],
    [3226, LEFT, 'a'], [3268, LEFT, 'a'], [3310, LEFT, 'a'], [3352, LEFT, 'a'], [3394, LEFT, 'a'], [3436, LEFT, 'b'], [3478, LEFT, 'a'],
    [3520, LEFT, 'a'], [3560, LEFT, 'c'], [3614, LEFT, 'a'], [3656, LEFT, 'a'], [3698, LEFT, 'a'], [3740, LEFT, 'a'], [3782, LEFT, 'a'],
    [3824, LEFT, 'a'], [3866, LEFT, 'c'],
  ],
];

/** The high-voltage line over the pass. It stays out of the open sea views. */
export const PYLONS: readonly Ground2[] = [
  [-455, 40], [-470, -270], [-520, -590], [-500, -900], [-452, -1210], [-520, -1480], [-640, -1770], [-760, -2060], [-880, -2360], [-1130, -2590],
];

/** Kilometre stones count down towards Lang Co; the small ones in between carry the hundreds. */
function stones(): StoneSpot[] {
  const out: StoneSpot[] = [];
  for (let k = 0; k < 4; k++) {
    const s = 500 + k * 1000;
    out.push({ s, km: 905 - k });
    if (k < 3) for (let h = 1; h <= 9; h++) out.push({ s: s + h * 100, hundred: 10 - h });
  }
  return out;
}

/** Laid out by hand: this road came first. */
export const roadside: RoadsideSet = {
  signs: [
    { sign: 'w202', s: 408 },
    { sign: 'w201a', s: 596 },
    { sign: 'w228', s: 648 },
    { sign: 'w201b', s: 768 },
    { sign: 'w201a', s: 1206 },
    { sign: 'w201b', s: 1476 },
    { sign: 'w228', s: 1744 },
    { sign: 'w219', s: 1772 },
    { sign: 'w202', s: 2128 },
    { sign: 'w228', s: 2334 },
    { sign: 'w201a', s: 3074 },
    { sign: 'w228', s: 3134 },
  ],
  curves: [
    { from: 524, to: 640, side: LEFT, step: 16.5 },
    { from: 702, to: 822, side: RIGHT, step: 15 },
    { from: 872, to: 988, side: LEFT, step: 11.5, red: true },
    { from: 1036, to: 1136, side: RIGHT, step: 14 },
    { from: 1202, to: 1282, side: LEFT, step: 13 },
    { from: 1326, to: 1462, side: RIGHT, step: 8.5, red: true },
    { from: 1570, to: 1702, side: LEFT, step: 9.4, red: true },
    { from: 2030, to: 2150, side: RIGHT, step: 20 },
    { from: 2216, to: 2336, side: LEFT, step: 17 },
    { from: 2400, to: 2536, side: RIGHT, step: 17 },
    { from: 3192, to: 3372, side: RIGHT, step: 18 },
  ],
  posts: [
    { from: 644, to: 868, side: RIGHT, step: 15 },
    { from: 1012, to: 1178, side: RIGHT, step: 14 },
    { from: 2174, to: 2696, side: RIGHT, step: 17 },
    { from: 2716, to: 3176, side: LEFT, step: 30 },
    { from: 3142, to: 3418, side: RIGHT, step: 18 },
  ],
  stones: stones(),
  mirrors: [
    { s: 739.5, side: RIGHT },
    { s: 936, side: LEFT },
    { s: 1389.8, side: RIGHT },
    { s: 1640, side: LEFT },
    { s: 2276, side: LEFT },
    { s: 3272, side: RIGHT },
  ],
  ramps: [2796],
  grates: [{ side: LEFT, from: -120, to: 3900, step: 38 }],
  lines: LINES.map((line) => line.map(([s, side, kind]): PoleSpot => ({ s, side, model: `pole_${kind}` }))),
  pylons: [[...PYLONS]],
  things: [
    // The drinks stall above the wall, just before the crest.
    { model: 'stall', s: 1720, side: LEFT, out: 4.1, turn: Math.PI / 2, pad: [4, 2, 6], detail: 0.55 },
    { model: 'feather_red', s: 1709, side: LEFT, out: 1.5, turn: 0.4 },
    { model: 'festival', s: 1727.5, side: LEFT, out: 1.6, turn: -0.5, lift: 0.3 },
  ],
  flags: [
    { side: RIGHT, from: -34, to: 62, step: 12 },
    { side: LEFT, from: -28, to: -8, step: 10 },
    { side: LEFT, from: 14, to: 62, step: 12 },
    { side: RIGHT, from: 3540, to: 3588, step: 12 },
    { side: RIGHT, from: 3612, to: 3672, step: 12 },
    { side: LEFT, from: 3536, to: 3584, step: 12 },
    { side: LEFT, from: 3612, to: 3660, step: 12 },
    { side: RIGHT, from: 2784, to: 2784, step: 12, models: ['feather_red'], turn: -0.3 },
    { side: LEFT, from: 2784, to: 2784, step: 12, models: ['feather_red'], out: 1.3, lift: 0, turn: 0.3 },
  ],
  bunting: [
    { side: RIGHT, from: 64, to: 120 },
    { side: RIGHT, from: 3676, to: 3732 },
  ],
  gantries: [
    { model: 'gantry_start', s: 0 },
    { model: 'gantry_finish', s: 3600 },
  ],
};
