import { afterEach, describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { Difficulty, RawInput } from '../../src/core/types';
import { FEATURE_FLAGS } from '../../src/features/flags';
import { Band } from '../../src/features/rivals/Band';
import { Temper } from '../../src/features/rivals/Temper';
import { PERSONALITIES } from '../../src/racing/OpponentAI';
import { RaceManager } from '../../src/racing/RaceManager';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { HeadlessRace, HUMANS, overshoot, Recorder, testTrack } from '../../tools/sim-kit';

const usual = { ...FEATURE_FLAGS };
afterEach(() => void Object.assign(FEATURE_FLAGS, usual));

const DT = 1 / 120;
/** A straight road with a tight left-hand bend every 400 m, as far as the rivals' heads are concerned. */
const bends = Array.from({ length: 20 }, (_, i) => ({ name: '', from: 300 + i * 400, to: 360 + i * 400, dir: 'L' as const, radius: 60 }));
const path = new RoadPath({ ...testTrack({ length: 9000 }), bends });

function drive(o: { personality?: number; difficulty?: Difficulty; seed?: number; others: readonly { gap: number; d?: number }[]; seconds?: number }) {
  const make = (id: number): Vehicle => new Vehicle({ id, isPlayer: false, spec: VEHICLES[0], path, events: new Recorder() });
  const me = make(1);
  const others = o.others.map((_, i) => make(i + 2));
  const cars = [me, ...others];
  const temper = Temper.of(PERSONALITIES[o.personality ?? 0], o.difficulty ?? 'easy', path, o.seed ?? 1)!;
  const seen: { s: number; pace: number; aside: number }[] = [];
  for (let t = 0; t < (o.seconds ?? 150); t += DT) {
    const s = 50 * t;
    me.reset(s, 0, 50);
    others.forEach((car, i) => car.reset(s + o.others[i].gap, o.others[i].d ?? 0, 50));
    temper.update(DT, me, cars);
    seen.push({ s, pace: temper.pace, aside: temper.aside });
  }
  return { temper, seen, mistakes: seen.filter(({ aside }, i) => Math.abs(aside) > 0.3 && Math.abs(seen[i - 1].aside) <= 0.3) };
}
const total = (o: Omit<Parameters<typeof drive>[0], 'seed'>): number => {
  let sum = 0;
  for (let seed = 1; seed <= 8; seed++) sum += drive({ ...o, seed }).mistakes.length;
  return sum;
};
const BEHIND = [{ gap: -8 }];

describe('the temper of a rival', () => {
  it('drives as always while nobody is near', () => {
    for (const others of [[], [{ gap: -30 }], [{ gap: 40 }]]) for (const { pace, aside } of drive({ others }).seen) expect([pace, aside]).toEqual([1, 0]);
  });

  it('makes a mistake now and then with somebody behind, late on the brakes and to the outside', () => {
    const { seen, mistakes } = drive({ others: BEHIND });
    expect(mistakes.length).toBeGreaterThan(0);
    expect(mistakes.length).toBeLessThan(12);
    for (const { s, aside } of mistakes) {
      // The bends go to the left, so outside is to the right.
      expect(aside).toBeGreaterThan(0);
      expect(bends.some((b) => s > b.from - 85 && s < b.from + 10)).toBe(true);
    }
    for (const { pace, aside } of seen) {
      expect(pace).toBeGreaterThan(0.92);
      expect(pace).toBeLessThan(1.07);
      expect(Math.abs(aside)).toBeLessThan(0.81);
    }
  });

  it('makes more of them where more is risked, and fewer the better the field is', () => {
    const [aggressive, , defensive] = [0, 1, 2].map((personality) => total({ personality, others: BEHIND }));
    expect(aggressive).toBeGreaterThan(defensive * 1.5);
    expect(total({ others: BEHIND, difficulty: 'expert' })).toBeLessThan(aggressive * 0.6);
  });

  it('brakes later to pass, if it is the kind that attacks', () => {
    const most = (personality: number): number => Math.max(...drive({ personality, others: [{ gap: 9, d: 2.5 }] }).seen.map(({ pace }) => pace));
    expect(most(0)).toBeGreaterThan(1.02);
    expect(most(2)).toBe(1);
  });

  it('is not there when the feature is off', () => {
    FEATURE_FLAGS.F04_RIVALS = false;
    expect(Temper.of(PERSONALITIES[0], 'normal', path, 1)).toBeNull();
  });

  it('keeps everybody on the road, on every track', () => {
    for (const def of TRACKS) {
      const road = new RoadPath(def);
      let out = -Infinity;
      let tick = 0;
      const race = new HeadlessRace({ difficulty: 'expert', drivers: [0, 3, 5, 6, 1, 2, 4], seed: 9, human: HUMANS.good, path: road });
      race.run(200, () => {
        if (++tick % 6 === 0) for (const e of race.entries) if (!e.car.isPlayer) out = Math.max(out, overshoot(road, e.car));
      });
      expect(out, def.id).toBeLessThan(0.05);
    }
  });
});

describe('the band', () => {
  it('asks a little more of those far behind, a little less of those far ahead, and nothing near the finish', () => {
    const make = (id: number): Vehicle => new Vehicle({ id, isPlayer: id === 0, spec: VEHICLES[0], path, events: new Recorder() });
    const me = make(0);
    const rivals = [600, 100, -100, -600].map((gap, i) => ({ gap, vehicle: make(i + 1), temper: Temper.of(PERSONALITIES[i], 'normal', path, i)! }));
    const band = new Band(rivals, me, 9000);
    const at = (s: number, racing = true): number[] => {
      me.reset(s, 0, 50);
      for (const r of rivals) r.vehicle.reset(s + r.gap, 0, 50);
      for (let t = 0; t < 30; t += DT) band.update(DT, racing);
      return rivals.map((r) => r.temper.effort);
    };
    const [ahead, near, close, behind] = at(3000);
    expect(ahead).toBeCloseTo(-0.03, 3);
    expect(behind).toBeCloseTo(0.022, 3);
    expect([near, close]).toEqual([0, 0]);
    for (const effort of [...at(8500), ...at(3000, false)]) expect(effort).toBeCloseTo(0, 3);
  });

  it('is off unless asked for', () => {
    expect(usual.F04B_RUBBER_BAND).toBe(false);
    const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
    const finish = (on: boolean): number => {
      FEATURE_FLAGS.F04B_RUBBER_BAND = on;
      const race = new RaceManager(new RoadPath(TRACKS[0]), new EventBus(), { ...DEFAULT_SELECTION, trackId: TRACKS[0].id, opponents: 1, draw: 1 }, DEFAULT_SETTINGS, null);
      race.startCountdown();
      // The player stays on the grid: the rival is far ahead and takes it easier.
      for (let t = 0; t < 45; t += DT) race.fixed(DT, idle);
      return race.entries.find((e) => e.ai)!.vehicle.physics.s;
    };
    const alone = finish(false);
    expect(finish(true)).toBeLessThan(alone - 5);
  });
});
