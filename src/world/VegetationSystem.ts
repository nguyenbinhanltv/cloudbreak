import {
  BufferAttribute,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  RGBAFormat,
  Sphere,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
  type BufferGeometry,
  type DirectionalLight,
  type Material,
  type Texture,
} from 'three';
import { breathe, inSteps, type Steps } from '../core/pace';
import type { WorldContext, WorldSystem, WorldView } from './types';
import { createFoliageMaterial, createFoliageUniforms, createPlantTable, ID_BITS, writePlant, type PlantRecord } from './shaders/foliage';
import { takingPictures, createImpostorMaterial, createImpostorShadowMaterial, createQuad, type ImpostorAtlas } from './shaders/foliageImpostor';
import { brookBeds, keepClear } from './landmarks/clear';
import type { PlantKind } from './plans/flora';
import { measurePlant, RoadField, type PlantShape } from './shaders/foliageField';
import { createRandom, F, FIELD_MARGIN, Placement } from './shaders/foliagePlacement';
import { loadPlant, standIn } from './shaders/foliagePlants';

/** Side of the square cells plants are gathered in. */
const CELL = 32;
/** Share of a switch distance over which two levels dissolve into each other. */
const BLEND = 0.09;
/** A far cell shows only some of its plants. The others fade in over this share of the way before it gets its first mesh. */
const ARRIVE = 0.6;
/** Most plants of one kind that the near, middle and far mesh can show at a time. */
const CROWDS = [1200, 6000, 24000] as const;
const SHOWN = (1023 << ID_BITS) >>> 0;
const ABOVE = 0x80000000;
const NONE = new Uint32Array(0);

/** One mesh whose instances are chosen anew in every frame. */
interface Crowd {
  mesh: Mesh<InstancedBufferGeometry, Material>;
  list: Uint32Array;
  attribute: InstancedBufferAttribute;
  count: number;
}

interface Cells {
  /** First plant of every cell; plants are sorted by cell. */
  start: Uint32Array;
  /** Plants with a picture come first within a cell, in random order, fillers after the others. */
  pictured: Uint32Array;
  /** x, y, z, radius. */
  sphere: Float32Array;
  /** Longest distance at which any plant of the cell still has a mesh. */
  reach: Float32Array;
  count: number;
}

/**
 * The plants of a track: which kinds grow there and where they stand is in its flora plan.
 *
 * Every plant is one row of a table on the graphics card. Per frame the system walks over the cells in view, decides for
 * each plant which level of detail it needs and writes its number into the list of that level: one draw call per kind and
 * level, whatever the number of plants. Trees further away are pictures of themselves (foliageImpostor.ts).
 */
export class VegetationSystem implements WorldSystem {
  readonly root = new Group();
  private readonly uniforms = createFoliageUniforms();
  private ctx: WorldContext | null = null;
  private atlas: ImpostorAtlas | null = null;
  /** Per kind and level. */
  private readonly crowds: (Crowd | null)[] = [];
  private pictures: Crowd | null = null;
  private shadows: Crowd | null = null;
  private shadowCount = 0;
  private sun: DirectionalLight | null = null;
  private cells: Cells | null = null;

  /** What grows here, and which of it goes on as pictures. */
  private plants: readonly PlantKind[] = [];
  private hasPicture = new Uint8Array(0);

  /** Per plant. */
  private kinds = new Uint8Array(0);
  private px = new Float32Array(0);
  private py = new Float32Array(0);
  private pz = new Float32Array(0);
  private radius = new Float32Array(0);
  private reach0 = new Float32Array(0);
  private reach1 = new Float32Array(0);
  private reach2 = new Float32Array(0);

  private horizon = 1100;
  /** `FloraPlan.farther`: pictures only, nothing more is planted for it. */
  private farther = 1;
  private readonly owned: { dispose(): void }[] = [];
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly sphere = new Sphere();
  private readonly right = new Vector3();
  private readonly up = new Vector3();

  constructor() {
    this.root.name = 'Vegetation';
    // Visibility is decided here, plant by plant.
    this.root.userData.alwaysVisible = true;
  }

  async load(ctx: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    this.ctx = ctx;
    const { assets, quality, renderer, scene, path, terrain, sunDirection, world } = ctx;
    const plants = (this.plants = world.flora.plants);
    this.horizon = quality.level === 'low' ? 620 : quality.level === 'medium' ? 900 : 1150;
    this.farther = world.flora.farther ?? 1;
    this.uniforms.uSunDir.value = sunDirection;

    const picture = (path: string, srgb: boolean): Promise<Texture | null> => assets.texture(path, { srgb, repeat: false, anisotropy: 4 });
    const names = [...new Set(plants.map((k) => k.atlas))];
    // The finest level of the relief shows from a few metres away at most: only Ultra loads it.
    const relief = quality.level === 'ultra' ? 2048 : 1024;
    const [atlases, models] = await Promise.all([
      Promise.all(names.map((name) => Promise.all([picture(`${name}_albedo.webp`, true), picture(assets.sized(`${name}_surface.webp`, relief), false)]))),
      Promise.all(plants.map((k) => loadPlant(assets, k))),
    ]);
    onProgress?.(0.3);
    const flat = this.flatTextures();
    const sets = new Map(names.map((name, i) => [name, { albedo: atlases[i][0] ?? flat.albedo, surface: atlases[i][1] ?? flat.surface, real: !!atlases[i][0] }]));
    // Models look for their leaves in an atlas; without either of them, plain shapes take their place.
    const levels = plants.map((k, i) => (sets.get(k.atlas)!.real ? models[i] : null));
    const geometries = plants.map((k, i) => levels[i] ?? standIn(k));
    const shapes: PlantShape[] = geometries.map((g) => measurePlant(g[0], g[1]));
    // Every picture goes to the graphics card in a turn of its own.
    for (const { albedo } of sets.values()) {
      await breathe();
      renderer.initTexture(albedo);
    }

    const pictured = plants.flatMap((k, i) => (k.picture ? [i] : []));
    // Without a kind that turns into a picture there is nothing to photograph, and a shader for no pictures does not compile.
    const atlas = (this.atlas = pictured.length ? await inSteps(takingPictures(
      renderer,
      pictured.map((k) => ({ geometry: geometries[k][0], albedo: levels[k] ? sets.get(plants[k].atlas)!.albedo : flat.albedo, glow: plants[k].glow })),
      quality.level === 'low' ? 1024 : 2048,
    )) : null);
    this.hasPicture = Uint8Array.from(plants, (k) => (k.picture ? 1 : 0));
    onProgress?.(0.42);
    await breathe();

    const { flora, landmarks, streams } = world;
    // Unless the plan says otherwise, nothing grows through signs, houses and brooks.
    const plan = flora.keepClear ? flora : { ...flora, keepClear: [...(landmarks ? keepClear(landmarks, path) : []), ...(streams ? brookBeds(streams) : [])] };
    const field = await inSteps(RoadField.made(path, this.horizon + FIELD_MARGIN));
    const placement = new Placement({
      plan, path, terrain, sunDirection, shaded: !!world.weather?.shade, water: !!world.water, density: quality.floraDensity, range: this.horizon, field, shapes,
    });
    const planted = await placement.run((f) => onProgress?.(0.42 + 0.5 * f));
    await inSteps(this.settle(planted.count, (i) => planted.kinds[i], (i, f) => planted.get(i, f), pictured));

    const smoothEdges = quality.msaa > 0;
    const material = (set: { albedo: Texture; surface: Texture }): Material => {
      const m = createFoliageMaterial(this.uniforms, { ...set, smoothEdges, gust: true });
      this.owned.push(m);
      return m;
    };
    const materials = new Map([...sets].map(([name, set]) => [name, material(set)]));
    const plain = levels.some((l) => !l) ? material(flat) : null;
    const totals = new Uint32Array(plants.length);
    for (let i = 0; i < this.kinds.length; i++) totals[this.kinds[i]]++;
    plants.forEach((k, i) => {
      for (let level = 0; level < 3; level++) {
        const most = Math.min(totals[i], CROWDS[level]);
        this.crowds.push(most ? this.crowd(geometries[i][level], levels[i] ? materials.get(k.atlas)! : plain!, most, 1 + level, k.name) : null);
      }
    });
    if (atlas) this.addPictures(atlas, smoothEdges, quality.level === 'low' ? 1 : 2);

    this.sun = null;
    scene.traverse((object) => {
      const light = object as DirectionalLight;
      if (light.isDirectionalLight && light.castShadow) this.sun = light;
    });
    scene.add(this.root);
    onProgress?.(1);
  }

  /** The plants far away and the shadows of all of them. */
  private addPictures(atlas: ImpostorAtlas, smoothEdges: boolean, steps: 1 | 2): void {
    const quad = createQuad();
    this.owned.push(quad);
    const far = createImpostorMaterial(this.uniforms, atlas, smoothEdges, steps);
    this.owned.push(far);
    this.pictures = this.crowd(quad, far, 70000, 5, 'pictures');
    this.pictures.mesh.receiveShadow = false;

    // Pictures turned to the sun; they exist in the shadow pass only.
    // Two-sided, because three.js turns the side of the depth material round.
    const nothing = new MeshBasicMaterial({ side: DoubleSide });
    const depth = createImpostorShadowMaterial(this.uniforms, atlas);
    this.owned.push(nothing, depth);
    this.shadows = this.crowd(quad, nothing, 9000, 0, 'shadows');
    const { mesh } = this.shadows;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.customDepthMaterial = depth;
    mesh.visible = true;
    mesh.onBeforeShadow = () => { mesh.geometry.instanceCount = this.shadowCount; };
    mesh.onAfterShadow = () => { mesh.geometry.instanceCount = 0; };
    mesh.onBeforeRender = () => { mesh.geometry.instanceCount = 0; };
    mesh.geometry.instanceCount = 0;
  }

  /** Counts of what the last frame drew, for tests and tuning. */
  get counts(): { near: number; middle: number; far: number; pictures: number; shadows: number; triangles: number; calls: number; plants: number } {
    const out = { near: 0, middle: 0, far: 0, pictures: this.pictures?.count ?? 0, shadows: this.shadowCount, triangles: 0, calls: 0, plants: this.kinds.length };
    this.crowds.forEach((c, i) => {
      if (!c || !c.count) return;
      out[(['near', 'middle', 'far'] as const)[i % 3]] += c.count;
      out.triangles += (c.mesh.geometry.index!.count / 3) * c.count;
      out.calls++;
    });
    out.triangles += (out.pictures + out.shadows) * 2;
    if (this.pictures) out.calls += 2;
    return out;
  }

  // ---------------------------------------------------------------- setting up

  private flatTextures(): { albedo: Texture; surface: Texture } {
    const pixel = (r: number, g: number, b: number, a: number, srgb: boolean): Texture => {
      const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1, RGBAFormat, UnsignedByteType);
      if (srgb) t.colorSpace = SRGBColorSpace;
      t.needsUpdate = true;
      this.owned.push(t);
      return t;
    };
    return { albedo: pixel(72, 88, 44, 255, true), surface: pixel(128, 128, 170, 190, false) };
  }

  /** Sorts the plants into cells and writes them into the table. */
  private *settle(count: number, kindOf: (i: number) => number, value: (i: number, f: F) => number, pictured: readonly number[]): Steps<void> {
    const { quality } = this.ctx!;
    const random = createRandom(20261);
    const cellOf = new Map<number, number[]>();
    for (let i = 0; i < count; i++) {
      if ((i & 8191) === 8191) yield;
      const key = (Math.floor(value(i, F.X) / CELL) + 2048) * 4096 + Math.floor(value(i, F.Z) / CELL) + 2048;
      const list = cellOf.get(key);
      if (list) list.push(i);
      else cellOf.set(key, [i]);
    }
    const table = createPlantTable(count);
    this.kinds = new Uint8Array(count);
    for (const name of ['px', 'py', 'pz', 'radius', 'reach0', 'reach1', 'reach2'] as const) this[name] = new Float32Array(count);
    const n = cellOf.size;
    const cells: Cells = { start: new Uint32Array(n + 1), pictured: new Uint32Array(n), sphere: new Float32Array(n * 4), reach: new Float32Array(n), count: n };
    const record: PlantRecord = {
      x: 0, y: 0, z: 0, scale: 1, yaw: 0, stretch: 1, sun: 1, sky: 1, r: 1, g: 1, b: 1, phase: 0, slopeX: 0, slopeZ: 0, leanX: 0, leanZ: 0, variant: 255, ground: 0,
    };
    let id = 0;
    let c = 0;
    for (const list of cellOf.values()) {
      if ((c & 7) === 7) yield;
      cells.start[c] = id;
      const rank = new Map(list.map((i) => [i, (this.hasPicture[kindOf(i)] ? (this.plants[kindOf(i)].filler ? 1 : 0) : 2) + random()]));
      list.sort((a, b) => rank.get(a)! - rank.get(b)!);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const i of list) {
        const kind = kindOf(i);
        const k = this.plants[kind];
        const isTree = k.habit === 'tree';
        const scale = value(i, F.Scale);
        record.x = value(i, F.X); record.y = value(i, F.Y); record.z = value(i, F.Z);
        record.scale = scale; record.yaw = value(i, F.Yaw); record.stretch = value(i, F.Stretch);
        record.sun = value(i, F.Sun); record.sky = value(i, F.Sky);
        record.r = value(i, F.R); record.g = value(i, F.G); record.b = value(i, F.B); record.phase = value(i, F.Phase);
        record.slopeX = value(i, F.SlopeX); record.slopeZ = value(i, F.SlopeZ); record.leanX = value(i, F.LeanX); record.leanZ = value(i, F.LeanZ);
        record.variant = pictured.indexOf(kind) & 255;
        record.ground = value(i, F.Ground);
        writePlant(table.data, table.floats, id, record);
        const r = k.radius * scale;
        const y = record.y + k.middle * scale;
        this.kinds[id] = kind;
        this.px[id] = record.x;
        this.py[id] = y;
        this.pz[id] = record.z;
        this.radius[id] = r;
        // Trees behind the first rows are half hidden: they get by with less detail.
        const hidden = 1 + (isTree ? 0.75 : 0.3) * Math.min(1, Math.max(0, (value(i, F.Off) - 13) / 30));
        const size = Math.min(1.35, Math.max(0.65, 0.4 + 0.6 * scale)) / hidden;
        const last = isTree ? quality.treeMeshDistance / k.reach[2] : quality.lodScale;
        // The trees at the start are most of the plants of a frame; on Low they lose their finer branches a little earlier.
        const lod = quality.lodScale * (isTree && quality.level === 'low' ? 0.78 : 1);
        this.reach0[id] = k.reach[0] * lod * size;
        this.reach1[id] = k.reach[1] * lod * size;
        this.reach2[id] = Math.max(k.reach[2] * last * size, this.reach1[id] * 1.25);
        cells.reach[c] = Math.max(cells.reach[c], this.reach2[id]);
        if (this.hasPicture[kind]) cells.pictured[c]++;
        x0 = Math.min(x0, record.x - r); x1 = Math.max(x1, record.x + r);
        y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r);
        z0 = Math.min(z0, record.z - r); z1 = Math.max(z1, record.z + r);
        id++;
      }
      cells.sphere[c * 4] = (x0 + x1) / 2;
      cells.sphere[c * 4 + 1] = (y0 + y1) / 2;
      cells.sphere[c * 4 + 2] = (z0 + z1) / 2;
      cells.sphere[c * 4 + 3] = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
      c++;
    }
    cells.start[c] = id;
    this.cells = cells;
    this.uniforms.uPlants.value = table.texture;
    this.owned.push(table.texture);
  }

  private crowd(source: BufferGeometry, material: Material, most: number, order: number, name: string): Crowd {
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(source.index);
    for (const [key, a] of Object.entries(source.attributes)) geometry.setAttribute(key, a as BufferAttribute);
    const list = new Uint32Array(most);
    const attribute = new InstancedBufferAttribute(list, 1);
    attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aPlant', attribute);
    geometry.instanceCount = 0;
    const mesh = new Mesh(geometry, material);
    mesh.name = `flora ${name} ${order}`;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    mesh.visible = false;
    this.root.add(mesh);
    this.owned.push(geometry);
    return { mesh, list, attribute, count: 0 };
  }

  // ---------------------------------------------------------------- every frame

  update(dt: number, view: WorldView): void {
    const { cells, ctx, uniforms, pictures } = this;
    if (!cells?.count || !ctx) return;
    const { camera } = view;
    // Gusts wander: the wind freshens and dies down over half a minute.
    const wind = uniforms.uWind.value;
    wind.w = (wind.w + Math.min(dt, 0.1)) % 3600;
    wind.z = 0.42 + 0.2 * Math.sin(wind.w * 0.21) + 0.12 * Math.sin(wind.w * 0.53 + 1.3) + 0.55 * (view.gale ?? 0);
    const speed = Math.min(1.3, Math.abs(view.playerSpeed) / 75);
    uniforms.uGust.value.set(view.playerPosition.x, view.playerPosition.y, view.playerPosition.z, 0.95 * speed * speed);
    const heading = ctx.path.lookup(ctx.path.heading, view.playerS);
    uniforms.uGustDir.value.set(-Math.sin(heading), -Math.cos(heading), 0, 0);

    camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix, camera.coordinateSystem, camera.reversedDepth);
    for (const c of this.crowds) if (c) c.count = 0;
    const eye = camera.position;
    this.choose(eye.x, eye.y, eye.z);
    for (const c of this.crowds) if (c) flush(c);
    if (pictures) flush(pictures);
    this.cast();
  }

  /** Sorts everything in view into the lists of its level. */
  private choose(ex: number, ey: number, ez: number): void {
    const { crowds, frustum, sphere } = this;
    const horizon = this.horizon * this.farther;
    const { start, pictured, sphere: bounds, reach, count } = this.cells!;
    const { kinds, px, py, pz, radius, reach0, reach1, reach2, hasPicture } = this;
    const list = this.pictures?.list ?? NONE;
    const room = list.length;
    let total = 0;
    const planes = frustum.planes;
    for (let c = 0; c < count; c++) {
      const cx = bounds[c * 4];
      const cy = bounds[c * 4 + 1];
      const cz = bounds[c * 4 + 2];
      const cr = bounds[c * 4 + 3];
      const away = Math.sqrt((cx - ex) ** 2 + (cy - ey) ** 2 + (cz - ez) ** 2);
      if (away - cr > horizon) continue;
      sphere.center.set(cx, cy, cz);
      sphere.radius = cr;
      if (!frustum.intersectsSphere(sphere)) continue;
      const first = start[c];
      const stop = start[c + 1];
      const meshes = reach[c] * (1 + BLEND);
      if (away - cr > meshes) {
        // Nothing here has a mesh any more: pictures only, fewer of them with the distance.
        const all = pictured[c];
        if (!all) continue;
        const wanted = farPlants(all, away, horizon);
        const whole = Math.min(all, Math.floor(wanted));
        const arrived = arriving(away - cr, meshes);
        if (total + all > room) break;
        for (let i = first; i < first + whole; i++) list[total++] = i | SHOWN;
        if (whole < all) list[total++] = (first + whole) | (Math.floor(Math.max(wanted - whole, arrived) * 1000) << ID_BITS);
        if (arrived > 0) {
          const faint = Math.floor(arrived * 1000) << ID_BITS;
          for (let i = first + whole + 1; i < first + all; i++) list[total++] = i | faint;
        }
        continue;
      }
      for (let i = first; i < stop; i++) {
        const x = px[i];
        const y = py[i];
        const z = pz[i];
        const r = radius[i];
        let seen = true;
        for (let k = 0; k < 5; k++) {
          const p = planes[k];
          if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) {
            seen = false;
            break;
          }
        }
        if (!seen) continue;
        const d = Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2);
        const base = kinds[i] * 3;
        const a = reach0[i];
        const b = reach1[i];
        const e = reach2[i];
        if (d < b * (1 + BLEND)) {
          if (d < a * (1 - BLEND)) push(crowds[base]!, i | SHOWN);
          else if (d < a * (1 + BLEND)) {
            const t = Math.floor(((d / a - 1) / BLEND + 1) * 511);
            push(crowds[base]!, (i | (t << ID_BITS) | ABOVE) >>> 0);
            push(crowds[base + 1]!, i | (t << ID_BITS));
          } else if (d < b * (1 - BLEND)) push(crowds[base + 1]!, i | SHOWN);
          else {
            const t = Math.floor(((d / b - 1) / BLEND + 1) * 511);
            push(crowds[base + 1]!, (i | (t << ID_BITS) | ABOVE) >>> 0);
            push(crowds[base + 2]!, i | (t << ID_BITS));
          }
        } else if (d < e * (1 - BLEND)) push(crowds[base + 2]!, i | SHOWN);
        else if (d < e * (1 + BLEND)) {
          const t = Math.floor(((d / e - 1) / BLEND + 1) * 511);
          push(crowds[base + 2]!, (i | (t << ID_BITS) | ABOVE) >>> 0);
          if (hasPicture[kinds[i]] && total < room) list[total++] = i | (t << ID_BITS);
        } else if (hasPicture[kinds[i]] && total < room) list[total++] = i | SHOWN;
      }
    }
    if (this.pictures) this.pictures.count = total;
  }

  /** Picks the plants whose shadow can fall into the shadow map. */
  private cast(): void {
    const { sun, shadows } = this;
    this.shadowCount = 0;
    if (!sun || !shadows || !sun.castShadow || !sun.visible) return;
    const box = sun.shadow.camera;
    const light = this.uniforms.uSunDir.value;
    this.right.set(light.z, 0, -light.x).normalize();
    this.up.crossVectors(light, this.right);
    const { right, up } = this;
    const at = sun.target.position;
    const w = (box.right - box.left) / 2;
    const h = (box.top - box.bottom) / 2;
    const { start, pictured, sphere: bounds, count } = this.cells!;
    const { px, py, pz, radius } = this;
    const { list } = shadows;
    let n = 0;
    for (let c = 0; c < count && n < list.length; c++) {
      const dx = bounds[c * 4] - at.x;
      const dy = bounds[c * 4 + 1] - at.y;
      const dz = bounds[c * 4 + 2] - at.z;
      const r = bounds[c * 4 + 3];
      if (Math.abs(dx * right.x + dz * right.z) > w + r || Math.abs(dx * up.x + dy * up.y + dz * up.z) > h + r) continue;
      const depth = dx * light.x + dy * light.y + dz * light.z;
      if (depth > 240 || depth < -160) continue;
      const stop = start[c] + pictured[c];
      for (let i = start[c]; i < stop && n < list.length; i++) {
        const x = px[i] - at.x;
        const y = py[i] - at.y;
        const z = pz[i] - at.z;
        const q = radius[i];
        if (Math.abs(x * right.x + z * right.z) < w + q && Math.abs(x * up.x + y * up.y + z * up.z) < h + q) list[n++] = i | SHOWN;
      }
    }
    this.shadowCount = n;
    shadows.attribute.clearUpdateRanges();
    if (n) {
      shadows.attribute.addUpdateRange(0, n);
      shadows.attribute.needsUpdate = true;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.clear();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.atlas?.colour.dispose();
    this.atlas?.data.dispose();
    this.atlas = null;
    this.crowds.length = 0;
    this.pictures = this.shadows = null;
    this.cells = null;
    this.ctx = null;
    this.sun = null;
  }
}

/** How many of the `all` plants with a picture a cell shows from afar; what is behind the comma is the last one, fading. */
export function farPlants(all: number, away: number, horizon: number): number {
  const spare = Math.min(1, (CELL * CELL) / all / (9.5 + away * 0.058 + Math.max(0, away - 700) * 0.1));
  return all * spare * Math.min(1, Math.max(0, (horizon - away) / (horizon * 0.16)));
}

/** 0..1 how far the plants a cell leaves out from afar have faded in; all are there when its first mesh appears, `meshes` metres away. */
export function arriving(away: number, meshes: number): number {
  return Math.min(1, Math.max(0, 1 - (away / meshes - 1) / ARRIVE));
}

function push(crowd: Crowd, value: number): void {
  if (crowd.count < crowd.list.length) crowd.list[crowd.count++] = value;
}

function flush(crowd: Crowd): void {
  const { mesh, attribute, count } = crowd;
  mesh.visible = count > 0;
  mesh.geometry.instanceCount = count;
  if (!count) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count);
  attribute.needsUpdate = true;
}
