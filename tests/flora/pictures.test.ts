import { BoxGeometry, BufferAttribute, Color, Texture, type BufferGeometry, type Mesh, type Scene, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { bakeImpostors } from '../../src/world/shaders/foliageImpostor';

describe('the photographer of the plants', () => {
  it('gives back everything it sent to the graphics card', () => {
    // three.js frees the buffers of the attributes that a geometry still has when it is disposed of, and of those it has drawn only.
    const sent = new Set<unknown>();
    const seen = new Set<BufferGeometry>();
    const attributes = (g: BufferGeometry): unknown[] => [g.index, ...Object.values(g.attributes)];
    const renderer = {
      autoClear: true, shadowMap: { autoUpdate: true }, getRenderTarget: () => null, setRenderTarget() {}, clear() {},
      getClearColor: (c: Color) => c, getClearAlpha: () => 1, setClearColor() {},
      render(scene: Scene) {
        const { geometry } = scene.children[0] as Mesh;
        for (const a of attributes(geometry)) sent.add(a);
        if (seen.has(geometry)) return;
        seen.add(geometry);
        geometry.addEventListener('dispose', () => attributes(geometry).forEach((a) => sent.delete(a)));
      },
    } as unknown as WebGLRenderer;
    const plant = (height: number): BufferGeometry => {
      const g = new BoxGeometry(1, height, 1);
      g.setAttribute('aShade', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4));
      return g;
    };
    bakeImpostors(renderer, [plant(2), plant(6)].map((geometry) => ({ geometry, albedo: new Texture() })), 512);
    expect(seen.size).toBeGreaterThan(2);
    expect(sent.size).toBe(0);
  });
});
