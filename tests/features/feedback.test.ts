import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pathOf, TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { RawInput, VehicleTelemetry } from '../../src/core/types';
import type { EffectsFrame } from '../../src/effects/EffectsSystem';
import { BackfireFlames } from '../../src/features/feedback/BackfireFlames';
import { GamepadRumble, shakeOf } from '../../src/features/feedback/GamepadRumble';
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
  const setup = () => {
    const sent: { strongMagnitude: number; weakMagnitude: number }[] = [];
    const reset = vi.fn(async () => 'complete');
    const pad = { vibrationActuator: { playEffect: vi.fn(async (_: string, m: { strongMagnitude: number; weakMagnitude: number }) => (sent.push({ ...m }), 'complete')), reset } };
    return { sent, reset, rumble: new GamepadRumble(() => pad as never) };
  };

  it('gets at most sixteen messages a second, and none for a quiet drive', () => {
    const { sent, reset, rumble } = setup();
    const car = moving();
    for (let i = 0; i < 60; i++) rumble.update(1 / 60, car);
    expect(sent.length).toBe(0);
    car.scraping = 1;
    for (let i = 0; i < 60; i++) rumble.update(1 / 60, car);
    expect(sent.length).toBeGreaterThan(10);
    expect(sent.length).toBeLessThanOrEqual(17);
    car.scraping = 0;
    for (let i = 0; i < 60; i++) rumble.update(1 / 60, car);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('feels a blow of its own car at once and only for a moment', () => {
    const { sent, rumble } = setup();
    const car = moving();
    rumble.update(1 / 60, car);
    rumble.onEvent('collision', { vehicle: 3, other: null, kind: 'barrier', impact: 20, point: new Vector3(), normal: new Vector3() }, 0);
    rumble.update(1 / 60, car);
    expect(sent.length).toBe(0);
    rumble.onEvent('collision', { vehicle: 0, other: null, kind: 'barrier', impact: 20, point: new Vector3(), normal: new Vector3() }, 0);
    // A gear change in the same moment does not take its place.
    rumble.onEvent('gear', { vehicle: 0, gear: 3, up: true }, 0);
    rumble.update(1 / 60, car);
    expect(sent[0]).toMatchObject({ strongMagnitude: 1 });
    for (let i = 0; i < 60; i++) rumble.update(1 / 60, car);
    expect(sent.length).toBeLessThan(8);
  });

  it('feels rocks and the avalanche in the snow', () => {
    const { sent, rumble } = setup();
    rumble.onEvent('snow:pile', { vehicle: 0, kind: 'rock' } as never, 0);
    rumble.update(1 / 60, moving());
    expect(sent[0]).toMatchObject({ strongMagnitude: 1 });
    rumble.update(1 / 60, null);
    rumble.onEvent('snow:avalanche', { phase: 'close' } as never, 0);
    for (let i = 0; i < 10; i++) rumble.update(1 / 60, moving());
    expect(sent.length).toBe(1);
    rumble.onEvent('snow:avalanche', { phase: 'buried' } as never, 0);
    rumble.update(1 / 60, moving());
    expect(sent.length).toBe(2);
  });

  it('does not give a blow from before a pause once more', () => {
    const { sent, rumble } = setup();
    const car = moving();
    rumble.onEvent('land', { vehicle: 0, impact: 8, airTime: 1 } as never, 0);
    rumble.update(1 / 60, car);
    expect(sent.length).toBe(1);
    rumble.update(1 / 60, null);
    for (let i = 0; i < 10; i++) rumble.update(1 / 60, car);
    expect(sent.length).toBe(1);
  });

  it('rests while nobody drives, when it is switched off, and without a pad', () => {
    const { sent, reset, rumble } = setup();
    const car = moving({ scraping: 1 });
    rumble.update(1 / 60, car);
    expect(sent.length).toBe(1);
    rumble.update(1 / 60, null);
    rumble.update(1 / 60, null);
    expect(reset).toHaveBeenCalledTimes(1);
    rumble.on = false;
    for (let i = 0; i < 30; i++) rumble.update(1 / 60, car);
    expect(sent.length).toBe(1);
    for (const pad of [null, {}, { vibrationActuator: null }, { vibrationActuator: { playEffect: () => Promise.reject(new Error('no')) } }, { vibrationActuator: { playEffect: () => { throw new Error('no'); } } }]) {
      const other = new GamepadRumble(() => pad as never);
      for (let i = 0; i < 30; i++) other.update(1 / 60, car);
      other.stop();
    }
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
