import { BoxGeometry, BufferAttribute, Color, Texture, type BufferGeometry, type Mesh, type Scene, type ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import { AZIMUTHS, ELEVATIONS, bakeImpostors } from '../../src/world/shaders/foliageImpostor';

const plant = (height: number): BufferGeometry => {
  const g = new BoxGeometry(1, height, 1);
  g.setAttribute('aShade', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4));
  return g;
};
const camera = (render: (mesh: Mesh<BufferGeometry, ShaderMaterial>) => void, setRenderTarget: (t: WebGLRenderTarget | null) => void = () => {}): WebGLRenderer => ({
  autoClear: true, shadowMap: { autoUpdate: true }, getRenderTarget: () => null, setRenderTarget, clear() {},
  getClearColor: (c: Color) => c, getClearAlpha: () => 1, setClearColor() {},
  render: (scene: Scene) => render(scene.children[0] as Mesh<BufferGeometry, ShaderMaterial>),
}) as unknown as WebGLRenderer;
const sources = () => [plant(2), plant(6)].map((geometry) => ({ geometry, albedo: new Texture() }));

describe('the photographer of the plants', () => {
  it('gives back everything it sent to the graphics card', () => {
    // three.js frees the buffers of the attributes that a geometry still has when it is disposed of, and of those it has drawn only.
    const sent = new Set<unknown>();
    const seen = new Set<BufferGeometry>();
    const targets = new Set<WebGLRenderTarget>();
    const attributes = (g: BufferGeometry): unknown[] => [g.index, ...Object.values(g.attributes)];
    const atlas = bakeImpostors(camera(({ geometry }) => {
      for (const a of attributes(geometry)) sent.add(a);
      if (seen.has(geometry)) return;
      seen.add(geometry);
      geometry.addEventListener('dispose', () => attributes(geometry).forEach((a) => sent.delete(a)));
    }, (t) => {
      if (!t || targets.has(t)) return;
      targets.add(t);
      t.addEventListener('dispose', () => targets.delete(t));
    }), sources(), 512);
    expect(seen.size).toBeGreaterThan(2);
    expect(sent.size).toBe(0);
    // What stays are the two pictures that are drawn.
    expect([...targets]).toEqual(expect.arrayContaining([atlas.colour, atlas.data]));
    expect(targets.size).toBe(2);
  });

  it('spreads the depth to every corner of a picture, and never into the next one', () => {
    const jumps: number[] = [];
    let cells: number[][] = [];
    const atlas = bakeImpostors(camera(({ geometry, material }) => {
      const jump = material.uniforms.uJump?.value as number | undefined;
      if (!jump) return;
      jumps.push(jump);
      const a = geometry.getAttribute('aCell');
      cells = Array.from({ length: a.count / 4 }, (_, i) => [a.getX(i * 4), a.getY(i * 4), a.getZ(i * 4), a.getW(i * 4)]);
    }), sources(), 512);
    expect(cells).toHaveLength(2 * ELEVATIONS.length * AZIMUTHS);
    const longest = Math.max(...cells.map(([x, y, right, top]) => Math.max(right - x, top - y)));
    // Halved from step to step down to 1, together at least as far as the longest side.
    expect(jumps.at(-1)).toBe(1);
    for (let i = 1; i < jumps.length; i++) expect(jumps[i]).toBe(jumps[i - 1] / 2);
    expect(jumps.reduce((a, b) => a + b)).toBeGreaterThanOrEqual(longest - 1);
    for (const [x, y, right, top] of cells) {
      expect(Number.isInteger(x) && Number.isInteger(right)).toBe(true);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.max(right, top)).toBeLessThanOrEqual(512);
    }
    for (const [i, a] of cells.entries()) for (const b of cells.slice(i + 1)) expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]).toBe(false);
    // Each picture that the shader looks up is one of these cells.
    for (const [i, r] of atlas.rects.entries()) expect([r.x, r.y, r.x + r.z, r.y + r.w].map((v) => Math.round(v * 512)), `picture ${i}`).toEqual(cells.find(([x, y]) => x === Math.round(r.x * 512) && y === Math.round(r.y * 512)));
  });
});
