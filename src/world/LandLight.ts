import {
  Camera,
  DataTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  RGBAFormat,
  RGFormat,
  RedFormat,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { breathe } from '../core/pace';
import type { QualityLevel } from '../core/types';
import type { Air } from './atmosphere';
import type { ShadePlan } from './plans/weather';
import { bakeInPieces, bakeMaterial, disposeLater, screenTriangle } from './shaders/skyBake';
import type { RGB } from './shaders/skyModel';
import { FILL_STORE, LAND_FILL, SHADE_SEED, SHADE_STORE, SHADE_SWEEP } from './shaders/landLight';
import type { TerrainQuery } from './types';

/** A regular grid of heights. Sample [j * nx + i] lies at (x0 + i * cell, z0 + j * cell). */
export interface HeightGrid {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  heights: Float32Array;
}

/** The land as light needs it: three nested grids, the finest first, or at least a height for every place. */
export type ShadingLand = Pick<TerrainQuery, 'heightAt'> & { readonly grids?: readonly HeightGrid[]; readonly outside?: number };

/** Corner and size of the piece of land whose shaded places matter. */
export interface LitArea {
  x: number;
  z: number;
  width: number;
  depth: number;
}

interface Detail {
  /** Every how many samples of each grid the shade is kept. */
  skip: readonly [number, number, number];
  /** Side of the map of the light thrown back. */
  fill: number;
  /** Looks along every ray for air in the shade. */
  air: number;
  /** Metres towards the sun in which the shadow map of the car knows better what casts a shadow. */
  near: number;
}

const DETAIL: Record<QualityLevel, Detail> = {
  // Here the ground casts no shadow into the map of the car.
  low: { skip: [2, 2, 2], fill: 96, air: 0, near: 0 },
  medium: { skip: [2, 2, 2], fill: 128, air: 1, near: 60 },
  high: { skip: [2, 1, 1], fill: 160, air: 2, near: 60 },
  ultra: { skip: [2, 1, 1], fill: 160, air: 3, near: 60 },
};

/** Half the width of the sun, radians. */
const SUN_RADIUS = 0.00465;
/** Empty texels between two parts of the map. */
const GAP = 2;

interface Level {
  grid: HeightGrid;
  skip: number;
  width: number;
  height: number;
  /** Metres from one texel to the next. */
  cell: number;
  /** Corner in the shared map, texels. */
  at: Vector2;
}

/**
 * Lets the land shade everything on it. A single map holds, for three nested levels, the height up to which each place
 * lies in the shadow of ridges near and far, and for the surroundings of the road the light that sunlit slopes throw back
 * and how much sky they leave. All materials read it with the air, see AIR_LAND in shaders/air.ts. It belongs to one
 * direction of the sun and takes a few milliseconds of the graphics card to make.
 */
export class LandLight {
  private map: WebGLRenderTarget | null = null;
  private readonly quad = new Mesh(screenTriangle());
  private readonly flat = new Camera();
  /** Only the last of several calls may finish. */
  private ticket = 0;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly level: QualityLevel,
    private readonly air: Air,
    private readonly plan: ShadePlan,
  ) {
    this.quad.frustumCulled = false;
  }

  /** `power` is the irradiance of the sun, `back` the reflectance of the land that throws light into the shade. */
  async cast(land: ShadingLand, area: LitArea, sun: Vector3, power: RGB, back: RGB): Promise<void> {
    const ticket = ++this.ticket;
    const { renderer, plan } = this;
    const detail = DETAIL[this.level];
    const flat = Math.hypot(sun.x, sun.z);
    // A sun straight above throws no such shadows, one below the horizon no light.
    if (flat < 0.02 || sun.y < 0.01) {
      this.air.setLand(null);
      return;
    }
    const levels = this.arrange(gridsOf(land, area), detail);
    const size = detail.fill;
    const shelf = this.place(levels, size);
    let lowest = Infinity;
    let highest = -Infinity;
    for (const { grid } of levels) {
      await breathe();
      lowest = Math.min(lowest, lowestOf(grid));
      await breathe();
      highest = Math.max(highest, highestOf(grid));
    }
    await breathe();
    if (ticket !== this.ticket) return;
    const base = Math.round((lowest + highest) / 2);
    const elevation = Math.atan2(sun.y, flat);
    const rim = SUN_RADIUS * (plan.soft ?? 1.6);
    const steep = [Math.tan(elevation + rim), Math.tan(Math.max(0.002, elevation - rim))];
    const way = new Vector2(sun.x / flat, sun.z / flat);

    const fine = renderer.extensions.has('EXT_color_buffer_float');
    const map = new WebGLRenderTarget(shelf.width, shelf.height, {
      type: HalfFloatType, format: RGFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter,
    });
    const heights = levels.map(({ grid }) => {
      const texture = new DataTexture(grid.heights as Float32Array<ArrayBuffer>, grid.nx, grid.nz, RedFormat, FloatType);
      texture.needsUpdate = true;
      return texture;
    });
    const seed = bakeMaterial(SHADE_SEED, { uHeights: { value: null }, uSkip: { value: 1 } });
    const sweep = bakeMaterial(SHADE_SWEEP, {
      uFrom: { value: null }, uOuter: { value: null }, uPlace: { value: new Vector3() }, uOuterPlace: { value: new Vector3() }, uStep: { value: new Vector4() },
    });
    const store = bakeMaterial(SHADE_STORE, { uFrom: { value: null }, uCorner: { value: new Vector2() }, uAcross: { value: new Vector2(-way.y, way.x) }, uBase: { value: base } });
    const outer = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    let before: { level: Level; shade: WebGLRenderTarget } | null = null;
    for (let k = levels.length - 1; k >= 0; k--) {
      const level = levels[k];
      const { grid, width, height, cell } = level;
      const surface = (): WebGLRenderTarget => new WebGLRenderTarget(width, height, {
        type: fine ? FloatType : HalfFloatType, format: RGFormat, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter,
      });
      let from = surface();
      let to = surface();
      seed.uniforms.uHeights.value = heights[k];
      seed.uniforms.uSkip.value = level.skip;
      this.draw(seed, from);
      const u = sweep.uniforms;
      (u.uPlace.value as Vector3).set(grid.x0, grid.z0, cell);
      if (before) (u.uOuterPlace.value as Vector3).set(before.level.grid.x0, before.level.grid.z0, 1 / before.level.cell);
      u.uOuter.value = before?.shade.texture ?? null;
      const reach = Math.hypot(width, height) * cell;
      for (let step = cell; step < reach; step *= 2) {
        u.uFrom.value = from.texture;
        (u.uStep.value as Vector4).set(way.x * step, way.y * step, steep[0] * step, steep[1] * step);
        this.draw(sweep, to);
        [from, to] = [to, from];
      }
      to.dispose();
      before?.shade.dispose();
      before = { level, shade: from };
      store.uniforms.uFrom.value = from.texture;
      (store.uniforms.uCorner.value as Vector2).copy(level.at);
      this.draw(store, map, level.at.x, level.at.y, width, height);
    }
    before?.shade.dispose();
    renderer.setRenderTarget(outer);
    renderer.autoClear = autoClear;

    const texel = new Vector2(1 / shelf.width, 1 / shelf.height);
    const regions = levels.map(({ at, width, height }) => new Vector4((at.x + 0.5) * texel.x, (at.y + 0.5) * texel.y, (width - 1) * texel.x, (height - 1) * texel.y));
    const places = levels.map(({ grid, width, height, cell }) => new Vector4(grid.x0, grid.z0, 1 / ((width - 1) * cell), 1 / ((height - 1) * cell)));
    const fill = new WebGLRenderTarget(size, size, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter });
    await bakeInPieces(renderer, bakeMaterial(LAND_FILL, {
      uHeights: { value: heights }, uGrid: { value: levels.map(({ grid }) => new Vector3(grid.x0, grid.z0, 1 / grid.cell)) },
      uShade: { value: map.texture }, uLevel: { value: places }, uRegion: { value: regions },
      uArea: { value: new Vector4(area.x, area.z, area.width, area.depth) }, uTexels: { value: new Vector2(size, size) },
      uSun: { value: sun.clone() }, uBase: { value: base }, uOutside: { value: land.outside ?? lowest },
    }), fill);
    const tile = bakeMaterial(FILL_STORE, { uFrom: { value: fill.texture }, uCorner: { value: new Vector2() }, uSecond: { value: 0 } });
    const now = renderer.getRenderTarget();
    renderer.autoClear = false;
    shelf.fill.forEach((at, i) => {
      (tile.uniforms.uCorner.value as Vector2).copy(at);
      tile.uniforms.uSecond.value = i;
      this.draw(tile, map, at.x, at.y, size, size);
    });
    renderer.setRenderTarget(now);
    renderer.autoClear = autoClear;
    disposeLater([seed, sweep, store, tile]);
    fill.dispose();
    for (const t of heights) t.dispose();
    if (ticket !== this.ticket) {
      map.dispose();
      return;
    }

    this.map?.dispose();
    this.map = map;
    const [a, b] = shelf.fill;
    const { sky = 0.6, bounce = back, strength = 1.5, haze = 0.5, cool = [1.05, 1.15, 1.26], mirror = 0, coat = 0 } = plan;
    this.air.setLand({
      map: map.texture, levels: places, regions, cells: levels.map((l) => l.cell), sun: way, climb: sun.y / flat, base, near: detail.near, air: detail.air,
      area: new Vector4(area.x, area.z, 1 / area.width, 1 / area.depth),
      fill: new Vector4((a.x + 0.5) * texel.x, (a.y + 0.5) * texel.y, (size - 1) * texel.x, (size - 1) * texel.y), second: new Vector2((b.x - a.x) * texel.x, (b.y - a.y) * texel.y),
      back: bounce.map((v, i) => (v * power[i] * strength) / Math.PI) as unknown as RGB, cool, mirror, coat, sky, haze,
    });
  }

  private arrange(grids: readonly HeightGrid[], detail: Detail): Level[] {
    // Everything has to fit into a map of 4096 texels a side.
    return grids.map((grid, k) => {
      let skip = detail.skip[Math.min(2, k)];
      while (Math.max(grid.nx, grid.nz) / skip > 2040 || Math.min(grid.nx, grid.nz) / skip > 1500) skip++;
      return { grid, skip, width: Math.floor((grid.nx - 1) / skip) + 1, height: Math.floor((grid.nz - 1) / skip) + 1, cell: grid.cell * skip, at: new Vector2() };
    });
  }

  /** The levels lie beside each other along their shorter side, the two small tiles behind them. */
  private place(levels: Level[], size: number): { width: number; height: number; fill: [Vector2, Vector2] } {
    const upright = levels[0].height >= levels[0].width;
    let along = 0;
    let deep = 0;
    for (const { width, height, at } of [...levels].reverse()) {
      at.set(upright ? along : 0, upright ? 0 : along);
      along += (upright ? width : height) + GAP;
      deep = Math.max(deep, upright ? height : width);
    }
    const fill = [0, 1].map((i) => (deep >= 2 * size + GAP ? new Vector2(along, i * (size + GAP)) : new Vector2(along + i * (size + GAP), 0)).clone()) as [Vector2, Vector2];
    along += deep >= 2 * size + GAP ? size : 2 * size + GAP;
    if (!upright) for (const at of fill) at.set(at.y, at.x);
    deep = Math.max(deep, size);
    return upright ? { width: along, height: deep, fill } : { width: deep, height: along, fill };
  }

  private draw(material: ShaderMaterial, target: WebGLRenderTarget, x = 0, y = 0, width = target.width, height = target.height): void {
    target.viewport.set(x, y, width, height);
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.flat);
  }

  dispose(): void {
    this.ticket++;
    this.air.setLand(null);
    this.map?.dispose();
    this.map = null;
    this.quad.geometry.dispose();
  }
}

function lowestOf({ heights }: HeightGrid): number {
  let least = Infinity;
  for (const h of heights) if (h < least) least = h;
  return least;
}

function highestOf({ heights }: HeightGrid): number {
  let most = -Infinity;
  for (const h of heights) if (h > most) most = h;
  return most;
}

/** The grids of the land itself, or three that ask for its height: 6, 20 and 60 m round the middle of the area. */
function gridsOf(land: ShadingLand, area: LitArea): readonly HeightGrid[] {
  if (land.grids?.length === 3) return land.grids;
  const x = area.x + area.width / 2;
  const z = area.z + area.depth / 2;
  const side = 512;
  return [Math.max(4, Math.max(area.width, area.depth) / side), 20, 60].map((cell) => {
    const x0 = x - ((side - 1) * cell) / 2;
    const z0 = z - ((side - 1) * cell) / 2;
    const heights = new Float32Array(side * side);
    for (let j = 0, k = 0; j < side; j++) for (let i = 0; i < side; i++, k++) heights[k] = land.heightAt(x0 + i * cell, z0 + j * cell);
    return { x0, z0, cell, nx: side, nz: side, heights };
  });
}
