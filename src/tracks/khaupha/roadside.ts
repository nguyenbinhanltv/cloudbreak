import type { Side } from '../types';
import type { PostRun, RoadsideSet, StoneSpot } from '../../world/plans/landmarks';
import type { Ground2 } from '../../world/plans/flora';

const LEFT: Side = 'left';
const RIGHT: Side = 'right';

/**
 * Low-voltage line from Bản Lìm down the last straight, left of the road and beyond the first fields. No wire crosses the
 * road, none hangs in the bowl.
 */
export const POWER_LINE: readonly Ground2[] = [
  [1078, -1236], [1100, -1205], [1097, -1151], [1091, -1097], [1091, -1025], [1087, -976], [1083, -929], [1078, -881], [1074, -833], [1070, -785],
  [1065, -738], [1063, -695], [1062, -654], [1064, -613], [1069, -572], [1075, -526], [1082, -479], [1089, -431], [1096, -384], [1103, -336],
  [1110, -289], [1117, -241], [1124, -194], [1131, -146], [1138, -99], [1145, -51], [1152, -4],
];

/** Highway 32 is at kilometre 279 where the race starts. The small posts between two stones count the hundreds. */
function stones(): StoneSpot[] {
  const out: StoneSpot[] = [];
  for (let s = 100; s <= 3700; s += 100) out.push(s % 1000 ? { s, hundred: (s / 100) % 10 } : { s, km: 279 + s / 1000 });
  return out;
}

/** White posts where the bowl opens: nothing higher than the parapet may stand there. */
const BOWL_POSTS: PostRun = { side: RIGHT, from: 1375, to: 1690, step: 25 };

export const roadside: RoadsideSet = {
  signs: [
    { sign: 'w201b', s: 150, plate: 's502_100' },
    { sign: 'w202a', s: 345 },
    { sign: 'w201b', s: 1215, plate: 's502_400' },
    { sign: 'w219', s: 1405, side: LEFT, plate: 's501_1,3 km' },
    // On the uphill side: to the right the bowl stays empty.
    { sign: 'w202a', s: 1645, side: LEFT },
    { sign: 'w228a', s: 1690, side: LEFT },
    { sign: 'w201b', s: 2275, plate: 'plate_slow' },
    { sign: 'w201a', s: 2608 },
    { sign: 'w230', s: 3095 },
  ],
  curves: [
    { from: 470, to: 590, side: RIGHT, step: 20 },
    { from: 665, to: 775, side: LEFT, step: 18 },
    { from: 826, to: 944, side: RIGHT, step: 18 },
    { from: 1012, to: 1098, side: LEFT, step: 20 },
    { from: 1915, to: 2045, side: LEFT, step: 18 },
    { from: 2112, to: 2218, side: RIGHT, step: 20 },
    { from: 2412, to: 2596, side: LEFT, step: 12, red: true },
    { from: 2736, to: 2860, side: RIGHT, step: 18 },
  ],
  posts: [BOWL_POSTS, { side: LEFT, from: 450, to: 594, step: 24 }, { side: RIGHT, from: 700, to: 790, step: 22 }, { side: RIGHT, from: 1716, to: 1896, step: 22 }, { side: RIGHT, from: 2060, to: 2330, step: 24 }],
  stones: stones(),
  mirrors: [],
  ramps: [],
  grates: [{ side: LEFT, from: 640, to: 2880, step: 38 }, { side: RIGHT, from: -130, to: 2600, step: 38 }],
  lines: [],
  pylons: [],
  things: [
    { model: 'sign_name', s: -118, side: RIGHT, pictures: { face: 'name_tule' } },
    { model: 'sign_name', s: 1338, side: LEFT, pictures: { face: 'name_pass' } },
    { model: 'sign_name', s: 2704, side: LEFT, pictures: { face: 'name_lim' } },
    // The festival of the new rice: five colours in pairs along the last straight.
    ...[3078, 3226, 3374, 3522].flatMap((s) => [LEFT, RIGHT].map((side) => ({ model: 'festival', s: s + (side === LEFT ? 0 : 5), side, out: 1.5, turn: side === LEFT ? -0.5 : 0.5, lift: 0.1 }))),
  ],
  flags: [
    { side: LEFT, from: 3690, to: 3788, step: 14, out: 1.5 },
    { side: RIGHT, from: 3690, to: 3788, step: 14, out: 1.5 },
  ],
  bunting: [{ side: RIGHT, from: -30, to: 40 }],
  gantries: [
    { model: 'gantry_start', s: 0 },
    { model: 'gantry_finish', s: 3800 },
  ],
};
