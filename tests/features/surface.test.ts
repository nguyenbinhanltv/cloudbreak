import { readFileSync } from 'node:fs';
import { Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { Roadsides } from '../../src/features/surface/Roadsides';
import { createSurface } from '../../src/vehicle/materials/surface';
import { CarSkin } from '../../src/features/surface/CarSkin';
import { restingTelemetry } from '../../src/vehicle/restingTelemetry';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { HaiVan } from '../../src/tracks/HaiVan';
import { RoadPath } from '../../src/world/RoadPath';
import type { VehicleModel } from '../../src/vehicle/VehicleModel';

const def = HaiVan;
const path = new RoadPath(def);
const sides = new Roadsides(path, { masonry: { moss: 1 } });

function skin(): { skin: CarSkin; surface: ReturnType<typeof createSurface>; heat: () => number } {
  const surface = createSurface();
  let heat = 0;
  const model = { surface, glowDiscs: (h: number) => void (heat = h) } as unknown as VehicleModel;
  return { skin: new CarSkin(model, sides), surface, heat: () => heat };
}
const driving = (s: number, kmh: number, brake = 0) => Object.assign(restingTelemetry(VEHICLES[0]), { s, d: 0, speed: kmh / 3.6, brake, position: new Vector3(), surface: 'asphalt' as const });

describe('what the road does to a car', () => {
  it('knows the wall where the road has one, and nothing higher than a rail where it is open', () => {
    const face = new Vector4(), hue = new Vector4();
    for (const { side, from, to, kind } of def.barriers) {
      if (to - from < 60) continue;
      const s = (from + to) / 2;
      if (path.barrierAt(s, side) !== kind) continue;
      sides.at(s, side === 'left' ? 0 : 1, face, hue);
      expect(face.x).toBeGreaterThan(3);
      if (kind === 'stonewall' || kind === 'rockcut') expect(face.y, `${kind} at ${s}`).toBeGreaterThan(1.5);
      if (kind === 'wbeam' || kind === 'parapet') expect(face.w, `${kind} at ${s}`).toBeGreaterThan(0.6);
      for (const v of hue.toArray()) expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('heats the discs in hard braking and lets them cool within seconds', () => {
    const { skin: car, heat } = skin();
    const air = { rain: 0, canopy: 0 };
    for (let i = 0; i < 60; i++) car.update(1 / 60, driving(500, 40), air, 5);
    expect(heat()).toBe(0);
    for (let i = 0; i < 90; i++) car.update(1 / 60, driving(500, 200 - i, 1), air, 5);
    expect(heat()).toBeGreaterThan(0.5);
    for (let i = 0; i < 360; i++) car.update(1 / 60, driving(500, 120), air, 5);
    expect(heat()).toBeLessThan(0.1);
  });

  it('gathers dust on the way, loses it in the rain, and stands clean on the next grid', () => {
    const { skin: car, surface } = skin();
    const drive = (seconds: number, rain: number): void => {
      for (let i = 0; i < seconds * 10; i++) car.update(0.1, driving(500, 150), { rain, canopy: 0 }, 5);
    };
    drive(1, 0);
    expect(surface.dust.value.w).toBeLessThan(0.05);
    drive(60, 0);
    const dry = surface.dust.value.w;
    expect(dry).toBeGreaterThan(0.25);
    expect(dry).toBeLessThan(0.7);
    drive(40, 1);
    expect(surface.dust.value.w).toBeLessThan(dry * 0.75);
    expect(surface.rain.value.x).toBeGreaterThan(0.8);
    car.reset();
    car.update(0.016, driving(0, 0), { rain: 0, canopy: 0 }, 5);
    expect(surface.dust.value.w).toBe(0);
    expect(surface.rain.value.x).toBe(0);
  });

  it('stands still while the game is paused, and costs nothing far away', () => {
    const { skin: car, surface } = skin();
    car.update(1, driving(500, 150), { rain: 1, canopy: 0 }, 5);
    const before = JSON.stringify([surface.dust.value, surface.rain.value]);
    car.update(0, driving(500, 150), { rain: 1, canopy: 0 }, 5);
    expect(JSON.stringify([surface.dust.value, surface.rain.value])).toBe(before);
    car.update(0.1, driving(500, 150), { rain: 1, canopy: 0 }, 200);
    expect(surface.near.value).toBe(0);
  });

  it('is part of no rule: nothing that drives a car asks for it', () => {
    for (const file of ['vehicle/Vehicle.ts', 'vehicle/VehiclePhysics.ts', 'racing/RaceManager.ts']) {
      expect(readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8')).not.toMatch(/features\/surface|materials\/moves/);
    }
  });
});
