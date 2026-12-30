import { BatchedMesh, Color, Group, Matrix4, Vector3, type BufferGeometry, type Camera, type Material } from 'three';
import type { RoadPath } from '../RoadPath';
import type { TerrainQuery } from '../types';
import type { Asset, Library } from './library';

/** Height on a 1080-line screen in pixels per radian at the usual field of view. */
const PIXELS = 1000;
/** Metres of road between two viewpoints of a sight table. */
const STEP = 32;

/** A place that a mountain can hide: tested by lines of sight from the road, once after loading. */
export class Area {
  private seen: Uint8Array | null = null;
  private origin = 0;
  visible = true;

  /** `points` are world positions that show first: roof tops, the ends of a bridge. */
  constructor(
    readonly points: readonly Vector3[],
    /** Stations between which the area is never drawn, whatever the lines of sight say. */
    readonly hidden: readonly (readonly [number, number])[] = [],
  ) {}

  bake(path: RoadPath, terrain: TerrainQuery): void {
    const nodes = Math.ceil((path.sMax - path.sMin) / STEP) + 1;
    this.origin = path.sMin;
    this.seen = new Uint8Array(nodes);
    const eye = new Vector3();
    for (let n = 0; n < nodes; n++) {
      const s = Math.min(path.sMax, path.sMin + n * STEP);
      path.toWorld(s, 0, eye);
      eye.y += 3.5;
      if (this.hidden.some(([a, b]) => s >= a && s <= b)) continue;
      this.seen[n] = this.points.some((p) => clear(eye, p, terrain)) ? 1 : 0;
    }
  }

  /** `s` = station of the camera, or null when it flies free. */
  update(s: number | null): boolean {
    const seen = this.seen;
    if (!seen || s === null) this.visible = true;
    else {
      const n = Math.round((s - this.origin) / STEP);
      const at = (i: number): number => seen[Math.max(0, Math.min(seen.length - 1, i))];
      this.visible = at(n - 1) + at(n) + at(n + 1) > 0;
    }
    return this.visible;
  }
}

function clear(eye: Vector3, to: Vector3, terrain: TerrainQuery): boolean {
  const dx = to.x - eye.x;
  const dz = to.z - eye.z;
  const length = Math.hypot(dx, dz);
  const slope = (to.y - eye.y) / length;
  for (let t = 16; t < length - 25; t += 8 + t * 0.03) {
    if (terrain.heightAt(eye.x + (dx / length) * t, eye.z + (dz / length) * t) > eye.y + slope * t + 3) return false;
  }
  return true;
}

export interface PlaceOptions {
  /** Linear colour multiplier. */
  tint?: Color;
  area?: Area;
  /** Multiplies the distance at which details change; 2 = sharper for longer. */
  detail?: number;
  /** Pixels below which the thing is no longer drawn. */
  fade?: number;
}

interface Item {
  asset: Asset;
  position: Vector3;
  size: number;
  area: Area | null;
  detail: number;
  fade: number;
  solid: number;
  print: number;
  lod: number;
  matrix: Matrix4;
  tint: Color | null;
}

/** How tall something is on screen, in pixels, when the next level of detail takes over. */
const SWITCH = [95, 30];

/**
 * Many different things in one or two draw calls: a BatchedMesh for what is built and one for what is printed.
 * Each thing is culled on its own, in the picture and in the shadow map, and picks its level of detail by size on screen.
 */
export class Batch {
  readonly root = new Group();
  private readonly items: Item[] = [];
  private solid: BatchedMesh | null = null;
  private print: BatchedMesh | null = null;
  private readonly solidIds = new Map<BufferGeometry, number>();
  private readonly printIds = new Map<BufferGeometry, number>();
  private cursor = 0;
  private readonly eye = new Vector3(Infinity, 0, 0);
  private simpleShadows = false;

  constructor(
    private readonly library: Library,
    private readonly materials: { solid: Material; print: Material },
    private readonly options: { name: string; shadows: boolean; lodScale: number; moving?: boolean },
  ) {
    this.root.name = options.name;
  }

  /** Puts a model somewhere. Returns a handle for `move`, or -1 when the library has nothing under that name. */
  place(name: string, matrix: Matrix4, o: PlaceOptions = {}): number {
    const asset = this.library.get(name);
    if (!asset) return -1;
    const center = asset.box.getCenter(new Vector3()).applyMatrix4(matrix);
    this.items.push({
      asset,
      position: center,
      size: asset.radius * matrix.getMaxScaleOnAxis(),
      area: o.area ?? null,
      detail: o.detail ?? 1,
      fade: o.fade ?? 2.2,
      solid: -1,
      print: -1,
      lod: -2,
      matrix: matrix.clone(),
      tint: o.tint ?? null,
    });
    return this.items.length - 1;
  }

  /** Everything placed so far: what it is and where. */
  forEach(visit: (asset: Asset, matrix: Matrix4) => void): void {
    for (const item of this.items) visit(item.asset, item.matrix);
  }

  /** From now on even the finest model throws the shadow of its next simpler one. For places with many houses close to the road. */
  castSimply(): void {
    this.simpleShadows = true;
  }

  build(): void {
    for (const kind of ['solid', 'print'] as const) {
      const wanted = new Set<BufferGeometry>();
      let instances = 0;
      for (const item of this.items) {
        let used = false;
        for (const lod of item.asset.lods) if (lod?.[kind]) (wanted.add(lod[kind]), (used = true));
        if (used) instances++;
      }
      if (!instances) continue;
      let vertices = 0;
      let indices = 0;
      for (const g of wanted) {
        vertices += g.attributes.position.count;
        indices += g.index!.count;
      }
      const mesh = new BatchedMesh(instances, vertices, indices, this.materials[kind]);
      mesh.name = `${this.options.name}-${kind}`;
      const ids = kind === 'solid' ? this.solidIds : this.printIds;
      for (const g of wanted) ids.set(g, mesh.addGeometry(g));
      const white = new Color(1, 1, 1);
      const tinted = this.items.some((i) => i.tint);
      for (const item of this.items) {
        const first = item.asset.lods.find((l) => l?.[kind]);
        if (!first) continue;
        const id = mesh.addInstance(ids.get(first[kind]!)!);
        mesh.setMatrixAt(id, item.matrix);
        // The shader squares vertex colours, and the batch multiplies its colour in before that.
        if (tinted) mesh.setColorAt(id, item.tint ? new Color(Math.sqrt(item.tint.r), Math.sqrt(item.tint.g), Math.sqrt(item.tint.b)) : white);
        item[kind] = id;
      }
      mesh.castShadow = this.options.shadows;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      // Culls its own parts; the world's chunk manager must leave it alone.
      mesh.userData.alwaysVisible = true;
      if (this.options.moving) mesh.userData.moving = true;
      this[kind] = mesh;
      this.root.add(mesh);
      if (kind === 'solid' && this.simpleShadows && mesh.castShadow) this.simplify(mesh);
    }
    this.root.userData.alwaysVisible = true;
    if (this.options.moving) this.root.userData.moving = true;
  }

  private simplify(mesh: BatchedMesh): void {
    const swap = (lod: 0 | 1): void => {
      for (const item of this.items) {
        const [fine, simple] = [item.asset.lods[0]?.solid, item.asset.lods[1]?.solid];
        if (item.lod === 0 && item.solid >= 0 && fine && simple) mesh.setGeometryIdAt(item.solid, this.solidIds.get(lod ? simple : fine)!);
      }
    };
    mesh.onBeforeShadow = (...args) => {
      swap(1);
      BatchedMesh.prototype.onBeforeShadow.apply(mesh, args);
    };
    mesh.onAfterShadow = () => swap(0);
  }

  /** Moves a thing (train, boats). */
  move(handle: number, matrix: Matrix4): void {
    const item = this.items[handle];
    if (!item) return;
    item.position.setFromMatrixPosition(matrix);
    if (item.solid >= 0) this.solid!.setMatrixAt(item.solid, matrix);
    if (item.print >= 0) this.print!.setMatrixAt(item.print, matrix);
  }

  show(handle: number, visible: boolean): void {
    const item = this.items[handle];
    if (item) item.detail = visible ? Math.abs(item.detail) : -Math.abs(item.detail);
  }

  /** Chooses levels of detail: a part of the list per frame, everything after a cut. */
  update(camera: Camera): void {
    const n = this.items.length;
    if (!n) return;
    const p = camera.position;
    const jump = this.eye.distanceToSquared(p) > 60 * 60 || this.eye.x === Infinity;
    this.eye.copy(p);
    const count = jump || this.options.moving ? n : Math.min(n, Math.ceil(n / 6));
    for (let k = 0; k < count; k++) {
      this.cursor = (this.cursor + 1) % n;
      this.choose(this.items[this.cursor], p);
    }
  }

  /** Call when an area appears or disappears. */
  refresh(camera: Camera): void {
    for (const item of this.items) this.choose(item, camera.position);
  }

  private choose(item: Item, eye: Vector3): void {
    let lod = -1;
    if (item.detail > 0 && (!item.area || item.area.visible)) {
      const distance = Math.max(1, item.position.distanceTo(eye) - item.size * 0.6);
      const pixels = (item.size * 2 * PIXELS) / distance;
      if (pixels > item.fade) {
        const q = pixels * item.detail * this.options.lodScale;
        lod = q > SWITCH[0] ? 0 : q > SWITCH[1] ? 1 : 2;
        // Fall back to the coarsest level that exists.
        while (lod > 0 && !item.asset.lods[lod]) lod--;
      }
    }
    if (lod === item.lod) return;
    item.lod = lod;
    const piece = lod >= 0 ? item.asset.lods[lod] : null;
    if (item.solid >= 0) {
      this.solid!.setVisibleAt(item.solid, Boolean(piece?.solid));
      if (piece?.solid) this.solid!.setGeometryIdAt(item.solid, this.solidIds.get(piece.solid)!);
    }
    if (item.print >= 0) {
      this.print!.setVisibleAt(item.print, Boolean(piece?.print));
      if (piece?.print) this.print!.setGeometryIdAt(item.print, this.printIds.get(piece.print)!);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.solid?.dispose();
    this.print?.dispose();
    this.items.length = 0;
  }
}
