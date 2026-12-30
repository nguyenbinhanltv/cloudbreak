import { CustomBlending, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { INFO_FRAGMENT_PARS, INFO_VERTEX, INFO_VERTEX_PARS } from './chunks';

/** Everything one can see through: tinted windows, the clear covers of the lamps, and the veil of fast turning spokes. */
export const GLASS = { window: 0, lens: 1, veil: 2 } as const;

/**
 * Tinted glass without a transmission pass. The colour behind is dimmed by the tint while reflections are added at
 * full strength, which plain alpha blending cannot do. `turn` counts how far the wheels turn during one exposure.
 */
export function createGlass(turn: { value: number }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0x000000, roughness: 0.02, metalness: 0 });
  material.transparent = true;
  material.depthWrite = false;
  material.blending = CustomBlending;
  material.blendSrc = OneFactor;
  material.blendDst = OneMinusSrcAlphaFactor;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTurn = turn;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', INFO_VERTEX_PARS).replace('#include <uv_vertex>', INFO_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `${INFO_FRAGMENT_PARS}
uniform float uTurn;

/** Integral over the angle of "here stands a spoke": pairs repeat every unit, their spokes reach from vPart.z to vPart.w. */
float spokes( float angle ) {
	float pair = floor( angle + 0.5 );
	float beside = angle - pair;
	float width = max( vPart.w - vPart.z, 0.0 );
	return 2.0 * width * pair + sign( beside ) * clamp( abs( beside ) - vPart.z, 0.0, width );
}
`,
      )
      .replace('#include <color_fragment>', 'bool veil = vLook > 1.5;\nif ( veil ) diffuseColor.rgb = vec3( 0.05 );')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = veil ? 0.42 : roughness;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = veil ? 1.0 : metalness;')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
float paneFacing = saturate( dot( normal, normalize( vViewPosition ) ) );
bool window = vLook < 0.5;
// The path through the pane grows towards the edges of the view.
float tint = window ? 1.0 - pow( 0.36, 1.0 / max( 0.35, paneFacing ) ) : 0.06;
// Two surfaces reflect, not one.
gl_FragColor = vec4( totalSpecular * ( window ? 1.7 : 1.4 ), tint );
if ( veil ) {
	// Share of the exposure during which a spoke covers this point.
	float blur = max( vPart.y, max( uTurn * 5.0, 2.0 * fwidth( vPart.x ) ) );
	float cover = min( 1.0, 1.4 * ( spokes( vPart.x + 0.5 * blur ) - spokes( vPart.x - 0.5 * blur ) ) / blur );
	gl_FragColor = vec4( outgoingLight * cover, cover );
}`,
      );
  };
  material.customProgramCacheKey = () => 'saola-glass';
  return material;
}
