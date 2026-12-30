import { AIR_COMMON, AIR_PERSPECTIVE } from './air';
import { TILE_NOISE } from './skyBake';

/**
 * Clouds among the land: a sea of them below the road, or banks between the peaks. See ../CloudSea.ts for the order.
 *
 *  TILE     once: a tileable picture of round billows and of soft patches
 *  SHADE    once: how high the shadow of the mountains reaches above every point of the land
 *  HEIGHT   now and then: billows of many sizes, wandering against each other, added up to the surface of the clouds
 *  LIGHT    after it: sunlight and open sky for every point of that surface
 *  MARCH    every frame: the view, through a soft skin with the finest billows carved into it
 *
 * "Cloud space" moves with the wind: position in it = position in the world - drift. Heights count from the mean top.
 */

export const TILE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${TILE_NOISE}

/** Domes that melt into each other with creases between them, 0..1. Repeats after that many domes. */
float domes( vec2 uv, int cells, int salt ) {
	vec2 p = uv * float( cells );
	ivec2 i = ivec2( floor( p ) );
	vec2 f = p - vec2( i );
	float sum = 0.0;
	for ( int y = - 1; y <= 2; y ++ ) for ( int x = - 1; x <= 2; x ++ ) {
		ivec2 o = ivec2( x, y ) - ( ivec2( step( f, vec2( 0.5 ) ) ) );
		ivec2 c = ( ( i + o ) % cells + cells ) % cells;
		vec4 r = vec4( mixBits( uvec2( c + salt * 131 ) ), mixBits( uvec2( c + salt * 131 + 7001 ) ) ) * ( 1.0 / 4294967295.0 );
		vec2 d = vec2( o ) + 0.12 + 0.76 * r.xy - f;
		float size = mix( 0.72, 1.12, r.z );
		sum += exp( - 9.0 * dot( d, d ) / ( size * size ) + 1.1 * r.w );
	}
	return clamp( 1.0 + log( sum + 0.012 ) * 0.2, 0.0, 1.2 );
}

void main() {
	// A little warp takes the grid out of the domes.
	vec2 warp = vec2( value( vUv, ivec2( 11 ), 5 ), value( vUv, ivec2( 11 ), 6 ) ) - 0.5;
	gl_FragColor = vec4(
		domes( vUv + warp * 0.045, 8, 41 ),
		domes( vUv + warp.yx * 0.045, 8, 43 ),
		smoothstep( 0.18, 0.82, layers( vUv, ivec2( 4 ), 47 ) ),
		smoothstep( 0.18, 0.82, layers( vUv, ivec2( 4 ), 53 ) ) );
}
`;

export const SHADE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uLand;
uniform vec4 uLandPlace;    // centre, 1 / size, metres a texel
uniform vec3 uSun;
void main() {
	float land = textureLod( uLand, vUv, 0.0 ).r;
	float shade = - 1e4;
	vec2 heading = normalize( uSun.xz + 1e-5 );
	float climb = uSun.y / max( length( uSun.xz ), 1e-3 );
	float t = uLandPlace.w;
	for ( int i = 0; i < 220; i ++ ) {
		vec2 at = vUv + heading * t * uLandPlace.z;
		if ( any( greaterThan( abs( at - 0.5 ), vec2( 0.5 ) ) ) ) break;
		shade = max( shade, textureLod( uLand, at, 0.0 ).r - t * climb );
		t += uLandPlace.w * ( 0.8 + 0.006 * float( i ) );
	}
	gl_FragColor = vec4( land, shade, 0.0, 1.0 );
}
`;

const LAND = /* glsl */ `
uniform sampler2D uLand;    // height, height up to which mountains shade it
uniform vec4 uLandPlace;    // centre, 1 / size, metres a texel
vec2 landAt( vec2 world, float level ) {
	return textureLod( uLand, clamp( ( world - uLandPlace.xy ) * uLandPlace.z + 0.5, 0.0, 1.0 ), level ).rg;
}
`;

export const HEIGHT_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTile;
uniform vec3 uFrame;        // centre in cloud space, size
uniform vec2 uDrift;
uniform float uTime;
uniform vec4 uLayer;        // top, depth, cover, relief
uniform vec2 uShape;        // distance between two great billows, wisps
uniform vec2 uShore;        // depth of the land where the billows are full and where they begin
uniform vec4 uBanks[ 4 ];   // centre in the world, 1 / half the length, 1 / half the width
uniform vec2 uBankAlong[ 4 ];
uniform vec4 uSwells[ 3 ];  // as the banks
uniform vec3 uSwellAlong[ 3 ];   // direction, metres the surface rises in the middle
${LAND}

/** Metres the surface stands higher than elsewhere, level in the middle and running out at the rim. */
float swells( vec2 world ) {
	float rise = 0.0;
	for ( int i = 0; i < 3; i ++ ) {
		if ( uSwells[ i ].z <= 0.0 ) continue;
		vec2 d = world - uSwells[ i ].xy;
		vec2 along = uSwellAlong[ i ].xy;
		float r = length( vec2( dot( d, along ), dot( d, vec2( - along.y, along.x ) ) ) * uSwells[ i ].zw );
		rise = max( rise, uSwellAlong[ i ].z * ( 1.0 - smoothstep( 0.3, 1.0, r ) ) );
	}
	return rise;
}

/** 1 inside one of the standing banks, 0 at its rim and below that outside. */
float banks( vec2 world ) {
	float inside = - 1.0;
	for ( int i = 0; i < 4; i ++ ) {
		if ( uBanks[ i ].z <= 0.0 ) continue;
		vec2 d = world - uBanks[ i ].xy;
		vec2 along = uBankAlong[ i ];
		inside = max( inside, 1.0 - length( vec2( dot( d, along ), dot( d, vec2( - along.y, along.x ) ) ) * uBanks[ i ].zw ) );
	}
	return inside;
}

vec4 tile( vec2 p, float period, float turn, vec2 wander ) {
	float s = sin( turn ), c = cos( turn );
	return texture( uTile, ( mat2( c, s, - s, c ) * p + wander * uTime ) / period );
}

void main() {
	vec2 p = uFrame.xy + ( vUv - 0.5 ) * uFrame.z;
	float size = uShape.x * 8.0;
	// Broad weather first: it bends the billows and decides where they tower and where the layer lies flat.
	vec4 broad = tile( p, size * 5.3, 0.4, vec2( 0.0 ) );
	vec4 patches = tile( p, size * 1.9, 1.9, vec2( 0.9, - 0.5 ) );
	vec2 q = p + ( broad.ba - 0.5 ) * uShape.x * 2.6 + ( patches.ba - 0.5 ) * uShape.x * 0.7;
	float lively = smoothstep( 0.22, 0.8, patches.a * 0.6 + broad.b * 0.4 );

	float great = tile( q, size, 0.0, vec2( 0.0 ) ).r;
	float middle = tile( q + 40.0, size * 0.43, 0.9, vec2( 1.1, 0.7 ) ).g;
	float small = tile( q, size * 0.171, 2.1, vec2( - 1.2, 1.5 ) ).r;
	float least = tile( q, size * 0.067, 0.5, vec2( 1.3, - 0.9 ) ).g;
	float h = ( broad.a - 0.5 ) * 0.5 + ( great - 0.62 ) * mix( 0.42, 1.0, lively );
	h += ( middle - 0.6 ) * 0.5 * mix( 0.35, 1.15, great * lively + 0.15 );
	h += ( small - 0.6 ) * 0.235 * mix( 0.45, 1.2, middle );
	h += ( least - 0.6 ) * 0.1 * mix( 0.5, 1.2, small );
	// Here and there warm air pushes a dome well above the rest.
	float dome = smoothstep( 0.74, 1.0, broad.b * 0.62 + patches.b * 0.5 );

	float rise = swells( p + uDrift );
	float land = landAt( p + uDrift, 1.5 ).r - uLayer.x - rise;
	float ashore = smoothstep( - uShore.x, - uShore.y, land );
	h += dome * ( 0.55 * great + 0.25 * middle ) - 0.33;
	// Half of the surface lies above the top the plan asks for. Near a shore no crest rises far above it.
	float calm = 0.26 * h / ( 1.0 + 1.3 * max( h, 0.0 ) );
	float height = mix( h, calm, ashore ) * uLayer.w;
	float frayed = uShape.y * clamp( smoothstep( 0.45, 0.85, patches.b ) * 0.8 + ashore * 0.6 - dome * 0.4, 0.0, 1.0 );

	if ( uLayer.z < 0.999 ) {
		float amount = ( broad.b - 0.5 ) * 1.1 + ( patches.a - 0.5 ) * 1.3 + ( great - 0.5 ) * 0.9 + ( middle - 0.5 ) * 0.4 + ( uLayer.z - 0.5 ) * 2.6;
		amount += 3.4 * smoothstep( - 0.15, 0.6, banks( p + uDrift ) );
		float bank = smoothstep( - 0.35, 0.75, amount );
		height = mix( - uLayer.y * 0.72 - 40.0, height, bank );
		// Where a bank thins out it frays.
		frayed = max( frayed, ( 1.0 - bank ) * ( 0.35 + uShape.y ) );
	}
	gl_FragColor = vec4( height + rise, frayed, 0.0, 1.0 );
}
`;

export const LIGHT_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uHeight;
uniform vec3 uFrame;        // centre in cloud space, size
uniform float uTexel;       // metres
uniform vec2 uDrift;
uniform vec4 uLayer;        // top, depth, cover, relief
uniform vec2 uShape;
uniform vec3 uSun;
${LAND}

float height( vec2 offset, float reach ) {
	return textureLod( uHeight, vUv + offset / uFrame.z, log2( max( reach / uTexel, 1.0 ) ) ).r;
}

void main() {
	vec2 own = textureLod( uHeight, vUv, 0.0 ).rg;
	// How much cloud lies between here and the sun, just below the surface. A very low sun would leave all but the
	// highest crests in the shade; real clouds let its light seep from crest to crest.
	vec2 heading = normalize( uSun.xz + 1e-5 );
	float climb = max( uSun.y / max( length( uSun.xz ), 1e-3 ), 0.15 );
	float optical = 0.0;
	float last = 0.0, t = uTexel * 1.2;
	for ( int i = 0; i < 12; i ++ ) {
		float leg = t - last;
		float inside = height( heading * ( last + leg * 0.5 ), leg * 0.5 ) - ( own.r - 3.0 + ( last + leg * 0.5 ) * climb );
		optical += smoothstep( - 4.0, 9.0 + leg * 0.12, inside ) * leg;
		last = t;
		t *= 1.52;
		if ( last > uShape.x * 2.6 ) break;
	}
	float lit = exp( - optical * 0.0125 );
	// A high sun shades nothing, so what turns away from it has to show the relief.
	float high = smoothstep( 0.2, 0.7, uSun.y );
	if ( high > 0.0 ) {
		float r = uShape.x * 0.035;
		vec3 up = normalize( vec3( height( vec2( - r, 0.0 ), r ) - height( vec2( r, 0.0 ), r ), 2.0 * r, height( vec2( 0.0, - r ), r ) - height( vec2( 0.0, r ), r ) ) );
		lit *= mix( 1.0, pow( max( dot( up, uSun ), 0.0 ), 3.0 ), high );
	}
	// In the shadow of a mountain a little light still seeps in from the bright clouds around it.
	lit *= 0.1 + 0.9 * smoothstep( - 25.0, 45.0, uLayer.x + own.r - landAt( uFrame.xy + ( vUv - 0.5 ) * uFrame.z + uDrift, 0.0 ).g );

	// The part of the sky that neighbouring billows leave open.
	float open = 0.0;
	for ( int i = 0; i < 5; i ++ ) {
		float a = float( i ) * 1.2566371 + 0.3;
		vec2 d = vec2( cos( a ), sin( a ) );
		float near = uShape.x * 0.075, far = uShape.x * 0.3;
		float rise = max( ( height( d * near, near * 0.6 ) - own.r ) / near, ( height( d * far, far * 0.5 ) - own.r ) / far );
		rise = max( rise, 0.0 );
		// Counted twice: neighbours do not only hide the sky, their own shaded sides show instead.
		open += max( 0.0, 1.0 - 2.0 * rise / sqrt( 1.0 + rise * rise ) );
	}
	gl_FragColor = vec4( own.r, lit, open / 5.0, own.g );
}
`;

/** Reads the maps, finest first. */
const CLOUD_MAP = /* glsl */ `
uniform sampler2D uMap[ 3 ];
uniform vec4 uPlace[ 3 ];   // centre in cloud space, 1 / size, texels a metre

/** Height, sunlight, open sky, wisps. */
vec4 cloudMap( vec2 p, float footprint ) {
	vec2 a = ( p - uPlace[ 0 ].xy ) * uPlace[ 0 ].z;
	float edge = smoothstep( 0.4, 0.48, max( abs( a.x ), abs( a.y ) ) );
	vec4 near = vec4( 0.0 );
	if ( edge < 1.0 ) near = textureLod( uMap[ 0 ], a + 0.5, log2( max( footprint * uPlace[ 0 ].w, 1.0 ) ) );
	if ( edge <= 0.0 ) return near;
	vec2 b = ( p - uPlace[ 1 ].xy ) * uPlace[ 1 ].z;
	float border = smoothstep( 0.4, 0.48, max( abs( b.x ), abs( b.y ) ) );
	vec4 far = vec4( 0.0 );
	if ( border < 1.0 ) far = textureLod( uMap[ 1 ], b + 0.5, log2( max( footprint * uPlace[ 1 ].w, 1.0 ) ) );
	if ( border > 0.0 ) {
		vec2 c = ( p - uPlace[ 2 ].xy ) * uPlace[ 2 ].z;
		far = mix( far, textureLod( uMap[ 2 ], c + 0.5, log2( max( footprint * uPlace[ 2 ].w, 1.0 ) ) ), border );
	}
	return mix( far, near, 1.0 - edge );
}
`;

export const MARCH_VERTEX = /* glsl */ `
varying vec3 vRay;
void main() {
	vec4 v = inverse( projectionMatrix ) * vec4( position.xy, 1.0, 1.0 );
	vRay = ( vec4( v.xyz / v.w, 0.0 ) * viewMatrix ).xyz;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

/** Defines: STEPS, SKIN (0 none, 1 one layer of fine billows, 2 two layers). */
export const MARCH_FRAGMENT = /* glsl */ `
layout( location = 0 ) out highp vec4 outLight;   // light, cover
layout( location = 1 ) out highp vec4 outPlace;   // mean distance, spread, both times cover
varying vec3 vRay;
${AIR_COMMON}
${AIR_PERSPECTIVE}
${CLOUD_MAP}
${LAND}
uniform highp sampler3D uSkin;
uniform vec2 uDrift;
uniform vec4 uLayer;        // top, depth, cover, relief
uniform vec4 uReach;        // highest and lowest point of the layer above its mean top, end of the view, angle of a pixel
uniform vec3 uBody;         // extinction, clear distance, time
uniform float uBank;        // 1 a layer with gaps, 0 a closed one
uniform vec3 uSunLight;     // irradiance of the sun
uniform vec3 uSkyLight;     // mean radiance of the sky

float phase( float nu, float g ) {
	float q = 1.0 + g * g - 2.0 * g * nu;
	return ( 1.0 - g * g ) / ( 12.566371 * q * sqrt( q ) );
}

/** The finest billows, about 0.45 on average, and torn wisps. They rise slowly, as if the clouds were boiling. */
vec2 skin( vec3 p, float footprint ) {
	#if SKIN == 0
		return vec2( 0.45, 0.5 );
	#else
		vec3 q = vec3( mat2( 0.79, 0.613, - 0.613, 0.79 ) * p.xz, p.y - uBody.z * 0.9 ).xzy;
		float cells = float( textureSize( uSkin, 0 ).x );
		vec4 a = textureLod( uSkin, q / 124.0, max( 0.0, log2( footprint * cells / 124.0 ) ) );
		float fine = a.r * 0.5 + a.g * 0.33 + a.b * 0.17;
		float torn = a.a;
		// From afar a second pattern of another size hides that the first one repeats.
		float far = 0.55 * smoothstep( 0.9, 2.4, footprint );
		if ( far > 0.0 ) {
			vec4 b = textureLod( uSkin, vec3( mat2( 0.42, - 0.908, 0.908, 0.42 ) * q.xz, q.y ).xzy / 207.0 + 0.21, max( 0.0, log2( footprint * cells / 207.0 ) ) );
			fine = mix( fine, b.r * 0.4 + b.g * 0.36 + b.b * 0.24, far );
			torn = mix( torn, b.a, far );
		}
		#if SKIN == 2
			float level = log2( footprint * cells / 27.0 );
			if ( level < 4.0 ) {
				vec4 b = textureLod( uSkin, q.zxy / 27.0 + 0.37, max( level, 0.0 ) );
				float share = 0.3 * ( 1.0 - smoothstep( 2.0, 4.0, level ) );
				fine = mix( fine, b.r * 0.55 + b.g * 0.45, share );
				torn = mix( torn, b.a, share );
			}
		#endif
		return vec2( fine, torn );
	#endif
}

/** Light a point of the clouds sends to the eye: shade is the sun that reaches it, open the sky, relief the finest billows. */
vec3 glow( vec3 lobes, float shade, float open, float relief ) {
	vec3 orders = lobes * pow( vec3( shade ), vec3( 2.4, 1.0, 0.5 ) );
	// Light that has been scattered often comes from all sides, so the hollows get less of it.
	float around = mix( 0.4, 1.0, open );
	// What lies in a hollow sees only the upper sky, which is bluer than the rim.
	vec3 upper = uSkyLight * uSkyLight / dot( uSkyLight, vec3( 1.0 / 3.0 ) );
	vec3 sky = mix( ( upper + uSkyLight ) * 0.25, uSkyLight * 1.12, open * open );
	return uSunLight * ( orders.x + ( orders.y + orders.z ) * around ) + sky * mix( 0.8, 1.12, relief );
}

void main() {
	outLight = vec4( 0.0 );
	outPlace = vec4( 0.0 );
	vec3 dir = normalize( vRay );
	float eye = cameraPosition.y - uLayer.x;
	float from = 0.0, end = uReach.z;
	float slope = abs( dir.y ) < 1e-5 ? 1e-5 : dir.y;
	float toTop = ( uReach.x - eye ) / slope, toBase = ( uReach.y - eye ) / slope;
	if ( eye > uReach.x ) {
		if ( dir.y >= 0.0 ) return;
		from = toTop;
	} else if ( eye < uReach.y ) {
		if ( dir.y <= 0.0 ) return;
		from = toBase;
	}
	end = min( end, slope > 0.0 ? toTop : toBase );
	if ( from >= end ) return;

	// Rays that have gone deep into a mountain before they reach the clouds are of no use to anybody.
	if ( from > 60.0 ) {
		for ( int i = 1; i <= 5; i ++ ) {
			vec3 p = cameraPosition + dir * from * ( 0.25 + 0.15 * float( i ) );
			if ( landAt( p.xz, 0.0 ).r > p.y + 45.0 ) return;
		}
	}

	float nu = dot( dir, airSun );
	// Scattered light by order, as in the clouds of the sky: every order spreads wider and is dimmed less.
	vec3 lobes = vec3( mix( phase( nu, - 0.2 ), phase( nu, 0.8 ), 0.6 ), mix( phase( nu, - 0.12 ), phase( nu, 0.45 ), 0.7 ) * 1.6, 0.0795775 * 1.5 );

	vec3 light = vec3( 0.0 );
	float through = 1.0, sum = 0.0, square = 0.0;
	float first = - 1.0;   // where the first cloud that counts begins
	float t = from, walked = 0.0;
	float before = from, off = 0.0;   // the last place outside, and how far it was from the clouds
	bool landed = false;
	float under = 0.0, clearing = 1.0, last = from;
	for ( int i = 0; i < STEPS; i ++ ) {
		if ( t >= end || through < 0.04 ) break;
		vec3 p = cameraPosition + dir * t;
		// Inside a mountain nobody sees the clouds any more. They must not count, or their distance would hide the veil that
		// hangs before its slope. Depth times way: rays that only skim a crest go on, the map of the land is coarse.
		under += max( landAt( p.xz, 0.0 ).r - p.y, 0.0 ) * ( t - last );
		last = t;
		clearing = 1.0 - smoothstep( 20.0, 400.0 + t * 0.4, under );
		if ( clearing <= 0.0 ) break;
		float y = p.y - uLayer.x;
		vec2 at = p.xz - uDrift;
		float footprint = t * uReach.w;
		// A bank grows blurred and frayed towards its base: the map alone would give it the ribbed sides of a curtain.
		float below = max( 6.0 - y, 0.0 ) * uBank;
		vec4 m = cloudMap( at + below * vec2( 0.55, - 0.35 ), footprint + below * 1.5 );
		// Distance below the surface, and above the base where there is one: deeper under the towers, higher and softer
		// where a bank thins out.
		float inside = min( m.r - y, ( y + uLayer.y + m.r * 0.4 ) * 0.5 );
		float carve = mix( 15.0, 40.0, m.a );
		float gap = - inside - carve * 0.55;
		if ( gap > 0.0 && ! landed ) {
			before = t;
			off = gap;
			t += max( gap / ( 0.75 + abs( dir.y ) ), 1.5 + t * mix( 0.009, 0.026, smoothstep( 800.0, 7000.0, t ) ) );
			walked = 0.0;
			continue;
		}
		if ( off > 0.0 ) {
			// A stride has led into the cloud: go back to where it begins, or the strides would show as contour lines.
			t = mix( before, t, off / ( off - gap ) );
			off = 0.0;
			landed = true;
			continue;
		}
		landed = false;
		float soft = max( mix( 7.0, 26.0, m.a ), footprint * 1.6 );
		float clear = smoothstep( uBody.y * 0.12, uBody.y, t + 0.5 );
		float stride = max( soft * 0.42, 2.5 + footprint ) * ( 1.0 + walked * 0.22 ) * ( 2.5 - 1.5 * clear );
		// The shape of the great billows bends the pattern, so that it never repeats in rows.
		vec3 bent = vec3( at.x + clamp( m.r, - 0.5 * uLayer.w, uLayer.w ) * 0.34, y, at.y + m.b * 26.0 );
		vec2 fine = skin( bent, footprint );
		float carved = mix( fine.x - 0.45, fine.y - 0.55, m.a ) * carve;
		float depth = inside + carved;
		float extinction = uBody.x * smoothstep( 0.0, soft, depth ) * mix( 1.0, 0.45, m.a );
		// What lies right before the camera must not blind it.
		extinction *= clear * clearing;
		float gone = 1.0 - exp( - extinction * stride );
		if ( gone > 0.0005 ) {
			// Deeper cloud gets less sun; so do the creases between the finest billows and their sides that face away.
			float relief = smoothstep( 0.18, 0.72, fine.x );
			#if SKIN == 2
				// Only near the camera and as long as hardly any cloud lies before it.
				float seen = ( 1.6 - footprint ) * smoothstep( 0.3, 0.55, through );
				if ( seen > 0.0 ) {
					float ahead = skin( bent + airSun * 7.0, footprint + 1.5 ).x;
					relief = clamp( relief + ( fine.x - ahead ) * 2.6 * seen, 0.0, 1.35 );
				}
			#endif
			float shade = clamp( m.g * exp( - max( depth, 0.0 ) * 0.014 ) * mix( 0.62, 1.14, relief ), 0.0, 1.0 );
			float w = through * gone;
			light += w * glow( lobes, shade, m.b, relief );
			sum += w * t;
			square += w * t * t;
			through *= 1.0 - gone;
			if ( first < 0.0 && through < 0.96 ) first = t;
		}
		t += stride;
		walked += 1.0;
	}

	if ( clearing > 0.0 && through >= 0.04 && t < end && dir.y < 0.0 && eye > 0.0 ) {
		// The steps ran out over a wide plain of crests: the rest of the way ends in cloud wherever the layer is closed,
		// at the latest where the ray meets its mean height.
		t = clamp( - eye / dir.y, t, end );
		vec4 m = cloudMap( cameraPosition.xz + dir.xz * t - uDrift, 300.0 );
		float w = through * uLayer.z * clearing;
		light += w * glow( lobes, m.g * 0.9, m.b, 0.6 );
		sum += w * t;
		square += w * t * t;
		through -= w;
		if ( first < 0.0 ) first = t;
	}
	float cover = min( ( 1.0 - through ) / 0.96, 1.0 );
	if ( cover < 0.003 ) return;
	float weight = 1.0 - through;
	float mean = sum / weight;
	// Surfaces take the clouds to begin at mean - spread. A ray that meets one cloud nearby and the next one kilometres
	// behind it has a spread wider than its mean: they would begin before the camera, and hang over the rock beside the road.
	float spread = max( min( sqrt( max( square / weight - mean * mean, 0.0 ) ), first < 0.0 ? mean : mean - first ), 2.0 );
	outLight = vec4( airPerspective( light / weight, dir * mean ) * cover, cover );
	outPlace = vec4( mean, spread, 0.0, 0.0 ) * cover;
}
`;
