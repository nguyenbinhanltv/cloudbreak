import { BufferAttribute, BufferGeometry, Box3, Group, Mesh, Sphere, Vector3, type DataArrayTexture, type MeshStandardMaterial } from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import type { AssetManager } from '../core/AssetManager';
import { atOnce, breathe, inSteps, type Steps } from '../core/pace';
import type { HeightGrid } from './LandLight';
import type { RoadPath } from './RoadPath';
import type { TrackWorld } from '../tracks/world';
import type { TerrainPlan } from './plans/terrain';
import type { TerrainMasks, TerrainQuery, WorldContext, WorldSystem, WorldView } from './types';
import { buildLand } from './shaders/terrainFallback';
import { loadLand, sampleLand, type Land } from './shaders/terrainData';
import { createTerrainMaterial, createTerrainUniforms, landCode, type TerrainUniforms } from './shaders/terrainMaterial';
import { splitting, triangulating } from './shaders/terrainMesh';
import { createCoverArray, createNormalArray, packGround, sweepSun, writeSun, type GroundTextures } from './shaders/terrainTextures';

interface Detail {
  /** Height error the mesh may have, in pixels of a 1080 line screen. */
  error: number;
  /** Side of the ground textures and of the canopy texture. */
  ground: number;
  canopy: number;
  /** Largest piece beside the road: small ones are hidden more often, large ones cost fewer draw calls. */
  piece: { triangles: number; width: number };
  defines: Record<string, string>;
}

export const DETAIL: Record<GraphicsPreset['level'], Detail> = {
  low: { error: 11, ground: 512, canopy: 1024, piece: { triangles: 1200, width: 300 }, defines: { LAND_SIMPLE: '' } },
  medium: { error: 4.5, ground: 1024, canopy: 1024, piece: { triangles: 6000, width: 400 }, defines: {} },
  high: { error: 3.4, ground: 1024, canopy: 1024, piece: { triangles: 6000, width: 400 }, defines: {} },
  ultra: { error: 2, ground: 2048, canopy: 2048, piece: { triangles: 6000, width: 400 }, defines: {} },
};

/** Beyond this distance behind the barrier the land no longer needs to know the road. */
const ROAD_REACH = 6;
/** Water hides everything below this height unless the plan names another. */
const DEEPEST = -9;

/**
 * The land from the road edge to the horizon: height and mask queries, a mesh with detail where the road needs it,
 * and one ground material for everything.
 */
export class TerrainGenerator implements WorldSystem, TerrainQuery {
  readonly group = new Group();
  readonly groundMaterial: MeshStandardMaterial;
  /** The same look for land too far away to see the ground between the trees. */
  private readonly farMaterial: MeshStandardMaterial;

  private readonly uniforms = createTerrainUniforms();
  private plan: TerrainPlan = {};
  private code = landCode({}, 1, false);
  private land!: Land;
  private path!: RoadPath;
  private detail!: Detail;
  private quality!: GraphicsPreset;
  private normals!: DataArrayTexture;
  private cover!: DataArrayTexture;
  private textures: GroundTextures | null = null;
  private sun: Vector3 | null = null;
  private readonly sunDrawn = new Vector3();
  private shaded = false;
  private sunSwept: Uint8Array[] | null = null;
  /** Nearest station plus one for every sample of the finest level close to the road, else 0. */
  private nearRoad = new Uint16Array(0);
  private readonly geometries: BufferGeometry[] = [];
  private readonly pieces: Mesh[] = [];

  constructor() {
    this.group.name = 'Terrain';
    this.groundMaterial = createTerrainMaterial(this.uniforms, () => this.code);
    this.farMaterial = createTerrainMaterial(this.uniforms, () => this.code, { LAND_FAR: '' });
  }

  get materials(): readonly MeshStandardMaterial[] {
    return [this.groundMaterial, this.farMaterial];
  }

  /** Heights and masks are ready for queries afterwards. Without `world` the land lies in the folder of its track. */
  async prepare(o: { assets: AssetManager; path: RoadPath; quality: GraphicsPreset; world?: TrackWorld }): Promise<void> {
    this.path = o.path;
    this.plan = o.world?.terrain ?? {};
    this.quality = o.quality;
    this.detail = DETAIL[o.quality.level];
    for (const m of [this.groundMaterial, this.farMaterial]) Object.assign(m.defines!, this.detail.defines);
    const baked = await loadLand(o.assets, this.plan.folder ?? `environments/${o.path.def.id}/`);
    if (baked && !this.fits(baked)) console.warn(`[terrain] the track has changed since the land was made: run blender/environments/terrain/bake.py ${o.path.def.id}`);
    this.land = baked ?? buildLand(o.path, this.plan.sketch);
    await breathe();
    this.markRoad();
    await breathe();
    const { levels, outside } = this.land;
    await this.plan.overlay?.load({ ...o, land: (x, z) => sampleLand(levels, x, z, outside) });
    this.normals = await createNormalArray(this.land.levels);
    this.cover = createCoverArray(this.land.levels);
    const u = this.uniforms;
    u.uLandNormal.value = this.normals;
    u.uLandCover.value = this.cover;
    this.land.levels.forEach((l, k) => u.uLevels.value[k].set(l.x0, l.z0, 1 / (l.nx * l.cell), 1 / (l.nz * l.cell)));
    const l = this.land.levels[0];
    u.uTexel.value.set(0.5 / l.nx, 0.5 / l.nz, 0.5 / l.coverNx, 0.5 / l.coverNz);
    // The forest of the vegetation system ends at 1150 m (900 and 620 m on the lower settings).
    const forest = o.quality.level === 'low' ? 620 : o.quality.level === 'medium' ? 900 : 1150;
    u.uLandRange.value.set(o.quality.treeMeshDistance * 0.7, o.quality.treeMeshDistance * 1.1, forest * 0.75, forest * 0.95);
  }

  /** True when the land was made for this very road. */
  private fits(land: Land): boolean {
    const p = this.path;
    return land.road.every(([s, x, y, z]) => {
      const i = Math.round(s - p.sMin);
      return i >= 0 && i < p.count && Math.hypot(p.x[i] - x, p.y[i] - y, p.z[i] - z) < 0.4;
    });
  }

  // ---------------------------------------------------------------- queries

  heightAt(x: number, z: number): number {
    const road = this.beside(x, z);
    if (road !== null) return road;
    const land = sampleLand(this.land.levels, x, z, this.land.outside);
    return this.plan.overlay ? this.plan.overlay.heightAt(x, z, land) : land;
  }

  /** Height of the road and the strips beside it, null elsewhere. */
  private beside(x: number, z: number): number | null {
    const l = this.land.levels[0];
    const i = Math.round((x - l.x0) / l.cell);
    const j = Math.round((z - l.z0) / l.cell);
    if (i >= 0 && j >= 0 && i < l.nx && j < l.nz) {
      const mark = this.nearRoad[j * l.nx + i];
      if (mark) return this.roadHeight(x, z, mark - 1);
    }
    return null;
  }

  /** For long lines of sight: the same, or a quick lower bound where the place's own ground allows it. */
  sightAt(x: number, z: number): number {
    const below = this.plan.overlay?.below;
    if (below === undefined) return this.heightAt(x, z);
    return this.beside(x, z) ?? sampleLand(this.land.levels, x, z, this.land.outside) - below;
  }

  covered(x: number, z: number): boolean {
    return this.plan.overlay?.hides?.(x, z, 0) ?? false;
  }

  /** The bare baked land, without the road and without what the place lays over it. */
  landAt(x: number, z: number): number {
    return sampleLand(this.land.levels, x, z, this.land.outside);
  }

  normalAt(x: number, z: number, out: Vector3): Vector3 {
    return this.plan.overlay?.normalAt?.(x, z, out) ? out : this.landNormal(x, z, out);
  }

  private landNormal(x: number, z: number, out: Vector3): Vector3 {
    const levels = this.land.levels;
    const data = this.normals.image.data as Uint8Array;
    for (let n = 0; n < levels.length; n++) {
      const l = levels[n];
      const u = (x - l.x0) / l.cell;
      const v = (z - l.z0) / l.cell;
      if (u < 0 || v < 0 || u > l.nx - 1 || v > l.nz - 1) continue;
      const i = Math.min(l.nx - 2, u | 0);
      const j = Math.min(l.nz - 2, v | 0);
      const fu = u - i;
      const fv = v - j;
      const k = (n * l.nx * l.nz + j * l.nx + i) * 2;
      const down = l.nx * 2;
      const a = (1 - fu) * (1 - fv);
      const b = fu * (1 - fv);
      const c = (1 - fu) * fv;
      const d = fu * fv;
      const nx = (data[k] * a + data[k + 2] * b + data[k + down] * c + data[k + down + 2] * d) / 127.5 - 1;
      const nz = (data[k + 1] * a + data[k + 3] * b + data[k + down + 1] * c + data[k + down + 3] * d) / 127.5 - 1;
      return out.set(nx, Math.sqrt(Math.max(0.01, 1 - nx * nx - nz * nz)), nz).normalize();
    }
    return out.set(0, 1, 0);
  }

  masksAt(x: number, z: number, out: TerrainMasks): TerrainMasks {
    const levels = this.land.levels;
    for (let n = 0; n < levels.length; n++) {
      const l = levels[n];
      const u = (x - l.x0) / (l.cell * 2);
      const v = (z - l.z0) / (l.cell * 2);
      const w = l.coverNx;
      if (u < 0 || v < 0 || u > w - 1 || v > l.coverNz - 1) continue;
      const i = Math.min(w - 2, u | 0);
      const j = Math.min(l.coverNz - 2, v | 0);
      const fu = u - i;
      const fv = v - j;
      const k = j * w + i;
      const a = ((1 - fu) * (1 - fv)) / 255;
      const b = (fu * (1 - fv)) / 255;
      const c = ((1 - fu) * fv) / 255;
      const d = (fu * fv) / 255;
      const at = (m: Uint8Array): number => m[k] * a + m[k + 1] * b + m[k + w] * c + m[k + w + 1] * d;
      out.rock = at(l.cover.rock);
      out.sand = at(l.cover.sand);
      out.flow = at(l.cover.flow);
      const open = at(l.cover.grass) + out.rock + out.sand + at(l.cover.soil);
      out.forest = open < 1 ? 1 - open : 0;
      return out;
    }
    out.forest = out.rock = out.sand = out.flow = 0;
    return out;
  }

  /** 0..1 of one of the masks only this place has (`extra_masks` of its bake). 0 for an unknown name. */
  maskAt(name: string, x: number, z: number): number {
    const which = this.land.extras.indexOf(name);
    if (which < 0) return 0;
    for (const l of this.land.levels) {
      const u = (x - l.x0) / (l.cell * 2);
      const v = (z - l.z0) / (l.cell * 2);
      const w = l.coverNx;
      if (u < 0 || v < 0 || u > w - 1 || v > l.coverNz - 1) continue;
      const i = Math.min(w - 2, u | 0);
      const j = Math.min(l.coverNz - 2, v | 0);
      const m = l.extra[which];
      const k = j * w + i;
      const a = m[k] + (m[k + 1] - m[k]) * (u - i);
      const b = m[k + w] + (m[k + w + 1] - m[k + w]) * (u - i);
      return (a + (b - a) * (v - j)) / 255;
    }
    return 0;
  }

  /** Textures and shade of the land, for materials of things that a place lays over it. */
  get landUniforms(): TerrainUniforms {
    return this.uniforms;
  }

  /** The land as it was baked, for passes that need all of it at once. */
  get grids(): readonly HeightGrid[] {
    return this.land.levels;
  }

  get outside(): number {
    return this.land.outside;
  }

  /** 0..1 of the sun that clears the mountains at a place: 0 in the shadow of a ridge or at the bottom of a canyon. */
  sunAt(x: number, z: number): number {
    const { levels } = this.land;
    if (this.shaded) {
      this.sunSwept ??= sweepSun(levels, this.sunDrawn);
      for (let n = 0; n < levels.length; n++) {
        const l = levels[n];
        const i = Math.round((x - l.x0) / (l.cell * 2));
        const j = Math.round((z - l.z0) / (l.cell * 2));
        if (i >= 0 && j >= 0 && i < l.coverNx && j < l.coverNz) return this.sunSwept[n][j * l.coverNx + i] / 255;
      }
      return 1;
    }
    const data = this.cover.image.data as Uint8Array;
    for (let n = 0; n < levels.length; n++) {
      const l = levels[n];
      const i = Math.round((x - l.x0) / (l.cell * 2));
      const j = Math.round((z - l.z0) / (l.cell * 2));
      if (i >= 0 && j >= 0 && i < l.coverNx && j < l.coverNz) return data[((n * 2 * l.coverNz + j) * l.coverNx + i) * 4 + 1] / 255;
    }
    return 1;
  }

  /** Marks the samples of the finest level beside the road with the nearest station. */
  private markRoad(): void {
    const l = this.land.levels[0];
    const p = this.path;
    this.nearRoad = new Uint16Array(l.nx * l.nz);
    const best = new Map<number, number>();
    for (let s = 0; s < p.count; s++) {
      const reach = Math.max(p.halfLeft[s], p.halfRight[s]) + p.def.shoulder + ROAD_REACH;
      const i0 = Math.ceil((p.x[s] - reach - l.x0) / l.cell);
      const i1 = Math.floor((p.x[s] + reach - l.x0) / l.cell);
      const j0 = Math.ceil((p.z[s] - reach - l.z0) / l.cell);
      const j1 = Math.floor((p.z[s] + reach - l.z0) / l.cell);
      for (let j = Math.max(0, j0); j <= Math.min(l.nz - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(l.nx - 1, i1); i++) {
          const q = (l.x0 + i * l.cell - p.x[s]) ** 2 + (l.z0 + j * l.cell - p.z[s]) ** 2;
          const k = j * l.nx + i;
          if (q < reach * reach && q < (best.get(k) ?? Infinity)) {
            best.set(k, q);
            this.nearRoad[k] = s + 1;
          }
        }
      }
    }
  }

  /** Height of the road plane, or null behind the barriers. `i` is a station close by. */
  private roadHeight(x: number, z: number, i: number): number | null {
    const p = this.path;
    // Walk to the nearest station: the mark belongs to a sample up to 1.4 m away.
    let best = (x - p.x[i]) ** 2 + (z - p.z[i]) ** 2;
    for (const step of [1, -1]) {
      for (let n = i + step; n >= 0 && n < p.count; n += step) {
        const q = (x - p.x[n]) ** 2 + (z - p.z[n]) ** 2;
        if (q >= best) break;
        best = q;
        i = n;
      }
    }
    const cos = Math.cos(p.heading[i]);
    const sin = Math.sin(p.heading[i]);
    const dx = x - p.x[i];
    const dz = z - p.z[i];
    const d = dx * cos - dz * sin;
    const e = (d < 0 ? p.halfLeft[i] : p.halfRight[i]) + p.def.shoulder;
    if (Math.abs(d) > e) return null;
    const along = -dx * sin - dz * cos;
    return p.y[i] + p.grade[i] * along + Math.tan(p.bank[i]) * d;
  }

  // ---------------------------------------------------------------- mesh

  async load(ctx: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    const plan = (this.plan = ctx.world.terrain);
    // Rain shows on the ground, and water on the lowest rocks.
    this.uniforms.uLandWet.value = plan.wet ?? 0.6;
    const own = (await plan.shader?.uniforms?.(ctx.assets)) ?? {};
    const { water } = ctx.world;
    this.code = landCode(plan, plan.tideline ?? (!water ? 0 : water.kind === 'river' ? 0.3 : 1), this.land.extras.length > 0, own);
    this.sun = ctx.sunDirection;
    this.shaded = Boolean(ctx.world.weather?.shade);
    await breathe();
    this.castSun();
    onProgress?.(0.05);
    await inSteps(this.buildMesh());
    // What follows waits for the largest pictures of the whole track.
    onProgress?.(0.15);
    const { ground, canopy } = this.detail;
    this.textures = await packGround(ctx.renderer, ctx.assets, plan, ground, canopy, ctx.quality.anisotropy);
    const u = this.uniforms;
    u.uGroundColor.value = this.textures.color;
    u.uGroundRelief.value = this.textures.relief;
    u.uCanopyColor.value = this.textures.canopyColor;
    u.uCanopyRelief.value = this.textures.canopyRelief;
    ctx.scene.add(this.group);
    onProgress?.(1);
  }

  private castSun(): void {
    if (!this.sun) return;
    this.sunDrawn.copy(this.sun);
    this.uniforms.uLandSun.value.copy(this.sun);
    this.sunSwept = null;
    // The shade of the whole place comes with the air then, see LandLight.ts.
    if (this.shaded) return;
    writeSun(this.cover, sweepSun(this.land.levels, this.sun));
  }

  private *buildMesh(): Steps<void> {
    const { roofs } = this.land;
    const surface = yield* surfacing(this.land, this.detail.error * (this.plan.coarser ?? 1), this.plan.deepest);
    const { x, y, z } = surface;
    const index = this.uncovered(x, z, surface.index);
    const n = x.length;
    const near = this.path;
    const roadDistance = (px: number, pz: number): number => near.nearest(px, pz, 700)?.dist ?? 700;
    // Pieces beside the road stay small: the world hides those that a hill stands in front of.
    const { triangles, width } = this.detail.piece;
    // Packed into two draw calls there, near and far, so that small pieces cost nothing.
    if (this.quality.level === 'low') this.group.userData.still = { triangles: 300, width: 150 };
    yield;
    const pieces = yield* splitting(index, x, y, z, triangles, (px, pz) => (roadDistance(px, pz) < 420 ? width : 1e9));

    const position = new Float32Array(n * 3);
    const normal = new Int8Array(n * 4);
    const color = new Uint8Array(n * 4).fill(255);
    const up = new Vector3();
    for (let i = 0; i < n; i++) {
      if ((i & 4095) === 0) yield;
      position[i * 3] = x[i];
      position[i * 3 + 1] = y[i];
      position[i * 3 + 2] = z[i];
      this.landNormal(x[i], z[i], up);
      normal[i * 4] = up.x * 127;
      normal[i * 4 + 1] = up.y * 127;
      normal[i * 4 + 2] = up.z * 127;
    }
    const attributes = {
      position: new BufferAttribute(position, 3),
      normal: new BufferAttribute(normal, 4, true),
      color: new BufferAttribute(color, 4, true),
    };
    const indexAttribute = new BufferAttribute(index, 1);
    const shadowReach = this.quality.shadowDistance + 260;
    // Plants and mountain shadows carry the picture; on weak devices the ground itself is not worth another pass.
    const casts = this.quality.level !== 'low';
    for (const [k, p] of pieces.entries()) {
      if ((k & 31) === 0) yield;
      const g = new BufferGeometry();
      for (const [name, a] of Object.entries(attributes)) g.setAttribute(name, a);
      g.setIndex(indexAttribute);
      g.setDrawRange(p.start, p.count);
      const box = new Box3(new Vector3(...p.min), new Vector3(...p.max));
      g.boundingBox = box;
      g.boundingSphere = box.getBoundingSphere(new Sphere());
      const mesh = new Mesh(g, this.groundMaterial);
      mesh.name = `terrain_${k}`;
      // After everything that may stand in front of it, plants with leaves (1 to 3) too: hidden ground is then never
      // shaded. Before their distant pictures (5), most of which stand behind it.
      mesh.renderOrder = 4;
      mesh.matrixAutoUpdate = false;
      const close = roadDistance((p.min[0] + p.max[0]) / 2, (p.min[2] + p.max[2]) / 2) < shadowReach;
      mesh.castShadow = close && casts;
      mesh.receiveShadow = close;
      this.geometries.push(g);
      this.pieces.push(mesh);
      this.group.add(mesh);
    }
    for (const roof of roofs) this.group.add(this.buildRoof(roof.points, roof.columns));
  }

  /** Leaves out the triangles that lie under the ground of the place's own. */
  private uncovered(x: Float32Array, z: Float32Array, index: Uint32Array<ArrayBuffer>): Uint32Array<ArrayBuffer> {
    const { overlay } = this.plan;
    if (!overlay?.hides) return index;
    let used = 0;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
      const mx = (x[a] + x[b] + x[c]) / 3;
      const mz = (z[a] + z[b] + z[c]) / 3;
      const reach = Math.max(Math.hypot(x[a] - mx, z[a] - mz), Math.hypot(x[b] - mx, z[b] - mz), Math.hypot(x[c] - mx, z[c] - mz));
      if (overlay.hides(mx, mz, reach)) continue;
      index.copyWithin(used, t, t + 3);
      used += 3;
    }
    return index.slice(0, used);
  }

  /** Closes the hillside above a tunnel mouth. */
  private buildRoof(points: number[][], columns: number): Mesh {
    const n = points.length;
    const position = new Float32Array(n * 3);
    const normal = new Int8Array(n * 4);
    const index: number[] = [];
    const up = new Vector3();
    points.forEach((p, i) => {
      position.set(p, i * 3);
      this.normalAt(p[0], p[2], up);
      normal.set([up.x * 127, up.y * 127, up.z * 127, 0], i * 4);
      const right = i + 1;
      const below = i + columns;
      if (right % columns === 0 || below >= n) return;
      const [a, b, c] = [points[i], points[right], points[below]];
      const flip = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
      if (flip) index.push(i, right, below, right, below + 1, below);
      else index.push(i, below, right, right, below, below + 1);
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 4, true));
    g.setAttribute('color', new BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true));
    g.setIndex(index);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const mesh = new Mesh(g, this.groundMaterial);
    mesh.name = 'terrain_roof';
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.castShadow = this.quality.level !== 'low';
    this.geometries.push(g);
    return mesh;
  }

  // ---------------------------------------------------------------- life

  update(_dt: number, view: WorldView): void {
    // Another hour of the day: the mountains throw other shadows.
    if (this.sun && this.sun.dot(this.sunDrawn) < 0.9998) this.castSun();
    // The ragged border between the two looks moves up to 26 m.
    const reach = this.uniforms.uLandRange.value.y + 26;
    for (const piece of this.pieces) {
      const far = piece.geometry.boundingBox!.distanceToPoint(view.camera.position) > reach;
      piece.material = far ? this.farMaterial : this.groundMaterial;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    this.geometries.length = 0;
    this.pieces.length = 0;
    this.groundMaterial.dispose();
    this.farMaterial.dispose();
    this.normals?.dispose();
    this.cover?.dispose();
    this.textures?.dispose();
    this.textures = null;
    this.plan.overlay?.dispose?.();
  }
}

interface Surface {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  index: Uint32Array<ArrayBuffer>;
}

/** The triangles of the land for a given error limit, seen from above in anticlockwise order. */
export const landSurface = (land: Land, error: number, deepest?: number): Surface => atOnce(surfacing(land, error, deepest));

function* surfacing(land: Land, error: number, deepest = DEEPEST): Steps<Surface> {
  const { points } = land;
  const group = points.groups.findLast((g) => g.limit >= error) ?? points.groups[0];
  const x = points.x.subarray(0, group.count);
  const y = points.y.subarray(0, group.count);
  const z = points.z.subarray(0, group.count);
  const all = yield* triangulating(x, z);
  yield;
  const index = new Uint32Array(all.length);
  let used = 0;
  for (let t = 0; t < all.length; t += 3) {
    const a = all[t];
    const b = all[t + 1];
    const c = all[t + 2];
    if (y[a] < deepest && y[b] < deepest && y[c] < deepest) continue;
    const up = (z[b] - z[a]) * (x[c] - x[a]) - (x[b] - x[a]) * (z[c] - z[a]) > 0;
    index[used] = a;
    index[used + 1] = up ? b : c;
    index[used + 2] = up ? c : b;
    used += 3;
  }
  return { x, y, z, index: index.slice(0, used) };
}
