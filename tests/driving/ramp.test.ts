import { describe, expect, it } from 'vitest';
import { VEHICLES, type VehicleSpec } from '../../src/config/VehicleConfig';
import { HaiVan } from '../../src/tracks/HaiVan';
import { bench, launch, overshoot, testTrack } from '../../tools/sim-kit';

const [ramp] = HaiVan.ramps;
const middle = (ramp.dMin + ramp.dMax) / 2;

/** One run over (or past) the ramp of the pass. */
function jump(speed: number, d: number, angle = 0) {
  const { car, path, events, run } = bench(HaiVan, { s: ramp.from - 26, d, speed }, 0.15);
  launch(car, angle, speed);
  const p = car.physics;
  let out = -Infinity;
  let below = 0;
  let turning = 0;
  let nose = 0;
  run(speed < 16 ? 7 : 4.5, () => ({ throttle: speed > 20 ? 0.3 : 0.5 }), () => {
    out = Math.max(out, overshoot(path, car));
    below = Math.min(below, ...p.wheelGap);
    turning = Math.max(turning, Math.abs(p.slopeFRate), Math.abs(p.slopeRRate));
    nose = Math.max(nose, Math.abs(p.slopeF));
  });
  return { p, out, below, turning, nose, flights: events.of('jump').length, lands: events.of('land').map((e) => e.data), hits: events.of('collision').map((e) => e.data.impact), events };
}

describe('the ramp of the pass', () => {
  it.each([15, 20, 30, 45, 60, 78])('lands safely at %i m/s from every line', (speed) => {
    for (const d of [ramp.dMin + 0.4, middle - 1, middle, middle + 1, ramp.dMax - 0.4]) {
      const { p, out, below, turning, nose, flights, lands, hits } = jump(speed, d);
      expect(flights).toBe(1);
      expect(lands).toHaveLength(1);
      expect(lands[0].clean).toBe(true);
      expect(lands[0].airTime).toBeGreaterThan(0.6);
      expect(hits).toHaveLength(0);
      expect(out).toBeLessThan(0);
      // Never through the road, never head over heels, and pointing along the road again.
      expect(below).toBeGreaterThan(-0.01);
      expect(turning).toBeLessThan(3.6);
      expect(nose).toBeLessThan(0.45);
      expect(Math.abs(p.slip)).toBeLessThan(0.1);
      expect(p.wheelsDown).toBe(4);
      expect(p.speed).toBeGreaterThan(Math.min(speed, 14) * 0.8);
    }
  });

  it('flies further the faster it is taken, and pays for a clean landing', () => {
    const all = [15, 30, 60].map((v) => jump(v, middle));
    const far = all.map((j) => j.lands[0].distance);
    expect(far[1]).toBeGreaterThan(far[0] * 1.5);
    expect(far[2]).toBeGreaterThan(far[1] * 1.8);
    for (const j of all) expect(j.events.of('reward').map((e) => e.data.kind)).toContain('landing');
  });

  it('stays inside the barriers when it is taken at an angle or at its very edge', () => {
    for (const speed of [15, 45, 78]) {
      for (const [d, angle] of [[middle, 3], [middle, -3], [ramp.dMin - 0.5, 0], [ramp.dMax + 0.5, 0], [ramp.dMin - 1.2, -2], [ramp.dMax + 1.6, 0]] as const) {
        const { p, out, below } = jump(speed, d, angle);
        expect(out).toBeLessThan(0.02);
        expect(below).toBeGreaterThan(-0.02);
        expect(p.speed).toBeGreaterThan(5);
      }
    }
  });

  it('throws nobody much higher than it throws those who take it from the front', () => {
    /** Highest point above the road, metres. */
    const height = (spec: VehicleSpec, speed: number, s: number, d: number, angle: number): number => {
      const { car, path, run } = bench(HaiVan, { spec, s, d, speed });
      launch(car, angle, speed);
      let high = 0;
      run(4, () => ({ throttle: 1 }), () => {
        high = Math.max(high, car.physics.y - path.surfaceY(car.physics.s, car.physics.d));
      });
      return high;
    };
    for (const spec of [VEHICLES[0], VEHICLES[2]]) for (const speed of [45, 60, 73]) {
      const straight = height(spec, speed, ramp.from - 26, middle, 0);
      let highest = 0;
      // Drifting to the right onto its left flank, everywhere along its length.
      for (let s = ramp.from - 40; s < ramp.to - 2; s += 3) for (const angle of [-2, -4, -6]) highest = Math.max(highest, height(spec, speed, s, ramp.dMin - 2.6, angle));
      expect(highest, `${spec.name} at ${speed} m/s; straight ${straight.toFixed(1)} m`).toBeLessThan(1.25 * straight);
      expect(highest).toBeGreaterThan(0.8 * straight);
    }
  });

  it('is a wall from behind and from the side', () => {
    const { car, run } = bench(HaiVan, { s: ramp.to + 14, d: middle });
    launch(car, 180, 12);
    run(2.5, () => ({ throttle: 0.4 }));
    expect(car.physics.s).toBeGreaterThan(ramp.to);
    const side = bench(HaiVan, { s: ramp.to - 6, d: ramp.dMin - 3.2, speed: 0 });
    launch(side.car, -75, 14);
    side.run(0.5, () => ({}));
    expect(side.car.physics.d).toBeLessThan(ramp.dMin);
    expect(side.events.of('collision').length).toBeGreaterThan(0);
  });
});

describe('a crest', () => {
  const crest = testTrack({ grade: [[0, 0.09], [600, 0.09], [612, -0.09], [2000, -0.09]] });

  it('launches a fast car and holds a slow one', () => {
    const over = (speed: number) => {
      const { car, events, run } = bench(crest, { s: 480, speed });
      run(4.5, () => ({ throttle: 0.6 }));
      expect(car.physics.wheelsDown).toBe(4);
      return events.of('land');
    };
    expect(over(20)).toHaveLength(0);
    const [land] = over(65);
    expect(land.data.airTime).toBeGreaterThan(0.4);
    expect(land.data.clean).toBe(true);
  });
});
