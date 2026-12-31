import { afterEach, describe, expect, it } from 'vitest';
import { buildCatalog, pathOf, TRACKS } from '../../src/config/GameConfig';
import { RIVALS } from '../../src/config/Rivals';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS, SaveData } from '../../src/core/SaveData';
import type { RaceConfig, RaceResults, RawInput, SeasonEntry } from '../../src/core/types';
import { FEATURE_FLAGS } from '../../src/features/flags';
import { afterService, arriving, EMPTY_START, FULL_START, JOBS, leastOf, type Worn } from '../../src/features/service/Service';
import { Championship, PLAYER, readChampionship } from '../../src/racing/Championship';
import { RaceManager } from '../../src/racing/RaceManager';

const memory = () => {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_k: string, v: string) => void (value = v), read: () => value };
};
const desk = (save: SaveData): Championship =>
  new Championship({ tracks: buildCatalog(() => true).tracks, vehicles: VEHICLES, saved: save.championship, save: () => save.save() });

/** The result of the next race, the player last and with a car in this state. */
function finished(c: Championship, mine: Worn | undefined): RaceResults {
  const { trackId, entry } = c.entry()!;
  const config: RaceConfig = { ...DEFAULT_SELECTION, mode: 'championship', trackId, difficulty: c.season!.difficulty, opponents: 7, season: entry };
  return {
    config, trackName: trackId, position: 8, time: 90, previousBest: null, isRecord: false, medal: null, topSpeedKmh: 0, driftMeters: 0,
    airTime: 0, overtakes: 0, collisions: 0, driftScore: 0, driftTarget: null, previousDriftScore: null, hunt: null, previousPoints: null,
    standings: [...entry.field.map((f) => f.driver), PLAYER].map((driver, i) => ({
      driver, name: driver, isPlayer: driver === PLAYER, colorHex: '#fff', vehicleName: '', time: 83 + i, sprint: 8 + i,
      ...(mine && { worn: driver === PLAYER ? mine : { wear: 0.1, damage: 0 } }),
    })),
  };
}

afterEach(() => {
  FEATURE_FLAGS.F06_SERVICE = true;
});

describe('the crew', () => {
  it('leaves one of three jobs, and never makes a car better than new', () => {
    const car = { wear: 0.6, damage: 0.4 };
    expect(afterService(car, 'tyres')).toEqual({ wear: 0.6, damage: 0, energy: FULL_START });
    expect(afterService(car, 'body')).toEqual({ wear: 0, damage: 0.4, energy: FULL_START });
    expect(afterService(car, 'boost')).toEqual({ wear: 0, damage: 0, energy: EMPTY_START });
  });

  it('leaves what is missed least: nothing at all of a car without a dent', () => {
    expect(leastOf({ wear: 0.4, damage: 0 })).toBe('body');
    expect(leastOf({ wear: 0.3, damage: 0.9 })).toBe('tyres');
    expect(leastOf({ wear: 1, damage: 1 })).toBe('boost');
  });

  it('gets a car that has also driven to the next pass, but is never more than worn out', () => {
    expect(arriving({ wear: 0.123456, damage: 0.5 })).toEqual({ wear: 0.37, damage: 0.5 });
    expect(arriving({ wear: 0.9, damage: 1 })).toEqual({ wear: 1, damage: 1 });
  });
});

describe('the season with a crew', () => {
  const cars = (c: Championship, next = false): SeasonEntry['cars'] => c.entry(next)!.entry.cars;

  it('starts with new cars and carries on with used ones, also after the page was closed', () => {
    const store = memory();
    const c = desk(new SaveData(store));
    c.begin('normal');
    expect(c.crew).toBeNull();
    expect(cars(c)).toBeUndefined();
    c.submit(finished(c, { wear: 0.3, damage: 0.8 }));
    const later = desk(new SaveData(store));
    // Bent and worn: the charge is missed least.
    expect(later.crew).toEqual({ car: { wear: 0.55, damage: 0.8 }, skip: 'boost' });
    later.leaveOut('tyres');
    expect(desk(new SaveData(store)).crew!.skip).toBe('tyres');
    expect(cars(later, true)![PLAYER]).toEqual({ wear: 0.55, damage: 0, energy: FULL_START });
    expect(Object.keys(cars(later, true)!)).toHaveLength(RIVALS.length + 1);
    expect(cars(later, true)![RIVALS[0].id]).toEqual({ wear: 0, damage: 0, energy: FULL_START });
  });

  it('gives a race that is driven again the same car, and forgets the plan for the one after it', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal');
    c.submit(finished(c, { wear: 0.3, damage: 0.8 }));
    c.leaveOut('boost');
    c.accept();
    const first = cars(c)![PLAYER];
    expect(first.energy).toBe(EMPTY_START);
    c.submit(finished(c, { wear: 0.2, damage: 0.1 }));
    c.leaveOut('tyres');
    expect(cars(c)![PLAYER]).toEqual(first);
    c.submit(finished(c, { wear: 0.2, damage: 0 }));
    expect(c.crew!.skip).toBe('body');
    expect(cars(c)![PLAYER]).toEqual(first);
  });

  it('has nothing to do after the last race', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal');
    for (let i = 0; i < 6; i++) {
      c.accept();
      c.submit(finished(c, { wear: 0.2, damage: 0.1 }));
    }
    expect(c.next).toBeNull();
    expect(c.crew).toBeNull();
  });

  it('is not there with the switch off, nor in a season from before', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal');
    c.submit(finished(c, undefined));
    expect(c.crew).toBeNull();
    expect(cars(c, true)).toBeUndefined();
    c.submit(finished(c, { wear: 0.3, damage: 0.8 }));
    expect(c.crew).not.toBeNull();
    FEATURE_FLAGS.F06_SERVICE = false;
    expect(c.crew).toBeNull();
    expect(cars(c, true)).toBeUndefined();
    c.submit(finished(c, { wear: 0.3, damage: 0.8 }));
    expect(c.season!.races[0].worn).toBeUndefined();
  });

  it('reads no nonsense', () => {
    const save = new SaveData(memory());
    const c = desk(save);
    c.begin('normal');
    c.submit(finished(c, { wear: 0.3, damage: 0.8 }));
    c.leaveOut('tyres');
    const stored = JSON.parse(JSON.stringify(save.championship));
    expect(readChampionship(stored).season).toEqual(save.championship.season);
    stored.season.races[0].worn[PLAYER].wear = 7;
    stored.season.skips = ['paint', 5];
    const { season } = readChampionship(stored);
    expect(season!.races[0].worn).toBeUndefined();
    expect(season!.skips).toEqual([null, null]);
  });
});

describe('a used car in the race', () => {
  const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
  const track = TRACKS.find((t) => t.id === 'khaupha')!;
  const start = (cars?: SeasonEntry['cars']): RaceManager => {
    const season = { round: 2, rounds: 6, seed: 7, field: [{ driver: RIVALS[0].id, vehicleId: VEHICLES[0].id, paintHex: '#fff' }], cars };
    const race = new RaceManager(pathOf(track), new EventBus(), { ...DEFAULT_SELECTION, mode: 'championship', trackId: track.id, difficulty: 'hard', opponents: 1, season }, DEFAULT_SETTINGS, null);
    race.startCountdown();
    return race;
  };

  it('stands on the grid as the crew has left it, and the results say what the race has added', () => {
    const race = start({ [PLAYER]: { wear: 0.5, damage: 0.25, energy: EMPTY_START } });
    // The rules begin with the start signal.
    for (let i = 0; i < 3.6 * 120; i++) race.fixed(1 / 120, idle);
    race.frame(1);
    expect(race.player.nitro.energy).toBe(EMPTY_START);
    expect(race.snapshot.condition).toMatchObject({ wear: 0.5, damage: 0.25 });
    expect(race.player.physics.worn).toBeGreaterThan(0.015);
    expect(race.player.physics.wind).toBeCloseTo(0.02, 5);
    const rows = race.results(null, false).standings;
    expect(rows.find((r) => r.isPlayer)!.worn!.wear).toBeCloseTo(0.5, 2);
    expect(rows.find((r) => !r.isPlayer)!.worn).toEqual({ wear: 0, damage: 0 });
  });

  it('costs a rival time as well', () => {
    const time = (cars?: SeasonEntry['cars']): number => {
      const race = start(cars);
      const rival = race.entries.find((e) => e.ai)!;
      for (let i = 0; i < 200 * 120 && rival.finishTime === null; i++) race.fixed(1 / 120, idle);
      return rival.finishTime!;
    };
    const fresh = time();
    const id = RIVALS[0].id;
    for (const job of JOBS) expect(time({ [id]: afterService({ wear: 1, damage: 1 }, job) })).toBeGreaterThan(fresh);
  });
});
