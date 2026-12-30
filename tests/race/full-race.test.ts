import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { Difficulty, GameEventName, RaceConfig, RawInput } from '../../src/core/types';
import { RaceManager } from '../../src/racing/RaceManager';
import { HaiVan } from '../../src/tracks/HaiVan';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(HaiVan);
const DT = 1 / 120;
const idle = (): RawInput => ({ throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false });

function setup(config: Partial<RaceConfig> = {}) {
  const events = new EventBus();
  const seen: { name: GameEventName; payload: unknown }[] = [];
  events.tap((name, payload) => seen.push({ name, payload }));
  const race = new RaceManager(path, events, { ...DEFAULT_SELECTION, ...config }, DEFAULT_SETTINGS, null);
  race.startCountdown();
  const step = (seconds: number, raw = idle(), check?: () => void): void => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      race.fixed(DT, raw);
      check?.();
    }
  };
  return { race, events, seen, step };
}

/** Nobody may ever be outside the barriers, below the road, or not a number. */
function inside(race: RaceManager): void {
  for (const { vehicle } of race.entries) {
    const t = vehicle.telemetry;
    const left = -(path.lookup(path.halfLeft, t.s) + HaiVan.shoulder);
    const right = path.lookup(path.halfRight, t.s) + HaiVan.shoulder;
    if (!(t.d > left && t.d < right)) throw new Error(`car ${vehicle.id} at s=${t.s.toFixed(1)} d=${t.d} is outside ${left.toFixed(2)}…${right.toFixed(2)}`);
    // The reference point sits between the axles, so it dips a little when the front wheels roll over the lip of the ramp.
    const slack = path.rampHeight(t.s, t.d) > 0 ? 0.25 : 0.05;
    const gap = path.surfaceY(t.s, t.d) - t.position.y;
    if (!(gap < slack)) throw new Error(`car ${vehicle.id} at s=${t.s.toFixed(1)} is ${gap.toFixed(2)} m below the road`);
    if (!Number.isFinite(t.speed + t.position.x + t.quaternion.w + t.energy)) throw new Error('not a number');
  }
}

describe('a whole race', () => {
  const levels: [Difficulty, number][] = [['easy', 3], ['normal', 3], ['hard', 5], ['expert', 7]];
  it.each(levels)('on %s with %i opponents is finished by everybody', (difficulty, opponents) => {
    const { race, seen, step } = setup({ difficulty, opponents });
    race.autoDrive = true;
    step(4);
    expect(race.phase).toBe('racing');
    for (let i = 0; i < 150 && race.entries.some((e) => e.finishTime === null); i++) step(1, idle(), () => inside(race));
    for (const e of race.entries) {
      expect(e.finishTime, `${e.name} finishes`).not.toBeNull();
      expect(e.finishTime!).toBeGreaterThan(60);
      expect(e.finishTime!).toBeLessThan(135);
    }
    const results = race.results(null, true);
    expect(results.standings).toHaveLength(opponents + 1);
    const times = results.standings.map((r) => r.time!);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(results.standings[results.position - 1].isPlayer).toBe(true);
    expect(seen.filter((e) => e.name === 'finish')).toHaveLength(opponents + 1);
    expect(seen.filter((e) => e.name === 'checkpoint')).toHaveLength(HaiVan.checkpoints.length);
    expect(race.splits).toHaveLength(HaiVan.checkpoints.length);
    // After the line the cars come to rest inside the run-off.
    step(20, idle(), () => inside(race));
    for (const { vehicle } of race.entries) {
      expect(vehicle.telemetry.speed).toBeLessThan(1);
      expect(vehicle.telemetry.s).toBeLessThan(HaiVan.length + HaiVan.runOff - 20);
    }
  });

  it('runs the same way twice', () => {
    const run = (): number[] => {
      const { race, step } = setup();
      race.autoDrive = true;
      step(45);
      return race.entries.map((e) => e.vehicle.telemetry.s);
    };
    expect(run()).toEqual(run());
  });

  it('can be settled at the finish line so that every rival has a real time', () => {
    const { race, step } = setup({ difficulty: 'easy' });
    race.autoDrive = true;
    for (let i = 0; i < 200 && race.finishTime === null; i++) step(1);
    race.settle();
    for (const row of race.results(null, false).standings) expect(row.time).not.toBeNull();
  });
});

describe('race rules', () => {
  it('counts down three, two, one, go and holds the cars until then', () => {
    const { race, seen, step } = setup();
    const before = race.entries.map((e) => e.vehicle.telemetry.s);
    step(3.3, { ...idle(), throttle: 1 });
    race.entries.forEach((e, i) => expect(Math.abs(e.vehicle.telemetry.s - before[i])).toBeLessThan(0.05));
    step(0.3);
    const values = seen.filter((e) => e.name === 'countdown').map((e) => (e.payload as { value: number }).value);
    expect(values).toEqual([3, 2, 1, 0]);
    expect(seen.some((e) => e.name === 'race:start')).toBe(true);
  });

  it('starts the player at the back of the grid, clear of the others', () => {
    const { race } = setup({ opponents: 7 });
    const cars = race.entries.map((e) => e.vehicle.telemetry);
    const me = race.player.telemetry;
    for (const t of cars) expect(me.s).toBeLessThanOrEqual(t.s);
    for (let i = 0; i < cars.length; i++) {
      for (let k = i + 1; k < cars.length; k++) expect(Math.hypot(cars[i].s - cars[k].s, cars[i].d - cars[k].d)).toBeGreaterThan(5);
    }
  });

  it('notices driving the wrong way and lets the player come back', () => {
    const { race, seen, step } = setup({ opponents: 0 });
    step(3.6);
    step(5, { ...idle(), throttle: 1 });
    // The road is too narrow for a U-turn at speed: forwards to the wall, back, and forwards again.
    step(3, { ...idle(), brake: 1 });
    for (let i = 0; i < 12 && !race.snapshot.wrongWay; i++) {
      step(1.6, { ...idle(), throttle: 0.6, steer: 1 });
      step(1.4, { ...idle(), brake: 0.8, steer: -1 });
      race.frame(1);
    }
    expect(seen.some((e) => e.name === 'wrongWay' && (e.payload as { active: boolean }).active)).toBe(true);
    race.respawnPlayer();
    step(0.6, { ...idle(), throttle: 1 });
    race.frame(1);
    expect(race.snapshot.wrongWay).toBe(false);
    expect(Math.abs(race.player.telemetry.d)).toBeLessThan(1);
    expect(race.player.telemetry.forwardSpeed).toBeGreaterThan(5);
  });

  it('never respawns onto the ramp', () => {
    const { race, step } = setup({ opponents: 0 });
    step(3.6);
    race.player.reset(2806, 5, 0);
    step(0.1);
    race.respawnPlayer();
    race.player.interpolate(1);
    expect(race.player.telemetry.s).toBeLessThan(2796 - 20);
  });

  it('can be driven past the ramp on the normal road', () => {
    const { race, seen, step } = setup({ opponents: 0 });
    step(3.6);
    race.player.reset(2700, -3, 55);
    step(4, { ...idle(), throttle: 1 });
    expect(race.player.telemetry.s).toBeGreaterThan(2880);
    expect(seen.some((e) => e.name === 'jump')).toBe(false);
  });

  it('gives solo modes no rivals', () => {
    for (const mode of ['timeTrial', 'drift', 'free'] as const) expect(setup({ mode, opponents: 5 }).race.entries).toHaveLength(1);
  });
});
