import { WebGLRenderTarget, type WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { bakeInPieces, bakeMaterial } from '../../src/world/shaders/skyBake';

it('builds the program of a bake for the target it draws into, or it would be built twice and one of them never given back', async () => {
  const screen = {};
  let into: unknown = screen;
  const built: unknown[] = [];
  const drawn = new Set<unknown>();
  const renderer = {
    autoClear: true,
    getContext: () => ({ fenceSync: () => null, flush: () => undefined }),
    getRenderTarget: () => into,
    setRenderTarget: (target: unknown) => (into = target),
    compileAsync: () => {
      built.push(into);
      return Promise.resolve();
    },
    render: () => drawn.add(into),
  } as unknown as WebGLRenderer;
  const target = new WebGLRenderTarget(8, 8);
  await bakeInPieces(renderer, bakeMaterial('void main() {}', {}), target);
  expect(built).toEqual([target]);
  expect([...drawn]).toEqual([target]);
  expect(into).toBe(screen);
});
