import { FILM_TONE } from './tone';

/** Shaders of the image passes. All are drawn with the full-screen triangle, `vUv` runs 0..1. */

/** Takes what is brighter than the picture can show and gathers all 8 x 8 pixels around, at a quarter of the size. */
export const BLOOM_FIRST = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uExposure;
uniform float uThreshold;
void main() {
	vec3 sum = vec3( 0.0 );
	for ( int y = 0; y < 4; y ++ ) for ( int x = 0; x < 4; x ++ ) {
		vec2 o = vec2( x, y ) * 2.0 - 3.0;
		vec3 c = min( textureLod( uMap, vUv + o * uTexel, 0.0 ).rgb * uExposure, vec3( 48.0 ) );
		float l = max( c.r, max( c.g, c.b ) );
		float knee = clamp( l - uThreshold * 0.5, 0.0, uThreshold );
		float over = max( knee * knee / ( 2.0 * uThreshold ), l - uThreshold );
		// One blinding pixel must not flash over a quarter of the screen.
		vec2 w = vec2( abs( o.x ) < 2.0 ? 0.375 : 0.125, abs( o.y ) < 2.0 ? 0.375 : 0.125 );
		sum += c * ( over / max( l, 1e-4 ) ) / ( 1.0 + over * 0.25 ) * w.x * w.y;
	}
	gl_FragColor = vec4( sum, 1.0 );
}
`;

/** Halves an image without flicker. */
export const BLOOM_DOWN = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec2 uTexel;
vec3 at( float x, float y ) { return texture( uMap, vUv + vec2( x, y ) * uTexel ).rgb; }
void main() {
	vec3 sum = ( at( - 1.0, 1.0 ) + at( 1.0, 1.0 ) + at( - 1.0, - 1.0 ) + at( 1.0, - 1.0 ) ) * 0.125;
	sum += ( at( - 2.0, 2.0 ) + at( 2.0, 2.0 ) + at( - 2.0, - 2.0 ) + at( 2.0, - 2.0 ) ) * 0.03125;
	sum += ( at( 0.0, 2.0 ) + at( - 2.0, 0.0 ) + at( 2.0, 0.0 ) + at( 0.0, - 2.0 ) ) * 0.0625 + at( 0.0, 0.0 ) * 0.125;
	gl_FragColor = vec4( sum, 1.0 );
}
`;

/** Spreads the smaller image over the next larger one, which is added by blending. */
export const BLOOM_UP = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uSpread;
void main() {
	vec4 o = vec4( uTexel, - uTexel.x, 0.0 );
	vec3 sum = texture( uMap, vUv ).rgb * 4.0;
	sum += ( texture( uMap, vUv + o.xw ).rgb + texture( uMap, vUv + o.zw ).rgb + texture( uMap, vUv + o.wy ).rgb + texture( uMap, vUv - o.wy ).rgb ) * 2.0;
	sum += texture( uMap, vUv + o.xy ).rgb + texture( uMap, vUv - o.xy ).rgb + texture( uMap, vUv + o.zy ).rgb + texture( uMap, vUv - o.zy ).rgb;
	gl_FragColor = vec4( sum * ( uSpread / 16.0 ), 1.0 );
}
`;

const VIEW_DEPTH = /* glsl */ `
uniform sampler2D uDepth;
uniform vec4 uLens;   // near, far, tangents of half the field of view
float viewDepth( vec2 uv ) {
	return uLens.x * uLens.y / ( uLens.y - texture( uDepth, uv ).x * ( uLens.y - uLens.x ) );
}
`;

const GRADIENT_NOISE = /* glsl */ `
float gradientNoise( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
`;

/** Contact shade from depth alone, at half resolution. Writes occlusion and depth for the blur that follows. */
export const OCCLUSION = /* glsl */ `
varying vec2 vUv;
${VIEW_DEPTH}
${GRADIENT_NOISE}
/** Depth and place come from the same texel: this pass has half the size, its pixels lie on the corners of four of them. */
vec3 positionAt( vec2 at, vec2 size ) {
	vec2 uv = ( floor( at ) + 0.5 ) / size;
	float z = viewDepth( uv );
	return vec3( ( uv * 2.0 - 1.0 ) * uLens.zw * z, - z );
}
void main() {
	vec2 size = vec2( textureSize( uDepth, 0 ) );
	vec2 at = floor( vUv * size - 0.25 ) + 0.5;
	vec3 p = positionAt( at, size );
	float z = - p.z;
	float fade = 1.0 - smoothstep( 45.0, 110.0, z );
	float open = 1.0;
	if ( fade > 0.0 ) {
		vec3 l = positionAt( at - vec2( 1.0, 0.0 ), size ), r = positionAt( at + vec2( 1.0, 0.0 ), size );
		vec3 b = positionAt( at - vec2( 0.0, 1.0 ), size ), t = positionAt( at + vec2( 0.0, 1.0 ), size );
		vec3 dx = abs( l.z - p.z ) < abs( r.z - p.z ) ? p - l : r - p;
		vec3 dy = abs( b.z - p.z ) < abs( t.z - p.z ) ? p - b : t - p;
		vec3 n = normalize( cross( dx, dy ) );
		float radius = 0.75 + z * 0.012;
		vec2 reach = min( vec2( 0.5 * radius / z ) / uLens.zw, vec2( 0.12 ) ) * size;
		float turn = gradientNoise( gl_FragCoord.xy ) * 6.2831853;
		float sum = 0.0;
		for ( int i = 0; i < 10; i ++ ) {
			float u = ( float( i ) + 0.5 ) / 10.0;
			float a = turn + float( i ) * 2.3999632;
			vec3 v = positionAt( at + vec2( cos( a ), sin( a ) ) * reach * sqrt( u ), size ) - p;
			float d = dot( v, v );
			// Bends of a few degrees do not count: smooth shading hides the facets of a slope, and so must this.
			sum += max( dot( v, n ) - 0.12 * sqrt( d ) - 0.002 * z, 0.0 ) / ( d + 0.02 ) * sqrt( d + 0.0001 ) * max( 0.0, 1.0 - d / ( radius * radius ) );
		}
		open = mix( 1.0, clamp( 1.0 - sum * 0.5, 0.0, 1.0 ), fade );
	}
	gl_FragColor = vec4( open, z, 0.0, 1.0 );
}
`;

export const OCCLUSION_BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
void main() {
	vec2 texel = 1.0 / vec2( textureSize( uMap, 0 ) );
	vec2 here = texture( uMap, vUv ).rg;
	float sum = here.r, weight = 1.0;
	for ( int y = - 1; y <= 2; y ++ ) for ( int x = - 1; x <= 2; x ++ ) {
		vec2 s = texture( uMap, vUv + ( vec2( x, y ) - 0.5 ) * texel ).rg;
		float w = max( 0.0, 1.0 - abs( s.g - here.g ) / ( 0.05 * here.g + 0.1 ) );
		sum += s.r * w;
		weight += w;
	}
	gl_FragColor = vec4( sum / weight, here.g, 0.0, 1.0 );
}
`;

/** A rear-view mirror over the picture: another view, swapped left and right, behind rounded corners. */
export const MIRROR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uScene;
uniform float uExposure;
uniform vec2 uSize;       // CSS pixels
uniform float uStrength;  // 0 gone, 1 there
uniform vec4 uGain;
uniform vec4 uShade;
uniform vec4 uShine;
${FILM_TONE}

void main() {
	#ifdef STILL
		// A picture to keep: neither glass nor frame, the first row on top. A target of its own gets no colour space from three.
		gl_FragColor = sRGBTransferOETF( vec4( filmGrade( max( texture( uScene, vec2( vUv.x, 1.0 - vUv.y ) ).rgb, 0.0 ) * uExposure, uGain, uShade, uShine ), 1.0 ) );
	#else
	vec2 p = abs( vUv - 0.5 ) * uSize;
	float corner = min( uSize.y * 0.32, 16.0 );
	float edge = length( max( p - uSize * 0.5 + corner, 0.0 ) ) - corner;
	vec3 color = max( texture( uScene, vec2( 1.0 - vUv.x, vUv.y ) ).rgb, 0.0 ) * uExposure;
	vec3 film = filmGrade( color, uGain, uShade, uShine );
	// Glass darkens towards its frame.
	film *= mix( 0.62, 0.96, smoothstep( 0.0, 12.0, - edge ) );
	gl_FragColor = vec4( film, uStrength * ( 1.0 - smoothstep( - 0.8, 0.4, edge ) ) );
	#include <colorspace_fragment>
	#endif
}
`;

export const COMPOSITE = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uScene;
uniform vec4 uMotion;     // point the picture streams out of, metres travelled while the shutter is open, aspect ratio
uniform float uBoost;
uniform float uExposure;
uniform float uVignette;
uniform vec4 uGain;
uniform vec4 uShade;
uniform vec4 uShine;
uniform float uGrain;
#ifdef BLOOM
	uniform sampler2D uBloom;
	uniform float uBloomAmount;
#endif
#ifdef OCCLUDE
	uniform sampler2D uOcclusion;
#endif
#ifdef BLUR
	${VIEW_DEPTH}
	${GRADIENT_NOISE}

	/** 0 on the player's car, 1 well away from it. It moves with the camera and has to stay sharp. */
	float awayFromCar( vec2 uv ) {
		return smoothstep( 0.72, 1.3, length( ( uv - vec2( 0.5, 0.33 ) ) / vec2( 0.45 / uMotion.w, 0.36 ) ) );
	}

	/** What passes the lens smears away from the vanishing point: the nearer, the longer. The far view stays sharp. */
	vec3 streaming( vec3 centre ) {
		vec2 out_ = vUv - uMotion.xy;
		float edge = length( out_ * vec2( uMotion.w, 1.0 ) );
		float stretch = min( uMotion.z / viewDepth( vUv ), 0.13 ) + uMotion.z * 0.022 * edge * edge;
		stretch *= awayFromCar( vUv ) * smoothstep( 0.12, 0.42, edge );
		vec2 path = out_ * stretch;
		if ( dot( path, path ) < 6e-7 ) return centre;
		vec3 sum = vec3( 0.0 ), weight = vec3( 0.0 );
		// One sample every four pixels. The noise between them moves with every frame, or it would stand like a screen door.
		int taps = int( clamp( length( path * vec2( textureSize( uScene, 0 ) ) ) * 0.25, 4.0, 24.0 ) );
		float jitter = gradientNoise( gl_FragCoord.xy + 5.588 * uGrain );
		for ( int i = 0; i < taps; i ++ ) {
			float t = ( float( i ) + jitter ) / float( taps ) - 0.5;
			vec2 uv = vUv - path * t;
			// Boost splits the colours a little along the way.
			vec3 w = ( 1.0 + uBoost * 1.5 * vec3( t, 0.0, - t ) ) * ( 0.02 + awayFromCar( uv ) );
			sum += textureLod( uScene, uv, 0.0 ).rgb * w;
			weight += w;
		}
		return sum / weight;
	}
#endif
${FILM_TONE}

void main() {
	vec3 color = textureLod( uScene, vUv, 0.0 ).rgb;
	#ifdef BLUR
		if ( uMotion.z > 0.0 ) color = streaming( color );
	#endif
	color = max( color, 0.0 ) * uExposure;
	#ifdef OCCLUDE
		// Bright surfaces are lit directly and keep their light.
		float bright = dot( color, vec3( 0.3, 0.5, 0.2 ) );
		color *= mix( texture( uOcclusion, vUv ).r, 1.0, smoothstep( 0.25, 1.4, bright ) );
	#endif
	#ifdef BLOOM
		vec4 o = vec4( 0.5, 0.5, - 0.5, - 0.5 ) / vec2( textureSize( uBloom, 0 ) ).xyxy;
		vec3 glow = texture( uBloom, vUv + o.xy ).rgb + texture( uBloom, vUv + o.xw ).rgb + texture( uBloom, vUv + o.zy ).rgb + texture( uBloom, vUv + o.zw ).rgb;
		color += glow * ( 0.25 * uBloomAmount );
	#endif
	vec2 lens = ( vUv - 0.5 ) * vec2( mix( 1.0, uMotion.w, 0.65 ), 1.0 );
	float rim = dot( lens, lens );
	color *= 1.0 - ( uVignette + 0.16 * uBoost ) * smoothstep( 0.1, 1.05, rim );
	color += color * vec3( 0.55, 0.12, - 0.2 ) * uBoost * smoothstep( 0.25, 0.95, rim );
	gl_FragColor = vec4( filmGrade( color, uGain, uShade, uShine ), 1.0 );
	#include <colorspace_fragment>
	// Two random numbers make a triangular distribution: gradients of the sky stay free of bands.
	vec3 q = fract( vec3( gl_FragCoord.xyx + uGrain * vec3( 5.588, 3.71, 7.23 ) ) * vec3( 0.1031, 0.1030, 0.0973 ) );
	q += dot( q, q.yxz + 33.33 );
	vec3 r = fract( ( q.xxy + q.yzz ) * q.zyx );
	gl_FragColor.rgb += ( r + fract( r * 17.31 + 0.37 ) - 1.0 ) / 255.0;
}
`;
