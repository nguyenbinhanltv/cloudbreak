import {
  CompressedArrayTexture,
  CompressedTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  LoadingManager,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  type Group,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from 'virtual:assets';
import host from 'virtual:host';
import { blockTable, type BlockFamily } from './ktx2/formats';
import type { Transcoder, Unpacked } from './ktx2/Transcoder';
import { within } from './patience';

export interface TextureOptions {
  /** true for colour data (albedo, emissive); false for normals, roughness and masks. */
  srgb?: boolean;
  repeat?: boolean;
  anisotropy?: number;
  flipY?: boolean;
}

export interface TextureLimits {
  anisotropy: number;
  /** Pixels on the shorter side. */
  textureSize: number;
  /** What the graphics card can read, if the compressed copies of the textures are to be used (tools/ktx2.py). */
  blocks?: ReadonlySet<BlockFamily> | null;
}

/** What the parts of a place ask for one after the other while it is built: tools/place-files.mjs writes it down. */
export interface PlaceFiles {
  files: readonly string[];
  /** Pictures as WebP, and those whose compressed copies are fetched instead where they are in use. */
  pictures: readonly string[];
  copies: readonly string[];
}

/** Sizes in which there are compressed copies, the finest first. */
const COPIES = [1024, 512] as const;

/** Why a download was stopped: the player went somewhere else. */
const NOT_NEEDED = new Error('not needed any more');

/** A download is given up when the server has sent nothing at all for this many seconds. */
const PATIENCE = 25;
/** The same once a download was given up, until something arrives again: nobody waits for every single file. */
const PATIENCE_LEFT = 4;
/** Seconds for the code that unpacks compressed copies. Without it the WebP are used, so nobody waits long for it. */
const PATIENCE_CODE = 10;

/**
 * Loads and caches GLB models, textures and binary files.
 * Missing files resolve to null (with one console note) so that callers can fall back to simple geometry.
 */
export class AssetManager {
  readonly manager = new LoadingManager();

  /** Upper bounds applied to every texture. */
  private maxAnisotropy = 8;
  private maxTextureSize = 2048;
  /** Formats of the graphics card while compressed copies are used, else null. */
  private blocks: ReadonlySet<BlockFamily> | null = null;
  private transcoder: Promise<Transcoder> | null = null;
  private readonly base: string;
  private readonly gltf: GLTFLoader;
  private readonly models = new Map<string, Promise<GLTF | null>>();
  private readonly images = new Map<string, Promise<Texture | null>>();
  private readonly missing = new Set<string>();
  /** Models and pictures that only the world of the current track uses. */
  private readonly local = new Set<string>();
  /** Packed pictures that arrived for the world that is loading: the land and what stands on it wear the same ones. */
  private readonly opened = new Map<string, Promise<Unpacked | null>>();
  /** Files on their way before the part that needs them has asked. */
  private readonly coming = new Map<string, { file: Promise<Blob>; stop: AbortController }>();
  /** Set while a world loads: what is asked for meanwhile belongs to that place, unless the cars or the garage use it too. */
  ofPlace = false;
  /** Bytes of all shipped files so far: asked for, and settled, which means arrived or given up. */
  readonly traffic = { asked: 0, settled: 0 };
  /** Pieces of data that have arrived, over all downloads. */
  private received = 0;
  private patience = PATIENCE;
  /** Files that were shipped but did not arrive. They are asked for again the next time somebody needs them. */
  private lost = 0;
  /** Those of the world that is loading: several of its parts use the same file, and only the first of them waits for it. */
  private readonly dead = new Set<string>();

  constructor(base = import.meta.env?.BASE_URL ?? '/') {
    this.base = base.endsWith('/') ? base : `${base}/`;
    this.gltf = new GLTFLoader(this.manager).setMeshoptDecoder(MeshoptDecoder);
  }

  /** Follows the graphics preset. Textures of another size leave the graphics memory; whoever still shows one keeps it. */
  setLimits(limits: TextureLimits): void {
    this.maxAnisotropy = limits.anisotropy;
    const blocks = limits.blocks?.size ? limits.blocks : null;
    if (limits.textureSize === this.maxTextureSize && !blocks === !this.blocks) return;
    this.maxTextureSize = limits.textureSize;
    this.blocks = blocks;
    for (const entry of this.images.values()) void entry.then((t) => t?.dispose());
    this.images.clear();
    this.opened.clear();
    this.expectNothing();
  }

  /** Forgets everything that belonged to the last place. Nothing on the screen may use it any more. */
  releasePlace(): void {
    this.expectNothing();
    for (const key of this.local) {
      void this.models.get(key)?.then((g) => g && disposeTree(g.scene));
      void this.images.get(key)?.then((t) => {
        t?.dispose();
        (t?.image as Partial<ImageBitmap> | null | undefined)?.close?.();
      });
      this.models.delete(key);
      this.images.delete(key);
    }
    this.local.clear();
  }

  /** Asks for the files of a place all at once. Its parts take them when they come to need them, instead of waiting for each group anew. */
  expect({ files, pictures, copies }: PlaceFiles): void {
    for (const path of [...files, ...(this.blocks ? copies.map((name) => this.copyOf(name)) : pictures)]) {
      if (!path || !this.has(path) || this.coming.has(path)) continue;
      const stop = new AbortController();
      const file = this.bring(path, stop);
      // Whoever needs it hears about it.
      file.catch(() => undefined);
      this.coming.set(path, { file, stop });
    }
  }

  private expectNothing(): void {
    for (const { stop } of this.coming.values()) stop.abort(NOT_NEEDED);
    this.coming.clear();
  }

  /** Notes who uses a file. Something the garage has loaded stays, whoever asks for it later. */
  private claim(key: string, known: boolean): void {
    if (!this.ofPlace) this.local.delete(key);
    else if (!known) this.local.add(key);
  }

  /** A file that was asked for while a place was loading, and that somebody else uses as well. */
  keep(path: string): void {
    this.local.delete(path);
  }

  /** Path inside `public/` to a URL. It names the content as well: after an update no browser takes an old file for the new one. */
  url(path: string): string {
    if (/^[a-z][\w+.-]*:/i.test(path)) return path;
    const name = path.replace(/^\//, '');
    const version = manifest[name]?.[1];
    return this.base + name + (version ? `?v=${version}` : '');
  }

  /** Where to fetch a file. A frame may keep the shipped ones elsewhere. */
  private async address(path: string): Promise<string> {
    const name = path.replace(/^\//, '');
    return host.locate && manifest[name] ? host.locate(name) : this.url(path);
  }

  /** The cached original. Clone the scene (or use its geometry) instead of adding it twice. */
  model(path: string): Promise<GLTF | null> {
    let entry = this.models.get(path);
    this.claim(path, entry !== undefined);
    if (!entry) {
      entry = this.has(path)
        ? this.parse(path).catch((error: unknown) => {
            this.models.delete(path);
            return this.fail(path, error);
          })
        : Promise.resolve(this.note(path));
      this.models.set(path, entry);
    }
    return entry;
  }

  async modelScene(path: string): Promise<Group | null> {
    return (await this.model(path))?.scene ?? null;
  }

  texture(path: string, options: TextureOptions = {}): Promise<Texture | null> {
    const key = `${path}|${options.srgb ? 1 : 0}|${options.repeat === false ? 0 : 1}|${options.flipY ? 1 : 0}`;
    let entry = this.images.get(key);
    this.claim(key, entry !== undefined);
    if (!entry) {
      entry = this.has(path)
        ? this.build(path, options).catch((error: unknown) => {
            this.images.delete(key);
            return this.fail(path, error);
          })
        : Promise.resolve(this.note(path));
      this.images.set(key, entry);
    }
    return entry;
  }

  private async build(path: string, options: TextureOptions): Promise<Texture> {
    const copy = options.flipY ? null : await this.unpack(path.replace(/\.\w+$/, ''));
    return copy ? this.compressed(copy, options) : this.finish(new Texture(await this.picture(path, options.flipY ?? false)), options);
  }

  /**
   * The WebP of a picture for which texture() would fetch a compressed copy: far fewer bytes and nothing to unpack, for whoever has
   * to show something at once. It takes more memory on the graphics card, so nobody keeps it: the caller closes and disposes of it as
   * soon as texture() has come. Null when there is no copy to wait for.
   */
  async early(path: string, options: TextureOptions = {}): Promise<Texture | null> {
    if (!this.has(path) || !this.copyOf(path.replace(/\.\w+$/, ''))) return null;
    try {
      return this.finish(new Texture(await this.picture(path, false)), options);
    } catch (error) {
      return this.note(path, error);
    }
  }

  private compressed(copy: Unpacked, options: TextureOptions): Texture {
    return this.finish(new CompressedTexture(copy.levels, copy.levels[0].width, copy.levels[0].height, copy.format), options);
  }

  /** One of the packed pictures (tools/ktx2.py) on its own. Null unless compressed textures are in use and there is such a copy. */
  packed(name: string, options: TextureOptions = {}): Promise<Texture | null> {
    const key = `${name}|packed|${options.srgb ? 1 : 0}`;
    let entry = this.images.get(key);
    this.claim(key, entry !== undefined);
    if (!entry) {
      entry = this.open(name).then((copy) => copy && this.compressed(copy, options));
      this.images.set(key, entry);
    }
    return entry;
  }

  /** Unpacks a file once for all parts of the world that is loading. */
  private open(name: string): Promise<Unpacked | null> {
    const known = this.opened.get(name);
    if (known) return known;
    const file = this.unpack(name);
    if (this.ofPlace) this.opened.set(name, file);
    return file;
  }

  private finish<T extends Texture>(t: T, options: TextureOptions): T {
    t.colorSpace = options.srgb ? SRGBColorSpace : NoColorSpace;
    t.flipY = false;
    if (options.repeat !== false) t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = Math.min(options.anisotropy ?? this.maxAnisotropy, this.maxAnisotropy);
    t.needsUpdate = true;
    return t;
  }

  /**
   * The compressed copies of several packed pictures as one array texture, all their layers in the given order. Null unless
   * compressed textures are in use and all of them exist and fit together. It belongs to the caller, who disposes of it.
   */
  async layers(names: readonly string[], options: TextureOptions = {}): Promise<CompressedArrayTexture | null> {
    if (!names.every((name) => this.copyOf(name))) return null;
    // A picture may be there twice; it is fetched once.
    const files = new Map([...new Set(names)].map((name) => [name, this.open(name)]));
    const parts = await Promise.all(names.map((name) => files.get(name)!));
    const [first] = parts;
    if (!first) return null;
    const same = (p: Unpacked | null): p is Unpacked =>
      !!p && p.format === first.format && p.levels.length === first.levels.length && p.levels[0].width === first.levels[0].width && p.levels[0].height === first.levels[0].height;
    if (!parts.every(same)) return null;
    const levels = first.levels.map((level, i) => {
      if (parts.length === 1) return { ...level };
      const data = new Uint8Array(parts.reduce((sum, p) => sum + p.levels[i].data.byteLength, 0));
      let at = 0;
      for (const p of parts) {
        data.set(p.levels[i].data as Uint8Array, at);
        at += p.levels[i].data.byteLength;
      }
      return { ...level, data };
    });
    const { width, height } = levels[0];
    const t = new CompressedArrayTexture(levels, width, height, parts.reduce((sum, p) => sum + p.layers, 0), first.format);
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    // Shown by one owner and never changed: the script need not keep what the graphics card has.
    t.onUpdate = () => {
      for (const level of levels) level.data = new Uint8Array(0);
      t.onUpdate = null;
    };
    return this.finish(t, options);
  }

  /**
   * What to ask for when nobody needs more than `pixels` of a WebP: its copy of half the size if there is one (tools/ktx2.py),
   * else itself. Where a compressed copy stands in for the picture anyway, that is the better one.
   */
  sized(path: string, pixels: number): string {
    const half = `ktx2/1024/${path}`;
    return pixels <= 1024 && this.has(half) && !this.copyOf(path.replace(/\.\w+$/, '')) ? half : path;
  }

  /** The best compressed copy of a picture for the current limits, or null. A size that is missing is not worth having. */
  private copyOf(name: string): string | null {
    if (!this.blocks) return null;
    const sizes = COPIES.filter((size) => size <= Math.max(this.maxTextureSize, COPIES.at(-1)!));
    return sizes.map((size) => `ktx2/${size}/${name}.ktx2`).find((path) => this.has(path)) ?? null;
  }

  /** Null when there is no copy or it cannot be used. Nothing is lost then: the WebP takes its place. */
  private async unpack(name: string): Promise<Unpacked | null> {
    const path = this.copyOf(name);
    if (!path) return null;
    try {
      // If this fails it stays so until takeLost(): not every file has to wait for it anew.
      this.transcoder ??= within(PATIENCE_CODE, import('./ktx2/Transcoder')).then(
        ({ Transcoder }) => new Transcoder(blockTable(this.blocks!), async (url) => (await this.download(url)).arrayBuffer()),
      );
      const transcoder = await this.transcoder;
      if (transcoder.broken) return null;
      const file = await this.download(path);
      return await transcoder.unpack(await file.arrayBuffer());
    } catch (error) {
      this.note(path, error);
      return null;
    }
  }

  /** Decodes off the main thread and halves pictures that are finer than the preset can use. */
  private async picture(path: string, flip: boolean): Promise<ImageBitmap> {
    const file = await this.download(path);
    const options: ImageBitmapOptions = {
      premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flip ? 'flipY' : 'from-image',
    };
    const full = await createImageBitmap(file, options);
    // The shorter side counts: strips of stacked layers must keep the size of a layer.
    const scale = this.maxTextureSize / Math.min(full.width, full.height);
    if (scale >= 1) return full;
    const small = await createImageBitmap(full, {
      premultiplyAlpha: 'none', colorSpaceConversion: 'none',
      resizeWidth: Math.round(full.width * scale), resizeHeight: Math.round(full.height * scale), resizeQuality: 'high',
    });
    full.close();
    return small;
  }

  async binary(path: string): Promise<ArrayBuffer | null> {
    if (!this.has(path)) return this.note(path);
    return this.download(path).then((file) => file.arrayBuffer()).catch((error: unknown) => this.fail(path, error));
  }

  async json<T>(path: string): Promise<T | null> {
    if (!this.has(path)) return this.note(path);
    return this.download(path).then(async (file) => JSON.parse(await file.text()) as T).catch((error: unknown) => this.fail(path, error));
  }

  private async parse(path: string): Promise<GLTF> {
    const file = await this.download(path);
    return this.gltf.parseAsync(await file.arrayBuffer(), '');
  }

  private download(path: string): Promise<Blob> {
    const coming = this.coming.get(path);
    this.coming.delete(path);
    return coming?.file ?? this.bring(path);
  }

  /**
   * Waits as long as anything arrives at all: on a slow line many files queue behind each other, so the time a single
   * one takes says nothing. A connection that has gone dead ends in an error instead of a loading screen for ever.
   */
  private async bring(path: string, stop = new AbortController()): Promise<Blob> {
    if (this.dead.has(path)) throw new Error('no answer a moment ago');
    const size = manifest[path.replace(/^\//, '')]?.[0] ?? 0;
    let open = size;
    const settle = (bytes: number): void => {
      const part = Math.min(open, bytes);
      open -= part;
      this.traffic.settled += part;
    };
    this.traffic.asked += size;
    let quiet = 0;
    let seen = this.received;
    const watch = setInterval(() => {
      quiet = this.received === seen ? quiet + 1 : 0;
      seen = this.received;
      if (quiet < this.patience) return;
      this.patience = PATIENCE_LEFT;
      stop.abort(new Error('no answer'));
    }, 1000);
    try {
      const response = await fetch(await this.address(path), { signal: stop.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.arrived();
      if (!response.body) return await response.blob();
      const parts: BlobPart[] = [];
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        this.arrived();
        settle(value.byteLength);
        parts.push(value);
      }
      return new Blob(parts, { type: response.headers.get('content-type') ?? '' });
    } catch (error) {
      if (this.ofPlace && stop.signal.reason !== NOT_NEEDED) this.dead.add(path);
      throw error;
    } finally {
      clearInterval(watch);
      settle(open);
    }
  }

  private arrived(): void {
    this.received++;
    this.patience = PATIENCE;
  }

  /** How many shipped files did not arrive since the last call. From here on they are asked for again. */
  takeLost(): number {
    const { lost, transcoder } = this;
    this.lost = 0;
    this.dead.clear();
    this.opened.clear();
    transcoder?.catch(() => this.transcoder === transcoder && (this.transcoder = null));
    return lost;
  }

  /** Whether an optional file was shipped. */
  has(path: string): boolean {
    return path.replace(/^\//, '') in manifest;
  }

  private fail(path: string, error: unknown): null {
    this.lost++;
    return this.note(path, error);
  }

  private note(path: string, error?: unknown): null {
    if (!this.missing.has(path)) {
      this.missing.add(path);
      console.info(`[assets] using fallback for ${path}${error ? `: ${String(error)}` : ''}`);
    }
    return null;
  }

  dispose(): void {
    for (const entry of this.models.values()) void entry.then((g) => g && disposeTree(g.scene));
    for (const entry of this.images.values()) void entry.then((t) => t?.dispose());
    void this.transcoder?.then((t) => t.dispose()).catch(() => undefined);
    this.transcoder = null;
    this.models.clear();
    this.images.clear();
    this.local.clear();
  }
}

/** Releases every geometry, material and texture below `root`. */
export function disposeTree(root: Object3D): void {
  root.traverse((node) => {
    const mesh = node as Mesh;
    mesh.geometry?.dispose();
    const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as (Material | undefined)[];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
      material.dispose();
    }
  });
}
