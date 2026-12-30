import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { CompressedArrayTexture, CompressedTexture, RGBA_ASTC_4x4_Format, RGBA_BPTC_Format, RGB_ETC2_Format, SRGBColorSpace, type Texture } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import { TRACKS } from '../../src/config/GameConfig';
import { AssetManager } from '../../src/core/AssetManager';
import { blockFamilies, blockTable, type BlockFamily, type BlockTable } from '../../src/core/ktx2/formats';
import { textureLimits } from '../../src/core/ktx2/limits';
import type { Unpacked } from '../../src/core/ktx2/Transcoder';
import { loadWorld } from '../../src/tracks/worlds';
import { canopyOf, groundOf } from '../../src/world/shaders/terrainMaterial';

const ROOT = join(import.meta.dirname, '..', '..');
const index = JSON.parse(readFileSync(join(ROOT, 'tools', 'ktx2.json'), 'utf8')) as {
  unused: string[];
  files: Record<string, { from: Record<string, [bytes: number, hash: string]>; bytes: number; psnr: number[] }>;
};

/** What the fake transcoder does with the next files. */
const unpacker = vi.hoisted(() => ({ made: 0, asked: 0, broken: false, unpack: (_file: ArrayBuffer): unknown => null }));
vi.mock('../../src/core/ktx2/Transcoder', () => ({
  Transcoder: class {
    constructor() {
      unpacker.made++;
    }
    get broken(): boolean {
      return unpacker.broken;
    }
    async unpack(file: ArrayBuffer): Promise<unknown> {
      unpacker.asked++;
      return unpacker.unpack(file);
    }
    dispose(): void {}
  },
}));
vi.mock('virtual:assets', () => ({
  default: Object.fromEntries([
    'textures/v.webp', 'textures/a_albedo.webp', 'textures/b_orm.webp', 'textures/c_albedo.webp', 'ktx2/512/textures/a_albedo.ktx2', 'ktx2/1024/textures/a_albedo.ktx2',
    'ktx2/1024/textures/a_albedo.webp', 'ktx2/1024/textures/c_albedo.webp', 'ktx2/512/textures/b_orm.ktx2', 'ktx2/512/textures/x/layers.ktx2', 'ktx2/512/textures/y/layers.ktx2', 'ktx2/512/textures/z/layers.ktx2',
  ].map((name) => [name, [1, name === 'textures/v.webp' ? '0a1b2c3d' : '']])),
}));

const unpacked = (side: number, layers = 1, fill = 7): Unpacked => ({
  format: RGBA_ASTC_4x4_Format, layers,
  levels: [side, side / 2].map((size) => ({ width: size, height: size, data: new Uint8Array((size / 4) ** 2 * 16 * layers).fill(fill) })),
});

describe('which format the graphics card gets', () => {
  const card = (...names: string[]) => ({ has: (n: string) => names.includes(n) });
  const [ASTC, ETC, BPTC, S3TC, S3SRGB] = ['WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc', 'EXT_texture_compression_bptc', 'WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_s3tc_srgb'];
  const phone = { platform: 'Linux armv81', userAgent: 'Mozilla/5.0 (Linux; Android 15)' };
  const desk = { platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' };
  const linux = { platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' };

  it('is the one the files are made of where that exists', () => {
    const t = blockTable(blockFamilies(card(ASTC, ETC), phone));
    expect(t.uastc.map((f) => f?.format)).toEqual([RGBA_ASTC_4x4_Format, RGBA_ASTC_4x4_Format]);
    expect(t.etc1s[0]?.format).toBe(RGB_ETC2_Format);
  });

  it('is the same for both kinds of file with alpha, because they share array textures', () => {
    const families: BlockFamily[] = ['astc', 'bptc', 'etc2', 's3tc'];
    for (let bits = 1; bits < 16; bits++) {
      const t = blockTable(new Set(families.filter((_, i) => bits & (1 << i))));
      expect(t.etc1s[1]).toEqual(t.uastc[1]);
      expect(t.etc1s[1]).not.toBeNull();
    }
  });

  it('is BC7 on the graphics card of a PC, for everything', () => {
    const t = blockTable(blockFamilies(card(BPTC, S3TC, S3SRGB), desk));
    for (const f of [...t.uastc, ...t.etc1s]) expect(f?.format).toBe(RGBA_BPTC_Format);
  });

  it('is never one that Linux only pretends to have', () => {
    expect([...blockFamilies(card(ASTC, ETC, BPTC, S3TC, S3SRGB), linux)].sort()).toEqual(['bptc', 's3tc']);
  });

  it('is none without the sRGB kinds or without any extension', () => {
    expect(blockFamilies(card(S3TC), desk).size).toBe(0);
    expect(blockFamilies(card(), phone).size).toBe(0);
  });
});

describe('who takes the compressed copies', () => {
  const gl = { capabilities: { getMaxAnisotropy: () => 16 }, extensions: { has: () => true } };
  const of = (level: keyof typeof GRAPHICS, touch: boolean, side: number) => {
    const { textureSize, blocks } = textureLimits(GRAPHICS[level], gl, { touch, side });
    return [textureSize, !!blocks];
  };
  beforeEach(() => void vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' }));
  afterEach(() => void vi.unstubAllGlobals());

  it('is Low and Medium on a computer, and nobody on High and Ultra', () => {
    expect(of('low', false, 1080)).toEqual([512, true]);
    expect(of('medium', false, 1080)).toEqual([1024, true]);
    expect(of('high', false, 1080)).toEqual([2048, false]);
    expect(of('ultra', false, 1080)).toEqual([2048, false]);
  });

  it('is every phone and tablet, on a phone with smaller pictures', () => {
    expect(of('medium', true, 390)).toEqual([512, true]);
    expect(of('high', true, 390)).toEqual([1024, true]);
    expect(of('medium', true, 834)).toEqual([1024, true]);
    expect(of('high', true, 834)).toEqual([2048, true]);
  });
});

describe('AssetManager', () => {
  const blocks = new Set<BlockFamily>(['astc']);
  let asked: string[] = [];
  let assets: AssetManager;
  beforeEach(() => {
    asked = [];
    Object.assign(unpacker, { made: 0, asked: 0, broken: false, unpack: () => unpacked(8) });
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return new Response(new Uint8Array(16));
    });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close: () => undefined }));
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    assets = new AssetManager('/game/');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const limits = (textureSize: number, compressed = true) => assets.setLimits({ anisotropy: 4, textureSize, blocks: compressed ? blocks : null });

  it('takes the copy of the right size, with the base path of the page', async () => {
    limits(512);
    const t = await assets.texture('textures/a_albedo.webp', { srgb: true });
    expect(t).toBeInstanceOf(CompressedTexture);
    expect(t!.colorSpace).toBe(SRGBColorSpace);
    expect(t!.anisotropy).toBe(4);
    limits(1024);
    await assets.texture('textures/a_albedo.webp', { srgb: true });
    limits(2048);
    await assets.texture('textures/a_albedo.webp', { srgb: true });
    expect(asked).toEqual(['/game/ktx2/512/textures/a_albedo.ktx2', '/game/ktx2/1024/textures/a_albedo.ktx2', '/game/ktx2/1024/textures/a_albedo.ktx2']);
    expect(unpacker.made).toBe(1);
  });

  it('is content with 512 where 1024 was not made, and with WebP where nothing was made', async () => {
    limits(1024);
    await assets.texture('textures/b_orm.webp');
    expect(await assets.texture('textures/c_albedo.webp')).not.toBeInstanceOf(CompressedTexture);
    expect(asked).toEqual(['/game/ktx2/512/textures/b_orm.ktx2', '/game/textures/c_albedo.webp']);
  });

  it('has a WebP of half the size for whoever can use no more', async () => {
    limits(2048, false);
    expect(assets.sized('textures/c_albedo.webp', 1024)).toBe('ktx2/1024/textures/c_albedo.webp');
    expect(assets.sized('textures/c_albedo.webp', 2048)).toBe('textures/c_albedo.webp');
    expect(assets.sized('textures/b_orm.webp', 1024)).toBe('textures/b_orm.webp');
    expect(await assets.texture(assets.sized('textures/c_albedo.webp', 1024))).toBeTruthy();
    expect(asked).toEqual(['/game/ktx2/1024/textures/c_albedo.webp']);
  });

  it('leaves the compressed copy its place where there is one', async () => {
    limits(2048, false);
    expect(assets.sized('textures/a_albedo.webp', 1024)).toBe('ktx2/1024/textures/a_albedo.webp');
    limits(512);
    expect(await assets.texture(assets.sized('textures/a_albedo.webp', 512))).toBeInstanceOf(CompressedTexture);
    expect(asked).toEqual(['/game/ktx2/512/textures/a_albedo.ktx2']);
  });

  it('has the WebP early for whoever cannot wait for the copy, and does not keep it', async () => {
    limits(1024);
    const early = await assets.early('textures/a_albedo.webp', { srgb: true });
    expect(early).not.toBeInstanceOf(CompressedTexture);
    expect(early!.colorSpace).toBe(SRGBColorSpace);
    expect(unpacker.made).toBe(0);
    expect(await assets.texture('textures/a_albedo.webp', { srgb: true })).toBeInstanceOf(CompressedTexture);
    expect(asked).toEqual(['/game/textures/a_albedo.webp', '/game/ktx2/1024/textures/a_albedo.ktx2']);
  });

  it('has nothing early where the WebP is what everybody gets', async () => {
    limits(1024);
    expect(await assets.early('textures/c_albedo.webp')).toBeNull();
    limits(1024, false);
    expect(await assets.early('textures/a_albedo.webp')).toBeNull();
    expect(asked).toEqual([]);
  });

  it('never touches them when they are switched off, and never for a picture turned upside down', async () => {
    limits(1024, false);
    await assets.texture('textures/a_albedo.webp');
    limits(1024);
    await assets.texture('textures/a_albedo.webp', { flipY: true });
    expect(asked).toEqual(['/game/textures/a_albedo.webp', '/game/textures/a_albedo.webp']);
    expect(unpacker.made).toBe(0);
  });

  it('falls back to WebP when a file is damaged or missing on the server, and counts nothing as lost', async () => {
    limits(512);
    unpacker.unpack = () => Promise.reject(new Error('damaged'));
    const t = await assets.texture('textures/a_albedo.webp');
    expect(t).toBeTruthy();
    expect(t).not.toBeInstanceOf(CompressedTexture);
    vi.stubGlobal('fetch', async (url: string) => new Response(url.includes('ktx2') ? null : new Uint8Array(16), { status: url.includes('ktx2') ? 404 : 200 }));
    expect(await assets.texture('textures/b_orm.webp')).toBeTruthy();
    expect(assets.takeLost()).toBe(0);
  });

  it('does not even download the copies once the transcoder has failed', async () => {
    limits(512);
    unpacker.broken = true;
    expect(await assets.texture('textures/a_albedo.webp')).toBeTruthy();
    expect(asked).toEqual(['/game/textures/a_albedo.webp']);
    expect(assets.takeLost()).toBe(0);
  });

  it('lets only the first part of a world wait for a file that does not come, and asks again for the next race', async () => {
    limits(512, false);
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return new Response(null, { status: 404 });
    });
    assets.ofPlace = true;
    expect(await assets.texture('textures/a_albedo.webp')).toBeNull();
    expect(await assets.texture('textures/a_albedo.webp', { srgb: true })).toBeNull();
    expect(asked).toHaveLength(1);
    expect(assets.takeLost()).toBe(2);
    expect(await assets.texture('textures/a_albedo.webp')).toBeNull();
    expect(asked).toHaveLength(2);
    // The garage asks every time.
    assets.ofPlace = false;
    assets.takeLost();
    await assets.texture('textures/c_albedo.webp');
    await assets.texture('textures/c_albedo.webp');
    expect(asked).toHaveLength(4);
  });

  it('counts the bytes that were asked for and those that are settled, also when a file fails', async () => {
    limits(512, false);
    vi.stubGlobal('fetch', async () => {
      expect(assets.traffic).toEqual({ asked: 1, settled: 0 });
      return new Response(new Uint8Array(16));
    });
    expect(await assets.texture('textures/a_albedo.webp')).toBeTruthy();
    expect(assets.traffic).toEqual({ asked: 1, settled: 1 });
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    await assets.texture('textures/c_albedo.webp');
    expect(assets.traffic).toEqual({ asked: 2, settled: 2 });
  });

  it('names the content in the address', () => {
    expect(assets.url('textures/v.webp')).toBe('/game/textures/v.webp?v=0a1b2c3d');
    expect(assets.url('/textures/a_albedo.webp')).toBe('/game/textures/a_albedo.webp');
    expect(assets.url('https://x.test/transcoder.wasm')).toBe('https://x.test/transcoder.wasm');
  });

  it('puts the layers of several files into one array, and lets go of its own copy once the card has it', async () => {
    limits(512);
    const files = [unpacked(8, 2, 1), unpacked(8, 1, 2)];
    unpacker.unpack = () => files.shift();
    const t = await assets.layers(['textures/x/layers', 'textures/y/layers', 'textures/x/layers'], { srgb: true });
    expect(t).toBeInstanceOf(CompressedArrayTexture);
    expect(t!.image).toMatchObject({ width: 8, height: 8, depth: 5 });
    expect(asked).toHaveLength(2);
    const { data } = t!.mipmaps[0];
    expect([...(data as Uint8Array)].filter((_, i) => i % 64 === 0)).toEqual([1, 1, 2, 1, 1]);
    (t!.onUpdate as unknown as (t: Texture) => void)(t!);
    expect(t!.mipmaps[0].data.byteLength).toBe(0);
  });

  it('fetches a file once while a world loads, for the array and for whoever wants the picture alone', async () => {
    limits(512);
    unpacker.unpack = () => unpacked(8);
    assets.ofPlace = true;
    const [alone, array] = await Promise.all([assets.packed('textures/x/layers', { srgb: true }), assets.layers(['textures/x/layers'], { srgb: true })]);
    expect(await assets.packed('textures/x/layers', { srgb: true })).toBe(alone);
    expect(alone).toBeInstanceOf(CompressedTexture);
    expect(asked).toHaveLength(1);
    // The array lets go of its copy; the picture keeps its own.
    (array!.onUpdate as unknown as (t: Texture) => void)(array!);
    expect(alone!.mipmaps![0]).toMatchObject({ data: { byteLength: 64 } });
    // Nothing is kept for later: the next world opens it anew.
    assets.takeLost();
    await assets.layers(['textures/x/layers']);
    expect(asked).toHaveLength(2);
    limits(512, false);
    expect(await assets.packed('textures/x/layers')).toBeNull();
  });

  it('has no array when one file is missing or of another size', async () => {
    limits(512);
    expect(await assets.layers(['textures/x/layers', 'textures/nowhere'])).toBeNull();
    expect(asked).toHaveLength(0);
    const files = [unpacked(8), unpacked(16)];
    unpacker.unpack = () => files.shift();
    expect(await assets.layers(['textures/x/layers', 'textures/y/layers'])).toBeNull();
    limits(512, false);
    expect(await assets.layers(['textures/x/layers'])).toBeNull();
  });

  it('releases them with the place and with the limits', async () => {
    limits(512);
    assets.ofPlace = true;
    const first = await assets.texture('textures/a_albedo.webp');
    assets.ofPlace = false;
    const gone = vi.fn();
    first!.addEventListener('dispose', gone);
    assets.releasePlace();
    await Promise.resolve();
    expect(gone).toHaveBeenCalledTimes(1);
    const second = await assets.texture('textures/a_albedo.webp');
    expect(second).not.toBe(first);
    second!.addEventListener('dispose', gone);
    limits(512, false);
    await Promise.resolve();
    expect(gone).toHaveBeenCalledTimes(2);
    expect(await assets.texture('textures/a_albedo.webp')).not.toBeInstanceOf(CompressedTexture);
  });
});

describe('the files', () => {
  it('are made of the pictures as they are now (if not: npm run textures)', () => {
    const known = new Map<string, string>();
    const now = (path: string): string => {
      const file = join(ROOT, 'public', path);
      if (!known.has(path)) known.set(path, existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16) : 'gone');
      return known.get(path)!;
    };
    const stale = Object.entries(index.files).filter(([name, copy]) =>
      !existsSync(join(ROOT, 'public', name)) || statSync(join(ROOT, 'public', name)).size !== copy.bytes || Object.entries(copy.from).some(([path, [, hash]]) => now(path) !== hash));
    expect(stale.map(([name]) => name)).toEqual([]);
    expect(Object.keys(index.files).length).toBeGreaterThan(200);
  });

  it('leave no picture out (if they do: npm run textures)', () => {
    const known = new Set([...index.unused, ...Object.values(index.files).flatMap((copy) => Object.keys(copy.from))]);
    const pictures = readdirSync(join(ROOT, 'public'), { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.webp') && !name.startsWith('ktx2') && !/(^|\/)\./.test(name));
    expect(pictures.filter((name) => !known.has(name))).toEqual([]);
  });

  it('cover the ground and the tree tops of every track', async () => {
    const missing: string[] = [];
    for (const { id } of TRACKS) {
      const { terrain } = await loadWorld(id);
      const wanted = Object.values(groundOf(terrain)).flatMap(({ surface }) => ['ground', 'relief'].map((x) => `${surface}_${x}`));
      wanted.push(...['albedo', 'normal', 'orm'].map((x) => `${canopyOf(terrain).surface}_${x}`));
      for (const name of wanted) if (!index.files[`ktx2/512/textures/surfaces/${name}.ktx2`]) missing.push(`${id}: ${name}`);
    }
    expect(missing).toEqual([]);
  });

  /** The real transcoder of three.js behind the real worker, without a browser. */
  const inWorker = async (table: BlockTable, files: string[]): Promise<(Unpacked & { error?: string })[]> => {
    const three = join(createRequire(import.meta.url).resolve('three'), '..', '..', 'examples', 'jsm', 'libs', 'basis');
    const code = `${readFileSync(join(three, 'basis_transcoder.js'), 'utf8')}\n${readFileSync(join(ROOT, 'src/core/ktx2/worker.js'), 'utf8')}`;
    const answers: ((data: never) => void)[] = [];
    const self: { onmessage?: (e: { data: unknown }) => void; postMessage(data: never): void; location: { href: string } } = { location: { href: '' }, postMessage: (data) => answers.shift()?.(data) };
    // Without `process` it takes itself to be in a browser's worker.
    new Function('self', 'importScripts', 'module', 'exports', 'define', 'process', code)(self, () => undefined);
    self.onmessage!({ data: { module: await WebAssembly.compile(readFileSync(join(three, 'basis_transcoder.wasm'))), table } });
    const out: Unpacked[] = [];
    for (const [id, file] of files.entries()) {
      const answer = new Promise<Unpacked>((resolve) => answers.push(resolve as never));
      const bytes = file ? readFileSync(join(ROOT, 'public', file)) : Buffer.from('no such thing');
      self.onmessage!({ data: { id, file: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) } });
      out.push(await answer);
    }
    return out;
  };

  it('unpack to blocks with all mip levels and layers, and a damaged one to an error', async () => {
    const table = blockTable(new Set<BlockFamily>(['astc', 'etc2']));
    const [colour, leaves, relief, array, broken] = await inWorker(table, [
      'ktx2/512/textures/surfaces/stonewall_albedo.ktx2', 'ktx2/512/textures/flora/tree_albedo.ktx2', 'ktx2/512/textures/surfaces/granite_relief.ktx2',
      'ktx2/512/textures/landmarks/layers_colour.ktx2', '',
    ]);
    expect(colour.format).toBe(RGB_ETC2_Format);
    expect(colour.levels.map((l) => l.width)).toEqual([512, 256, 128, 64, 32, 16, 8, 4, 2, 1]);
    // Half a byte per pixel, and a whole one with alpha.
    expect(colour.levels[0].data.byteLength).toBe(512 * 512 / 2);
    expect(leaves.levels[0].data.byteLength).toBe(512 * 512);
    expect(leaves.format).toBe(relief.format);
    expect(relief.format).toBe(RGBA_ASTC_4x4_Format);
    expect(array.layers).toBe(20);
    expect(array.levels[0].data.byteLength).toBe(512 * 512 * 20);
    expect(broken.error).toBeTruthy();
  });
});
