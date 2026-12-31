import { DataArrayTexture, ShaderLib, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { pathOf, TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { RaceConfig } from '../../src/core/types';
import { FEATURE_FLAGS } from '../../src/features/flags';
import { addLivery } from '../../src/features/setup/livery';
import { SetupStore } from '../../src/features/setup/SetupStore';
import { DIALS, dialled, figures, goodSetup, NEUTRAL, STEPS, tuned, type CarSetup } from '../../src/features/setup/setup';
import { RaceManager } from '../../src/racing/RaceManager';
import { createPaint } from '../../src/vehicle/materials/paint';
import { createParts } from '../../src/vehicle/materials/parts';
import { bench, HUMANS, KMH, soloLap, testTrack } from '../../tools/sim-kit';

const [SAOLA] = VEHICLES;
const road = (id: string) => pathOf(TRACKS.find((t) => t.id === id)!);
const KHAU_PHA = road('khaupha');
const straight = testTrack({ length: 9000 });
const memory = (value: string | null = null) => ({ getItem: () => value, setItem: (_k: string, v: string) => void (value = v), read: () => value });
const race = (config: Partial<RaceConfig>, path = KHAU_PHA): RaceManager =>
  new RaceManager(path, new EventBus(), { ...DEFAULT_SELECTION, mode: 'quick', opponents: 7, draw: 11, ...config }, DEFAULT_SETTINGS, null);

afterEach(() => {
  FEATURE_FLAGS.F07_SETUP = true;
});

describe('the livery', () => {
  it('is drawn by both materials that carry paint, and stays above the pearl', () => {
    const patterns = new DataArrayTexture();
    const [paint, parts] = [createPaint(patterns, true).material, createParts(patterns).material];
    const before = paint.customProgramCacheKey();
    addLivery(paint, parts, new Vector3(0, 0.9, 1.95));
    expect(paint.customProgramCacheKey()).not.toBe(before);
    for (const material of [paint, parts]) {
      const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
      material.onBeforeCompile(shader as never, null as never);
      expect(shader.uniforms.uLivery).toBeDefined();
      expect(shader.vertexShader.match(/vLivery/g)).toHaveLength(2);
      expect(shader.fragmentShader).toContain('uLivery.rgb, liveryShare )');
      expect(shader.fragmentShader.split('float liveryShare = 0.0;')).toHaveLength(2);
      if (material === paint) expect(shader.fragmentShader).toContain('( 1.0 - liveryShare ) * uPearl.a');
      else expect(shader.vertexShader).toContain('vLivery = position + uHinge;');
    }
  });
});

describe('a car from the garage', () => {
  it('is the very same car while nothing is changed that it drives by', () => {
    expect(tuned(SAOLA, undefined)).toBe(SAOLA);
    expect(tuned(SAOLA, NEUTRAL)).toBe(SAOLA);
    expect(tuned(SAOLA, { ...NEUTRAL, rims: 'gold', livery: 'split' })).toBe(SAOLA);
  });

  it('is made once for a setup, and leaves the car it was made of alone', () => {
    const before = JSON.stringify(SAOLA);
    const setup: CarSetup = { ...NEUTRAL, gears: 2, tyres: -1, brakes: 1, springs: -2 };
    const car = tuned(SAOLA, setup);
    expect(car).not.toBe(SAOLA);
    expect(tuned(SAOLA, { ...setup })).toBe(car);
    expect(JSON.stringify(SAOLA)).toBe(before);
    expect(car).toMatchObject({ id: SAOLA.id, stock: SAOLA, stats: SAOLA.stats, dims: SAOLA.dims });
  });

  it('gives for everything it takes', () => {
    const of = (part: Partial<CarSetup>) => tuned(SAOLA, { ...NEUTRAL, ...part }).tuning;
    const stock = SAOLA.tuning;
    expect(of({ gears: 2 }).engine.topSpeed).toBeGreaterThan(stock.engine.topSpeed);
    expect(of({ gears: 2 }).engine.launch).toBeLessThan(stock.engine.launch);
    expect(of({ tyres: 2 }).grip.base).toBeGreaterThan(stock.grip.base);
    expect(of({ tyres: 2 }).engine.rolling).toBeGreaterThan(stock.engine.rolling);
    expect(of({ brakes: 2 }).brakes.decel).toBeGreaterThan(stock.brakes.decel);
    expect(of({ brakes: 2 }).grip.brakeShare).toBeGreaterThan(stock.grip.brakeShare);
    expect(of({ springs: 2 }).steering.responseHigh).toBeLessThan(stock.steering.responseHigh);
    expect(of({ springs: 2 }).grip.shoulderLoss).toBeGreaterThan(stock.grip.shoulderLoss);
  });

  it('is what the page says about it', () => {
    for (const spec of VEHICLES) {
      expect(figures(spec, NEUTRAL)).toEqual({ topSpeedKmh: spec.topSpeedKmh, zeroToHundred: spec.zeroToHundred });
      for (const [gears, tyres] of [[2, -2], [-2, 2]]) {
        const setup = { ...NEUTRAL, gears, tyres };
        const said = figures(spec, setup);
        const start = bench(straight, { spec: tuned(spec, setup) });
        const sprint = start.run(30, () => ({ throttle: 1 }), () => start.car.physics.speed * KMH < 100);
        const run = bench(straight, { spec: tuned(spec, setup), speed: 55 });
        run.run(40, () => ({ throttle: 1 }));
        expect(Math.abs(run.car.physics.speed * KMH - said.topSpeedKmh), spec.name).toBeLessThan(2);
        expect(Math.abs(sprint - said.zeroToHundred), spec.name).toBeLessThan(0.1);
      }
    }
  });

  it('is never far from the one that made the records', () => {
    const lap = (spec: typeof SAOLA): number => soloLap(KHAU_PHA, spec, HUMANS.good);
    const stock = lap(SAOLA);
    for (const dial of DIALS) {
      for (const end of [-STEPS, STEPS]) {
        const time = lap(tuned(SAOLA, { ...NEUTRAL, [dial]: end }));
        expect(Math.abs(time / stock - 1), `${dial} ${end}`).toBeLessThan(0.02);
      }
    }
  });
});

describe('a race with a car from the garage', () => {
  const setup: CarSetup = { ...NEUTRAL, tyres: 2, gears: -2 };

  it('meets the same rivals in the same cars', () => {
    const grid = (r: RaceManager): unknown => r.entries.filter((e) => !e.vehicle.isPlayer).map((e) => [e.driver, e.vehicle.spec.id, e.vehicle.spec.stock, e.paintHex]);
    const plain = race({});
    const mine = race({ setup });
    expect(mine.player.spec).toMatchObject({ id: plain.player.spec.id, stock: plain.player.spec });
    expect(grid(mine)).toEqual(grid(plain));
    plain.dispose();
    mine.dispose();
  });

  it('leaves the car alone on the snow, and with the flag off', () => {
    const snow = race({ mode: 'snow', trackId: 'oquyho', setup }, road('oquyho'));
    expect(snow.player.spec.stock).toBeUndefined();
    snow.dispose();
    FEATURE_FLAGS.F07_SETUP = false;
    const plain = race({ setup });
    expect(plain.player.spec.stock).toBeUndefined();
    plain.dispose();
  });

  it('wears soft tyres faster than hard ones', () => {
    const wear = (tyres: number): number => {
      const r = race({ opponents: 1, setup: { ...NEUTRAL, tyres } });
      r.autoDrive = true;
      r.startCountdown();
      for (let i = 0; i < 120 * 40; i++) r.fixed(1 / 120, { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false });
      const worn = r.rules!.tyres!.wear.slice(0, 4).reduce((a, b) => a + b);
      r.dispose();
      return worn;
    };
    const [hard, soft] = [wear(-2), wear(2)];
    expect(soft).toBeGreaterThan(hard * 1.4);
  });
});

describe('the store of setups', () => {
  it('keeps each car for itself, beside whatever another tab has kept', () => {
    const disk = memory();
    const [a, b] = [new SetupStore(disk), new SetupStore(disk)];
    a.keep('saola', { ...NEUTRAL, gears: 1, livery: 'wedge' });
    b.keep('botot', { ...NEUTRAL, springs: -2, rims: 'silver' });
    const again = new SetupStore(disk);
    expect(again.of('saola')).toEqual({ ...NEUTRAL, gears: 1, livery: 'wedge' });
    expect(again.of('botot')).toEqual({ ...NEUTRAL, springs: -2, rims: 'silver' });
    expect(again.of('trisao')).toBe(NEUTRAL);
  });

  it('holds until the page is closed where nothing can be stored', () => {
    for (const store of [null, { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } }]) {
      const s = new SetupStore(store);
      s.keep('saola', { ...NEUTRAL, tyres: 2 });
      expect(s.of('saola').tyres).toBe(2);
    }
  });

  it('holds as well where there is no room for more, over what is stored', () => {
    let full = false;
    const disk = memory('{"saola":{"gears":1,"rims":"gold"}}');
    const store = { getItem: disk.getItem, setItem: (k: string, v: string) => { if (full) throw new Error('full'); disk.setItem(k, v); } };
    const s = new SetupStore(store);
    full = true;
    s.keep('saola', { ...NEUTRAL, gears: -2 });
    s.keep('botot', { ...NEUTRAL, gears: 2 });
    expect([s.of('saola').gears, s.of('saola').rims, s.of('botot').gears]).toEqual([-2, null, 2]);
    // As soon as there is room, all of it is stored.
    full = false;
    s.keep('trisao', { ...NEUTRAL, gears: 1 });
    const again = new SetupStore(store);
    expect(['saola', 'botot', 'trisao'].map((car) => again.of(car).gears)).toEqual([-2, 2, 1]);
  });

  it('takes damaged data for a car as it left the works', () => {
    for (const text of ['', '{', '[]', '7', 'null', '{"saola":7}', '{"saola":null}', '{"saola":{"gears":"2","tyres":null,"rims":"toString","livery":"x","trim":"__proto__"}}']) {
      expect(goodSetup(new SetupStore(memory(text)).of('saola')), text).toEqual(NEUTRAL);
    }
    expect(goodSetup({ gears: 99, tyres: -1.4, brakes: NaN, springs: -0.2 })).toEqual({ ...NEUTRAL, gears: STEPS, tyres: -1 });
    expect(dialled(goodSetup({ springs: -0.2 }))).toBe(false);
  });

  it('knows nothing with the flag off', () => {
    const s = new SetupStore(memory('{"saola":{"gears":2}}'));
    expect(s.of('saola').gears).toBe(2);
    FEATURE_FLAGS.F07_SETUP = false;
    expect(s.of('saola')).toBe(NEUTRAL);
  });
});
