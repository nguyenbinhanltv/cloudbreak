import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import type { DriverInput } from '../../src/core/types';
import { resolveVehicleCollisions, Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { bench, circleTrack, DEG, DT, KMH, launch, NEUTRAL, overshoot, Recorder, testTrack } from '../../tools/sim-kit';

/** Body corners may be this far inside a barrier, metres. */
const SKIN = 0.02;

describe('a barrier', () => {
  it('holds the car at every speed and angle, and lets it go again', () => {
    for (const def of [testTrack(), circleTrack(120, 'L'), circleTrack(120, 'R')]) {
      for (const speed of [15, 45, 78]) {
        for (const angle of [3, 10, 20, 35, 60, 90, 130]) {
          for (const side of [-1, 1]) {
            const { car, path, run } = bench(def, { s: 300, d: 2 * side, speed });
            launch(car, -side * angle, speed);
            let worst = -Infinity;
            run(5, (t) => ({ throttle: 1, steer: t > 1 ? -side * 0.4 : 0 }), () => {
              worst = Math.max(worst, overshoot(path, car));
            });
            expect(worst).toBeLessThan(SKIN);
            expect(car.physics.speed).toBeGreaterThan(3);
          }
        }
      }
    }
  });

  it('costs little when it is grazed and a lot when it is hit square', () => {
    const kept = [5, 10, 20, 35, 60, 90].map((angle) => {
      const { car, run } = bench(testTrack(), { s: 300, d: 3, speed: 45 });
      launch(car, -angle, 45);
      // Long enough for the slowest of them to arrive, without the engine making up for the loss.
      run(1.2, () => ({ throttle: 0.35 }));
      return car.physics.speed / 45;
    });
    expect(kept[0]).toBeGreaterThan(0.93);
    expect(kept[1]).toBeGreaterThan(0.75);
    for (let i = 1; i < kept.length; i++) expect(kept[i]).toBeLessThan(kept[i - 1] + 0.01);
    expect(kept[4]).toBeLessThan(0.5);
    expect(kept[5]).toBeLessThan(0.15);
  });

  it('does not hold on to a car that steers away, and does not shake one that leans on it', () => {
    const { car, run } = bench(testTrack(), { s: 300, d: 5, speed: 45 });
    launch(car, -6, 45);
    const rates: number[] = [];
    run(3, () => ({ throttle: 1, steer: 0.5 }), (t) => {
      if (t > 1.5) rates.push(car.physics.yawRate);
    });
    expect(Math.max(...rates) - Math.min(...rates)).toBeLessThan(0.25);
    expect(car.physics.speed).toBeGreaterThan(38);
    run(1, () => ({ throttle: 1, steer: -0.6 }));
    expect(car.physics.d).toBeLessThan(5.5);
    expect(car.physics.scraping).toBe(0);
  });

  it('lets a car out of the corner between a ramp and a wall with the throttle alone', () => {
    const road = TRACKS.find((t) => t.ramps.length)!;
    const ramp = road.ramps[0];
    for (const spec of VEHICLES) for (const s of [ramp.from - 4, ramp.to + 5]) for (const d of [5, 7.5]) for (let angle = -180; angle < 180; angle += 20) {
      const { car, run } = bench(road, { spec, s, d, speed: 8 });
      launch(car, angle, 8);
      let away = Infinity;
      run(6, () => ({ throttle: 1 }), (t) => {
        if (t > 0.5 && car.physics.speed > 7) away = Math.min(away, t);
      });
      expect(away, `${spec.name}, s ${s}, d ${d}, ${angle} degrees`).toBeLessThan(6);
    }
  });

  it('pays nothing for the hop of a car that ran into it', () => {
    let hops = 0;
    for (const road of TRACKS) for (const spec of VEHICLES) for (const steer of [-1, -0.35, 0.35, 1]) for (const speed of [14, 25, 40]) {
      for (let s = 60; s < road.length - 300; s += 920) {
        const { events, run } = bench(road, { spec, s, speed });
        run(5, () => ({ throttle: 1, steer }));
        const hits = events.of('collision').map((e) => e.time);
        const after = (time: number): boolean => hits.some((t) => time > t && time - t < 0.8);
        hops += events.of('land').filter((e) => after(e.time)).length;
        const paid = events.of('reward').filter((e) => e.data.kind === 'landing' && after(e.time));
        expect(paid, `${road.id}, ${spec.id}, s ${s}, ${speed} m/s, steering ${steer}`).toHaveLength(0);
      }
    }
    expect(hops).toBeGreaterThan(10);
  });

  it('does not send a car up into the air when it is hit on the way uphill', () => {
    const road = TRACKS.find((t) => t.id === 'oquyho')!;
    for (const spec of VEHICLES) for (const s of [434, 682, 1054, 2976]) for (const side of [-1, 1]) {
      const { car, path, run } = bench(road, { spec, s, d: 0, speed: 72 });
      launch(car, -side * 50, 72);
      let high = 0;
      run(2, () => ({ throttle: 1 }), () => {
        high = Math.max(high, car.physics.y - path.surfaceY(car.physics.s, car.physics.d));
      });
      expect(high, `${spec.name} at s ${s}`).toBeLessThan(1);
    }
  });

  it('lets a car that stands nose to the wall drive off with the throttle alone', () => {
    for (const side of [-1, 1]) {
      for (const yaw of [60, 90, 120]) {
        for (const steer of [-1, 0, 1]) {
          const { car, run } = bench(testTrack(), { s: 300, d: side * 4 });
          launch(car, -side * yaw, 0);
          expect(run(4, () => ({ throttle: 1, steer }), () => car.physics.speed < 8)).toBeLessThan(3.9);
        }
      }
    }
  });

  it('reports a hit once, with a point on the wall and a normal towards the road', () => {
    const { car, events, path, run } = bench(testTrack(), { s: 300, d: 4, speed: 45 });
    launch(car, -15, 45);
    run(0.6, () => ({ throttle: 1 }));
    const [hit, ...more] = events.of('collision');
    expect(more).toHaveLength(0);
    expect(hit.data).toMatchObject({ vehicle: 0, other: null, kind: 'barrier' });
    expect(hit.data.impact).toBeGreaterThan(8);
    expect(path.project(hit.data.point.x, hit.data.point.z, 320, { s: 0, d: 0 }).d).toBeCloseTo(7 + path.def.shoulder, 1);
    expect(hit.data.normal.x).toBeCloseTo(-1, 2);
  });
});

describe('the ends of the road', () => {
  it.each([15, 50, 78])('stop a car that arrives at %i m/s with the foot down', (speed) => {
    const { car, path, run } = bench(testTrack({ length: 1200 }), { s: 1200, speed, energy: 100 });
    let nose = 0;
    run(25, () => ({ throttle: 1, nitro: true }), () => {
      nose = Math.max(nose, car.physics.s + car.physics.halfLength);
    });
    expect(nose).toBeLessThan(path.sMax);
    expect(car.physics.speed).toBeLessThan(1);
  });

  it('stop a car that reverses into the other one', () => {
    const { car, path, run } = bench(testTrack());
    run(1, () => ({ throttle: 1 }));
    run(30, () => ({ brake: 1 }));
    expect(car.physics.s - car.physics.halfLength).toBeGreaterThan(path.sMin);
  });
});

describe('two cars', () => {
  interface Side { s: number; d: number; v: number; yaw?: number; input?: Partial<DriverInput> }
  const path = new RoadPath(testTrack());

  function meet(first: Side, second: Side, seconds = 2.5, each?: (cars: Vehicle[]) => void) {
    const events = new Recorder();
    const cars = [first, second].map((o, id) => {
      const car = new Vehicle({ id, isPlayer: id === 1, spec: VEHICLES[0], path, events });
      car.reset(o.s, o.d);
      launch(car, o.yaw ?? 0, o.v);
      return car;
    });
    let gain = 0;
    let out = -Infinity;
    let rate = 0;
    const energy = (): number => cars.reduce((sum, c) => sum + c.physics.speed ** 2 + 4 * c.physics.yawRate ** 2, 0);
    for (let t = 0; t < seconds; t += DT) {
      events.time = t;
      cars[0].step(DT, { ...NEUTRAL, throttle: 0.4, ...first.input });
      cars[1].step(DT, { ...NEUTRAL, throttle: 0.4, ...second.input });
      const before = energy();
      resolveVehicleCollisions(cars, events);
      gain = Math.max(gain, energy() - before);
      for (const c of cars) {
        out = Math.max(out, overshoot(path, c));
        rate = Math.max(rate, Math.abs(c.physics.yawRate));
      }
      each?.(cars);
    }
    // A hit may turn spin into speed, but not make either out of nothing.
    expect(gain).toBeLessThan(0.5);
    expect(out).toBeLessThan(SKIN);
    return { a: cars[0].physics, b: cars[1].physics, hits: events.of('collision').map((e) => e.data), rate };
  }

  /** Air between two cars, measured along the axes of both: negative = inside each other. */
  function air(cars: { physics: Vehicle['physics'] }[]): number {
    const [p, q] = cars.map((c) => c.physics);
    let gap = -Infinity;
    for (const yaw of [p.yaw, q.yaw]) {
      for (const [x, z] of [[-Math.sin(yaw), -Math.cos(yaw)], [Math.cos(yaw), -Math.sin(yaw)]]) {
        const half = (c: Vehicle['physics']): number =>
          c.halfLength * Math.abs(x * Math.sin(c.yaw) + z * Math.cos(c.yaw)) + c.halfWidth * Math.abs(x * Math.cos(c.yaw) - z * Math.sin(c.yaw));
        gap = Math.max(gap, Math.abs((q.x - p.x) * x + (q.z - p.z) * z) - half(p) - half(q));
      }
    }
    return gap;
  }

  it('trade speed in a rear-end hit and stay two cars', () => {
    let worst = 0;
    const { a, b, hits, rate } = meet({ s: 200, d: 0, v: 50 }, { s: 210, d: 0.3, v: 33 }, 2.5, (cars) => { worst = Math.min(worst, air(cars)); });
    expect(worst).toBeGreaterThan(-0.06);
    expect(a.speed).toBeLessThan(46);
    expect(b.speed).toBeGreaterThan(39);
    expect(a.speed + b.speed).toBeGreaterThan(80);
    expect(rate).toBeLessThan(0.7);
    expect(hits).toHaveLength(1);
    // Told from the player's side.
    expect(hits[0]).toMatchObject({ vehicle: 1, other: 0, kind: 'vehicle' });
    expect(hits[0].impact).toBeCloseTo(17, -0.5);
  });

  it('rub doors without losing speed or spinning', () => {
    const { a, b, rate } = meet({ s: 200, d: 2.2, v: 50, yaw: 3 }, { s: 200, d: 0, v: 50 });
    expect(Math.min(a.speed, b.speed)).toBeGreaterThan(47);
    expect(rate).toBeLessThan(0.5);
    expect(Math.abs(a.roadAngle) * DEG).toBeLessThan(6);
  });

  it('lean on each other quietly', () => {
    const rates: number[] = [];
    const { a, b } = meet(
      { s: 200, d: -1.1, v: 50, input: { steer: 0.4, throttle: 1 } },
      { s: 200, d: 1.1, v: 50, input: { steer: -0.4, throttle: 1 } },
      4,
      (cars) => rates.push(cars[0].physics.yawRate),
    );
    const late = rates.slice(rates.length / 2);
    expect(Math.max(...late) - Math.min(...late)).toBeLessThan(0.15);
    expect(Math.min(a.speed, b.speed) * KMH).toBeGreaterThan(195);
  });

  it('cannot push one another through a wall', () => {
    let worst = 0;
    const { a, b } = meet(
      { s: 200, d: 4.6, v: 50, input: { steer: 0.6, throttle: 1 } },
      { s: 200, d: 6.9, v: 50, input: { throttle: 1 } },
      4,
      (cars) => { worst = Math.min(worst, air(cars)); },
    );
    expect(worst).toBeGreaterThan(-0.1);
    expect(Math.min(a.speed, b.speed)).toBeGreaterThan(20);
  });

  it('survive the worst: head-on, into the doors, and full speed into a parked car', () => {
    const head = meet({ s: 200, d: 0, v: 28 }, { s: 230, d: 0.5, v: 28, yaw: 180 });
    expect(head.hits[0].impact).toBeGreaterThan(50);
    meet({ s: 200, d: 0, v: 33 }, { s: 214, d: 0, v: 0, yaw: 90, input: { throttle: 0 } });
    const parked = meet({ s: 200, d: 0, v: 75 }, { s: 280, d: 0, v: 0, input: { throttle: 0, brake: 1 } }, 3);
    expect(parked.a.speed).toBeLessThan(45);
    expect(parked.a.s).toBeLessThan(parked.b.s);
  });

  it('come apart when they start inside each other', () => {
    const { a, b } = meet({ s: 200, d: 0, v: 0, input: { throttle: 0 } }, { s: 202, d: 0.8, v: 0, input: { throttle: 0 } }, 1);
    expect(air([{ physics: a }, { physics: b }])).toBeGreaterThan(-0.01);
    expect(Math.max(a.speed, b.speed)).toBeLessThan(0.1);
  });
});
