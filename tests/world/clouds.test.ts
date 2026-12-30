import { PerspectiveCamera, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import { Air } from '../../src/world/atmosphere';
import { CloudSea } from '../../src/world/CloudSea';

describe('the sea of clouds in a picture and in the mirror beside it', () => {
  it('keeps what it draws into, or the card would make it anew twice a picture', () => {
    let target: WebGLRenderTarget | null = null;
    const renderer = {
      autoClear: true, getRenderTarget: () => null, setRenderTarget: (t: WebGLRenderTarget | null) => (target = t ?? target), render: () => undefined,
    } as unknown as WebGLRenderer;
    const air = new Air();
    const clouds = new CloudSea(renderer, GRAPHICS.high, air);
    Object.assign(clouds, { layer: { wind: [0, 0] } });
    const camera = new PerspectiveCamera();
    let made = 0;
    const draw = (width: number, height: number): WebGLRenderTarget => {
      clouds.render(camera, width, height);
      return target!;
    };
    for (const [w, h] of [[1920, 1080], [430, 105]]) draw(w, h).addEventListener('dispose', () => made++);
    for (let i = 0; i < 5; i++) {
      const picture = draw(1920, 1080);
      const mirror = draw(430, 105);
      expect(mirror).not.toBe(picture);
      expect(picture.width / picture.height).toBeCloseTo(1920 / 1080, 1);
      expect(mirror.width / mirror.height).toBeCloseTo(430 / 105, 0);
    }
    expect(made).toBe(0);
  });
});
