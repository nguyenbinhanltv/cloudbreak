import { Group, Mesh, MeshStandardMaterial, ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { buildCatalog, TRACKS } from '../../src/config/GameConfig';
import { tyreGrip, VEHICLES } from '../../src/config/VehicleConfig';
import { RARE_WEATHERS, soakOf, weatherById, weatherOf, WEATHERS } from '../../src/config/WeatherPresets';
import { en } from '../../src/i18n/en';
import { vi } from '../../src/i18n/vi';
import { RacingLine } from '../../src/racing/RacingLine';
import { weather as oquyho } from '../../src/tracks/oquyho/weather';
import { loadWorld } from '../../src/tracks/worlds';
import { RoadPath } from '../../src/world/RoadPath';
import { laySnow } from '../../src/world/shaders/snow';

const def = TRACKS.find((t) => t.id === 'oquyho')!;
const snowy = weatherOf('first-snow', oquyho);

describe('the first snow', () => {
  it('falls on the pass only, and has a name in both languages', () => {
    const card = buildCatalog().weathers.find((w) => w.id === 'first-snow');
    expect(card?.only).toEqual(['oquyho']);
    expect(WEATHERS.some((w) => w.snow)).toBe(false);
    for (const { id, only } of RARE_WEATHERS) {
      expect(weatherById(id).id).toBe(id);
      expect(only?.every((track) => TRACKS.some((t) => t.id === track)), id).toBe(true);
      expect(en.weathers[id], id).toBeTruthy();
      expect(vi.weathers[id], id).toBeTruthy();
    }
  });

  it('is in no other weather and on no other road', async () => {
    for (const { id, available } of TRACKS) {
      if (!available) continue;
      const { weather } = await loadWorld(id);
      for (const w of WEATHERS) {
        const at = weatherOf(w.id, weather);
        expect(at.snow ?? at.along?.snow ?? at.along?.snowfall, `${id} ${w.id}`).toBeUndefined();
      }
    }
  });

  it('lies on the whole road, deepest at the notch, and thins on the way down', () => {
    const path = new RoadPath(def);
    expect(path.snowy).toBe(false);
    path.setSnow(snowy.snow && snowy.along?.snow);
    expect(path.snowy).toBe(true);
    for (const v of path.snow) expect(v >= 0 && v <= 1).toBe(true);
    const at = (s: number): number => path.lookup(path.snow, s);
    expect(at(1400)).toBeGreaterThan(at(0));
    expect(at(4000)).toBeLessThan(at(0));
    path.setSnow(undefined);
    expect(path.snowy).toBe(false);
  });

  it('takes grip away, from the player and from the others alike', () => {
    const [car] = VEHICLES;
    const dry = tyreGrip(car.tuning, 30, 0, 1);
    expect(tyreGrip(car.tuning, 30, 0, 1, 0)).toBe(dry);
    expect(tyreGrip(car.tuning, 30, 0, 1, 1) / dry).toBeCloseTo(0.66, 2);
    const slowest = (white: boolean): number => {
      const path = new RoadPath(def);
      path.setWetness(snowy.along?.wetness);
      path.setSnow(white ? snowy.along?.snow : undefined);
      const line = new RacingLine(path, car, soakOf('first-snow', oquyho));
      const limits = line.limits({ corner: 0.9, brake: 0.9 });
      let v = Infinity;
      for (let s = 800; s < 1400; s += 3) v = Math.min(v, line.read(limits, s));
      return v;
    };
    expect(slowest(true)).toBeLessThan(slowest(false) * 0.9);
  });

  it('covers lit materials once, and leaves alone what asked for it', () => {
    const [lit, spare, bare] = [new MeshStandardMaterial(), new MeshStandardMaterial(), new MeshStandardMaterial()];
    bare.userData.snowless = true;
    const flat = new ShaderMaterial();
    const root = new Group().add(new Mesh(undefined, lit), new Mesh(undefined, [bare, lit]), new Mesh(undefined, flat));
    laySnow(root, [spare], { high: 1, low: 0.5, from: 200, to: 300 });
    expect(lit.defines?.SNOW).toBe('vec4( 1.0, 0.5, 200.0, 0.01 )');
    expect(spare.defines?.SNOW).toBe(lit.defines?.SNOW);
    expect(bare.defines?.SNOW).toBeUndefined();
    expect(flat.defines?.SNOW).toBeUndefined();
  });
});
