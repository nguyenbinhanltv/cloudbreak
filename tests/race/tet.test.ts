import { describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { vi } from '../../src/i18n/vi';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { drawOfDay, SnowHunt } from '../../src/racing/SnowHunt';
import { kindOfDay } from '../../src/racing/snowKinds';
import { tetOf } from '../../src/racing/tet';
import { TRACKS } from '../../src/config/GameConfig';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { DT, Recorder } from '../../tools/sim-kit';

const day = (n: number): string => new Date(Date.UTC(2027, 1, 6 + n)).toISOString().slice(0, 10);

describe('the week of Tết', () => {
  it('begins and ends by itself, four days before the first day of the year and three after it', () => {
    expect([-5, -4, -1, 0, 3, 4].map((n) => tetOf(day(n)))).toEqual([null, -4, -1, 0, 3, null]);
    // The jam is over by then, and no other day of that winter is touched.
    for (let n = -60; n < 60; n++) if (n < -4 || n > 3) expect(tetOf(day(n))).toBeNull();
    // New moon by the clock of Hà Nội.
    expect(['2028-01-26', '2029-02-13', '2030-02-02'].map(tetOf)).toEqual([0, 0, 0]);
    expect(tetOf('not a day')).toBeNull();
  });

  it('has a name for each of its days', () => {
    expect([-4, -1, 0, 3].map(en.snow.tet)).toEqual(['4 days to Tet', '1 day to Tet', 'First day of Tet', 'Fourth day of Tet']);
    expect([-4, 0, 3].map(vi.snow.tet)).toEqual(['Còn 4 ngày là Tết', 'Mùng Một Tết', 'Mùng Bốn Tết']);
  });

  it('puts more lucky envelopes under the same snow, and is worth the same', () => {
    const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);
    const run = (tet: boolean) => {
      const car = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events: new Recorder(), wetnessAt: () => 0 });
      let n = 0;
      const hunt = new SnowHunt(path, new Recorder(), car, drawOfDay(day(0)), () => 30, () => (n++ * 0.618034) % 1, kindOfDay(day(0)));
      hunt.tet = tet;
      let time = 0;
      for (const { s, d, kind } of hunt.piles) {
        if (kind !== 'gift' && kind !== 'gold') continue;
        car.reset(s, d, 30);
        hunt.update(DT, (time += DT));
      }
      return hunt;
    };
    const [usual, tet] = [run(false), run(true)];
    expect(tet.piles.map(({ s, d, kind }) => [s, d, kind])).toEqual(usual.piles.map(({ s, d, kind }) => [s, d, kind]));
    expect(tet.finds).toHaveLength(usual.finds.length);
    expect(tet.snapshot.points).toBe(usual.snapshot.points);
    const share = (hunt: SnowHunt): number => hunt.finds.filter((f) => f === 'li-xi').length / hunt.finds.length;
    expect(share(tet)).toBeGreaterThan(share(usual) * 1.8);
    // Nothing is missing for whoever fills the album in that week.
    expect(new Set(tet.finds).size).toBeGreaterThan(8);
  });
});
