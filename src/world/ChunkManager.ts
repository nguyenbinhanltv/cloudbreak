import { Box3, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';
import type { RoadPath } from './RoadPath';
import type { TerrainQuery } from './types';

/** Metres between the viewpoints along the road. */
const STEP = 32;
/** Everything this close to a viewpoint counts as visible. */
const NEAR = 220;
/** The hill has to rise this far above the line of sight before it hides anything. */
const MARGIN = 2.5;
const EYE = 3.4;
/** Looking down: metres between the points at which the top of a large piece is tried, and how many at most. */
const GRID = 70;
const GRID_MOST = 6;

interface Chunk {
  object: Object3D;
  mask: number;
  /** One byte per viewpoint. */
  seen: Uint8Array;
}

/**
 * Leaves out the pieces of the world that a mountain stands in front of.
 *
 * The camera follows the road, so what can be seen from every stretch of it is worked out once after loading, by
 * following lines of sight over the terrain. Hiding uses the layers mask, which leaves `visible` to the systems that
 * own the objects. Objects flagged `userData.moving` (train, boats, cars) are never touched.
 */
export class ChunkManager {
  private readonly chunks: Chunk[] = [];
  /** World bounds of the chunks, needed only until the tables are baked. */
  private readonly boxes: Box3[] = [];
  private readonly nodes: number;
  /** Points across the top of a piece, each way, less one. */
  private grid = 2;
  private node = -2;
  private readonly box = new Box3();
  private readonly point = new Vector3();
  private readonly height: (x: number, z: number) => number;

  /**
   * With `down`, lines of sight also start at both edges of the road and meet large pieces in more points: the outer
   * lane looks past a spur of rock or down a slope that hides a lower leg from the middle. Takes up to three times as long.
   */
  constructor(
    private readonly path: RoadPath,
    terrain: TerrainQuery,
    private readonly down = false,
  ) {
    this.height = terrain.sightAt ? (x, z) => terrain.sightAt!(x, z) : (x, z) => terrain.heightAt(x, z);
    this.nodes = Math.ceil((path.sMax - path.sMin) / STEP) + 1;
  }

  get size(): number {
    return this.chunks.length;
  }

  /** Registers every fixed mesh below `root` that is small enough to be hidden as a whole. */
  collect(root: Object3D, largest = 420): void {
    root.updateWorldMatrix(true, true);
    const walk = (object: Object3D): void => {
      // On Low the still meshes are packed, see StaticBatches.ts: they are hidden through what is left of them.
      for (const [part, box] of (object.userData.sights as [Object3D, Box3][] | undefined) ?? []) {
        this.box.copy(box);
        if (!part.userData.moving && !part.userData.alwaysVisible) this.addBox(part, largest);
      }
      if (object.userData.moving || object.userData.alwaysVisible) return;
      const mesh = object as Mesh;
      if (mesh.isMesh && mesh.frustumCulled) this.add(mesh, largest);
      for (const child of object.children) walk(child);
    };
    walk(root);
  }

  private add(mesh: Mesh, largest: number): void {
    const instanced = mesh as InstancedMesh;
    if (instanced.isInstancedMesh) {
      if (!instanced.boundingBox) instanced.computeBoundingBox();
      this.box.copy(instanced.boundingBox!);
    } else {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      this.box.copy(mesh.geometry.boundingBox!);
    }
    this.box.applyMatrix4(mesh.matrixWorld);
    this.addBox(mesh, largest);
  }

  private addBox(object: Object3D, largest: number): void {
    const width = Math.max(this.box.max.x - this.box.min.x, this.box.max.z - this.box.min.z);
    if (this.box.isEmpty() || !Number.isFinite(width) || width > largest) return;
    this.chunks.push({ object, mask: object.layers.mask, seen: new Uint8Array(this.nodes) });
    this.boxes.push(this.box.clone());
  }

  /** Works out the visibility tables. Yields to the page every few milliseconds. */
  async bake(onProgress?: (fraction: number) => void): Promise<void> {
    const { path, down } = this;
    const eyes: Vector3[][] = [];
    for (let n = 0; n < this.nodes; n++) {
      const s = Math.min(path.sMax, path.sMin + n * STEP);
      const { shoulder } = path.def;
      const places = down ? [0, path.lookup(path.halfRight, s) + shoulder, -path.lookup(path.halfLeft, s) - shoulder] : [0];
      eyes.push(places.map((d) => {
        const eye = new Vector3();
        path.toWorld(s, d, eye);
        eye.y += EYE;
        return eye;
      }));
    }
    let slice = performance.now();
    for (let c = 0; c < this.chunks.length; c++) {
      const { seen } = this.chunks[c];
      const box = this.boxes[c];
      if (down) this.grid = Math.min(GRID_MOST, Math.max(2, Math.ceil(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / GRID)));
      for (let n = 0; n < this.nodes; n++) seen[n] = eyes[n].some((eye) => this.canSee(eye, box)) ? 1 : 0;
      if (performance.now() - slice > 12) {
        onProgress?.(c / this.chunks.length);
        await new Promise((resolve) => setTimeout(resolve, 0));
        slice = performance.now();
      }
    }
    this.boxes.length = 0;
    onProgress?.(1);
  }

  private canSee(eye: Vector3, box: Box3): boolean {
    if (box.distanceToPoint(eye) < NEAR) return true;
    // A grid over the top of the box: tree tops and crests show first.
    const { grid } = this;
    for (let i = 0; i <= grid; i++) {
      for (let k = 0; k <= grid; k++) {
        this.point.set(
          box.min.x + ((box.max.x - box.min.x) * i) / grid,
          box.max.y,
          box.min.z + ((box.max.z - box.min.z) * k) / grid,
        );
        if (this.clear(eye, this.point)) return true;
      }
    }
    return false;
  }

  /** Walks along the line of sight; steps grow with distance because hills far away are large. */
  private clear(eye: Vector3, to: Vector3): boolean {
    const dx = to.x - eye.x;
    const dz = to.z - eye.z;
    const length = Math.hypot(dx, dz);
    const slope = (to.y - eye.y) / length;
    for (let t = 14; t < length - 12; t += 7 + t * 0.03) {
      const y = eye.y + slope * t;
      if (this.height(eye.x + (dx / length) * t, eye.z + (dz / length) * t) > y + MARGIN) return false;
    }
    return true;
  }

  /** `s` is the station of a camera that rides near the road, or null for a free camera: then everything shows. */
  update(s: number | null): void {
    const node = s === null ? -1 : Math.round((Math.min(this.path.sMax, Math.max(this.path.sMin, s)) - this.path.sMin) / STEP);
    if (node === this.node) return;
    this.node = node;
    const last = this.nodes - 1;
    for (const { object, mask, seen } of this.chunks) {
      // Neighbouring viewpoints count too, so nothing pops in between them.
      const on = node < 0 || seen[node] || seen[Math.max(0, node - 1)] || seen[Math.min(last, node + 1)];
      object.layers.mask = on ? mask : 0;
    }
  }

  /** Share of the registered pieces that are drawn at the moment. */
  get shown(): number {
    return this.chunks.filter((c) => c.object.layers.mask !== 0).length / Math.max(1, this.chunks.length);
  }

  dispose(): void {
    this.update(null);
    this.chunks.length = 0;
  }
}
