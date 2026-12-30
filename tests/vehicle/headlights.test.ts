import { DataArrayTexture, SpotLight, Vector3, type Object3D } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import type { AssetManager } from '../../src/core/AssetManager';
import { fallbackCar } from '../../src/vehicle/materials/fallback';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { VehicleModel } from '../../src/vehicle/VehicleModel';
import { RoadPath } from '../../src/world/RoadPath';
import { testTrack } from '../../tools/sim-kit';

// The letters on tyres and plate are painted on a canvas, which there is none of here.
vi.mock(import('../../src/vehicle/materials/patterns'), async (original) => ({ ...(await original()), patternTexture: () => new DataArrayTexture() }));

/** The lights three.js would find: those that hang on nothing that is switched off. */
function lit(object: Object3D): number {
  if (!object.visible) return 0;
  return object.children.reduce((n, child) => n + lit(child), object instanceof SpotLight ? 1 : 0);
}

describe('headlights of the player', () => {
  beforeAll(() => void vi.stubGlobal('document', { fonts: { load: async () => [] } }));
  afterAll(() => void vi.unstubAllGlobals());

  // The number of lights is part of every shader. Lights that went out with the finer model at the finish froze the game for
  // a third of a second.
  it('stay on when the car changes to its simpler model', async () => {
    const assets = { modelScene: async () => fallbackCar() } as unknown as AssetManager;
    const spec = VEHICLES[0];
    const model = await VehicleModel.load(assets, { modelPath: spec.modelPath, paintHex: '#ffffff', detail: 'player', quality: GRAPHICS.low });
    model.setHeadlights(true);
    const { telemetry } = new Vehicle({ id: 0, isPlayer: true, spec, path: new RoadPath(testTrack()), events: { emit: () => undefined } });
    const seen = [5, 30, 5].map((away) => {
      model.update(1 / 60, telemetry, new Vector3(0, 0, away).add(telemetry.position));
      return [model.root.children.findIndex((c) => c.visible && c.children.length > 3), lit(model.root)];
    });
    expect(seen[0][0]).not.toBe(seen[1][0]);
    expect(seen.map((x) => x[1])).toEqual([2, 2, 2]);
    model.setHeadlights(false);
    expect(lit(model.root)).toBe(0);
  });
});
