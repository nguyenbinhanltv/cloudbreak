import { describe, expect, it } from 'vitest';
import type { VehicleTelemetry } from '../../src/core/types';
import { Coat } from '../../src/effects/snow/Coat';
import type { SnowStage } from '../../src/effects/snow/stage';

const driving = (more: Partial<VehicleTelemetry> = {}): VehicleTelemetry =>
  ({ position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: -40 }, speed: 40, slipAngle: 0, latAccel: 0, drifting: false, ...more }) as VehicleTelemetry;

/** A car with its coat, and how many puffs it has thrown. */
function car() {
  let puffs = 0;
  const lies = { value: 0 };
  const coat = new Coat({ puffs: { next: {}, emit: () => void puffs++ }, amount: 1 } as unknown as SnowStage);
  coat.start(lies);
  const drive = (seconds: number, how?: Partial<VehicleTelemetry>): void => {
    for (let t = 0; t < seconds; t += 1 / 60) coat.update(1 / 60, driving(how));
  };
  return { coat, lies, drive, puffs: () => puffs };
}

describe('snow on the car', () => {
  it('settles in steady driving, up to what stays in the wind, and not on a car that stands', () => {
    const { lies, drive, puffs } = car();
    const parked = lies.value;
    drive(20, { speed: 0 });
    expect(lies.value).toBe(parked);
    drive(20);
    expect(lies.value).toBeGreaterThan(parked + 0.2);
    drive(100);
    const most = lies.value;
    drive(10);
    expect([lies.value, puffs()]).toEqual([most, 0]);
    expect(most).toBeLessThan(1);
  });

  it('slides off in a drift, and flies while it does', () => {
    const { lies, drive, puffs } = car();
    drive(100);
    drive(1.2, { drifting: true, slipAngle: 0.5, latAccel: 9 });
    expect(lies.value).toBeLessThan(0.02);
    const flown = puffs();
    expect(flown).toBeGreaterThan(15);
    // A clean car has nothing left to throw.
    drive(3, { drifting: true, slipAngle: 0.5, latAccel: 9 });
    expect(puffs() - flown).toBeLessThan(3);
  });

  it('is thickest on a car that has been dug out, and a blow shakes some of it off', () => {
    const { coat, lies, drive, puffs } = car();
    coat.dugOut();
    expect(lies.value).toBe(1);
    drive(5);
    expect(lies.value).toBe(1);
    coat.knock(driving());
    expect(lies.value).toBeCloseTo(0.65);
    expect(puffs()).toBeGreaterThan(5);
    for (let i = 0; i < 4; i++) coat.knock(driving());
    expect(lies.value).toBe(0);
    // Every other mode: nothing lies on the car.
    coat.start(null);
    coat.update(1, driving());
    expect(lies.value).toBe(0);
  });
});
