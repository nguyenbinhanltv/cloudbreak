import { describe, expect, it } from 'vitest';
import { createRandom } from '../../src/world/road/noise';
import { bench, circleTrack, DEG, keepSpeed, KMH, testTrack } from '../../tools/sim-kit';

/** A long straight, and a field wide enough to turn circles on. */
const straight = testTrack({ length: 9000 });
const field = testTrack({ length: 3000, half: 900 });
const slope = (grade: number) => testTrack({ length: 9000, grade: [[0, grade], [9000, grade]] });

/** Mean cornering force in g and its ripple at full lock and constant speed. */
function corner(kmh: number, drift: boolean, wet = 0): { g: number; ripple: number; slip: number } {
  const { car, run } = bench(field, { s: 400, speed: kmh / KMH }, wet);
  const seen: number[] = [];
  let slip = 0;
  run(3.2, () => ({ throttle: 0.6, steer: -1, drift }), (t) => {
    keepSpeed(car, kmh / KMH);
    if (t < 1.7) return;
    seen.push((car.physics.turnRate * car.physics.speed) / 9.81);
    slip = car.physics.slip * DEG;
  });
  const g = seen.reduce((a, b) => a + b, 0) / seen.length;
  return { g, ripple: Math.max(...seen) - Math.min(...seen), slip };
}

describe('on a straight', () => {
  it('reaches 100 km/h in about 4.5 s, pulls less and less, and tops out at 235 km/h', () => {
    const { car, run } = bench(straight);
    const at: number[] = [];
    const pull: number[] = [];
    run(60, () => ({ throttle: 1 }), (t) => {
      const v = car.physics.speed * KMH;
      if (v >= 50 * (at.length + 1)) {
        at.push(t);
        pull.push(50 / (t - (at[at.length - 2] ?? 0)));
      }
    });
    expect(at[1]).toBeGreaterThan(4.2);
    expect(at[1]).toBeLessThan(4.8);
    for (let i = 1; i < pull.length; i++) expect(pull[i]).toBeLessThan(pull[i - 1]);
    expect(car.physics.speed * KMH).toBeCloseTo(235, 0);
  });

  it('shifts up through seven gears with a short dip, and down again under braking', () => {
    const { car, events, run } = bench(straight);
    const { gearbox } = car.physics;
    run(35, () => ({ throttle: 1 }), () => expect(gearbox.rpm).toBeLessThanOrEqual(1));
    expect(events.of('gear').map((e) => e.data.gear)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(gearbox.rpm).toBeGreaterThan(0.6);
    run(5, () => ({ brake: 1 }), () => car.physics.speed > 1);
    expect(events.of('gear').filter((e) => !e.data.up).map((e) => e.data.gear)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it('brakes hard and straight', () => {
    const { car, run } = bench(straight, { speed: 100 / KMH, d: 3 });
    const time = run(5, () => ({ brake: 1 }), () => car.physics.speed > 0.1);
    expect(time).toBeLessThan(1.9);
    expect(car.physics.s).toBeLessThan(26);
    expect(car.physics.d).toBeCloseTo(3, 6);
  });

  it('is never pulled towards the middle of the road', () => {
    const { car, run } = bench(straight, { d: 4 });
    run(20, () => ({ throttle: 1 }));
    expect(car.physics.d).toBeCloseTo(4, 6);
    expect(car.physics.roadAngle).toBeCloseTo(0, 9);
  });

  it('feels hills', () => {
    const top = [-0.08, 0, 0.08].map((grade) => {
      const { car, run } = bench(slope(grade), { speed: 60 });
      run(25, () => ({ throttle: 1 }));
      return car.physics.speed * KMH;
    });
    expect(top[0]).toBeGreaterThan(top[1] + 6);
    expect(top[2]).toBeLessThan(top[1] - 8);
  });

  it('waits on the grid, also on a hill, and reverses once it has been driven', () => {
    const { car, run } = bench(slope(0.08), { s: 200 });
    run(4, () => ({ brake: 1, throttle: 1 }));
    run(4, () => ({ brake: 1 }));
    run(4, () => ({}));
    expect(car.physics.s).toBeCloseTo(200, 3);
    run(1, () => ({ throttle: 1 }));
    run(4, () => ({ brake: 1 }));
    expect(car.physics.forwardSpeed).toBeLessThan(-6);
    run(6, () => ({ brake: 1 }));
    expect(car.physics.forwardSpeed).toBeGreaterThan(-12);
  });
});

describe('in a bend', () => {
  it('corners harder with downforce, in circles that grow with the speed, without weaving', () => {
    const all = [60, 100, 160, 230].map((kmh) => ({ kmh, ...corner(kmh, false) }));
    for (const { g, ripple, slip } of all) {
      expect(ripple).toBeLessThan(0.01);
      expect(Math.abs(slip)).toBeLessThan(4);
      expect(g).toBeGreaterThan(1.55);
      expect(g).toBeLessThan(2.45);
    }
    const radius = all.map(({ kmh, g }) => (kmh / KMH) ** 2 / (g * 9.81));
    expect(radius[0]).toBeLessThan(20);
    expect(radius[3]).toBeGreaterThan(150);
  });

  it('loses a little grip on a wet road', () => {
    const [dry, damp, wet] = [0, 0.5, 1].map((w) => corner(140, false, w).g);
    expect(damp).toBeLessThan(dry);
    expect(wet).toBeLessThan(damp);
    expect(wet).toBeGreaterThan(dry * 0.85);
  });

  it('leans, squats and dives', () => {
    const lean = (steer: number): number => {
      const { car, run } = bench(field, { s: 400, speed: 40 });
      run(1.5, () => ({ throttle: 0.6, steer }));
      return car.suspension.roll * DEG;
    };
    // To the right the right side rises.
    expect(lean(1)).toBeGreaterThan(2);
    expect(lean(-1)).toBeLessThan(-2);
    const { car, run } = bench(straight);
    run(0.6, () => ({ throttle: 1 }));
    expect(car.suspension.pitch * DEG).toBeGreaterThan(0.8);
    expect(car.suspension.travel[2]).toBeGreaterThan(0.01);
    run(2, () => ({ throttle: 1 }));
    run(0.5, () => ({ brake: 1 }));
    expect(car.suspension.pitch * DEG).toBeLessThan(-1.5);
    expect(car.suspension.travel[0]).toBeGreaterThan(0.03);
  });
});

describe('a drift', () => {
  it.each([100, 130, 160, 200, 230])('holds 10 to 28 degrees at %i km/h, whatever the wheel does', (kmh) => {
    for (const side of [-1, 1]) {
      const { car, run } = bench(field, { s: 400, speed: kmh / KMH });
      const angle: number[] = [];
      for (const steer of [1, 0.5, 0, 1]) {
        run(1.2, () => ({ throttle: 1, steer: side * steer, drift: true }), (t) => {
          keepSpeed(car, kmh / KMH);
          // The nose points into the bend: to the left for a slide round a left-hand bend.
          if (t > 0.9) angle.push(-side * car.physics.slip * DEG);
        });
      }
      expect(Math.min(...angle)).toBeGreaterThan(10);
      expect(Math.max(...angle)).toBeLessThan(28);
    }
  });

  it('turns tighter than plain steering and keeps its speed', () => {
    for (const kmh of [100, 160, 220]) expect(corner(kmh, true).g).toBeGreaterThan(corner(kmh, false).g * 1.2);
    const { car, run } = bench(field, { s: 400, speed: 130 / KMH });
    run(2, () => ({ throttle: 1, steer: -1, drift: true }));
    expect(car.physics.speed * KMH).toBeGreaterThan(130);
  });

  it('starts above 70 km/h with the wheel turned, and never slower or straight ahead', () => {
    const slides = (kmh: number, steer: number): boolean => {
      const { events, run } = bench(field, { s: 400, speed: kmh / KMH });
      run(0.4, () => ({ throttle: 0.3, steer, drift: true }));
      return events.of('drift:start').length > 0;
    };
    expect(slides(64, 1)).toBe(false);
    expect(slides(75, 1)).toBe(true);
    expect(slides(75, 0)).toBe(false);
  });

  it('lets go gradually and answers the counter-steer', () => {
    const { car, run } = bench(field, { s: 400, speed: 45 });
    let ten = 0;
    let fastest = 0;
    let last = 0;
    run(1.2, () => ({ throttle: 1, steer: -1, drift: true }), (t) => {
      const angle = car.physics.slip * DEG;
      if (!ten && angle > 10) ten = t;
      fastest = Math.max(fastest, (angle - last) * 120);
      last = angle;
    });
    expect(ten).toBeGreaterThan(0.2);
    expect(ten).toBeLessThan(0.55);
    expect(fastest).toBeLessThan(75);
    const wide = car.physics.slip;
    run(0.35, () => ({ throttle: 1, steer: 0.8, drift: true }));
    expect(car.physics.slip).toBeLessThan(wide * 0.75);
    expect(car.drift.active).toBe(true);
  });

  it.each([90, 130, 180, 230])('settles within 0.7 s after %i km/h without snapping, and can boost at once', (kmh) => {
    const { car, events, run } = bench(field, { s: 400, speed: kmh / KMH });
    const p = car.physics;
    run(1.5, () => ({ throttle: 0.7, steer: -1, drift: true }));
    let back = 0;
    let under = 0;
    let rate = 0;
    const course = p.yaw - p.slip;
    const energy = car.nitro.energy;
    expect(energy).toBeGreaterThan(10);
    run(1, () => ({ throttle: 1 }), (t) => {
      if (!back && Math.abs(p.slip) * DEG < 4.5) back = t;
      under = Math.min(under, p.slip * DEG);
      rate = Math.max(rate, Math.abs(p.yawRate));
    });
    expect(back).toBeGreaterThan(0.15);
    expect(back).toBeLessThan(0.7);
    expect(under).toBeGreaterThan(-3);
    expect(rate).toBeLessThan(1.6);
    // The path straightens out instead of turning on for long.
    expect((p.yaw - p.slip - course) * DEG).toBeLessThan(20);
    const [end] = events.of('drift:end');
    expect(end.data.maxAngle).toBeGreaterThan(10);
    expect(end.data.duration).toBeCloseTo(1.5, 1);
    car.setEnergy(30);
    run(0.1, () => ({ throttle: 1, nitro: true }));
    expect(car.nitro.level).toBe(1);
  });

  it('pays more for a wider angle, more speed and more length', () => {
    const earn = (kmh: number, steer: number, seconds: number): number => {
      const { car, run } = bench(field, { s: 400, speed: kmh / KMH });
      run(seconds, () => ({ throttle: 1, steer, drift: true }), () => keepSpeed(car, kmh / KMH));
      return car.nitro.energy / seconds;
    };
    expect(earn(130, -1, 2)).toBeGreaterThan(earn(130, -0.3, 2));
    expect(earn(180, -1, 2)).toBeGreaterThan(earn(100, -1, 2));
    expect(earn(130, -1, 4)).toBeGreaterThan(earn(130, -1, 2));
  });

  it('cannot be made to spin by any sequence of the controls', () => {
    const random = createRandom(7);
    const { car, run } = bench(testTrack({ length: 60000, half: 20000 }), { s: 30000, speed: 40, energy: 100 });
    const p = car.physics;
    const input = { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false };
    let next = 0;
    let slip = 0;
    let rate = 0;
    run(240, () => input, (t) => {
      if (t > next) {
        next = t + 0.04 + random() * 0.9;
        input.steer = Math.round(random() * 2 - 1) || random() * 2 - 1;
        input.brake = random() < 0.12 ? random() : 0;
        input.throttle = random() < 0.8 ? 1 : 0;
        input.drift = random() < 0.65;
        input.nitro = random() < 0.3;
        if (car.nitro.energy < 20) car.setEnergy(100);
      }
      if (p.speed < 8) return;
      slip = Math.max(slip, Math.abs(p.slip) * DEG);
      rate = Math.max(rate, Math.abs(p.yawRate));
    });
    expect(slip).toBeLessThan(32);
    expect(rate).toBeLessThan(2.8);
  });
});

describe('the boost', () => {
  const burn = (energy: number, speed = 60) => {
    const b = bench(straight, { speed, energy });
    const levels: number[] = [];
    let top = 0;
    const lasted = b.run(9, () => ({ throttle: 1, nitro: true }), (t) => {
      if (b.car.nitro.level > levels.length) levels.push(t);
      top = Math.max(top, b.car.physics.speed);
      return b.car.nitro.level > 0;
    });
    return { ...b, levels, lasted, top };
  };

  it('climbs to level 2 after 0.9 s and 3 after 2 s with a full tank, and lasts about four seconds', () => {
    const { levels, lasted, top, events, car } = burn(100);
    expect(levels[1]).toBeCloseTo(0.9, 1);
    expect(levels[2]).toBeCloseTo(2, 1);
    expect(lasted).toBeGreaterThan(3.5);
    expect(lasted).toBeLessThan(4.5);
    expect(top * KMH).toBeGreaterThan(266);
    expect(top * KMH).toBeLessThan(270.5);
    expect(car.nitro.energy).toBe(0);
    expect(events.log.map((e) => e.name).filter((n) => n.startsWith('boost'))).toEqual(['boost:start', 'boost:level', 'boost:level', 'boost:end']);
  });

  it('goes as far as the energy at lighting allows', () => {
    expect(burn(8).levels).toHaveLength(0);
    expect(burn(20).levels).toHaveLength(1);
    expect(burn(60).levels).toHaveLength(2);
    expect(burn(96).levels).toHaveLength(3);
  });

  it('stops when the button is released and keeps what is left', () => {
    const { car, run } = bench(straight, { speed: 50, energy: 80 });
    run(0.6, () => ({ throttle: 1, nitro: true }));
    const left = car.nitro.energy;
    expect(left).toBeGreaterThan(60);
    run(1, () => ({ throttle: 1 }));
    expect(car.nitro.level).toBe(0);
    expect(car.nitro.energy).toBe(left);
  });

  it('returns to the plain top speed afterwards', () => {
    const { car, run } = burn(100, 65);
    run(12, () => ({ throttle: 1 }));
    expect(car.physics.speed * KMH).toBeLessThan(241);
  });
});

describe('the picture between two steps', () => {
  it('lies half way at alpha 0.5, also after many turns', () => {
    const { car, run } = bench(circleTrack(60), { s: 100, speed: 24 });
    const t = car.telemetry;
    run(20, () => ({ throttle: 0.4, steer: -0.7 }), () => {
      car.interpolate(0);
      const [x, s, spin] = [t.position.x, t.s, t.wheels[0].spin];
      car.interpolate(1);
      const [x1, s1, spin1] = [t.position.x, t.s, t.wheels[0].spin];
      expect(Math.abs(x1 - x)).toBeLessThan(0.4);
      car.interpolate(0.5);
      expect(t.position.x).toBeCloseTo((x + x1) / 2, 9);
      expect(t.s).toBeCloseTo((s + s1) / 2, 9);
      expect(t.wheels[0].spin).toBeCloseTo((spin + spin1) / 2, 9);
    });
  });

  it('does not blend across a respawn', () => {
    const { car, run } = bench(straight, { speed: 50 });
    run(2, () => ({ throttle: 1 }));
    car.reset(40, 2, 11);
    car.interpolate(0);
    expect(car.telemetry.s).toBeCloseTo(40, 6);
    expect(car.telemetry.d).toBeCloseTo(2, 6);
  });
});
