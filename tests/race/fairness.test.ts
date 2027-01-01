import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { RaceConfig, RawInput, TrackRecord } from '../../src/core/types';
import { RaceManager } from '../../src/racing/RaceManager';
import { HaiVan } from '../../src/tracks/HaiVan';
import { RoadPath } from '../../src/world/RoadPath';
import { launch } from '../../tools/sim-kit';

const path = new RoadPath(HaiVan);
const DT = 1 / 120;
const input = (o: Partial<RawInput> = {}): RawInput => ({ throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false, ...o });

function setup(config: Partial<RaceConfig> = {}, best: TrackRecord | null = null, steerAssist = 0.35) {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.controls.steerAssist = steerAssist;
  const events = new EventBus();
  const race = new RaceManager(path, events, { ...DEFAULT_SELECTION, ...config }, settings, best);
  race.startCountdown();
  const step = (seconds: number, raw = input()): void => {
    for (let i = 0; i < Math.round(seconds / DT); i++) race.fixed(DT, raw);
  };
  /** Until the lights are out. */
  const go = (): void => {
    while (race.phase !== 'racing') race.fixed(DT, input());
  };
  return { race, events, step, go };
}

describe('resetting the car', () => {
  it('right after the start gives no advantage', () => {
    for (const config of [{ opponents: 7 }, { mode: 'timeTrial', opponents: 0 }] as const) {
      const at = (press: number | null): number => {
        const { race, step, go } = setup(config);
        go();
        const gas = input({ throttle: 1 });
        if (press === null) step(6, gas);
        else {
          step(press, gas);
          race.respawnPlayer();
          step(6 - press, gas);
        }
        return race.player.telemetry.s;
      };
      const without = at(null);
      for (const press of [0.1, 0.6, 1.5, 2.5]) expect(at(press), `reset after ${press} s`).toBeLessThan(without);
    }
  });

  it('again and again on the grid stays on the grid', () => {
    const { race, step, go } = setup({ mode: 'timeTrial', opponents: 0 });
    go();
    const before = race.player.telemetry.s;
    for (let i = 0; i < 20; i++) {
      race.respawnPlayer();
      step(0.1);
    }
    // Three metres back, once.
    expect(Math.abs(race.player.telemetry.s - before)).toBeLessThan(3.5);
  });

  it('ends the warning about the wrong way', () => {
    const { race, events, step, go } = setup({ mode: 'timeTrial', opponents: 0 });
    const signs: boolean[] = [];
    events.on('wrongWay', ({ active }) => signs.push(active));
    go();
    race.player.reset(1400, 0, 0);
    race.player.physics.yaw += Math.PI;
    step(4, input({ throttle: 1 }));
    expect(signs).toEqual([true]);
    race.respawnPlayer();
    step(0.5, input({ throttle: 1 }));
    expect(signs).toEqual([true, false]);
  });
});

describe('the lane beside the ramp', () => {
  it('never traps a car', () => {
    const [ramp] = HaiVan.ramps;
    for (const kmh of [3, 10, 20, 30]) {
      for (const from of [ramp.from + 4, ramp.from + 9, ramp.to - 3]) {
        const { race, step, go } = setup({ mode: 'free', opponents: 0 });
        go();
        race.player.reset(from, 6, kmh / 3.6);
        step(4, input({ throttle: 1, steer: 1 }));
        const before = race.player.telemetry.s;
        // What a player tries when the car stands: gas, then back, then gas again.
        step(3, input({ throttle: 1 }));
        step(2.5, input({ brake: 1 }));
        step(4, input({ throttle: 1, steer: -0.4 }));
        race.frame(1);
        expect(Math.abs(race.player.telemetry.s - before), `from ${from} at ${kmh} km/h`).toBeGreaterThan(12);
      }
    }
  });
});

describe('the steering help', () => {
  it('never makes it worse, not even in the wrong direction', () => {
    const hit = (assist: number, back: boolean): number => {
      const { race, events, step, go } = setup({ mode: 'free', opponents: 0 }, null, assist);
      go();
      let impact = 0;
      events.on('collision', (e) => (impact = Math.max(impact, e.impact)));
      const car = race.player;
      car.reset(3100, 5, 25);
      // Six degrees towards the barrier on the right side of the road, driving on or driving back.
      launch(car, back ? 186 : -6, 25);
      step(3, input({ throttle: 0.5 }));
      return impact;
    };
    expect(hit(1, true)).toBeLessThanOrEqual(hit(0, true) + 0.05);
    expect(hit(0, true)).toBeGreaterThan(1);
    expect(hit(1, false)).toBeLessThan(hit(0, false));
  });
});

describe('what the player is told', () => {
  it('counts every place gained as an overtake', () => {
    const { race, step, go } = setup({ opponents: 7, difficulty: 'easy' });
    race.autoDrive = true;
    go();
    step(3);
    race.player.reset(race.entries.reduce((s, e) => Math.max(s, e.vehicle.telemetry.s), 0) + 30, 0, 40);
    step(1);
    expect(race.results(null, false).overtakes).toBeGreaterThanOrEqual(7);
  });

  it('shows no best time where points decide', () => {
    const best: TrackRecord = { time: 150, splits: [25, 50, 75, 100, 125, 140], vehicleId: 'saola', date: '', driftScore: 1800 };
    expect(setup({ mode: 'drift', opponents: 0 }, best).race.snapshot.bestTime).toBeNull();
    expect(setup({ mode: 'timeTrial', opponents: 0 }, best).race.snapshot.bestTime).toBe(150);
  });
});

describe('points of the drift challenge', () => {
  /** A slide of two seconds from station `s`; `turn` 180 goes back up the road. */
  const slide = (r: ReturnType<typeof setup>, s: number, turn = 0): void => {
    r.race.player.reset(s, 0, 0);
    launch(r.race.player, turn, 38);
    r.step(2, input({ throttle: 1, drift: true, steer: turn ? -0.55 : 0.55 }));
  };
  const score = ({ race }: ReturnType<typeof setup>): number => {
    race.frame(1);
    return race.snapshot.driftScore;
  };
  const start = (): ReturnType<typeof setup> => {
    const r = setup({ mode: 'drift', opponents: 0 });
    r.go();
    return r;
  };

  it('are paid once for every piece of road', () => {
    const r = start();
    slide(r, 860);
    r.step(1.2);
    const once = score(r);
    expect(once).toBeGreaterThan(40);
    slide(r, 960, 180);
    r.step(1.2);
    slide(r, 860);
    r.step(1.2);
    // The last slide may end a little further on than the first.
    expect(score(r) - once).toBeLessThan(once * 0.1);
    // New road pays again.
    slide(r, 1010);
    expect(score(r) - once).toBeGreaterThan(10);
  });

  it('do not grow by a reset in the middle of a slide', () => {
    const kept = (reset: boolean): [live: number, after: number] => {
      const r = start();
      slide(r, 860);
      const live = score(r);
      if (reset) r.race.respawnPlayer();
      return [live, score(r)];
    };
    const [live, after] = kept(true);
    expect(live).toBeGreaterThan(40);
    expect(Math.abs(after - live * 0.6)).toBeLessThanOrEqual(1);
    expect(kept(false)[1]).toBe(live);
  });
});
