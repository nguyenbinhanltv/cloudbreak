import { BatchedMesh, Box3, BufferAttribute, BufferGeometry, Group, RepeatWrapping, Sphere, Vector3, type Material, type Texture } from 'three';
import type { GraphicsPreset } from '../../config/GraphicsConfig';
import type { LocalText } from '../../i18n';
import type { WorldContext, WorldView } from '../../world/types';
import type { Extra } from '../world';
import { drawnLand } from './drawnLand';
import { terraceGround } from './terraceGround';
import { TerraceMap } from './terraceData';
import { buildBanks, buildCellar, buildCrop, vergeHeight, type Built, type StairRow } from './terraceMesh';
import { createBankMaterial, createCropMaterial, createCropShadow, cropWind, terraceUniforms, type LandUniforms } from './terraceShader';

export { terraceGround } from './terraceGround';
export { cropFields } from './terraceFields';
export { cropWind, terraceShader } from './terraceShader';

/**
 * How finely each preset models the fields. `near`: metres from the camera within which a tile shows its fine version;
 * `coarse`: above 1 the fine shapes end sooner beside the road; `plain`: metres that a line of the simple version may lie
 * beside the true one, which has to stay within two pixels at the distance `near`.
 */
export const DETAIL: Readonly<Record<GraphicsPreset['level'], { near: number; coarse: number; plain: number }>> = {
  low: { near: 60, coarse: 3, plain: 0.4 },
  medium: { near: 90, coarse: 1.6, plain: 0.36 },
  high: { near: 96, coarse: 1.3, plain: 0.3 },
  ultra: { near: 165, coarse: 0.8, plain: 0.2 },
};
/** Rows of rice on the steps of the high banks beside the road, for `cropPlan.ts`. Ready once the terraces are loaded. */
export const stairRows: StairRow[] = [];
/** What is far from the road is never seen from near. */
export const plainError = (plain: number, off: number): number => plain * (off < 50 ? 1 : off < 110 ? 1.45 : 2);
/** `coarse` of the simple version: nothing is close. */
export const PLAIN = 999;

interface Cell { box: Box3; off: number; fine: Piece[]; plain: Piece[]; is: number }
interface Piece { batch: BatchedMesh; id: number }

/**
 * The rice terraces of the valley: bunds, earthen faces and the crop. All bunds are one draw call and all of the crop is
 * another; within them every tile of 72 m is left out when it is not in the picture, and drawn simpler when it is far away.
 */
export class Terraces implements Extra {
  readonly label: LocalText = { en: 'Building up the terraces', vi: 'Đắp bờ ruộng bậc thang' };
  readonly weight = 0.08;
  readonly root = new Group();
  private readonly owned: { dispose(): void }[] = [];
  /** Hour of the wind as last seen: the plants of the near fields drive it, and without them this does. */
  private wind = -1;
  /** Every tile twice: as people see it from the road, and simpler for whoever is further away than `near` metres. */
  private readonly cells = new Map<string, Cell>();
  private near = 0;

  constructor() {
    this.root.name = 'Terraces';
  }

  async load({ assets, quality, scene, path, terrain }: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    const { map } = terraceGround;
    const land = (terrain as { landUniforms?: LandUniforms }).landUniforms;
    if (!map || !land) return;
    // The fields begin a few metres beside the road: only Ultra loads the finest level.
    const finest = quality.level === 'ultra' ? 2048 : 1024;
    const picture = async (name: string, srgb: boolean): Promise<Texture> =>
      (await assets.texture(assets.sized(`textures/surfaces/${name}.webp`, finest), { srgb, repeat: true, anisotropy: quality.anisotropy }))!;
    const [rice, riceNormal, stubble, stubbleNormal] = await Promise.all([
      picture('ricefield_albedo', true), picture('ricefield_normal', false), picture('stubble_albedo', true), picture('stubble_normal', false),
    ]);
    if (!rice || !riceNormal || !stubble || !stubbleNormal) return;
    for (const t of [rice, riceNormal, stubble, stubbleNormal]) t.wrapS = t.wrapT = RepeatWrapping;
    onProgress?.(0.2);
    const drawn = (f: number): boolean => terraceGround.isModelled(f);
    terraceUniforms.uTerraceShadow.value = quality.shadowDistance;
    const detail = DETAIL[quality.level];
    this.near = detail.near;
    const plain = Object.assign(Object.create(TerraceMap.prototype) as TerraceMap, map);
    plain.thin((off) => plainError(detail.plain, off));
    // The outer bunds end on the land as people see it.
    const ground = vergeHeight(path, drawnLand((terrain as { group?: Group }).group, map, drawn, terraceGround.land));
    const banks = createBankMaterial(land);
    const crop = createCropMaterial(land, { rice, riceNormal, stubble, stubbleNormal });
    const shadow = createCropShadow();
    this.owned.push(banks, crop, shadow);
    const rest = (): Promise<void> => new Promise((r) => setTimeout(r));
    stairRows.length = 0;
    const farBanks = buildBanks(plain, drawn, ground, PLAIN);
    const farCrop = buildCrop(plain, drawn, PLAIN);
    // Nobody comes close to what lies further from the road than this.
    const off = new Map<string, number>();
    for (const { tiles } of [farBanks, farCrop]) for (const t of tiles) off.set(t.key, Math.min(off.get(t.key) ?? 1e9, t.off));
    const close = new Set([...off].filter(([, o]) => o < this.near + 20).map(([key]) => key));
    await rest();
    onProgress?.(0.4);
    const nearBanks = buildBanks(map, drawn, ground, detail.coarse, close, stairRows);
    await rest();
    onProgress?.(0.7);
    const nearCrop = buildCrop(map, drawn, detail.coarse, close);
    await rest();
    this.add('terrace banks', banks, [farBanks, nearBanks, buildCellar(map, drawn, (x, z) => terrain.heightAt(x, z))]);
    // The crop and the soil stand above the bunds and further out than their faces: they throw the shadow of the whole step.
    const skin = this.add('terrace crop', crop, [farCrop, nearCrop]);
    skin.castShadow = quality.level !== 'low';
    skin.customDepthMaterial = shadow;
    scene.add(this.root);
    onProgress?.(1);
  }

  /** One batch of a simple, a fine and a constant version. */
  private add(name: string, material: Material, versions: readonly Built[]): BatchedMesh {
    const total = (of: (b: Built) => number): number => versions.reduce((n, b) => n + of(b), 0);
    const batch = new BatchedMesh(total((b) => b.tiles.length), total((b) => b.run.length), total((b) => b.index.length), material);
    batch.name = name;
    batch.matrixAutoUpdate = false;
    batch.receiveShadow = true;
    // The tiles are tested one by one; all together they are nearly always in the picture.
    batch.frustumCulled = false;
    versions.forEach((built, version) => {
      for (const t of built.tiles) {
        const g = new BufferGeometry();
        const part = <T extends Float32Array | Int8Array | Uint8Array>(a: T, size: number): BufferAttribute =>
          new BufferAttribute(a.subarray(t.from * size, (t.from + t.corners) * size), size, !(a instanceof Float32Array));
        g.setAttribute('position', part(built.position, 3));
        g.setAttribute('normal', part(built.normal, 4));
        g.setAttribute('aData', part(built.data, 4));
        g.setAttribute('aRun', part(built.run, 1));
        g.setIndex(new BufferAttribute(built.index.subarray(t.start, t.start + t.count).map((v) => v - t.from), 1));
        g.boundingBox = new Box3(new Vector3(...t.min), new Vector3(...t.max));
        g.boundingSphere = g.boundingBox.getBoundingSphere(new Sphere());
        const id = batch.addInstance(batch.addGeometry(g));
        // The sheet below the fields is the same from near and far.
        if (version === 2) continue;
        let cell = this.cells.get(t.key);
        if (!cell) this.cells.set(t.key, (cell = { box: new Box3(), off: 1e9, fine: [], plain: [], is: -1 }));
        cell.box.union(g.boundingBox);
        cell.off = Math.min(cell.off, t.off);
        cell[version ? 'fine' : 'plain'].push({ batch, id });
      }
    });
    this.owned.push(batch);
    this.root.add(batch);
    return batch;
  }

  update(dt: number, { camera }: WorldView): void {
    const { value } = cropWind.uCropWind;
    if (value.w === this.wind) value.w = (value.w + Math.min(dt, 0.1)) % 3600;
    this.wind = value.w;
    for (const t of this.cells.values()) {
      const away = t.box.distanceToPoint(camera.position);
      const is = t.fine.length && away < this.near + (t.is === 1 ? 8 : 0) ? 1 : 0;
      if (is === t.is) continue;
      t.is = is;
      for (const { batch, id } of t.fine) batch.setVisibleAt(id, is === 1);
      for (const { batch, id } of t.plain) batch.setVisibleAt(id, is === 0);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.clear();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.cells.clear();
  }
}
