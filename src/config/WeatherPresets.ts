import type { WeatherCard } from '../core/types';
import { changeOf, DAMP } from '../features/dynamic-weather/changes';
import type { AlongPlan, WeatherPlan } from '../world/plans/weather';
import type { SnowCover } from '../world/shaders/snow';

type RGB = readonly [number, number, number];

export interface ColorGrade {
  /** White balance, applied before the film curve. */
  gain: RGB;
  /** Slope of the film curve: 1.2 soft, 1.45 hard. */
  contrast: number;
  saturation: number;
  /** Tints of the dark and the bright end, close to 1. */
  shadows: RGB;
  highlights: RGB;
}

export interface CloudSettings {
  /** Towering cumulus over the horizon: how many (0..1), base and tallest top in km, and where they gather. */
  towers: { amount: number; base: number; top: number; azimuth: number; spread: number };
  /** Layer above the mountains: cover 0 clear, 0.5 broken, 1 closed; base and thickness in km; soft edges in km. */
  deck: { cover: number; base: number; depth: number; soft: number };
  /** Thin high streaks, drawn live and drifting. */
  cirrus: number;
  /** Extinction per km inside the clouds. */
  density: number;
  seed: number;
}

/** A bank of cloud that stands in one place, as they do at the crests of mountains, while the air moves through it. */
export interface CloudBank {
  /** Middle in the world, metres. */
  x: number;
  z: number;
  length: number;
  width: number;
  /** Compass direction of its length, degrees clockwise from north. */
  bearing: number;
}

/** The clouds stand higher here: in the middle by `rise` metres, running out towards the ends of the ellipse. */
export interface CloudSwell extends CloudBank {
  rise: number;
}

/**
 * Real clouds among the land: a closed sea of them that fills the valleys, or thin banks that hang between the peaks.
 * They have relief, light and shadow of their own, move slowly and meet slopes, trees and cars softly.
 */
export interface CloudLayer {
  /** Mean height of the top, metres. The great billows reach about half of `relief` above and below it. */
  top: number;
  /** Metres from the top down to a flat base. Null: the clouds lie on the ground. */
  depth: number | null;
  /** 1 closed from slope to slope, 0.5 banks with gaps, 0 nothing but `banks`. */
  cover: number;
  /** At most four banks at chosen places, for a layer that is not closed. */
  banks: readonly CloudBank[];
  /**
   * Height of the great billows from hollow to crest and distance between two of them, metres. Where land comes near the
   * top the sea lies calm, with a quarter of it, so that a road along the shore stays dry.
   */
  relief: number;
  size: number;
  /** Extinction per metre inside: 0.05 swallows a car within 50 m, 0.012 is a veil. */
  density: number;
  /** 0..1 how much of the surface frays into rising wisps. */
  wisps: number;
  /** Drift in metres per second, towards east and south. */
  wind: readonly [east: number, south: number];
  /** The first metres before the camera stay clear, so that a road which dips into the clouds can still be read. */
  clear: number;
  /**
   * How far below the top the land has to lie, metres, before the billows grow (second number) and until they stand in
   * full height (first). By default 230 and 60: wide calm water before every coast.
   */
  shore?: readonly [deep: number, shallow: number];
  /** At most three places where the surface swells: a high valley that is full to its rim. Only near the camera. */
  swells?: readonly CloudSwell[];
  /** Light of the sun and of the sky on the clouds alone, 1 as it is. Less sun keeps a low one from bleaching them. */
  light?: { sun?: number; sky?: number };
}

export interface WeatherPreset extends WeatherCard {
  sun: {
    /** Position in the sky, degrees: azimuth clockwise from north, elevation above the horizon. */
    azimuth: number;
    elevation: number;
    /** Elevation whose colours the light takes. Lower than the real one gives a warmer, longer morning. */
    tone: number;
    /** 1 is the sun of a clear tropical sky. The moon gets 0.15: with an exposure like the day's, headlights fit both. */
    power: number;
    tint: RGB;
    /** 0..1 how sharply the sun itself shows: 0 hides the disc and softens shadows, 1 is a clear sun. */
    disc: number;
  };
  sky: {
    /** Elevation used for the colours of the sky, degrees. */
    tone: number;
    /** Optical depth of the haze: 0.05 washed by rain, 0.15 humid, 0.4 murky. */
    aerosol: number;
    /** Brightness and tint of the clear sky. */
    tint: RGB;
    clouds: CloudSettings;
    stars: number;
  };
  air: {
    /** Metres after which about two thirds of a distant hill have turned into haze. */
    range: number;
    /** Scale height of the haze, metres. */
    height: number;
    /** Distance at which the view closes completely, metres. */
    close: number;
    /** Thickness of the drifting mist where the track has some: extinction per metre when localMist is 1. */
    mist: number;
    /** Mist that is always there, as a fraction of `mist`. */
    mistFloor: number;
    /** Look of that mist: metres before the camera that stay free, height of the bank, factor on its colour. */
    fog?: { clear?: number; height?: number; tint?: RGB };
    /** Shadows of the clouds that wander over the land, 0..1. */
    cloudShade: number;
    /** A flat white layer below the road, drawn by the haze itself: top in metres and extinction per metre, or null. */
    deck: { top: number; density: number } | null;
    /** Clouds with real relief at the height of the land, or null. They take the place of `deck`. */
    clouds: CloudLayer | null;
  };
  light: {
    /** 1 = as the sky gives it. `environment` is the reflection map: clouds, forest, sea, mostly warm. */
    environment: number;
    /**
     * Light of the clear sky from above; it cools and opens the shadows. Landmarks.ts takes it for night, and lights the
     * street lamps, when intensity times colour falls below 0.015: days have 0.1 and more, the night 0.009.
     */
    fill: number;
    /** Direct light on the ground; the clouds keep the light of `sun.power`. */
    sun: number;
  };
  /** 0..1, multiplied with the wetness of the track zones. */
  wetness: number;
  /** 0..1 */
  rain: number;
  /** Snow that lies on the land and flakes in the air, 0..1. */
  snow?: { cover: SnowCover; fall: number; /** 0..1 how hard it blows: flakes that fly past sideways, trees that bend, a howl in the ears. */ gale?: number };
  exposure: number;
  grade: ColorGrade;
  image: { bloom: number; vignette: number };
  /** 0: lights off. Otherwise how strongly they light the road: 1 in the night, hardly at all by day. */
  headlights: number;
  /** What changes on the way along the road. */
  along?: AlongPlan;
}

export type WeatherId = 'golden-sunrise' | 'tropical-noon' | 'cloudy-morning' | 'golden-hour' | 'rainy-road' | 'wet-night' | 'above-clouds' | 'first-snow' | 'snow-night' | 'snow-dusk' | 'snow-storm';

const NEUTRAL: RGB = [1, 1, 1];

/** What a cloud layer looks like where a plan says nothing else: a closed sea of clouds. Its height is up to the place. */
const CLOUDS: CloudLayer = {
  top: 100, depth: null, cover: 1, banks: [], relief: 60, size: 420, density: 0.045, wisps: 0.4, wind: [-3.2, 1.4], clear: 110,
};

/**
 * The weathers every track offers. They suit a coast with the sea in the east; the plan of a track turns their sky and
 * changes whatever the place needs, see `weatherOf`.
 */
export const WEATHERS: readonly WeatherPreset[] = [
  {
    // Early morning after light rain: washed air, towers in the distance, the layer above the mountains breaking up.
    id: 'golden-sunrise',
    sun: { azimuth: 98, elevation: 21, tone: 10.5, power: 1.35, tint: NEUTRAL, disc: 1 },
    sky: {
      tone: 18,
      aerosol: 0.085,
      tint: [1.35, 1.32, 1.34],
      clouds: {
        towers: { amount: 0.75, base: 0.75, top: 7.2, azimuth: 40, spread: 75 },
        deck: { cover: 0.42, base: 1.5, depth: 0.5, soft: 0.07 },
        cirrus: 0.24,
        density: 38,
        seed: 7,
      },
      stars: 0,
    },
    air: { range: 10500, height: 900, close: 13500, mist: 0.0065, mistFloor: 0, cloudShade: 0.5, deck: null, clouds: null },
    light: { environment: 0.72, fill: 0.4, sun: 1.2 },
    wetness: 0.8,
    rain: 0,
    exposure: 2.35,
    grade: { gain: [0.99, 1.005, 1.0], contrast: 1.36, saturation: 1.1, shadows: [0.97, 1, 1.04], highlights: [1.015, 1, 0.97] },
    image: { bloom: 0.5, vignette: 0.16 },
    headlights: 0,
  },
  {
    id: 'tropical-noon',
    sun: { azimuth: 150, elevation: 66, tone: 58, power: 1.1, tint: NEUTRAL, disc: 1 },
    sky: {
      tone: 55,
      aerosol: 0.07,
      tint: [1.25, 1.32, 1.42],
      clouds: {
        towers: { amount: 0.8, base: 0.85, top: 6.4, azimuth: 30, spread: 100 },
        deck: { cover: 0.32, base: 1.2, depth: 0.8, soft: 0.05 },
        cirrus: 0.12,
        density: 42,
        seed: 21,
      },
      stars: 0,
    },
    air: { range: 14000, height: 800, close: 14500, mist: 0.003, mistFloor: 0, cloudShade: 0.6, deck: null, clouds: null },
    light: { environment: 0.95, fill: 0.2, sun: 1 },
    wetness: 0.05,
    rain: 0,
    exposure: 1.45,
    grade: { gain: [1.0, 0.99, 1.01], contrast: 1.38, saturation: 1.14, shadows: [0.98, 1, 1.03], highlights: [1.01, 1, 0.985] },
    image: { bloom: 0.4, vignette: 0.16 },
    headlights: 0,
  },
  {
    id: 'cloudy-morning',
    sun: { azimuth: 96, elevation: 30, tone: 26, power: 1, tint: NEUTRAL, disc: 0.75 },
    sky: {
      tone: 34,
      aerosol: 0.17,
      tint: [1.3, 1.28, 1.25],
      clouds: {
        towers: { amount: 0.6, base: 0.7, top: 5.5, azimuth: 45, spread: 80 },
        deck: { cover: 0.58, base: 1.25, depth: 0.8, soft: 0.08 },
        cirrus: 0,
        density: 34,
        seed: 12,
      },
      stars: 0,
    },
    air: { range: 7000, height: 800, close: 12000, mist: 0.0065, mistFloor: 0.03, cloudShade: 0.45, deck: null, clouds: null },
    light: { environment: 1, fill: 0.35, sun: 1 },
    wetness: 0.45,
    rain: 0,
    exposure: 2.2,
    grade: { gain: [0.98, 1, 1.04], contrast: 1.42, saturation: 1.12, shadows: [0.95, 1, 1.06], highlights: [1.03, 1, 0.95] },
    image: { bloom: 0.35, vignette: 0.18 },
    headlights: 0,
  },
  {
    // The last hour of the day.
    id: 'golden-hour',
    sun: { azimuth: 290, elevation: 14, tone: 6.5, power: 1.7, tint: NEUTRAL, disc: 1 },
    sky: {
      tone: 9,
      aerosol: 0.11,
      tint: [1.7, 1.45, 1.4],
      clouds: {
        towers: { amount: 0.8, base: 0.8, top: 7, azimuth: 45, spread: 90 },
        deck: { cover: 0.36, base: 1.9, depth: 0.42, soft: 0.07 },
        cirrus: 0.4,
        density: 38,
        seed: 33,
      },
      stars: 0,
    },
    air: { range: 8500, height: 900, close: 13000, mist: 0.0055, mistFloor: 0, cloudShade: 0.35, deck: null, clouds: null },
    light: { environment: 1.25, fill: 0.4, sun: 1 },
    wetness: 0.15,
    rain: 0,
    exposure: 2.5,
    grade: { gain: [1, 1, 0.965], contrast: 1.34, saturation: 1.1, shadows: [0.98, 0.985, 1.06], highlights: [1.02, 1, 0.95] },
    image: { bloom: 0.6, vignette: 0.24 },
    headlights: 0,
  },
  {
    id: 'rainy-road',
    sun: { azimuth: 110, elevation: 42, tone: 40, power: 0.8, tint: NEUTRAL, disc: 0.2 },
    sky: {
      tone: 42,
      aerosol: 0.36,
      tint: [0.95, 0.92, 0.9],
      clouds: {
        towers: { amount: 0, base: 0.6, top: 3, azimuth: 45, spread: 80 },
        deck: { cover: 0.78, base: 0.9, depth: 0.9, soft: 0.14 },
        cirrus: 0,
        density: 30,
        seed: 5,
      },
      stars: 0,
    },
    air: { range: 3600, height: 1200, close: 7500, mist: 0.0075, mistFloor: 0.16, cloudShade: 0, deck: null, clouds: null },
    light: { environment: 1.3, fill: 0.4, sun: 1 },
    wetness: 1,
    rain: 0.8,
    exposure: 2.7,
    grade: { gain: [0.95, 1.0, 1.07], contrast: 1.44, saturation: 1.08, shadows: [0.94, 1, 1.06], highlights: [1.02, 1, 0.97] },
    image: { bloom: 0.5, vignette: 0.24 },
    headlights: 0.1,
  },
  {
    // The rain has moved on and a high moon stands in the sky.
    id: 'wet-night',
    sun: { azimuth: 36, elevation: 27, tone: 45, power: 0.15, tint: [0.86, 0.95, 1.12], disc: 1 },
    sky: {
      tone: 34,
      aerosol: 0.065,
      tint: [0.72, 0.82, 1.02],
      clouds: {
        towers: { amount: 0.7, base: 0.75, top: 6.5, azimuth: 60, spread: 90 },
        deck: { cover: 0.4, base: 1.5, depth: 0.45, soft: 0.08 },
        cirrus: 0.15,
        density: 36,
        seed: 18,
      },
      stars: 0.06,
    },
    air: { range: 9000, height: 700, close: 13000, mist: 0.0065, mistFloor: 0, cloudShade: 0.3, deck: null, clouds: null },
    light: { environment: 1.75, fill: 0.12, sun: 0.65 },
    wetness: 1,
    rain: 0,
    exposure: 2.9,
    grade: { gain: [0.93, 0.99, 1.1], contrast: 1.36, saturation: 0.88, shadows: [0.92, 0.99, 1.1], highlights: [1, 1, 1] },
    image: { bloom: 0.7, vignette: 0.28 },
    headlights: 1,
  },
  {
    // The low land lies under a white lid; the road is an island in the sun.
    id: 'above-clouds',
    sun: { azimuth: 94, elevation: 16, tone: 9.5, power: 1.4, tint: NEUTRAL, disc: 1 },
    sky: {
      tone: 16,
      aerosol: 0.05,
      tint: [1.3, 1.3, 1.36],
      clouds: {
        towers: { amount: 0.4, base: 0.4, top: 5, azimuth: 30, spread: 90 },
        deck: { cover: 0.06, base: 2.6, depth: 0.3, soft: 0.07 },
        cirrus: 0.34,
        density: 38,
        seed: 27,
      },
      stars: 0,
    },
    air: { range: 13000, height: 700, close: 14000, mist: 0.0045, mistFloor: 0, cloudShade: 0, deck: { top: 58, density: 0.016 }, clouds: null },
    light: { environment: 1.15, fill: 0.2, sun: 1 },
    wetness: 0.35,
    rain: 0,
    exposure: 2.1,
    grade: { gain: [1, 1, 1], contrast: 1.36, saturation: 1.08, shadows: [1.03, 1, 0.94], highlights: [1.015, 1, 0.97] },
    image: { bloom: 0.55, vignette: 0.2 },
    headlights: 0,
  },
];

/** Weathers that only the places named in `only` ever see. */
export const RARE_WEATHERS: readonly WeatherPreset[] = [
  {
    // The first snow of the winter, on the one pass that is high enough for it. A pale sun, long blue shade.
    id: 'first-snow',
    only: ['oquyho'],
    sun: { azimuth: 110, elevation: 11, tone: 8, power: 1.3, tint: NEUTRAL, disc: 1 },
    sky: {
      tone: 14,
      aerosol: 0.09,
      tint: [1.1, 1.24, 1.44],
      clouds: {
        towers: { amount: 0, base: 0.4, top: 5, azimuth: 30, spread: 90 },
        deck: { cover: 0.3, base: 2.2, depth: 0.35, soft: 0.12 },
        cirrus: 0.4,
        density: 34,
        seed: 12,
      },
      stars: 0,
    },
    air: { range: 7000, height: 700, close: 12000, mist: 0.0045, mistFloor: 0, cloudShade: 0, deck: null, clouds: null },
    light: { environment: 1.2, fill: 0.3, sun: 1 },
    wetness: 0.35,
    rain: 0,
    snow: { cover: { high: 1, low: 0.6, from: 0, to: 300 }, fall: 1 },
    exposure: 1.5,
    grade: { gain: [0.965, 1.01, 1.025], contrast: 1.3, saturation: 1.04, shadows: [0.96, 1.01, 1.05], highlights: [1, 1, 0.99] },
    image: { bloom: 0.5, vignette: 0.2 },
    headlights: 0.2,
  },
  {
    // The same snow under a moon. White ground gives back what little light there is.
    id: 'snow-night',
    only: ['oquyho'],
    sun: { azimuth: 142, elevation: 31, tone: 45, power: 0.2, tint: [0.84, 0.95, 1.14], disc: 1 },
    sky: {
      tone: 34,
      aerosol: 0.06,
      tint: [0.68, 0.82, 1.08],
      clouds: {
        towers: { amount: 0, base: 0.75, top: 6.5, azimuth: 60, spread: 90 },
        deck: { cover: 0.3, base: 2, depth: 0.4, soft: 0.1 },
        cirrus: 0.2,
        density: 34,
        seed: 18,
      },
      stars: 0.09,
    },
    air: { range: 7000, height: 700, close: 12000, mist: 0.0045, mistFloor: 0, cloudShade: 0, deck: null, clouds: null },
    light: { environment: 1.5, fill: 0.14, sun: 0.7 },
    wetness: 0.35,
    rain: 0,
    snow: { cover: { high: 1, low: 0.6, from: 0, to: 300 }, fall: 1 },
    exposure: 2.3,
    grade: { gain: [0.94, 0.99, 1.08], contrast: 1.32, saturation: 0.95, shadows: [0.93, 0.99, 1.08], highlights: [1.01, 1, 0.98] },
    image: { bloom: 0.75, vignette: 0.26 },
    headlights: 1,
  },
  {
    // The last light of the day: the snow is pink where it falls and violet where it does not.
    id: 'snow-dusk',
    only: ['oquyho'],
    sun: { azimuth: 262, elevation: 9, tone: 6.5, power: 1.9, tint: [1.12, 0.94, 0.78], disc: 1 },
    sky: {
      tone: 11,
      aerosol: 0.1,
      tint: [1.02, 1.06, 1.34],
      clouds: {
        towers: { amount: 0, base: 0.4, top: 5, azimuth: 30, spread: 90 },
        deck: { cover: 0.34, base: 2.4, depth: 0.35, soft: 0.1 },
        cirrus: 0.6,
        density: 34,
        seed: 12,
      },
      stars: 0,
    },
    air: { range: 7000, height: 700, close: 12000, mist: 0.0045, mistFloor: 0, cloudShade: 0, deck: null, clouds: null },
    light: { environment: 1.25, fill: 0.3, sun: 1 },
    wetness: 0.35,
    rain: 0,
    snow: { cover: { high: 1, low: 0.6, from: 0, to: 300 }, fall: 1 },
    exposure: 2,
    grade: { gain: [1.02, 0.995, 1], contrast: 1.3, saturation: 1.12, shadows: [0.95, 0.99, 1.08], highlights: [1.04, 1, 0.93] },
    image: { bloom: 0.6, vignette: 0.24 },
    headlights: 0.6,
  },
  {
    // It snows so hard that the road ends in white. No sun, no mountains: lamps, reflectors and what lies on the next metres.
    id: 'snow-storm',
    only: ['oquyho'],
    sun: { azimuth: 110, elevation: 24, tone: 20, power: 0.5, tint: NEUTRAL, disc: 0 },
    sky: {
      tone: 24,
      aerosol: 0.3,
      tint: [0.94, 1.06, 1.22],
      clouds: {
        towers: { amount: 0, base: 0.4, top: 5, azimuth: 30, spread: 90 },
        deck: { cover: 1, base: 0.9, depth: 0.8, soft: 0.3 },
        cirrus: 0,
        density: 34,
        seed: 12,
      },
      stars: 0,
    },
    air: { range: 3000, height: 900, close: 6000, mist: 0.034, mistFloor: 0, cloudShade: 0, deck: null, clouds: null },
    light: { environment: 1.35, fill: 0.35, sun: 0.7 },
    wetness: 0.35,
    rain: 0,
    snow: { cover: { high: 1, low: 0.8, from: 0, to: 300 }, fall: 1, gale: 1 },
    exposure: 1.95,
    grade: { gain: [0.97, 1.0, 1.03], contrast: 1.34, saturation: 1.02, shadows: [0.95, 1, 1.06], highlights: [1, 1, 1] },
    image: { bloom: 0.6, vignette: 0.24 },
    headlights: 0.55,
  },
];

/** One that changes during the race is known by how it begins. */
export function weatherById(name: string): WeatherPreset {
  const id = changeOf(name)?.from ?? name;
  return WEATHERS.find((w) => w.id === id) ?? RARE_WEATHERS.find((w) => w.id === id) ?? WEATHERS[0];
}

/** One of the common weathers as it looks over a certain place. */
export function weatherOf(id: string, plan?: WeatherPlan): WeatherPreset {
  const common = weatherById(id);
  if (!plan) return common;
  const turn = plan.turn ?? 0;
  const { sun, sky } = common;
  const turned: WeatherPreset = turn === 0 ? common : {
    ...common,
    sun: { ...sun, azimuth: (sun.azimuth + turn + 360) % 360 },
    sky: { ...sky, clouds: { ...sky.clouds, towers: { ...sky.clouds.towers, azimuth: (sky.clouds.towers.azimuth + turn + 360) % 360 } } },
  };
  const preset = merge(merge(turned, plan.all), plan.weathers?.[common.id as WeatherId]) as WeatherPreset;
  const { air } = preset;
  return air.clouds ? { ...preset, air: { ...air, clouds: { ...CLOUDS, ...air.clouds } } } : preset;
}

/** Objects are merged field by field, everything else is replaced. */
function merge(base: unknown, change: unknown): unknown {
  if (change === undefined) return base;
  if (!isRecord(base) || !isRecord(change)) return change;
  const result: Record<string, unknown> = { ...base };
  for (const key in change) result[key] = merge(base[key], change[key]);
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The zones of a track are described for the default morning, just after the rain: how much wetter or drier is this
 * weather? Scales the grip. Where rain comes up during the race this is the road before it.
 */
export function soakOf(id: string, plan?: WeatherPlan): number {
  const change = changeOf(id);
  if (change?.kind === 'rain') return DAMP * soakOf(change.to, plan);
  return weatherOf(id, plan).wetness / WEATHERS[0].wetness;
}
