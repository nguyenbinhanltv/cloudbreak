import type { Ground2, KeepClear } from '../../world/plans/flora';
import { createRandom } from '../../world/road/noise';
import { RoadPath } from '../../world/RoadPath';
import { VinhHy } from '../VinhHy';

/**
 * Where everything built stands, as plain data from the road and the document. The buildings are put up from it, and the
 * plants go round it, so it knows nothing of the land: heights are read when things are placed.
 */

/** Stretches of the road from which nothing of the bay may be seen: behind the massif and in the gap. */
export const BEHIND: readonly (readonly [number, number])[] = [[2340, 2932]];

/** Front width and depth in metres of the houses in places/vinhhy/houses.py. */
const SIZE: Readonly<Record<string, readonly [width: number, depth: number]>> = {
  shop_a: [4.6, 11], shop_b: [5, 11], shop_c: [4.8, 11], tube_a: [4.4, 12.5], tube_b: [4.8, 12.5], tube_c: [4.6, 12.5],
  porch_a: [5.4, 11], porch_b: [5.8, 11], porch_c: [5, 11], cafe_a: [6, 11.5], cafe_b: [5.6, 11.5], workshop: [5.6, 12],
  back_a: [5.4, 9], back_b: [5.8, 8.5], back_c: [4.8, 10.5], back_d: [5.2, 9.5], back_e: [4.8, 10], back_f: [5.6, 8.5],
  public: [17, 11],
};

export interface House {
  model: string;
  /** Middle of the front wall, in road coordinates. */
  s: number;
  d: number;
  /** Radians away from facing the road. */
  yaw: number;
  /** 1 = beside the road, 6 = the last one inland. */
  row: number;
  /** Light and colour of its paint, -1..1 each. */
  tone: readonly [number, number];
}

/** What lies between two houses of the first row. */
export interface Yard {
  from: number;
  to: number;
  /** 0..1, decides what stands in it. */
  kind: number;
}

/** Lanes of five metres that lead inland. */
export const LANES = [4330, 4450, 4570, 4690] as const;
export const LANE_END = 154;
/** Fronts of the rows. */
export const ROWS = [16, 40, 62, 86, 112, 140] as const;
/** The low building with the flagpole, back from the road between the second lane and the houses before it. */
export const PUBLIC = { s: 4436.5, d: 25 } as const;

/** Pieces of the first row between the lanes, and how many houses stand in each. */
const BLOCKS = [[4226, 4326.6, 11], [4333.4, 4426, 11], [4453.4, 4566.6, 13], [4573.4, 4686.6, 13], [4693.4, 4833, 16]] as const;
const SHOPS = ['tube_a', 'shop_b', 'shop_a', 'tube_c', 'shop_c', 'tube_b', 'porch_b', 'tube_a', 'porch_a', 'shop_a', 'tube_b', 'porch_c', 'cafe_a', 'shop_b', 'tube_c', 'cafe_b'] as const;
const PLAIN = ['back_a', 'back_b', 'back_c', 'back_d', 'back_e', 'back_f', 'back_b', 'back_a', 'porch_a', 'back_d', 'porch_c', 'back_c', 'tube_c'] as const;

type Random = () => number;
/** Something else than the last few. */
function pick(random: Random, from: readonly string[], last: string[]): string {
  let name = from[0];
  for (let i = 0; i < 12; i++) {
    name = from[Math.floor(random() * from.length)];
    if (!last.includes(name)) break;
  }
  last.push(name);
  if (last.length > 3) last.shift();
  return name;
}

/** Làng Chài: rows parallel to the road, rich beside it and plain behind. */
export const VILLAGE: { houses: readonly House[]; yards: readonly Yard[] } = (() => {
  const random = createRandom(4611);
  const houses: House[] = [{ model: 'public', ...PUBLIC, yaw: 0, row: 1, tone: [0, 0] }];
  const yards: Yard[] = [];
  const tone = (): [number, number] => [random() * 2 - 1, random() * 2 - 1];
  const last: string[] = [];
  let workshops = 0;
  for (const [from, to, n] of BLOCKS) {
    // Twos, threes and fours wall to wall, yards between them.
    const groups: string[][] = [];
    for (let left = n as number; left > 0; ) {
      const size = Math.min(left, 1 + Math.floor(random() * 3.4));
      groups.push(Array.from({ length: size }, () => pick(random, SHOPS, last)));
      left -= size;
    }
    if (from > 4500 && workshops++ < 2) groups[1][0] = 'workshop';
    const wide = groups.flat().reduce((sum, m) => sum + SIZE[m][0] + 0.12, 0);
    const shares = groups.slice(1).map(() => 0.55 + random());
    const unit = (to - from - wide) / shares.reduce((a, b) => a + b, 0);
    let s = from;
    groups.forEach((group, i) => {
      if (i) {
        yards.push({ from: s, to: s + shares[i - 1] * unit, kind: random() });
        s += shares[i - 1] * unit;
      }
      const back = random() * 1.1;
      for (const model of group) {
        const w = SIZE[model][0];
        houses.push({ model, s: s + w / 2 + 0.06, d: ROWS[0] + back + random() * 0.35, yaw: (random() - 0.5) * 0.025, row: 1, tone: tone() });
        s += w + 0.12;
      }
    });
  }
  // Behind: loose rows, some houses turned towards the nearest lane.
  const counts = [29, 27, 13, 12, 10];
  counts.forEach((n, k) => {
    const step = (4826 - 4232) / n;
    for (let i = 0; i < n; i++) {
      let s = 4232 + (i + 0.5 + (random() - 0.5) * 0.62) * step;
      const lane = LANES.find((l) => Math.abs(l - s) < 6.5);
      if (lane) s = lane + (s < lane ? -6.8 : 6.8);
      // The flag and the hall of the low building keep their garden.
      if (k === 0 && Math.abs(s - PUBLIC.s) < 13) continue;
      const beside = LANES.find((l) => Math.abs(l - s) < 13);
      const turned = beside !== undefined && random() < 0.4;
      const model = pick(random, PLAIN, last);
      const out = ROWS[k + 1] + (random() - 0.5) * 5;
      houses.push(turned
        ? { model, s: beside + (s < beside ? -3.6 : 3.6), d: out + 5, yaw: s < beside ? -Math.PI / 2 : Math.PI / 2, row: k + 2, tone: tone() }
        : { model, s, d: out, yaw: (random() - 0.5) * 0.22, row: k + 2, tone: tone() });
    }
  });
  return { houses, yards };
})();

/** Which way the front of a house beside the right-hand edge looks, for `Site.free`. */
export const facing = (path: RoadPath, s: number, yaw: number): number => path.lookup(path.heading, s) - Math.PI / 2 + yaw;

/** The edge of the quay: distance left of the middle of the road, for every station of it. */
export const QUAY = { from: 4311, to: 4840, level: 2.44, foot: 15.8 } as const;
/** It stands two metres before the land, which falls away under it. */
export const quayEdge = (s: number): number => 2 + (s < 4500 ? 27.6 + ((s - 4311) / 189) * 0.6 : 28.2 - ((s - 4500) / 340) * 0.3);

export const PIER = { from: [177, 3299], to: [222, 3246], bays: 12 } as const;
export const SHRINE = { x: -79, z: 2862 } as const;
export const KIOSK = { x: 21, z: 1430 } as const;
export const TOWERS: readonly Ground2[] = [[-560, -400], [-640, 100], [-720, 620], [-760, 1180], [-820, 1750], [-760, 2260]];

let own: RoadPath | null = null;
/** World x and z of road coordinates, before any world is loaded. */
function ground(s: number, d: number): Ground2 {
  own ??= new RoadPath(VinhHy);
  const p = { x: 0, y: 0, z: 0 };
  own.toWorld(s, d, p);
  return [p.x, p.z];
}

/** What the plants leave free beside the roadside furniture: houses, lanes, the quay, the terrace of the shrine, bays for cars. */
export function builtGround(): KeepClear[] {
  const out: KeepClear[] = [];
  own ??= new RoadPath(VinhHy);
  for (const { model, s, d, yaw } of VILLAGE.houses) {
    const turn = facing(own, s, yaw);
    const [width, depth] = SIZE[model];
    const [x, z] = ground(s, d);
    out.push({ shape: 'box', x: x - (Math.sin(turn) * depth) / 2, z: z - (Math.cos(turn) * depth) / 2, halfX: width / 2 + 0.3, halfZ: depth / 2 + 0.9, yaw: (turn * 180) / Math.PI });
  }
  for (const { from, to } of VILLAGE.yards) out.push({ shape: 'path', points: [ground(from, 16.6), ground(to, 16.6)], half: 0.5 });
  for (const s of LANES) out.push({ shape: 'path', points: [ground(s, 9), ground(s, LANE_END)], half: 2.9 });
  const mid = (4311 + 4840) / 2;
  out.push(
    { shape: 'path', points: [ground(QUAY.from - 4, -18.5), ground(mid, -18.5), ground(QUAY.to, -18.5)], half: 10.4 },
    { shape: 'box', x: SHRINE.x, z: SHRINE.z, halfX: 6.5, halfZ: 8.5, yaw: 135 },
    { shape: 'path', points: [[-84, 2870], [-92, 2888]], half: 1.6 },
    { shape: 'box', x: KIOSK.x, z: KIOSK.z, halfX: 4, halfZ: 4.5 },
    { shape: 'verge', side: 'left', from: 843, to: 857, near: 0, far: 5.5 },
    { shape: 'verge', side: 'left', from: 902, to: 908, near: 0, far: 4.5 },
    // Heads of the culvert.
    { shape: 'box', x: -112, z: 3037, halfX: 7, halfZ: 7 },
    { shape: 'box', x: -80, z: 3036, halfX: 7, halfZ: 7 },
  );
  return out;
}
