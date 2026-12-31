import { Color, Vector4, type MeshPhysicalMaterial, type Vector3 } from 'three';
import { lookIndex } from '../../vehicle/materials/looks';
import { LIVERIES, TRIMS, type CarLooks } from './setup';

/** Where a point lies on the car, in metres: x to the side, y up, z to the rear. How much of it belongs to the pattern. */
const PATTERN = /* glsl */ `
float liveryShare = 0.0;
if ( uLivery.w > 0.5 ) {
	float side = abs( vLivery.x );
	// How far inside the pattern, in metres; its edge is a pixel wide.
	float inside;
	if ( uLivery.w < 1.5 ) inside = 0.105 - abs( side - 0.2 );
	else if ( uLivery.w < 2.5 ) {
		float rise = clamp( ( vLivery.z + 1.7 ) / 3.4, 0.0, 1.0 );
		inside = min( min( vLivery.y - mix( 0.45, 0.4, rise ), mix( 0.47, 0.68, rise * rise ) - vLivery.y ), side - 0.5 );
	} else inside = 0.47 + 0.05 * vLivery.z - vLivery.y;
	liveryShare = clamp( inside / max( fwidth( inside ), 1e-4 ) + 0.5, 0.0, 1.0 );
}
`;

/**
 * A second colour on the paint, drawn by the materials of the car from where a point lies on it: no picture, no draw call, and
 * changing it compiles nothing. Returns what sets it.
 * The simplest model and the wing of the finest one are painted by `parts`. That wing is measured from its hinge.
 */
export function addLivery(paint: MeshPhysicalMaterial, parts: MeshPhysicalMaterial, hinge: Vector3): (looks: CarLooks) => void {
  /** Colour, and the number of the pattern: 0 none. */
  const livery = { value: new Vector4() };
  const color = new Color();
  const add = (material: MeshPhysicalMaterial, at: Vector3 | null, places: readonly (readonly [string, string])[]): void => {
    const { onBeforeCompile } = material;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer);
      shader.uniforms.uLivery = livery;
      if (at) shader.uniforms.uHinge = { value: at };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vLivery;${at ? '\nuniform vec3 uHinge;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLivery = position${at ? ' + uHinge' : ''};`);
      shader.fragmentShader = places.reduce((text, [from, to]) => text.replace(from, to), shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uLivery;\nvarying vec3 vLivery;'));
    };
    material.customProgramCacheKey = () => `${key}-livery`;
  };
  add(paint, null, [
    ['#include <color_fragment>', `#include <color_fragment>${PATTERN}diffuseColor.rgb = mix( diffuseColor.rgb, uLivery.rgb, liveryShare );`],
    // The pearl belongs to the paint below.
    ['uPearl.a *', '( 1.0 - liveryShare ) * uPearl.a *'],
  ]);
  add(parts, hinge, [
    ['int look =', `${PATTERN}int look =`],
    [`if ( look == ${lookIndex('paint')} ) {\n\tlookA = uPaint;`, `if ( look == ${lookIndex('paint')} ) {\n\tlookA = uPaint;\n\tlookA.rgb = mix( lookA.rgb, uLivery.rgb, liveryShare );`],
  ]);
  return ({ livery: pattern, trim }) => {
    color.set(TRIMS[trim]);
    livery.value.set(color.r, color.g, color.b, pattern ? LIVERIES.indexOf(pattern) + 1 : 0);
  };
}
