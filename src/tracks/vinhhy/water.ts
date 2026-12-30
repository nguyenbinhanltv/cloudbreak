import type { WaterPlan } from '../../world/plans/water';

/**
 * Glass-clear water without a river near it: pale sand, dark coral and weed. The cove and the bay behind the two heads lie
 * nearly smooth; outside a breeze from the south-east draws small clean waves. All depths come from the baked bed.
 */
export const water: WaterPlan = {
  kind: 'sea',
  deep: [0.002, 0.024, 0.1],
  clear: [0.36, 0.045, 0.024],
  bed: { rock: [0.2, 0.17, 0.11], sand: [0.72, 0.68, 0.56] },
  wind: 0.62,
  towards: 315,
  surf: { sand: [3, 11], rock: 0.42 },
  glitter: 0.95,
  mirror: [0.72, 0.93, 1.1],
  lagoon: {
    // The bay inside of the two heads, and the white cove; the lane between them has no width.
    outline: [
      [958, 2140], [1340, 3085], [1300, 3260], [1000, 3560], [700, 3700], [360, 3520], [-40, 3190], [-120, 3040], [-110, 2560], [180, 2330], [500, 2190], [640, 2190],
      [430, 1430], [470, 1370], [440, 1220], [300, 1080], [150, 1120], [0, 1220], [-110, 1330], [0, 1440], [300, 1400], [430, 1430],
      [640, 2190],
    ],
    clear: [0.36, 0.047, 0.027],
    murk: [0.003, 0.04, 0.075],
    bed: [0.62, 0.69, 0.57],
    slopes: [0.13, 0.12, 0.07],
  },
  reef: { coral: [0.105, 0.085, 0.045], seagrass: [0.035, 0.06, 0.028], cover: 0.36, caustics: 1, window: 1.3 },
};
