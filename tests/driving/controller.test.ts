import { describe, expect, it } from 'vitest';
import type { RawInput, Settings } from '../../src/core/types';
import { VehicleController } from '../../src/vehicle/VehicleController';
import { bench, DT, KMH, launch, testTrack } from '../../tools/sim-kit';

const controls = (o: Partial<Settings['controls']> = {}): Settings['controls'] => ({ autoAccelerate: false, steerAssist: 0, touchOpacity: 1, touch: null, ...o });
const raw = (o: Partial<RawInput> = {}): RawInput => ({ throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false, ...o });

function driver(kmh: number, set = controls(), start: { d?: number; half?: number } = {}) {
  const b = bench(testTrack({ length: 4000, half: start.half ?? 400 }), { s: 300, d: start.d ?? 0, speed: kmh / KMH });
  const hands = new VehicleController(b.car, b.path);
  /** Seconds until `done`, or the whole time. */
  const drive = (seconds: number, input: RawInput, done?: (steer: number) => boolean): number => {
    for (let t = 0; t < seconds; t += DT) {
      const out = hands.update(DT, input, set);
      b.car.step(DT, out);
      if (done?.(out.steer)) return t + DT;
    }
    return seconds;
  };
  return { ...b, hands, drive };
}

describe('keys', () => {
  it('turn the wheel quickly at 60 km/h and calmly at 250, and let it back faster', () => {
    const times = [60, 150, 250].map((kmh) => {
      const { drive } = driver(kmh);
      const there = drive(1, raw({ steer: 1, throttle: 1 }), (s) => s > 0.99);
      const back = drive(1, raw({ throttle: 1 }), (s) => s === 0);
      return { there, back };
    });
    expect(times[0].there).toBeLessThan(0.16);
    expect(times[1].there).toBeGreaterThan(times[0].there);
    expect(times[2].there).toBeGreaterThan(0.32);
    expect(times[2].there).toBeLessThan(0.45);
    for (const { there, back } of times) expect(back).toBeLessThan(there * 0.65);
  });

  it('move the car aside by a hand at speed with a tap, by a lane when they are held', () => {
    const aside = (kmh: number, tap: number): number => {
      const { car, drive } = driver(kmh);
      drive(tap, raw({ steer: 1, throttle: 0.6 }));
      drive(1 - tap, raw({ throttle: 0.6 }));
      return car.physics.d;
    };
    expect(aside(60, 0.06)).toBeGreaterThan(aside(200, 0.06));
    expect(aside(200, 0.06)).toBeGreaterThan(0.08);
    expect(aside(250, 0.06)).toBeLessThan(0.3);
    expect(aside(150, 0.4)).toBeGreaterThan(2.5);
  });

  it('go through the middle without waiting when the direction changes', () => {
    const { drive } = driver(200);
    drive(0.5, raw({ steer: 1, throttle: 1 }));
    expect(drive(1, raw({ steer: -1, throttle: 1 }), (s) => s < -0.99)).toBeLessThan(0.5);
  });
});

it('passes sticks through as they are', () => {
  const { hands } = driver(200);
  for (const steer of [0.13, -0.8, 1, 0]) expect(hands.update(DT, raw({ steer, analogSteer: true }), controls()).steer).toBeCloseTo(steer, 9);
});

it('drives off by itself with auto-accelerate, and brakes when told to', () => {
  const { car, drive } = driver(0, controls({ autoAccelerate: true }));
  drive(3, raw());
  const fast = car.physics.speed;
  expect(fast).toBeGreaterThan(18);
  drive(0.8, raw({ brake: 1 }));
  expect(car.physics.throttle).toBe(0);
  expect(car.physics.speed).toBeLessThan(fast - 8);
});

describe('steering assist', () => {
  /** Speed of the hit when the car drifts towards the right barrier with nobody steering. */
  const hit = (steerAssist: number, degrees: number, steer = 0): number => {
    const { car, events, drive } = driver(160, controls({ steerAssist }), { d: 2, half: 7 });
    launch(car, -degrees, 160 / KMH);
    drive(3, raw({ throttle: 0.7, steer }));
    return Math.max(0, ...events.of('collision').map((e) => e.data.impact));
  };

  it('softens a drift into the wall, more so the stronger it is set', () => {
    expect(hit(1, 4)).toBeLessThan(0.8);
    expect(hit(1, 6)).toBeLessThan(hit(0.35, 6));
    expect(hit(0.35, 6)).toBeLessThan(hit(0, 6));
  });

  it('never takes over: whoever steers into the wall gets there', () => {
    expect(hit(1, 6, 1)).toBeGreaterThan(1.5);
  });

  it('has no opinion away from the edge', () => {
    for (const d of [-4, 0, 4]) {
      const { car, hands } = driver(200, controls(), { d, half: 7 });
      launch(car, 0, 200 / KMH);
      expect(hands.update(DT, raw({ throttle: 1 }), controls({ steerAssist: 1 })).steer).toBe(0);
    }
  });
});
