import { describe, expect, it } from 'vitest';
import { extraHeight, extraReach } from '../../src/camera/ChaseCamera';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { RaceConfig, RawInput } from '../../src/core/types';
import { carFor, mixField } from '../../src/racing/field';
import { PERSONALITIES } from '../../src/racing/OpponentAI';
import { RaceManager } from '../../src/racing/RaceManager';
import { HaiVan } from '../../src/tracks/HaiVan';
import { NgoanMuc } from '../../src/tracks/NgoanMuc';
import { RoadPath } from '../../src/world/RoadPath';
import { HeadlessRace, HUMANS } from '../../tools/sim-kit';

const path = new RoadPath(HaiVan);
const REST: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
const race = (config: Partial<RaceConfig>): RaceManager => new RaceManager(path, new EventBus(), { ...DEFAULT_SELECTION, ...config }, DEFAULT_SETTINGS, null);

describe('a mixed field', () => {
  it('puts every driver into a car that suits him, always the same one', () => {
    const cars = PERSONALITIES.map((p) => carFor(p.id).id);
    expect(new Set(cars).size).toBe(Math.min(VEHICLES.length, PERSONALITIES.length));
    expect(PERSONALITIES.map((p) => carFor(p.id).id)).toEqual(cars);
    expect(carFor('bao-phong').id).toBe('botot');
    expect(carFor('dieu-linh').id).toBe('baogam');
    expect(carFor('hai-dang').id).toBe('trisao');
    expect(carFor('nobody').id).toBe(VEHICLES[0].id);
  });

  it('shows as many different cars as it can, whatever the player drives', () => {
    for (const mine of VEHICLES) {
      for (const shift of [0, 1, 2, 3, 4, 5, 6]) {
        const drivers = PERSONALITIES.map((_, i) => PERSONALITIES[(i + shift) % PERSONALITIES.length]);
        const order = mixField(drivers, mine);
        expect([...order].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...drivers].sort((a, b) => a.id.localeCompare(b.id)));
        const kinds = Math.min(VEHICLES.length, PERSONALITIES.length + 1);
        const first = order.slice(0, kinds - 1).map((d) => carFor(d.id, mine));
        expect(new Set([mine, ...first]).size).toBe(kinds);
      }
    }
  });

  it('stands on the grid like that', () => {
    for (const { id } of VEHICLES) {
      const three = race({ vehicleId: id, opponents: 3 });
      expect(three.player.spec.id).toBe(id);
      expect(new Set(three.entries.map((e) => e.vehicle.spec.id)).size).toBe(4);
      const seven = race({ vehicleId: id, opponents: 7 });
      expect(new Set(seven.entries.map((e) => e.name)).size).toBe(8);
      for (const e of seven.entries) if (e.ai) expect(e.vehicle.spec.id).toBe(carFor(e.driver, three.player.spec).id);
    }
  });

  it('races cleanly: everybody arrives, nobody stands about, few touch', () => {
    let touches = 0;
    for (const seed of [0, 1, 2]) {
      const run = new HeadlessRace({ difficulty: 'hard', drivers: [0, 1, 2, 3, 4, 5, 6], seed, cars: PERSONALITIES.map((p) => carFor(p.id)), path }).run(200);
      for (const e of run.entries) {
        expect(Number.isFinite(e.time), e.name).toBe(true);
        expect(e.still, e.name).toBeLessThan(1);
      }
      touches += run.events.of('collision').filter((c) => c.data.kind === 'vehicle' && c.data.impact > 3).length;
    }
    expect(touches).toBeLessThan(6);
  });

  it('gets round the hairpins side by side without being pushed into the walls', () => {
    const road = new RoadPath(NgoanMuc);
    let walls = 0;
    for (const seed of [0, 1]) {
      const drivers = PERSONALITIES.map((_, i) => (i * 3 + seed) % PERSONALITIES.length);
      const run = new HeadlessRace({ difficulty: 'expert', drivers, seed, cars: drivers.map((i) => carFor(PERSONALITIES[i].id)), path: road }).run(200);
      walls += run.events.of('collision').filter((c) => c.data.kind === 'barrier').length;
    }
    expect(walls).toBeLessThan(4);
  });

  it('is beaten by a good player from the back of the grid in every car, but not every time', () => {
    let wins = 0;
    let races = 0;
    for (const humanCar of VEHICLES) {
      const places = [[0, 3, 5], [1, 2, 4], [6, 1, 3]].flatMap((drivers) => [0, 1].map((seed) => {
        const run = new HeadlessRace({
          difficulty: 'normal', drivers, seed, cars: drivers.map((i) => carFor(PERSONALITIES[i].id)), human: HUMANS.good, humanCar, path,
        }).run(200);
        const mine = run.entries.find((e) => e.car.spec === humanCar && e.name === 'Bàn phím')!.time;
        return run.entries.filter((e) => e.time < mine).length + 1;
      }));
      expect(Math.min(...places), `${humanCar.name}: ${places.join(' ')}`).toBe(1);
      expect(Math.max(...places), `${humanCar.name}: ${places.join(' ')}`).toBeLessThan(4);
      wins += places.filter((p) => p === 1).length;
      races += places.length;
    }
    expect(wins).toBeGreaterThan(races / 2);
    expect(wins).toBeLessThan(races);
  });

  const names = (config: Partial<RaceConfig>, road = path): string => {
    const { entries } = new RaceManager(road, new EventBus(), { ...DEFAULT_SELECTION, trackId: road.def.id, ...config }, DEFAULT_SETTINGS, null);
    return entries.map((e) => e.name).join(', ');
  };

  it('is another one on every road and with every draw, and the same one when the race is driven again', () => {
    const roads = TRACKS.map((def) => new RoadPath(def));
    for (const opponents of [1, 3, 7]) {
      expect(new Set(roads.map((road) => names({ opponents }, road))).size).toBeGreaterThan(2);
      expect(new Set([1, 2, 3, 4, 5, 6].map((draw) => names({ opponents, draw }))).size).toBeGreaterThan(2);
      expect(names({ opponents, draw: 4 })).toBe(names({ opponents, draw: 4 }));
    }
    // Three rivals sit in the three cars the player does not drive: over some races everybody who drives one of those has come.
    const met = new Set(Array.from({ length: 30 }, (_, draw) => names({ opponents: 3, draw })).flatMap((field) => field.split(', ')));
    const others = PERSONALITIES.filter((p) => carFor(p.id).id !== DEFAULT_SELECTION.vehicleId);
    for (const { name } of others) expect(met, name).toContain(name);
  });

  it('is the same at every level, and quicker from level to level', () => {
    for (const id of ['oquyho', 'ngoanmuc']) {
      const road = new RoadPath(TRACKS.find((t) => t.id === id)!);
      for (const [vehicleId, opponents] of [['baogam', 3], ['saola', 1]] as const) {
        const fields = (['easy', 'normal', 'hard', 'expert'] as const).map((difficulty) => {
          const r = new RaceManager(road, new EventBus(), { ...DEFAULT_SELECTION, trackId: id, vehicleId, opponents, difficulty }, DEFAULT_SETTINGS, null);
          r.startCountdown();
          const rivals = r.entries.filter((e) => e.ai);
          while (r.time < 200 && rivals.every((e) => e.finishTime === null)) r.fixed(1 / 120, REST);
          return { who: rivals.map((e) => e.name).join(', '), best: Math.min(...rivals.map((e) => e.finishTime ?? Infinity)) };
        });
        expect(new Set(fields.map((f) => f.who)).size).toBe(1);
        for (let i = 1; i < fields.length; i++) expect(fields[i].best, `${id}, ${vehicleId}: ${fields.map((f) => f.best.toFixed(1)).join(' ')}`).toBeLessThan(fields[i - 1].best - 0.5);
      }
    }
  });

  it('gets the times it would have driven when the end of the race is not shown', () => {
    // The end is worked out in steps twice as long, so a car that has to fight for its place may come in a little sooner
    // or later: over 24 fields most were off by some hundredths of a second, and the worst car by 1.7 s of 95.
    const off = [0, 5, 7].flatMap((draw) => {
      const times = [true, false].map((shown) => {
        const r = race({ difficulty: 'easy', opponents: 7, draw });
        r.startCountdown();
        while (r.time < 70) r.fixed(1 / 120, REST);
        if (shown) while (r.time < 200 && r.entries.some((e) => e.ai && e.finishTime === null)) r.fixed(1 / 120, REST);
        else r.settle();
        return r.entries.filter((e) => e.ai).map((e) => e.finishTime ?? Infinity);
      });
      return times[0].map((t, i) => Math.abs(times[1][i] - t));
    }).sort((x, y) => x - y);
    expect(off[off.length >> 1]).toBeLessThan(0.3);
    expect(off.at(-1)).toBeLessThan(3);
  });

  it('leaves somebody to catch on easy: a slow one or two behind a quick one', () => {
    for (const draw of [0, 1]) {
      const r = race({ difficulty: 'easy', opponents: 3, draw });
      r.startCountdown();
      const rivals = r.entries.filter((e) => e.ai);
      while (r.time < 200 && rivals.some((e) => e.finishTime === null)) r.fixed(1 / 120, REST);
      const times = rivals.map((e) => e.finishTime ?? Infinity);
      expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(6);
      expect(Math.max(...times) - Math.min(...times)).toBeLessThan(25);
    }
  });
});

describe('the display', () => {
  it('lights the boost lamps when this very car can light its boost', () => {
    for (const { id, tuning: { boost: { need } } } of VEHICLES) {
      const r = race({ vehicleId: id, opponents: 0 });
      need.forEach((energy, i) => {
        r.player.setEnergy(energy - 0.5);
        r.fixed(1 / 120, REST);
        r.frame(1);
        expect(r.snapshot.boostReady, `${id} below ${energy}`).toBe(i);
        r.player.setEnergy(energy + 0.5);
        r.fixed(1 / 120, REST);
        r.frame(1);
        expect(r.snapshot.boostReady, `${id} above ${energy}`).toBe(i + 1);
      });
    }
  });
});

describe('the camera', () => {
  it('stands where it always stood behind the SAO LA, and shows the other cars about as large', () => {
    const [saola, ...others] = VEHICLES;
    expect(extraReach(saola.dims)).toBe(0);
    expect(extraHeight(saola.dims)).toBe(0);
    for (const { dims, name } of others) {
      expect(Math.abs(extraReach(dims)), name).toBeLessThan(0.8);
      expect(Math.abs(extraHeight(dims)), name).toBeLessThan(0.25);
    }
  });
});
