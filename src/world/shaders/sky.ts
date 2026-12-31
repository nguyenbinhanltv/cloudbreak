import { TILE_NOISE } from './skyBake';

/** The visible sky: clear air, the baked clouds, live high cloud, sun, stars. Also the scene captured for reflections. */

/** Covers the screen at the far plane and hands the fragment shader its view ray in world axes. */
export const DOME_VERTEX = /* glsl */ `
varying vec3 vRay;
void main() {
	vec4 v = inverse( projectionMatrix ) * vec4( position.xy, 1.0, 1.0 );
	vRay = ( vec4( v.xyz / v.w, 0.0 ) * viewMatrix ).xyz;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}
`;

/** ENVIRONMENT (the picture for reflections) also needs SLOPE_SIDE, SLOPE_HEIGHT, SLOPE_WAVE, SLOPE_RIPPLE and takes HILLS. */
export const DOME_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
#define AIR_DONE

varying vec3 vRay;
uniform sampler2D uClear;
uniform sampler2D uClouds;
uniform sampler2D uStreaks;
uniform float uPower;
uniform vec3 uDrift;        // km the high cloud has moved, angle the baked clouds have turned
uniform vec4 uCirrus;       // light rgb, amount
uniform vec4 uDisc;         // light rgb, sharpness
uniform vec4 uStars;        // brightness, moon phase shading, free, free
#ifdef CHANGING
	// The sky of the weather to come, and how much of it is there.
	uniform sampler2D uClear2;
	uniform sampler2D uClouds2;
	uniform float uMix;
#endif
#ifdef ENVIRONMENT
	uniform vec3 uSlope;      // light from the slope beside the road, from the road, from what lies far below
	uniform vec3 uGround;
	uniform vec3 uBelow;
#endif

float phaseHG( float nu, float g ) {
	float q = 1.0 + g * g - 2.0 * g * nu;
	return ( 1.0 - g * g ) / ( 4.0 * PI * q * sqrt( q ) );
}

vec3 clearSky( vec3 dir, float nu ) {
	float v = sqrt( asin( clamp( dir.y, 0.0, 1.0 ) ) * 2.0 / PI );
	vec2 level = normalize( dir.xz + vec2( 1e-5, 0.0 ) );
	float u = acos( clamp( dot( level, normalize( airSun.xz ) ), - 1.0, 1.0 ) ) / PI;
	vec2 size = vec2( textureSize( uClear, 0 ) );
	vec2 at = vec2( u * ( size.x * 0.5 - 1.0 ) + 0.5, v * ( size.y - 1.0 ) + 0.5 ) / size;
	vec3 clear = texture( uClear, at ).rgb + texture( uClear, at + vec2( 0.5, 0.0 ) ).rgb * phaseHG( nu, 0.74 );
	#ifdef CHANGING
		clear = mix( clear, texture( uClear2, at ).rgb + texture( uClear2, at + vec2( 0.5, 0.0 ) ).rgb * phaseHG( nu, 0.74 ), uMix );
	#endif
	return clear;
}

/** Catmull-Rom in five bilinear taps: keeps cloud edges crisp where the texture is magnified. */
vec4 cloudTexel( vec2 uv ) {
	vec2 size = vec2( textureSize( uClouds, 0 ) );
	vec2 p = uv * size;
	vec2 c = floor( p - 0.5 ) + 0.5;
	vec2 f = p - c;
	vec2 w0 = f * ( - 0.5 + f * ( 1.0 - 0.5 * f ) );
	vec2 w1 = 1.0 + f * f * ( - 2.5 + 1.5 * f );
	vec2 w2 = f * ( 0.5 + f * ( 2.0 - 1.5 * f ) );
	vec2 w3 = f * f * ( - 0.5 + 0.5 * f );
	vec2 w12 = w1 + w2;
	vec2 t0 = ( c - 1.0 ) / size;
	vec2 t3 = ( c + 2.0 ) / size;
	vec2 t12 = ( c + w2 / w12 ) / size;
	vec4 sum = texture( uClouds, vec2( t12.x, t0.y ) ) * w12.x * w0.y
		+ texture( uClouds, vec2( t0.x, t12.y ) ) * w0.x * w12.y
		+ texture( uClouds, vec2( t12.x, t12.y ) ) * w12.x * w12.y
		+ texture( uClouds, vec2( t3.x, t12.y ) ) * w3.x * w12.y
		+ texture( uClouds, vec2( t12.x, t3.y ) ) * w12.x * w3.y;
	float total = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
	return max( sum / total, 0.0 );
}

vec4 clouds( vec3 dir ) {
	if ( dir.y <= 0.0 ) return vec4( 0.0 );
	// The bake is one picture of near and far clouds: turning it is the only drift that never bends them.
	float u = ( atan( dir.z, dir.x ) + uDrift.z ) * 0.15915494;
	float v = pow( asin( min( dir.y, 1.0 ) ) * 2.0 / PI, 1.0 / uPower );
	#ifdef CHANGING
		return mix( cloudTexel( vec2( u, v ) ), texture( uClouds2, vec2( u, v ) ), uMix );
	#else
		return cloudTexel( vec2( u, v ) );
	#endif
}

/** Ice clouds nine kilometres up: combed veils, broad first and fine second. */
float streaks( vec3 dir ) {
	if ( dir.y < 0.02 ) return 0.0;
	vec2 p = dir.xz * ( 9.0 / ( dir.y + 0.06 ) ) - uDrift.xy;
	vec2 bend = texture( uStreaks, p / 260.0 ).ba - 0.5;
	p += bend * 16.0;
	float cover = texture( uStreaks, p / 118.0 + 0.31 ).b;
	float broad = texture( uStreaks, mat2( 0.83, 0.55, - 0.55, 0.83 ) * p / vec2( 190.0, 120.0 ) ).r;
	float fine = texture( uStreaks, mat2( 0.87, 0.49, - 0.49, 0.87 ) * p / vec2( 74.0, 46.0 ) + 0.6 ).g;
	float body = smoothstep( 0.5, 1.05, cover * 0.72 + broad * 0.45 );
	return body * mix( 0.7, 1.0, fine ) * smoothstep( 0.06, 0.34, dir.y );
}

vec3 stars( vec3 dir ) {
	vec3 a = abs( dir );
	vec2 uv = a.y > max( a.x, a.z ) ? dir.xz / a.y : a.x > a.z ? dir.zy / a.x + 7.0 : dir.xy / a.z + 13.0;
	vec3 sum = vec3( 0.0 );
	for ( int i = 0; i < 2; i ++ ) {
		vec2 g = uv * ( i == 0 ? 90.0 : 170.0 ) + float( i ) * 31.0;
		vec2 id = floor( g );
		float r = airHash( id );
		vec2 at = 0.5 + 0.6 * ( vec2( airHash( id + 5.3 ), airHash( id + 9.1 ) ) - 0.5 );
		float bright = pow( airHash( id + 17.7 ), 7.0 );
		float d = length( g - id - at );
		sum += step( 0.55, r ) * bright * smoothstep( 0.16, 0.02, d ) * mix( vec3( 1.0, 0.8, 0.62 ), vec3( 0.7, 0.84, 1.0 ), airHash( id + 23.0 ) );
	}
	return sum;
}

void main() {
	vec3 dir = normalize( vRay );
	float nu = dot( dir, airSun );
	float glow = airGlow( dir );
	vec3 haze = airHaze( dir, glow );
	float height = asin( clamp( dir.y, - 1.0, 1.0 ) );
	vec3 sky = mix( clearSky( dir, nu ), haze, exp( - max( height, 0.0 ) * 160.0 ) );

	#ifndef ENVIRONMENT
		if ( uStars.x > 0.0 ) sky += stars( dir ) * uStars.x * smoothstep( 0.03, 0.3, dir.y );
	#endif
	float thin = uCirrus.a > 0.0 ? streaks( dir ) * uCirrus.a : 0.0;
	sky = mix( sky, sky * 0.72 + uCirrus.rgb * ( 0.4 + 1.6 * phaseHG( nu, 0.55 ) ), min( thin, 0.85 ) );

	vec4 cloud = clouds( dir );
	float open = 1.0 - cloud.a;
	#ifndef ENVIRONMENT
		// A slightly generous disc with a soft limb, and the bright ring of haze around it.
		float limb = smoothstep( 0.999952, 0.999984, nu );
		float near = max( nu, 0.0 );
		sky += uDisc.rgb * uDisc.a * open * open * ( limb * 26.0 + 2.4 * pow( near, 9000.0 ) + 0.55 * pow( near, 1700.0 ) + 0.09 * pow( near, 220.0 ) );
	#endif
	sky = sky * open + cloud.rgb;
	sky = mix( haze, sky, smoothstep( - 0.004, 0.012, height ) );

	#ifdef ENVIRONMENT
		// What a car on a mountain road mirrors: a slope above it on one side, the open land or sea on the other, asphalt below.
		float inward = 0.5 + 0.5 * dot( dir.xz, SLOPE_SIDE ) / max( length( dir.xz ), 1e-3 );
		float bearing = atan( dir.z, dir.x );
		#ifdef HILLS
			// Two ranges of far hills, the nearer one lower and darker.
			float range = HILLS * ( 0.78 + 0.16 * sin( bearing * 3.0 + 1.9 ) + 0.1 * sin( bearing * 7.0 + 0.4 ) );
			sky = mix( sky, mix( uSlope, haze, 0.72 ), smoothstep( range + 0.012, range - 0.012, dir.y ) );
			range = HILLS * ( 0.42 + 0.15 * sin( bearing * 4.0 + 5.1 ) + 0.08 * sin( bearing * 11.0 + 2.2 ) );
			sky = mix( sky, mix( uSlope, haze, 0.42 ), smoothstep( range + 0.012, range - 0.012, dir.y ) );
		#endif
		float ridge = smoothstep( 0.42, 0.86, inward ) * ( SLOPE_HEIGHT + SLOPE_WAVE * sin( bearing * 5.0 + 0.6 ) + SLOPE_RIPPLE * sin( bearing * 13.0 ) );
		float slope = smoothstep( ridge + 0.02, ridge - 0.02, dir.y ) * step( 0.001, ridge );
		vec3 near = mix( uSlope * ( 0.75 + 0.5 * smoothstep( - 0.1, 0.35, dir.y ) ), haze, 0.12 );
		sky = mix( sky, near, slope );
		vec3 far = mix( mix( uBelow, haze, exp( dir.y * 14.0 ) * 0.55 ), uSlope * 0.8, smoothstep( 0.3, 0.6, inward ) );
		vec3 down = mix( far, uGround, smoothstep( - 0.12, - 0.55, dir.y ) );
		sky = mix( sky, down, smoothstep( 0.004, - 0.012, dir.y ) );
	#else
		sky = airMist( sky, dir, 30000.0, glow );
		#ifdef FOG_EXP2
			sky = airClouds( sky, dir * 30000.0 );
		#endif
		// The frame buffer keeps six bits of red and green and five of blue; this hides the steps in smooth gradients.
		float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
		sky *= 1.0 + grain * vec3( 0.0156, 0.0156, 0.0312 );
	#endif

	gl_FragColor = vec4( sky, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

/** Tileable streak texture: two combed layers, a broad cover field and a second one that bends the streaks. */
export const STREAK_FRAGMENT = /* glsl */ `
varying vec2 vUv;

${TILE_NOISE}
void main() {
	vec2 bend = vec2( layers( vUv, ivec2( 3 ), 11 ), layers( vUv, ivec2( 3 ), 23 ) ) - 0.5;
	// A wide bend and a small curl, as in mares' tails.
	vec2 curl = vec2( layers( vUv, ivec2( 8 ), 61 ), layers( vUv, ivec2( 8 ), 67 ) ) - 0.5;
	vec2 uv = vUv + bend * 0.14 + curl * 0.075;
	float combed = layers( uv, ivec2( 3, 16 ), 37 );
	float fine = layers( uv, ivec2( 6, 40 ), 53 );
	gl_FragColor = vec4( smoothstep( 0.2, 0.8, combed ), smoothstep( 0.2, 0.8, fine ), smoothstep( 0.15, 0.85, layers( vUv, ivec2( 4 ), 71 ) ), smoothstep( 0.15, 0.85, layers( vUv, ivec2( 4 ), 89 ) ) );
}
`;
