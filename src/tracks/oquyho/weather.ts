import type { AlongRoad, WeatherPlan } from '../../world/plans/weather';

/** Water on the road when it rains or has just rained: then the ridge is as wet as the forest, not dried by the sun. */
const rained: AlongRoad = [[-140, 0.75], [1430, 0.8], [1650, 0.64], [2300, 0.58], [2650, 0.68], [2900, 0.78], [3060, 0.66], [3500, 0.6], [3880, 0.72]];

/** Melted by the wheels everywhere, and in the sun of the last walls all but gone. */
const snowed = {
  snow: [[-140, 0.5], [500, 0.62], [1000, 0.85], [1400, 0.95], [1700, 0.8], [2400, 0.78], [2900, 0.7], [3200, 0.45], [3700, 0.22], [4200, 0.15]],
  snowfall: [[-140, 0.9], [1000, 1], [1350, 0.9], [1500, 0.35], [2300, 0.25], [2700, 0.5], [3000, 0.35], [3300, 0.1], [3700, 0]],
} satisfies Record<string, AlongRoad>;

/**
 * A cold clear morning in early February after a night of rain. The sun stands to the right of the driver on the ridge
 * and behind the mountain during the climb. The clouds lie below the ridge and reach the road once, on the shore at its
 * end. They stay all day.
 */
export const weather: WeatherPlan = {
  // Sun and fog are far apart in brightness: the shade gets more of the sky than it should, or nobody sees the road.
  shade: { cool: [1.36, 1.35, 1.18], strength: 2.9, coat: 0.8 },
  horizon: {
    slope: { azimuth: 270, height: 0.3, color: [0.05, 0.06, 0.045] },
    hills: 0.1,
    below: [0.045, 0.06, 0.035],
    near: [0.07, 0.075, 0.07],
    // Turf and rock, and below them a white sea that throws light into every shade.
    bounce: [0.24, 0.23, 0.19],
  },
  all: {
    // Fog in the forest only: it ends at the notch, where the road comes out of the shade of the mountain.
    along: {
      mist: [[-140, 0.8], [560, 0.8], [700, 1], [1330, 1], [1470, 0]],
      wetness: [[-140, 0.75], [1430, 0.8], [1490, 0.15], [2880, 0.15], [2910, 0.7], [3030, 0.7], [3060, 0.2], [3820, 0.2], [3880, 0.45]],
      // What makes layers of the wood: fog that hangs between the trunks, on one side and then on the other, and creeps over
      // the road at the two brooks.
      banks: [
        { s: 150, d: -21, length: 74, width: 30, height: 12, density: 0.022, turn: 6 },
        { s: 252, d: 23, length: 62, width: 28, height: 17, density: 0.02, turn: -8 },
        { s: 345, d: -4, length: 48, width: 46, height: 5, density: 0.013 },
        { s: 452, d: -23, length: 84, width: 31, height: 13, density: 0.024, turn: -5 },
        { s: 556, d: 22, length: 66, width: 30, height: 15, density: 0.018, turn: 9 },
        { s: 690, d: -7, length: 62, width: 52, height: 7, density: 0.013, turn: 20 },
        { s: 805, d: -25, length: 92, width: 34, height: 14, density: 0.02 },
        { s: 965, d: -8, length: 58, width: 50, height: 7, density: 0.012, turn: -15 },
        { s: 1062, d: 21, length: 64, width: 27, height: 14, density: 0.018, turn: 7 },
        { s: 1212, d: -32, length: 118, width: 46, height: 17, density: 0.02 },
        { s: 1322, d: 5, length: 62, width: 38, height: 7, density: 0.012 },
      ],
    },
    // Higher than the trees, so that it closes over the road.
    air: {
      deck: null, fog: { clear: 30, height: 140 },
      clouds: {
        top: 206, relief: 130, size: 560, wisps: 0.5, wind: [1.6, 0.7],
        // The billows tower as soon as the slope has dropped a little below them: great white heads beside the road, and
        // calm cloud only where it laps at the land. Bright crests, blue hollows: less light from all sides, or the sea turns to milk.
        shore: [80, 12],
        light: { sun: 0.66, sky: 0.5 },
        // The bowl below the ridge is full to a few metres under the road: out of the notch, and the clouds are there.
        // And beside the finish they stand a head higher than the road: the race ends in a harbour of clouds.
        swells: [{ x: -120, z: -1010, length: 470, width: 276, bearing: 96, rise: 131 }, { x: 830, z: 226, length: 430, width: 240, bearing: 149, rise: 20 }],
      },
    },
  },
  weathers: {
    'above-clouds': {
      sun: { azimuth: 110.6, elevation: 7, tone: 5.4, tint: [0.98, 1.03, 0.97] },
      sky: { tone: 12, tint: [1.03, 1.31, 1.66], clouds: { towers: { amount: 0 }, deck: { cover: 0 } } },
      // The fog of the forest: dark shapes at 150 m, the reflectors still at 200. It reaches over the crowns, so that the
      // mountains behind it are a guess.
      air: { mist: 0.013, fog: { tint: [1.34, 1.27, 1.12] } },
      // Much light from the sky: the shade of the mountain is blue, never black. The road must be read at any speed.
      light: { environment: 1.5, fill: 0.5 },
      exposure: 2.05,
      grade: { contrast: 1.3, shadows: [0.98, 1, 1.03], highlights: [1.01, 1, 0.98] },
      headlights: 0.2,
      along: {
        headlights: [[1430, 1], [1460, 0]],
        lamps: [[1300, 1], [1400, 0]],
        // Air between the ridge and the mountains across the valley: they stand far away, not on a stage.
        haze: [[1330, 1], [1560, 1.5], [2350, 1.5], [2600, 1.1]],
        // Eyes that come out of the forest into the sun; the wall of the falls lies half in the shade.
        exposure: [[1380, 1.6], [1480, 1.25], [1600, 1.02], [2060, 1.04], [2230, 1.2], [2360, 1.3], [2600, 1.25], [2820, 1.42], [3010, 1.36], [3120, 1.06]],
      },
    },
    // Snow from the forest to the last wall, deepest at the notch. The sun is the same as on the clear morning, a little
    // higher and paler, and the forest lies in falling snow where it else lies in fog.
    'first-snow': {
      sun: { azimuth: 110.6, elevation: 10, tone: 7, tint: [1, 1.02, 0.98] },
      sky: { tone: 13, tint: [1, 1.28, 1.56] },
      air: { mist: 0.011, fog: { tint: [1.12, 1.14, 1.16] } },
      snow: { cover: { high: 1, low: 0.62, from: 215, to: 285 } },
      light: { environment: 1.3, fill: 0.4 },
      along: {
        headlights: [[1430, 1], [1460, 0]],
        lamps: [[1300, 1], [1400, 0]],
        haze: [[1330, 1], [1560, 1.5], [2350, 1.5], [2600, 1.1]],
        exposure: [[600, 1.5], [1000, 1.75], [1380, 1.7], [1480, 1.25], [1600, 0.98], [2060, 1], [2230, 1.12], [2360, 1.25], [2600, 1.2], [2820, 1.3], [3010, 1.2], [3120, 0.95]],
        ...snowed,
      },
    },
    'snow-night': {
      air: { mist: 0.009 },
      snow: { cover: { high: 1, low: 0.62, from: 215, to: 285 } },
      along: { haze: [[1330, 1], [1560, 1.4], [2350, 1.4], [2600, 1.1]], ...snowed },
    },
    'snow-dusk': {
      air: { mist: 0.008, fog: { tint: [1.3, 1.16, 1.2] } },
      snow: { cover: { high: 1, low: 0.62, from: 215, to: 285 } },
      along: { headlights: [[1430, 1], [1460, 0.6]], haze: [[1330, 1], [1560, 1.5], [2350, 1.5], [2600, 1.1]], ...snowed },
    },
    // Snow in the air from the start to the finish. It thins out a little at the notch and above the last walls.
    'snow-storm': {
      air: { clouds: null, fog: { clear: 26, tint: [1.3, 1.33, 1.36] } },
      snow: { cover: { high: 1, low: 0.8, from: 215, to: 285 } },
      along: {
        ...snowed,
        mist: [[-140, 0.86], [700, 0.95], [1300, 1], [1480, 0.88], [2300, 0.92], [2600, 1], [3400, 0.94], [3900, 0.84]],
        snowfall: [[-140, 1]],
        lamps: [[-140, 1]],
        banks: [],
      },
    },
    'golden-hour': { sun: { azimuth: 250 } },
    'tropical-noon': { air: { clouds: { wisps: 0.8, density: 0.035 } } },
    // The moon stands over the bowl and lights the five fingers. From the north they threw a black cone on their own slope.
    'wet-night': { sun: { azimuth: 142 }, along: { wetness: rained } },
    'rainy-road': { air: { clouds: { wisps: 0.9 } }, along: { wetness: rained } },
  },
};
