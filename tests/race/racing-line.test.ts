import { describe, expect, it } from 'vitest';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { lineOf, RacingLine } from '../../src/racing/RacingLine';
import { HaiVan } from '../../src/tracks/HaiVan';
import { VinhHy } from '../../src/tracks/VinhHy';
import { RoadPath } from '../../src/world/RoadPath';

describe('the line a car takes along a road', () => {
  const [here, there] = [new RoadPath(HaiVan), new RoadPath(VinhHy)];
  const [car, other] = VEHICLES;

  it('is worked out once for a car, a road and a weather', () => {
    const line = lineOf(here, car, 1);
    expect(lineOf(here, car, 1)).toBe(line);
    for (const another of [lineOf(here, other, 1), lineOf(here, car, 0.5), lineOf(there, car, 1)]) expect(another).not.toBe(line);
  });

  it('is the one that would be worked out again, also after a race has read it', () => {
    const kept = lineOf(here, car, 1);
    kept.limits({ corner: 0.8, brake: 0.7 });
    const fresh = new RacingLine(here, car, 1);
    for (let s = 0; s < HaiVan.length; s += 7) {
      expect([kept.offsetAt(s), kept.speedAt(s), kept.curvatureAt(s), kept.clampOffset(s, 9)]).toEqual([fresh.offsetAt(s), fresh.speedAt(s), fresh.curvatureAt(s), fresh.clampOffset(s, 9)]);
    }
  });
});
