import { Color, MeshStandardMaterial } from 'three';
import { INFO_FRAGMENT_PARS, INFO_VERTEX, INFO_VERTEX_PARS, OCCLUSION } from './chunks';

/** Lamp numbers stored in the vertices. */
export const LAMP = { tail: 0, brake: 1, head: 2 } as const;

export interface Lamps {
  material: MeshStandardMaterial;
  /** 0..1 each; the shader turns them into radiance. */
  tail: { value: number };
  brake: { value: number };
  head: { value: number };
  /** Follows the exposure of the picture, see `lampGlow`. */
  glow: { value: number };
  /** Height of a pixel as a share of half the picture. */
  texel: { value: number };
}

/** Strength of everything that shines by itself. At night the picture is exposed much longer; lamps must not turn white. */
export const lampGlow = (exposure: number): number => (2.1 / Math.max(0.1, exposure)) ** 0.85;

const RED = new Color(1, 0.022, 0.008);

/** Pixels by which a slim light is drawn wider on either side than it is. */
const GROW = 1;

/**
 * Light guides: glossy red or clear plastic that glows from its core, brightest along the middle of the blade.
 *
 * A light is so bright that a pixel looks fully lit however little of it is covered, which turns its edge into stairs and
 * a needle into beads. Slim lights are therefore drawn a pixel wider, and the shader works out how much of each pixel
 * the real one covers. The vertices know the direction across the light (octahedral, in `aInfo.zw`).
 */
export function createLamps(): Lamps {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.13, metalness: 0, transparent: true, premultipliedAlpha: true });
  const tail = { value: 0.5 };
  const brake = { value: 0 };
  const head = { value: 0.4 };
  const glow = { value: 1 };
  const texel = { value: 2 / 1080 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTail: tail, uBrake: brake, uHead: head, uGlow: glow, uTexel: texel, uRed: { value: RED } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `${INFO_VERTEX_PARS}\nuniform float uTexel;\nvarying float vSide;\nflat varying float vGrow;`)
      .replace('#include <uv_vertex>', INFO_VERTEX)
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
#include <begin_vertex>
vSide = uv.y * 2.0 - 1.0;
vGrow = 0.0;
float wider = 0.0;
if ( aInfo.z + aInfo.w < 509.0 ) {
	vec2 o = aInfo.zw / 127.5 - 1.0;
	vec3 across = vec3( o, 1.0 - abs( o.x ) - abs( o.y ) );
	if ( across.z < 0.0 ) across.xy = ( 1.0 - abs( o.yx ) ) * vec2( o.x < 0.0 ? - 1.0 : 1.0, o.y < 0.0 ? - 1.0 : 1.0 );
	vGrow = ${GROW.toFixed(1)};
	wider = vGrow * uTexel * - ( modelViewMatrix * vec4( position, 1.0 ) ).z / projectionMatrix[ 1 ][ 1 ];
	transformed += normalize( across ) * vSide * wider;
}
`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
#include <project_vertex>
// What was added must not drown in the slot the light sits in.
vec4 nearer = projectionMatrix * ( mvPosition + vec4( 0.0, 0.0, min( 2.0 * wider, 0.1 ), 0.0 ) );
gl_Position.z = nearer.z / nearer.w * gl_Position.w;
`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `${INFO_FRAGMENT_PARS}
uniform float uTail;\nuniform float uBrake;\nuniform float uHead;\nuniform float uGlow;\nuniform vec3 uRed;
varying float vSide;\nflat varying float vGrow;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
int lamp = int( vLook + 0.5 );
// All in pixels: half the drawn and half the real width, and the distance from the middle.
float drawn = 1.0 / max( length( vec2( dFdx( vSide ), dFdy( vSide ) ) ), 1e-3 );
float real = max( drawn - vGrow, 0.02 );
float beside = abs( vSide ) * drawn;
float cover = clamp( min( beside + 0.5, real ) - max( beside - 0.5, - real ), 0.0, 1.0 );
if ( cover < 0.01 ) discard;
float core = mix( 0.5, 1.0 - smoothstep( 0.0, 0.95, beside / real ), smoothstep( 0.4, 1.6, real ) );
diffuseColor = vec4( lamp == ${LAMP.head} ? vec3( 0.55 ) : lamp == ${LAMP.tail} ? uRed * 0.42 : uRed * 0.075, cover );
`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
if ( lamp == ${LAMP.head} ) {
	totalEmissiveRadiance = vec3( 0.86, 0.95, 1.0 ) * uHead * ( 1.2 + 3.4 * core );
} else if ( lamp == ${LAMP.tail} ) {
	float power = uTail * 5.0 + uBrake * 7.0;
	// A bright core washes out towards white inside a saturated red sheath.
	totalEmissiveRadiance = ( uRed * ( 0.35 + 1.3 * core ) + vec3( 0.5, 0.16, 0.09 ) * core * core * smoothstep( 1.0, 9.0, power ) ) * power;
} else {
	totalEmissiveRadiance = uRed * ( uTail * 0.05 + uBrake * ( 4.0 + 5.0 * core ) );
}
// Blending applies the cover once more. Squared it keeps a half covered pixel from looking fully lit.
totalEmissiveRadiance *= uGlow * cover;
`,
      )
      .replace('#include <aomap_fragment>', OCCLUSION);
  };
  material.customProgramCacheKey = () => 'saola-lamps';
  return { material, tail, brake, head, glow, texel };
}
