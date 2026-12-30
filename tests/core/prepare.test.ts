import { PerspectiveCamera, Scene } from 'three';
import { expect, it } from 'vitest';
import { PostProcessing } from '../../src/effects/PostProcessing';

it('builds programs for the target the scene is drawn into, or they would all be built again for the first picture', async () => {
  const picture = {};
  let target: unknown = null;
  const built: unknown[] = [];
  const renderer = {
    setRenderTarget: (t: unknown) => (target = t),
    compileAsync: () => {
      built.push(target);
      return Promise.resolve();
    },
  };
  await PostProcessing.prototype.prepare.call({ renderer, target: picture } as unknown as PostProcessing, new Scene(), new PerspectiveCamera());
  expect(built).toEqual([picture]);
  expect(target).toBeNull();
});
