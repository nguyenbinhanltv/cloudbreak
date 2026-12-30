import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { layOutRoadside } from '../../src/world/landmarks/layout';
import { COUNTRY, SURFACES } from '../../src/world/landmarks/surfaces';
import { RoadPath } from '../../src/world/RoadPath';

interface Node {
  name: string;
  extras?: { surfaces?: string[]; pictures?: string[]; wires?: number[][]; groups?: { count: number }[] };
}
/** The nodes in the JSON part of a GLB. */
function nodes(file: string): Node[] {
  const bytes = readFileSync(`public/models/${file}.glb`);
  return (JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as { nodes: Node[] }).nodes;
}
const sheet = (folder: string): string[] => Object.keys((JSON.parse(readFileSync(`public/textures/${folder}/prints.json`, 'utf8')) as { cells: object }).cells);
const SHARED = ['signs', 'poles', 'farm', 'street', 'houses'];
const models = new Map(SHARED.flatMap((f) => nodes(`landmarks/${f}`).map((n) => [n.name, n] as const)));

describe('the shared model files', () => {
  it.each(SHARED)('%s has three levels of everything', (file) => {
    const names = nodes(`landmarks/${file}`).map((n) => n.name);
    for (const name of names.filter((n) => !/_lod\d$/.test(n))) expect(names).toEqual(expect.arrayContaining([`${name}_lod1`, `${name}_lod2`]));
  });

  it('use only surfaces and pictures that exist', () => {
    const surfaces = new Set([...SURFACES, ...COUNTRY.layers].map((l) => l.name));
    const pictures = new Set(sheet('landmarks'));
    for (const { name, extras } of models.values()) {
      for (const s of extras?.surfaces ?? []) expect(surfaces.has(s), `${name}: ${s}`).toBe(true);
      // `slot=picture`; a slot without a picture stays blank until a plan fills it.
      for (const p of extras?.pictures ?? []) expect(['', ...pictures], `${name}: ${p}`).toContain(p.split('=').pop());
    }
  });

  it('have as many insulators as their wires need', () => {
    for (const { name, extras } of models.values()) if (extras?.wires && extras.groups) expect(extras.groups.reduce((n, g) => n + g.count, 0), name).toBe(extras.wires.length);
  });
});

describe('the print sheets', () => {
  const places = readdirSync('public/textures').filter((f) => f !== 'landmarks' && existsSync(`public/textures/${f}/prints.json`));

  it('exist for every track that is still to be built', () => {
    expect(places).toEqual(expect.arrayContaining(['mapileng', 'khaupha', 'oquyho', 'vinhhy', 'ngoanmuc']));
  });

  it.each(places)('%s has every sign the layout asks for', (place) => {
    const known = [...sheet(place), ...sheet('landmarks')];
    const path = new RoadPath(TRACKS.find((t) => t.id === place)!);
    for (const { sign } of layOutRoadside(path).signs) expect(known.includes(sign) || known.includes(sign.replace(/[a-z]$/, '')) || nodes('landmarks/furniture').some((n) => n.name === sign), sign).toBe(true);
    expect(known.filter((n) => /^km\d+$/.test(n)).length).toBeGreaterThanOrEqual(4);
  });
});
