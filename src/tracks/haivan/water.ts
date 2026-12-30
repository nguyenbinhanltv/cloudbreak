import type { WaterPlan } from '../../world/plans/water';

/** The East Sea on a morning with a light breeze, and the Lập An lagoon behind the Lăng Cô sandbar. */
export const water: WaterPlan = {
  kind: 'sea',
  deep: [0.003, 0.026, 0.082],
  clear: [0.4, 0.072, 0.05],
  stirred: [0.03, 0.05, 0.09],
  bed: { rock: [0.085, 0.09, 0.055], sand: [0.44, 0.385, 0.27] },
  wind: 1,
  towards: 270,
  surf: { sand: [20, 82], rock: 1 },
  glitter: 0.85,
  mirror: [0.66, 0.9, 1.12],
  lagoon: {
    outline: [
      [-1700, -3330], [-1850, -3180], [-2200, -2950], [-2900, -2800], [-3700, -3000], [-4300, -3700], [-4400, -4700], [-4000, -5500],
      [-3300, -5900], [-3150, -5300], [-3000, -4700], [-2700, -4150], [-2250, -3720], [-1900, -3480],
    ],
    clear: [0.62, 0.3, 0.36],
    murk: [0.045, 0.088, 0.075],
    bed: [0.25, 0.22, 0.14],
    slopes: [0.03, 0.05, 0.02],
  },
};
