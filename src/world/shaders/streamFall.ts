import { ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { LEAN, type StreamUniforms } from './stream';

/** Light for things made of drops: the sun and the sky as the rest of the scene gets them. */
const DROP_LIGHT = /* glsl */ `
#include <common>
#include <lights_pars_begin>
#include <fog_pars_fragment>
uniform samplerCube uSky;
uniform float uSkyLod;
uniform float uSkyPower;
vec3 sunOnDrops() {
	#if NUM_DIR_LIGHTS > 0
		#ifdef FOG_EXP2
			return directionalLights[ 0 ].color * ( vAirSun * airLandSun( cameraPosition + vAirRay ) );
		#else
			return directionalLights[ 0 ].color * vAirSun;
		#endif
	#else
		return vec3( 0.0 );
	#endif
}
vec3 skyOnDrops() {
	vec3 sky = PI * textureLod( uSky, vec3( 0.0, 1.0, 0.0 ), uSkyLod ).rgb * uSkyPower;
	#if NUM_HEMI_LIGHTS > 0
		sky += hemisphereLights[ 0 ].skyColor;
	#endif
	return sky;
}
`;

const FALL_VERTEX = /* glsl */ `
#define LEAN_METRES 0.3
#include <common>
#include <fog_pars_vertex>
attribute vec3 aDown;
attribute vec4 aPlace;      // across, way down, height above the rock, layer of the picture
attribute vec4 aShape;      // half width, length, thickness, water carried
attribute vec2 aLight;
varying vec4 vPlace;
varying vec4 vShape;
varying vec2 vLight;
varying vec3 vRay;          // from the eye, in the frame of the falling water: across, down, out
varying vec3 vSun;
void main() {
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mvPosition;
	vPlace = aPlace;
	vShape = aShape;
	vLight = aLight;
	vec3 right = cross( aDown, normal ), ray = position - cameraPosition;
	vRay = vec3( dot( ray, right ), dot( ray, aDown ), dot( ray, normal ) );
	vSun = vec3( dot( airSun, right ), dot( airSun, aDown ), dot( airSun, normal ) );
	#include <fog_vertex>
${LEAN}
}
`;

/**
 * Falling water. The hull is only the outside: from there the ray goes on through the water in a few steps, so that
 * strands nearer to the eye hide those behind them and shift against them. The pattern belongs to the moment a drop
 * left the lip, not to a place: it speeds up, stretches and tears exactly as the water does.
 */
const FALL_FRAGMENT = /* glsl */ `
${DROP_LIGHT}
varying vec4 vPlace;
varying vec4 vShape;
varying vec2 vLight;
varying vec3 vRay;
varying vec3 vSun;
uniform highp sampler2DArray uSplit;   // water, seconds since the lip, place on the lip, blow
uniform sampler2D uVeil;               // threads, clots, lanes, drops
uniform float uTime;

/**
 * How much water is at this place of the fall. \`blow\` tells where it strikes something, \`bright\` how much of it is
 * air and drops.
 */
float waterAt( vec3 p, vec2 gx, vec2 gy, out float blow, out float bright ) {
	vec2 uv = vec2( p.x / vShape.x * 0.5 + 0.5, p.y / vShape.y );
	vec4 split = texture( uSplit, vec3( clamp( uv, 0.002, 0.998 ), vPlace.w ) );
	float age = split.g, amount = split.r * vShape.w * smoothstep( 0.0, 0.09, min( uv.x, 1.0 - uv.x ) ) * smoothstep( 0.0, 0.12 + 0.02 * vShape.y, vShape.y - p.y );
	blow = split.a;
	// Two layers wander over the lip in opposite ways, the farther one is held back a little by the air.
	// A small fall has small threads.
	float fine = smoothstep( 1.5, 10.0, vShape.y );
	vec4 size = vec4( 3.3, 1.9, 5.1, 2.7 ) * mix( 0.36, 1.0, fine );
	float when = uTime - age, late = uTime * 0.97 - age * 1.13;
	vec2 a = vec2( split.b * 0.45 + p.x * 0.55 + 0.31 * when, when ) / size.xy + vPlace.w * 0.37;
	vec2 b = vec2( split.b * 0.2 + p.x * 0.8 - 0.23 * late, late ) / size.zw + vPlace.w * 0.19;
	// The level of detail follows the stretching: one second is many metres down here.
	float hurry = 1.0 / max( 1.0, 9.0 * min( age, 2.4 ) );
	vec2 sx = vec2( gx.x, gx.y * hurry ), sy = vec2( gy.x, gy.y * hurry );
	vec4 one = textureGrad( uVeil, a, sx / size.xy, sy / size.xy );
	vec4 two = textureGrad( uVeil, b, sx / size.zw, sy / size.zw );
	// Whole at the lip, then threads, then clots with air between them. A thin sheet breaks sooner than a thick one.
	float torn = smoothstep( 0.1, 1.25, age * mix( 2.4, 1.0, smoothstep( 0.3, 1.8, vShape.x ) ) );
	float near = p.z / max( vShape.z, 0.02 );
	float place = 0.12 + 0.6 * mix( one.b, two.b, 0.5 );
	float front = exp( - pow( ( near - place ) / 0.34, 2.0 ) );
	float sheet = mix( 0.9 + 0.3 * one.r, one.g * 2.1 + one.r * 0.55 - 0.42, torn );
	float veil = mix( 0.3, two.g * 1.5 + two.r * 0.3 - 0.3, torn );
	float thin = 0.4 * exp( - 2.0 * amount ) * ( 0.35 + torn );
	// Beside the strands only drops fly.
	amount *= mix( 1.0, smoothstep( 0.0, 0.7, amount + 0.9 * ( one.a - 0.5 ) ), torn );
	bright = max( torn * mix( 0.75, 1.25, fine ), smoothstep( 0.6, 0.95, one.r ) * 0.55 ) + blow;
	return amount * ( max( sheet - thin, 0.0 ) * front + max( veil - thin, 0.0 ) * 0.8 * ( 1.0 - front ) * smoothstep( 1.15, 0.6, near ) + blow * 0.5 * one.a );
}

void main() {
	vec3 ray = normalize( vRay );
	vec3 p = vPlace.xyz;
	vec2 gx = dFdx( p.xy ), gy = dFdy( p.xy );
	vec3 sunlight = sunOnDrops() * vLight.x, skylight = skyOnDrops() * vLight.y;

	// How far the ray stays inside: down to the rock, or out through the far side.
	float inside = min( vShape.z * 2.2, ray.z < - 0.02 ? ( p.z + vShape.z * 0.1 ) / - ray.z : vShape.x );
	float stride = max( inside, 0.03 ) / float( STEPS );
	float seen = 1.0, glow = 0.0, white = 0.0;
	p += ray * stride * 0.4;
	// Each step stands for all the water up to the next one: read the pattern as wide as that, else the steps show.
	vec2 along = ray.xy * stride;
	if ( dot( gx, gx ) < dot( gy, gy ) ) { vec2 other = gx; gx = gy; gy = other; }
	if ( dot( along, along ) > dot( gx, gx ) ) gx = along;
	for ( int i = 0; i < STEPS; i ++ ) {
		float blow, bright;
		float water = waterAt( p, gx, gy, blow, bright );
		// Light comes from the open side: water behind other water gets less of it.
		float open = 0.3 + 0.8 * clamp( p.z / max( vShape.z, 0.02 ), 0.0, 1.0 );
		#if STEPS > 3
			float other, air;
			float before = waterAt( p + vec3( vSun.x * 0.22, vSun.y * 0.6, vSun.z * 0.1 ), gx, gy, other, air );
			open *= clamp( 0.8 + ( water - before ) * 0.7, 0.35, 1.35 );
		#endif
		float held = 1.0 - exp( - water * stride * DENSITY / max( vShape.z, 0.12 ) );
		glow += seen * held * open;
		white += seen * held * min( bright, 1.0 );
		seen *= 1.0 - held;
		p += ray * stride;
	}
	float cover = 1.0 - seen;
	if ( cover < 0.012 ) discard;
	glow /= cover;
	white /= cover;
	// Foam and drops scatter the light many times and glow when the sun is behind them; whole water at the lip is dark and clear.
	float facing = 0.35 + 0.65 * max( dot( normalize( vec3( vSun.x * 0.6, vSun.y, vSun.z ) ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 );
	float behind = airGlow( normalize( vAirRay ) ) * 1.6;
	vec3 foam = RECIPROCAL_PI * ( sunlight * ( facing * ( 0.2 + 0.95 * glow ) + behind ) + skylight * ( 0.42 + 0.8 * glow ) ) * vec3( 0.88, 0.91, 0.92 );
	vec3 glass = RECIPROCAL_PI * ( sunlight * 0.35 + skylight ) * vec3( 0.13, 0.18, 0.165 );
	vec3 color = mix( glass, foam, white );
	cover *= mix( 0.62, 1.0, white );
	gl_FragColor = vec4( color, cover );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

function dropMaterial(name: string, vertexShader: string, fragmentShader: string, uniforms: StreamUniforms, defines: Record<string, string | number>): ShaderMaterial {
  const material = new ShaderMaterial({
    name, vertexShader, fragmentShader, defines, fog: true, lights: true, transparent: true, depthWrite: false,
    uniforms: UniformsUtils.merge([UniformsLib.fog, UniformsLib.lights]),
  });
  Object.assign(material.uniforms, uniforms);
  return material;
}

/**
 * The same fall after days of frost: columns that have grown down side by side, each ending somewhere above the next ones. Where the
 * water ran thick the ice is deep and blue, where it only dripped it is white.
 */
const ICE_FRAGMENT = /* glsl */ `
${DROP_LIGHT}
varying vec4 vPlace;
varying vec4 vShape;
varying vec2 vLight;
varying vec3 vRay;
varying vec3 vSun;
uniform highp sampler2DArray uSplit;
uniform sampler2D uVeil;

/** Columns about \`wide\` metres across: x how far this place stands out, y the way it is turned, z whether one hangs here at all, w how far below its root. */
vec4 columns( vec2 p, float wide, float seed ) {
	float bent = p.x + 0.3 * wide * sin( p.y / wide * 0.21 + seed ) + 0.12 * wide * sin( p.y / wide * 0.83 + seed * 3.1 );
	float at = bent / wide + seed * 7.0, one = floor( at ), f = ( at - one ) * 2.0 - 1.0;
	float own = fract( sin( one * 12.9898 + seed * 78.233 ) * 43758.5453 );
	// They hang in rows, one below the other, and each becomes thin before it ends.
	float row = p.y / ( wide * ( 3.6 + 4.5 * own ) ) + own * 5.0 - 0.13 * f * f + 0.02 * sin( f * 9.0 + own * 40.0 ), down = fract( row );
	float half_ = 1.12 - 1.05 * down * down * down;
	float round_ = 1.0 - ( f * f ) / ( half_ * half_ );
	return vec4( sqrt( max( round_, 0.0 ) ) * wide * 0.5, clamp( f / half_, - 1.0, 1.0 ), smoothstep( 0.0, 0.12, round_ ), down );
}

void main() {
	vec2 p = vPlace.xy;
	vec2 uv = vec2( p.x / vShape.x * 0.5 + 0.5, p.y / vShape.y );
	vec4 split = texture( uSplit, vec3( clamp( uv, 0.002, 0.998 ), vPlace.w ) );
	float amount = split.r * vShape.w * smoothstep( 0.0, 0.09, min( uv.x, 1.0 - uv.x ) );
	float seed = vPlace.w * 0.37 + 0.21;
	float fine = smoothstep( 1.5, 14.0, vShape.y );
	vec4 big = columns( p, mix( 0.5, 1.9, fine ), seed ), mid = columns( p, mix( 0.24, 0.74, fine ), seed + 1.7 ), thin = columns( p, mix( 0.1, 0.27, fine ), seed + 4.1 );
	// The thicker ones stand before the thinner ones.
	float turn = thin.y * 0.75, deep = thin.x, down = thin.w * 0.5 + 0.5;
	if ( mid.z > 0.4 ) { turn = mix( mid.y, thin.y, 0.35 ); deep = mid.x + thin.x * 0.4; down = mid.w * 0.7 + 0.3; }
	if ( big.z > 0.4 && big.x > mid.x * 0.6 ) { turn = mix( big.y, mix( mid.y, thin.y, 0.4 ), 0.42 ); deep = big.x + mid.x * 0.3; down = big.w; }
	vec4 grain = texture2D( uVeil, vec2( p.x / 2.3, p.y / 9.0 ) + seed );
	float cover = smoothstep( 0.02, 0.16, amount + ( thin.z * 0.12 + mid.z * 0.1 - 0.13 ) );
	if ( cover < 0.012 ) discard;

	vec3 n = normalize( vec3( turn * 1.25, - 0.22 + ( grain.r - 0.5 ) * 0.5, 0.75 ) );
	vec3 ray = normalize( vRay );
	vec3 sunlight = sunOnDrops() * vLight.x, skylight = skyOnDrops() * vLight.y;
	float rim = 1.0 - max( dot( n, - ray ), 0.0 );
	// Snow holds on wherever the water struck something, and on whatever looks up a little.
	float snow = smoothstep( 0.25, 0.75, split.a * 1.6 + grain.a * 0.35 - 0.1 );
	float thick = smoothstep( 0.08, 0.95, deep ) * smoothstep( 0.05, 0.6, amount );
	vec3 body = mix( vec3( 0.68, 0.80, 0.88 ), vec3( 0.16, 0.46, 0.66 ), thick * ( 0.75 + 0.25 * grain.g ) );
	body = mix( body, vec3( 0.74, 0.80, 0.86 ), 0.45 * pow( rim, 2.0 ) );
	// Every row begins on a shelf with a little snow.
	snow = max( snow, 0.9 * smoothstep( 0.13, 0.05, down + ( grain.a - 0.5 ) * 0.1 ) );
	body = mix( body, vec3( 0.82, 0.85, 0.89 ), snow );
	// Grooves between the columns get little of the sky.
	float open = mix( 0.4, 1.0, smoothstep( 1.0, 0.3, abs( turn ) ) ) * mix( 0.62, 1.0, max( snow, smoothstep( 0.0, 0.3, down ) ) );
	float facing = ( 0.2 + 0.95 * max( dot( n, vSun ), 0.0 ) ) * mix( 0.7, 1.0, max( snow, smoothstep( 0.0, 0.22, down ) ) );
	vec3 color = RECIPROCAL_PI * body * ( sunlight * facing + skylight * open );
	// Light that has gone through it comes out blue.
	color += RECIPROCAL_PI * vec3( 0.05, 0.19, 0.27 ) * ( sunlight * 0.25 + skylight * 0.55 ) * thick * ( 1.0 - snow );
	vec3 half_ = normalize( vSun - ray );
	color += sunlight * ( 1.0 - snow ) * 0.35 * pow( max( dot( n, half_ ), 0.0 ), 70.0 );
	color += skylight * ( 1.0 - snow ) * 0.05 * pow( rim, 3.0 );
	gl_FragColor = vec4( color, cover );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

/** `tier` is the quality of the water, 0..2. Ice looks the same on all of them, and is cheaper than any. */
export const createFallMaterial = (uniforms: StreamUniforms, tier: number, frozen = false): ShaderMaterial =>
  frozen ? dropMaterial('StreamIce', FALL_VERTEX, ICE_FRAGMENT, uniforms, {}) : dropMaterial('StreamFall', FALL_VERTEX, FALL_FRAGMENT, uniforms, { STEPS: [2, 3, 5][tier], DENSITY: '5.5' });

const MIST_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aFrom;       // where it rises, and how large it gets
attribute vec4 aWay;        // where it drifts to, and how fast it lives
attribute vec4 aLook;       // seed, strength, sun, sky
uniform float uTime;
varying vec2 vUv;
varying vec4 vLook;
varying float vAge;
varying float vSeed;
void main() {
	float age = fract( uTime * aWay.w + aLook.x );
	float round_ = floor( uTime * aWay.w + aLook.x );
	vec3 chance = fract( sin( vec3( aLook.x * 91.0 + round_ * 7.1, aLook.x * 47.0 + round_ * 3.7, aLook.x * 23.0 + round_ * 5.3 ) ) * 43758.5453 );
	float grown = 1.0 - ( 1.0 - age ) * ( 1.0 - age );
	vec3 middle = aFrom.xyz + aWay.xyz * grown + ( chance - 0.5 ) * vec3( aFrom.w, aFrom.w * 0.35, aFrom.w ) * 0.7;
	float size = aFrom.w * ( 0.35 + 0.75 * grown );
	float turn = ( chance.x - 0.5 ) * 3.0 + age * ( chance.y - 0.5 ) * 0.8;
	vec2 corner = mat2( cos( turn ), sin( turn ), - sin( turn ), cos( turn ) ) * position.xy;
	vec4 mvPosition = viewMatrix * vec4( middle, 1.0 );
	mvPosition.xy += corner * size;
	vUv = position.xy * 0.5 + 0.5;
	vAge = age;
	vSeed = chance.z;
	vLook = aLook;
	// A puff that fills the picture hides more than it shows, and costs the most.
	vLook.y *= smoothstep( 0.5, 2.2, - mvPosition.z / size );
	gl_Position = vLook.y < 0.004 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * mvPosition;
	// Spray has no edge where it meets the ground: it is tested as if it hung before it.
	vec4 closer = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - min( size * 0.8 / length( mvPosition.xyz ), 0.5 ) ), 1.0 );
	gl_Position.z = closer.z / closer.w * gl_Position.w;
	#include <fog_vertex>
}
`;

const MIST_FRAGMENT = /* glsl */ `
${DROP_LIGHT}
varying vec2 vUv;
varying vec4 vLook;
varying float vAge;
varying float vSeed;
uniform sampler2D uPuff;
void main() {
	vec4 four = texture2D( uPuff, vUv );
	float puff = vSeed < 0.25 ? four.r : vSeed < 0.5 ? four.g : vSeed < 0.75 ? four.b : four.a;
	float alpha = puff * vLook.y * smoothstep( 0.0, 0.16, vAge ) * pow( 1.0 - vAge, 1.4 );
	if ( alpha < 0.004 ) discard;
	vec3 dir = normalize( vAirRay );
	vec3 sunlight = sunOnDrops() * vLook.z, skylight = skyOnDrops() * vLook.w;
	// Drops throw the light forward: a veil against the sun shines.
	vec3 color = RECIPROCAL_PI * ( sunlight * ( 0.38 + 0.25 * puff + 3.0 * airGlow( dir ) ) + skylight * 0.85 ) * vec3( 0.88, 0.91, 0.93 );
	// The bow stands 42 degrees round the shadow of the eye.
	float angle = acos( clamp( dot( dir, - airSun ), - 1.0, 1.0 ) ) * 57.29578;
	vec3 bow = exp( - pow( ( angle - vec3( 42.1, 41.3, 40.5 ) ) / 0.55, vec3( 2.0 ) ) );
	color += sunlight * bow * 0.055;
	gl_FragColor = vec4( color, alpha );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

export const createMistMaterial = (uniforms: StreamUniforms): ShaderMaterial => dropMaterial('StreamMist', MIST_VERTEX, MIST_FRAGMENT, uniforms, {});
