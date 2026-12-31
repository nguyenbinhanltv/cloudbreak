import { afterEach, describe, expect, it } from 'vitest';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { DriverInput, GameEventMap, GameMode, RawInput } from '../../src/core/types';
import { FEATURE_FLAGS, readFlags, type FeatureFlag } from '../../src/features/flags';
import { RaceRules } from '../../src/features/RaceRules';
import { RaceManager } from '../../src/racing/RaceManager';
import { HaiVan } from '../../src/tracks/HaiVan';
import { resolveVehicleCollisions, Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { NEUTRAL, Recorder, testTrack } from '../../tools/sim-kit';

const usual = { ...FEATURE_FLAGS };
const only = (...on: FeatureFlag[]): void => {
  for (const flag of Object.keys(usual) as FeatureFlag[]) FEATURE_FLAGS[flag] = on.includes(flag);
};
afterEach(() => void Object.assign(FEATURE_FLAGS, usual));

const straight = new RoadPath(testTrack({ length: 9000 }));

/** Cars on a straight road, the first one at the back. */
function field(cars: readonly { s: number; d?: number; speed?: number; energy?: number }[]) {
  const events = new Recorder();
  const list = cars.map(({ s, d = 0, speed = 55, energy = 0 }, id) => {
    const car = new Vehicle({ id, isPlayer: id === 0, spec: VEHICLES[0], path: straight, events });
    car.reset(s, d, speed);
    car.setEnergy(energy);
    return car;
  });
  const rules = RaceRules.of(events, list.length)!;
  const run = (seconds: number, drive: (car: Vehicle, t: number) => Partial<DriverInput>, dt = 1 / 120, solid = list): void => {
    for (let t = 0; t < seconds - dt / 2; t += dt) {
      events.time += dt;
      for (const car of list) car.step(dt, { ...NEUTRAL, ...drive(car, t) });
      resolveVehicleCollisions(solid, events);
      rules.update(dt, list, solid);
    }
  };
  return { cars: list, events, rules, run };
}
const flat = (): Partial<DriverInput> => ({ throttle: 1 });
/** Lets the wake work without anybody getting closer or further away. */
const pinned = (cars: readonly Vehicle[], gap: number, d = 0) => (car: Vehicle): Partial<DriverInput> => {
  if (car === cars[0]) {
    const s = cars[1].physics.s - gap;
    const { speed } = car.physics;
    car.reset(s, d, Math.max(speed, 50));
  }
  return { throttle: 0.8 };
};

describe('the switches', () => {
  it('can be set in the address, and only with 0 and 1', () => {
    const flags = { ...usual };
    readFlags(new URLSearchParams('f01=0&f02=no&debug'), flags);
    expect(flags).toEqual({ ...usual, F01_SLIPSTREAM: false });
    readFlags(new URLSearchParams('f01=1'), flags);
    expect(flags).toEqual(usual);
  });

  const start = (mode: GameMode, opponents = 3): RaceManager =>
    new RaceManager(new RoadPath(HaiVan), new EventBus(), { ...DEFAULT_SELECTION, mode, trackId: 'haivan', opponents }, DEFAULT_SETTINGS, null);

  it('bring the rules to races against others only', () => {
    expect(start('quick').rules).not.toBeNull();
    for (const mode of ['timeTrial', 'drift', 'snow', 'free'] as const) {
      const race = start(mode);
      expect(race.rules, mode).toBeNull();
      expect(race.snapshot.condition, mode).toBeNull();
    }
    expect(start('quick', 0).rules).toBeNull();
    only();
    expect(start('quick').rules).toBeNull();
  });

  it('leave the driving alone when they are off', () => {
    only('F01_SLIPSTREAM');
    const wake = start('quick').rules!;
    expect([wake.tyres, wake.damage]).toEqual([null, null]);
    only('F02_TYRES_DAMAGE');
    expect(start('quick').rules!.slipstream).toBeNull();
  });

  it('a rule that fails is dropped, and the race goes on as if there were none', () => {
    const { cars, rules, run } = field([{ s: 0 }, { s: 12 }]);
    run(1, flat);
    expect(cars[0].physics.wind).toBeLessThan(0);
    const { error } = console;
    let told = 0;
    console.error = () => void told++;
    rules.tyres!.update = () => { throw new Error('broken'); };
    run(1, flat);
    console.error = error;
    expect(told).toBe(1);
    for (const { physics } of cars) expect([physics.wind, physics.worn, physics.pull]).toEqual([0, 0, 0]);
  });
});

describe('the slipstream', () => {
  const pull = (gap: number, d: number): number => {
    only('F01_SLIPSTREAM');
    const { cars, rules, run } = field([{ s: 0, d }, { s: gap }]);
    run(2, pinned(cars, gap, d));
    return rules.slipstream!.depth[0];
  };

  it('is there right behind a car, fades with the distance, and is not beside it', () => {
    expect(pull(11, 0)).toBeGreaterThan(0.9);
    expect(pull(6, 0)).toBeGreaterThan(0.9);
    const further = [14, 18, 22, 26, 29].map((gap) => pull(gap, 0));
    for (let i = 1; i < further.length; i++) expect(further[i]).toBeLessThan(further[i - 1]);
    expect(pull(34, 0)).toBe(0);
    expect(pull(11, 1.6)).toBeLessThan(0.65);
    expect(pull(11, 2.6)).toBe(0);
  });

  it('makes whoever is behind quicker, and nobody else', () => {
    const top = (on: boolean): number[] => {
      only(...(on ? ['F01_SLIPSTREAM' as const] : []), 'F02_TYRES_DAMAGE');
      const { cars, run } = field([{ s: 0, speed: 62 }, { s: 26, speed: 62 }]);
      run(8, flat);
      return cars.map((car) => car.physics.s);
    };
    const [with0, with1] = top(true);
    const [without0, without1] = top(false);
    expect(with1).toBeCloseTo(without1, 6);
    expect(with0 - without0).toBeGreaterThan(1.5);
    expect(with0 - without0).toBeLessThan(12);
  });

  it('fills the boost up to a limit, and says so once at the end', () => {
    only('F01_SLIPSTREAM');
    const { cars, events, rules, run } = field([{ s: 0 }, { s: 11 }]);
    run(1, pinned(cars, 11));
    const early = cars[0].nitro.energy;
    expect(early).toBeGreaterThan(2);
    expect(early).toBeLessThan(5);
    run(9, pinned(cars, 11));
    expect(cars[0].nitro.energy).toBeCloseTo(14, 1);
    expect(cars[1].nitro.energy).toBe(0);
    expect(events.of('reward')).toHaveLength(0);
    run(3, pinned(cars, 60));
    const told = events.of('reward').map((e) => e.data as GameEventMap['reward']);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ vehicle: 0, kind: 'slipstream' });
    expect(told[0].energy).toBeCloseTo(14, 1);
    expect(rules.slipstream!.depth[0]).toBeLessThan(0.01);
  });

  it('is the same at any length of a step', () => {
    only('F01_SLIPSTREAM');
    const gain = (dt: number): number => {
      const { cars, run } = field([{ s: 0 }, { s: 16 }]);
      run(2, pinned(cars, 16), dt);
      return cars[0].nitro.energy;
    };
    expect(gain(1 / 60) / gain(1 / 120)).toBeCloseTo(1, 1);
  });

  it('is not there behind a car that others pass through, nor for one', () => {
    only('F01_SLIPSTREAM');
    const { cars, rules, run } = field([{ s: 0 }, { s: 11 }]);
    run(1.5, pinned(cars, 11), 1 / 120, [cars[0]]);
    expect(rules.slipstream!.depth[0]).toBe(0);
    run(1.5, pinned(cars, 11), 1 / 120, [cars[1]]);
    expect(rules.slipstream!.depth[0]).toBe(0);
  });
});

describe('the tyres', () => {
  /** A car that only its wheels and pedals count for: `slip` on the rear axle. */
  const work = (seconds: number, slip: number, brake = 0, rules = field([{ s: 0 }, { s: 300 }])) => {
    only('F02_TYRES_DAMAGE');
    const { physics } = rules.cars[0];
    for (let t = 0; t < seconds; t += 1 / 120) {
      physics.wheelSlip.set([0, 0, slip, slip]);
      physics.brake = brake;
      rules.rules.update(1 / 120, rules.cars, rules.cars);
    }
    return rules;
  };

  it('stand one drift, and lose a little grip when it never ends', () => {
    const f = work(1.8, 0.9);
    expect(f.rules.tyres!.heat[2]).toBeGreaterThan(0.25);
    // Hardly anything: only the wear.
    expect(f.cars[0].physics.worn).toBeLessThan(0.002);
    work(10, 1, 0, f);
    expect(f.rules.tyres!.heat[2]).toBe(1);
    expect(f.rules.tyres!.heat[0]).toBe(0);
    expect(f.cars[0].physics.worn).toBeGreaterThan(0.03);
    expect(f.cars[0].physics.worn).toBeLessThan(0.06);
    const { wear } = f.rules.tyres!;
    const before = wear[2];
    work(9, 0, 0, f);
    expect(f.rules.tyres!.heat[2]).toBeLessThan(0.25);
    expect(wear[2]).toBe(before);
  });

  it('never cost more than a tenth of the grip, whatever somebody does', () => {
    const f = work(400, 1, 1);
    expect(f.cars[0].physics.worn).toBeLessThan(0.12);
    for (const v of [...f.rules.tyres!.heat, ...f.rules.tyres!.wear]) expect(v >= 0 && v <= 1).toBe(true);
  });

  it('are the business of each car alone', () => {
    const f = work(5, 1);
    expect(f.cars[1].physics.worn).toBe(0);
  });
});

describe('the damage', () => {
  const crash = (impact: number, nx = -1, steps = 1) => {
    only('F02_TYRES_DAMAGE');
    const f = field([{ s: 0 }, { s: 300 }]);
    const { physics } = f.cars[0];
    // The road runs to the north: to the right is +x, and a wall on that side pushes to -x.
    for (let i = 0; i < steps; i++) {
      Object.assign(physics, { struck: impact, impactNx: nx, impactNz: 0 });
      f.rules.update(1 / 120, f.cars, f.cars);
    }
    physics.struck = 0;
    return f;
  };

  it('needs a hard hit', () => {
    expect(crash(7).rules.damage!.amount[0]).toBe(0);
    const some = crash(20).rules.damage!.amount[0];
    expect(some).toBeGreaterThan(0.15);
    expect(crash(35).rules.damage!.amount[0]).toBeGreaterThan(some);
    expect(crash(500).rules.damage!.amount[0]).toBe(1);
  });

  it('counts a hit that lasts several steps once', () => {
    expect(crash(20, -1, 12).rules.damage!.amount[0]).toBeLessThan(crash(20).rules.damage!.amount[0] * 1.35);
  });

  it('costs a little top speed, stays after a reset, and pulls to the side that was hit for a while', () => {
    const f = crash(40);
    const { physics } = f.cars[0];
    expect(physics.pull).toBeGreaterThan(0.01);
    expect(physics.pull).toBeLessThanOrEqual(0.03);
    expect(crash(40, 1).cars[0].physics.pull).toBeCloseTo(-physics.pull, 9);
    const { wind } = physics;
    expect(wind).toBeGreaterThan(0.03);
    expect(wind).toBeLessThanOrEqual(0.08);
    f.cars[0].reset(50, 0, 6);
    expect(physics.wind).toBe(0);
    f.rules.update(1 / 120, f.cars, f.cars);
    expect(physics.wind).toBeCloseTo(wind, 9);
    for (let t = 0; t < 30; t += 1 / 120) f.rules.update(1 / 120, f.cars, f.cars);
    expect(physics.pull).toBe(0);
    expect(physics.wind).toBeCloseTo(wind, 9);
  });

  it('is the same for a car that leans on another one while it hits the wall', () => {
    const hit = (company: boolean): number => {
      const f = field([{ s: 0, d: 0, speed: 60 }, company ? { s: 0, d: -2.05, speed: 60 } : { s: 400 }]);
      const { physics } = f.cars[0];
      // At 25 degrees into the wall on the right, the other one door to door.
      f.run(1.2, (car) => ({ throttle: 1, steer: car === f.cars[0] || company ? 1 : 0 }));
      return Math.max(f.rules.damage!.amount[0], physics.pull);
    };
    expect(hit(false)).toBeGreaterThan(0);
    expect(hit(true)).toBeGreaterThan(0.6 * hit(false));
  });

  it('knows where the body touches the wall', () => {
    for (const side of [1, -1]) {
      const { cars, run } = field([{ s: 0, speed: 40 }, { s: 400 }]);
      const [car] = cars;
      run(4, () => ({ throttle: 0.6, steer: 0.3 * side }));
      expect(car.physics.scraping).toBeGreaterThan(0);
      expect(Math.sign(car.physics.rubRight)).toBe(side);
      expect(Math.abs(car.physics.rubRight)).toBeCloseTo(car.physics.halfWidth, 1);
      expect(Math.abs(car.physics.rubAhead)).toBeLessThan(3);
    }
  });
});

describe('a whole race', () => {
  it('ends the same whether it is watched or played out unseen, and starts fresh the next time', () => {
    const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
    const race = new RaceManager(new RoadPath(HaiVan), new EventBus(), { ...DEFAULT_SELECTION, trackId: 'haivan', opponents: 7, draw: 2 }, DEFAULT_SETTINGS, null);
    race.autoDrive = true;
    race.startCountdown();
    for (let i = 0; i < 60 * 120; i++) race.fixed(1 / 120, idle);
    race.frame(1);
    const c = race.snapshot.condition!;
    expect(c.wear).toBeGreaterThan(0);
    for (const v of [c.tow, c.wear, c.damage, ...c.heat]) expect(v >= 0 && v <= 1).toBe(true);
    race.settle();
    for (const e of race.entries) {
      expect(e.finishTime).not.toBeNull();
      expect(Number.isFinite(e.vehicle.physics.speed)).toBe(true);
    }
    const next = new RaceManager(new RoadPath(HaiVan), new EventBus(), { ...DEFAULT_SELECTION, trackId: 'haivan', opponents: 7, draw: 2 }, DEFAULT_SETTINGS, null);
    next.frame(1);
    expect(next.snapshot.condition).toEqual({ tow: 0, heat: new Float32Array(4), wear: 0, damage: 0 });
  });
});
