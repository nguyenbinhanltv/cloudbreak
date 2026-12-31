import { DirectionalLight, PerspectiveCamera, RGBAFormat, RedFormat, Scene, type LightShadow } from 'three';
import { describe, expect, it } from 'vitest';
import { slimShadowMap } from '../../src/core/shadowMap';
import { WebGLShadowMap } from 'three/src/renderers/webgl/WebGLShadowMap.js';

describe('the picture the sun draws its shadows into', () => {
  /** What three.js draws into for this light, without a graphics card. */
  const drawn = (prepare: (shadow: LightShadow) => void) => {
    const nothing = (): void => undefined;
    const state = { setBlending: nothing, setScissorTest: nothing, viewport: nothing, buffers: { color: { setClear: nothing }, depth: { getReversed: () => false, setTest: nothing } } };
    const targets: unknown[] = [];
    const renderer = { state, getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, clear: nothing, setRenderTarget: (t: unknown) => void targets.push(t) };
    const maps = new WebGLShadowMap(...([renderer, { update: nothing }, { maxTextureSize: 16384 }] as unknown as ConstructorParameters<typeof WebGLShadowMap>));
    maps.enabled = true;
    const sun = new DirectionalLight();
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(3072);
    prepare(sun.shadow);
    const own = sun.shadow.map;
    maps.render([sun], new Scene(), new PerspectiveCamera());
    const map = sun.shadow.map!;
    expect(targets).toContain(map);
    const { format, type, compareFunction, minFilter, magFilter, image } = map.depthTexture!;
    return { own, map, depth: { format, type, compareFunction, minFilter, magFilter, width: image.width, height: image.height } };
  };

  it('is the one three.js would make, but for three bytes of colour a point that nobody reads', () => {
    const [theirs, ours] = [drawn(() => undefined), drawn((shadow) => slimShadowMap(shadow, 'sun'))];
    expect(ours.map).toBe(ours.own);
    expect(ours.depth).toEqual(theirs.depth);
    expect([ours.map.width, ours.map.height]).toEqual([theirs.map.width, theirs.map.height]);
    expect([theirs.map.texture.format, ours.map.texture.format]).toEqual([RGBAFormat, RedFormat]);
    expect(ours.map.texture.type).toBe(theirs.map.texture.type);
  });
});
