import type { HeroKit, RockPlan } from '../../world/plans/rocks';
import { KARST_CUTS, KARST_HEROES, KARST_ROCKS } from '../../world/rocks/models';

/** How thick blades of limestone (đá tai mèo) stand beside the road, by station. */
function crowd(s: number, d: number): number {
  const out = Math.abs(d);
  // The villages and their fields: farmers have cleared them.
  if (s < 230 || s > 3050) return 0.22;
  if (s < 540) return 0.8;
  if (s < 1330) return out < 50 ? 2.2 : 1.1;
  // The bare ridge: nothing on the side of the canyon, single rows of blades on the other.
  if (s < 1660) return d < 0 ? 0.5 : 1.7;
  return 0.9;
}

const SMALL = ['blades_s1', 'blades_s2', 'blades_s3'];
const MIDDLE = ['blades_m1', 'blades_m2', 'blades_m3'];

/** Blades on the shoulder after the ridge: which, station, metres behind the blocks, size. */
const SHOULDER: readonly (readonly [string, number, number, number])[] = [
  ['s2', 1562, 19, 1.3], ['s1', 1569, 25, 1.1], ['m2', 1573, 41, 1.0], ['s3', 1577, 13, 1.2], ['m1', 1590, 44, 0.9], ['s1', 1594, 9, 1.0],
  ['s2', 1599, 17, 1.5], ['m3', 1604, 22, 1.2], ['l2', 1609, 40, 0.8], ['s3', 1617, 28, 1.4], ['m1', 1621, 35, 1.0], ['s2', 1633, 8, 1.0],
  ['s1', 1637, 24, 1.4], ['m2', 1641, 44, 1.1], ['s3', 1645, 15, 1.2], ['m3', 1657, 18, 0.9], ['s2', 1661, 38, 1.5], ['m1', 1667, 26, 1.1],
  ['m2', 1676, 22, 1.2], ['s1', 1683, 13, 1.4], ['l2', 1689, 36, 0.9], ['s3', 1697, 19, 1.5], ['m3', 1705, 28, 1.1],
];

/**
 * The rocks one remembers. The towers are shells round thinner ones of the land (TOWERS in places/mapileng.py): what is looked at from 50 to 300 m
 * needs ledges and channels that a grid of heights cannot have. Between them đá tai mèo, crowds of blades that all grow the same way.
 */
function heroes(kit: HeroKit): void {
  const { put, beside, strew } = kit;
  put('tower_gate', 590, -702, { y: 685 });
  put('needle_neck_a', 632, -528, { sink: 1, yaw: 20 });
  put('needle_neck_b', 642, -470, { sink: 1, yaw: 140 });
  put('needle_neck_c', 612, -398, { sink: 1, yaw: 250 });
  // Taller than its core of land: from the road below the cliff it has to be a needle.
  put('needle_brush', 1165, -108, { y: 430, tall: 1.3 });
  put('tower_fang', 1080, -325, { y: 400 });
  // The curtain: one leaning plate, and behind it the canyon.
  beside('plate_curtain', 1343, 'left', 2.2);

  // The ridge. A comb of blades stands behind the bed of buckwheat; before and after it single ones come down to the road.
  beside('blades_m1', 1412, 'right', 7, { yaw: 24, sink: 0.3 });
  beside('blades_l1', 1428, 'right', 21, { yaw: 12, sink: 0.5 });
  beside('blades_s2', 1434, 'right', 5.4, { yaw: 40 });
  beside('blades_m3', 1452, 'right', 34, { yaw: 8, sink: 0.4 });
  beside('blades_l2', 1473, 'right', 38, { yaw: 20, sink: 0.6 });
  beside('blades_m2', 1494, 'right', 35, { yaw: 10, sink: 0.4, scale: 1.1 });
  beside('blades_l1', 1520, 'right', 40, { yaw: -14, sink: 0.6, scale: 0.92 });
  beside('blades_m1', 1546, 'right', 26, { yaw: 30, sink: 0.4 });
  beside('blades_s1', 1552, 'right', 5.2, { yaw: 15 });
  beside('blades_m3', 1566, 'right', 9, { yaw: -20, sink: 0.3, scale: 1.1 });
  beside('blades_l2', 1584, 'right', 24, { yaw: 5, sink: 0.6 });
  beside('blades_s3', 1612, 'right', 5, { yaw: 60 });
  beside('blades_m2', 1626, 'right', 14, { yaw: 25, sink: 0.4 });
  beside('blades_l1', 1648, 'right', 27, { yaw: 40, sink: 0.6 });
  // The shoulder of the ridge, where it falls to the next gully: stone breaks through the grass in broken ranks that follow the joints.
  SHOULDER.forEach(([name, s, d, scale], i) => beside(`blades_${name}`, s, 'right', d, { yaw: 18 + ((i * 47) % 34), sink: 0.35 * scale, scale }));

  // Close to the road where the shoulder is highest: from the driver's seat it is not grass alone.
  beside('blades_l2', 1654, 'right', 13, { yaw: 30, sink: 0.6, scale: 0.95 });
  beside('blades_m3', 1664, 'right', 8, { yaw: 12, sink: 0.4, scale: 1.2 });
  beside('blades_l1', 1676, 'right', 15, { yaw: 22, sink: 0.6 });
  beside('blades_m1', 1688, 'right', 9, { yaw: 38, sink: 0.4, scale: 1.25 });
  beside('blades_l2', 1699, 'right', 17, { yaw: 16, sink: 0.6 });

  // The climb and the long bend: rock everywhere, the road between blades.
  for (const side of ['left', 'right'] as const) {
    strew({ names: [...MIDDLE, 'blades_l1', 'blades_l2'], side, from: 270, to: 540, near: 6, far: 45, each: 46, sink: 0.4 });
    strew({ names: SMALL, side, from: 420, to: 1330, near: 1.2, far: 9, each: 21, scale: [0.8, 1.3], sink: 0.1 });
    strew({ names: MIDDLE, side, from: 540, to: 1330, near: 2, far: 24, each: 24, scale: [0.8, 1.25], sink: 0.35 });
    strew({ names: ['blades_l1', 'blades_l2'], side, from: 540, to: 1330, near: 6, far: 55, each: 48, scale: [0.8, 1.2], sink: 0.6 });
    // Later only on the noses and over the cuts.
    strew({ names: SMALL, side, from: 1680, to: 3040, near: 1.2, far: 8, each: 52, scale: [0.8, 1.2], sink: 0.1 });
    strew({ names: [...MIDDLE, 'blades_l2'], side, from: 1680, to: 3040, near: 4, far: 40, each: 52, scale: [0.8, 1.2], sink: 0.4 });
  }

  // The rim across the canyon and the tops of the Head, against the sky.
  RIM.forEach(([name, x, z, y, scale], i) => put(`tower_rim_${name}`, x, z, { y, yaw: (i * 137) % 360, scale }));
}

/** Which one, middle, height of its ground line, size. */
const RIM: readonly (readonly [name: 'a' | 'b' | 'c', x: number, z: number, y: number, scale: number])[] = [
  ['a', 3360, -1060, 930, 0.9], ['b', 4100, -720, 700, 1.4], ['c', 5230, 290, 765, 1.7],
  ['c', 730, 120, 935, 0.36], ['b', 880, 235, 945, 0.3], ['c', 560, 20, 858, 0.3],
];

/** Hard grey limestone in thick beds, rust and cream where a slab fell off lately, black marks of water, hardly any moss. */
export const rocks: RockPlan = {
  look: {
    surface: 'limestone',
    tint: [[1.16, 1.2, 1.26], [1.66, 1.62, 1.54]],
    rust: { tint: [1.24, 0.98, 0.72], amount: 0.4 },
    moss: { amount: 0.16, colours: [[0.03, 0.033, 0.012], [0.085, 0.085, 0.03]] },
    streaks: 0.75,
    soil: { colour: [0.2, 0.125, 0.072], amount: 0.45 },
  },
  cuts: KARST_CUTS,
  loose: {
    models: KARST_ROCKS,
    groups: [
      [252, 'left', 6, 1, 1], [418, 'right', 7, 0.9, 2], [552, 'left', 7, 1.2, 3], [600, 'right', 8, 1.1, 4], [735, 'left', 8, 1, 5], [900, 'left', 8, 1.2, 6],
      [1000, 'left', 7, 1, 7], [1420, 'right', 9, 0.9, 8], [1505, 'right', 11, 0.8, 9], [1590, 'right', 10, 1, 10], [1790, 'right', 8, 1.1, 11],
      [1860, 'left', 7, 0.8, 12], [2045, 'left', 8, 1, 13], [2620, 'right', 8, 1.2, 14], [2910, 'left', 8, 1, 15], [3040, 'right', 8, 0.9, 16],
    ],
    slopes: { density: crowd, size: 1.05, reach: 160 },
  },
  heroes: [{ models: KARST_HEROES, compose: heroes }],
};
