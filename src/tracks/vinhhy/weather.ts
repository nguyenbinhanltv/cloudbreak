import type { AlongRoad, WeatherPlan } from '../../world/plans/weather';

/** Water on the road when it does rain or has just rained: in every other weather this road is dry. Most of it stands where the road is low. */
const rained: AlongRoad = [[-140, 0.6], [480, 0.6], [850, 0.76], [1180, 0.62], [1880, 0.72], [2500, 0.64], [2700, 0.8], [2930, 0.6], [3520, 0.72], [3980, 0.62], [4200, 0.78], [4640, 0.66]];

/**
 * Ten in the morning in May, on the driest coast of the country. The sun stands high and a little north of east, so all
 * that faces the bay is lit. Small clouds stand over the mountains in the west, the sky over the sea is clear.
 */
export const weather: WeatherPlan = {
  // The bluest sky of all six places: without the last number red cars look pink under it.
  shade: { coat: 0.8 },
  // Straw, grit and sand throw much of the light back: shade is never dark here.
  horizon: {
    slope: { azimuth: 275, height: 0.24, color: [0.25, 0.2, 0.115] },
    hills: 0,
    below: [0.015, 0.075, 0.1],
    near: [0.26, 0.23, 0.175],
    bounce: [0.31, 0.265, 0.195],
  },
  all: { sky: { clouds: { towers: { azimuth: 285 } } } },
  weathers: {
    'tropical-noon': {
      sun: { azimuth: 70, elevation: 66, power: 1.2 },
      sky: { aerosol: 0.045, tint: [1.02, 1.2, 1.5], clouds: { towers: { amount: 0.45, base: 0.9, top: 2.4, azimuth: 270, spread: 45 }, deck: { cover: 0.13, base: 1.3, depth: 0.45 }, cirrus: 0.05 } },
      air: { range: 19000, cloudShade: 0.12 },
      wetness: 0,
      exposure: 1.68,
      // Between the walls of the gap the eyes get used to the shade; then the bay opens, and for a moment it is almost too bright.
      along: { exposure: [[2480, 1], [2590, 1.16], [2925, 1.16], [2990, 1]] },
      grade: { contrast: 1.34, saturation: 1.1, shadows: [0.97, 1, 1.05], highlights: [1.02, 1, 0.97] },
    },
    'rainy-road': { along: { wetness: rained } },
    'wet-night': { along: { wetness: rained } },
    // The road runs close above the beach: a thin veil over the water.
    'above-clouds': { air: { deck: { top: 14, density: 0.005 } } },
  },
};
