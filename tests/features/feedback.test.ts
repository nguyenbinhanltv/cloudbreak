import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pathOf, TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { RawInput, VehicleTelemetry } from '../../src/core/types';
import type { EffectsFrame } from '../../src/effects/EffectsSystem';
import { BackfireFlames } from '../../src/features/feedback/BackfireFlames';
import { CarFeel, shakeOf } from '../../src/features/feedback/CarFeel';
import { RoadFeel } from '../../src/features/feedback/RoadFeel';
import type { Place } from '../../src/features/SessionFeatures';
import { RaceManager } from '../../src/racing/RaceManager';
import { restingTelemetry } from '../../src/vehicle/restingTelemetry';

const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
const [SAOLA] = VEHICLES;
const moving = (part: Partial<VehicleTelemetry> = {}): VehicleTelemetry => Object.assign(restingTelemetry(SAOLA), { id: 0, speed: 40, forwardSpeed: 40 }, part);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('what the hands feel', () => {
  const out = { strong: 0, weak: 0 };

  it('is nothing on a clean road, and never more than the motors can do', () => {
    expect(shakeOf(moving(), out)).toEqual({ strong: 0, weak: 0 });
    const all = moving({ scraping: 1, surface: 'shoulder', boostLevel: 3, speed: 90 });
    for (const w of all.wheels) w.slip = 5;
    const { strong, weak } = shakeOf(all, out);
    expect(strong).toBeGreaterThan(0.2);
    expect(weak).toBeGreaterThan(0.3);
    expect(Math.max(strong, weak)).toBeLessThanOrEqual(1);
  });

  it('is a verge at speed, a sliding wheel, a barrier', () => {
    expect(shakeOf(moving({ surface: 'shoulder', speed: 45 }), out).weak).toBeCloseTo(0.25);
    expect(shakeOf(moving({ surface: 'shoulder', speed: 0 }), out).weak).toBe(0);
    const sliding = moving();
    sliding.wheels[2].slip = 1;
    expect(shakeOf(sliding, out).weak).toBeCloseTo(0.35);
    sliding.wheels[2].contact = false;
    expect(shakeOf(sliding, out).weak).toBe(0);
    expect(shakeOf(moving({ scraping: 1 }), out).strong).toBeGreaterThan(0.2);
  });
});

describe('the gamepad', () => {
  it('feels the gears and the boost of its own car', () => {
    const strike = vi.fn();
    const feel = new CarFeel({ strike });
    feel.onEvent('gear', { vehicle: 3, gear: 3, up: true }, 0);
    feel.onEvent('gear', { vehicle: 0, gear: 2, up: false }, 0);
    feel.onEvent('snow:task', { task: {} } as never, 0);
    expect(strike).not.toHaveBeenCalled();
    feel.onEvent('gear', { vehicle: 0, gear: 3, up: true }, 0);
    feel.onEvent('boost:start', { vehicle: 0, level: 1 } as never, 0);
    expect(strike).toHaveBeenCalledTimes(2);
  });

  it('feels the road only while there is a race on it', () => {
    const feel = new CarFeel({ strike: vi.fn() });
    const race = { phase: 'racing', player: { telemetry: moving({ scraping: 1 }) } };
    expect(feel.of(race).strong).toBeGreaterThan(0.2);
    race.phase = 'countdown';
    expect(feel.of(race)).toEqual({ strong: 0, weak: 0 });
  });
});

describe('the exhausts', () => {
  const place = () => {
    const flames = { add: vi.fn() };
    const glints = { glow: vi.fn() };
    return { flames, glints, place: { effects: { shared: { flames, glints } } } as unknown as Place };
  };
  const frame = (cars: VehicleTelemetry[]): EffectsFrame => ({
    camera: new PerspectiveCamera(), vehicles: cars, exhausts: new Map(cars.map((c) => [c.id, [new Vector3(1, 0, 0), new Vector3(-1, 0, 0)] as const])),
  }) as unknown as EffectsFrame;

  it('spit two flames after a gear change, when the ignition is back, and then no more', () => {
    const { flames, glints, place: p } = place();
    const fire = new BackfireFlames(p);
    fire.start();
    const f = frame([moving({ throttle: 1, rpm: 0.9 })]);
    fire.onEvent('gear', { vehicle: 0, gear: 3, up: true });
    let first = -1;
    for (let i = 0; i < 60; i++) {
      const before = flames.add.mock.calls.length;
      fire.light(1 / 120, f);
      if (first < 0 && flames.add.mock.calls.length > before) first = i;
      expect(flames.add.mock.calls.length - before).toBeLessThanOrEqual(2);
    }
    expect(first / 120).toBeGreaterThan(0.05);
    expect(first / 120).toBeLessThan(0.08);
    expect(flames.add.mock.calls.length).toBeGreaterThanOrEqual(12);
    expect(flames.add.mock.calls.length).toBeLessThanOrEqual(18);
    expect(glints.glow.mock.calls.length).toBe(flames.add.mock.calls.length);
    for (const [, , length, radius, brightness] of flames.add.mock.calls) {
      expect(length).toBeLessThan(0.55);
      expect(radius).toBeLessThan(0.08);
      expect(brightness).toBeLessThan(1.6);
    }
  });

  it('stay dark for a lower gear, without gas, under boost and far away', () => {
    const count = (car: VehicleTelemetry, up = true): number => {
      const { flames, place: p } = place();
      const fire = new BackfireFlames(p);
      fire.start();
      fire.onEvent('gear', { vehicle: 0, gear: 3, up });
      for (let i = 0; i < 60; i++) fire.light(1 / 120, frame([car]));
      return flames.add.mock.calls.length;
    };
    expect(count(moving({ throttle: 1, rpm: 0.9 }))).toBeGreaterThan(0);
    expect(count(moving({ throttle: 1, rpm: 0.9 }), false)).toBe(0);
    expect(count(moving({ throttle: 0.2, rpm: 0.9 }))).toBe(0);
    expect(count(moving({ throttle: 1, rpm: 0.9, boostLevel: 2 }))).toBe(0);
    const far = moving({ throttle: 1, rpm: 0.9 });
    far.position.set(100, 0, 0);
    expect(count(far)).toBe(0);
  });

  it('pop while the revs fall, but not for ever, and never more than eight at once', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0001);
    const { flames, place: p } = place();
    const fire = new BackfireFlames(p);
    fire.start();
    const f = frame(Array.from({ length: 8 }, (_, id) => moving({ id, throttle: 0, rpm: 0.9 })));
    for (let i = 0; i < 60; i++) {
      flames.add.mockClear();
      fire.light(1 / 60, f);
      expect(flames.add.mock.calls.length).toBeLessThanOrEqual(16);
    }
    for (let i = 0; i < 30; i++) fire.light(1 / 60, f);
    flames.add.mockClear();
    for (let i = 0; i < 60; i++) fire.light(1 / 60, f);
    expect(flames.add).not.toHaveBeenCalled();
  });
});

describe('the view', () => {
  it('feels edges in the road now and then, and nothing from cameras that stand beside it', () => {
    const jolts: Record<string, number> = {};
    for (const id of ['vinhhy', 'mapileng']) {
      const race = new RaceManager(pathOf(TRACKS.find((t) => t.id === id)!), new EventBus(), { ...DEFAULT_SELECTION, trackId: id, mode: 'timeTrial', opponents: 0 }, DEFAULT_SETTINGS, null);
      const chase = { hit: vi.fn(), rumble: vi.fn() };
      const feel = new RoadFeel({ chase } as unknown as Place);
      feel.start();
      race.autoDrive = true;
      race.startCountdown();
      while (race.time < 50) {
        race.fixed(1 / 120, idle);
        race.fixed(1 / 120, idle);
        race.frame(1);
        feel.update(1 / 60, race, false);
      }
      jolts[id] = chase.hit.mock.calls.length;
      for (const [strength] of chase.hit.mock.calls) expect(strength).toBeLessThanOrEqual(6);
      chase.hit.mockClear();
      for (let i = 0; i < 600; i++) {
        race.fixed(1 / 120, idle);
        race.frame(1);
        feel.update(1 / 60, race, true);
      }
      expect(chase.hit).not.toHaveBeenCalled();
    }
    for (const n of Object.values(jolts)) {
      expect(n).toBeGreaterThan(3);
      expect(n).toBeLessThan(40);
    }
  });
});
