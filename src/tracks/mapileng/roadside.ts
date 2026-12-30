import type { Side } from '../types';
import type { RoadsideSet, StoneSpot } from '../../world/plans/landmarks';

const LEFT: Side = 'left';
const RIGHT: Side = 'right';

/** Highway 4C from Đồng Văn to Mèo Vạc: twelve kilometres are left at the first stone. Small posts count the hundreds between them. */
function stones(): StoneSpot[] {
  const out: StoneSpot[] = [];
  for (let s = 80; s <= 3480; s += 100) {
    const hundred = ((((s - 480) / 100) % 10) + 10) % 10;
    // The ridge with its view stays empty.
    if (s > 1346 && s < 1660 && hundred) continue;
    out.push(hundred ? { s, hundred } : { s, km: 146 + (s - 480) / 1000 });
  }
  return out;
}

/** The roadside of the document, all signs on the right where the arriving driver looks. Nothing stands left between s 1346 and 1660. */
export const roadside: RoadsideSet = {
  signs: [
    { sign: 'w220', s: -60 },
    { sign: 'w202b', s: 190 },
    { sign: 'w201b', s: 676 },
    { sign: 'w201a', s: 936 },
    // The sign itself says 10 %; the plate tells for how long.
    { sign: 'w219', s: 1352, plate: 's501_1,5 km' },
    { sign: 'w201b', s: 1540 },
    { sign: 'w201a', s: 1808 },
    { sign: 'w228b', s: 2040 },
    { sign: 'w202b', s: 2056 },
    { sign: 'w228b', s: 2460 },
    { sign: 'w201b', s: 2660 },
    { sign: 'w201a', s: 2872 },
  ],
  curves: [
    { side: LEFT, from: 748, to: 872, step: 9, red: true },
    { side: RIGHT, from: 1004, to: 1124, step: 9, red: true },
    { side: LEFT, from: 1672, to: 1776, step: 8, red: true },
    { side: RIGHT, from: 1872, to: 2006, step: 9, red: true },
    { side: LEFT, from: 2778, to: 2882, step: 8, red: true },
    { side: LEFT, from: 2080, to: 2180, step: 16 },
    { side: RIGHT, from: 2920, to: 3044, step: 14 },
  ],
  posts: [],
  stones: stones(),
  mirrors: [{ s: 812, side: LEFT }, { s: 1064, side: RIGHT }, { s: 1940, side: RIGHT }],
  ramps: [],
  // The concrete channel at the foot of the cuts is open; slabs with grates lie over it here and there.
  grates: [{ side: LEFT, from: 262, to: 1340, step: 42 }, { side: RIGHT, from: 1884, to: 2890, step: 42 }],
  // The line of the village goes over the fields (POLES in layout.ts), not along the barrier.
  lines: [],
  pylons: [],
  things: [],
  flags: [
    { side: RIGHT, from: -120, to: -20, step: 12.5 },
    { side: LEFT, from: 3080, to: 3190, step: 11 },
  ],
  bunting: [],
  gantries: [
    { model: 'gantry_start', s: 0 },
    { model: 'gantry_finish', s: 3200 },
  ],
};
