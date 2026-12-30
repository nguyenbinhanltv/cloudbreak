import type { RockPlan } from '../../world/plans/rocks';
import { BLOCKY_CUTS, ROUNDED_BLOCKS } from '../../world/rocks/models';

/** Dark layered schist: dripping and full of moss in the fog, pale with lichen and rust in the sun. */
export const rocks: RockPlan = {
  look: {
    surface: 'schist',
    tint: [[0.95, 0.98, 1.02], [1.5, 1.46, 1.38]],
    rust: { tint: [1.18, 0.94, 0.72], amount: 0.45 },
    moss: { amount: 0.75, colours: [[0.016, 0.022, 0.007], [0.062, 0.078, 0.02]] },
    streaks: 0.9,
    wet: 0.6,
    soil: { colour: [0.19, 0.115, 0.06], amount: 0.7 },
  },
  cuts: BLOCKY_CUTS,
  loose: {
    models: ROUNDED_BLOCKS,
    groups: [
      // Moss-covered blocks at the brooks of the fog forest.
      [640, 'right', 9, 0.9, 1], [724, 'right', 8, 1.1, 2], [930, 'right', 9, 1, 3], [1010, 'left', 7, 0.8, 4],
      // Foot of the notch and of the Tooth.
      [1498, 'right', 7, 1, 5], [1512, 'left', 8, 1.2, 6], [2352, 'left', 8, 1.1, 7], [2456, 'left', 8, 0.9, 8],
      [2705, 'right', 9, 0.9, 9], [3084, 'right', 8, 1, 10], [3640, 'right', 8, 0.9, 11],
    ],
    slopes: { density: (s, d) => (s > 1480 && s < 2350 ? 0.7 : s > 2740 && s < 3080 && d > 0 ? 0 : 0.8), reach: 150 },
    compose: (kit) => {
      // Pool of the Silver Falls and the brook below the bridge: blocks of 1 to 3 m, wet, with rust on their backs.
      const strew = (cx: number, cz: number, r: number, count: number, size: readonly [number, number], keep: (x: number, z: number) => boolean): void => {
        for (let i = 0, laid = 0; i < count * 6 && laid < count; i++) {
          const a = kit.random() * 6.28;
          const q = r * Math.sqrt(kit.random());
          const x = cx + Math.cos(a) * q;
          const z = cz + Math.sin(a) * q;
          const big = kit.random();
          const name = big > 0.8 ? 'boulder_e' : big > 0.45 ? 'boulder_c' : big > 0.2 ? 'boulder_d' : 'boulder_b';
          if (keep(x, z) && kit.lay(name, x, z, { scale: size[0] + (size[1] - size[0]) * kit.random(), sink: 0.3, lean: 0.4 })) laid++;
        }
      };
      const pool = (x: number, z: number): boolean => Math.hypot(x - 158, z + 900) > 7.5;
      strew(156, -900, 17, 14, [0.6, 1.1], pool);
      strew(204, -930, 16, 12, [0.7, 1.25], () => true);
      strew(130, -874, 8, 5, [0.35, 0.6], () => true);
      strew(212, -655, 10, 8, [0.5, 0.9], (x, z) => Math.hypot(x - 212, z + 655) > 4);
    },
  },
};
