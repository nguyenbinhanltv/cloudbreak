import type { WeatherId } from '../../config/WeatherPresets';
import { FEATURE_FLAGS } from '../flags';

/** A weather that turns into another one during the race. It has an id of its own and is chosen like any other. */
export interface Change {
  id: string;
  from: WeatherId;
  to: WeatherId;
  kind: 'rain' | 'dusk';
}

export const CHANGES: readonly Change[] = [
  { id: 'coming-rain', from: 'cloudy-morning', to: 'rainy-road', kind: 'rain' },
  { id: 'nightfall', from: 'golden-hour', to: 'wet-night', kind: 'dusk' },
];

/** Those that can be chosen. */
export const changing = (): readonly Change[] => (FEATURE_FLAGS.F08_WEATHER ? CHANGES : []);
export const changeOf = (weatherId: string): Change | null => changing().find((c) => c.id === weatherId) ?? null;

/** How wet the road is before the rain, as a share of how wet it gets. */
export const DAMP = 0.2;

/** Seconds of the race clock: when it begins, by the draw of the race up to `spread` later, and how long each part takes. */
const RAIN = { begin: 12, spread: 12, sky: 38, drops: [14, 16], road: [17, 40] } as const;
const DUSK = { begin: 5, spread: 8, sky: 72, lamps: [0.42, 0.66], beams: [0.34, 0.74] } as const;

const ramp = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * What the sky does at a moment of the race. It knows nothing but the race clock and the draw of the race, so everybody drives in
 * the same rain, a race that is driven again has it at the same moment, and one that is played to its end unseen goes on right.
 */
export class Forecast {
  /** 0 the first weather .. 1 the second one, for everything one sees. */
  mix = 0;
  /** 0..1 of the rain of the second weather. */
  rain = 0;
  /** 0..1 how wet the road is; without rain it stays what it was. */
  wet = 1;
  /** 0..1 lamps of streets and windows, and headlights. */
  lamps = 0;
  beams = 0;
  private readonly begin: number;

  constructor(readonly change: Change, draw = 0) {
    const { begin, spread } = change.kind === 'rain' ? RAIN : DUSK;
    // The fraction of a multiple of the golden ratio: draws that follow each other lie far apart.
    this.begin = begin + spread * ((Math.abs(draw) * 0.6180339887) % 1);
    this.at(0);
  }

  at(time: number): this {
    const t = time - this.begin;
    if (this.change.kind === 'rain') {
      this.mix = ramp(t / RAIN.sky);
      this.rain = ramp((t - RAIN.drops[0]) / RAIN.drops[1]);
      this.wet = DAMP + (1 - DAMP) * ramp((t - RAIN.road[0]) / RAIN.road[1]);
      this.beams = this.mix;
    } else {
      const x = ramp(t / DUSK.sky);
      // Light that fades evenly seems to stay for long and then to fall: eyes count in shares.
      this.mix = 1 - (1 - x) ** 1.7;
      this.lamps = ramp((x - DUSK.lamps[0]) / (DUSK.lamps[1] - DUSK.lamps[0]));
      this.beams = ramp((x - DUSK.beams[0]) / (DUSK.beams[1] - DUSK.beams[0]));
    }
    return this;
  }
}

export function forecastOf(weatherId: string, draw?: number): Forecast | null {
  const change = changeOf(weatherId);
  return change && new Forecast(change, draw);
}
