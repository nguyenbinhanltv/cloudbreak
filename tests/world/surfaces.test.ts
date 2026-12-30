import { Texture } from 'three';
import { describe, expect, it } from 'vitest';
import type { AssetManager } from '../../src/core/AssetManager';
import { loadWorld } from '../../src/tracks/worlds';
import { SURFACES, loadSurface, type SurfaceName } from '../../src/world/road/surfaces';
import { groundOf } from '../../src/world/shaders/terrainMaterial';

/** Stands in for the files: notes what is asked for. */
const files = (compressed: boolean): { assets: AssetManager; asked: string[] } => {
  const asked: string[] = [];
  const give = async (path: string, there = true): Promise<Texture | null> => (asked.push(path), there ? new Texture() : null);
  return { assets: { packed: (path: string) => give(path, compressed), texture: (path: string) => give(path) } as unknown as AssetManager, asked };
};

describe('the pictures of a surface beside the road', () => {
  it.each(['haivan', 'mapileng', 'khaupha', 'oquyho', 'vinhhy', 'ngoanmuc'])('are those of the land where it wears the same: %s', async (id) => {
    const world = await loadWorld(id);
    const land = new Set(Object.values(groundOf(world.terrain)).map((layer) => layer.surface));
    for (const name of Object.keys(SURFACES) as SurfaceName[]) {
      const { assets, asked } = files(true);
      const set = await loadSurface(assets, name, world);
      expect(!!set.packed, name).toBe(land.has(name));
      const wanted = land.has(name) ? ['_ground', '_relief'] : ['_albedo.webp', '_normal.webp', '_orm.webp'];
      expect(asked).toEqual(wanted.map((end) => `textures/surfaces/${name}${end}`));
    }
  });

  it('are its own where nothing is compressed, and where there is no land', async () => {
    const world = await loadWorld('haivan');
    for (const [compressed, place] of [[false, world], [true, undefined]] as const) {
      const { assets, asked } = files(compressed);
      const set = await loadSurface(assets, 'granite', place);
      expect(set.packed).toBeUndefined();
      expect(new Set([set.albedo, set.normal, set.orm]).size).toBe(3);
      expect(asked.filter((path) => path.endsWith('.webp'))).toHaveLength(3);
    }
  });
});
