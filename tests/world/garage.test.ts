import { Group, RedFormat, SpotLight, type WebGLRenderer } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import type { AssetManager } from '../../src/core/AssetManager';
import { slimShadowMap } from '../../src/core/shadowMap';
import { GarageScene } from '../../src/world/GarageScene';

/** Cars without a body that write down when they are let go. */
const cars = vi.hoisted(() => ({ gone: [] as string[], root: (): unknown => null }));
vi.mock('../../src/vehicle/VehicleModel', () => ({
  VehicleModel: {
    load: async (_: unknown, { modelPath }: { modelPath: string }) => ({
      root: cars.root(), whole: true, setHeadlights: () => undefined, setPaint: () => undefined, setLooks: () => undefined, update: () => undefined,
      dispose: () => void cars.gone.push(modelPath),
    }),
  },
}));
cars.root = () => new Group();

describe('the garage', () => {
  afterEach(() => void (cars.gone.length = 0));
  /** Without the room, which needs a canvas: only the dust in it is moved. */
  const open = (): GarageScene => {
    const garage = new GarageScene(null as unknown as WebGLRenderer, null as unknown as AssetManager, GRAPHICS.medium);
    Object.assign(garage, { motes: new Group() });
    return garage;
  };
  const [a, b, c] = VEHICLES;
  const run = (garage: GarageScene, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) garage.update(1 / 60);
  };

  it('keeps the car that has left until the next one stands, so that their programs live on', async () => {
    const garage = open();
    await garage.show(a, '#ffffff');
    await garage.show(b, '#ffffff');
    expect(cars.gone).toEqual([]);
    let on = 0;
    while (!cars.gone.length && on++ < 600) garage.update(1 / 60);
    // Not in the frame in which they trade places, but some time after.
    expect(on).toBeGreaterThan(60);
    expect(cars.gone).toEqual([a.modelPath]);
  });

  it('holds no more than one of them, however fast one leafs through the cars', async () => {
    const garage = open();
    await garage.show(a, '#ffffff');
    for (const car of [b, c, a, b, c]) {
      await garage.show(car, '#ffffff');
      run(garage, 0.5);
    }
    run(garage, 5);
    expect(cars.gone).toHaveLength(5);
    garage.dispose();
    expect(cars.gone).toHaveLength(6);
  });

  it('gives its shadow picture back during a race, and the next one is without colours again', () => {
    const garage = open();
    const light = new SpotLight();
    slimShadowMap(light.shadow, 'door');
    Object.assign(garage, { lights: [{ light, power: 1 }] });
    const before = light.shadow.map!;
    let freed = 0;
    before.addEventListener('dispose', () => freed++);
    before.depthTexture!.addEventListener('dispose', () => freed++);
    garage.rest();
    expect(freed).toBe(2);
    expect(light.shadow.map).not.toBe(before);
    expect(light.shadow.map!.texture.format).toBe(RedFormat);
  });
});
