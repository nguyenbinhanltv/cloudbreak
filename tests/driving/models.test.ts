import { existsSync, readFileSync } from 'node:fs';
import { Box3, Vector3, type BufferGeometry, type Object3D } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { assemble, CORNERS, type CarGeometry, type Detail } from '../../src/vehicle/materials/assemble';

const NODES = ['Body', 'Glass', 'BrakeLights', 'Headlights', 'Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR', 'Spoiler', 'Exhaust_L', 'Exhaust_R'];
const LEVELS: readonly Detail[] = [0, 1, 2];
const fileOf = (path: string, level: number): string => new URL(`../../public/${path.replace('.glb', level ? `_lod${level}.glb` : '.glb')}`, import.meta.url).pathname;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function load(path: string): Promise<Object3D> {
  const data = readFileSync(path);
  return (await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')).scene;
}
/** What the graphics card is asked to draw for a car: every buffer is one call. */
const draws = (g: CarGeometry): number =>
  [g.paint, g.parts, g.glass, g.lamps, g.wing.parts, g.wing.lamps, ...g.wheels, ...g.calipers, ...g.veils].filter((b): b is BufferGeometry => b !== null).length;

describe('the models', () => {
  const cars = new Map<string, { scene: Object3D; built: CarGeometry }[]>();
  beforeAll(async () => {
    for (const { id, modelPath } of VEHICLES) {
      const levels = [];
      for (const level of LEVELS) {
        const scene = await load(fileOf(modelPath, level));
        levels.push({ scene, built: assemble(scene, level) });
      }
      cars.set(id, levels);
    }
  }, 60_000);

  it('are all there, in three levels of detail and with every part', () => {
    for (const { id, modelPath } of VEHICLES) {
      for (const level of LEVELS) expect(existsSync(fileOf(modelPath, level)), `${id} ${level}`).toBe(true);
      for (const { scene } of cars.get(id)!) for (const name of NODES) expect(scene.getObjectByName(name), `${id} ${name}`).toBeDefined();
    }
  });

  it('stand on their wheels where the driving model has them', () => {
    for (const { id, dims } of VEHICLES) {
      for (const { built } of cars.get(id)!) {
        CORNERS.forEach((corner, i) => {
          const front = i < 2;
          const at = built.wheelAt[i];
          expect(Math.abs(Math.abs(at.x) - (front ? dims.trackFront : dims.trackRear) / 2), `${id} ${corner} x`).toBeLessThan(0.008);
          expect(Math.abs(Math.abs(at.z) - dims.wheelbase / 2), `${id} ${corner} z`).toBeLessThan(0.008);
          expect(Math.abs(at.y - (front ? dims.wheelRadiusFront : dims.wheelRadiusRear)), `${id} ${corner} y`).toBeLessThan(0.008);
          expect(Math.sign(at.x)).toBe(i % 2 ? 1 : -1);
          expect(Math.sign(at.z)).toBe(front ? -1 : 1);
        });
      }
    }
  });

  it('are as large as the outline that touches walls and other cars', () => {
    for (const { id, dims } of VEHICLES) {
      const box = new Box3().setFromObject(cars.get(id)![0].scene);
      const size = box.getSize(new Vector3());
      const middle = box.getCenter(new Vector3());
      expect(Math.abs(size.z - dims.length), `${id} length ${size.z.toFixed(3)}`).toBeLessThan(0.04);
      expect(Math.abs(size.y - dims.height), `${id} height ${size.y.toFixed(3)}`).toBeLessThan(0.04);
      // The outline leaves the mirrors out.
      expect(size.x, `${id} width`).toBeGreaterThan(dims.width - 0.02);
      expect(size.x, `${id} width`).toBeLessThan(dims.width + 0.26);
      expect(Math.abs(middle.z - (dims.setback ?? 0)), `${id} middle ${middle.z.toFixed(3)}`).toBeLessThan(0.06);
      expect(Math.abs(middle.x)).toBeLessThan(0.01);
      expect(Math.abs(box.min.y)).toBeLessThan(0.02);
    }
  });

  it('cost no more than a field of SAO LAs: the same draw calls, a tenth more triangles at most', () => {
    const [saola, ...others] = VEHICLES.map(({ id }) => cars.get(id)!);
    for (const level of LEVELS) {
      const mean = VEHICLES.reduce((sum, { id }) => sum + cars.get(id)![level].built.triangles, 0) / VEHICLES.length;
      expect(mean, `level ${level}`).toBeLessThan(saola[level].built.triangles * 1.1);
      for (const [i, other] of others.entries()) expect(draws(other[level].built), `${VEHICLES[i + 1].id} ${level}`).toBeLessThanOrEqual(draws(saola[level].built));
    }
  });

  it('show where the flames and the light trails begin', () => {
    for (const { id, dims } of VEHICLES) {
      const { exhausts, tails } = cars.get(id)![0].built;
      const back = dims.length / 2 + (dims.setback ?? 0);
      for (const [left, right] of [exhausts, tails]) {
        expect(left.x, id).toBeLessThan(-0.05);
        expect(right.x, id).toBeGreaterThan(0.05);
        expect(Math.abs(right.z - back), id).toBeLessThan(0.45);
      }
    }
  });
});
