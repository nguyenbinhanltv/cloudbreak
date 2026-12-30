import { describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import type { AssetManager } from '../../src/core/AssetManager';
import { TRACKS } from '../../src/config/GameConfig';
import { terrain as haivan } from '../../src/tracks/haivan/terrain';
import { RoadPath } from '../../src/world/RoadPath';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';
import { buildLand } from '../../src/world/shaders/terrainFallback';
import { landCode } from '../../src/world/shaders/terrainMaterial';

const nothing = { json: async () => null, binary: async () => null } as unknown as AssetManager;

describe('ground shader', () => {
  it('has only what the plan asks for', () => {
    const plain = landCode({}, 1, false);
    expect(plain.declarations).not.toContain('landJoint');
    expect(plain.surface).toContain('float swash');
    expect(plain.surface).not.toContain('vec4 extra');
    expect(landCode({}, 0, false).surface).not.toContain('swash');
    expect(landCode({}, 0.3, true).surface).toContain('vec4 extra');
    const walls = landCode({ faces: { beds: { size: 6, depth: 0.6 }, flutes: { size: 9, depth: 0.5 } } }, 0, false).declarations;
    expect(walls).toContain('landJoint');
    for (const code of [plain.declarations + plain.surface, walls]) {
      expect(code).not.toMatch(/undefined|NaN|\[object/);
      expect(code.split('{').length).toBe(code.split('}').length);
    }
  });

  it('puts the code of a place where it can change masks and colour', () => {
    const { declarations, surface } = landCode({ shader: { declarations: 'uniform float uLabStep;', cover: 'grass = 0.25;', surface: 'color.r = uLabStep;' } }, 1, false);
    expect(declarations).toContain('uniform float uLabStep;');
    expect(surface.indexOf('grass = 0.25;')).toBeLessThan(surface.indexOf('float forest ='));
    expect(surface.indexOf('color.r = uLabStep;')).toBeGreaterThan(surface.indexOf('color = mix( nearColor, farColor, away );'));
  });

  it('gives every plan a program of its own', () => {
    const keys = [landCode({}, 1, false), landCode(haivan, 1, false), landCode(haivan, 0.3, false), landCode(haivan, 1, true)].map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe.each(TRACKS.map((t) => [t.id, t] as const))('a rough land for %s without sketch and files', (_, track) => {
  it('meets the road on both sides and has no holes', async () => {
    const path = new RoadPath(track);
    const land = buildLand(path);
    for (const l of land.levels) expect(l.heights.every((h) => Number.isFinite(h))).toBe(true);
    // The whole road lies on the finest grid.
    const l = land.levels[0];
    for (let i = 0; i < path.count; i += 50) {
      expect(path.x[i]).toBeGreaterThan(l.x0 + 100);
      expect(path.x[i]).toBeLessThan(l.x0 + (l.nx - 1) * l.cell - 100);
      expect(path.z[i]).toBeGreaterThan(l.z0 + 100);
      expect(path.z[i]).toBeLessThan(l.z0 + (l.nz - 1) * l.cell - 100);
    }
    const terrain = new TerrainGenerator();
    await terrain.prepare({ assets: nothing, path, quality: GRAPHICS.low });
    let far = 0;
    let all = 0;
    for (let i = 0; i < path.count; i += 20) {
      const s = path.sMin + i;
      for (const side of ['left', 'right'] as const) {
        const sign = side === 'left' ? -1 : 1;
        const e = (side === 'left' ? path.halfLeft : path.halfRight)[i] + track.shoulder;
        const wall = path.wallHeight(s, side);
        const o = e + 2.5 + wall * 0.3;
        const y = terrain.heightAt(path.x[i] + Math.cos(path.heading[i]) * sign * o, path.z[i] - Math.sin(path.heading[i]) * sign * o);
        all++;
        if (Math.abs(y - path.y[i] - (wall > 0.4 ? wall : 0) - Math.tan(path.bank[i]) * sign * e) > 3) far++;
      }
    }
    expect(far / all).toBeLessThan(0.03);
  });
});
