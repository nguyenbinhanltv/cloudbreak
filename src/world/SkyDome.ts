import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PMREMGenerator,
  RGBAFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  Vector4,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
  type Data3DTexture,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import type { WeatherPreset } from '../config/WeatherPresets';
import type { HorizonPlan } from './plans/weather';
import type { Air } from './atmosphere';
import { DOME_FRAGMENT, DOME_VERTEX, STREAK_FRAGMENT } from './shaders/sky';
import { EnvironmentMix } from '../features/dynamic-weather/EnvironmentMix';
import { bakeInPieces, bakeMaterial, screenTriangle } from './shaders/skyBake';
import { FIELD_FRAGMENT, MARCH_FRAGMENT, NOISE_FRAGMENT } from './shaders/skyClouds';
import type { RGB, SkyModel } from './shaders/skyModel';

/** Rows of the panorama crowd towards the horizon, where the player looks. */
const ELEVATION_POWER = 1.6;

/** Reflectance of a sea of clouds as a whole: its hollows are darker than its crests. */
export const CLOUD_WHITE: RGB = [0.58, 0.6, 0.62];

/** Everything the sky needs to know about light. Irradiance of the sun is in scene units, colours are linear. */
export interface SkyLight {
  model: SkyModel;
  /** Tint of light scattered by haze. */
  glow: RGB;
  sunDirection: Vector3;
  /** Irradiance of the sun above the atmosphere, tinted. */
  power: RGB;
  /** Haze in the bake, per kilometre. */
  hazePerKm: RGB;
  hazeHeightKm: number;
}

/** One finished sky: what the dome draws and what the world mirrors. */
export interface Sky {
  panorama: WebGLRenderTarget;
  clear: DataTexture;
  cirrus: Vector4;
  /** Light of the sun, and how sharply it shows. */
  disc: Vector4;
  stars: Vector4;
  environment: WebGLRenderTarget;
}

function release({ panorama, clear, environment }: Sky): void {
  for (const thing of [panorama, clear, environment]) thing.dispose();
}

/**
 * The sky. Clouds are ray marched once per weather into a half-float panorama (premultiplied light, cover); the
 * dome composes them over an analytic clear sky, with the sun, drifting high cloud and stars drawn live. The same
 * picture, completed with the slope beside the road and the land around it, becomes the environment map.
 */
export class SkyDome {
  readonly mesh: Mesh;
  environment: Texture | null = null;

  private readonly dome: ShaderMaterial;
  private readonly capture: ShaderMaterial;
  private readonly captureScene = new Scene();
  private readonly shared: Record<string, IUniform>;
  private readonly streaks: WebGLRenderTarget;
  /** All that is baked and not given back yet. */
  private readonly skies = new Set<Sky>();
  private sky: Sky | null = null;
  /** The sky that this one turns into during the race. */
  private later: Sky | null = null;
  private mirrored: EnvironmentMix | null = null;
  private streaksReady = false;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly quality: GraphicsPreset,
    air: Air,
    /** What the environment map shows round the road. */
    private readonly horizon: HorizonPlan,
  ) {
    this.streaks = new WebGLRenderTarget(512, 512, {
      depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 4,
    });
    this.shared = {
      uClear: { value: null },
      uClouds: { value: null },
      uStreaks: { value: this.streaks.texture },
      uPower: { value: ELEVATION_POWER },
      uDrift: { value: new Vector3() },
      uCirrus: { value: new Vector4() },
      uDisc: { value: new Vector4() },
      uStars: { value: new Vector4() },
    };
    const make = (defines: Record<string, string>, extra: Record<string, IUniform>): ShaderMaterial => {
      const material = new ShaderMaterial({
        name: 'SkyDome', vertexShader: DOME_VERTEX, fragmentShader: DOME_FRAGMENT, defines, fog: true, depthWrite: false,
        uniforms: UniformsUtils.clone(UniformsLib.fog),
      });
      Object.assign(material.uniforms, this.shared, extra);
      return material;
    };
    this.dome = make({}, {});
    this.capture = make({ ENVIRONMENT: '', ...shapeOf(horizon) }, { uSlope: { value: new Color() }, uGround: { value: new Color() }, uBelow: { value: new Color() } });
    this.capture.depthTest = false;

    const triangle = screenTriangle();
    this.mesh = new Mesh(triangle, this.dome);
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 900;
    this.mesh.visible = false;
    const reflected = new Mesh(triangle, this.capture);
    reflected.frustumCulled = false;
    this.captureScene.add(reflected);
    this.captureScene.fog = air;
  }

  /** Puts up a baked sky, the last one that was baked. With `later`, another one under the same sun, it can be turned into that. */
  show(sky: Sky, later: Sky | null = null): void {
    const { dome } = this;
    this.sky = sky;
    this.later = later;
    this.mirrored?.dispose();
    this.mirrored = later && new EnvironmentMix(this.renderer, sky.environment, later.environment);
    this.environment = this.mirrored?.texture ?? sky.environment.texture;
    if (Boolean(later) !== 'CHANGING' in dome.defines) dome.needsUpdate = true;
    delete dome.defines.CHANGING;
    if (later) {
      dome.defines.CHANGING = '';
      Object.assign(dome.uniforms, { uClear2: { value: later.clear }, uClouds2: { value: later.panorama.texture }, uMix: { value: 0 } });
    }
    for (const old of this.skies) {
      if (old === sky || old === later) continue;
      release(old);
      this.skies.delete(old);
    }
    this.blend(0);
    this.mesh.visible = true;
  }

  /** 0 this sky .. 1 the later one. */
  blend(mix: number): void {
    const { sky, later, shared } = this;
    if (!sky || !later) return;
    this.dome.uniforms.uMix.value = mix;
    (shared.uCirrus.value as Vector4).lerpVectors(sky.cirrus, later.cirrus, mix);
    // The sun itself is gone before its light is.
    const sun = Math.min(1, mix * 1.6);
    (shared.uDisc.value as Vector4).lerpVectors(sky.disc, later.disc, sun);
    (shared.uStars.value as Vector4).lerpVectors(sky.stars, later.stars, mix * mix);
    this.mirrored?.set(mix);
  }

  /** Leaves the shared numbers at those of the sky it has made. `small`: a sky that is only passed through may be softer. */
  async bake(preset: WeatherPreset, light: SkyLight, small = false): Promise<Sky> {
    const { model, power } = light;
    const { renderer, quality } = this;
    if (!this.streaksReady) {
      await bakeInPieces(renderer, bakeMaterial(STREAK_FRAGMENT, {}), this.streaks);
      this.streaksReady = true;
    }
    const clear = clearSkyTexture(model, power, preset.sky.tint, light.glow);
    // Rain cloud has no edges to keep sharp, but every one of its texels takes the longest march.
    const width = preset.sky.clouds.deck.cover > 0.9 || (small && quality.skySize > 1024) ? quality.skySize / 2 : quality.skySize;
    const panorama = new WebGLRenderTarget(width, width / 4, {
      type: HalfFloatType, format: RGBAFormat, depthBuffer: false, magFilter: LinearFilter, minFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping,
    });
    await this.bakeClouds(preset, light, clear, panorama);

    this.shared.uClouds.value = panorama.texture;
    this.shared.uClear.value = clear;
    const sun = scale(model.sunHigh, power);
    const low = scale(model.sunLow, power);
    const irradiance = scale(model.irradiance, power);
    (this.shared.uCirrus.value as Vector4).set(sun[0] / Math.PI, sun[1] / Math.PI, sun[2] / Math.PI, preset.sky.clouds.cirrus);
    (this.shared.uDisc.value as Vector4).set(low[0], low[1], low[2], preset.sun.disc);
    (this.shared.uStars.value as Vector4).set(preset.sky.stars, 0, 0, 0);
    (this.shared.uDrift.value as Vector3).set(0, 0, 0);

    // What slopes, asphalt and the depth send back under this sun and sky.
    const { horizon } = this;
    const up = Math.max(0.05, light.sunDirection.y) * preset.sun.disc;
    const lit = (albedo: readonly number[], sunFactor: number): Color =>
      new Color().setRGB(...(albedo.map((a, i) => (a * (low[i] * sunFactor + irradiance[i])) / Math.PI) as RGB));
    (this.capture.uniforms.uSlope.value as Color).copy(lit(horizon.slope.color, 0.55 * preset.sun.disc));
    (this.capture.uniforms.uGround.value as Color).copy(lit(horizon.near, up * 0.8));
    (this.capture.uniforms.uBelow.value as Color).copy(preset.air.clouds && preset.air.clouds.cover > 0 ? lit(CLOUD_WHITE, up) : lit(horizon.below, up));

    const pmrem = new PMREMGenerator(renderer);
    const target = pmrem.fromScene(this.captureScene, 0, 0.1, 10, { size: quality.envSize });
    pmrem.dispose();
    const { uCirrus, uDisc, uStars } = this.shared;
    const baked: Sky = { panorama, clear, cirrus: uCirrus.value.clone(), disc: uDisc.value.clone(), stars: uStars.value.clone(), environment: target };
    this.skies.add(baked);
    return baked;
  }

  private async bakeClouds(preset: WeatherPreset, light: SkyLight, clear: DataTexture, panorama: WebGLRenderTarget): Promise<void> {
    const { renderer, quality } = this;
    const { model, power, sunDirection } = light;
    const c = preset.sky.clouds;
    const big = quality.skySize >= 4096;
    const grid = big ? 384 : quality.skySize >= 2048 ? 288 : 192;
    const slices = big ? 56 : quality.skySize >= 2048 ? 44 : 32;
    const cells = big ? 128 : 96;
    const top = Math.max(c.towers.amount > 0 ? c.towers.top + 0.9 : 0, c.deck.base + c.deck.depth * 1.8 + 0.5);

    const noise = volume(cells, cells, cells, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    noise.texture.wrapR = RepeatWrapping;
    const field = volume(grid, grid, slices, { type: HalfFloatType });
    const slice = { value: 0 };
    const noiseMaterial = bakeMaterial(NOISE_FRAGMENT, { uSlice: slice });
    const gather = (c.towers.azimuth * Math.PI) / 180;
    // Where the line to the sun crosses the layer.
    const reach = c.deck.base / Math.max(0.15, sunDirection.y);
    const fieldMaterial = bakeMaterial(FIELD_FRAGMENT, {
      uSlice: slice,
      uTop: { value: top },
      uTowers: { value: new Vector4(c.towers.amount, c.towers.base, c.towers.top, c.seed) },
      uSector: { value: new Vector4(Math.sin(gather), -Math.cos(gather), (c.towers.spread * Math.PI) / 180, (preset.sun.azimuth * Math.PI) / 180) },
      uDeck: { value: new Vector4(c.deck.cover, c.deck.base, c.deck.depth, c.deck.soft) },
      // A closed layer keeps no hole for the sun.
      uSpot: { value: new Vector4(sunDirection.x * reach, sunDirection.z * reach, 0.35 + reach * 0.2, c.deck.cover < 0.7 ? preset.sun.disc : 0) },
    });
    const sky = scale(model.irradiance, power);
    const low = scale(model.sunLow, power);
    const ground = [0.05, 0.075, 0.085].map((a, i) => (a * (low[i] * Math.max(0, sunDirection.y) + sky[i])) / Math.PI);
    const march = bakeMaterial(MARCH_FRAGMENT, {
      uNoise: { value: noise.texture as Texture as Data3DTexture },
      uField: { value: field.texture as Texture as Data3DTexture },
      uClear: { value: clear },
      uTop: { value: top },
      uPower: { value: ELEVATION_POWER },
      uPixel: { value: (2 * Math.PI) / panorama.width },
      uSun: { value: sunDirection.clone() },
      uSunLow: { value: new Vector3(...low) },
      uSunHigh: { value: new Vector3(...scale(model.sunHigh, power)) },
      uSkyLight: { value: new Vector3(...sky).divideScalar(Math.PI) },
      uGroundLight: { value: new Vector3(...(ground as RGB)) },
      uHaze: { value: new Vector4(...light.hazePerKm, light.hazeHeightKm) },
      uCloud: { value: new Vector3(c.density, c.deck.soft, c.towers.base) },
    });
    await bakeInPieces(renderer, noiseMaterial, noise, (i) => (slice.value = (i + 0.5) / cells));
    await bakeInPieces(renderer, fieldMaterial, field, (i) => (slice.value = i / (slices - 1)));
    await bakeInPieces(renderer, march, panorama);
    noise.dispose();
    field.dispose();
  }

  /** `seconds` since the weather was loaded; the wind carries the clouds from the sea to the mountains. */
  update(seconds: number): void {
    // The turn ends after a while, so that the clouds keep their bright side towards the sun.
    (this.shared.uDrift.value as Vector3).set(seconds * -0.011, seconds * 0.004, 0.14 * Math.tanh(seconds * 0.0022));
  }

  dispose(): void {
    this.skies.forEach(release);
    this.skies.clear();
    this.mirrored?.dispose();
    this.sky = this.later = this.mirrored = null;
    this.streaks.dispose();
    this.dome.dispose();
    this.capture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.removeFromParent();
  }
}

/** Constants of the shader: outlines never change while a track is loaded. */
function shapeOf({ slope, hills }: HorizonPlan): Record<string, string> {
  const number = (v: number): string => (Math.abs(v) < 1e-6 ? '0.0' : v.toFixed(6));
  const side = (slope.azimuth * Math.PI) / 180;
  const shape: Record<string, string> = {
    SLOPE_SIDE: `vec2( ${number(Math.sin(side))}, ${number(-Math.cos(side))} )`,
    SLOPE_HEIGHT: number(slope.height), SLOPE_WAVE: number(slope.height * 0.21875), SLOPE_RIPPLE: number(slope.height * 0.109375),
  };
  if (hills > 0) shape.HILLS = number(hills);
  return shape;
}

function volume(width: number, height: number, depth: number, options: ConstructorParameters<typeof WebGL3DRenderTarget>[3]): WebGL3DRenderTarget {
  return new WebGL3DRenderTarget(width, height, depth, { format: RGBAFormat, magFilter: LinearFilter, minFilter: LinearFilter, depthBuffer: false, ...options });
}

function scale(a: RGB, b: RGB): RGB {
  return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}

/** Left half: light without the haze phase function. Right half: light scattered by haze, before it. */
function clearSkyTexture(model: SkyModel, power: RGB, tint: readonly number[], glow: RGB): DataTexture {
  const { width, height } = model;
  const data = new Uint16Array(width * 2 * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = (y * width * 2 + x) * 4;
      for (let c = 0; c < 4; c++) {
        data[to + c] = DataUtils.toHalfFloat(model.smooth[from + c] * (c < 3 ? power[c] * tint[c] : 1));
        data[to + width * 4 + c] = DataUtils.toHalfFloat(model.aerosol[from + c] * (c < 3 ? power[c] * glow[c] : 1));
      }
    }
  }
  const texture = new DataTexture(data, width * 2, height, RGBAFormat, HalfFloatType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
