import { describe, expect, it } from 'vitest';
import { GRAVITY, tyreGrip, VEHICLES } from '../../src/config/VehicleConfig';
import type { Difficulty, DriverInput } from '../../src/core/types';
import { OpponentAI, PERSONALITIES } from '../../src/racing/OpponentAI';
import { RacingLine } from '../../src/racing/RacingLine';
import { HaiVan } from '../../src/tracks/HaiVan';
import { resolveVehicleCollisions, Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { DT, HeadlessRace, KMH, launch, NEUTRAL, overshoot, Recorder } from '../../tools/sim-kit';

const LEVELS: Difficulty[] = ['easy', 'normal', 'hard', 'expert'];
const path = new RoadPath(HaiVan);
const line = new RacingLine(path, VEHICLES[0]);
const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;

/** A car with a driver on the pass, already past the start of the race. */
function driver(id: number, events: Recorder, who: number, difficulty: Difficulty, s: number, d: number, speed: number) {
  const car = new Vehicle({ id, isPlayer: false, spec: VEHICLES[0], path, events, wetnessAt: (q) => path.lookup(path.wetness, q) });
  car.reset(s, d, speed);
  const ai = new OpponentAI({ vehicle: car, path, line, personality: PERSONALITIES[who], difficulty, seed: 10 + who });
  return { car, ai };
}

describe('the racing line', () => {
  it('stays on the asphalt with the whole car, and clear of the ramp', () => {
    const half = VEHICLES[0].dims.width / 2;
    const [ramp] = HaiVan.ramps;
    for (let s = 0; s <= HaiVan.length; s += 2) {
      const d = line.offsetAt(s);
      expect(d + half).toBeLessThan(path.lookup(path.halfRight, s));
      expect(d - half).toBeGreaterThan(-path.lookup(path.halfLeft, s));
      if (s > ramp.from && s < ramp.to) expect(d + half < ramp.dMin || d - half > ramp.dMax).toBe(true);
    }
  });

  it('bends less than the road, and nowhere more than the tyres hold at its speed', () => {
    let road = 0;
    let mine = 0;
    for (let s = 60; s <= HaiVan.length; s += 3) {
      road += path.curvatureAt(s) ** 2;
      const k = line.curvatureAt(s);
      mine += k ** 2;
      const v = line.speedAt(s);
      const lean = GRAVITY * Math.abs(path.lookup(path.bank, s));
      expect(v * v * Math.abs(k)).toBeLessThan((tyreGrip(VEHICLES[0].tuning, v, 0, 1) + lean) * 1.12);
    }
    // Long hairpins leave little to gain, the S-bends more.
    expect(mine).toBeLessThan(road * 0.92);
  });

  it('brakes no harder than the car can', () => {
    for (let s = 60; s <= HaiVan.length; s += 3) {
      const a = (line.speedAt(s) ** 2 - line.speedAt(s + 3) ** 2) / 6;
      expect(a).toBeLessThan(26);
    }
  });
});

describe('a driver alone on the road', () => {
  /** One lap from the grid. */
  function lap(who: number, difficulty: Difficulty) {
    const events = new Recorder();
    const { car, ai } = driver(1, events, who, difficulty, -10, 2.9, 0);
    car.setEnergy(30);
    let time = 0;
    let top = 0;
    let reversals = 0;
    let turning = 0;
    let odd = false;
    while (car.physics.s < HaiVan.length && time < 150) {
      time += DT;
      const input: DriverInput = ai.update(DT, [car]);
      odd ||= Math.abs(input.steer) > 1 || input.throttle < 0 || input.throttle > 1 || input.brake < 0 || input.brake > 1;
      car.step(DT, input);
      top = Math.max(top, car.physics.speed);
      // From one side to the other with at least a quarter of a g.
      const g = (car.physics.turnRate * car.physics.speed) / GRAVITY;
      if (Math.abs(g) > 0.25 && Math.sign(g) !== turning) {
        if (turning) reversals++;
        turning = Math.sign(g);
      }
    }
    expect(odd).toBe(false);
    return { time, top, reversals, hits: events.of('collision').length, drifts: events.of('drift:end').length, boosts: events.of('boost:start').length };
  }
  const laps = LEVELS.map((level) => PERSONALITIES.map((_, who) => lap(who, level)));

  it('gets round without touching anything, whoever it is and however good', () => {
    for (const l of laps.flat()) {
      expect(l.time).toBeLessThan(95);
      expect(l.hits).toBe(0);
    }
  });

  it('is faster the higher the difficulty: easy about 88 s, expert about 75 s', () => {
    const times = laps.map((all) => all.map((l) => l.time));
    for (let i = 1; i < 4; i++) expect(Math.max(...times[i])).toBeLessThan(Math.min(...times[i - 1]));
    expect(mean(times[0])).toBeGreaterThan(86);
    expect(mean(times[2])).toBeGreaterThan(75);
    expect(mean(times[2])).toBeLessThan(80);
    expect(mean(times[3])).toBeGreaterThan(72);
  });

  it('has no more car than the player', () => {
    for (const l of laps.flat()) expect(l.top * KMH).toBeLessThan(284);
  });

  it('does not weave: it turns from side to side as often as the racing line does', () => {
    // 12 times on this road; a slide that is caught may add two.
    for (const l of laps.flat()) {
      expect(l.reversals).toBeGreaterThan(10);
      expect(l.reversals).toBeLessThan(18);
    }
  });

  it('drifts and boosts by character', () => {
    const [, , hard, expert] = laps;
    const drifter = PERSONALITIES.findIndex((p) => p.drift === 1);
    const careful = PERSONALITIES.findIndex((p) => p.style === 'defensive');
    expect(expert[drifter].drifts).toBeGreaterThan(expert[careful].drifts - 1);
    expect(mean([...hard, ...expert].map((l) => l.drifts))).toBeGreaterThan(1.5);
    for (const l of [...hard, ...expert]) expect(l.boosts).toBeGreaterThan(0);
  });

  it('drives the same way twice, and another way with another seed', () => {
    const [a, b] = [0, 0].map(() => new HeadlessRace({ difficulty: 'hard', drivers: [0, 1, 2], seed: 4, path, line }).run(30));
    const c = new HeadlessRace({ difficulty: 'hard', drivers: [0, 1, 2], seed: 5, path, line }).run(30);
    const where = (r: HeadlessRace): number[] => r.entries.map((e) => e.car.physics.s);
    expect(where(a)).toEqual(where(b));
    expect(where(a)).not.toEqual(where(c));
  });
});

describe.each(LEVELS)('a race on %s', (difficulty) => {
  const range = { easy: [84, 104], normal: [78, 97], hard: [73, 92], expert: [70, 89] }[difficulty as 'easy'];

  function check(drivers: number[], seed: number, carHits: number, wallHits: number): void {
    const race = new HeadlessRace({ difficulty, drivers, seed, path, line });
    let out = -Infinity;
    race.run(140, () => {
      for (const e of race.entries) out = Math.max(out, overshoot(path, e.car));
    });
    for (const e of race.entries) {
      expect(e.time, `${e.name} finishes`).toBeGreaterThan(range[0]);
      expect(e.time, `${e.name} finishes`).toBeLessThan(range[1]);
      expect(e.still, `${e.name} stands still`).toBeLessThan(2);
    }
    expect(out).toBeLessThan(0.02);
    const hits = race.events.of('collision').filter((c) => c.time < Math.min(...race.entries.map((e) => e.time))).map((c) => c.data);
    expect(hits.filter((h) => h.kind === 'vehicle' && h.impact > 3).length).toBeLessThanOrEqual(carHits);
    expect(hits.filter((h) => h.kind !== 'vehicle').length).toBeLessThanOrEqual(wallHits);
  }

  it.each([[[0, 1, 2]], [[3, 4, 5]], [[6, 0, 1]]])('with three of them, drivers %j', (drivers) => check(drivers, 1, 2, 3));

  it('with all seven', () => check([0, 3, 6, 2, 5, 1, 4], 2, 5, 10));
});

describe('in trouble', () => {
  it('turns round and drives on, from any direction, anywhere on the road', () => {
    for (const s of [300, 1380, 2805]) {
      for (const d of [-5, 0, 5]) {
        for (const yaw of [0, 90, 180, -120, -60]) {
          const events = new Recorder();
          const { car, ai } = driver(1, events, 2, 'normal', s, d, 0);
          launch(car, yaw, 0);
          let time = 0;
          while (time < 20 && !(car.physics.speed > 14 && Math.abs(car.physics.roadAngle) < 0.35)) {
            time += DT;
            car.step(DT, ai.update(DT, [car]));
          }
          // The first three seconds belong to the start of a race, when nobody turns round.
          expect(time, `from s ${s}, d ${d}, ${yaw} degrees`).toBeLessThan(17);
        }
      }
    }
  });

  it('finds its way round a car that is parked on its line', () => {
    for (const s of [500, 1000, 1700, 2200, 3000]) {
      const events = new Recorder();
      const parked = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events });
      parked.reset(s, line.offsetAt(s));
      const followers = [0, 3, 5].map((who, i) => driver(i + 1, events, who, 'hard', s - 300 - i * 9, line.offsetAt(s - 300 - i * 9), 35));
      const cars = [parked, ...followers.map((f) => f.car)];
      let time = 0;
      while (time < 25 && followers.some((f) => f.car.physics.s < s + 15)) {
        time += DT;
        parked.step(DT, { ...NEUTRAL, brake: 1 });
        for (const f of followers) f.car.step(DT, f.ai.update(DT, cars));
        resolveVehicleCollisions(cars, events);
      }
      expect(time, `past a car at s ${s}`).toBeLessThan(20);
      expect(events.of('collision').filter((e) => e.data.kind === 'vehicle')).toHaveLength(0);
    }
  });

  it('passes a slower car instead of pushing it', () => {
    let passed = 0;
    for (const s of [200, 900, 1700, 2100, 2900]) {
      const events = new Recorder();
      const slow = driver(1, events, 2, 'easy', s, line.offsetAt(s), 30);
      const fast = driver(2, events, 0, 'expert', s - 25, line.offsetAt(s - 25), 30);
      const cars = [slow.car, fast.car];
      for (let t = 0; t < 22 && fast.car.physics.s < slow.car.physics.s + 8; t += DT) {
        for (const c of [slow, fast]) c.car.step(DT, c.ai.update(DT, cars));
        resolveVehicleCollisions(cars, events);
      }
      if (fast.car.physics.s > slow.car.physics.s) passed++;
      expect(Math.max(0, ...events.of('collision').map((e) => e.data.impact))).toBeLessThan(5);
    }
    expect(passed).toBe(5);
  });
});

it('takes the ramp now and then, more often by nature', () => {
  const jumps = PERSONALITIES.map((p, who) => {
    let n = 0;
    for (let seed = 0; seed < 6; seed++) {
      const events = new Recorder();
      const car = new Vehicle({ id: 1, isPlayer: false, spec: VEHICLES[0], path, events });
      car.reset(2400, line.offsetAt(2400), 50);
      const ai = new OpponentAI({ vehicle: car, path, line, personality: p, difficulty: 'expert', seed: seed * 91 + who });
      while (car.physics.s < 2990) car.step(DT, ai.update(DT, [car]));
      expect(events.of('collision')).toHaveLength(0);
      n += events.of('jump').length > 0 ? 1 : 0;
    }
    return n;
  });
  const total = jumps.reduce((a, b) => a + b, 0);
  expect(total).toBeGreaterThan(8);
  expect(total).toBeLessThan(34);
});
