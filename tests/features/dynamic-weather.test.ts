import { afterEach, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { buildCatalog, pathOf, TRACKS } from '../../src/config/GameConfig';
import { soakOf, WEATHERS, weatherOf } from '../../src/config/WeatherPresets';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { RaceConfig, RawInput } from '../../src/core/types';
import { CHANGES, changeOf, DAMP, Forecast, forecastOf } from '../../src/features/dynamic-weather/changes';
import { blend, firstOf, laterOf, throwBack, type Look } from '../../src/features/dynamic-weather/looks';
import { SkyClock } from '../../src/features/dynamic-weather/SkyClock';
import { FEATURE_FLAGS } from '../../src/features/flags';
import { RaceManager } from '../../src/racing/RaceManager';
import { loadWorld } from '../../src/tracks/worlds';

const [RAIN, DUSK] = CHANGES;
const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
const road = (id: string) => pathOf(TRACKS.find((t) => t.id === id)!);
const config = (part: Partial<RaceConfig>): RaceConfig => ({ ...DEFAULT_SELECTION, mode: 'quick', trackId: 'haivan', opponents: 3, draw: 5, weatherId: RAIN.id, ...part });
const race = (part: Partial<RaceConfig> = {}, bus = new EventBus()): RaceManager => {
  const c = config(part);
  return new RaceManager(road(c.trackId), bus, c, DEFAULT_SETTINGS, null);
};
const look = (preset: Look['preset'], fill: number): Look => ({
  preset, sun: new Vector3(fill, fill, fill), fill: new Vector3(), ground: new Vector3(), cloudSun: new Vector3(), cloudSky: new Vector3(),
  density: fill, air: new Float32Array(200).fill(fill), sky: null as never,
});

afterEach(() => {
  FEATURE_FLAGS.F08_WEATHER = true;
});

describe('a weather that changes', () => {
  it('goes from the first to the second and never back', () => {
    for (const change of CHANGES) {
      for (const draw of [0, 1, 77, 123456]) {
        const f = new Forecast(change, draw);
        expect(f.at(-4)).toMatchObject({ mix: 0, rain: 0, lamps: 0, beams: 0 });
        let last = { mix: 0, rain: 0, wet: 0, lamps: 0, beams: 0 };
        for (let t = 0; t <= 95; t += 0.5) {
          const { mix, rain, wet, lamps, beams } = f.at(t);
          for (const key of ['mix', 'rain', 'wet', 'lamps', 'beams'] as const) expect({ mix, rain, wet, lamps, beams }[key]).toBeGreaterThanOrEqual(last[key]);
          // Nobody sees a step.
          expect(mix - last.mix).toBeLessThan(0.03);
          last = { mix, rain, wet, lamps, beams };
        }
        // The slowest of the six roads takes a good driver ninety seconds: it is all over by then.
        expect(last).toEqual(change.kind === 'rain' ? { mix: 1, rain: 1, wet: 1, lamps: 0, beams: 1 } : { mix: 1, rain: 0, wet: 1, lamps: 1, beams: 1 });
      }
    }
  });

  it('comes at another moment in another race, at the same one in the same race', () => {
    const at = (draw?: number) => forecastOf(RAIN.id, draw)!.at(30).mix;
    expect(new Set([1, 2, 3, 4, 5].map(at)).size).toBe(5);
    expect(at(3)).toBe(at(3));
    expect(at(undefined)).toBe(at(undefined));
  });

  it('is on the list only while it is switched on', () => {
    const ids = () => buildCatalog().weathers.map((w) => w.id);
    expect(ids()).toEqual(expect.arrayContaining(CHANGES.map((c) => c.id)));
    FEATURE_FLAGS.F08_WEATHER = false;
    expect(ids().some((id) => CHANGES.some((c) => c.id === id))).toBe(false);
    expect(changeOf(RAIN.id)).toBeNull();
    expect(forecastOf(RAIN.id)).toBeNull();
  });

  it('keeps the sun, the clouds and all that shaders are made for, on every road', async () => {
    for (const { id } of TRACKS) {
      const plan = (await loadWorld(id)).weather;
      expect(soakOf(RAIN.id, plan), id).toBeCloseTo(DAMP * soakOf('rainy-road', plan), 12);
      for (const change of CHANGES) {
        const now = weatherOf(change.id, plan);
        const later = laterOf(change, now, plan);
        const live = firstOf(change, now, plan);
        expect([later.sun.azimuth, later.sun.elevation], id).toEqual([now.sun.azimuth, now.sun.elevation]);
        expect(later.air.clouds).toBe(now.air.clouds);
        expect(later.air.deck).toBe(now.air.deck);
        expect(later.along).toBe(now.along);
        // Puddles stand where they stand in the rain; what is on the way for the eyes stays that of the first weather.
        const wet = change.kind === 'rain' ? weatherOf(change.to, plan).along?.wetness : now.along?.wetness;
        expect(live.along?.wetness).toEqual(wet);
        expect({ ...live.along, wetness: 0 }).toEqual({ ...now.along, wetness: 0 });
        expect(Boolean(live.along?.banks)).toBe(Boolean(now.along?.banks));
        // Lamps on the cars are lights in the scene, so they are there from the start.
        expect(live.headlights).toBeGreaterThan(0);
      }
    }
  });

  it('is the first weather at the start and the second at the end, and leaves both alone', () => {
    for (const change of CHANGES) {
      const now = weatherOf(change.id);
      const b = laterOf(change, now);
      const live = firstOf(change, now);
      const before = JSON.stringify([now, b, WEATHERS]);
      const air = new Float32Array(200).fill(7);
      const f = new Forecast(change);
      const [from, to] = [look(now, 1), look(b, 2)];
      blend(live, air, from, to, f.at(0));
      expect({ exposure: live.exposure, rain: live.rain, grade: live.grade, image: live.image, environment: live.light.environment })
        .toEqual({ exposure: now.exposure, rain: now.rain, grade: now.grade, image: now.image, environment: now.light.environment });
      expect([air[4], air[20], air[44]]).toEqual([1, 1, 1]);
      blend(live, air, from, to, f.at(200));
      expect(live.exposure).toBeCloseTo(b.exposure, 9);
      expect(live.rain).toBeCloseTo(change.kind === 'rain' ? b.rain : now.rain, 9);
      expect(live.wetness).toBeCloseTo(change.kind === 'rain' ? b.wetness : now.wetness, 9);
      expect(live.grade.contrast).toBeCloseTo(b.grade.contrast, 9);
      expect([air[4], air[20], air[44]]).toEqual([2, 2, 2]);
      // The clock of the air, the mist round the car, the picture and the shade of the land are not its business.
      for (const i of [0, 3, 7, 23, 28, 30, 31, 32, 33, 39, 40, 56, 99, 107, 111, 112]) expect(air[i], String(i)).toBe(7);
      expect(JSON.stringify([now, b, WEATHERS])).toBe(before);
    }
  });

  it('has slopes throw back what light the second sun has', () => {
    const [a, b] = [look(weatherOf(DUSK.id), 4), look(weatherOf(DUSK.id), 1)];
    const air = new Float32Array(200).fill(8);
    throwBack(air, a, b);
    expect([a.air[100], b.air[100], b.air[102]]).toEqual([8, 2, 2]);
  });

  it('shows the sky of the race clock, and does not jump when the race does', () => {
    const clock = SkyClock.of(config({}))!;
    const f = new Forecast(RAIN, 5);
    expect(clock.at(-3, 1 / 60).mix).toBe(0);
    for (let t = -3; t < 20; t += 1 / 60) clock.at(t, 1 / 60);
    expect(clock.at(20, 1 / 60).mix).toBe(f.at(20).mix);
    // The rest of the race is played at once.
    const soon = clock.at(80, 1 / 60).mix;
    expect(soon - f.at(20).mix).toBeLessThan(0.02);
    let mix = 0;
    for (let i = 0; i < 60 * 25; i++) mix = clock.at(80, 1 / 60).mix;
    expect(mix).toBe(1);
    expect(SkyClock.of(config({ weatherId: 'golden-hour' }))).toBeNull();
    // In a replay somebody pulls the time.
    const pulled = SkyClock.of(config({}))!;
    pulled.at(6, 1 / 60);
    pulled.leap();
    expect(pulled.at(70, 1 / 60).mix).toBe(1);
  });
});

describe('the road under it', () => {
  it('is damp at first and as wet as in the rain at the end', () => {
    expect(soakOf(DUSK.id)).toBe(soakOf('golden-hour'));
    const r = race();
    const { weather, player } = r;
    const s = 300;
    const start = weather!.wetnessAt(s);
    expect(weather!.paceOf(player)).toBe(1);
    weather!.update(200, r.entries);
    expect(weather!.wetnessAt(s)).toBeGreaterThan(start * 2);
    expect(weather!.paceOf(player)).toBeLessThan(1);
    expect(weather!.paceOf(player)).toBeGreaterThan(0.9);
    for (const { ai } of r.entries) if (ai) expect(ai.road).toBeLessThan(1);
    weather!.update(-1, r.entries);
    expect(weather!.wetnessAt(s)).toBeCloseTo(start, 12);
  });

  it('is left alone by every other weather', () => {
    for (const weatherId of ['golden-sunrise', 'rainy-road', DUSK.id]) expect(race({ weatherId }).weather).toBeNull();
  });

  it('says once that it rains', () => {
    const bus = new EventBus();
    const said: number[] = [];
    bus.on('rain', ({ time }) => said.push(time));
    const r = race({}, bus);
    r.startCountdown();
    for (let i = 0; i < 60 * 70; i++) r.fixed(1 / 60, idle);
    expect(said).toHaveLength(1);
    expect(said[0]).toBeGreaterThan(20);
    expect(said[0]).toBeLessThan(45);
  });

  it('is finished by everybody, a little later than a dry one', () => {
    const timeOf = (weatherId: string): number[] => {
      const r = race({ weatherId });
      r.autoDrive = true;
      r.startCountdown();
      for (let i = 0; i < 60 * 200 && r.entries.some((e) => e.finishTime === null); i++) r.fixed(1 / 60, idle);
      return r.entries.map((e) => e.finishTime!);
    };
    const [dry, wet] = [timeOf('golden-hour'), timeOf(RAIN.id)];
    wet.forEach((time, i) => {
      expect(time).toBeGreaterThan(0);
      expect(time / dry[i]).toBeGreaterThan(0.97);
      expect(time / dry[i]).toBeLessThan(1.08);
    });
  });
});
