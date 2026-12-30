import { beforeAll, describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES, type VehicleSpec } from '../../src/config/VehicleConfig';
import { soakOf } from '../../src/config/WeatherPresets';
import { resolveVehicleCollisions, Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { bench, bestLap, DEG, DT, KMH, launch, NEUTRAL, Recorder, soloLap, HUMANS, testTrack, type BestLap } from '../../tools/sim-kit';

const car = (id: string): VehicleSpec => VEHICLES.find((v) => v.id === id)!;
const [SAOLA, BAOGAM, TRISAO, BOTOT] = ['saola', 'baogam', 'trisao', 'botot'].map(car);
const straight = testTrack({ length: 9000 });
const field = testTrack({ length: 3000, half: 900 });
/** The cars by a measured figure, smallest first. */
const ranking = (of: (v: VehicleSpec) => number): string[] => VEHICLES.map((v) => ({ id: v.id, n: of(v) })).sort((a, b) => a.n - b.n).map((v) => v.id);

/** Seconds from a standstill to a speed in km/h. */
function sprint(spec: VehicleSpec, kmh: number): number {
  const b = bench(straight, { spec });
  return b.run(30, () => ({ throttle: 1 }), () => b.car.physics.speed * KMH < kmh);
}

/** km/h after a long straight. */
function top(spec: VehicleSpec, boost: boolean): number {
  const b = bench(straight, { spec, speed: 55 });
  b.run(boost ? 16 : 40, () => ({ throttle: 1, nitro: boost }), () => {
    if (boost) b.car.setEnergy(100);
  });
  return b.car.physics.speed * KMH;
}

const braking = (spec: VehicleSpec): number => {
  const b = bench(straight, { spec, speed: 200 / KMH });
  b.run(12, () => ({ brake: 1 }), () => b.car.physics.speed > 0.1);
  return b.car.physics.s;
};

/** A two-second drift at 130 km/h. */
function drift(spec: VehicleSpec): { onset: number; angle: number; energy: number } {
  const b = bench(field, { spec, s: 400, speed: 130 / KMH });
  let onset = Infinity;
  let angle = 0;
  b.run(2, () => ({ throttle: 1, steer: -1, drift: true }), (t) => {
    const a = Math.abs(b.car.physics.slip) * DEG;
    if (a >= 10) onset = Math.min(onset, t);
    angle = Math.max(angle, a);
  });
  return { onset, angle, energy: b.car.nitro.energy };
}

describe('the cards in the garage', () => {
  it('tell the truth about top speed and the sprint to 100', () => {
    for (const v of VEHICLES) {
      expect(sprint(v, 100), v.name).toBeGreaterThan(v.zeroToHundred - 0.06);
      expect(sprint(v, 100), v.name).toBeLessThan(v.zeroToHundred + 0.06);
      expect(Math.abs(top(v, false) - v.topSpeedKmh), v.name).toBeLessThan(1.5);
    }
  });

  it('have bars in the order of what is measured', () => {
    const bars = (key: keyof VehicleSpec['stats']): string[] => ranking((v) => v.stats[key]);
    expect(bars('speed')).toEqual(ranking((v) => top(v, false)));
    expect(bars('acceleration')).toEqual(ranking((v) => -sprint(v, 100)));
    // How soon a car turns in and how much grip it has at the speed of a bend.
    expect(bars('handling')).toEqual(ranking((v) => v.tuning.grip.base + v.tuning.grip.downforce / 4 - 12 * v.tuning.steering.responseLow));
    // Half of it is how hard the boost pushes, half how long it lasts for a second of drifting.
    const push = (v: VehicleSpec): number => v.tuning.boost.levels[1].thrust;
    const last = (v: VehicleSpec): number => v.tuning.drift.energy / v.tuning.boost.levels[1].drain;
    expect(bars('boost')).toEqual(ranking((v) => push(v) / push(SAOLA) + last(v) / last(SAOLA)));
  });

  it('come with a name, a sentence in both languages and a model of their own', () => {
    for (const key of ['id', 'name', 'modelPath', 'voice'] as const) expect(new Set(VEHICLES.map((v) => v[key])).size, key).toBe(VEHICLES.length);
    for (const v of VEHICLES) {
      expect(v.tagline.en.length).toBeGreaterThan(20);
      expect(v.tagline.vi.length).toBeGreaterThan(20);
    }
  });
});

describe('every car has a character', () => {
  it('BÁO GẤM turns in first and drifts soonest, widest and for the most energy', () => {
    const all = new Map(VEHICLES.map((v) => [v.id, drift(v)]));
    const mine = all.get('baogam')!;
    for (const v of VEHICLES) {
      if (v === BAOGAM) continue;
      const other = all.get(v.id)!;
      expect(mine.onset, v.name).toBeLessThan(other.onset);
      expect(mine.angle, v.name).toBeGreaterThan(other.angle + 2);
      expect(mine.energy, v.name).toBeGreaterThan(other.energy * 1.25);
    }
    expect(ranking((v) => top(v, false))[0]).toBe('baogam');
  });

  it('TRĨ SAO is the fastest and the calmest, and the slowest off the line', () => {
    expect(ranking((v) => top(v, true))[3]).toBe('trisao');
    expect(top(TRISAO, true)).toBeGreaterThan(275);
    expect(ranking((v) => sprint(v, 100))[3]).toBe('trisao');
    // It makes up for it further on.
    expect(sprint(TRISAO, 200)).toBeLessThan(sprint(SAOLA, 200));
    expect(ranking((v) => drift(v).angle)[0]).toBe('trisao');
  });

  it('BÒ TÓT leaves first, stops last, burns its boost quickest and slides least on a wall', () => {
    expect(ranking((v) => sprint(v, 100))[0]).toBe('botot');
    expect(ranking(braking)[3]).toBe('botot');
    const tank = (spec: VehicleSpec): number => {
      const b = bench(straight, { spec, speed: 60, energy: 100 });
      return b.run(9, () => ({ throttle: 1, nitro: true }), () => b.car.nitro.level > 0);
    };
    for (const v of VEHICLES) if (v !== BOTOT) expect(tank(BOTOT), v.name).toBeLessThan(tank(v) * 0.75);
    const wall = (spec: VehicleSpec): number => {
      const b = bench(testTrack({ length: 3000 }), { spec, s: 300, d: 0, speed: 45 });
      launch(b.car, -35, 45);
      b.run(1.6, () => ({ throttle: 1 }));
      return b.car.physics.speed;
    };
    expect(ranking(wall)[3]).toBe('botot');
  });
});

describe('weight', () => {
  /** One car runs into the back of another that is 15 m/s slower. Returns what each of them gains or loses. */
  function bump(hunter: VehicleSpec, prey: VehicleSpec): { hunter: number; prey: number; momentum: number } {
    const path = new RoadPath(straight);
    const events = new Recorder();
    const cars = [hunter, prey].map((spec, id) => new Vehicle({ id, isPlayer: id === 0, spec, path, events }));
    [[400, 50], [412, 35]].forEach(([s, v], i) => {
      cars[i].reset(s, 0);
      launch(cars[i], 0, v);
    });
    const weight = (): number => cars[0].physics.speed * hunter.mass + cars[1].physics.speed * prey.mass;
    for (let i = 0; i < 2 / DT; i++) {
      for (const c of cars) c.step(DT, NEUTRAL);
      const before = weight();
      const v = cars.map((c) => c.physics.speed);
      resolveVehicleCollisions(cars, events);
      if (events.of('collision').length) return { hunter: cars[0].physics.speed - v[0], prey: cars[1].physics.speed - v[1], momentum: weight() - before };
    }
    throw new Error('they never met');
  }

  it('decides who gives way: the heavy one hardly notices, the light one flies', () => {
    const heavy = bump(BOTOT, BAOGAM);
    const equal = bump(SAOLA, SAOLA);
    const light = bump(BAOGAM, BOTOT);
    expect(-heavy.hunter).toBeLessThan(-equal.hunter * 0.85);
    expect(heavy.prey).toBeGreaterThan(equal.prey * 1.15);
    expect(-light.hunter).toBeGreaterThan(-equal.hunter * 1.15);
    expect(light.prey).toBeLessThan(equal.prey * 0.85);
    for (const { momentum } of [heavy, equal, light]) expect(Math.abs(momentum)).toBeLessThan(0.05);
  });
});

describe('all four win', () => {
  let laps: { id: string; times: BestLap[]; average: number[] }[] = [];
  beforeAll(() => {
    laps = TRACKS.map((def) => {
      const path = new RoadPath(def);
      const average = VEHICLES.map((v) => soloLap(path, v, HUMANS.average));
      return { id: def.id, average, times: VEHICLES.map((v) => bestLap(path, v, { soak: soakOf(def.weather), seeds: 2 })) };
    });
  }, 120_000);

  /** Per car the share in percent by which it is off the mean of all, road by road. */
  const off = (rows: readonly (readonly number[])[]): number[][] =>
    VEHICLES.map((_, k) => rows.map((row) => (row[k] / (row.reduce((a, b) => a + b, 0) / row.length) - 1) * 100));
  const mean = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0) / l.length;

  it('the best laps on all roads lie within one and a half percent on average, on none further than two and a half', () => {
    off(laps.map((l) => l.times.map((t) => t.best))).forEach((car, k) => {
      expect(Math.abs(mean(car)), VEHICLES[k].name).toBeLessThan(0.75);
      for (const [i, one] of car.entries()) expect(Math.abs(one), `${VEHICLES[k].name} on ${laps[i].id}`).toBeLessThan(2.5);
    });
  });

  it('each of them has a road of its own', () => {
    const winners = laps.map(({ times }) => VEHICLES[times.reduce((best, t, i) => (t.best < times[best].best ? i : best), 0)].id);
    expect(new Set(winners).size, winners.join(', ')).toBe(VEHICLES.length);
  });

  it('an ordinary player is served as well by every one of them', () => {
    off(laps.map((l) => l.average)).forEach((car, k) => expect(Math.abs(mean(car)), VEHICLES[k].name).toBeLessThan(1));
  });
});
