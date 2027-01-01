import type { MeshStandardMaterial } from 'three';
import { AIR_NOISE } from '../../world/shaders/air';
import { SNOW_COLOUR } from '../../world/shaders/snow';

/**
 * Snow that settles on the car while it drives, drawn by the materials the car has anyway. `amount`: 0 none, 1 as much as stays
 * in the wind of a race. It begins where the body is flattest. `bare`: which parts never get any, in terms of the shader.
 */
export function settleSnow(material: MeshStandardMaterial, amount: { value: number }, bare = 'false', glass = false): void {
  const { onBeforeCompile } = material;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.uniforms.uSettled = amount;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSettle;')
      // The noise keeps to the car, the height of the normal to the world: a wheel turns, a wing tilts.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSettle = vec4( position, dot( vec3( modelMatrix[ 0 ].y, modelMatrix[ 1 ].y, modelMatrix[ 2 ].y ), normal ) );');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uSettled;\nvarying vec4 vSettle;\n// The garage has no fog, and so no air that brings its noise along.\n#ifndef USE_FOG\n#define OWN_NOISE\n${AIR_NOISE}\n#endif`)
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
float settled = 0.0;
if ( uSettled > 0.0 && ! ( ${bare} ) ) {
	float lumps = airNoise( vSettle.xz * 7.0 + vSettle.y * 5.0 ) * 0.65 + airNoise( vSettle.xz * 26.0 + vSettle.y * 17.0 ) * 0.35;
	settled = smoothstep( 0.0, 0.16, vSettle.w - 0.42 + ( lumps - 0.5 ) * 0.7 - ( 1.0 - uSettled ) * 0.75 ) * min( 1.0, uSettled * 12.0 );
	diffuseColor.rgb = mix( diffuseColor.rgb, ${SNOW_COLOUR}, settled );
	roughnessFactor = mix( roughnessFactor, 0.9, settled );
	metalnessFactor *= 1.0 - settled;
	normal = normalize( mix( normal, nonPerturbedNormal, settled ) );
}
#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
	material.clearcoat *= 1.0 - settled;
#endif`,
      );
    if (glass) shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor = mix( gl_FragColor, vec4( gl_FragColor.rgb, 1.0 ), settled );\n#include <dithering_fragment>');
  };
  material.customProgramCacheKey = () => `${key}-snow`;
}
