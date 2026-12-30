import type { RaceConfig, VehicleCard } from '../core/types';
import { t } from '../i18n';
import { formatDecimal, formatInt } from './format';

type Stat = keyof VehicleCard['stats'];

/** The lines of the table in the garage, top to bottom. */
export const STATS: readonly Stat[] = ['speed', 'acceleration', 'handling', 'boost'];

const FIGURES: Record<Stat, { value(v: VehicleCard): number; text(value: number): string; unit?(): string; lessIsBetter?: true }> = {
  speed: { value: (v) => v.topSpeedKmh, text: formatInt, unit: () => 'km/h' },
  acceleration: { value: (v) => v.zeroToHundred, text: formatDecimal, unit: () => t.secondsUnit, lessIsBetter: true },
  handling: { value: (v) => v.stats.handling, text: formatInt },
  boost: { value: (v) => v.stats.boost, text: formatInt },
};

export interface StatLine {
  /** Length of the bar, 0..1, and that of the car before. */
  share: number;
  was: number;
  figure: string;
  /** "+9", empty without a difference. */
  change: string;
  /** " km/h", empty for the values of 1 to 100. */
  unit: string;
  verdict: 'better' | 'worse' | '';
}

/** One line for each of STATS: the car, and what it has over the one that was shown before. */
export function compare(car: VehicleCard, before: VehicleCard | null): StatLine[] {
  return STATS.map((key) => {
    const { value, text, unit, lessIsBetter = false } = FIGURES[key];
    // Taken from the figures as they are written, so that they add up.
    const d = before ? Math.round((value(car) - value(before)) * 10) / 10 : 0;
    return {
      share: car.stats[key] / 100,
      was: (before ?? car).stats[key] / 100,
      figure: text(value(car)),
      change: d === 0 ? '' : `${d > 0 ? '+' : ''}${text(d)}`,
      unit: unit ? ` ${unit()}` : '',
      verdict: d === 0 ? '' : (d < 0) === lessIsBetter ? 'better' : 'worse',
    };
  });
}

/** Every car keeps the paint the player gave it. Until then it wears its own. */
export function chooseCar(selection: RaceConfig, paints: Readonly<Record<string, string>>, car: VehicleCard): void {
  selection.vehicleId = car.id;
  selection.paintId = paints[car.id] ?? car.paintId;
}
