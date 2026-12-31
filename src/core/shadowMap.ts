import { DepthFormat, DepthTexture, LessEqualCompare, LinearFilter, RedFormat, UnsignedIntType, WebGLRenderTarget, type LightShadow } from 'three';

/**
 * The picture a light draws its shadows into, for `PCFShadowMap`. Three.js makes the same one by itself, but with four bytes of
 * colour for every point beside the depth. Nobody reads them, and a graphics card cannot do quite without: here it is one byte,
 * which on High leaves 28 MB of memory free and as much unwritten in every frame. Call it once the size is set.
 */
export function slimShadowMap(shadow: LightShadow, name: string): void {
  const { x, y } = shadow.mapSize;
  const map = new WebGLRenderTarget(x, y, { format: RedFormat });
  const depth = new DepthTexture(x, y, UnsignedIntType);
  depth.name = `${name}.shadowMap`;
  depth.format = DepthFormat;
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = depth.magFilter = LinearFilter;
  map.depthTexture = depth;
  shadow.map = map;
}
