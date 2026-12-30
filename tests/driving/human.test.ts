import { describe, expect, it } from 'vitest';
import { VEHICLES } from '../../src/config/VehicleConfig';
import type { Difficulty } from '../../src/core/types';
import { RacingLine } from '../../src/racing/RacingLine';
import { HaiVan } from '../../src/tracks/HaiVan';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { DEG, DT, HeadlessRace, HUMANS, KeyboardHuman, Recorder } from '../../tools/sim-kit';

const path = new RoadPath(HaiVan);
const line = new RacingLine(path, VEHICLES[0]);

/** One lap alone from the back of the grid, by somebody with three steering positions and 180 ms of reaction time. */
function lap(skill: (typeof HUMANS)['good'] & { assist?: number }) {
  const events = new Recorder();
  const car = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events, wetnessAt: (s) => path.lookup(path.wetness, s) });
  car.reset(-28, 2.9);
  car.setEnergy(30);
  const human = new KeyboardHuman(car, path, line, skill);
  let time = 0;
  let slip = 0;
  let sliding = 0;
  let sideways = 0;
  let straight = 0;
  while (car.physics.s < HaiVan.length && time < 140) {
    time += DT;
    events.time = time;
    car.step(DT, human.update(DT, [car]));
    const p = car.physics;
    slip = Math.max(slip, Math.abs(p.slip) * DEG);
    if (car.drift.active) sliding += DT;
    // Weaving on the straights: how fast the nose swings where the road does not.
    if (Math.abs(path.curvatureAt(p.s)) < 5e-4 && Math.abs(line.curvatureAt(p.s)) < 1e-3 && !car.drift.active) {
      straight += DT;
      sideways += Math.abs(p.yawRate) * DT;
    }
  }
  const hits = events.of('collision').map((e) => e.data.impact);
  const rewards = events.of('reward').map((e) => e.data);
  const earned = rewards.reduce((sum, r) => sum + r.energy, 0);
  return {
    time, slip, sliding, hits, earned, swing: sideways / straight, paidFor: rewards.map((r) => r.kind),
    boosts: events.of('boost:start').length, drifts: events.of('drift:end').map((e) => e.data),
  };
}

describe('a person at a keyboard', () => {
  const laps = { beginner: lap(HUMANS.beginner), average: lap(HUMANS.average), good: lap(HUMANS.good), excellent: lap(HUMANS.excellent) };

  it('gets a clean lap in 75 to 88 seconds, and a faster one with more skill', () => {
    for (const l of Object.values(laps)) {
      expect(Math.max(0, ...l.hits)).toBeLessThan(4);
      expect(l.hits.length).toBeLessThan(4);
    }
    expect(laps.beginner.time).toBeLessThan(89);
    expect(laps.average.time).toBeLessThan(laps.beginner.time - 3);
    expect(laps.good.time).toBeLessThan(laps.average.time - 1);
    expect(laps.excellent.time).toBeLessThan(laps.good.time);
    expect(laps.excellent.time).toBeGreaterThan(73);
  });

  it('is faster with drifting than without', () => {
    expect(lap({ ...HUMANS.good, drift: false }).time).toBeGreaterThan(laps.good.time + 1);
  });

  it('slides at an angle that looks like something and stays in control', () => {
    const { drifts, slip, sliding } = laps.good;
    expect(drifts.length).toBeGreaterThan(3);
    expect(sliding).toBeGreaterThan(5);
    expect(slip).toBeGreaterThan(15);
    expect(slip).toBeLessThan(30);
    for (const d of drifts) expect(d.maxAngle).toBeLessThan(30);
  });

  it('fills the boost by driving well and gets to use it often', () => {
    expect(laps.good.boosts).toBeGreaterThan(2);
    expect(laps.good.earned).toBeGreaterThan(120);
    expect(laps.good.earned).toBeGreaterThan(laps.beginner.earned);
    expect(laps.good.paidFor).toEqual(expect.arrayContaining(['drift', 'cleanExit', 'cleanLine']));
    expect(laps.beginner.paidFor).toContain('cleanLine');
  });

  it('can hold the car still on the straights', () => {
    for (const l of Object.values(laps)) expect(l.swing).toBeLessThan(0.05);
  });

  it('is not slowed down by the steering assist', () => {
    expect(Math.abs(lap({ ...HUMANS.good, assist: 0.35 }).time - laps.good.time)).toBeLessThan(0.7);
  });
});

describe('the same person against the drivers', () => {
  const race = (difficulty: Difficulty, rivals: number, seed: number, who: keyof typeof HUMANS) => {
    const drivers = Array.from({ length: rivals }, (_, i) => (i * 3 + seed) % 7);
    const { entries } = new HeadlessRace({ difficulty, drivers, seed, human: HUMANS[who], path, line }).run(140);
    const me = entries.find((e) => e.car.isPlayer);
    if (!me) throw new Error('nobody at the keyboard');
    for (const e of entries) {
      expect(e.time, `${e.name} finishes`).toBeLessThan(110);
      expect(e.still, `${e.name} stands still`).toBeLessThan(3);
    }
    return { time: me.time, place: 1 + entries.filter((e) => e.time < me.time).length };
  };

  it('wins on easy from the back of the grid', () => {
    for (const seed of [0, 1]) for (const rivals of [3, 7]) expect(race('easy', rivals, seed, 'average').place).toBe(1);
  });

  it('has to be good to be in front on normal, and very good on hard', () => {
    const places = (difficulty: Difficulty, who: keyof typeof HUMANS): number =>
      [0, 1, 2, 3].reduce((sum, seed) => sum + race(difficulty, 3, seed, who).place, 0) / 4;
    expect(places('normal', 'good')).toBeLessThan(1.8);
    const hard = places('hard', 'average');
    expect(hard).toBeGreaterThan(1.4);
    expect(places('hard', 'excellent')).toBeLessThan(hard);
    expect(places('expert', 'beginner')).toBe(4);
  });
});
