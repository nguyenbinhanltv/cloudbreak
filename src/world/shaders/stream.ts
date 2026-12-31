import { MeshStandardMaterial, ShaderChunk, type IUniform } from 'three';
import { num } from './waterCommon';

/** Values that all parts of the flowing water share. */
export interface StreamUniforms {
  [name: string]: IUniform;
  uTime: IUniform<number>;
}

/**
 * The land the player sees is a simplified mesh that may lie a little above or below the real ground. So thin water on
 * it is drawn as if it were a little closer to the camera; its place in the picture does not change.
 */
export const LEAN = /* glsl */ `
	{
		float away = length( mvPosition.xyz );
		vec4 closer = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - min( ( LEAN_METRES + 0.006 * away ) / away, 0.4 ) ), 1.0 );
		gl_Position.z = closer.z / closer.w * gl_Position.w;
	}
`;

/** Puts the light that finds its way down here in place of the light under an open sky. Wants streamSky, streamSun. */
function shadeByLand(fragment: string): string {
  return fragment
    .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace('directLight.color *= vAirSun;', 'directLight.color *= vAirSun * streamSun;'))
    .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
	#define OWN_SKY
	#if defined( RE_IndirectDiffuse )
		irradiance *= streamSky;
	#endif
	#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
		// What is not sky here is the dark green of the slopes.
		radiance = mix( radiance * 0.3 * vec3( 0.75, 1.0, 0.7 ), radiance, streamSky * streamSky );
	#endif
`);
}

const BED_PARS = /* glsl */ `
varying vec4 vWay;
varying vec4 vFlow;
varying vec2 vLight;
varying vec3 vPlace;
uniform sampler2D uPebbles;
uniform sampler2D uRipple;
uniform sampler2D uRock;
uniform sampler2D uRockNormal;
uniform vec3 uRockTint;
uniform vec3 uDeep;
uniform vec3 uClear;
uniform float uTime;
float streamSky, streamSun, streamRough;
vec2 streamSlope;

/** Reads a tile twice while the water carries it on; each copy starts again while the other one shows. */
vec4 carried( sampler2D tile, vec2 at, float size, float speed, float beat, vec2 dx, vec2 dy ) {
	float a = fract( uTime * beat + 0.13 ), b = fract( a + 0.5 );
	vec2 go = vec2( 0.0, speed / beat );
	vec4 one = textureGrad( tile, ( at - go * ( a - 0.5 ) ) / size + floor( uTime * beat + 0.13 ) * vec2( 0.37, 0.61 ), dx / size, dy / size );
	vec4 two = textureGrad( tile, ( at - go * ( b - 0.5 ) ) / size + floor( uTime * beat + 0.63 ) * vec2( 0.37, 0.61 ) + 0.5, dx / size, dy / size );
	return mix( one, two, abs( 1.0 - 2.0 * a ) );
}
`;

/**
 * The surface of a brook. All in metres along (y) and across (x) the water: stones on the bed, the depth above them,
 * and where they stand out. Then either wet stone or water with what is below it, ripples and foam.
 */
const BED_SURFACE = /* glsl */ `
	vec2 at = vec2( vWay.y, vWay.x );
	vec2 dx = dFdx( at ), dy = dFdy( at );
	float half_ = max( vWay.z, 0.05 ), across = abs( vWay.y ) / half_;
	float stony = clamp( vWay.w, 0.0, 1.0 ), wall = clamp( vWay.w - 1.0, 0.0, 1.0 );
	// White and quiet stretches take turns, also where the slope is even.
	float turns = textureGrad( uRipple, at.yx / vec2( 37.0, 13.0 ), dx.yx / vec2( 37.0, 13.0 ), dy.yx / vec2( 37.0, 13.0 ) ).a;
	float white = vFlow.w * ( 0.4 + 0.85 * turns ), speed = vFlow.z;
	streamSun = vLight.x;
	streamSky = vLight.y;
	vec4 few = textureGrad( uPebbles, at / 6.3, dx / 6.3, dy / 6.3 );
	vec4 many = textureGrad( uPebbles, at.yx / 2.3 + 0.37, dx.yx / 2.3, dy.yx / 2.3 );
	vec3 rock = textureGrad( uRock, at / 3.7, dx / 3.7, dy / 3.7 ).rgb * uRockTint;
	vec2 rough2 = textureGrad( uRockNormal, at / 3.7, dx / 3.7, dy / 3.7 ).xy * 2.0 - 1.0;
	vec4 torn = textureGrad( uRipple, at / 4.7, dx / 4.7, dy / 4.7 );

	// ---- the bed
	float depth, cover, wet = 1.0;
	vec3 bed;
	vec2 lean;
	if ( wall > 0.5 ) {
		// Rock behind a fall: all wet, water running down it in threads, dry and gone at the sides.
		float beside = max( 0.0, across - vFlow.w ) / max( 1.0 - vFlow.w, 0.05 );
		vec4 running = textureGrad( uRipple, at / vec2( 5.3, 31.0 ), dx / vec2( 5.3, 31.0 ), dy / vec2( 5.3, 31.0 ) );
		float dried = beside + ( ( running.a - 0.5 ) * 0.9 + ( torn.a - 0.5 ) * 0.25 ) * smoothstep( 0.0, 0.35, beside );
		cover = 1.0 - smoothstep( 0.0, 1.0, dried );
		wet = 1.0 - 0.6 * smoothstep( - 0.2, 0.7, dried );
		// Behind the spout of a channel there is earth, not rock.
		bed = mix( vec3( 0.075, 0.06, 0.035 ), rock, vFlow.z ) * ( 0.75 + 0.5 * running.a );
		cover *= mix( 0.8 * smoothstep( 0.0, 0.5, vWay.x ), 1.0, vFlow.z );
		lean = rough2 * 1.3;
		depth = 0.0;
	} else {
		float relief = mix( many.a * 0.05, max( few.a * 0.34, many.a * 0.13 ), stony );
		float level = mix( 0.12, 0.1 + 0.13 * min( half_, 2.2 ), stony ) * ( 1.0 - 0.45 * white ) * ( 1.0 - pow( across, 3.0 ) ) - max( across - 1.0, 0.0 ) * half_ * 0.4;
		depth = level - relief;
		vec2 stone = few.a * 0.34 > many.a * 0.13 ? few.xy : many.yx;
		float tint = few.a * 0.34 > many.a * 0.13 ? few.b : many.b;
		bed = mix( vec3( 0.105, 0.075, 0.045 ) * ( 0.7 + 0.6 * torn.a ), rock * ( 0.62 + 0.75 * tint ) * mix( vec3( 1.06, 0.98, 0.9 ), vec3( 0.92, 1.0, 1.04 ), fract( tint * 7.3 ) ), stony );
		// Gaps between stones lie in the shade.
		bed *= mix( 1.0, 0.45 + 0.55 * smoothstep( 0.02, 0.3, max( few.a * 0.7, many.a * 0.5 ) ), stony );
		lean = ( stone * 2.0 - 1.0 ) * stony * 1.1 + rough2 * 0.5;
		float bank = max( vWay.y * sign( vWay.y ) - half_, 0.0 ) / ( 0.18 + 0.4 * half_ );
		cover = 1.0 - smoothstep( 0.2, 0.95, bank + ( torn.a - 0.5 ) * 0.7 + ( many.a - 0.3 ) * 0.4 * stony );
		wet = 1.0 - 0.5 * smoothstep( 0.1, 0.8, bank );
	}
	float under = smoothstep( - 0.004, 0.014, depth );

	// ---- the water on it
	float gone = length( dy ) + length( dx );
	float quick = speed * ( 1.0 - 0.45 * min( across, 1.0 ) * min( across, 1.0 ) );
	vec4 small = carried( uRipple, at, 1.35, quick, 0.55, dx, dy );
	vec4 large = carried( uRipple, at.yx * vec2( 1.0, 0.6 ) + 3.0, 3.9, 0.0, 0.31, dx.yx, dy.yx );
	vec4 froth = carried( uRipple, at, 2.3, quick, 0.42, dx, dy );
	// Waves that stand still in the current where it runs over something.
	float standing = textureGrad( uRipple, at * vec2( 0.5, 1.0 ) / 2.9 + 0.21, dx / 2.9, dy / 2.9 ).a;
	float behind = textureGrad( uPebbles, ( at - vec2( 0.0, 0.42 ) ) / 6.3, dx / 6.3, dy / 6.3 ).a;
	float lively = smoothstep( 0.3, 2.4, quick );
	float broken = white * ( 0.42 + 0.8 * standing ) + lively * stony * ( smoothstep( 0.35, 0.62, behind ) * 0.42 + 0.3 * smoothstep( 0.05, 0.0, abs( depth - 0.012 ) ) ) - 0.05;
	broken += 0.22 * smoothstep( 0.72, 1.0, across ) * lively;
	float foam = smoothstep( 1.02 - broken, 1.5 - broken * 0.72, froth.b * 0.62 + froth.a * 0.5 + small.a * 0.22 + 0.1 ) * smoothstep( 0.02, 0.2, broken );
	foam = mix( foam, clamp( broken * 0.72 - 0.06, 0.0, 1.0 ), smoothstep( 0.35, 1.6, gone ) );
	foam *= under * ( 1.0 - wall );
	vec2 wave = ( small.xy * 2.0 - 1.0 ) * ( 0.10 + 0.34 * lively ) + ( large.yx * 2.0 - 1.0 ) * ( 0.05 + 0.2 * lively );

	vec3 through = exp( - uClear * max( depth, 0.0 ) * 2.6 );
	vec3 below = mix( bed * 0.5 * through + uDeep * ( 1.0 - through ), vec3( 0.6, 0.64, 0.65 ) * ( 0.62 + 0.5 * froth.a ), foam );
	vec3 dry = bed * mix( 1.0, 0.42, wet );
	diffuseColor.rgb = mix( dry, below, under );
	diffuseColor.a = cover;
	if ( cover < 0.01 ) discard;
	streamSlope = mix( lean, wave * ( 1.0 - 0.4 * foam ), under );
	streamRough = mix( mix( 0.8, 0.3 + 0.2 * rough2.x, wet ), mix( 0.07 + 0.1 * lively, 0.55, foam ), under );
	streamSky *= mix( 1.0, 0.8, under * ( 1.0 - foam ) );
#ifdef FROZEN
	// Ice with snow on it; a brook keeps a dark gap here and there, the rock behind a fall is only white with rime.
	float rime = clamp( torn.a * 0.9 + few.a * 0.35 + turns * 0.3 - 0.15, 0.0, 1.0 );
	float lies = mix( smoothstep( 0.2, 0.55, rime ), 0.55 * smoothstep( 0.3, 0.8, rime ), wall );
	diffuseColor.rgb = mix( mix( vec3( 0.20, 0.42, 0.55 ), diffuseColor.rgb, wall ), vec3( 0.80, 0.83, 0.87 ), lies );
	streamSlope *= 0.35;
	streamRough = mix( 0.22, 0.88, max( lies, wall ) );
#endif
`;

/** Wet bed, water and bank of all brooks and channels, and the rock behind the falls. */
export function createBedMaterial(uniforms: StreamUniforms, frozen = false): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    name: 'Stream', color: 0xffffff, roughness: 0.5, metalness: 0,
    transparent: true,
  });
  if (frozen) material.defines = { ...material.defines, FROZEN: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
#define LEAN_METRES 0.22
attribute vec4 aWay;
attribute vec4 aFlow;
attribute vec2 aLight;
varying vec4 vWay;
varying vec4 vFlow;
varying vec2 vLight;
varying vec3 vPlace;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
	vWay = aWay;
	vFlow = aFlow;
	vLight = aLight;
	vPlace = position;
${LEAN}`);
    shader.fragmentShader = shadeByLand(shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${BED_PARS}`)
      .replace('#include <map_fragment>', BED_SURFACE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = streamRough;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
	vec3 sideways = normalize( ( viewMatrix * vec4( - vFlow.y, 0.0, vFlow.x, 0.0 ) ).xyz );
	vec3 downwards = normalize( cross( normal, sideways ) );
	sideways = cross( downwards, normal );
	normal = normalize( normal - streamSlope.x * sideways - streamSlope.y * downwards );
`));
  };
  material.userData.snowless = true;
  material.customProgramCacheKey = () => (frozen ? 'stream-bed-frozen' : 'stream-bed');
  return material;
}

/** Loose stones, dark and shining up to the height the water splashes, with a ring of foam where it runs past them. */
export function createStoneMaterial(uniforms: StreamUniforms, reach: number): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    name: 'StreamStone', color: 0xffffff, roughness: 0.6, metalness: 0,
    transparent: true,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
#define LEAN_METRES ( 0.25 + 0.03 * aFoam )
attribute float aFoam;
attribute vec4 aStone;      // size, how swift the water is, seed, sun
attribute float aSky;
varying vec4 vStone;
varying vec3 vShape;
varying vec3 vWorld;
varying vec3 vFacing;
varying vec4 vRing;
mat2 stoneTurn() { float a = aStone.z * 311.0; return mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ); }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n	if ( aFoam < 0.5 ) objectNormal.xz = stoneTurn() * objectNormal.xz;')
      .replace('#include <begin_vertex>', /* glsl */ `
	vec3 transformed = position;
	if ( aFoam < 0.5 ) {
		// No two stones have the same shape.
		vec3 way = vec3( sin( aStone.z * 41.0 ), cos( aStone.z * 57.0 ), sin( aStone.z * 73.0 + 1.0 ) );
		transformed *= 1.0 + 0.17 * sin( dot( position, way ) * 3.4 + aStone.z * 30.0 );
		transformed.xz = stoneTurn() * transformed.xz;
		transformed.y *= 0.7 + 0.5 * fract( aStone.z * 17.0 );
		transformed.x *= 0.8 + 0.4 * fract( aStone.z * 29.0 );
	}
	vec3 middle = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
	// Far stones sink away instead of vanishing at once.
	transformed *= smoothstep( ${num(reach)}, ${num(reach * 0.8)}, distance( middle, cameraPosition ) );
	vShape = transformed;
	vStone = aStone;
	vRing = vec4( transformed.x * aStone.x, transformed.z * aStone.x, aFoam, aSky );
	vWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
	vFacing = normalize( mat3( instanceMatrix ) * objectNormal );
`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${LEAN}`);
    shader.fragmentShader = shadeByLand(shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec4 vStone;
varying vec3 vShape;
varying vec3 vWorld;
varying vec3 vFacing;
varying vec4 vRing;
uniform sampler2D uRipple;
uniform sampler2D uRock;
uniform sampler2D uRockNormal;
uniform vec3 uRockTint;
uniform float uTime;
float streamSky, streamSun, streamRough;
vec3 streamBump;`)
      .replace('#include <map_fragment>', /* glsl */ `
	streamSun = vStone.w;
	streamSky = vRing.w;
	vec2 rx = dFdx( vWorld.xz ), ry = dFdy( vWorld.xz );
	if ( vRing.z > 0.5 ) {
		// The water parts before the stone, piles up at its sides and closes behind it.
		vec2 o = vShape.xz;
		float r = length( o * vec2( 1.0, o.y > 0.0 ? 0.62 : 0.95 ) );
		float collar = exp( - pow( ( r - 1.12 ) / 0.17, 2.0 ) ) * ( o.y > 0.0 ? 1.0 : 0.75 );
		float arms = o.y > 0.3 ? exp( - pow( ( abs( o.x ) - 0.75 - 0.2 * o.y ) / ( 0.12 + 0.09 * o.y ), 2.0 ) ) : 0.0;
		float eddy = o.y > 0.7 ? exp( - o.x * o.x / 0.45 ) * 0.75 : 0.0;
		float fade = smoothstep( 4.4, 1.0, o.y );
		vec2 run = vec2( vRing.x, vRing.y - uTime * ( 0.5 + 2.0 * vStone.y ) );
		float lace = textureGrad( uRipple, run / 1.1 + vStone.z, rx / 1.1, ry / 1.1 ).b * 0.65 + textureGrad( uRipple, run / 2.7, rx / 2.7, ry / 2.7 ).a * 0.5;
		float foam = min( collar + ( arms * 0.6 + eddy * 0.7 ) * fade, 1.0 ) * ( 0.35 + 0.65 * vStone.y ) * smoothstep( 0.0, 0.25, vStone.y );
		foam *= smoothstep( 0.95 - foam * 0.55, 1.45 - foam * 0.55, lace + 0.3 );
		if ( foam < 0.02 ) discard;
		streamBump = vec3( 0.0 );
		diffuseColor = vec4( vec3( 0.6, 0.64, 0.65 ) * ( 0.55 + 0.5 * lace ), min( foam, 0.95 ) );
		streamRough = 0.55;
	} else {
		vec3 w = pow( abs( vFacing ), vec3( 4.0 ) );
		w /= w.x + w.y + w.z;
		vec3 at = vWorld / 1.9 + vStone.z * 7.0;
		vec3 rock = texture2D( uRock, at.zy ).rgb * w.x + texture2D( uRock, at.xz ).rgb * w.y + texture2D( uRock, at.xy ).rgb * w.z;
		vec3 bx = texture2D( uRockNormal, at.zy ).xyz * 2.0 - 1.0, by = texture2D( uRockNormal, at.xz ).xyz * 2.0 - 1.0, bz = texture2D( uRockNormal, at.xy ).xyz * 2.0 - 1.0;
		streamBump = vec3( 0.0, bx.y, bx.x ) * w.x + vec3( by.x, 0.0, by.y ) * w.y + vec3( bz.x, bz.y, 0.0 ) * w.z;
		float splash = 0.1 + 0.25 * vStone.y + 0.1 * ( texture2D( uRipple, at.xz * 0.7 ).a - 0.5 );
		float wet = 1.0 - smoothstep( splash * 0.7, splash * 1.3 + 0.05, vShape.y * vStone.x );
		diffuseColor.rgb = rock * uRockTint * ( 0.7 + 0.6 * fract( vStone.z * 91.0 ) ) * mix( 0.85, 0.42, wet );
		streamRough = mix( 0.75, 0.26, wet );
		streamSky *= 0.6 + 0.4 * smoothstep( - 0.3, 0.7, vFacing.y );
	}
`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = streamRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + 1.1 * ( viewMatrix * vec4( streamBump, 0.0 ) ).xyz );'));
  };
  material.customProgramCacheKey = () => 'stream-stone';
  return material;
}
