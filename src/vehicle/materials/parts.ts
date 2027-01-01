import { Color, MeshPhysicalMaterial, Vector4, type DataArrayTexture } from 'three';
import { INFO_FRAGMENT_PARS, INFO_VERTEX, INFO_VERTEX_PARS, OCCLUSION } from './chunks';
import { LOOK_COUNT, lookIndex, lookUniforms } from './looks';
import type { PaintMix } from './paint';

export interface Parts {
  material: MeshPhysicalMaterial;
  /** 0..1: how hot the exhaust pipes glow. */
  heat: { value: number };
  /** 0..1: how hot the brake discs glow. */
  disc: { value: number };
  /** 0..1: rain on rubber and carbon. */
  wet: { value: number };
  /** 0..1: the lamp over the number plate. */
  plate: { value: number };
  /** See `lampGlow`. */
  glow: { value: number };
  /** Turns the wheels make while the shutter is open: smears the pattern of tyres and discs. */
  turn: { value: number };
  setPaint(mix: PaintMix): void;
  /** Another colour for the rims; null: the dark ones. */
  setRims(hex: string | null): void;
}

const table = lookUniforms();

/** One material for carbon, rubber, metal, mesh, trim: the vertices say which row of the look table applies. */
export function createParts(patterns: DataArrayTexture): Parts {
  const material = new MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.05 });
  const heat = { value: 0 };
  const disc = { value: 0 };
  const wet = { value: 0 };
  const plate = { value: 0 };
  const glow = { value: 1 };
  const turn = { value: 0 };
  const paint = { value: new Vector4(0, 0, 0, 0.4) };
  const paintMetal = { value: 0.4 };
  const lookA = { value: table.a };
  const color = new Color();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPatterns: { value: patterns }, uLookA: lookA, uLookB: { value: table.b }, uLookC: { value: table.c },
      uHeat: heat, uDisc: disc, uWet: wet, uPlate: plate, uGlow: glow, uTurn: turn, uPaint: paint, uPaintMetal: paintMetal,
    });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', INFO_VERTEX_PARS).replace('#include <uv_vertex>', INFO_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `${INFO_FRAGMENT_PARS}
precision highp sampler2DArray;
uniform sampler2DArray uPatterns;
uniform vec4 uLookA[ ${LOOK_COUNT} ];
uniform vec4 uLookB[ ${LOOK_COUNT} ];
uniform vec4 uLookC[ ${LOOK_COUNT} ];
uniform vec4 uPaint;
uniform float uPaintMetal;
uniform float uHeat;
uniform float uDisc;
uniform float uWet;
uniform float uPlate;
uniform float uGlow;
uniform float uTurn;
`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
int look = int( vLook + 0.5 );
vec4 lookA = uLookA[ look ];
vec4 lookB = uLookB[ look ];
if ( look == ${lookIndex('paint')} ) {
	lookA = uPaint;
	lookB.x = uPaintMetal;
}
vec2 patternUv = vPart.xy * uLookC[ look ].xy;
// The filter that keeps slanted textures sharp averages along the longer side of a pixel: the way the wheel turns.
vec2 patternDx = dFdx( patternUv ) + vec2( look == ${lookIndex('tyre')} ? 3.0 : look == ${lookIndex('disc')} ? 12.0 : 0.0, 0.0 ) * uTurn;
vec2 patternDy = dFdy( patternUv );
vec4 pattern = vec4( 128.0 / 255.0, 128.0 / 255.0, 160.0 / 255.0, 128.0 / 255.0 );
if ( lookB.z >= 0.0 ) pattern = textureGrad( uPatterns, vec3( patternUv, lookB.z ), patternDx, patternDy );
pattern.b *= 255.0 / 160.0;
pattern.a *= 255.0 / 128.0;
diffuseColor.rgb = lookA.rgb * pattern.b;
// Water fills the pores of rubber and mesh.
float soak = uWet * ( 1.0 - lookB.x );
diffuseColor.rgb *= 1.0 - 0.35 * soak;
`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( lookA.a * pattern.a * ( 1.0 - 0.45 * soak ), 0.03, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = lookB.x;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
if ( lookB.w > 0.0 ) {
	mat3 frame = partFrame( - vViewPosition, normal, vPart.xy );
	vec2 slope = ( pattern.rg * 255.0 / 128.0 - 1.0 ) * lookB.w;
	normal = normalize( normal + frame[ 0 ] * slope.x + frame[ 1 ] * slope.y );
}
`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
if ( look == ${lookIndex('exhaust')} ) {
	// Annealing colours near the lip: straw, then violet and blue further in.
	float inside = vPart.w;
	vec3 temper = mix( vec3( 1.0, 0.9, 0.76 ), vec3( 0.74, 0.6, 0.86 ), smoothstep( 0.02, 0.2, inside ) );
	temper = mix( temper, vec3( 0.5, 0.58, 0.8 ), smoothstep( 0.18, 0.42, inside ) );
	diffuseColor.rgb *= temper;
	float hot = uHeat * smoothstep( 0.12, 0.9, inside );
	totalEmissiveRadiance += ( vec3( 5.5, 1.35, 0.22 ) * hot * hot + vec3( 0.9, 0.12, 0.02 ) * hot ) * uGlow;
} else if ( look == ${lookIndex('disc')} && uDisc > 0.0 ) {
	// Dark red, not the amber of the boost. The holes stay dark, and so does what is below some 500 degrees.
	totalEmissiveRadiance += ( vec3( 0.34, 0.014, 0.002 ) * uDisc + vec3( 0.75, 0.085, 0.008 ) * uDisc * uDisc * uDisc ) * smoothstep( 0.2, 0.9, pattern.b ) * uGlow;
} else if ( look == ${lookIndex('plate')} ) {
	totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.94, 0.82 ) * 0.5 * uPlate * uGlow;
}
`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
#include <lights_physical_fragment>
material.clearcoat = max( lookB.y, 0.5 * soak );
`,
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
{
	// Nothing is reflected by the holes of a mesh or a drilled disc.
	float hole = look == ${lookIndex('grille')} || look == ${lookIndex('disc')} ? smoothstep( 0.1, 0.7, pattern.b ) : 1.0;
	reflectedLight.indirectSpecular *= hole;
	reflectedLight.directSpecular *= hole;
	clearcoatSpecularIndirect *= hole;
}
${OCCLUSION}`,
      );
  };
  material.customProgramCacheKey = () => 'saola-parts';
  return {
    material,
    heat,
    disc,
    wet,
    plate,
    glow,
    turn,
    setPaint: (mix) => {
      color.copy(mix.color);
      paint.value.set(color.r, color.g, color.b, mix.roughness);
      paintMetal.value = mix.metalness;
    },
    setRims: (hex) => {
      const rim = lookIndex('rim');
      if (hex) color.set(hex);
      // The table belongs to every car: this one gets a copy.
      lookA.value = hex ? table.a.map((row, i) => (i === rim ? new Vector4(color.r, color.g, color.b, row.w) : row)) : table.a;
    },
  };
}
