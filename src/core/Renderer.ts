import { ACESFilmicToneMapping, PCFShadowMap, WebGLRenderer, type PerspectiveCamera, type Scene, Vector2, Vector4 } from 'three';
import { GRAPHICS, type GraphicsPreset } from '../config/GraphicsConfig';
import { PostProcessing } from '../effects/PostProcessing';
import { AdaptiveResolution } from './AdaptiveResolution';
import { Changeover } from './Changeover';
import type { QualityLevel, Settings } from './types';

export interface ImageEffects {
  /** 0..1 */
  speed: number;
  /** 0..1 */
  boost: number;
  /** Vanishing point on screen, 0..1. */
  focus: Vector2;
  reducedMotion: boolean;
}

const size = new Vector2();
/** Pixels of a picture to keep. */
const STILL = { width: 1280, height: 720 } as const;

/** Owns the WebGL context, the final image and its resolution. */
export class Renderer {
  readonly gl: WebGLRenderer;
  quality: GraphicsPreset;
  post: PostProcessing;
  /** Milliseconds the GPU spent on a recent frame, null when the browser does not tell. */
  gpuMs: number | null = null;

  private readonly resolution: AdaptiveResolution;
  private readonly timer: GpuTimer;
  /** Pixels of the picture the scene is drawn in. The canvas may have more. */
  readonly picture = new Vector2(1, 1);
  /** A new resolution empties the picture, so it waits for the next frame, which fills it again at once. */
  private stale = false;
  /** Another level on its way, while the race goes on. */
  private next: { quality: GraphicsPreset; work: Changeover } | null = null;
  /** Of the window, in CSS pixels. */
  width = 1;
  height = 1;
  private readonly box = new Vector4();
  private readonly resized = new Set<(width: number, height: number) => void>();

  constructor(
    readonly canvas: HTMLCanvasElement,
    level: Settings['quality'],
  ) {
    this.quality = GRAPHICS[level === 'auto' ? detectQuality() : level];
    // With post-processing the picture is smoothed before it reaches the canvas. Without, the canvas has to do it, or every edge
    // is a stair. That is decided once: who changes the level later gets it with the next start.
    this.gl = new WebGLRenderer({ canvas, antialias: !this.quality.post, stencil: false, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    this.gl.toneMapping = ACESFilmicToneMapping;
    this.gl.info.autoReset = false;
    // Asking for the link status stalls the page; worth it only while developing.
    this.gl.debug.checkShaderErrors = import.meta.env.DEV;
    const { minPixelRatio, maxPixelRatio } = this.range();
    this.resolution = new AdaptiveResolution(minPixelRatio, maxPixelRatio);
    this.timer = new GpuTimer(this.gl.getContext() as WebGL2RenderingContext);
    this.post = new PostProcessing(this.gl, this.quality);
    window.addEventListener('resize', this.resize);
    this.resize();
  }

  private range(): { minPixelRatio: number; maxPixelRatio: number } {
    // Never render more than about four million pixels; a 5K window does not need them.
    const limit = Math.min(window.devicePixelRatio || 1, Math.sqrt(4.2e6 / (this.width * this.height)));
    return {
      minPixelRatio: Math.min(limit, this.quality.minPixelRatio),
      maxPixelRatio: Math.min(limit, this.quality.maxPixelRatio),
    };
  }

  /** Frames come too slowly although the resolution is as low as it goes: only a lower level would help. */
  get strained(): boolean {
    return this.resolution.strained;
  }

  get pixelRatio(): number {
    return this.resolution.ratio;
  }

  get aspect(): number {
    return this.width / this.height;
  }

  /** Runs now and after every change of the window size. */
  onResize(listener: (width: number, height: number) => void): () => void {
    this.resized.add(listener);
    listener(this.width, this.height);
    return () => this.resized.delete(listener);
  }

  /**
   * Changes the level: at once, or without a standstill some seconds later when `view` says what is on the screen meanwhile.
   * `quality` is always the level the pictures are drawn on.
   */
  setQuality(level: Settings['quality'], view?: { scene: Scene; camera: PerspectiveCamera }): void {
    const quality = GRAPHICS[level === 'auto' ? detectQuality() : level];
    if (quality === (this.next?.quality ?? this.quality)) return;
    this.next?.work.post.dispose();
    this.next = null;
    if (quality === this.quality) return;
    const post = new PostProcessing(this.gl, quality);
    if (!view) return this.change(quality, post);
    this.post.takeOver();
    this.next = { quality, work: new Changeover(this.gl, post, view.scene, view.camera) };
  }

  /** A level that is on its way is there now: whatever is loaded next shall be made for it. */
  arrive(): void {
    const { next } = this;
    if (next) this.change(next.quality, next.work.post);
  }

  private change(quality: GraphicsPreset, post: PostProcessing): void {
    this.next = null;
    post.takeOver(this.post);
    this.post.dispose();
    this.post = post;
    this.quality = quality;
    const { minPixelRatio, maxPixelRatio } = this.range();
    this.resolution.setRange(minPixelRatio, maxPixelRatio);
    this.applySize();
  }

  private readonly resize = (): void => {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    const { minPixelRatio, maxPixelRatio } = this.range();
    this.resolution.setRange(minPixelRatio, maxPixelRatio);
    this.applySize();
    for (const listener of this.resized) listener(this.width, this.height);
  };

  /**
   * The browser stops for up to a quarter of a second when a canvas changes its size. So with post-processing the canvas
   * keeps the highest resolution, only the picture before it follows the load, and the last pass enlarges it.
   */
  private applySize(): void {
    this.stale = false;
    const { width, height } = this;
    const { ratio } = this.resolution;
    const canvas = this.quality.post ? this.range().maxPixelRatio : ratio;
    if (this.gl.getPixelRatio() !== canvas) this.gl.setPixelRatio(canvas);
    this.gl.getSize(size);
    if (size.x !== width || size.y !== height) this.gl.setSize(width, height, false);
    this.picture.set(Math.max(1, Math.floor(width * ratio)), Math.max(1, Math.floor(height * ratio)));
    this.post.setSize(this.picture.x, this.picture.y);
  }

  /** Call once per frame before the first draw. */
  beginFrame(): void {
    if (this.next?.work.step()) this.arrive();
    if (this.stale) this.applySize();
    this.gl.info.reset();
    this.timer.begin();
  }

  render(scene: Scene, camera: PerspectiveCamera, dt: number, fx: ImageEffects): void {
    this.post.render(scene, camera, dt, fx);
  }

  /** Builds what `scene` needs before it is drawn for the first time. The page stays alive meanwhile. */
  prepare(scene: Scene, camera: PerspectiveCamera): Promise<void> {
    return this.post.prepare(scene, camera);
  }

  /** Draws a mirror over the finished picture. `box`: its place in CSS pixels from the upper left corner. False when this level has none. */
  mirror(scene: Scene, camera: PerspectiveCamera, box: { x: number; y: number; width: number; height: number }, strength: number, fresh: boolean): boolean {
    if (!this.quality.post) return false;
    this.post.mirror(scene, camera, this.box.set(box.x, this.height - box.y - box.height, box.width, box.height), strength, fresh);
    return true;
  }

  /**
   * The view of `camera` as a picture to keep, without a wait. Call before the frame is drawn: where there is no
   * post-processing the canvas itself has to show it for a moment, and the frame then goes over it.
   */
  async photograph(scene: Scene, camera: PerspectiveCamera): Promise<HTMLCanvasElement> {
    const picture = document.createElement('canvas');
    [picture.width, picture.height] = [STILL.width, STILL.height];
    const pen = picture.getContext('2d')!;
    camera.aspect = this.quality.post ? STILL.width / STILL.height : this.aspect;
    camera.updateProjectionMatrix();
    const pixels = this.post.photograph(scene, camera, STILL.width, STILL.height);
    if (pixels) pen.putImageData(new ImageData(new Uint8ClampedArray((await pixels).buffer as ArrayBuffer), STILL.width, STILL.height), 0, 0);
    else {
      this.gl.setRenderTarget(null);
      this.gl.render(scene, camera);
      const { width, height } = this.canvas;
      const [w, h] = [Math.min(width, (height * STILL.width) / STILL.height), Math.min(height, (width * STILL.height) / STILL.width)];
      pen.drawImage(this.canvas, (width - w) / 2, (height - h) / 2, w, h, 0, 0, STILL.width, STILL.height);
    }
    return picture;
  }

  putCameraAway(): void {
    this.post.putCameraAway();
  }

  /** Closes the frame and, when `adapt` is set, lets the resolution of the next one follow the load. */
  endFrame(frameSeconds: number, adapt: boolean): void {
    this.timer.end();
    const measured = this.timer.poll();
    if (measured !== null) this.gpuMs = measured;
    // The work for another level says nothing about this one.
    if (adapt && !this.next && this.resolution.sample(frameSeconds * 1000, measured)) this.stale = true;
  }

  /** The canvas as a PNG. Call right after a frame was drawn, in the same task. */
  capture(): Promise<Blob | null> {
    return new Promise((resolve) => this.canvas.toBlob(resolve, 'image/png'));
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
    this.post.dispose();
    this.gl.dispose();
  }
}

let card: string | null = null;

/** The name of the graphics card, as far as the browser tells it. It is asked before the real context is made, which depends on it. */
function graphicsCard(): string {
  if (card !== null) return card;
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  card = String(gl?.getParameter(gl.RENDERER) ?? '');
  // Chrome and Safari keep the name behind an extension. Firefox tells it at once and warns about the extension.
  const info = /^webkit/i.test(card) ? gl?.getExtension('WEBGL_debug_renderer_info') : null;
  if (info) card = String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL));
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return card;
}

/** What can be asked for at most from a graphics unit inside the processor, or from a processor that has to do without one. */
export function mostFor(card: string): QualityLevel {
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(card)) return 'low';
  // Intel's are weak except Arc. AMD calls the ones inside its processors "Radeon Graphics", "Vega 8", "R5" or "780M".
  if (/intel/i.test(card) && !/\barc\b/i.test(card)) return 'medium';
  return /radeon(\(tm\)|™)? *((rx )?vega (3|6|7|8|10|11)\b|\d{3}m\b|r[2-7]\b|graphics)/i.test(card) ? 'medium' : 'high';
}

/** Phones and tablets start on Medium or Low, computers on High unless their graphics card is a weak one. The resolution adapts from there. */
export function detectQuality(): QualityLevel {
  const most = mostFor(graphicsCard());
  if (most === 'low') return 'low';
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (touch) return cores >= 6 && memory >= 4 ? 'medium' : 'low';
  return cores >= 6 && memory >= 8 ? most : 'medium';
}

/** GPU time through EXT_disjoint_timer_query_webgl2 (Chrome, Edge). Results arrive a few frames late. */
class GpuTimer {
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly free: WebGLQuery[] = [];
  private readonly waiting: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as GpuTimer['ext'];
    if (this.ext) for (let i = 0; i < 5; i++) this.free.push(gl.createQuery()!);
  }

  begin(): void {
    const query = this.free.pop();
    if (!this.ext || !query) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    this.active = query;
  }

  end(): void {
    if (!this.ext || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.waiting.push(this.active);
    this.active = null;
  }

  poll(): number | null {
    if (!this.ext || !this.waiting.length) return null;
    const { gl } = this;
    const query = this.waiting[0];
    if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return null;
    this.waiting.shift();
    this.free.push(query);
    if (gl.getParameter(this.ext.GPU_DISJOINT_EXT)) return null;
    return (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
  }
}
