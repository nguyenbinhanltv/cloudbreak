import type { RockPlan } from '../../world/plans/rocks';
import { BLOCKY_CUTS, ROUNDED_BLOCKS } from '../../world/rocks/models';

/** Wet tropical granite: dark olive moss, black water streaks, rotted ochre soil under the crest, seeping water. */
export const rocks: RockPlan = {
  look: {
    surface: 'granite',
    // From cool grey to buff, with rust where iron bleeds out of the joints.
    tint: [[0.58, 0.63, 0.69], [0.98, 0.96, 0.92]],
    rust: { tint: [1.16, 0.92, 0.72], amount: 0.6 },
    moss: { amount: 1, colours: [[0.014, 0.017, 0.006], [0.043, 0.053, 0.014]] },
    streaks: 1,
    wet: 1,
    soil: { colour: [0.15, 0.094, 0.057], amount: 0.85 },
  },
  cuts: BLOCKY_CUTS,
  loose: {
    models: ROUNDED_BLOCKS,
    groups: [
      [518, 'left', 7, 1, 1], [596, 'right', 9, 0.8, 2], [676, 'left', 8, 1.15, 3], [905, 'right', 8, 1, 4], [948, 'left', 7, 1.1, 5], [1075, 'left', 9, 0.9, 6],
      [1165, 'left', 8, 1.2, 7], [1262, 'right', 9, 1, 8], [1492, 'right', 7, 1.1, 9], [1620, 'right', 8, 1.25, 10], [1740, 'right', 9, 0.9, 11],
      [2010, 'left', 8, 1.1, 12], [2230, 'left', 8, 1.2, 13], [2335, 'left', 9, 1, 14], [2745, 'left', 8, 1, 15], [2905, 'left', 9, 1.2, 16],
      [3085, 'left', 8, 0.9, 17], [3455, 'left', 8, 1.1, 18], [3530, 'left', 10, 0.8, 19],
    ],
    // From docs/WORLD_HAIVAN.md, south to north.
    coast: [
      [620, 800, 0.6], [440, 250, 0.8], [400, -200, 1], [350, -480, 0.8], [330, -560, 0.15], [345, -650, 0.8], [360, -820, 1], [300, -1080, 1], [430, -1300, 1.2],
      [700, -1440, 1.7], [760, -1520, 2], [600, -1640, 1.8], [330, -1780, 1.2], [220, -1950, 1], [190, -2120, 1], [110, -2290, 0.8], [60, -2380, 0.12],
      [40, -2450, 0.6], [40, -2520, 1], [-80, -2720, 1.1], [-260, -2900, 1.1], [-520, -3060, 1], [-850, -3180, 0.9], [-1200, -3270, 0.8], [-1500, -3330, 0.5],
    ],
    views: [
      { side: 'right', from: 1010, to: 1170 }, { side: 'right', from: 1310, to: 1465 }, { side: 'left', from: 1480, to: 1705 }, { side: 'right', from: 1900, to: 2110 },
      { side: 'right', from: 2160, to: 2400 }, { side: 'right', from: 2700, to: 3940 }, { side: 'left', from: 3420, to: 3940 },
    ],
  },
};
