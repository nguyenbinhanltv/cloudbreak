import { Color, MeshPhysicalMaterial, Vector4, type DataArrayTexture } from 'three';
import { PAINTS } from '../../config/VehicleConfig';
import { INFO_FRAGMENT_PARS, INFO_VERTEX, INFO_VERTEX_PARS, OCCLUSION } from './chunks';
import { PATTERN } from './patterns';

/** How a colour is mixed: solid colours stay solid, dark and vivid ones get metal in the base coat. */
export interface PaintMix {
  color: Color;
  metalness: number;
  roughness: number;
  flake: number;
  /** What a pearl turns into at a low angle; the same as `color` for all other paints. */
  edge: Color;
  pearl: number;
}

const hsl = { h: 0, s: 0, l: 0 };

export function mixPaint(hex: string, out: PaintMix): PaintMix {
  out.color.set(hex);
  out.color.getHSL(hsl, 'srgb');
  const grey = 1 - Math.min(1, hsl.s / 0.22);
  const white = grey * Math.min(1, Math.max(0, (hsl.l - 0.78) / 0.12));
  const silver = grey * (1 - white);
  // White and yellow lose their brightness as metal, silver is nothing but metal.
  const pale = Math.min(1, Math.max(0, (hsl.l - 0.45) / 0.3)) * (1 - grey);
  out.metalness = 0.66 * (1 - pale * 0.7) * (1 - white) * (1 - silver) + 0.86 * silver + 0.04 * white;
  out.roughness = 0.36 - 0.03 * silver + 0.1 * white;
  out.flake = 1 - 0.75 * white;
  const edge = PAINTS.find((p) => p.hex === hex)?.edge;
  out.edge.set(edge ?? hex);
  out.pearl = edge ? 1 : 0;
  return out;
}

/** Metres from a shut line over which the vertices know their distance to it (LINE_REACH in blender/vehicles/surf.py). */
const REACH = 0.06;
/** Width of a shut line with its rounded rims, metres. */
const SLIT = 0.0065;

export interface Paint {
  material: MeshPhysicalMaterial;
  set(mix: PaintMix): void;
}

/** Metallic base coat with fine flakes under a flawless clear coat. */
export function createPaint(patterns: DataArrayTexture, sparkle: boolean): Paint {
  const material = new MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.03 });
  const flake = { value: 0 };
  const pearl = { value: new Vector4() };
  if (sparkle) material.defines = { ...material.defines, FLAKES: '' };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPatterns = { value: patterns };
    shader.uniforms.uFlake = flake;
    shader.uniforms.uPearl = pearl;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', INFO_VERTEX_PARS).replace('#include <uv_vertex>', INFO_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `${INFO_FRAGMENT_PARS}\nprecision highp sampler2DArray;\nuniform sampler2DArray uPatterns;\nuniform float uFlake;\nuniform vec4 uPearl;`)
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
// From a few metres on a shut line is thinner than a pixel, and what multisampling catches of it is a row of dots.
// There the walls of the slit look like the panel, whose normal they carry, and a line of the right strength is drawn
// over both. Near by the walls get their real normal.
bool slitWall = vPart.w < 0.499;
float pixel = vViewPosition.z * abs( dFdx( vViewPosition.x / vViewPosition.z ) );
float distant = smoothstep( 0.35, 1.0, pixel / ${SLIT} );
vec3 wall = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
if ( slitWall ) nonPerturbedNormal = normal = normalize( mix( wall, normal, max( distant, 2.0 * vPart.w ) ) );
float paintFacing = saturate( dot( normal, normalize( vViewPosition ) ) );
// Light that leaves at a low angle has crossed more pigment: deeper and richer.
float depthLoss = pow( 1.0 - paintFacing, 2.2 );
vec3 deep = diffuseColor.rgb * diffuseColor.rgb / max( max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ), 1e-3 );
diffuseColor.rgb = mix( diffuseColor.rgb, deep, 0.55 * depthLoss );
diffuseColor.rgb = mix( diffuseColor.rgb, uPearl.rgb, uPearl.a * smoothstep( 0.12, 0.8, 1.0 - paintFacing ) );
#ifdef FLAKES
{
	// A flake is a third of a millimetre wide. Further away the grain keeps about the size of a pixel, by blending two
	// scales of the same noise, and fades.
	vec2 flakeUv = vPart.xy * vec2( 2.8, 5.6 );
	float lod = log2( max( length( dFdx( flakeUv ) ), length( dFdy( flakeUv ) ) ) * float( textureSize( uPatterns, 0 ).x ) ) + 0.6;
	float level = max( lod, 0.0 );
	float whole = floor( level );
	vec4 a = textureLod( uPatterns, vec3( flakeUv * exp2( - whole ), ${PATTERN.flake} ), 0.0 );
	vec4 b = textureLod( uPatterns, vec3( flakeUv * exp2( - whole - 1.0 ) + 0.37, ${PATTERN.flake} ), 0.0 );
	vec3 tilt = mix( a.xyz, b.xyz, level - whole ) * 2.0 - 1.0;
	float strength = uFlake * exp2( - 0.7 * level );
	normal = normalize( normal + tilt * 0.13 * strength );
	diffuseColor.rgb *= 1.0 + ( mix( a.w, b.w, level - whole ) - 0.5 ) * 0.3 * strength;
}
#endif`,
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
float beside = max( vPart.w * 2.0 - 1.0, 0.0 ) * ${REACH};
float slanted = slitWall ? pixel / max( 0.1, paintFacing ) : length( vec2( dFdx( beside ), dFdy( beside ) ) );
float across = 1.5 * max( pixel, slanted );
float shutLine = distant * clamp( 0.5 * across - beside, 0.0, ${SLIT} ) / across;
float panelOpen = slitWall ? mix( vPart.z, 1.0, distant ) : vPart.z;
${OCCLUSION.replace('vPart.z', 'panelOpen')}`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0 - 0.94 * shutLine;\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `saola-paint-${sparkle}`;
  return {
    material,
    set: (mix) => {
      material.color.copy(mix.color);
      material.metalness = mix.metalness;
      material.roughness = mix.roughness;
      flake.value = mix.flake;
      pearl.value.set(mix.edge.r, mix.edge.g, mix.edge.b, mix.pearl);
    },
  };
}
