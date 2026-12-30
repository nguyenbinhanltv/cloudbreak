import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { expect, it, vi } from 'vitest';

const NAME = 'ktx2/512/textures/surfaces/asphalt_albedo.ktx2';
const change = vi.hoisted(() => ({ index: (text: string): string => text }));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  const readFileSync = (path: string, encoding: 'utf8'): string => {
    const text = fs.readFileSync(path, encoding);
    return path.endsWith('ktx2.json') ? change.index(text) : text;
  };
  return { ...fs, readFileSync, default: { ...fs, readFileSync } };
});

/** What the game is told about the files below public/ (vite.config.ts). */
const list = async (command = 'serve'): Promise<Record<string, [bytes: number, version: string]>> => {
  const { default: config } = await import('../../vite.config');
  const plugin = (config as { plugins: Plugin[] }).plugins.find((p) => p.name === 'asset-manifest')!;
  (plugin.configResolved as (config: object) => void)({ command });
  const code = (plugin.load as (id: string) => string)('\0virtual:assets');
  return JSON.parse(code.replace(/^export default /, '')) as Awaited<ReturnType<typeof list>>;
};

it('the list of assets has every compressed copy, but none whose WebP has changed or that nobody knows', async () => {
  const all = await list();
  expect(all[NAME][0]).toBeGreaterThan(0);
  expect(all['textures/surfaces/asphalt_albedo.webp'][0]).toBeGreaterThan(0);
  const count = (files: object): number => Object.keys(files).filter((name) => name.startsWith('ktx2/')).length;

  const edit = (fn: (files: Record<string, { from: Record<string, [number, string]>; bytes: number }>) => void) => (text: string): string => {
    const index = JSON.parse(text);
    fn(index.files);
    return JSON.stringify(index);
  };
  for (const fn of [
    edit((files) => void (files[NAME].from['textures/surfaces/asphalt_albedo.webp'][0] += 1)),
    edit((files) => void (files[NAME].bytes += 1)),
    edit((files) => void delete files[NAME]),
  ]) {
    change.index = fn;
    const files = await list();
    expect(files[NAME]).toBeUndefined();
    expect(count(files)).toBe(count(all) - 1);
  }
});

it('a build gives every file a version and leaves out what only tools use', async () => {
  change.index = (text) => text;
  const [here, built] = [await list(), await list('build')];
  expect(Object.values(here).every(([, version]) => version === '')).toBe(true);
  expect(Object.values(built).every(([, version]) => /^[0-9a-f]{8}$/.test(version))).toBe(true);
  const left = Object.keys(here).filter((name) => !built[name]);
  expect(left).toContain('tracks/haivan.json');
  expect(left).toContain('models/landmarks/houses.glb');
  expect(left).toContain('textures/surfaces/canopy_karst_albedo.webp');
  // No place may name what is left out: a set of buildings, a surface with all three pictures.
  const sources = readdirSync(join(import.meta.dirname, '../../src/tracks'), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts')).map((name) => readFileSync(join(import.meta.dirname, '../../src/tracks', name), 'utf8')).join('\n');
  const names = left.filter((name) => !name.startsWith('tracks/')).map((name) => name.split('/').at(-1)!.replace(/(_albedo|_normal|_orm)?\.\w+$/, ''));
  for (const name of new Set(names)) expect(sources, name).not.toMatch(new RegExp(`['"\`]${name}['"\`]`));
});
