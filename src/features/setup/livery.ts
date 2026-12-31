import { Color, Vector4, type MeshPhysicalMaterial } from 'three';
import { LIVERIES, TRIMS, type CarLooks } from './setup';

/**
 * A second colour on the paint, drawn by the paint itself from where a point lies on the car: no picture, no draw call, and
 * changing it compiles nothing. Returns what sets it.
 */
export function addLivery(material: MeshPhysicalMaterial): (looks: CarLooks) => void {
  /** Colour, and the number of the pattern: 0 none. */
  const livery = { value: new Vector4() };
  const color = new Color();
  const { onBeforeCompile } = material;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.uniforms.uLivery = livery;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLivery;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLivery = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uLivery;\nvarying vec3 vLivery;').replace(
      '#include <color_fragment>',
      /* glsl */ `#include <color_fragment>
if ( uLivery.w > 0.5 ) {
	// Metres on the car: x to the side, y up, z to the rear.
	float side = abs( vLivery.x );
	// How far inside the pattern, in metres; its edge is a pixel wide.
	float inside;
	if ( uLivery.w < 1.5 ) inside = 0.105 - abs( side - 0.2 );
	else if ( uLivery.w < 2.5 ) {
		float rise = clamp( ( vLivery.z + 1.7 ) / 3.4, 0.0, 1.0 );
		inside = min( min( vLivery.y - mix( 0.45, 0.4, rise ), mix( 0.47, 0.68, rise * rise ) - vLivery.y ), side - 0.5 );
	} else inside = 0.47 + 0.05 * vLivery.z - vLivery.y;
	diffuseColor.rgb = mix( diffuseColor.rgb, uLivery.rgb, clamp( inside / max( fwidth( inside ), 1e-4 ) + 0.5, 0.0, 1.0 ) );
}`,
    );
  };
  material.customProgramCacheKey = () => `${key}-livery`;
  return ({ livery: pattern, trim }) => {
    color.set(TRIMS[trim]);
    livery.value.set(color.r, color.g, color.b, pattern ? LIVERIES.indexOf(pattern) + 1 : 0);
  };
}
