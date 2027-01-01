import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetManager, type PlaceFiles } from '../../src/core/AssetManager';
import { TRACKS } from '../../src/config/GameConfig';
import { hasWorld, loadWorld } from '../../src/tracks/worlds';

vi.mock('virtual:assets', () => ({
  default: Object.fromEntries(['land.bin', 'next.bin', 'a.webp', 'ktx2/1024/a.ktx2', 'ktx2/512/a.ktx2', 'ktx2/512/b.ktx2'].map((name) => [name, [16, '1']])),
}));

const PLACE: PlaceFiles = { files: ['land.bin', 'next.bin', 'gone.bin'], pictures: ['a.webp'], copies: ['a', 'b'] };

describe('the files of a place', () => {
  let asked: string[] = [];
  let stopped = 0;
  let answer: (url: string) => Promise<Response>;
  let assets: AssetManager;
  beforeEach(() => {
    asked = [];
    stopped = 0;
    answer = async () => new Response(new Uint8Array(16));
    vi.stubGlobal('fetch', (url: string, { signal }: { signal: AbortSignal }) => {
      asked.push(url.replace(/\?.*/, ''));
      return new Promise((done, failed) => {
        signal.addEventListener('abort', () => (stopped++, failed(signal.reason)));
        answer(url).then(done, failed);
      });
    });
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    assets = new AssetManager('/');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const soon = (): Promise<void> => new Promise((done) => setTimeout(done, 5));

  it('are asked for at once, and only once', async () => {
    assets.expect(PLACE);
    assets.expect(PLACE);
    await soon();
    expect(asked).toEqual(['/land.bin', '/next.bin', '/a.webp']);
    expect((await assets.binary('land.bin'))!.byteLength).toBe(16);
    expect(asked).toHaveLength(3);
    // What was taken is gone: a second world asks anew.
    await assets.binary('land.bin');
    expect(asked).toHaveLength(4);
  });

  it('are the compressed copies where those are in use, in the size of the preset', async () => {
    assets.setLimits({ anisotropy: 4, textureSize: 1024, blocks: new Set(['astc']) });
    assets.expect(PLACE);
    await soon();
    expect(asked).toEqual(['/land.bin', '/next.bin', '/ktx2/1024/a.ktx2', '/ktx2/512/b.ktx2']);
  });

  it('are given up when the player goes somewhere else, and can be had again later', async () => {
    answer = () => new Promise(() => undefined);
    assets.ofPlace = true;
    assets.expect(PLACE);
    await soon();
    assets.releasePlace();
    await soon();
    expect(stopped).toBe(3);
    expect(assets.takeLost()).toBe(0);
    answer = async () => new Response(new Uint8Array(16));
    expect(await assets.binary('land.bin')).not.toBeNull();
    expect(assets.traffic.settled).toBe(assets.traffic.asked);
  });

  it('are missed by the part that needs them when they do not come, not by anybody before', async () => {
    answer = async () => new Response(null, { status: 500 });
    assets.expect(PLACE);
    await soon();
    expect(assets.takeLost()).toBe(0);
    expect(await assets.binary('land.bin')).toBeNull();
    expect(assets.takeLost()).toBe(1);
  });
});

it('every list of a place names files that are there', async () => {
  let lists = 0;
  for (const { id } of TRACKS.filter((t) => hasWorld(t.id))) {
    const { files } = await loadWorld(id);
    if (!files) continue;
    lists++;
    const names = [...files.files, ...files.pictures, ...files.copies.map((name) => `ktx2/512/${name}.ktx2`)];
    expect(names.filter((name) => !existsSync(join(import.meta.dirname, '../../public', name))), id).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  }
  expect(lists).toBeGreaterThan(0);
});
