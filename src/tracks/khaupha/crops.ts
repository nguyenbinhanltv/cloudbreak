import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Sphere, Vector3,
  type Material, type MeshStandardMaterial, type Texture,
} from 'three';
import type { LocalText } from '../../i18n';
import { valueNoise } from '../../world/road/noise';
import { createFoliageMaterial, createFoliageUniforms, createPlantTable, ID_BITS, swap, writePlant, type PlantRecord } from '../../world/shaders/foliage';
import { pick } from '../../world/shaders/foliagePlants';
import { terraces } from '../../world/shaders/foliageSets/terraces';
import type { TerrainQuery, WorldContext, WorldView } from '../../world/types';
import type { RoadPath } from '../../world/RoadPath';
import type { AssetManager } from '../../core/AssetManager';
import type { Extra } from '../world';
import { clearDesk, eastward, edgeDistance, fillField, inside, PATCH, type CropField, type Ground2 } from './cropFields';
import { CROP_GUST, createCropWind, type CropWind } from './cropWind';

/**
 * The rice of the near fields, planted hill by hill.
 *
 * A field is a level bed with an outline and a crop (`CropField`); `fillField` lays patches of 1.2 m into it, row beside row along the
 * bund. Every patch is one row in a table on the graphics card, as for all plants (VegetationSystem), but with four levels of
 * detail, a wind that runs over the fields in waves, and an end that nobody sees: from 30 m on the skin of the fields
 * (`terraceShader.ts`) rises between the plants, and behind it they go one by one. The grass of the bunds comes the same way.
 */

/** The crown of a bund: its middle line and the height of its top. */
export interface BundLine { line: readonly Ground2[]; y: number }

export interface CropPlan {
  /** The planted beds within about 60 m of the road. The land knows them, so they may be worked out when it is there. */
  fields: readonly CropField[] | ((path: RoadPath, terrain: TerrainQuery) => readonly CropField[]);
  /** Bunds that carry grass, one tuft strip after the other. */
  bunds?: readonly BundLine[] | (() => readonly BundLine[]);
  /** Single rows of ripe rice: middle of the row, height of the ground and room across it at every corner. */
  rows?: () => readonly { x: readonly number[]; z: readonly number[]; y: readonly number[]; width: readonly number[] }[];
  /** Shared with the skin of the far fields. */
  wind?: CropWind;
}

const enum Kind { Gold, Green, Stubble, Sheaf, Bund }
const KINDS = pick(terraces, 'lua_chin', 'lua_xanh', 'goc_ra', 'lua_bo', 'co_bo');

/** Metres at which each level ends, before the quality setting. The last one also thins out over its last fifth. */
const REACH: readonly (readonly number[])[] = [[15, 30, 54, 84], [15, 30, 54, 84], [11, 24, 46, 78], [16, 36, 80, 170], [9, 19, 32, 48]];
/** Most patches of one kind that a level can show at a time. */
const MOST = [700, 2200, 6000, 12000] as const;
const LEVELS = 4;
const CELL = 14;
/** The pictures of the patches hold shadow between the stalks: this brings each kind back to the colour a field has from above. */
const LIFT: Record<Kind, readonly [number, number, number]> = {
  [Kind.Gold]: [1.28, 1.27, 1.2], [Kind.Green]: [1.16, 1.12, 1.05], [Kind.Stubble]: [1.08, 1.1, 1.05], [Kind.Sheaf]: [1.12, 1.14, 1.05], [Kind.Bund]: [1, 1, 1],
};
const BLEND = 0.08;
const SHOWN = (1023 << ID_BITS) >>> 0;
const ABOVE = 0x80000000;
const RADIUS = [1.15, 1.1, 0.9, 0.95, 0.75];

interface Planted { x: number; y: number; z: number; yaw: number; kind: Kind; size: number; tall: number; r: number; g: number; b: number; sun: number }
interface Crowd { mesh: Mesh<InstancedBufferGeometry, Material>; list: Uint32Array; attribute: InstancedBufferAttribute; count: number }

export class Crops implements Extra {
  readonly label: LocalText = { en: 'Planting the rice', vi: 'Cấy lúa trên ruộng bậc thang' };
  readonly weight = 0.05;
  readonly root = new Group();
  readonly wind: CropWind;
  /** Shows every patch in this one level, for judging the levels. */
  only: number | null = null;
  private readonly uniforms = createFoliageUniforms();
  private readonly crowds: (Crowd | null)[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly sphere = new Sphere();
  private kinds = new Uint8Array(0);
  /** x, y, z of the middle of each patch and the factor on its switch distances. */
  private at = new Float32Array(0);
  private start = new Uint32Array(1);
  private bounds = new Float32Array(0);
  private scale = 1;

  constructor(private readonly plan: CropPlan) {
    this.wind = plan.wind ?? createCropWind();
    this.root.name = 'Crops';
    this.root.userData.alwaysVisible = true;
  }

  async load({ assets, quality, scene, path, terrain, sunDirection }: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    this.uniforms.uSunDir.value = sunDirection;
    this.scale = quality.lodScale;
    const last = REACH[0][3] * this.scale;
    this.wind.uCropRise.value.set(0.3, last * 0.34, last * 0.7, 0.88);
    const atlases = [...new Set(KINDS.map((k) => k.atlas))];
    const picture = (path: string, srgb: boolean): Promise<Texture | null> => assets.texture(path, { srgb, repeat: false, anisotropy: 4 });
    // As with all other plants (VegetationSystem): only Ultra loads the finest level of the relief.
    const relief = quality.level === 'ultra' ? 2048 : 1024;
    const [pictures, models] = await Promise.all([
      Promise.all(atlases.map((a) => Promise.all([picture(`${a}_albedo.webp`, true), picture(assets.sized(`${a}_surface.webp`, relief), false)]))),
      Promise.all(KINDS.map((k) => loadLevels(assets, k.name, k.model))),
    ]);
    onProgress?.(0.4);
    // Without its pictures a field stays what the land shows: soil, or the skin.
    const materials = pictures.map(([albedo, surface]) => (albedo && surface ? this.material(albedo, surface, quality.msaa > 0) : null));
    if (!materials[0]) return;
    const fields = typeof this.plan.fields === 'function' ? this.plan.fields(path, terrain) : this.plan.fields;
    this.plant(fields, besideRoad(path, REACH[0][3] * this.scale * 1.08 + 5));
    clearDesk();
    onProgress?.(0.9);
    const totals = KINDS.map(() => 0);
    for (const k of this.kinds) totals[k]++;
    models.forEach((levels, kind) => {
      const material = materials[atlases.indexOf(KINDS[kind].atlas)];
      for (let level = 0; level < LEVELS; level++) {
        const most = levels && material ? Math.min(totals[kind], MOST[level]) : 0;
        this.crowds.push(most ? this.crowd(levels![level], material!, most, `${KINDS[kind].name} ${level}`, 1 + level) : null);
      }
    });
    scene.add(this.root);
    onProgress?.(1);
  }

  /** Lays all patches and writes them into the table, sorted by cells. */
  private plant(fields: readonly CropField[], near: (x: number, z: number) => boolean): void {
    const patches: Planted[] = [];
    for (const [n, field] of fields.entries()) {
      const random = randomOf(field.seed ?? n * 7919 + Math.round(field.outline[0][0] * 31 + field.outline[0][1] * 17));
      // Each field has its own week of ripeness and its own seed rice.
      const warm = (random() - 0.5) * 0.12;
      const light = 0.95 + random() * 0.11;
      const sun = field.sun ?? 1;
      const sheaves = field.crop === 'cut' && (field.sheaves ?? random() < 0.34);
      fillField(field, ({ x, y, z, yaw, size }) => {
        const slow = valueNoise(x * 0.09 + 11, z * 0.09 + 5) - 0.5;
        const spot = valueNoise(x * 0.45 + 3, z * 0.45 + 71) - 0.5;
        const k = light * (1 + slow * 0.16 + (random() - 0.5) * 0.09);
        const w = warm + slow * 0.12 + spot * 0.08;
        let kind = Kind.Stubble;
        let [r, g, b] = [k * (1 + w), k, k * (1 - w)];
        let tall = 1;
        if (field.crop === 'gold') {
          kind = Kind.Gold;
          tall = 0.98 + slow * 0.14 + (random() - 0.5) * 0.06;
        } else if (field.crop === 'green') {
          kind = Kind.Green;
          tall = 0.94 + slow * 0.12 + (random() - 0.5) * 0.06;
        } else if (field.crop === 'half') {
          // Half ripe: gold comes in from the drier side, patch by patch.
          kind = random() < 0.42 + slow * 1.3 ? Kind.Gold : Kind.Green;
          if (kind === Kind.Gold) { r *= 0.93; g *= 1.03; b *= 0.95; } else { r *= 1.3; g *= 1.08; b *= 0.82; }
          tall = 0.97 + slow * 0.12 + (random() - 0.5) * 0.06;
        }
        // On the brightness of the crop skin that covers the same fields from further away.
        const lift = LIFT[kind];
        patches.push({ x, y: y - 0.01, z, yaw, kind, size, tall, r: r * lift[0], g: g * lift[1], b: b * lift[2], sun });
      }, undefined, near);
      if (sheaves) this.stand(field, random, patches, light);
    }
    const bunds = typeof this.plan.bunds === 'function' ? this.plan.bunds() : this.plan.bunds ?? [];
    for (const bund of bunds) this.edge(bund, patches);
    for (const row of this.plan.rows?.() ?? []) this.row(row, patches);
    const cellOf = new Map<number, number[]>();
    patches.forEach((p, i) => {
      const key = (Math.floor(p.x / CELL) + 4096) * 8192 + Math.floor(p.z / CELL) + 4096;
      const list = cellOf.get(key);
      if (list) list.push(i);
      else cellOf.set(key, [i]);
    });
    const count = patches.length;
    const table = createPlantTable(Math.max(1, count));
    this.owned.push(table.texture);
    this.uniforms.uPlants.value = table.texture;
    this.kinds = new Uint8Array(count);
    this.at = new Float32Array(count * 4);
    this.start = new Uint32Array(cellOf.size + 1);
    this.bounds = new Float32Array(cellOf.size * 4);
    const random = randomOf(4711);
    const record: PlantRecord = { x: 0, y: 0, z: 0, scale: 1, yaw: 0, stretch: 1, sun: 1, sky: 1, r: 1, g: 1, b: 1, phase: 0, slopeX: 0, slopeZ: 0, leanX: 0, leanZ: 0, variant: 255, ground: 0 };
    let id = 0;
    let c = 0;
    for (const list of cellOf.values()) {
      this.start[c] = id;
      let y0 = Infinity, y1 = -Infinity, x = 0, z = 0;
      for (const i of list) {
        const p = patches[i];
        Object.assign(record, { x: p.x, y: p.y, z: p.z, scale: p.size, yaw: p.yaw, stretch: p.tall / p.size, r: p.r, g: p.g, b: p.b, sun: p.sun, phase: random() });
        writePlant(table.data, table.floats, id, record);
        this.kinds[id] = p.kind;
        this.at.set([p.x, p.y + 0.5, p.z, 0.94 + random() * 0.12], id * 4);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y + 1.2);
        x += p.x / list.length;
        z += p.z / list.length;
        id++;
      }
      let r = 0;
      for (const i of list) r = Math.max(r, Math.hypot(patches[i].x - x, patches[i].z - z) + 0.95);
      this.bounds.set([x, (y0 + y1) / 2, z, Math.hypot(r, (y1 - y0) / 2)], c * 4);
      c++;
    }
    this.start[c] = id;
  }

  /** One plant patch after the other along a narrow step. */
  private row({ x, z, y, width }: ReturnType<NonNullable<CropPlan['rows']>>[number], patches: Planted[]): void {
    const random = randomOf(Math.round(x[0] * 41 + z[0] * 83));
    const lift = LIFT[Kind.Gold];
    let rest = 0.3;
    for (let i = 0; i + 1 < x.length; i++) {
      const [dx, dz] = [x[i + 1] - x[i], z[i + 1] - z[i]];
      const l = Math.hypot(dx, dz);
      while (rest < l) {
        const t = rest / l;
        const size = Math.min(0.9, (width[i] + (width[i + 1] - width[i]) * t) * 0.62 + 0.24);
        rest += PATCH * size * 0.86;
        if (size < 0.38) continue;
        const [px, pz] = [x[i] + dx * t, z[i] + dz * t];
        const slow = valueNoise(px * 0.09 + 11, pz * 0.09 + 5) - 0.5;
        const k = 0.98 + slow * 0.2 + (random() - 0.5) * 0.12;
        patches.push({
          x: px, z: pz, y: y[i] + (y[i + 1] - y[i]) * t - 0.04, yaw: eastward(Math.atan2(-dz, dx)) + (random() - 0.5) * 0.12, kind: Kind.Gold,
          size, tall: 0.74 + slow * 0.16 + random() * 0.08, r: k * (1 + slow * 0.12) * lift[0], g: k * lift[1], b: k * (1 - slow * 0.12) * lift[2], sun: 1,
        });
      }
      rest -= l;
    }
  }

  /** Grass along the crown of a bund: strips of 1.2 m end to end, now and then a bare spot where people step over. */
  private edge({ line, y }: BundLine, patches: Planted[]): void {
    const random = randomOf(Math.round(line[0][0] * 53 + line[0][1] * 97));
    let rest = 0.3 + random() * 0.6;
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i];
      const dx = line[i + 1][0] - ax;
      const dz = line[i + 1][1] - az;
      const l = Math.hypot(dx, dz);
      for (; rest < l; rest += 1.02 + random() * 0.24) {
        if (random() < 0.05) continue;
        const x = ax + (dx * rest) / l;
        const z = az + (dz * rest) / l;
        const slow = valueNoise(x * 0.07 + 41, z * 0.07 + 15);
        const k = 0.86 + random() * 0.24;
        // Dry on the noses, fresh in the hollows.
        const dry = Math.max(0, slow * 1.5 - 0.55);
        patches.push({
          x, y, z, yaw: Math.atan2(-dz, dx) + (random() < 0.5 ? Math.PI : 0) + (random() - 0.5) * 0.24, kind: Kind.Bund, size: 0.92 + random() * 0.2, tall: 0.72 + random() * 0.6,
          r: k * (1 + 0.65 * dry), g: k * (1 + 0.16 * dry), b: k, sun: 1,
        });
      }
      rest -= l;
    }
  }

  /** Sheaves in threes on a cut field, one group for 25 m², in crooked lines. */
  private stand(field: CropField, random: () => number, patches: Planted[], light: number): void {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of field.outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let z = z0 + 2; z < z1; z += 4.6) {
      for (let x = x0 + 2 + random() * 2; x < x1; x += 4.4 + random() * 2.2) {
        const px = x + (random() - 0.5) * 1.6;
        const pz = z + (random() - 0.5) * 1.8;
        if (!inside(field.outline, px, pz) || edgeDistance(field.outline, px, pz) < 0.9) continue;
        const k = light * (0.92 + random() * 0.16);
        patches.push({ x: px, y: (typeof field.y === 'number' ? field.y : field.y(px, pz)) - 0.02, z: pz, yaw: random() * Math.PI * 2, kind: Kind.Sheaf, size: 0.9 + random() * 0.18, tall: 0.95, r: k * 1.03, g: k, b: k * 0.96, sun: field.sun ?? 1 });
      }
    }
  }

  /** The leaf material of the engine; the gust bends what it placed and lightens it. */
  private material(albedo: Texture, surface: Texture, smoothEdges: boolean): MeshStandardMaterial {
    const material = createFoliageMaterial(this.uniforms, { albedo, surface, smoothEdges, gust: false });
    material.name = 'crops';
    const leaves = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      leaves.call(material, shader, renderer);
      shader.uniforms.uCropWind = this.wind.uCropWind;
      let v = shader.vertexShader;
      v = swap(v, 'varying vec2 vLeafUv;', `varying vec2 vLeafUv;\n${CROP_GUST}`);
      v = swap(v, 'transformed = plantMotion( transformed + plant.at, plant, aShade );', `transformed = plantMotion( transformed + plant.at, plant, aShade );
	// Read a little downwind of the foot, where the ears are, so that a wave has a soft front inside a patch.
	float gust = cropGust( transformed.xz );
	float press = gust * aShade.g * aShade.g;
	transformed.xz += uCropWind.xy * ( press * 0.34 );
	transformed.y -= press * 0.13;`);
      v = swap(v, 'vTint = plant.tint;', 'vTint = plant.tint * ( 1.0 + gust * aShade.g * vec3( 0.34, 0.32, 0.26 ) );');
      shader.vertexShader = v;
    };
    material.customProgramCacheKey = () => `crops${smoothEdges ? 1 : 0}`;
    this.owned.push(material);
    return material;
  }

  private crowd(source: BufferGeometry, material: Material, most: number, name: string, order: number): Crowd {
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(source.index);
    for (const [key, a] of Object.entries(source.attributes)) geometry.setAttribute(key, a as BufferAttribute);
    const list = new Uint32Array(most);
    const attribute = new InstancedBufferAttribute(list, 1);
    attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aPlant', attribute);
    geometry.instanceCount = 0;
    const mesh = new Mesh(geometry, material);
    mesh.name = `crops ${name}`;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    mesh.visible = false;
    this.root.add(mesh);
    this.owned.push(geometry);
    return { mesh, list, attribute, count: 0 };
  }

  update(dt: number, { camera }: WorldView): void {
    const { crowds, frustum, sphere, at, kinds, start, bounds, scale } = this;
    const wave = this.wind.uCropWind.value;
    wave.w = (wave.w + Math.min(dt, 0.1)) % 3600;
    wave.z = 0.8 + 0.2 * Math.sin(wave.w * 0.19);
    const breath = this.uniforms.uWind.value;
    breath.set(wave.x, wave.y, 0.3 + 0.08 * Math.sin(wave.w * 0.4), wave.w);
    if (!kinds.length) return;
    camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(this.matrix, camera.coordinateSystem, camera.reversedDepth);
    for (const c of crowds) if (c) c.count = 0;
    const { x: ex, y: ey, z: ez } = camera.position;
    const planes = frustum.planes;
    const most = REACH[Kind.Sheaf][3] * scale;
    for (let c = 0; c + 1 < start.length; c++) {
      const [cx, cy, cz, cr] = [bounds[c * 4], bounds[c * 4 + 1], bounds[c * 4 + 2], bounds[c * 4 + 3]];
      const far = most + cr;
      if ((cx - ex) ** 2 + (cz - ez) ** 2 > far * far) continue;
      sphere.center.set(cx, cy, cz);
      sphere.radius = cr;
      if (!frustum.intersectsSphere(sphere)) continue;
      for (let i = start[c]; i < start[c + 1]; i++) {
        const [x, y, z] = [at[i * 4], at[i * 4 + 1], at[i * 4 + 2]];
        const kind = kinds[i];
        const reach = REACH[kind];
        const d = Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2);
        // One by one, not along a line: every patch has its own end.
        const own = at[i * 4 + 3];
        const end = reach[3] * scale * (kind === Kind.Sheaf ? 1 : 1 - (own - 0.94) * 2.4);
        if (d > end) continue;
        const r = RADIUS[kind];
        let seen = true;
        for (let k = 0; k < 5 && seen; k++) {
          const p = planes[k];
          seen = p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant >= -r;
        }
        if (!seen) continue;
        if (this.only !== null) {
          add(crowds[kind * LEVELS + this.only], i | SHOWN);
          continue;
        }
        let level = 0;
        while (level < 3 && d > reach[level] * scale * own * (1 + BLEND)) level++;
        const edge = level < 3 ? reach[level] * scale * own : end / (1 + BLEND);
        const base = kind * LEVELS + level;
        if (d < edge * (1 - BLEND)) add(crowds[base], i | SHOWN);
        else {
          const t = Math.max(0, Math.min(1023, Math.floor(((d / edge - 1) / BLEND + 1) * 511)));
          add(crowds[base], (i | (t << ID_BITS) | ABOVE) >>> 0);
          if (level < 3) add(crowds[base + 1], i | (t << ID_BITS));
        }
      }
    }
    for (const c of crowds) {
      if (!c) continue;
      c.mesh.visible = c.count > 0;
      c.mesh.geometry.instanceCount = c.count;
      if (!c.count) continue;
      c.attribute.clearUpdateRanges();
      c.attribute.addUpdateRange(0, c.count);
      c.attribute.needsUpdate = true;
    }
  }

  /** What the last frame drew, for tests and tuning. */
  get counts(): { patches: number; levels: number[]; triangles: number; calls: number } {
    const out = { patches: this.kinds.length, levels: [0, 0, 0, 0], triangles: 0, calls: 0 };
    this.crowds.forEach((c, i) => {
      if (!c?.count) return;
      out.levels[i % LEVELS] += c.count;
      out.triangles += (c.mesh.geometry.index!.count / 3) * c.count;
      out.calls++;
    });
    return out;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.crowds.length = 0;
    this.kinds = new Uint8Array(0);
  }
}

function add(crowd: Crowd | null, id: number): void {
  if (crowd && crowd.count < crowd.list.length) crowd.list[crowd.count++] = id;
}

/** Whether a place lies within `reach` metres of the road: painted once on a coarse map, because it is asked for every patch. */
function besideRoad(path: RoadPath, reach: number): (x: number, z: number) => boolean {
  const cell = 4;
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < path.count; i++) {
    x0 = Math.min(x0, path.x[i]); x1 = Math.max(x1, path.x[i]);
    z0 = Math.min(z0, path.z[i]); z1 = Math.max(z1, path.z[i]);
  }
  [x0, z0] = [x0 - reach - cell, z0 - reach - cell];
  const w = Math.ceil((x1 + reach - x0) / cell) + 2;
  const h = Math.ceil((z1 + reach - z0) / cell) + 2;
  const map = new Uint8Array(w * h);
  const r = Math.ceil(reach / cell);
  for (let i = 0; i < path.count; i += 6) {
    const ci = Math.floor((path.x[i] - x0) / cell);
    const ck = Math.floor((path.z[i] - z0) / cell);
    for (let k = -r; k <= r; k++) {
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - k * k)));
      map.fill(1, (ck + k) * w + Math.max(0, ci - half), (ck + k) * w + Math.min(w, ci + half + 1));
    }
  }
  return (x, z) => map[Math.floor((z - z0) / cell) * w + Math.floor((x - x0) / cell)] === 1;
}

/** Small and quick, the same on every machine. */
export function randomOf(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The four levels of a patch; `loadPlant` of the engine reads three. */
async function loadLevels(assets: AssetManager, name: string, file: string): Promise<BufferGeometry[] | null> {
  const model = await assets.model(file);
  if (!model) return null;
  model.scene.updateMatrixWorld(true);
  const levels: BufferGeometry[] = [];
  const v = new Vector3();
  for (let level = 0; level < LEVELS; level++) {
    const mesh = model.scene.getObjectByName(`${name}_LOD${level}`) as Mesh<BufferGeometry> | undefined;
    if (!mesh?.isMesh || !mesh.geometry.index) return null;
    const { geometry } = mesh;
    const from = geometry.getAttribute('position');
    const position = new Float32Array(from.count * 3);
    for (let i = 0; i < from.count; i++) v.fromBufferAttribute(from, i).applyMatrix4(mesh.matrixWorld).toArray(position, i * 3);
    const out = new BufferGeometry();
    out.setAttribute('position', new BufferAttribute(position, 3));
    levels.push(out);
    out.setAttribute('normal', geometry.getAttribute('normal'));
    out.setAttribute('uv', geometry.getAttribute('uv'));
    out.setAttribute('aShade', geometry.getAttribute('color'));
    out.setIndex(geometry.index);
  }
  return levels;
}
