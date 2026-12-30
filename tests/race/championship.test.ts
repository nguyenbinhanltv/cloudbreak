import { describe, expect, it } from 'vitest';
import { buildCatalog, pathOf, TRACKS } from '../../src/config/GameConfig';
import { RIVALS } from '../../src/config/Rivals';
import { PAINTS, VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS, SaveData } from '../../src/core/SaveData';
import type { RaceConfig, RaceResults, RawInput, TrackCard, VehicleCard } from '../../src/core/types';
import {
  assignCars, betterSeason, Championship, PLAYER, POINTS, pointsOf, readChampionship, seasonRoute, seasonTable, type SeasonRace,
} from '../../src/racing/Championship';
import { PERSONALITIES } from '../../src/racing/OpponentAI';
import { RaceManager } from '../../src/racing/RaceManager';

const ids = RIVALS.map((r) => r.id);
const memory = (initial?: string) => {
  let value = initial ?? null;
  return { getItem: () => value, setItem: (_k: string, v: string) => void (value = v), read: () => value };
};
const open = (n = 6): TrackCard[] => {
  const { tracks } = buildCatalog(() => true);
  const route = seasonRoute(tracks).slice(0, n).map((t) => t.id);
  return tracks.map((t) => ({ ...t, available: route.includes(t.id) }));
};
const desk = (save: SaveData, tracks = open(), vehicles: readonly VehicleCard[] = VEHICLES): Championship =>
  new Championship({ tracks, vehicles, saved: save.championship, save: () => save.save() });

/** One race with everybody in this order. `sprint`: who wins the final sector. */
const race = (order: string[], sprint: string | null = null, lost = 0): SeasonRace =>
  ({ trackId: 'x', order, lost, sprint, sprintTime: sprint ? 8 : null, time: 90, vehicleId: 'saola', record: false });
/** The drivers named come first, the rest behind them in the usual order. */
const order = (...first: string[]): string[] => [...first, ...[...ids, PLAYER].filter((d) => !first.includes(d))];

/** What RaceManager reports when the player finishes the next race of the season in `place`. */
function finished(c: Championship, place: number, o: { sprint?: string; isRecord?: boolean; out?: string[] } = {}): RaceResults {
  const { trackId, entry } = c.entry()!;
  const drivers = entry.field.map((f) => f.driver);
  drivers.splice(place - 1, 0, PLAYER);
  const out = o.out ?? [];
  const list = [...drivers.filter((d) => !out.includes(d)), ...out];
  const config: RaceConfig = { ...DEFAULT_SELECTION, mode: 'championship', trackId, difficulty: c.season!.difficulty, opponents: 7, season: entry };
  return {
    config, trackName: trackId, position: place, time: 80 + place, previousBest: null, isRecord: o.isRecord ?? false, medal: null, topSpeedKmh: 0, driftMeters: 0,
    airTime: 0, overtakes: 0, collisions: 0, driftScore: 0, driftTarget: null, previousDriftScore: null, hunt: null, previousPoints: null,
    standings: list.map((driver, i) => ({
      driver, name: driver, isPlayer: driver === PLAYER, colorHex: '#fff', vehicleName: '', time: out.includes(driver) ? null : 80 + i,
      sprint: out.includes(driver) ? null : driver === o.sprint ? 7 : 8 + i * 0.1,
    })),
  };
}

describe('the route of a season', () => {
  it('starts at Hải Vân, gets harder and ends with the greatest view', () => {
    expect(seasonRoute(open()).map((t) => t.id)).toEqual(['haivan', 'khaupha', 'vinhhy', 'oquyho', 'ngoanmuc', 'mapileng']);
  });

  it('works for any list of tracks', () => {
    const some = buildCatalog(() => true).tracks.map((t) => ({ ...t, available: ['mapileng', 'vinhhy', 'oquyho'].includes(t.id) }));
    expect(seasonRoute(some).map((t) => t.id)).toEqual(['vinhhy', 'oquyho', 'mapileng']);
    const invented = [5, 1, 3, 3].map((difficulty, i) => ({ ...some[0], id: `t${i}`, available: true, difficulty }));
    expect(seasonRoute(invented).map((t) => t.id)).toEqual(['t1', 't2', 't3', 't0']);
    expect(desk(new SaveData(memory()), invented).offered).toBe(true);
  });

  it('is offered from three passes on', () => {
    for (const [n, offered] of [[0, false], [1, false], [2, false], [3, true], [6, true]] as const) expect(desk(new SaveData(memory()), open(n)).offered).toBe(offered);
  });
});

describe('points', () => {
  it('go by place, with one more for the fastest final sector', () => {
    expect(POINTS).toEqual([15, 12, 10, 8, 6, 4, 2, 1]);
    const drivers = order('minh-sa', PLAYER);
    const points = pointsOf(race(drivers, 'gia-kiet'));
    drivers.forEach((d, i) => expect(points.get(d)).toBe(POINTS[i] + (d === 'gia-kiet' ? 1 : 0)));
  });

  it('are only for cars that finish', () => {
    const drivers = order(PLAYER);
    const points = pointsOf(race(drivers, null, 2));
    expect(points.get(PLAYER)).toBe(15);
    expect(drivers.slice(-2).map((d) => points.get(d))).toEqual([0, 0]);
    expect(seasonTable([race(drivers, null, 2)]).find((r) => r.driver === drivers[7])!.places).toEqual([0]);
  });

  it('add up over the races', () => {
    const table = seasonTable([race(order(PLAYER, 'minh-sa')), race(order('minh-sa', PLAYER), PLAYER)]);
    expect(table.slice(0, 2)).toEqual([
      { driver: PLAYER, points: 28, places: [1, 2], sprints: 1 }, { driver: 'minh-sa', points: 27, places: [2, 1], sprints: 0 },
    ]);
    expect(table).toHaveLength(8);
  });
});

describe('equal points', () => {
  const first = (races: SeasonRace[], a: string, b: string): string => {
    const table = seasonTable(races);
    const [x, y] = [a, b].map((d) => table.find((r) => r.driver === d)!);
    expect(x.points, 'the two are level').toBe(y.points);
    return table.find((r) => r.driver === a || r.driver === b)!.driver;
  };

  it('are decided by more wins', () => {
    const [a, b, c, d] = ids;
    // 15 + 6 + 1 for a final sector against 12 + 10.
    const races = [race([a, b, c, d, ...order(a, b, c, d).slice(4)]), race([c, d, b, PLAYER, a, ...order(c, d, b, PLAYER, a).slice(5)], a)];
    expect(first(races, a, b)).toBe(a);
    expect(first(races, b, a)).toBe(a);
  });

  it('then by more second places, and so on', () => {
    const [a, b, c, d, e] = ids;
    // Nobody of the two wins: 12 + 8 against 10 + 10.
    const races = [race(order(c, a, b, d)), race(order(d, c, b, a, e))];
    expect(first(races, a, b)).toBe(a);
  });

  it('and at last by the better place in the latest race', () => {
    const [a, b] = ids;
    expect(first([race(order(a, b)), race(order(b, a))], a, b)).toBe(b);
    expect(first([race(order(b, a)), race(order(a, b))], a, b)).toBe(a);
  });

  it('give the same table whatever the order of the drivers', () => {
    const races = [race(order(ids[3], ids[0]), ids[2]), race(order(ids[0], ids[3]), ids[5])];
    const names = [...ids, PLAYER];
    const a = seasonTable(races, names).map((r) => r.driver);
    expect(seasonTable(races, [...names].reverse()).map((r) => r.driver)).toEqual(a);
  });
});

describe('the seven rivals', () => {
  it('are the drivers of the game, with their names', () => {
    expect(RIVALS.map(({ id, name }) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id)))
      .toEqual(PERSONALITIES.map(({ id, name }) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id)));
  });

  it('have colours of their own', () => {
    const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const all = [...RIVALS.map((r) => r.paintHex), ...PAINTS.map((p) => p.hex)];
    RIVALS.forEach((_, i) => all.forEach((hex, k) => {
      if (i !== k) expect(Math.hypot(...rgb(all[i]).map((v, j) => v - rgb(hex)[j])), `${all[i]} and ${hex}`).toBeGreaterThan(38);
    }));
  });

  it('get cars that suit them, every car about equally often', () => {
    const car = (id: string, speed: number, acceleration: number, handling: number, boost: number): VehicleCard => ({ ...VEHICLES[0], id, stats: { speed, acceleration, handling, boost } });
    const five = [car('even', 80, 80, 80, 80), car('fast', 98, 70, 62, 75), car('quick', 74, 97, 76, 70), car('agile', 68, 80, 97, 72), car('jet', 78, 70, 72, 98)];
    const cars = assignCars(five);
    expect(cars['hai-dang']).toBe('fast');
    expect(['bao-phong', 'gia-kiet'].map((id) => cars[id])).toContain('quick');
    expect(['dieu-linh', 'khac-truong'].map((id) => cars[id])).toContain('agile');
    expect(['tuong-van', 'minh-sa'].map((id) => cars[id])).toContain('jet');
    const used = five.map((v) => Object.values(cars).filter((id) => id === v.id).length);
    expect(Math.min(...used)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...used)).toBeLessThanOrEqual(2);
    expect(Object.keys(assignCars([five[0]]))).toHaveLength(7);
  });

  it('stay the same all season, also when the player changes his car and paint', () => {
    const save = new SaveData(memory());
    const c = desk(save);
    c.begin('hard');
    const seen = new Map<string, string>();
    for (let i = 0; i < 6; i++) {
      const { trackId, entry } = c.entry()!;
      expect(entry).toMatchObject({ round: i + 1, rounds: 6 });
      expect(new Set(entry.field.map((f) => f.driver))).toEqual(new Set(ids));
      const config: RaceConfig = {
        ...DEFAULT_SELECTION, mode: 'championship', trackId, weatherId: TRACKS.find((t) => t.id === trackId)!.weather, vehicleId: VEHICLES[i % VEHICLES.length].id,
        paintId: PAINTS[i % PAINTS.length].id, difficulty: 'hard', opponents: 7, season: entry,
      };
      const run = new RaceManager(pathOf(TRACKS.find((t) => t.id === trackId)!), new EventBus(), config, DEFAULT_SETTINGS, null);
      expect(run.entries).toHaveLength(8);
      run.entries.slice(0, 7).forEach((e, slot) => {
        expect(e.driver, 'grid').toBe(entry.field[slot].driver);
        const look = `${e.name}|${e.vehicle.spec.id}|${e.paintHex}|${e.ai!.personality.id}`;
        expect(seen.get(e.driver) ?? look).toBe(look);
        seen.set(e.driver, look);
      });
      expect(run.entries[7].driver).toBe(PLAYER);
      run.dispose();
      c.submit(finished(c, 3));
      c.accept();
    }
    expect(seen.size).toBe(7);
  });

  it('line up in reverse order of the table', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal');
    c.submit(finished(c, 1));
    c.accept();
    const table = c.table().map((r) => r.driver).filter((d) => d !== PLAYER);
    expect(c.entry()!.entry.field.map((f) => f.driver)).toEqual(table.reverse());
  });
});

describe('the next race', () => {
  it('can be prepared while the last result is still open', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal');
    expect(c.entry(true)!.trackId).toBe('haivan');
    c.submit(finished(c, 1));
    // Loading it may still fail: until it is on the grid, the last race can be driven again.
    expect(c.entry(true)).toMatchObject({ trackId: 'khaupha', entry: { round: 2 } });
    expect(c.latest?.trackId).toBe('haivan');
    expect(c.entry()).toMatchObject({ trackId: 'haivan', entry: { round: 1 } });
    const { field } = c.entry(true)!.entry;
    c.accept();
    expect(c.entry()!.entry).toMatchObject({ round: 2, field });
    expect(c.latest).toBeNull();
  });
});

describe('a race of the season on the road', () => {
  it('is finished by named rivals, with a time for the final sector', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal', new Date(1.8e12));
    const { trackId, entry } = c.entry()!;
    const track = TRACKS.find((t) => t.id === trackId)!;
    const config: RaceConfig = { ...DEFAULT_SELECTION, mode: 'championship', trackId, weatherId: track.weather, difficulty: 'normal', opponents: 7, season: entry };
    const run = new RaceManager(pathOf(track), new EventBus(), config, DEFAULT_SETTINGS, null);
    run.autoDrive = true;
    run.startCountdown();
    const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
    for (let i = 0; i < 200 * 120 && run.finishTime === null; i++) run.fixed(1 / 120, idle);
    run.settle();
    const results = run.results(null, true);
    const way = track.length - track.checkpoints[track.checkpoints.length - 1];
    for (const row of results.standings) {
      expect(row.sprint!).toBeGreaterThan(way / 80);
      expect(row.sprint!).toBeLessThan(way / 25);
    }
    c.submit(results);
    const [first] = c.season!.races;
    expect(first.order).toEqual(results.standings.map((s) => s.driver));
    expect(first.sprintTime).toBe(Math.min(...results.standings.map((s) => s.sprint!)));
    expect(c.table().reduce((sum, r) => sum + r.points, 0)).toBe(POINTS.reduce((a, b) => a + b) + 1);
  });
});

describe('a whole season', () => {
  it('goes from the first grid to the ceremony, saved after every race', () => {
    const store = memory();
    desk(new SaveData(store)).begin('expert');
    const places = [4, 2, 1, 3, 1, 1];
    const cars = new Set<string>();
    let points = 0;
    for (const [i, place] of places.entries()) {
      // Every race in a browser that was closed and opened again.
      const c = desk(new SaveData(store));
      expect(c.season).toMatchObject({ difficulty: 'expert', open: i > 0 });
      cars.add(JSON.stringify(c.season!.cars));
      expect(c.next!.id).toBe(c.season!.route[i]);
      c.accept();
      expect(c.settled).toBe(i);
      expect(c.finish()).toBeNull();
      c.submit(finished(c, place, { sprint: i === 2 ? PLAYER : 'minh-sa', isRecord: i > 3 }));
      points += POINTS[place - 1] + (i === 2 ? 1 : 0);
      expect(c.fresh).toBe(true);
      expect(c.table().find((r) => r.driver === PLAYER)).toMatchObject({ points, places: places.slice(0, i + 1) });
    }
    expect(cars.size).toBe(1);

    const c = desk(new SaveData(store));
    expect(c.next).toBeNull();
    expect(c.latest).not.toBeNull();
    const end = c.finish()!;
    expect(end.table[0].driver).toBe(PLAYER);
    expect(end).toMatchObject({ previous: null, isBest: true });
    expect(end.season.races.filter((r) => r.record)).toHaveLength(2);
    expect(c.season).toBeNull();
    expect(c.finish()).toBeNull();
    const later = desk(new SaveData(store));
    expect(later.season).toBeNull();
    expect(later.best('expert')).toMatchObject({ place: 1, points, wins: 3, races: 6 });
    expect(later.best('easy')).toBeNull();
  });

  it('lets a race be driven again until the next one starts, and the latest finish counts', () => {
    const store = memory();
    const c = desk(new SaveData(store));
    c.begin('normal');
    c.submit(finished(c, 2, { isRecord: true }));
    const again = c.entry()!;
    expect(again.trackId).toBe('haivan');
    expect(again.entry.round).toBe(1);
    // A run that is broken off changes nothing.
    expect(desk(new SaveData(store)).table().find((r) => r.driver === PLAYER)!.places).toEqual([2]);
    c.submit(finished(c, 5));
    expect(c.season!.races).toHaveLength(1);
    expect(c.season!.races[0]).toMatchObject({ record: true });
    expect(c.table().find((r) => r.driver === PLAYER)!.places).toEqual([5]);
    c.accept();
    expect(c.latest).toBeNull();
    expect(c.entry()!.trackId).toBe('khaupha');
    c.submit(finished(c, 1));
    expect(c.table().find((r) => r.driver === PLAYER)!.places).toEqual([5, 1]);
  });

  it('starts a repeated race from the same grid, but not with the same luck', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal');
    const [a, b] = [c.entry()!.entry, c.entry()!.entry];
    expect(a.field).toEqual(b.field);
    expect(a.seed).not.toBe(b.seed);
  });

  it('ignores results that do not belong to it', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal');
    const r = finished(c, 1);
    c.submit({ ...r, config: { ...r.config, mode: 'quick' } });
    c.submit({ ...r, config: { ...r.config, trackId: 'mapileng' } });
    expect(c.season!.races).toHaveLength(0);
    c.giveUp();
    c.submit(r);
    expect(c.season).toBeNull();
  });

  it('gives no points to who does not finish', () => {
    const c = desk(new SaveData(memory()));
    c.begin('normal');
    c.submit(finished(c, 3, { out: ['bao-phong'] }));
    expect(c.season!.races[0]).toMatchObject({ lost: 1 });
    expect(c.table().at(-1)).toMatchObject({ driver: 'bao-phong', points: 0, places: [0] });
  });

  it('can be given up', () => {
    const store = memory();
    const c = desk(new SaveData(store));
    c.begin('normal');
    c.submit(finished(c, 1));
    c.giveUp();
    expect(desk(new SaveData(store)).season).toBeNull();
    expect(desk(new SaveData(store)).best('normal')).toBeNull();
  });

  it('keeps its passes when a new track is added, and waits when one of them is closed', () => {
    const store = memory();
    desk(new SaveData(store), open(4)).begin('normal');
    expect(desk(new SaveData(store), open(6)).season!.route).toHaveLength(4);
    const waiting = desk(new SaveData(store), open(3));
    expect(waiting.season).toBeNull();
    expect(waiting.missing).toEqual(['oquyho']);
    expect([waiting.next, waiting.latest, waiting.entry(), waiting.finish(), waiting.settled]).toEqual([null, null, null, null, 0]);
    const back = desk(new SaveData(store), open(4));
    expect(back.season).not.toBeNull();
    expect(back.missing).toEqual([]);
  });
});

describe('the saved championship', () => {
  const season = () => {
    const store = memory();
    const c = desk(new SaveData(store));
    c.begin('normal');
    c.submit(finished(c, 2));
    return JSON.parse(store.read()!) as { championship: { season: Record<string, unknown> & { races: Record<string, unknown>[] } } };
  };

  it('is dropped when it cannot be right', () => {
    const broken: ((s: ReturnType<typeof season>['championship']['season']) => void)[] = [
      (s) => (s.difficulty = 'insane'), (s) => (s.route = []), (s) => (s.route = ['haivan', 'haivan', 'khaupha']), (s) => (s.races = 'x' as never),
      (s) => (s.races[0].order = ['player']), (s) => (s.races[0].trackId = 'khaupha'), (s) => (s.races[0].time = 'fast'), (s) => (s.started = 3),
      (s) => s.races.push(...Array.from({ length: 8 }, () => s.races[0])),
    ];
    for (const [i, damage] of broken.entries()) {
      const file = season();
      damage(file.championship.season);
      expect(readChampionship(file.championship).season, `damage ${i}`).toBeNull();
    }
    expect(readChampionship(season().championship).season).not.toBeNull();
    for (const text of ['{"championship":5}', '{"championship":{"season":[],"best":{"normal":{"place":"1"},"toString":{}}}}', '{}']) {
      expect(new SaveData(memory(text)).championship).toEqual({ season: null, best: {} });
    }
  });

  it('does without a car that has left the game', () => {
    const file = season();
    file.championship.season.cars = { 'bao-phong': 'gone' };
    const c = desk(new SaveData(memory(JSON.stringify(file))));
    expect(c.entry()!.entry.field.every((f) => f.vehicleId === VEHICLES[0].id)).toBe(true);
  });

  it('follows another tab that has driven on, and is not set back by it', () => {
    const store = memory();
    const [one, two] = [new SaveData(store), new SaveData(store)];
    const a = desk(one);
    const b = desk(two);
    a.begin('normal');
    a.submit(finished(a, 1));
    // The other tab only saves its settings.
    two.settings.volume.engine = 0.2;
    two.save();
    expect(desk(new SaveData(store)).season!.races).toHaveLength(1);
    expect(b.season!.races).toHaveLength(1);
    a.accept();
    a.submit(finished(a, 2));
    two.save();
    expect(desk(new SaveData(store)).season!.races).toHaveLength(2);
  });

  it('knows before a finish that another tab has moved on: that race does not count twice, nor for the wrong pass', () => {
    const store = memory();
    const [one, two] = [new SaveData(store), new SaveData(store)];
    const a = desk(one);
    a.begin('normal');
    const b = desk(two);
    two.adopt();
    const slow = finished(b, 5);
    a.submit(finished(a, 1));
    a.accept();
    a.submit(finished(a, 2));
    // What the game does with the race on the road in the other tab.
    two.submit('haivan', 'quick', { time: slow.time, splits: [], vehicleId: 'saola', date: '' });
    b.submit(slow);
    const { season } = desk(new SaveData(store));
    expect(season!.races.map((r) => [r.trackId, r.order.indexOf(PLAYER) + 1])).toEqual([['haivan', 1], ['khaupha', 2]]);
  });

  it('keeps the better season', () => {
    const run = (place: number, points: number, races = 6) => ({ place, points, races, wins: 0, date: 'x' });
    expect(betterSeason(run(1, 60), run(2, 70))).toBe(true);
    expect(betterSeason(run(2, 71), run(2, 70))).toBe(true);
    // 40 points in three races are worth more than 70 in six.
    expect(betterSeason(run(1, 40, 3), run(1, 70))).toBe(true);
    expect(betterSeason(run(1, 70), run(1, 70))).toBe(false);
  });
});

describe('other races', () => {
  it('draw their rivals as before', () => {
    const race = new RaceManager(pathOf(TRACKS[0]), new EventBus(), { ...DEFAULT_SELECTION, trackId: 'haivan', weatherId: 'golden-sunrise', paintId: PAINTS[0].id, opponents: 7 }, DEFAULT_SETTINGS, null);
    expect(new Set(race.entries.map((e) => e.driver)).size).toBe(8);
    expect(race.entries.slice(0, 7).map((e) => e.paintHex)).toEqual(PAINTS.slice(1, 8).map((p) => p.hex));
  });
});
