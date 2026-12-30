import type { AlongRoad, WeatherPlan } from '../../world/plans/weather';

/** Water on the road when it rains or has just rained: the zones describe a dry October. The ravine gathers most of it. */
const rained: AlongRoad = [[-140, 0.56], [540, 0.6], [900, 0.72], [1200, 0.62], [1660, 0.76], [1850, 0.85], [2060, 0.72], [2480, 0.6], [2900, 0.68], [3200, 0.6]];

/**
 * Four o'clock on a dry afternoon at the end of October. The canyon opens in the north-east and the wall above the road
 * stands in the south-west: the sun is behind the driver on the ridge, leaves the ravines and the depth in blue shade and
 * burns on the walls across the river. Three banks of cloud hang at the crests, none before the river.
 */
export const weather: WeatherPlan = {
  // The road lies in the shade of the wall for 1500 m; the lit wall across the canyon keeps it readable.
  shade: { bounce: [0.36, 0.265, 0.165], strength: 2, cool: [1.24, 1.21, 1.17], mirror: 1 },
  horizon: {
    slope: { azimuth: 220, height: 0.42, color: [0.13, 0.125, 0.11] },
    hills: 0.3,
    below: [0.05, 0.075, 0.045],
    near: [0.09, 0.09, 0.08],
    // Thrown back by the sunlit wall across the canyon.
    bounce: [0.24, 0.18, 0.115],
  },
  all: { air: { height: 1300 } },
  weathers: {
    'golden-hour': {
      sun: { azimuth: 247, elevation: 17, tone: 8.5 },
      sky: {
        tone: 13, aerosol: 0.075, tint: [1.35, 1.35, 1.5],
        clouds: { towers: { amount: 0.3, base: 1.3, top: 3.2, azimuth: 60 }, deck: { cover: 0.2, base: 2.4, depth: 0.25 }, cirrus: 0.45 },
      },
      air: {
        // Dry air: the river of the reveal is three to six kilometres away and has to stay green.
        range: 10500, close: 18000,
        clouds: {
          top: 800, depth: 60, cover: 0, relief: 40, size: 260, density: 0.022, wisps: 1, wind: [1.1, -1.1],
          banks: [
            { x: 1250, z: -1250, length: 900, width: 260, bearing: 125 },
            { x: -300, z: -1650, length: 600, width: 220, bearing: 100 },
            { x: 4600, z: 900, length: 900, width: 320, bearing: 140 },
          ],
        },
      },
      exposure: 2.4,
      // Eyes that get used to the long stretch in the shade.
      along: { exposure: [[1600, 1], [1760, 1.16], [2040, 1.16], [2180, 1.08], [2740, 1.08], [2880, 1.2], [3060, 1.2], [3170, 1]] },
      grade: { contrast: 1.4, shadows: [0.97, 1, 1.05], highlights: [1.07, 1, 0.89] },
    },
    'tropical-noon': { sun: { azimuth: 110 } },
    'rainy-road': { along: { wetness: rained } },
    'wet-night': { along: { wetness: rained } },
    // The clouds fill the canyon up to 90 m below the lowest part of the road.
    'above-clouds': { air: { deck: null, clouds: { top: 450 } } },
  },
};
