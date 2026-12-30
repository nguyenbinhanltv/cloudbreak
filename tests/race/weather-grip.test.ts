import { describe, expect, it } from 'vitest';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { WEATHERS, soakOf } from '../../src/config/WeatherPresets';
import { RacingLine } from '../../src/racing/RacingLine';
import { HaiVan } from '../../src/tracks/HaiVan';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(HaiVan);
/** Slowest point of the first hairpin for a good driver, m/s. */
function hairpin(weather: string): number {
  const line = new RacingLine(path, VEHICLES[0], soakOf(weather));
  const limits = line.limits({ corner: 0.9, brake: 0.9 });
  let slowest = Infinity;
  for (let s = 1340; s < 1480; s += 3) slowest = Math.min(slowest, line.read(limits, s));
  return slowest;
}

describe('weather and grip', () => {
  it('leaves the default morning as the tracks describe it', () => {
    expect(soakOf(WEATHERS[0].id)).toBe(1);
  });

  it('makes the rain slower and a dry noon faster in the hairpin', () => {
    expect(hairpin('rainy-road')).toBeLessThan(hairpin('golden-sunrise'));
    expect(hairpin('tropical-noon')).toBeGreaterThan(hairpin('golden-sunrise'));
    // A nudge, not another game.
    expect(hairpin('tropical-noon') / hairpin('rainy-road')).toBeLessThan(1.06);
  });
});
