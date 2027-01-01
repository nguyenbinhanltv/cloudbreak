import type { WeatherId, WeatherPreset } from '../../config/WeatherPresets';

type RGB = readonly [number, number, number];

/** Every field optional, down to single numbers. Lists of numbers (colours, winds) are replaced as a whole. */
export type Override<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: Override<T[K]> } : T;

export type WeatherOverride = Override<Omit<WeatherPreset, 'id'>>;

/** What stands round the road beyond the picture: mirrored by cars and wet asphalt, and thrown back as light from below. */
export interface HorizonPlan {
  /**
   * The slope the road is cut into: the compass direction it stands in, degrees clockwise from north, how high it reaches
   * (sine of the angle: 0 the horizon, 0.3 about 17 degrees) and its reflectance. A road that changes sides takes the
   * side of its most open part.
   */
  slope: { azimuth: number; height: number; color: RGB };
  /** Height of the far hills on the open side, measured like that of the slope. 0 is a free horizon, as over the sea. */
  hills: number;
  /** Reflectance of what lies far below on the open side: water, fields, forest. Clouds below the road replace it by themselves. */
  below: RGB;
  /** Reflectance of the road and its surroundings, seen from above. */
  near: RGB;
  /** Colour that sunlit ground throws back at everything above it. */
  bounce: RGB;
}

/** How the land shades the place. Everything has a good default; `{}` switches it on. */
export interface ShadePlan {
  /** Width of the border between sun and shade, times that of the real sun. Default 1.6. */
  soft?: number;
  /** How much of the sky light goes where mountains cover the sky, 0..1. Default 0.6. */
  sky?: number;
  /**
   * Light of the sky in the shade, relative to that in the sun: bluer, because the bright sky round the sun is hidden, too, and
   * a little more than nature gives, because eyes get used to the shade. Default [1.05, 1.15, 1.26]. With a very low sun up to 1.8.
   */
  cool?: RGB;
  /**
   * 0..1: paint and glass in the shade mirror the mountain that hides the sun and not the bright sky round the sun. Default 0.
   * Use it where the road stays in the shade for long and a low sun would gild every car there.
   */
  mirror?: number;
  /**
   * 0..1: how much of the blue of a deep blue sky the clear coat of the cars leaves out of its mirror image. Default 0, as nature
   * has it: under such a sky red paint looks pink. Sky, water and the light of the evening stay as they are.
   */
  coat?: number;
  /** Reflectance of the slopes that shine into the shade. Default: `bounce` of the horizon. */
  bounce?: RGB;
  /** Strength of that light; light goes to and fro between two walls, so more than 1. Default 1.5. */
  strength?: number;
  /** How much darker haze is in the shade, 0..1. Default 0.5. */
  haze?: number;
}

/** A list of [station, value]: straight lines between them, constant beyond the ends. Stations rise. */
export type AlongRoad = readonly (readonly [s: number, value: number])[];

/** Value of a list at a station, or `other` without a list. */
export function alongAt(list: AlongRoad | undefined, s: number, other: number): number {
  if (!list?.length) return other;
  if (s <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) {
    const [to, b] = list[i];
    if (s > to) continue;
    const [from, a] = list[i - 1];
    return a + (b - a) * ((s - from) / Math.max(1e-6, to - from));
  }
  return list[list.length - 1][1];
}

/** Mist that stands at one place of the road and is seen from outside, too. */
export interface MistBank {
  s: number;
  /** Metres to the right of the centre line. Default 0. */
  d?: number;
  /** Whole extent along the road and across it, height above the ground, metres. */
  length: number;
  width: number;
  height: number;
  /** Extinction per metre in the middle. 0.03 hides what lies 60 m behind it. */
  density: number;
  /** Degrees it is turned clockwise against the road. Default 0. */
  turn?: number;
  /** A cloud with billows instead of smooth mist. */
  billows?: boolean;
}

/** What changes on the way. All values follow the car of the player. */
export interface AlongPlan {
  /** 0..1, in place of the mist of the zones. The thickness is `air.mist` times this to the power 1.5. */
  mist?: AlongRoad;
  /** Factor on the thickness of the common haze. */
  haze?: AlongRoad;
  /** Factor on `exposure`: eyes that get used to the light. */
  exposure?: AlongRoad;
  /** Factor on `headlights`, for each car where it is. */
  headlights?: AlongRoad;
  /** 0..1: street lamps and lit windows. Without it they shine at night only. */
  lamps?: AlongRoad;
  /** 0..1, in place of the wetness of the zones: look of the road and grip. */
  wetness?: AlongRoad;
  /** 0..1: snow on the road, for its look and its grip. Only in a weather with `snow`. */
  snow?: AlongRoad;
  /** Factor on `snow.fall`: flakes in the air. */
  snowfall?: AlongRoad;
  banks?: readonly MistBank[];
}

/** Where the sun stands over this place and how its air differs from the common weathers. */
export interface WeatherPlan {
  /**
   * Turns the whole sky of every weather, sun and gathering clouds together, degrees clockwise. The common sunrise has
   * its sun at 98, the common golden hour at 290.
   */
  turn?: number;
  /** Changes to all weathers, for example clearer air. Applied after `turn`. */
  all?: WeatherOverride;
  /** Changes to single weathers, applied last. Directions given here are final, `turn` does not touch them. */
  weathers?: { readonly [id in WeatherId]?: WeatherOverride };
  /** By default a wooded slope in the west and the sea in the east, which the common weathers suit. */
  horizon?: HorizonPlan;
  /** Mountains far and near shade everything, from the road to the air. Without it only the ground darkens. */
  shade?: ShadePlan;
}
