import { PerspectiveCamera, Scene, Texture, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChaseCamera } from '../../src/camera/ChaseCamera';
import { TRACKS } from '../../src/config/GameConfig';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { VehicleTelemetry } from '../../src/core/types';
import type { EffectsFrame, EffectsSystem } from '../../src/effects/EffectsSystem';
import { createFxUniforms } from '../../src/effects/fx-common';
import { DebrisSystem } from '../../src/effects/fx-debris';
import { ShellSystem } from '../../src/effects/fx-shells';
import { FEATURE_FLAGS } from '../../src/features/flags';
import { SessionFeatures, type Place } from '../../src/features/SessionFeatures';
import { FinishPaper } from '../../src/features/spectacle/FinishPaper';
import { cloudGates } from '../../src/features/spectacle/gates';
import { LightShafts } from '../../src/features/spectacle/LightShafts';
import { LimitBreak } from '../../src/features/spectacle/LimitBreak';
import { NearMiss } from '../../src/features/spectacle/NearMiss';
import { SkidPlate } from '../../src/features/spectacle/SkidPlate';
import { TornClouds } from '../../src/features/spectacle/TornClouds';
import type { RaceManager } from '../../src/racing/RaceManager';
import { restingTelemetry } from '../../src/vehicle/restingTelemetry';
import { Air } from '../../src/world/atmosphere';
import { RoadPath } from '../../src/world/RoadPath';

const FLAGS = { ...FEATURE_FLAGS };
afterEach(() => {
  Object.assign(FEATURE_FLAGS, FLAGS);
  vi.restoreAllMocks();
});

const HAIVAN = TRACKS.find((t) => t.id === 'haivan')!;
const piece = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ground: 0, slopeX: 0, slopeZ: 0, size: 0, opacity: 0, age: 0, scale: 0, life: 0 });

/** Everything a feature finds in a race, with layers that only count. */
function stage(level: keyof typeof GRAPHICS = 'high') {
  const path = new RoadPath(HAIVAN);
  const uniforms = createFxUniforms(new Texture(), new Texture());
  const scene = new Scene();
  const air = new Air();
  scene.fog = air;
  const puffs = { next: piece(), emit: vi.fn() };
  const glints = { next: piece(), emit: vi.fn(), glow: vi.fn() };
  const shells = new ShellSystem(uniforms, 22);
  const debris = new DebrisSystem(path, 10, 8, uniforms, 260);
  const trails = { add: vi.fn() };
  const chase = { kick: vi.fn(), flinch: vi.fn() };
  const effects = { gust: 0, shared: { puffs, glints, flames: {}, trails, debris, shells, uniforms, amount: 1 } };
  const events = new EventBus();
  const place: Place = {
    scene, path, camera: new PerspectiveCamera(), chase: chase as unknown as ChaseCamera, quality: GRAPHICS[level], events, beams: () => 0, youngDragon: async () => null, effects: effects as unknown as EffectsSystem,
  };
  const cars = [0, 1, 2].map((id) => Object.assign(restingTelemetry(VEHICLES[id]), { id, isPlayer: id === 0, speed: 50, grounded: true }));
  const at = new Vector3();
  const drive = (car: VehicleTelemetry, s: number, d = 0): void => {
    path.toWorld(s, d, at);
    car.position.copy(at);
    car.velocity.set(0, 0, -50);
    car.s = s;
    car.d = d;
    place.camera.position.copy(at).add(new Vector3(0, 2, 6));
  };
  for (const car of cars) drive(car, 1000);
  const frame = { dt: 1 / 60, player: cars[0], vehicles: cars, camera: place.camera, rain: 0, snow: 0, reducedMotion: false } as unknown as EffectsFrame;
  const race = { config: { mode: 'quick' }, snapshot: { position: 1 } } as unknown as RaceManager;
  const shown = (): number => {
    shells.commit();
    return (shells.mesh.geometry as unknown as { instanceCount: number }).instanceCount;
  };
  return { place, path, air, puffs, glints, shells, debris, trails, chase, effects, events, cars, drive, frame, race, shown };
}

describe('the clouds across the roads', () => {
  it.each(TRACKS.map((t) => [t.id, t] as const))('stand where nobody has to brake, turn or land on %s', (id, def) => {
    const path = new RoadPath(def);
    const gates = cloudGates(id, GRAPHICS.high);
    expect(gates.length).toBeGreaterThan(0);
    for (const { s } of gates) {
      expect(s).toBeGreaterThan(300);
      expect(s).toBeLessThan(def.length - 150);
      // Tighter than that, a car at 200 km/h would have to lift.
      for (let at = s - 20; at < s + 100; at += 5) expect(Math.abs(path.lookup(path.curvature, at)), `${id} at ${at}`).toBeLessThan(1 / 220);
      for (const ramp of def.ramps) expect(s < ramp.from - 60 || s > ramp.to + 130, `${id}: ramp at ${ramp.from}, cloud at ${s}`).toBe(true);
    }
  });

  it('are not there in the lowest quality or without the flag', () => {
    expect(cloudGates('haivan', GRAPHICS.low)).toHaveLength(0);
    FEATURE_FLAGS.F13_TEAR_CLOUDS = false;
    for (const { id } of TRACKS) expect(cloudGates(id, GRAPHICS.high)).toHaveLength(0);
  });

  it.each([false, true])('can be asked how thick they are, with room for many: %s', (wide) => {
    const air = new Air();
    air.banks = wide;
    air.setBank(0, { x: 10, y: 0, z: 20, heading: 0.4, length: 30, width: 50, height: 12, density: 0.08 });
    expect(air.thickness(10, 0, 20)).toBeCloseTo(0.08);
    expect(air.thickness(10, 6, 20)).toBeCloseTo(0.06);
    expect(air.thickness(10, 0, 120)).toBe(0);
    air.clearBanks();
    expect(air.thickness(10, 0, 20)).toBe(0);
  });

  it('open round a car and close behind it', () => {
    const o = stage();
    const torn = new TornClouds(o.place);
    const heard: string[] = [];
    o.events.on('moment', ({ kind }) => heard.push(kind));
    const spot = o.cars[0].position.clone();
    o.air.setBank(0, { x: spot.x, y: spot.y, z: spot.z, heading: 0, length: 30, width: 50, height: 13, density: 0.085 });
    const row = o.air.standing.tears * 4;
    torn.start();
    for (let i = 0; i < 30; i++) torn.light(1 / 60, o.frame);
    expect(o.air.data[row + 3]).toBeGreaterThan(0.085);
    expect(o.chase.kick).toHaveBeenCalledTimes(1);
    expect(heard.length).toBeGreaterThan(0);
    expect(o.puffs.emit).toHaveBeenCalled();
    // Paused: nothing moves, and the tunnel stays as it is.
    const before = o.air.data.slice();
    const puffs = o.puffs.emit.mock.calls.length;
    for (let i = 0; i < 10; i++) torn.light(0, o.frame);
    expect(o.air.data).toEqual(before);
    expect(o.puffs.emit.mock.calls.length).toBe(puffs);
    for (const car of o.cars) o.drive(car, 1400);
    for (let i = 0; i < 240; i++) torn.light(1 / 60, o.frame);
    expect(o.air.data[row + 3]).toBe(0);
    torn.dispose();
  });
});

describe('the great moments', () => {
  it('leave two cones of vapour for the third level, and for no other', () => {
    const o = stage();
    const limit = new LimitBreak(o.place);
    limit.start();
    limit.onEvent('boost:level', { vehicle: 0, level: 2 });
    limit.light(1 / 60, o.frame);
    expect(o.shown()).toBe(0);
    limit.onEvent('boost:level', { vehicle: 0, level: 3 });
    let most = 0;
    for (let i = 0; i < 20; i++) {
      limit.light(1 / 60, o.frame);
      most = Math.max(most, o.shown());
    }
    expect(most).toBe(2);
    expect(o.chase.kick).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 60; i++) {
      limit.light(1 / 60, o.frame);
      o.shown();
    }
    limit.light(1 / 60, o.frame);
    expect(o.shown()).toBe(0);
  });

  it('draw beams only where there is something in the air for the light to fall on', () => {
    const o = stage();
    o.place.beams = () => 1;
    const beams = new LightShafts(o.place);
    const strength = (rain: number): number => {
      (o.frame as { rain: number }).rain = rain;
      const beam = vi.spyOn(o.shells, 'beam');
      beams.light(1 / 60, o.frame);
      const [, , , r] = beam.mock.calls[0] ?? [0, 0, 0, 0];
      beam.mockRestore();
      o.shown();
      return r as number;
    };
    expect(strength(1)).toBeGreaterThan(4 * strength(0));
    beams.light(1 / 60, o.frame);
    expect(o.shown()).toBe(2 * o.cars.length);
    o.place.beams = () => 0;
    beams.light(1 / 60, o.frame);
    expect(o.shown()).toBe(0);
  });

  it('never draw more shells than two thousand triangles are worth', () => {
    const o = stage();
    for (let i = 0; i < 200; i++) o.shells.vapour(new Vector3(), new Vector3(0, 0, 1), 1, 2, 1, 0, 0);
    expect((o.shells.mesh.geometry.index!.count / 3) * o.shown()).toBeLessThan(2000);
  });

  it('strike sparks from the floor after a hard landing only', () => {
    const o = stage();
    const plate = new SkidPlate(o.place);
    const sparks = (impact: number): number => {
      o.glints.emit.mockClear();
      plate.start();
      plate.onEvent('land', { vehicle: 0, impact } as never);
      for (let i = 0; i < 90; i++) plate.light(1 / 60, o.frame);
      return o.glints.emit.mock.calls.length;
    };
    expect(sparks(2)).toBe(0);
    expect(sparks(11)).toBeGreaterThan(60);
  });

  it('throw paper once at the line, again for the podium, and none for whoever wants calm', () => {
    const o = stage();
    const paper = new FinishPaper(o.place);
    const sheets = vi.spyOn(o.debris, 'sheet');
    const arrive = (calm: boolean, position: number): number => {
      sheets.mockClear();
      (o.frame as { reducedMotion: boolean }).reducedMotion = calm;
      paper.start(o.race);
      paper.update(0, { snapshot: { position } } as unknown as RaceManager);
      for (let s = HAIVAN.length - 200; s < HAIVAN.length + 10; s += 0.8) {
        o.drive(o.cars[0], s);
        paper.light(1 / 60, o.frame);
      }
      paper.onEvent('finish', { vehicle: 0, position } as never);
      return sheets.mock.calls.length;
    };
    const last = arrive(false, 5);
    expect(last).toBeGreaterThan(100);
    expect(arrive(false, 1)).toBeGreaterThan(2 * last);
    expect(arrive(true, 1)).toBe(0);
    paper.start({ config: { mode: 'free' } } as unknown as RaceManager);
    sheets.mockClear();
    paper.light(1 / 60, o.frame);
    expect(sheets).not.toHaveBeenCalled();
  });

  it('let the sheets fall on the road and fade away', () => {
    const o = stage();
    o.drive(o.cars[0], 1000);
    const { x, y, z } = o.cars[0].position;
    for (let i = 0; i < 400; i++) o.debris.sheet(x, y + 2, z, 0, 6, 0, 1000);
    const drawn = (): number => (o.debris.mesh.geometry as unknown as { instanceCount: number }).instanceCount;
    o.debris.update(1 / 60, o.place.camera, o.cars[0], [], 0, false);
    expect(drawn()).toBe(260);
    for (let i = 0; i < 60 * 8; i++) o.debris.update(1 / 60, o.place.camera, o.cars[0], [], 0, false);
    expect(drawn()).toBe(0);
  });

  it('send the gust of a near miss to the side where the other car is', () => {
    const o = stage();
    const miss = new NearMiss(o.place);
    miss.start();
    const gust = (d: number, calm = false): number => {
      (o.frame as { reducedMotion: boolean }).reducedMotion = calm;
      o.drive(o.cars[2], 1200);
      o.drive(o.cars[1], 1001, d);
      o.drive(o.cars[0], 1000);
      miss.light(1, o.frame);
      miss.onEvent('reward', { kind: 'nearMiss', vehicle: 0, value: 1 } as never);
      for (let i = 0; i < 6; i++) miss.light(1 / 60, o.frame);
      return o.effects.gust;
    };
    expect(gust(2.3)).toBeGreaterThan(0.5);
    expect(o.chase.flinch).toHaveBeenLastCalledWith(-1);
    expect(gust(-2.3)).toBeLessThan(-0.5);
    expect(o.chase.flinch).toHaveBeenLastCalledWith(1);
    expect(Math.abs(gust(2.3, true))).toBe(0);
    miss.onEvent('reward', { kind: 'nearMiss', vehicle: 2, value: 1 } as never);
    for (let i = 0; i < 40; i++) miss.light(1 / 60, o.frame);
    expect(o.chase.flinch).toHaveBeenCalledTimes(2);
  });
});

describe('the switches', () => {
  const GREAT = ['F13_TEAR_CLOUDS', 'F14_LIMIT_BREAK', 'F16_VAPOUR', 'F17_LIGHT_SHAFTS', 'F18_SKID_PLATE', 'F19_FINISH', 'F20_NEAR_MISS'] as const;
  const names = (level: keyof typeof GRAPHICS): string[] => {
    const features = new SessionFeatures(stage(level).place, DEFAULT_SETTINGS);
    // The cloud of the dragon is no matter of quality: whoever has earned it sees it everywhere.
    return (features as unknown as { list: object[] }).list.map((f) => f.constructor.name).filter((name) => name !== 'DragonCloud');
  };
  const OLD = ['F01_SLIPSTREAM', 'F02_TYRES_DAMAGE', 'F03_RACING_LINE', 'F05_GHOST', 'F10_FEEDBACK'] as const;

  it('build one effect each, and none in the lowest quality', () => {
    for (const flag of OLD) FEATURE_FLAGS[flag] = false;
    expect(names('high')).toHaveLength(GREAT.length);
    expect(names('medium')).toHaveLength(GREAT.length);
    expect(names('low')).toHaveLength(0);
    for (const flag of GREAT) FEATURE_FLAGS[flag] = false;
    expect(names('high')).toHaveLength(0);
    for (const flag of GREAT) {
      FEATURE_FLAGS[flag] = true;
      expect(names('high'), flag).toHaveLength(1);
      FEATURE_FLAGS[flag] = false;
    }
  });

  it('change no rule: nothing that drives a car asks for an effect', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    for (const folder of ['vehicle', 'racing', 'ai', 'physics']) {
      const url = new URL(`../../src/${folder}/`, import.meta.url);
      let files: string[] = [];
      try {
        files = readdirSync(url).filter((f) => f.endsWith('.ts') && f !== 'RaceSession.ts');
      } catch {
        continue;
      }
      for (const file of files) expect(readFileSync(new URL(file, url), 'utf8'), file).not.toMatch(/spectacle|F1[3-9]_|F20_/);
    }
  });
});
