import type { Side } from '../types';
import type { CoastPoint, HeroKit, HeroPose, RockKit, RockPlan } from '../../world/plans/rocks';
import { HONEY_CUTS, HONEY_HEROES, ROUND_TORS } from '../../world/rocks/models';

/** The rocky water line from south to north, so that the sea lies on the right: 0 beach, 1 rocks, 2 headland. */
const COAST: readonly CoastPoint[] = [
  [1190, 3700, 1.2], [1330, 3560, 1.5], [1432, 3390, 1.8], [1440, 3230, 2], [1400, 3130, 2], [1345, 3105, 1.8], [1290, 3180, 1.3], [1210, 3290, 1], [1100, 3400, 0.8], [980, 3495, 0.1],
  // Beach and quay: nothing lies there.
  [975, 3497, 0], [-14, 3138, 0],
  [-38, 3104, 0.3], [-52, 3068, 0.2], [-62, 3034, 0.1], [-52, 2996, 0.6], [-35, 2946, 1], [-23, 2886, 1.2], [-22, 2840, 1.2], [-42, 2776, 0.9], [-60, 2689, 0.7], [-50, 2609, 0.1],
  [-14, 2543, 0.8], [53, 2485, 0.9], [130, 2420, 0.9], [212, 2350, 0.9], [252, 2308, 0.8], [325, 2262, 0.6], [365, 2246, 0.1], [405, 2234, 0.7], [500, 2226, 1], [610, 2228, 1.1],
  [720, 2226, 1.2], [830, 2216, 1.4], [925, 2200, 1.7], [978, 2165, 2], [985, 2110, 2], [950, 2040, 1.9], [890, 1950, 1.7], [815, 1860, 1.6], [735, 1770, 1.6], [668, 1680, 1.6],
  [628, 1590, 1.6], [612, 1510, 1.8], [606, 1440, 1.8], [592, 1380, 1.5], [560, 1330, 1.2], [510, 1298, 1.1], [440, 1288, 1], [365, 1300, 1], [290, 1322, 1], [215, 1345, 0.9],
  [140, 1367, 0.8], [78, 1386, 0.3], [28, 1393, 0], [-46, 1335, 0], [28, 1272, 0], [56, 1256, 0.2], [82, 1230, 0.8], [172, 1156, 1], [285, 1062, 1.2], [352, 1020, 1.4],
  [446, 984, 1.6], [490, 930, 1.3], [503, 886, 0.7], [515, 836, 0.7], [508, 782, 0.7], [504, 738, 0.9], [452, 655, 1.5], [405, 585, 1.2], [345, 535, 1], [290, 490, 0.8],
  [262, 445, 0.1], [240, 350, 0.9], [212, 260, 0.15], [188, 130, 0.9], [172, 0, 0.15], [160, -130, 0.9], [110, -270, 0.9], [0, -430, 0.9],
];

type Place = readonly [name: string, x: number, z: number, o?: HeroPose];

/** Boulders piled on one another, on the crests only: they are the skyline of the massif and hide the bay behind it. */
const STACKS: readonly Place[] = [
  ['stack_a', 440, 1772, { yaw: 200, sink: 0.6 }], ['stack_b', 478, 1722, { yaw: 160, sink: 0.6 }], ['stack_b', 398, 1822, { yaw: 335, sink: 0.4 }],
  ['stack_c', 505, 1668, { yaw: 220, scale: 0.95 }], ['stack_c', 520, 1840, { yaw: 40 }], ['stack_d', 690, 1985, { yaw: 120 }],
  ['stack_d', 345, 795, { yaw: 250 }], ['stack_d', 400, 1475, { yaw: 10, scale: 0.88 }], ['stack_c', 80, 2202, { yaw: 60, scale: 0.92 }],
  ['stack_a', 1090, 3510, { yaw: 300, scale: 0.92 }],
  // Knobs on the front ridge, far away and against the sky.
  ['stack_a', -1553, 900, { yaw: 90, scale: 2.4, sink: 6 }], ['stack_b', -1650, 1702, { yaw: 100, scale: 2.7, sink: 6 }], ['stack_c', -1502, 2500, { yaw: 80, scale: 3, sink: 6 }],
  // On the two backs of the island off the cape.
  ['stack_b', 1534, 1339, { yaw: 285, scale: 1.15, sink: 0.6 }], ['stack_d', 1604, 1314, { yaw: 250, scale: 1.1, sink: 0.4 }],
  // The two needles off the headland stand in the sea.
  ['stack_c', 1012, 2098, { yaw: 40, y: -0.6, scale: 1.05 }], ['stack_b', 1031, 2125, { yaw: 215, y: -0.8, scale: 1.25 }],
];

/** Half in the sand, half in the shallows of the white cove; a few at the ends of the other beaches. */
const GIANTS: readonly Place[] = [
  ['giant_a', 96, 1238, { yaw: 20, y: 0.1 }], ['giant_c', 113, 1247, { yaw: 300, y: 0 }], ['giant_b', 60, 1386, { yaw: 150, y: 0.2 }],
  ['giant_a', 74, 1396, { yaw: 250, y: 0.1, scale: 0.8 }], ['giant_b', 84, 1226, { yaw: 80, scale: 0.75, y: 0.4 }],
  ['giant_b', 452, 3566, { yaw: 40, y: 0.3, scale: 0.8 }], ['giant_c', 940, 3528, { yaw: 100, y: 0.2 }], ['giant_a', -58, 2570, { yaw: 60, y: 0.2 }], ['giant_c', 398, 2243, { yaw: 200, y: 0.1, scale: 0.8 }],
];

type Beside = readonly [name: string, s: number, side: Side, behind: number, o?: HeroPose];

/** On top of the walls of the gap: the line against the sky never runs level. */
const GAP: readonly Beside[] = [
  ['last_block', 2927, 'left', 7.4, { y: 72.1, scale: 1.15, tall: 1.2 }],
  // What the last block leans on: the land falls away steeply behind it.
  ['giant_c', 2926, 'left', 14, { yaw: 40, sink: 2, scale: 1 }], ['giant_b', 2931.5, 'left', 10.6, { yaw: 200, sink: 1.7, scale: 0.95 }],
  ['crown_b', 2911, 'left', 5.2, { sink: 0.3 }], ['stack_d', 2894, 'left', 11, { yaw: 25, sink: 1.7 }], ['crown_a', 2882, 'left', 5, { yaw: -6, sink: 0.4 }],
  ['stack_c', 2850, 'left', 9.5, { yaw: 15, sink: 0.5 }], ['crown_d', 2838, 'left', 4.8, { yaw: 8, sink: 0.4 }], ['crown_c', 2812, 'left', 5, { sink: 0.3 }],
  ['giant_c', 2790, 'left', 11, { yaw: 30, sink: 0.9 }], ['crown_b', 2776, 'left', 4.8, { yaw: 184, sink: 0.4 }], ['stack_c', 2720, 'left', 10, { yaw: 200, sink: 0.4 }],
  ['crown_a', 2734, 'left', 5, { yaw: 175, sink: 0.3 }], ['crown_c', 2702, 'left', 5.4, { yaw: 5, sink: 0.3 }], ['giant_b', 2662, 'left', 10, { yaw: 60, sink: 1.1 }],
  ['crown_d', 2672, 'left', 5, { yaw: 190, sink: 0.4 }], ['stack_d', 2602, 'left', 10, { yaw: 160, sink: 0.4 }], ['crown_a', 2618, 'left', 5.2, { yaw: 6, sink: 0.4 }], ['crown_b', 2578, 'left', 5.2, { yaw: -8, sink: 0.5 }],
  ['balanced_a', 2885, 'right', 9, { yaw: -20, sink: 1.2, scale: 1.05 }], ['crown_c', 2905, 'right', 5, { yaw: 180, sink: 0.4 }], ['crown_d', 2858, 'right', 5.2, { sink: 0.5 }], ['crown_b', 2822, 'right', 5, { yaw: 172, sink: 0.4 }],
  ['balanced_b', 2770, 'right', 9, { yaw: 30, sink: 0.2 }], ['crown_a', 2784, 'right', 5, { yaw: 4, sink: 0.5 }], ['crown_c', 2742, 'right', 5, { sink: 0.4 }], ['crown_d', 2708, 'right', 5.2, { yaw: 185, sink: 0.5 }],
  ['giant_b', 2680, 'right', 10, { yaw: 200, sink: 0.4 }], ['crown_b', 2658, 'right', 5, { sink: 0.4 }], ['crown_a', 2620, 'right', 5, { yaw: 178, sink: 0.5 }], ['balanced_a', 2592, 'right', 9, { yaw: 140, sink: 1.1, scale: 0.9 }], ['crown_c', 2566, 'right', 5, { yaw: 184, sink: 0.4 }],
];

/** On the other cut walls: groups with room between them, for shrubs and sky. */
const CROWNS: readonly Beside[] = [
  ['crown_c', 742, 'right', 5.2, { sink: 0.5 }], ['crown_d', 793, 'right', 5.4, { yaw: 180, sink: 0.5 }], ['crown_a', 846, 'right', 5.4, { sink: 0.6 }], ['stack_d', 866, 'right', 11, { yaw: 40, sink: 0.4, scale: 0.9 }], ['crown_b', 897, 'right', 5.2, { yaw: 176, sink: 0.5 }],
  ['crown_c', 948, 'right', 5.2, { sink: 0.5 }], ['crown_d', 1004, 'right', 5.4, { sink: 0.6 }], ['crown_b', 1050, 'right', 5.2, { yaw: 182, sink: 0.5 }], ['balanced_b', 1082, 'right', 9, { yaw: 60, sink: 1 }], ['crown_a', 1118, 'right', 5.4, { yaw: 186, sink: 0.6 }],
  ['crown_b', 2090, 'right', 5.2, { sink: 0.5 }], ['crown_d', 2146, 'right', 5.4, { sink: 0.5 }], ['balanced_a', 2182, 'right', 9.5, { yaw: 10, sink: 1.2 }], ['crown_a', 2226, 'right', 5.4, { yaw: 180, sink: 0.6 }], ['crown_c', 2272, 'right', 5.2, { sink: 0.5 }],
  ['crown_d', 2314, 'right', 5.4, { yaw: 184, sink: 0.5 }], ['stack_d', 2338, 'right', 12, { yaw: 100, sink: 0.4 }], ['crown_b', 2372, 'right', 5.2, { sink: 0.5 }], ['crown_a', 2418, 'right', 5.4, { sink: 0.6 }], ['balanced_b', 2446, 'right', 9.5, { yaw: 200, sink: 0.2 }],
  // Over the gully at the end of the wall of the cove, where the slope is too steep for its own grass.
  ['giant_a', 1866, 'right', 9, { yaw: 30, sink: 1.2, scale: 1.25 }], ['giant_b', 1874, 'right', 14, { yaw: 150, sink: 1.4, scale: 1.4 }], ['giant_c', 1880, 'right', 8, { yaw: 210, sink: 1, scale: 1.15 }],
  ['stack_d', 1886, 'right', 15, { yaw: 60, sink: 1, scale: 1.1 }], ['giant_a', 1890, 'right', 24, { yaw: 260, sink: 1.5, scale: 1.5 }], ['giant_b', 1880, 'right', 27, { yaw: 20, sink: 1.6, scale: 1.5 }],
  ['crown_c', 2962, 'right', 5.2, { sink: 0.5 }], ['crown_b', 3018, 'right', 5.2, { yaw: 180, sink: 0.6 }], ['crown_d', 3098, 'right', 5.4, { sink: 0.8 }], ['crown_c', 3160, 'right', 5.2, { yaw: 182, sink: 0.6 }],
];

/** Lines of sea cliffs along the water from south to north (the sea on the right): models in turn, metres from one to the next, their width. */
const CLIFFS: readonly { line: readonly (readonly [x: number, z: number])[]; names: readonly string[]; step: number; scale?: number }[] = [
  // Mũi San Hô, behind the reef terrace.
  { line: [[446, 984], [462, 912], [472, 860], [474, 800], [466, 748], [440, 680]], names: ['seacliff_a', 'seacliff_c', 'seacliff_a'], step: 23 },
  // The nose south of the cove.
  { line: [[612, 1510], [606, 1440], [592, 1380], [560, 1330]], names: ['seacliff_c', 'seacliff_a', 'seacliff_b'], step: 24 },
  // The headland: its north-east side and the tip.
  { line: [[925, 2200], [978, 2165], [985, 2110], [950, 2040], [890, 1950], [815, 1860], [735, 1770], [668, 1680], [630, 1600]], names: ['seacliff_b', 'seacliff_a', 'seacliff_c', 'seacliff_a', 'seacliff_b', 'seacliff_c'], step: 26 },
  // The southern head, twice as high.
  { line: [[1432, 3390], [1440, 3230], [1400, 3130], [1345, 3105], [1290, 3180], [1210, 3290], [1110, 3392]], names: ['seacliff_b', 'seacliff_c', 'seacliff_b', 'seacliff_a'], step: 36, scale: 1.4 },
];
/** Height of these walls above the water, metres. */
const CLIFF_TOP: Record<string, number> = { seacliff_a: 13, seacliff_b: 16, seacliff_c: 18 };

/** Stands a wall in front of the edge of the land, as high as the land behind it. */
function cliff(kit: HeroKit, name: string, x: number, z: number, nx: number, nz: number, yaw: number, scale: number): void {
  const land = (t: number): number => kit.terrain.heightAt(x + nx * t, z + nz * t);
  let edge = 26;
  while (edge > -34 && land(edge) < 4) edge--;
  const rim = Math.max(land(edge - 7), land(edge - 11));
  if (edge <= -34 || rim < 6) return;
  const out = edge + 4.2 * scale;
  kit.put(name, x + nx * out, z + nz * out, { y: 0, yaw, scale, tall: Math.min(2, Math.max(0.55, (rim + 1.2) / (CLIFF_TOP[name] * scale))) });
}

/** Slabs awash and the terrace of dead reef under the cape. */
const SHELVES: readonly Place[] = [
  ['reef_a', 487, 893, { yaw: 72, y: 0 }], ['reef_b', 492, 862, { yaw: 86, y: 0 }], ['reef_a', 492, 826, { yaw: 92, y: 0 }], ['reef_b', 490, 794, { yaw: 98, y: 0 }], ['reef_a', 485, 760, { yaw: 104, y: 0 }],
  ['platform_a', 512, 1306, { yaw: 160, y: 0.1 }], ['platform_b', 598, 1356, { yaw: 60, y: 0 }], ['platform_a', 1000, 2068, { yaw: 60, y: 0 }], ['platform_b', 968, 2196, { yaw: 130, y: 0.1 }],
  ['platform_b', 246, 2322, { yaw: 40, y: 0.1 }], ['platform_a', 118, 2440, { yaw: 40, y: 0.1 }], ['platform_a', 196, 172, { yaw: 95, y: 0.1 }], ['platform_b', 228, 300, { yaw: 80, y: 0.1 }], ['platform_a', 186, -40, { yaw: 90, y: 0 }],
  ['platform_b', 300, 498, { yaw: 50, y: 0.1 }], ['platform_a', 262, 1078, { yaw: 215, y: 0 }], ['platform_b', -16, 2902, { yaw: 90, y: 0.1 }],
];

function heroes(kit: HeroKit): void {
  for (const [name, x, z, o] of [...STACKS, ...GIANTS, ...SHELVES]) kit.put(name, x, z, o);
  for (const [name, s, side, behind, o] of [...GAP, ...CROWNS]) kit.beside(name, s, side, behind, o);
  for (const { line, names, step, scale = 1 } of CLIFFS) {
    let n = 0;
    let left = step / 2;
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1];
      const [bx, bz] = line[i];
      const length = Math.hypot(bx - ax, bz - az);
      // The sea lies to the right of the walk.
      const nx = -(bz - az) / length;
      const nz = (bx - ax) / length;
      const seaward = (Math.atan2(nx, nz) * 180) / Math.PI;
      for (; left < length; left += step) {
        const t = left / length;
        cliff(kit, names[n++ % names.length], ax + (bx - ax) * t, az + (bz - az) * t, nx, nz, seaward + (kit.random() - 0.5) * 16, scale * (0.94 + 0.16 * kit.random()));
      }
      left -= length;
    }
  }
  // Single giants on the slopes above and below the road.
  const giants = ['giant_a', 'giant_b', 'giant_c', 'giant_a'];
  kit.strew({ names: giants, side: 'right', from: -120, to: 3900, near: 8, far: 130, each: 34, scale: [0.55, 1.15], sink: 1 });
  kit.strew({ names: giants, side: 'left', from: -120, to: 1480, near: 6, far: 110, each: 46, scale: [0.5, 0.95], sink: 0.9 });
  kit.strew({ names: giants, side: 'left', from: 1900, to: 2520, near: 8, far: 110, each: 40, scale: [0.5, 1], sink: 0.9 });
  kit.strew({ names: giants, side: 'left', from: 3080, to: 3560, near: 10, far: 90, each: 46, scale: [0.45, 0.8], sink: 0.8 });
}

/** Smaller boulders at the feet of the giants in the sand. */
function compose(kit: RockKit): void {
  for (const [x, z] of [[88, 1231], [52, 1392], [104, 1255], [66, 1379], [50, 1399], [80, 1402]] as const) kit.lay(kit.random() < 0.5 ? 'tor_c' : 'tor_b', x, z, { scale: 0.7 + 0.5 * kit.random(), sink: 0.25 });
}

/** Coarse honey-coloured granite: round boulders, bare backs, walls of worn blocks and corestones. No moss, no running water. */
export const rocks: RockPlan = {
  look: {
    surface: 'honeygranite',
    tint: [[1.34, 1.16, 0.9], [1.92, 1.7, 1.34]],
    rust: { tint: [1.22, 0.9, 0.62], amount: 0.5 },
    moss: { amount: 0 },
    streaks: 0.5,
    wet: 0,
    soil: { colour: [0.40, 0.245, 0.135], amount: 0.62 },
  },
  cuts: HONEY_CUTS,
  heroes: [{ models: HONEY_HEROES, compose: heroes }],
  loose: {
    models: ROUND_TORS,
    slopes: { density: (s, d) => (s > 4090 && d > 0 ? 0 : s > 3900 && d < 0 ? 0.3 : 1.25), size: 1.0, reach: 150 },
    coast: COAST,
    compose,
  },
};
