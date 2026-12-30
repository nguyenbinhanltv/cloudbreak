import type { AlongRoad, WeatherPlan } from '../../world/plans/weather';

/** Water on the road when it rains or has just rained: the zones describe the dry end of September. */
const rained: AlongRoad = [[-140, 0.6], [430, 0.66], [1000, 0.72], [1150, 0.8], [1330, 0.66], [1690, 0.58], [2350, 0.72], [2700, 0.62], [3050, 0.72], [3400, 0.6], [3800, 0.7]];

/** The end of September, an hour before sunset: ripe rice in the west light, slightly milky air, blue ranges one behind the other. */
export const weather: WeatherPlan = {
  shade: {},
  horizon: {
    slope: { azimuth: 330, height: 0.24, color: [0.13, 0.12, 0.04] },
    hills: 0.2,
    below: [0.2, 0.17, 0.045],
    near: [0.13, 0.115, 0.055],
    bounce: [0.2, 0.165, 0.06],
  },
  weathers: {
    'golden-hour': {
      sun: { azimuth: 260.8, elevation: 17.3, tone: 6.2, power: 2.7 },
      sky: { tone: 13, aerosol: 0.105, tint: [1.25, 1.36, 1.46], clouds: { towers: { amount: 0.55, base: 1.1, top: 3.4, azimuth: 125, spread: 70 }, deck: { cover: 0.1 }, cirrus: 0.32 } },
      air: { range: 12500, height: 700, cloudShade: 0.12 },
      exposure: 2.6,
      grade: { gain: [1.03, 1, 0.92], contrast: 1.34, saturation: 1.12, shadows: [0.96, 1, 1.04], highlights: [1.04, 1, 0.92] },
    },
    'rainy-road': { along: { wetness: rained } },
    'wet-night': { sun: { azimuth: 100 }, along: { wetness: rained } },
    // The road ends on the valley floor: thin morning fog over the lowest fields instead of a lid.
    'above-clouds': { air: { deck: { top: 26, density: 0.0035 } } },
  },
};
