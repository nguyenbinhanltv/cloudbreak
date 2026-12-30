import type { RoadsideSet, StoneSpot } from '../../world/plans/landmarks';
import type { Side } from '../types';

const LEFT: Side = 'left';
const RIGHT: Side = 'right';

/** Where a wall or a cut stands on the right: a stone would end up on top of it, so it stands on the open side. */
const WALLED: readonly (readonly [number, number])[] = [[395, 480], [635, 765], [845, 995], [1578, 1725], [1750, 1900], [2225, 2392], [2420, 2815]];

/** Highway 27 down to Sông Pha: kilometre 16 to 19 of the pass. None of the small posts stands in front of the two great views. */
function stones(): StoneSpot[] {
  const out: StoneSpot[] = [];
  for (let s = 140; s <= 3440; s += 100) {
    const hundred = ((((s - 440) / 100) % 10) + 10) % 10;
    if ((s > 1040 && s < 1430) || (s > 1508 && s < 1560)) continue;
    const side = WALLED.some(([from, to]) => s > from && s < to) ? LEFT : RIGHT;
    out.push(hundred ? { s, side, hundred } : { s, side, km: 16 + (s - 440) / 1000 });
  }
  return out;
}

/** The roadside of the document: signs on the right, where the arriving driver looks; nothing from s 1048 to 1340 and from 1508 to 1560. */
export const roadside: RoadsideSet = {
  signs: [
    { sign: 'w219', s: 40, plate: 'plate_nine' },
    { sign: 'w201a', s: 200 },
    { sign: 'w201b', s: 360 },
    { sign: 'w201a', s: 535 },
    { sign: 'w202a', s: 846, plate: 'plate_bends' },
    { sign: 'w201b', s: 1432 },
    { sign: 'w201a', s: 1728 },
    { sign: 'w201b', s: 2095 },
    { sign: 'w228b', s: 2350 },
    { sign: 'w201a', s: 2606 },
    { sign: 'w219', s: 2935, plate: 'plate_nine' },
    { sign: 'r420', s: 3330 },
  ],
  curves: [
    { side: RIGHT, from: 1000, to: 1044, step: 11, red: true },
    { side: LEFT, from: 1564, to: 1640, step: 12, red: true },
    { side: RIGHT, from: 1836, to: 1900, step: 13, red: true },
    { side: LEFT, from: 2196, to: 2280, step: 12, red: true },
    { side: RIGHT, from: 2764, to: 2824, step: 12, red: true },
    { side: RIGHT, from: 600, to: 844, step: 36 },
  ],
  posts: [
    { side: LEFT, from: -136, to: 470, step: 12 },
    { side: LEFT, from: 520, to: 636, step: 12 },
    { side: LEFT, from: 764, to: 926, step: 12 },
  ],
  stones: stones(),
  mirrors: [{ s: 1028, side: RIGHT }, { s: 2238, side: LEFT }],
  ramps: [],
  grates: [
    { side: RIGHT, from: 420, to: 476, step: 30 },
    { side: RIGHT, from: 645, to: 755, step: 30 },
    { side: RIGHT, from: 860, to: 985, step: 30 },
    { side: LEFT, from: 1050, to: 1500, step: 30 },
    { side: RIGHT, from: 1590, to: 1890, step: 30 },
    { side: LEFT, from: 1905, to: 2225, step: 30 },
    { side: RIGHT, from: 2240, to: 2800, step: 30 },
    { side: LEFT, from: 2815, to: 3285, step: 30 },
  ],
  lines: [Array.from({ length: 13 }, (_, i) => ({ s: 3262 + i * 39.5, side: RIGHT, out: 24 - 8.5, model: i % 4 === 2 ? 'pole_coast_lamp' : i % 2 ? 'pole_coast_b' : 'pole_coast_a' }))],
  pylons: [[[-850, 625], [-560, 715], [-250, 830], [110, 950], [500, 1060], [920, 1220], [1370, 1480], [1850, 1800], [2360, 2180], [2900, 2600]]],
  things: [
    { model: 'sign_name', s: 118, side: RIGHT, out: 2.4, pictures: { face: 'name_pass' } },
    { model: 'sign_name', s: 2978, side: RIGHT, pictures: { face: 'name_view' } },
    { model: 'height_post', s: 478, side: RIGHT, out: 0.5, turn: -0.12, pictures: { board: 'cao473' }, detail: 1.4 },
    { model: 'height_post', s: 1722, side: RIGHT, out: 0.9, turn: -0.12, pictures: { board: 'cao370' }, detail: 1.4 },
    { model: 'height_post', s: 2050, side: RIGHT, out: 1.0, turn: -0.12, pictures: { board: 'cao343' }, detail: 1.4 },
    { model: 'height_post', s: 2391, side: RIGHT, out: 0.9, turn: -0.12, pictures: { board: 'cao314' }, detail: 1.4 },
  ],
  flags: [
    { side: RIGHT, from: 20, to: 110, step: 15 },
    { side: RIGHT, from: 3290, to: 3390, step: 12.5 },
    { side: LEFT, from: 3290, to: 3390, step: 12.5 },
  ],
  bunting: [{ side: RIGHT, from: 3340, to: 3396 }],
  gantries: [
    { model: 'gantry_start', s: 0 },
    { model: 'gantry_finish', s: 3400 },
  ],
};
