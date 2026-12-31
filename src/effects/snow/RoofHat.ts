import { Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D } from 'three';
import type { VehicleTelemetry } from '../../core/types';
import type { HatId } from '../../racing/hats';
import { HAT_SHAPES } from './hats';

/** A hat, on a head or loosely on the roof of a car. */
export class RoofHat {
  readonly mesh = new Mesh<BufferGeometry, MeshStandardMaterial>(undefined, new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
  private readonly shapes: Partial<Record<HatId, BufferGeometry>> = {};
  /** How it leans, how fast that changes, and what is left of the blow with which it landed. */
  private readonly lean = { x: 0, z: 0, vx: 0, vz: 0, drop: 0 };
  private clock = 0;

  constructor() {
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  dress(hat: HatId): void {
    this.mesh.geometry = this.shapes[hat] ??= HAT_SHAPES[hat]();
  }

  /** `roof`: an empty object that leans with the body. Whatever else sits on it goes out of sight. `lands`: it comes from above. */
  sit(roof: Object3D, lands: boolean): void {
    for (const other of roof.children) other.visible = false;
    roof.add(this.mesh);
    this.mesh.visible = true;
    this.mesh.position.set(0, 0, 0);
    this.mesh.rotation.set(0, Math.PI + 0.3, 0);
    this.mesh.scale.setScalar(1);
    Object.assign(this.lean, lands ? { x: 0.3, z: -0.25, vx: 0, vz: 3, drop: 1 } : { x: -0.1, z: 0, vx: 0, vz: 0, drop: 0 });
  }

  /** It sits loosely: leans against every change of speed and direction, and trembles in the wind. */
  update(dt: number, { longAccel, latAccel, speed }: Pick<VehicleTelemetry, 'longAccel' | 'latAccel' | 'speed'>): void {
    const { lean, mesh } = this;
    this.clock += dt;
    const step = Math.min(dt, 1 / 30);
    lean.vx += ((-0.1 - 0.012 * longAccel - lean.x) * 130 - lean.vx * 9) * step;
    lean.vz += ((-0.014 * latAccel - lean.z) * 130 - lean.vz * 9) * step;
    lean.x += lean.vx * step;
    lean.z += lean.vz * step;
    lean.drop *= Math.exp(-14 * step);
    const wind = Math.min(1, speed / 50) * 0.012;
    mesh.rotation.set(lean.x + wind * Math.sin(this.clock * 47), Math.PI + 0.3, lean.z + wind * Math.sin(this.clock * 39 + 1));
    mesh.scale.set(1 + 0.18 * lean.drop, 1 - 0.35 * lean.drop, 1 + 0.18 * lean.drop);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    for (const shape of Object.values(this.shapes)) shape.dispose();
    this.mesh.material.dispose();
  }
}
