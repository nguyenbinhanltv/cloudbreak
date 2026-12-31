import { ShaderLib, Texture, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { loadWorld } from '../../src/tracks/worlds';
import { createRoadsideMaterial, type RoadsidePart } from '../../src/world/road/roadsideMaterials';

vi.mock('../../src/world/road/noise', async (original) => ({ ...(await original<object>()), getNoiseTexture: () => null }));

/** The code that the card would be given for it, and its own numbers. */
function built(material: MeshStandardMaterial): { key: string; code: string; uniforms: Record<string, { value: unknown }> } {
  const { vertexShader, fragmentShader } = ShaderLib.physical;
  const shader = { vertexShader, fragmentShader, uniforms: {} } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, null as unknown as WebGLRenderer);
  return { key: material.customProgramCacheKey(), code: shader.vertexShader + shader.fragmentShader, uniforms: shader.uniforms };
}
const STONES = [['concrete', 'concrete'], ['stone', 'stonewall'], ['granite', 'granite'], ['fieldstone', 'fieldstone'], ['earth', 'soil'], ['shoulder', 'soil']] as const;

describe('the stone and concrete beside a road', () => {
  it.each(['haivan', 'mapileng', 'khaupha', 'oquyho', 'vinhhy', 'ngoanmuc'])('wear one program, or two where some pictures are packed: %s', async (id) => {
    const look = (await loadWorld(id)).road.masonry;
    const programs = new Map<string, string>();
    const make = (part: RoadsidePart, surface: (typeof STONES)[number][1], packed: boolean) => {
      const made = built(createRoadsideMaterial(part, surface, { albedo: new Texture(), normal: new Texture(), orm: new Texture(), packed }, look));
      // Two that share a program must be of the same code, or the second would look like the first.
      expect(programs.get(made.key) ?? made.code).toBe(made.code);
      programs.set(made.key, made.code);
      return made;
    };
    for (const packed of [false, true]) for (const [part, surface] of STONES) make(part, surface, packed);
    expect(programs.size).toBe(2);
    expect(make('concrete', 'concrete', false).uniforms.uTile.value).not.toBe(make('stone', 'stonewall', false).uniforms.uTile.value);
    make('retaining', 'concrete', false);
    make('retaining', 'concrete', true);
    expect(programs.size).toBe(4);
  });
});
