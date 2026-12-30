import { describe, expect, it } from 'vitest';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { OvertakeSystem } from '../../src/racing/OvertakeSystem';
import { resolveVehicleCollisions, Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { DT, launch, NEUTRAL, Recorder, testTrack } from '../../tools/sim-kit';

const path = new RoadPath(testTrack());

/** Car 0 comes from 25 m behind car 1 and passes it at a lateral distance. */
function pass(aside: number, mine = 55, theirs = 45, o: { yaw?: number; seconds?: number } = {}) {
  const events = new Recorder();
  const cars = [0, 1].map((id) => new Vehicle({ id, isPlayer: id === 0, spec: VEHICLES[0], path, events }));
  cars[0].reset(200, aside, mine);
  cars[1].reset(225, 0);
  launch(cars[1], o.yaw ?? 0, theirs);
  const system = new OvertakeSystem(events);
  for (let t = 0; t < (o.seconds ?? 5); t += DT) {
    events.time = t;
    cars[0].step(DT, { ...NEUTRAL, throttle: 0.75 });
    cars[1].step(DT, { ...NEUTRAL, throttle: 0.4, brake: theirs === 0 ? 1 : 0 });
    resolveVehicleCollisions(cars, events);
    system.update(DT, cars);
  }
  return { energy: cars[0].nitro.energy, rewards: events.of('reward').map((e) => e.data) };
}

describe('passing', () => {
  it('pays once, and more for less room', () => {
    const close = pass(2.3);
    const wide = pass(5.5);
    expect(close.rewards.filter((r) => r.kind === 'overtake')).toHaveLength(1);
    expect(close.rewards.every((r) => r.vehicle === 0)).toBe(true);
    expect(close.rewards.find((r) => r.kind === 'overtake')?.value).toBeCloseTo(2.3 - 1.94, 1);
    expect(close.energy).toBeGreaterThan(wide.energy + 5);
    expect(wide.energy).toBeGreaterThan(3);
  });

  it('calls it a near miss when it was fast and close', () => {
    expect(pass(2.4, 65, 45).rewards.map((r) => r.kind)).toContain('nearMiss');
    expect(pass(4, 65, 45).rewards.map((r) => r.kind)).not.toContain('nearMiss');
  });

  it('pays nothing for leaning on the other car, passing a parked one or one that comes towards you', () => {
    expect(pass(1.2, 60, 40).rewards.filter((r) => r.kind === 'overtake')).toHaveLength(0);
    expect(pass(3, 45, 0).rewards.filter((r) => r.kind === 'overtake')).toHaveLength(0);
    expect(pass(4, 40, 25, { yaw: 180, seconds: 1.5 }).rewards.filter((r) => r.kind === 'overtake')).toHaveLength(0);
  });
});
