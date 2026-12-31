import {
  AddEquation,
  Camera,
  ClampToEdgeWrapping,
  CustomBlending,
  CustomToneMapping,
  DepthFormat,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  NoToneMapping,
  OneFactor,
  RGBAFormat,
  RGBFormat,
  UnsignedInt101111Type,
  UnsignedIntType,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type PerspectiveCamera,
  type Scene,
  type ShaderMaterial,
  type Texture,
  type ToneMapping,
  type WebGLRenderer,
} from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import type { WeatherPreset } from '../config/WeatherPresets';
import { installAtmosphere } from '../world/atmosphere';
import { bakeMaterial, screenTriangle } from '../world/shaders/skyBake';
import { BLOOM_DOWN, BLOOM_FIRST, BLOOM_UP, COMPOSITE, MIRROR, OCCLUSION, OCCLUSION_BLUR } from './shaders/image';
import { filmMid } from './shaders/tone';

/** The first is a quarter of the picture in both directions, every further one half of the one before. */
const BLOOM_LEVELS = 5;
/** Metres the camera travels while the shutter is open, at fx.speed = 1. Longer than real, for the sense of speed. */
const SHUTTER_TRAVEL = 0.45;

/** What the image needs from a weather. The garage or a menu may pass its own. */
export type ImageLook = Pick<WeatherPreset, 'exposure' | 'grade' | 'image'>;

/**
 * Turns linear HDR light into the final picture: bloom, peripheral motion blur, vignette, colour grade, film curve,
 * dithering. When the preset has no post-processing the scene goes straight to the screen and the same grade and
 * curve run at the end of every material instead.
 *
 * For reflections on wet roads the resolved picture of the previous frame stays available while the next one is
 * drawn. With multisampling the scene is drawn into separate buffers, so these are the live textures, not copies.
 *   historyColor           linear HDR light before exposure
 *   historyDepth           window depth 0..1 as the camera wrote it; ndc = vec3( uv, depth ) * 2 - 1
 *   historyViewProjection  matrix from world to clip space of that frame
 */
export class PostProcessing {
  historyColor: Texture | null = null;
  historyDepth: Texture | null = null;
  readonly historyViewProjection = new Matrix4();

  private target: WebGLRenderTarget | null = null;
  private readonly bloom: WebGLRenderTarget[] = [];
  private occlusion: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  private readonly quad = new Mesh(screenTriangle());
  private readonly flat = new Camera();
  private readonly first: ShaderMaterial;
  private readonly down: ShaderMaterial;
  private readonly up: ShaderMaterial;
  private readonly occlude: ShaderMaterial;
  private readonly soften: ShaderMaterial;
  private readonly composite: ShaderMaterial;
  private readonly reflect: ShaderMaterial;
  private glass: WebGLRenderTarget | null = null;
  private readonly still: ShaderMaterial;
  /** For a picture to keep: the light of the scene, and what comes of it. */
  private negative: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  private readonly before = new Vector4();
  private readonly lens = new Vector4();
  private readonly motion = new Vector4();
  /** Where the card can, 32 instead of 64 bits per sample: with multisampling that halves the largest cost of a frame. */
  private readonly packed: { type?: typeof UnsignedInt101111Type; format?: typeof RGBFormat } = {};
  private exposure = 1;
  private look: ImageLook | null = null;
  private frame = 0;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly quality: GraphicsPreset,
  ) {
    installAtmosphere();
    this.takeOver();
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (gl.getExtension('EXT_color_buffer_float')) {
      const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES) as Int32Array | null;
      if (quality.msaa === 0 || (samples?.[0] ?? 0) >= quality.msaa) this.packed = { type: UnsignedInt101111Type, format: RGBFormat };
    }
    this.quad.frustumCulled = false;
    const image = (): IUniform<Texture | null> => ({ value: null });
    const lens = { value: this.lens };
    this.first = bakeMaterial(BLOOM_FIRST, { uMap: image(), uTexel: { value: new Vector2() }, uExposure: { value: 1 }, uThreshold: { value: 1.5 } });
    this.down = bakeMaterial(BLOOM_DOWN, { uMap: image(), uTexel: { value: new Vector2() } });
    this.up = bakeMaterial(BLOOM_UP, { uMap: image(), uTexel: { value: new Vector2() }, uSpread: { value: 0.8 } });
    this.up.blending = CustomBlending;
    this.up.blendEquation = AddEquation;
    this.up.blendSrc = this.up.blendDst = OneFactor;
    this.occlude = bakeMaterial(OCCLUSION, { uDepth: image(), uLens: lens });
    this.soften = bakeMaterial(OCCLUSION_BLUR, { uMap: image() });
    const features: Record<string, string> = {};
    if (quality.bloom) features.BLOOM = '';
    if (quality.motionBlur) features.BLUR = '';
    if (quality.ambientOcclusion) features.OCCLUDE = '';
    this.composite = bakeMaterial(COMPOSITE, {
      uScene: image(), uDepth: image(), uBloom: image(), uOcclusion: image(), uLens: lens, uMotion: { value: this.motion },
      uBoost: { value: 0 }, uExposure: { value: 1 }, uVignette: { value: 0.2 }, uBloomAmount: { value: 0.05 }, uGrain: { value: 0 },
      uGain: { value: new Vector4(1, 1, 1, 1.28) }, uShade: { value: new Vector4(1, 1, 1, 1) }, uShine: { value: new Vector4(1, 1, 1, filmMid(1.28)) },
    }, features);
    const { uGain, uShade, uShine } = this.composite.uniforms;
    this.reflect = bakeMaterial(MIRROR, { uScene: image(), uExposure: { value: 1 }, uSize: { value: new Vector2(1, 1) }, uStrength: { value: 1 }, uGain, uShade, uShine });
    this.reflect.transparent = true;
    this.still = bakeMaterial(MIRROR, { uScene: image(), uExposure: { value: 1 }, uSize: { value: new Vector2(1, 1) }, uStrength: { value: 1 }, uGain, uShade, uShine }, { STILL: '' });
  }

  /** Pixels of the picture. The canvas may have more: the last pass fills it whatever its size. */
  setSize(w: number, h: number): void {
    if (!this.quality.post) return;
    if (this.target?.width === w && this.target.height === h) return;
    this.release();
    const { quality } = this;
    const depthTexture = new DepthTexture(w, h, UnsignedIntType);
    depthTexture.format = DepthFormat;
    depthTexture.minFilter = depthTexture.magFilter = NearestFilter;
    const mirrored = quality.roadReflections && quality.msaa > 0;
    this.target = colour(w, h, {
      samples: quality.msaa, depthBuffer: true, depthTexture, storeMultisampledDepthBuffer: false, ...this.packed,
      // The wet road reads smaller copies of the picture, or its long soft streaks would turn into grain.
      ...(mirrored && { generateMipmaps: true, minFilter: LinearMipmapLinearFilter }),
    });
    const u = this.composite.uniforms;
    u.uScene.value = this.target.texture;
    u.uDepth.value = this.occlude.uniforms.uDepth.value = depthTexture;
    this.motion.w = w / h;
    if (quality.bloom) {
      for (let i = 0; i < BLOOM_LEVELS; i++) this.bloom.push(colour(w >> (i + 2), h >> (i + 2), this.packed));
      u.uBloom.value = this.bloom[0].texture;
    }
    if (quality.ambientOcclusion) {
      this.occlusion = [colour(w >> 1, h >> 1), colour(w >> 1, h >> 1)];
      u.uOcclusion.value = this.occlusion[1].texture;
    }
    if (mirrored) {
      this.historyColor = this.target.texture;
      this.historyDepth = depthTexture;
    }
  }

  /** From now on the pictures come from here: with the look of `before`, if there was one. */
  takeOver(before?: PostProcessing): void {
    this.renderer.toneMapping = this.toneMapping;
    if (!before?.look) return;
    const { look, exposure } = before;
    this.setGrade(look);
    this.adapt(exposure);
  }

  private get toneMapping(): ToneMapping {
    return this.quality.post ? NoToneMapping : CustomToneMapping;
  }

  /** Runs `work` with everything set as it is when the scene is drawn here, while another one makes the pictures. */
  ready(work: () => void): void {
    const { renderer } = this;
    const { toneMapping } = renderer;
    renderer.toneMapping = this.toneMapping;
    renderer.setRenderTarget(this.target);
    // Without a target it is the canvas, of which a corner will do.
    renderer.getViewport(this.before);
    if (!this.target) renderer.setViewport(0, 0, 16, 16);
    try {
      work();
    } finally {
      renderer.setViewport(this.before);
      renderer.setRenderTarget(null);
      renderer.toneMapping = toneMapping;
    }
  }

  setGrade(look: ImageLook): void {
    this.look = look;
    const { grade, exposure, image } = look;
    this.exposure = exposure;
    // Read by materials that are drawn straight to the screen.
    this.renderer.toneMappingExposure = exposure;
    const u = this.composite.uniforms;
    const { gain, shadows, highlights } = grade;
    (u.uGain.value as Vector4).set(gain[0], gain[1], gain[2], grade.contrast);
    (u.uShade.value as Vector4).set(shadows[0], shadows[1], shadows[2], grade.saturation);
    (u.uShine.value as Vector4).set(highlights[0], highlights[1], highlights[2], filmMid(grade.contrast));
    u.uVignette.value = image.vignette;
    u.uBloomAmount.value = image.bloom * 0.1;
  }

  /** Eyes that get used to another light on the way. The next setGrade starts from its own value again. */
  adapt(exposure: number): void {
    this.exposure = exposure;
    this.renderer.toneMappingExposure = exposure;
  }

  /** Has the card build the programs of `scene` side by side. Drawn without this, each would wait for the one before it. */
  async prepare(scene: Scene, camera: PerspectiveCamera): Promise<void> {
    const { renderer } = this;
    renderer.setRenderTarget(this.target);
    const built = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await built;
  }

  /** `fx.focus` is the point the road runs to: 0..1 from the lower left corner. Speed and boost are 0..1. */
  render(scene: Scene, camera: PerspectiveCamera, dt: number, fx: { speed: number; boost: number; focus: Vector2; reducedMotion: boolean }): void {
    const { renderer, target } = this;
    if (!target) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    this.historyViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    const tangent = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    this.lens.set(camera.near, camera.far, tangent * camera.aspect, tangent);
    if (this.occlusion) {
      this.pass(this.occlude, this.occlusion[0]);
      this.soften.uniforms.uMap.value = this.occlusion[0].texture;
      this.pass(this.soften, this.occlusion[1]);
    }
    if (this.bloom.length) this.spreadLight(target);

    const u = this.composite.uniforms;
    const moving = fx.reducedMotion ? 0 : 1;
    this.motion.set(fx.focus.x, fx.focus.y, SHUTTER_TRAVEL * fx.speed * moving, this.motion.w);
    u.uBoost.value = fx.boost * moving;
    u.uExposure.value = this.exposure;
    this.frame = dt > 0 ? (this.frame + 1) % 64 : this.frame;
    u.uGrain.value = this.frame;
    this.pass(this.composite, null);
  }

  /**
   * A second, small picture over the finished one: the view of `camera`, left and right swapped as in a mirror. `box` is its
   * place in CSS pixels from the lower left corner. With `fresh` off the last view is shown again.
   */
  mirror(scene: Scene, camera: PerspectiveCamera, box: Vector4, strength: number, fresh: boolean): void {
    if (!this.quality.post) return;
    const { renderer } = this;
    const [w, h] = [Math.round(box.z * 1.25), Math.round(box.w * 1.25)];
    let { glass } = this;
    if (!glass || glass.width !== w || glass.height !== h) {
      glass?.dispose();
      glass = this.glass = colour(w, h, { samples: this.quality.msaa, depthBuffer: true, ...this.packed });
      fresh = true;
    }
    if (fresh) {
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(glass);
      renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = shadows;
    }
    const u = this.reflect.uniforms;
    u.uScene.value = glass.texture;
    u.uExposure.value = this.exposure;
    u.uSize.value.set(box.z, box.w);
    u.uStrength.value = strength;
    renderer.getViewport(this.before);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.setViewport(box);
    this.quad.material = this.reflect;
    renderer.render(this.quad, this.flat);
    renderer.setViewport(this.before);
    renderer.autoClear = autoClear;
  }

  /**
   * The view of `camera` as a picture of its own, `w` by `h` pixels, beside the one on the screen. The pixels come some frames
   * later, from the upper left corner, without a frame having to wait for them. Null where the scene goes straight to the screen.
   */
  photograph(scene: Scene, camera: PerspectiveCamera, w: number, h: number): Promise<Uint8Array> | null {
    if (!this.quality.post) return null;
    const { renderer } = this;
    this.negative ??= [colour(w, h, { samples: this.quality.msaa, depthBuffer: true, ...this.packed }), new WebGLRenderTarget(w, h, { depthBuffer: false })];
    const [light, picture] = this.negative;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(light);
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = shadows;
    this.still.uniforms.uScene.value = light.texture;
    this.still.uniforms.uExposure.value = this.exposure;
    this.pass(this.still, picture);
    renderer.setRenderTarget(null);
    return renderer.readRenderTargetPixelsAsync(picture, 0, 0, w, h, new Uint8Array(w * h * 4)) as Promise<Uint8Array>;
  }

  /** Frees what `photograph` works with. The next picture gets it again. */
  putCameraAway(): void {
    for (const target of this.negative ?? []) target.dispose();
    this.negative = null;
  }

  private spreadLight(source: WebGLRenderTarget): void {
    const { bloom, first, down, up } = this;
    first.uniforms.uMap.value = source.texture;
    first.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
    first.uniforms.uExposure.value = this.exposure;
    this.pass(first, bloom[0]);
    for (let i = 1; i < bloom.length; i++) {
      down.uniforms.uMap.value = bloom[i - 1].texture;
      down.uniforms.uTexel.value.set(1 / bloom[i - 1].width, 1 / bloom[i - 1].height);
      this.pass(down, bloom[i]);
    }
    const { autoClear } = this.renderer;
    this.renderer.autoClear = false;
    for (let i = bloom.length - 1; i > 0; i--) {
      up.uniforms.uMap.value = bloom[i].texture;
      up.uniforms.uTexel.value.set(1 / bloom[i].width, 1 / bloom[i].height);
      this.pass(up, bloom[i - 1]);
    }
    this.renderer.autoClear = autoClear;
  }

  private pass(material: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.flat);
  }

  private release(): void {
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.glass?.dispose();
    this.glass = null;
    for (const t of this.bloom) t.dispose();
    for (const t of this.occlusion ?? []) t.dispose();
    this.target = this.occlusion = this.historyColor = this.historyDepth = null;
    this.bloom.length = 0;
  }

  dispose(): void {
    this.release();
    this.putCameraAway();
    this.quad.geometry.dispose();
    for (const m of [this.first, this.down, this.up, this.occlude, this.soften, this.composite, this.reflect, this.still]) m.dispose();
  }
}

function colour(width: number, height: number, options: ConstructorParameters<typeof WebGLRenderTarget>[2] = {}): WebGLRenderTarget {
  return new WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
    type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping,
    depthBuffer: false, ...options,
  });
}
