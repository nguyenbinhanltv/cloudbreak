import type { AlongRoad, WeatherPlan } from '../../world/plans/weather';

/** Water on the road when it rains or has just rained: the zones describe the dry season. The ravine gathers most of it. */
const rained: AlongRoad = [[-140, 0.66], [700, 0.72], [960, 0.6], [1500, 0.7], [1760, 0.8], [2020, 0.62], [2460, 0.68], [2900, 0.72], [3400, 0.6]];

/**
 * The end of a dry-season afternoon. The mountain faces south-west, over the plain into the low sun: copper light between
 * the pines, long shadows, dust over the fields far below.
 */
export const weather: WeatherPlan = {
  // Without this the morning sun would stand behind the mountain.
  turn: 40,
  horizon: {
    slope: { azimuth: 35, height: 0.3, color: [0.05, 0.055, 0.03] },
    hills: 0.03,
    below: [0.12, 0.105, 0.05],
    near: [0.1, 0.085, 0.06],
    bounce: [0.15, 0.125, 0.075],
  },
  // The low sun leaves the ravines and the legs behind the spurs in shade.
  shade: { sky: 0.5 },
  weathers: {
    'golden-hour': {
      sun: { azimuth: 252, elevation: 17, tone: 5, power: 2.3, tint: [0.95, 1.05, 1.03] },
      sky: {
        tone: 8, aerosol: 0.085, tint: [1.33, 1.4, 1.51],
        // No towers: over the far ridge only their tips would show, like snow. A broken, thin field high up catches the low sun instead.
        clouds: { towers: { amount: 0, base: 1.1, top: 3, azimuth: 45, spread: 50 }, deck: { cover: 0.32, base: 2.9, depth: 0.22, soft: 0.12 }, cirrus: 0.6 },
      },
      air: { range: 6000, height: 330 },
      // Dust over the fields of the plain.
      along: { haze: [[2300, 1], [2900, 1.25]] },
      wetness: 0.05,
      exposure: 2.9,
      grade: { gain: [1, 1.015, 0.945], contrast: 1.4, saturation: 1.12 },
    },
    'rainy-road': { along: { wetness: rained } },
    'wet-night': { along: { wetness: rained } },
    // The last kilometre goes down to the plain: fog one can drive through.
    'above-clouds': { air: { deck: { top: 46, density: 0.005 } } },
  },
};
