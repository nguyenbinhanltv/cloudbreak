import {
  Camera,
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  RGBAFormat,
  RGFormat,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
  type IUniform,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import type { CloudLayer } from '../config/WeatherPresets';
import type { QualityLevel } from '../core/types';
import type { Air } from './atmosphere';
import { bakeInPieces, bakeMaterial, screenTriangle } from './shaders/skyBake';
import { NOISE_FRAGMENT } from './shaders/skyClouds';
import type { RGB } from './shaders/skyModel';
import { HEIGHT_FRAGMENT, LIGHT_FRAGMENT, MARCH_FRAGMENT, MARCH_VERTEX, SHADE_FRAGMENT, TILE_FRAGMENT } from './shaders/skySea';
import type { TerrainQuery } from './types';

interface Detail {
  /** Size of the marched picture against the whole one. */
  scale: number;
  steps: number;
  /** Layers of fine billows on the surface. */
  skin: 0 | 1 | 2;
  /** Texels of each map of the surface. */
  map: number;
}

const DETAIL: Record<QualityLevel, Detail> = {
  low: { scale: 0.34, steps: 56, skin: 0, map: 512 },
  medium: { scale: 0.42, steps: 60, skin: 1, map: 768 },
  high: { scale: 0.46, steps: 72, skin: 2, map: 1024 },
  ultra: { scale: 0.5, steps: 96, skin: 2, map: 1280 },
};

/** Metres each map covers, the finest first. They follow the camera. */
const SPANS = [3600, 13000, 46000] as const;
/**
 * Which map is renewed next. The clouds move slowly, so every frame does half of one map: first its heights, then its
 * light, which also takes the new heights over into the picture.
 */
const TURNS = [0, 1, 0, 2] as const;
/** Metres of land round the start that shade the clouds, and samples of it per side. */
const LAND_SPAN = 26000;
const LAND_SIZE = 640;
const NOWHERE = -9000;

const flat = new Camera();

export interface CloudLight {
  sunDirection: Vector3;
  /** Irradiance of the sun, and of the whole sky on a level plane. */
  sun: RGB;
  sky: RGB;
  /** Metres after which haze hides everything. */
  close: number;
}

interface Map {
  height: WebGLRenderTarget;
  light: WebGLRenderTarget;
  /** Centre in cloud space, 1 / size, texels a metre. */
  place: Vector4;
  /** Centre and size of the heights, which are ahead of the light by one frame. */
  next: Vector3;
  time: number;
  raised: boolean;
}

/**
 * Clouds among the land. A surface of wandering billows is kept in three nested maps, with the sunlight and the open sky
 * for each of its points. Before every picture the view is marched through it at a part of the resolution, as if there
 * was nothing else in the world; the result (light, cover, distance, spread) goes to all materials with the air. Each
 * fragment asks how much cloud lies before it, so the clouds meet slopes, trees, smoke and glass at the right depth, with
 * the smooth edges of the full picture and without a second look at its depth.
 */
export class CloudSea {
  private readonly detail: Detail;
  private readonly tile: WebGLRenderTarget;
  private readonly skin: WebGL3DRenderTarget;
  private readonly maps: Map[] = [];
  /** Of the picture, and of a small one beside it such as a mirror: one for both would be made anew twice a picture. */
  private readonly views: WebGLRenderTarget[];
  private largest = 0;
  private readonly quad = new Mesh(screenTriangle());
  private readonly heightPass: ShaderMaterial;
  private readonly lightPass: ShaderMaterial;
  private readonly march: ShaderMaterial;
  /** Height of the land and of the shadow above it. */
  private land: WebGLRenderTarget | null = null;
  private readonly noLand = landTexture(new Uint16Array([DataUtils.toHalfFloat(NOWHERE), DataUtils.toHalfFloat(NOWHERE)]), 1, RGFormat);
  private readonly shared: Record<'uDrift' | 'uLayer' | 'uShape' | 'uShore' | 'uSun' | 'uLand' | 'uLandPlace' | 'uTime', IUniform>;
  private layer: CloudLayer | null = null;
  private time = 0;
  private turn = 0;
  private baked = false;

  constructor(
    private readonly renderer: WebGLRenderer,
    quality: GraphicsPreset,
    private readonly air: Air,
  ) {
    const detail = (this.detail = DETAIL[quality.level]);
    this.tile = new WebGLRenderTarget(1024, 1024, {
      type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 4,
    });
    const cells = detail.skin === 2 ? 96 : 64;
    this.skin = new WebGL3DRenderTarget(cells, cells, cells, {
      format: RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
    });
    this.skin.texture.wrapR = RepeatWrapping;
    for (const span of SPANS) {
      const surface = (format: typeof RGFormat | typeof RGBAFormat): WebGLRenderTarget => new WebGLRenderTarget(detail.map, detail.map, {
        format, type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping,
      });
      this.maps.push({ height: surface(RGFormat), light: surface(RGBAFormat), place: new Vector4(0, 0, 1 / span, detail.map / span), next: new Vector3(), time: NaN, raised: false });
    }
    this.views = [0, 1].map(() => new WebGLRenderTarget(1, 1, { count: 2, type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));

    this.shared = {
      uDrift: { value: new Vector2() }, uLayer: { value: new Vector4() }, uShape: { value: new Vector2() }, uShore: { value: new Vector2() }, uSun: { value: new Vector3(0, 1, 0) },
      uLand: { value: this.noLand }, uLandPlace: { value: new Vector4(0, 0, 1, 1) }, uTime: { value: 0 },
    };
    const { shared } = this;
    this.heightPass = bakeMaterial(HEIGHT_FRAGMENT, {
      ...shared, uTile: { value: this.tile.texture }, uFrame: { value: new Vector3() },
      uBanks: { value: [0, 1, 2, 3].map(() => new Vector4()) }, uBankAlong: { value: [0, 1, 2, 3].map(() => new Vector2()) },
      uSwells: { value: [0, 1, 2].map(() => new Vector4()) }, uSwellAlong: { value: [0, 1, 2].map(() => new Vector3()) },
    });
    this.lightPass = bakeMaterial(LIGHT_FRAGMENT, { ...shared, uHeight: { value: null }, uFrame: { value: new Vector3() }, uTexel: { value: 1 } });
    this.march = new ShaderMaterial({
      name: 'CloudSea', glslVersion: GLSL3, vertexShader: MARCH_VERTEX, fragmentShader: MARCH_FRAGMENT, depthTest: false, depthWrite: false, blending: NoBlending,
      defines: { STEPS: detail.steps, SKIN: detail.skin },
      uniforms: {
        ...shared, fogNear: { value: air.data }, uMap: { value: this.maps.map((m) => m.light.texture) }, uPlace: { value: this.maps.map((m) => m.place) },
        uSkin: { value: this.skin.texture }, uReach: { value: new Vector4() }, uBody: { value: new Vector3() }, uBank: { value: 0 }, uSunLight: { value: new Vector3() }, uSkyLight: { value: new Vector3() },
      },
    });
    this.quad.frustumCulled = false;
  }

  /** Shares of the light of sun and sky that this layer takes. */
  private shares: readonly [sun: number, sky: number] = [1, 1 / Math.PI];

  /** Another light on the same clouds. */
  setLight(sun: Vector3, sky: Vector3): void {
    const { uSunLight, uSkyLight } = this.march.uniforms;
    (uSunLight.value as Vector3).copy(sun).multiplyScalar(this.shares[0]);
    (uSkyLight.value as Vector3).copy(sky).multiplyScalar(this.shares[1]);
  }

  /** Bakes what never changes (once) and takes over a layer and the light of its weather. */
  async load(layer: CloudLayer, light: CloudLight): Promise<void> {
    if (!this.baked) {
      await bakeInPieces(this.renderer, bakeMaterial(TILE_FRAGMENT, {}), this.tile);
      const slice = { value: 0 };
      await bakeInPieces(this.renderer, bakeMaterial(NOISE_FRAGMENT, { uSlice: slice }), this.skin, (i) => (slice.value = (i + 0.5) / this.skin.depth));
      this.baked = true;
    }
    this.layer = layer;
    const depth = layer.depth ?? 1e5;
    (this.shared.uLayer.value as Vector4).set(layer.top, layer.depth ?? layer.relief * 2, layer.cover, layer.relief);
    (this.shared.uShape.value as Vector2).set(layer.size, layer.wisps);
    (this.shared.uShore.value as Vector2).set(...(layer.shore ?? [230, 60]));
    (this.shared.uSun.value as Vector3).copy(light.sunDirection);
    const { uBanks, uBankAlong } = this.heightPass.uniforms;
    for (let i = 0; i < 4; i++) {
      const bank = layer.banks[i];
      const bearing = ((bank?.bearing ?? 0) * Math.PI) / 180;
      if (bank) uBanks.value[i].set(bank.x, bank.z, 2 / bank.length, 2 / bank.width);
      else uBanks.value[i].set(0, 0, 0, 0);
      uBankAlong.value[i].set(Math.sin(bearing), -Math.cos(bearing));
    }
    const { uSwells, uSwellAlong } = this.heightPass.uniforms;
    let swollen = 0;
    for (let i = 0; i < 3; i++) {
      const swell = layer.swells?.[i];
      const bearing = ((swell?.bearing ?? 0) * Math.PI) / 180;
      if (swell) uSwells.value[i].set(swell.x, swell.z, 2 / swell.length, 2 / swell.width);
      else uSwells.value[i].set(0, 0, 0, 0);
      uSwellAlong.value[i].set(Math.sin(bearing), -Math.cos(bearing), swell?.rise ?? 0);
      swollen = Math.max(swollen, (swell?.rise ?? 0) + 12);
    }
    const u = this.march.uniforms;
    // Crests, domes and the skin reach about this far above the mean top; below, the clouds are opaque long before the end.
    const highest = Math.max(layer.relief * 1.15 + 24, swollen);
    const lowest = layer.depth === null ? -layer.relief * 2.2 - 6 / layer.density : -layer.depth - highest * 0.4 - 24;
    u.uLayer = { value: new Vector4(layer.top, depth, layer.cover, layer.relief) };
    (u.uReach.value as Vector4).set(highest, lowest, light.close * 1.25, 0);
    this.shares = [layer.light?.sun ?? 1, (layer.light?.sky ?? 1) / Math.PI];
    this.setLight(new Vector3(...light.sun), new Vector3(...light.sky));
    (u.uBody.value as Vector3).set(layer.density, layer.clear, 0);
    u.uBank.value = layer.cover < 1 ? 1 : 0;
    this.air.setClouds({
      views: this.views[0].textures, highest: layer.top + highest, top: layer.top, depth, cover: layer.cover, density: layer.density * 0.45,
    });
    this.time = 0;
    this.forget();
  }

  /** The land that shades the clouds, thins them where they lap at it and hides them from the eye. */
  setLand(land: Pick<TerrainQuery, 'heightAt'>, centre: Vector3): void {
    const { renderer, shared } = this;
    const data = new Uint16Array(LAND_SIZE * LAND_SIZE);
    const texel = LAND_SPAN / LAND_SIZE;
    for (let j = 0, k = 0; j < LAND_SIZE; j++) {
      const z = centre.z + (j + 0.5) * texel - LAND_SPAN / 2;
      for (let i = 0; i < LAND_SIZE; i++, k++) data[k] = DataUtils.toHalfFloat(land.heightAt(centre.x + (i + 0.5) * texel - LAND_SPAN / 2, z));
    }
    const heights = landTexture(data, LAND_SIZE, RedFormat);
    this.land ??= new WebGLRenderTarget(LAND_SIZE, LAND_SIZE, {
      type: HalfFloatType, format: RGFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
    });
    const place = shared.uLandPlace.value as Vector4;
    place.set(centre.x, centre.z, 1 / LAND_SPAN, texel);
    const shade = bakeMaterial(SHADE_FRAGMENT, { uLand: { value: heights }, uLandPlace: shared.uLandPlace, uSun: shared.uSun });
    const outer = renderer.getRenderTarget();
    this.pass(shade, this.land);
    renderer.setRenderTarget(outer);
    shade.dispose();
    heights.dispose();
    shared.uLand.value = this.land.texture;
    this.forget();
  }

  /** `seconds` since the weather was loaded. */
  update(seconds: number): void {
    this.time = seconds;
  }

  /** Marches the view of `camera` for a picture of this size. Runs right before the picture is drawn. */
  render(camera: PerspectiveCamera, width: number, height: number): void {
    const { layer, renderer, detail, maps, shared } = this;
    if (!layer) return;
    const { autoClear } = renderer;
    const outer = renderer.getRenderTarget();
    renderer.autoClear = false;
    const drift = shared.uDrift.value as Vector2;
    drift.set(layer.wind[0] * this.time, layer.wind[1] * this.time);
    shared.uTime.value = this.time;
    const eye = camera.matrixWorld.elements;
    const x = eye[12] - drift.x;
    const z = eye[14] - drift.y;
    const first = maps[0].place;
    if (Number.isNaN(maps[0].time) || Math.hypot(x - first.x, z - first.y) > SPANS[0] * 0.12) for (let i = 0; i < maps.length; i++) this.renew(i, x, z);
    else {
      const index = TURNS[(this.turn >> 1) % TURNS.length];
      if (this.turn++ & 1) this.shine(index);
      else this.raise(index, x, z);
    }

    const w = Math.max(1, Math.round(width * detail.scale));
    const h = Math.max(1, Math.round(height * detail.scale));
    const beside = width * height * 4 < this.largest;
    if (!beside) this.largest = width * height;
    const view = this.views[beside ? 1 : 0];
    if (view.width !== w || view.height !== h) view.setSize(w, h);
    this.air.showClouds(view.textures);
    const u = this.march.uniforms;
    (u.uReach.value as Vector4).w = (2 * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom / h;
    (u.uBody.value as Vector3).z = this.time;
    this.air.setPicture(width, height);
    this.quad.material = this.march;
    renderer.setRenderTarget(view);
    renderer.render(this.quad, camera);
    renderer.setRenderTarget(outer);
    renderer.autoClear = autoClear;
  }

  private renew(index: number, x: number, z: number): void {
    this.raise(index, x, z);
    this.shine(index);
  }

  /** New heights for one map, centred on the camera. It moves by whole texels, so that nothing crawls. */
  private raise(index: number, x: number, z: number): void {
    const map = this.maps[index];
    const step = 16 / map.place.w;
    const cx = Math.round(x / step) * step;
    const cz = Math.round(z / step) * step;
    if (map.time === this.time && map.place.x === cx && map.place.y === cz) return;
    map.time = this.time;
    map.next.set(cx, cz, SPANS[index]);
    this.heightPass.uniforms.uFrame.value = map.next;
    this.pass(this.heightPass, map.height);
    map.raised = true;
  }

  private shine(index: number): void {
    const map = this.maps[index];
    if (!map.raised) return;
    map.raised = false;
    const u = this.lightPass.uniforms;
    u.uHeight.value = map.height.texture;
    u.uFrame.value = map.next;
    u.uTexel.value = 1 / map.place.w;
    this.pass(this.lightPass, map.light);
    map.place.x = map.next.x;
    map.place.y = map.next.y;
  }

  private forget(): void {
    for (const map of this.maps) map.time = NaN;
  }

  private pass(material: ShaderMaterial, target: WebGLRenderTarget): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, flat);
  }

  dispose(): void {
    this.air.setClouds(null);
    this.tile.dispose();
    this.skin.dispose();
    for (const { height, light } of this.maps) {
      height.dispose();
      light.dispose();
    }
    for (const view of this.views) view.dispose();
    this.land?.dispose();
    this.noLand.dispose();
    for (const m of [this.heightPass, this.lightPass, this.march]) m.dispose();
    this.quad.geometry.dispose();
  }
}

function landTexture(data: Uint16Array, size: number, format: typeof RedFormat | typeof RGFormat): DataTexture {
  const texture = new DataTexture(data as Uint16Array<ArrayBuffer>, size, size, format, HalfFloatType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
