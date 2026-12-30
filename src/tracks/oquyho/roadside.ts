import type { Side } from '../types';
import type { PoleSpot, PostRun, RoadsideSet } from '../../world/plans/landmarks';
import { clearStretch, findBends, layOutRoadside } from '../../world/landmarks/layout';
import type { RoadPath } from '../../world/RoadPath';

/** The roadside of docs/WORLD_OQUYHO.md §7: laid out from the road, then corrected where the document decides. */

const LEFT = 'left';
const RIGHT = 'right';

/** Where the reflectors are the second light of the road: from the grid to the notch. */
export const FOG = { from: -140, to: 1366 };

/** How the edge of the fog forest is marked at a station: a post on the verge, one at the foot of a rock face, or a reflector on the wall. */
function markAt(path: RoadPath, s: number, side: Side): 'verge' | 'foot' | 'wall' {
  if (path.wallHeight(s, side) < 1.3 || path.barrierAt(s, side) === 'bank') return 'verge';
  return path.barrierAt(s, side) === 'stonewall' ? 'wall' : 'foot';
}

/** Posts with red heads on both sides of the fog forest: closer in bends, none on top of a high wall. */
function fogPosts(path: RoadPath): PostRun[] {
  const bends = findBends(path).filter((b) => b.radius < 260);
  const out: PostRun[] = [];
  for (const side of [LEFT, RIGHT] as const) {
    let open: PostRun | null = null;
    for (let s = FOG.from + 10; s < FOG.to; ) {
      const step = bends.some((b) => s > b.from - 10 && s < b.to + 10) ? 12 : 20;
      if (markAt(path, s, side) !== 'verge') open = null;
      else if (open && open.step === step) open.to = s;
      else out.push((open = { side, from: s, to: s, step, model: 'fog_post' }));
      s += step;
    }
  }
  return out;
}

/** What marks the mountain side, for the light of the cars: round reflectors on the moss walls, posts before the rock. */
export function wallMarks(path: RoadPath): { s: number; side: Side; post: boolean }[] {
  const out: { s: number; side: Side; post: boolean }[] = [];
  for (const side of [LEFT, RIGHT] as const) {
    for (let s = FOG.from + 4, k = 0; s < FOG.to; s += 8, k++) {
      const mark = markAt(path, s, side);
      if (mark === 'wall') out.push({ s, side, post: false });
      else if (mark === 'foot' && k % 2 === 0) out.push({ s, side, post: true });
    }
  }
  return out;
}

export function roadside(path: RoadPath): RoadsideSet {
  const set = layOutRoadside(path, { stones: { s: 440, km: 88, count: -1 }, post: 'fog_post' });

  set.signs = [
    { sign: 'fog_board', s: -118, side: LEFT },
    { sign: 'w220', s: 180 },
    { sign: 'w202a', s: 520 },
    { sign: 'w201b', s: 690 },
    { sign: 'w201a', s: 830 },
    { sign: 'w201b', s: 950 },
    { sign: 'w201b', s: 2230, plate: 'plate_gap' },
    { sign: 'w201b', s: 2280, plate: 'plate_gap' },
    { sign: 'w219', s: 2470 },
    { sign: 'w228a', s: 2600 },
    { sign: 'w201a', s: 2840 },
    { sign: 'bridge_board', s: 2950 },
    { sign: 'w219', s: 3060 },
    { sign: 'w228a', s: 3090 },
  ];
  const curve = (side: Side, from: number, to: number, step: number, red = true): RoadsideSet['curves'][number] => (red ? { side, from, to, step, red } : { side, from, to, step });
  set.curves = [
    curve(RIGHT, 640, 760, 12),
    curve(LEFT, 780, 900, 11.5),
    curve(RIGHT, 925, 1030, 10.5),
    curve(LEFT, 1070, 1310, 13),
    curve(LEFT, 2340, 2470, 8.5),
    curve(RIGHT, 2925, 3040, 9.5),
    curve(RIGHT, 2565, 2700, 15, false),
    curve(LEFT, 2715, 2840, 13, false),
    curve(LEFT, 3055, 3135, 12, false),
  ];
  set.mirrors = [{ s: 690, side: RIGHT }, { s: 840, side: LEFT }, { s: 2398, side: LEFT }];

  // Low poles on the uphill side of the forest road; the line ends at a transformer. Nothing on ridge and descent.
  const poles = Array.from({ length: 18 }, (_, i): PoleSpot => ({ s: -120 + 40 * i, side: RIGHT, model: i === 17 ? 'pole_b' : 'pole_a' }));
  set.lines = [poles];

  // Nothing between the grid and the stalls but the posts.
  clearStretch(set, { from: -46, to: -2, side: LEFT });
  // On the ridge and below it posts only in bends, as the rules lay them out.
  set.posts = [...fogPosts(path), ...set.posts.filter((p) => p.from >= FOG.to)];
  set.flags = [
    { side: RIGHT, from: 14, to: 62, step: 12 },
    { side: LEFT, from: 14, to: 62, step: 12 },
    { side: RIGHT, from: path.def.length - 60, to: path.def.length - 12, step: 12 },
    { side: LEFT, from: path.def.length - 60, to: path.def.length - 12, step: 12 },
    { side: LEFT, from: path.def.length + 12, to: path.def.length + 60, step: 12 },
  ];
  // The hamlet has hung out its pennants for the race.
  set.things.push(
    { model: 'festival', s: 3979, side: RIGHT, out: 2.4, turn: -0.5, lift: 0.1 }, { model: 'festival', s: 4056, side: RIGHT, out: 2.4, turn: -0.5, lift: 0.1 },
    { model: 'festival', s: 4122, side: RIGHT, out: 2.4, turn: -0.5, lift: 0.1 },
  );
  // The culverts and the parapets of the bridge are built by hand.
  for (const s of [690, 965, 2628, 3250, 3800]) set.stones = set.stones.filter((stone) => Math.abs(stone.s - s) > 4);
  // The numbers end with Km 85.
  set.stones = set.stones.filter((stone) => (stone.s < 2944 || stone.s > 3006) && stone.s < 4340);
  return set;
}
