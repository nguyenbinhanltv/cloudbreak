import type { Vector3 } from 'three';
import { weatherOf, type WeatherPreset } from '../../config/WeatherPresets';
import type { WeatherPlan } from '../../world/plans/weather';
import type { Sky } from '../../world/SkyDome';
import type { Change, Forecast } from './changes';

/** Everything about a weather that is a number, and its sky. */
export interface Look {
  preset: WeatherPreset;
  /** Light of the sun on the ground, of the sky from above, and thrown back from below: colour times strength. */
  sun: Vector3;
  fill: Vector3;
  ground: Vector3;
  /** Light on the clouds among the mountains. */
  cloudSun: Vector3;
  cloudSky: Vector3;
  /** Extinction of the haze per metre. */
  density: number;
  /** The numbers of the air, see Air. */
  air: Float32Array;
  sky: Sky;
}

type Writable<T> = T extends readonly unknown[] ? { -readonly [K in keyof T]: T[K] } : T extends object ? { -readonly [K in keyof T]: Writable<T[K]> } : T;

/**
 * The second weather as it comes to a sky that is there already: the sun does not jump, and clouds, banks and shade of the first one
 * stay. They are part of every shader, and in a race nothing may be compiled.
 */
export function laterOf({ to, kind }: Change, now: WeatherPreset, plan?: WeatherPlan): WeatherPreset {
  const later = weatherOf(to, plan);
  const { azimuth, elevation } = now.sun;
  // Where the sun went down stands no moon.
  const disc = kind === 'dusk' ? 0 : later.sun.disc;
  return { ...later, sun: { ...later.sun, azimuth, elevation, disc }, air: { ...later.air, deck: now.air.deck, clouds: now.air.clouds }, along: now.along };
}

/** The first weather as a copy whose numbers may be written, with the lamps on the cars and the puddles of the second one. */
export function firstOf({ to, kind }: Change, now: WeatherPreset, plan?: WeatherPlan): WeatherPreset {
  const later = weatherOf(to, plan);
  const live = structuredClone({ ...now, headlights: Math.max(now.headlights, later.headlights) });
  if (kind !== 'rain') return live;
  const wetness = later.along?.wetness;
  return { ...live, along: wetness || live.along ? { ...live.along, wetness } : undefined };
}

/** Which numbers of the air belong to the weather: haze, shade of the clouds, mist, grade, light in the shade. The others live. */
const AIR = [[4, 6], [8, 22], [24, 27], [29, 29], [43, 55], [100, 102], [108, 110]].flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i));

/** Writes the weather between two looks into the first one's copy and into the air. Allocates nothing. */
export function blend(live: WeatherPreset, air: Float32Array, a: Look, b: Look, { mix, rain, wet, change }: Forecast): void {
  const p = live as Writable<WeatherPreset>;
  const [x, y] = [a.preset, b.preset];
  const at = (from: number, to: number): number => from + (to - from) * mix;
  p.exposure = at(x.exposure, y.exposure);
  p.rain = x.rain + (y.rain - x.rain) * rain;
  p.wetness = change.kind === 'rain' ? y.wetness * wet : x.wetness;
  p.air.mist = at(x.air.mist, y.air.mist);
  p.air.mistFloor = at(x.air.mistFloor, y.air.mistFloor);
  p.light.environment = at(x.light.environment, y.light.environment);
  p.image.bloom = at(x.image.bloom, y.image.bloom);
  p.image.vignette = at(x.image.vignette, y.image.vignette);
  p.grade.contrast = at(x.grade.contrast, y.grade.contrast);
  p.grade.saturation = at(x.grade.saturation, y.grade.saturation);
  for (let i = 0; i < 3; i++) {
    p.grade.gain[i] = at(x.grade.gain[i], y.grade.gain[i]);
    p.grade.shadows[i] = at(x.grade.shadows[i], y.grade.shadows[i]);
    p.grade.highlights[i] = at(x.grade.highlights[i], y.grade.highlights[i]);
  }
  for (const i of AIR) air[i] = at(a.air[i], b.air[i]);
}

/** Slopes throw back the light of the sun, which is found out for the first weather only: the second one's share of it. */
export function throwBack(air: Float32Array, a: Look, b: Look): void {
  for (let c = 0; c < 3; c++) {
    a.air[100 + c] = air[100 + c];
    b.air[100 + c] = (air[100 + c] * b.sun.getComponent(c)) / Math.max(1e-9, a.sun.getComponent(c));
  }
}
