import type { RockPlan } from '../../world/plans/rocks';
import { BLOCKY_CUTS, ROUNDED_BLOCKS } from '../../world/rocks/models';

/** Weathered yellow-brown granite in blocks, orange where the earth above has run down its joints. Dry, without moss. */
export const rocks: RockPlan = {
  look: {
    surface: 'honeygranite',
    tint: [[0.74, 0.72, 0.7], [1.08, 1.02, 0.94]],
    rust: { tint: [1.16, 0.87, 0.64], amount: 0.55 },
    streaks: 0.5,
    soil: { colour: [0.27, 0.125, 0.065], amount: 0.75 },
  },
  cuts: BLOCKY_CUTS,
  loose: {
    models: ROUNDED_BLOCKS,
    groups: [[640, 'right', 9, 0.9, 1], [1218, 'left', 8, 1, 2], [2112, 'left', 8, 0.8, 3], [2590, 'right', 8, 1, 4], [3066, 'left', 9, 1, 5]],
    slopes: { density: 0.8, reach: 150 },
  },
};
