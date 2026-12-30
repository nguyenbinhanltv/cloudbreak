import type { PostRun, RoadsideSet, SignSpot } from '../../world/plans/landmarks';
import type { RoadPath } from '../../world/RoadPath';
import type { Side } from '../types';

/** Metres from the middle of the road, turned into metres from the face of the barrier. */
function outside(path: RoadPath, s: number, side: Side, d: number): number {
  return d - path.lookup(side === 'left' ? path.halfLeft : path.halfRight, s) - path.def.shoulder;
}

/** The slopes are printed on the signs themselves, as the standard has it, so there is no plate below them. */
const SIGNS: readonly (readonly [s: number, sign: string])[] = [
  [330, 'w201a'], [585, 'w201b'], [640, 'w232'], [980, 'w219_8'], [1430, 'w201a'], [1840, 'w220'], [1960, 'w230'], [2115, 'w201b'],
  [2440, 'w202'], [2500, 'w228'], [3040, 'w219_6'], [3440, 'w201a'], [3855, 'w201b'], [4010, 'w201a'], [4185, 'r420'], [4330, 'w224'],
];

/** Beads of red glass on the rail where the land falls away. Between the last block and the first sign of the bay there is nothing. */
const REFLECTORS: readonly (readonly [from: number, to: number])[] = [[-120, 690], [1106, 1516], [1896, 2216], [2458, 2546], [3524, 3920]];

/**
 * The roadside of the document: signs right, where the arriving driver looks, arrows only where the road asks for them,
 * red-capped stones along the cape. The left side stays low, because everything worth seeing lies there.
 */
export function roadside(path: RoadPath): RoadsideSet {
  const reflectors = REFLECTORS.map(([from, to]): PostRun => ({ side: 'left', from, to, step: 24, model: 'reflector' }));
  return {
    signs: SIGNS.map(([s, sign]): SignSpot => ({ s, sign })),
    curves: [
      { side: 'right', from: 1535, to: 1870, step: 24 },
      { side: 'left', from: 2225, to: 2450, step: 16, red: true },
      { side: 'right', from: 3560, to: 3880, step: 40 },
      { side: 'left', from: 3955, to: 4075, step: 24 },
      { side: 'right', from: 4115, to: 4300, step: 24 },
    ],
    posts: [{ side: 'left', from: 700, to: 1100, step: 10 }, ...reflectors],
    stones: [620, 1620, 2620, 3620, 4620].map((s, i) => ({ s, side: 'right', km: 14 + i })),
    mirrors: [{ s: 2335, side: 'left' }, { s: 4010, side: 'left' }],
    ramps: [],
    grates: [[706, 1176], [1186, 1476], [2066, 2466], [2536, 3196], [3436, 3636], [3926, 4096]].map(([from, to]) => ({ side: 'right', from, to, step: 30 })),
    // The power line leaves the road three times: poles.ts.
    lines: [],
    pylons: [],
    things: [
      // The viewpoint on the cape, behind the white blocks: two benches and a table that look out to sea, and a map of the coast.
      { model: 'seat', s: 847.6, side: 'left', out: outside(path, 847.6, 'left', 13), turn: Math.PI / 2 + 0.24, pad: [1, 0.6, 0.6] },
      { model: 'round_table', s: 850, side: 'left', out: outside(path, 850, 'left', 13.4), turn: 0.4, pad: [1, 0.8, 0.8] },
      { model: 'seat', s: 852.7, side: 'left', out: outside(path, 852.7, 'left', 13.1), turn: Math.PI / 2 - 0.3, pad: [1, 0.6, 0.6] },
      { model: 'map_board', s: 905, side: 'left', out: outside(path, 905, 'left', 13), turn: -0.75, pad: [1, 0.4, 0.4], detail: 1.6 },
    ],
    flags: [
      { side: 'right', from: 20, to: 110, step: 10 },
      { side: 'left', from: 4390, to: 4490, step: 12.5 },
      { side: 'right', from: 4390, to: 4490, step: 12.5 },
    ],
    bunting: [{ side: 'left', from: 4442, to: 4498 }, { side: 'right', from: 4442, to: 4498 }],
    gantries: [{ model: 'gantry_start', s: 0 }, { model: 'gantry_finish', s: 4500 }],
  };
}
