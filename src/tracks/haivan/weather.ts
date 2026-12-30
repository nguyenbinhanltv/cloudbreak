import type { AlongRoad, WeatherPlan } from '../../world/plans/weather';

/**
 * Water on the road while it rains or has just rained. Up to the viaduct it is what the zones have in every weather. The rest of
 * the way dries in the wind of a clear morning, but not under a rain cloud.
 */
const rained: AlongRoad = [
  [470, 0.55], [490, 0.5], [1110, 0.5], [1130, 0.6], [1670, 0.6], [1690, 0.7], [2170, 0.7], [2300, 0.56], [2640, 0.66], [2790, 0.54], [2990, 0.54],
  [3180, 0.7], [3420, 0.58], [3600, 0.68], [3940, 0.6],
];

/** The common weathers were made here: the sun rises over the sea in the east and goes down over the lagoon in the north-west. */
export const weather: WeatherPlan = {
  horizon: {
    slope: { azimuth: 270, height: 0.32, color: [0.045, 0.055, 0.034] },
    hills: 0,
    below: [0.02, 0.055, 0.09],
    near: [0.075, 0.08, 0.07],
    bounce: [0.1, 0.13, 0.09],
  },
  weathers: { 'rainy-road': { along: { wetness: rained } }, 'wet-night': { along: { wetness: rained } } },
};
