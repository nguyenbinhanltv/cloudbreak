import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { HaiVan } from '../../src/tracks/HaiVan';
import { ChunkManager } from '../../src/world/ChunkManager';
import { RoadPath } from '../../src/world/RoadPath';
import type { TerrainQuery } from '../../src/world/types';

const path = new RoadPath(HaiVan);
/** A long wall of rock across the map at z = -1000, as high as the test asks. */
const wall = (height: number): TerrainQuery => ({
  heightAt: (_x, z) => (Math.abs(z + 1000) < 60 ? height : 0),
  normalAt: (_x, _z, out) => out.set(0, 1, 0),
  masksAt: (_x, _z, out) => out,
});

function world() {
  const root = new Group();
  const material = new MeshBasicMaterial();
  const behind = new Mesh(new BoxGeometry(40, 40, 40), material);
  behind.position.set(0, 140, -2000);
  const near = new Mesh(new BoxGeometry(40, 40, 40), material);
  near.position.set(30, 120, -150);
  const train = new Mesh(new BoxGeometry(20, 4, 3), material);
  train.position.set(0, 140, -2000);
  train.userData.moving = true;
  root.add(behind, near, train);
  return { root, behind, near, train };
}

describe('ChunkManager', () => {
  it('hides what a mountain covers, keeps what is near, and never touches moving things', async () => {
    const { root, behind, near, train } = world();
    const chunks = new ChunkManager(path, wall(600));
    chunks.collect(root);
    expect(chunks.size).toBe(2);
    await chunks.bake();
    chunks.update(0);
    expect(behind.layers.mask).toBe(0);
    expect(near.layers.mask).not.toBe(0);
    expect(train.layers.mask).not.toBe(0);
    // Beyond the wall the far piece has to be there again.
    chunks.update(2000);
    expect(behind.layers.mask).not.toBe(0);
    // A free camera sees everything.
    chunks.update(0);
    chunks.update(null);
    expect(behind.layers.mask).not.toBe(0);
  });

  it('shows everything over open ground', async () => {
    const { root, behind } = world();
    const chunks = new ChunkManager(path, wall(20));
    chunks.collect(root);
    await chunks.bake();
    chunks.update(0);
    expect(behind.layers.mask).not.toBe(0);
    expect(chunks.shown).toBe(1);
  });
});
