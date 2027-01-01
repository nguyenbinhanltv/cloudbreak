import { type BufferGeometry, type Mesh, PerspectiveCamera, Scene, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import type { ChaseCamera } from '../../src/camera/ChaseCamera';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS, SaveData } from '../../src/core/SaveData';
import type { RaceConfig, RacingLineHelp } from '../../src/core/types';
import type { EffectsSystem } from '../../src/effects/EffectsSystem';
import { createFxUniforms } from '../../src/effects/fx-common';
import { LineRibbon } from '../../src/features/racing-line/LineRibbon';
import type { Place } from '../../src/features/SessionFeatures';
import { RaceManager } from '../../src/racing/RaceManager';
import { lineOf } from '../../src/racing/RacingLine';
import { TRACKS } from '../../src/config/GameConfig';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import { RoadPath } from '../../src/world/RoadPath';

const settings = (racingLine: RacingLineHelp) => ({ ...DEFAULT_SETTINGS, racingLine });

function lay(path: RoadPath, help: RacingLineHelp = 'full') {
  const scene = new Scene();
  const uniforms = createFxUniforms(new Texture(), new Texture());
  const place: Place = { scene, path, camera: new PerspectiveCamera(), chase: {} as ChaseCamera, quality: GRAPHICS.high, events: new EventBus(), beams: () => 0, youngDragon: async () => null, effects: { shared: { uniforms } } as unknown as EffectsSystem };
  const ribbon = new LineRibbon(place, settings(help));
  const race = (config: Partial<RaceConfig> = {}): RaceManager => {
    const r = new RaceManager(path, new EventBus(), { ...DEFAULT_SELECTION, trackId: path.def.id, opponents: 1, ...config }, DEFAULT_SETTINGS, null);
    ribbon.start(r, 1);
    r.phase = 'racing';
    return r;
  };
  const mesh = scene.children[0] as Mesh<BufferGeometry>;
  return { scene, ribbon, race, mesh };
}
const drive = (race: RaceManager, s: number, speed: number): void => {
  race.player.reset(s, 0, speed);
  race.frame(1);
};

describe.each(TRACKS.map((def) => [def.id, def] as const))('the line on the road of %s', (_, def) => {
  const path = new RoadPath(def);

  it('lies on the asphalt from the grid to the finish, just above it', () => {
    const { race, mesh } = lay(path);
    race();
    const { position, aRow } = mesh.geometry.attributes;
    expect(aRow.getX(0)).toBeLessThan(-40);
    expect(aRow.getX(aRow.count - 1)).toBeGreaterThan(def.length);
    const c = { s: 0, d: 0 };
    let hint = path.sMin;
    for (let i = 0; i < position.count; i += 2) {
      const s = aRow.getX(i);
      for (const k of [i, i + 1]) {
        path.project(position.getX(k), position.getZ(k), hint, c);
        hint = c.s;
        expect(Math.abs(c.s - s)).toBeLessThan(0.6);
        const lift = position.getY(k) - path.surfaceY(c.s, c.d);
        expect(lift).toBeGreaterThan(0.02);
        expect(lift).toBeLessThan(0.12);
        expect(c.d).toBeLessThan(path.lookup(path.halfRight, s) + 0.1);
        expect(c.d).toBeGreaterThan(-path.lookup(path.halfLeft, s) - 0.1);
      }
      expect(aRow.getY(i)).toBe(aRow.getY(i + 1));
      expect(aRow.getY(i)).toBeGreaterThan(5);
    }
  });

  it('asks a car at full speed to brake for a bend in time', () => {
    const { race, mesh } = lay(path);
    race();
    const { aRow } = mesh.geometry.attributes;
    let least = Infinity;
    for (let i = 0; i < aRow.count; i += 2) if (aRow.getX(i) > 0 && aRow.getX(i) < def.length) least = Math.min(least, aRow.getY(i));
    // Every road has a bend that is too tight for 160 km/h, also the wide one by the sea. Nowhere is walking pace asked for.
    expect(least).toBeLessThan(45);
    expect(least).toBeGreaterThan(8);
  });
});

describe('the line while driving', () => {
  const path = new RoadPath(TRACKS[0]);

  it('shows only the road right ahead, further the faster the car is', () => {
    const { race, ribbon, mesh } = lay(path);
    const r = race();
    const span = (speed: number): [number, number] => {
      drive(r, 1000, speed);
      ribbon.update(0.5, r, false);
      const { start, count } = mesh.geometry.drawRange;
      const { aRow } = mesh.geometry.attributes;
      return [aRow.getX((start / 6) * 2) - 1000, (count / 6) * 1.5];
    };
    const [from, short] = span(8);
    expect(from).toBeGreaterThan(2);
    expect(from).toBeLessThan(10);
    expect(short).toBeCloseTo(60, 0);
    expect(span(30)[1]).toBeGreaterThan(short);
    expect(span(70)[1]).toBeLessThanOrEqual(201);
    expect(mesh.visible).toBe(true);
    // At the very ends of the road there is still something to draw, and nothing beyond the strip.
    const rows = mesh.geometry.index!.count;
    for (const s of [path.sMin + 8, path.def.length + 300]) {
      drive(r, s, 30);
      ribbon.update(0.1, r, false);
      const { start, count } = mesh.geometry.drawRange;
      expect(start).toBeGreaterThanOrEqual(0);
      expect(count).toBeGreaterThan(0);
      expect(start + count).toBeLessThanOrEqual(rows);
    }
  });

  it('comes and goes with the setting, and is away in pictures, in the snow and the wrong way round', () => {
    const { race, ribbon, mesh } = lay(path, 'off');
    const r = race();
    drive(r, 500, 30);
    const shown = (aside = false): boolean => {
      for (let i = 0; i < 60; i++) ribbon.update(1 / 60, r, aside);
      return mesh.visible;
    };
    expect(shown()).toBe(false);
    ribbon.setSettings(settings('brake'));
    expect(shown()).toBe(true);
    expect(shown(true)).toBe(false);
    expect(shown()).toBe(true);
    r.player.physics.roadAngle = Math.PI;
    expect(shown()).toBe(false);
    r.player.physics.roadAngle = 0;
    expect(shown()).toBe(true);
    r.phase = 'finished';
    expect(shown()).toBe(false);
    const snow = race({ mode: 'snow', opponents: 0 });
    for (let i = 0; i < 60; i++) ribbon.update(1 / 60, snow, false);
    expect(mesh.visible).toBe(false);
  });

  it('is written anew for another car, into the same memory, and leaves nothing behind', () => {
    const { race, ribbon, mesh, scene } = lay(path);
    const { geometry } = mesh;
    race({ vehicleId: VEHICLES[0].id });
    const { array } = geometry.attributes.aRow;
    const { version } = geometry.attributes.aRow as unknown as { version: number };
    race({ vehicleId: VEHICLES[0].id });
    expect((geometry.attributes.aRow as unknown as { version: number }).version).toBe(version);
    race({ vehicleId: VEHICLES[1].id });
    expect(geometry.attributes.aRow.array).toBe(array);
    const line = lineOf(path, VEHICLES[1], 1);
    const limits = line.limits({ corner: 0.9, brake: 0.75 });
    expect(array[700 * 6 + 1]).toBeCloseTo(line.read(limits, array[700 * 6]), 2);
    let gone = 0;
    geometry.addEventListener('dispose', () => gone++);
    ribbon.dispose();
    expect(scene.children).toHaveLength(0);
    expect(gone).toBe(1);
  });
});

describe('the setting', () => {
  it('survives a save, and nonsense becomes the usual', () => {
    const memory = new Map<string, string>();
    const storage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) };
    const save = new SaveData(storage);
    expect(save.settings.racingLine).toBe('off');
    save.settings.racingLine = 'full';
    save.store();
    expect(memory.size).toBe(0);
    save.later();
    save.store();
    expect(new SaveData(storage).settings.racingLine).toBe('full');
    const [key, file] = [...memory][0];
    memory.set(key, file.replace('"full"', '"purple"'));
    expect(new SaveData(storage).settings.racingLine).toBe('off');
  });
});
