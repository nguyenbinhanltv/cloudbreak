import type { WeatherId } from '../config/WeatherPresets';
import { createRandom } from '../world/road/noise';

/** What a day in the snow can be like. */
export const SNOW_KINDS = ['first', 'gold', 'restless', 'trails', 'night', 'dusk'] as const;
export type SnowKind = (typeof SNOW_KINDS)[number];

const WEATHER: Record<SnowKind, WeatherId> = {
  first: 'first-snow', gold: 'first-snow', restless: 'first-snow', trails: 'first-snow', night: 'snow-night', dusk: 'snow-dusk',
};
export const weatherOfKind = (kind: SnowKind): WeatherId => WEATHER[kind];

/** The snow of the days before stays what it was. */
const SINCE = '2027-01-01';
const DAY = 864e5;
/** A Tuesday on which a round of kinds begins. */
const START = Date.UTC(2026, 11, 29) / DAY;

function shuffled(round: number): SnowKind[] {
  const random = createRandom(round * 7919 + 31);
  const order = [...SNOW_KINDS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** The same for everybody: all kinds come once within six days, and none on two days running. */
export function kindOfDay(day: string): SnowKind {
  const n = Math.round(Date.parse(day) / DAY) - START;
  if (day < SINCE || !Number.isFinite(n)) return 'first';
  const { length } = SNOW_KINDS;
  const round = Math.floor(n / length);
  const order = shuffled(round);
  if (order[0] === shuffled(round - 1)[length - 1]) [order[0], order[1]] = [order[1], order[0]];
  return order[n - round * length];
}

/** Any kind, or with `like` one under the same sky: that needs no loading. */
export function anyKind(like?: SnowKind, random: () => number = Math.random): SnowKind {
  const list = SNOW_KINDS.filter((kind) => !like || WEATHER[kind] === WEATHER[like]);
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}
