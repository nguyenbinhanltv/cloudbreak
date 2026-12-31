import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { soakOf, weatherOf } from '../../src/config/WeatherPresets';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { GameEventName, RawInput } from '../../src/core/types';
import { RaceManager } from '../../src/racing/RaceManager';
import { RacingLine } from '../../src/racing/RacingLine';
import { loadWorld } from '../../src/tracks/worlds';
import { RoadPath } from '../../src/world/RoadPath';
import { HeadlessRace, HUMANS, overshoot } from '../../tools/sim-kit';

const DT = 1 / 120;
const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };

/** Hải Vân has tests of its own with narrower limits. */
describe.each(TRACKS.filter((t) => t.id !== 'haivan').map((def) => [def.id, def] as const))('%s', (id, def) => {
  const path = new RoadPath(def);
  const line = new RacingLine(path, VEHICLES[0]);
  /** Seconds for the whole way at 90 and at 210 km/h: whoever is outside is stuck or cheats. */
  const slowest = def.length / 25;
  const fastest = def.length / 58;

  it('is driven to the end by the whole field, and nobody leaves the road or stands', () => {
    for (const [difficulty, drivers, seed] of [['easy', [0, 1, 2], 1], ['normal', [0, 3, 6, 2, 5, 1, 4], 2], ['expert', [6, 5, 4, 3, 2, 1, 0], 3]] as const) {
      const race = new HeadlessRace({ difficulty, drivers: [...drivers], seed, path, line });
      let out = -Infinity;
      let tick = 0;
      race.run(slowest + 5, () => {
        if (++tick % 6 === 0) for (const e of race.entries) out = Math.max(out, overshoot(path, e.car));
      });
      for (const e of race.entries) {
        expect(e.time, `${e.name} finishes on ${difficulty}`).toBeLessThan(slowest);
        expect(e.time).toBeGreaterThan(fastest);
        expect(e.still, `${e.name} stands still on ${difficulty}`).toBeLessThan(2.5);
      }
      expect(out).toBeLessThan(0.05);
    }
  });

  it('is fair: a good player can win on normal from the back of the grid, a beginner reaches the finish', () => {
    const place = (difficulty: 'easy' | 'normal', who: keyof typeof HUMANS, seed: number): number => {
      const { entries } = new HeadlessRace({ difficulty, drivers: [0, 1, 2].map((i) => (i * 3 + seed) % 7), seed, human: HUMANS[who], path, line }).run(slowest + 15);
      const me = entries.find((e) => e.car.isPlayer)!;
      expect(me.time, `${who} finishes`).toBeLessThan(slowest + 10);
      return 1 + entries.filter((e) => e.time < me.time).length;
    };
    expect(place('easy', 'average', 0)).toBe(1);
    expect(place('normal', 'good', 0) + place('normal', 'good', 1)).toBeLessThanOrEqual(5);
    expect(place('normal', 'beginner', 2)).toBeLessThanOrEqual(4);
  });

  it('is driven to the end in the rain as well, a little slower', async () => {
    const plan = (await loadWorld(id)).weather;
    const lap = (weatherId: string, draw: number): number => {
      const road = new RoadPath(def);
      road.setWetness(weatherOf(weatherId, plan).along?.wetness);
      const race = new RaceManager(road, new EventBus(), { ...DEFAULT_SELECTION, trackId: id, weatherId, opponents: 3, draw }, DEFAULT_SETTINGS, null, soakOf(weatherId, plan));
      race.autoDrive = true;
      race.startCountdown();
      for (let t = 0; t < slowest + 10 && race.entries.some((e) => e.finishTime === null); t += DT) race.fixed(DT, idle);
      for (const e of race.entries) expect(e.finishTime, `${e.name} finishes in ${weatherId}`).not.toBeNull();
      return race.finishTime!;
    };
    // One race alone hangs on who is in the way, and whose wake helps.
    const draws = [4, 5, 6];
    const all = (weatherId: string): number => draws.reduce((sum, draw) => sum + lap(weatherId, draw), 0);
    const ratio = all('rainy-road') / all('tropical-noon');
    expect(ratio).toBeGreaterThan(1);
    expect(ratio).toBeLessThan(1.06);
  });

  it('counts every checkpoint once and never calls the right way wrong', () => {
    const events = new EventBus();
    const seen: GameEventName[] = [];
    events.tap((name) => seen.push(name));
    const race = new RaceManager(path, events, { ...DEFAULT_SELECTION, trackId: id, weatherId: def.weather, mode: 'timeTrial', opponents: 0 }, DEFAULT_SETTINGS, null);
    race.autoDrive = true;
    race.startCountdown();
    for (let t = 0; t < slowest + 5 && race.finishTime === null; t += DT) race.fixed(DT, idle);
    expect(race.finishTime).not.toBeNull();
    expect(seen.filter((n) => n === 'checkpoint')).toHaveLength(def.checkpoints.length);
    expect(seen).not.toContain('wrongWay');
    // Everybody comes to rest before the road ends.
    for (let t = 0; t < 20; t += DT) race.fixed(DT, idle);
    expect(race.player.telemetry.speed).toBeLessThan(1);
    expect(race.player.telemetry.s).toBeLessThan(def.length + def.runOff - 20);
  });
});
