import { WAVE_RANGE } from './waterBake';

/** The flat disc at y = 0 under every kind of water. WATER is the quality tier 0..2. */
export const WATER_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
void main() {
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;

/** A number and a colour as GLSL writes them. */
export const num = (value: number): string => {
  const text = Number.isInteger(value) ? value.toFixed(1) : String(+value.toFixed(6));
  return value < 0 ? `- ${text.slice(1)}` : text;
};
export const vec = (values: readonly number[]): string => `vec${values.length}( ${values.map(num).join(', ')} )`;

/** Uniforms and functions of all kinds of water. */
export const WATER_PARS = /* glsl */ `
#include <common>
#include <lights_pars_begin>
#include <fog_pars_fragment>

uniform highp sampler3D uWaves;
uniform sampler2D uFoam;
uniform sampler2D uNear;      // height of the bed, distance from the shore, sand, calm
uniform sampler2D uFar;
uniform vec4 uNearArea;       // corner x, z and 1 / size
uniform vec4 uFarArea;
uniform samplerCube uSky;
uniform float uSkyLod;
uniform sampler2D uHills;     // tangent of the skyline round the lagoon, distance of that skyline
uniform float uPixel;         // width of a pixel one metre away
uniform float uClock;
uniform vec4 uLoop;           // phase of every wave layer
uniform vec2 uDrift;          // metres the wind has carried foam
uniform float uWind;          // steepness of the sea, 1 = light breeze
uniform vec3 uDeep;           // share of light that clear deep water sends back
uniform vec3 uClear;          // extinction per metre, open sea
`;

export const WATER_TOOLS = /* glsl */ `
const float R = ${WAVE_RANGE.toFixed(1)};

/** Adds one layer of waves and returns its height, -1..1. Steepness too fine for this pixel becomes roughness. */
float addWaves( vec2 p, float size, float phase, vec2 turn, float steep, float foot, inout vec2 slope, inout float rough ) {
	if ( foot > size * 0.45 ) {
		rough += steep * steep;
		return 0.0;
	}
	mat2 m = mat2( turn.x, turn.y, - turn.y, turn.x );
	float texels = float( textureSize( uWaves, 0 ).x );
	vec4 w = textureLod( uWaves, vec3( m * p / size, phase ), max( 0.0, log2( foot * texels / size ) ) );
	vec2 v = ( w.xy * 2.0 - 1.0 ) * R;
	slope += steep * ( v * m );
	rough += steep * steep * max( w.a * R * R - dot( v, v ), 0.0 );
	return w.z * 2.0 - 1.0;
}

/** Pictures that only some pixels need are read inside branches, where the card cannot work out the level itself. */
vec2 px, py;
vec4 foamAt( vec2 uv, float size ) { return textureGrad( uFoam, uv / size, px / size, py / size ); }

float lambda( float cosine, float sigma ) {
	float a = cosine / max( sqrt( 1.0 - cosine * cosine ) * sigma * 1.41421, 1e-4 );
	return a < 1.6 ? ( 1.0 - 1.259 * a + 0.396 * a * a ) / ( 3.535 * a + 2.181 * a * a ) : 0.0;
}

#if WATER > 1
/** One generation of glints: cells fixed to the water, each flashing in its own rhythm. Average 1. */
float glints( vec2 p, vec2 turn, float cell, float sharp ) {
	vec2 g = vec2( dot( p, turn ), dot( p, vec2( - turn.y, turn.x ) ) ) / cell;
	vec2 id = floor( g );
	float a = airHash( id ), b = airHash( id + 71.3 );
	float beat = 1.0 - abs( 2.0 * fract( a * 7.0 + uClock * ( 0.7 + 1.5 * b ) ) - 1.0 );
	vec2 at = g - id - 0.5 - 0.5 * vec2( fract( a * 57.0 ) - 0.5, fract( b * 91.0 ) - 0.5 );
	return smoothstep( 0.4, 0.06, length( at ) ) * 6.4 * ( sharp + 1.0 ) * pow( beat, sharp );
}
#endif
`;

/** Start of every main(): where this pixel lies on the water, and what the maps know about that place. */
export const WATER_GROUND = /* glsl */ `	float dist = length( vAirRay );
	vec3 dir = vAirRay / dist;
	vec2 p = cameraPosition.xz + vAirRay.xz;
	px = dFdx( p );
	py = dFdy( p );
	float across = dist * uPixel;
	float foot = across / sqrt( clamp( - dir.y, 0.0008, 1.0 ) );

	vec2 near = ( p - uNearArea.xy ) * uNearArea.zw;
	vec2 rim = min( near, 1.0 - near );
	float inside = smoothstep( 0.0, 0.03, min( rim.x, rim.y ) );
	vec4 bed = inside > 0.0 ? texture( uNear, near ) : vec4( 0.0 );
	if ( inside < 1.0 ) bed = mix( texture( uFar, ( p - uFarArea.xy ) * uFarArea.zw ), bed, inside );
	float depth = max( - bed.x, 0.0 );
	float shore = max( bed.y, 0.0 );
`;

/** The path of light below the sun. Wants sunlight, sunHeight, slope, rough, sigma, facing; adds to color. */
export const sunOnWaves = (glitter = 0.85): string => /* glsl */ `	// ---- the sun on the waves
	#if NUM_DIR_LIGHTS > 0
		vec3 h = normalize( airSun - dir );
		vec2 miss = - h.xz / max( h.y, 0.05 ) - slope;
		float spread = max( rough * 0.5, 0.00002 ) + 0.00002;
		float density = exp( - dot( miss, miss ) / ( 2.0 * spread ) ) / ( 2.0 * PI * spread );
		float hy = h.y * h.y;
		float shine = density * ( 0.02 + 0.98 * pow( 1.0 - dot( h, airSun ), 5.0 ) ) / ( 4.0 * hy * hy * facing * ( 1.0 + lambda( facing, sigma ) + lambda( max( sunHeight, 0.02 ), sigma ) ) );
		#if WATER > 1
			if ( shine > 0.0005 ) {
				// Few facets in a pixel glitter one by one, many melt into a sheet of light.
				float level = log2( max( foot, 0.05 ) * 2.8 );
				float cell = exp2( floor( level ) );
				float sharp = mix( 16.0, 2.5, smoothstep( 0.15, 9.0, foot ) );
				float turn = mod( floor( level ), 4.0 ) * 0.9 + 0.4;
				float spark = mix( glints( p, vec2( cos( turn ), sin( turn ) ), cell, sharp ), glints( p, vec2( cos( turn + 0.9 ), sin( turn + 0.9 ) ), cell * 2.0, sharp ), fract( level ) );
				shine *= mix( 1.0, spark, ${num(glitter)} * ( 1.0 - smoothstep( 6.0, 40.0, foot ) ) );
			}
		#endif
		color += min( sunlight * shine, vec3( 40.0 ) );
	#endif
`;
