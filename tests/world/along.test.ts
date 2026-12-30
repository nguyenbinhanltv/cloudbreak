import { describe, expect, it } from 'vitest';
import { WEATHERS, weatherOf } from '../../src/config/WeatherPresets';
import { TRACKS } from '../../src/config/GameConfig';
import { weather as haivan } from '../../src/tracks/haivan/weather';
import { weather as oquyho } from '../../src/tracks/oquyho/weather';
import { alongAt } from '../../src/world/plans/weather';
import { loadWorld } from '../../src/tracks/worlds';
import { RoadPath } from '../../src/world/RoadPath';

describe('weather along the road', () => {
  it('draws straight lines between the stations of a list', () => {
    const list = [[100, 1], [200, 0], [300, 0.5]] as const;
    expect(alongAt(list, 0, 9)).toBe(1);
    expect(alongAt(list, 150, 9)).toBeCloseTo(0.5);
    expect(alongAt(list, 250, 9)).toBeCloseTo(0.25);
    expect(alongAt(list, 900, 9)).toBe(0.5);
    expect(alongAt(undefined, 150, 9)).toBe(9);
    expect(alongAt([], 150, 9)).toBe(9);
  });

  it('merges what all weathers of a place have with what one of them adds', () => {
    const { along } = weatherOf('above-clouds', oquyho);
    expect(along?.mist).toEqual(oquyho.all?.along?.mist);
    expect(along?.headlights?.length).toBeGreaterThan(0);
    // At night the lamps of the cars stay on.
    expect(weatherOf('wet-night', oquyho).along?.headlights).toBeUndefined();
  });

  it('lists of a weather take the place of the zones and leave them as they were', () => {
    const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);
    const zones = Float64Array.from(path.wetness);
    path.setWetness([[0, 1], [100, 0]]);
    expect(path.lookup(path.wetness, 50)).toBeCloseTo(0.5);
    expect(path.lookup(path.wetness, 2000)).toBe(0);
    path.setWetness(undefined);
    expect(path.wetness).toEqual(zones);
  });

  it.each(TRACKS.map((t) => [t.id, t] as const))('leaves water on the whole road of %s when it rains', async (id, def) => {
    const world = await loadWorld(id);
    for (const weather of ['rainy-road', 'wet-night'] as const) {
      const path = new RoadPath(def);
      const preset = weatherOf(weather, world.weather);
      path.setWetness(preset.along?.wetness);
      const wet = Array.from({ length: Math.floor(def.length / 10) }, (_, i) => path.lookup(path.wetness, i * 10) * preset.wetness);
      expect(wet.reduce((a, b) => a + b) / wet.length, `${weather}: water on average`).toBeGreaterThan(0.4);
      expect(Math.min(...wet), `${weather}: the driest place`).toBeGreaterThan(0.45);
    }
  });

  it('stays away from Hải Vân, but for the water when it rains', () => {
    expect(haivan.shade).toBeUndefined();
    for (const { id } of WEATHERS) expect(Object.keys(weatherOf(id, haivan).along ?? {}), id).toEqual(id === 'rainy-road' || id === 'wet-night' ? ['wetness'] : []);
  });
});
