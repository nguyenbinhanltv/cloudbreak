import { SNOW_PARS } from './snow';

/**
 * Aerial perspective shared by every material.
 *
 * All numbers travel in one array of vec4. It replaces the uniform `fogNear`, which three.js refreshes from
 * `scene.fog.near` for each material it draws, so a new preset or a drifting mist needs no recompilation and no
 * bookkeeping per material. Layout: see `Air` in ../atmosphere.ts.
 */
export const AIR_SIZE = 20;
/** The same with everything a place may add: clouds with relief, shade of the land, mist that stands on the road. */
export const AIR_FULL = 41;
/** Cars at a time that leave a tunnel in mist that stands on the road. */
export const AIR_TEARS = 2;
/**
 * Mist banks near the camera that are drawn at a time, the row their numbers begin in, and that of the tunnels. A place
 * with nothing else of its own gets by with one bank in the small array: the large one costs every pixel a little.
 */
export const AIR_STANDING = { full: { banks: 4, row: 28, tears: 37 }, small: { banks: 1, row: 14, tears: 16 } } as const;

/** Value noise, 0..1. Part of the air, and for whoever draws in a place without any. */
export const AIR_NOISE = /* glsl */ `float airHash( vec2 p ) {
	vec3 q = fract( vec3( p.xyx ) * 0.1031 );
	q += dot( q, q.yzx + 33.33 );
	return fract( ( q.x + q.y ) * q.z );
}

float airNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = p - i;
	f = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( airHash( i ), airHash( i + vec2( 1.0, 0.0 ) ), f.x ),
		mix( airHash( i + vec2( 0.0, 1.0 ) ), airHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}`;

/** Declarations and functions, valid in vertex and fragment shaders. */
export const AIR_COMMON = /* glsl */ `
#ifndef AIR_COMMON
#define AIR_COMMON
#ifdef FOG_EXP2
	uniform vec4 fogNear[ ${AIR_FULL} ];
	#define AIR_BANKS ${AIR_STANDING.full.banks}
	#define AIR_BANK ${AIR_STANDING.full.row}
	#define AIR_TEAR ${AIR_STANDING.full.tears}
#else
	uniform vec4 fogNear[ ${AIR_SIZE} ];
	#define AIR_BANKS ${AIR_STANDING.small.banks}
	#define AIR_BANK ${AIR_STANDING.small.row}
	#define AIR_TEAR ${AIR_STANDING.small.tears}
#endif

#define airSun fogNear[ 0 ].xyz
#define airTime fogNear[ 0 ].w

${AIR_NOISE}

/** Direct sun that passes the broken clouds, 0..1. Large soft patches that leave the road around the camera alone. */
float airSunlight( vec3 world ) {
	float strength = fogNear[ 4 ].w;
	if ( strength <= 0.0 ) return 1.0;
	vec2 p = ( world.xz - airSun.xz * ( world.y / max( airSun.y, 0.2 ) ) ) * fogNear[ 10 ].z + fogNear[ 10 ].xy;
	float n = airNoise( p ) * 0.62 + airNoise( p * 2.3 + 11.7 ) * 0.38;
	float cover = smoothstep( fogNear[ 10 ].w, fogNear[ 10 ].w + 0.2, n );
	return 1.0 - strength * cover * smoothstep( 140.0, 700.0, distance( world, cameraPosition ) );
}
#endif
`;

/** Maps that belong to the air of a place: clouds (light, distance) and the shade of its land. */
const AIR_MAPS = /* glsl */ `
#ifndef AIR_MAPS
#define AIR_MAPS
uniform highp sampler2D fogFar[ 3 ];
#endif
`;

/**
 * Shade of mountains and the light they throw back, needs AIR_COMMON; see ../LandLight.ts. Vertex and fragment shaders.
 * `near` 0..1 tells how well a shadow map sees what stands close by; the land then leaves the first metres to it.
 */
export const AIR_LAND = /* glsl */ `
#ifndef AIR_LAND
#define AIR_LAND
${AIR_MAPS}
#define airLandOn ( fogNear[ 24 ].w > 0.0 )

/** Metres to the border of a level, negative outside. */
float airLandInside( int k, vec2 p ) {
	vec2 at = ( p - fogNear[ 15 + k ].xy ) * fogNear[ 15 + k ].zw;
	vec2 rim = min( at, 1.0 - at ) / fogNear[ 15 + k ].zw;
	return min( rim.x, rim.y );
}

float airLandLevel( int k, vec3 world, float skip ) {
	float cell = fogNear[ 21 ][ k ];
	// The slope a place lies on must not shade it by its own coarseness.
	skip = max( skip, 2.0 * cell );
	vec2 at = clamp( ( world.xz + fogNear[ 14 ].xy * skip - fogNear[ 15 + k ].xy ) * fogNear[ 15 + k ].zw, 0.0, 1.0 );
	vec2 edge = textureLod( fogFar[ 2 ], fogNear[ 18 + k ].xy + at * fogNear[ 18 + k ].zw, 0.0 ).xy;
	float soft = 0.5 * cell * fogNear[ 14 ].z + 0.2;
	return smoothstep( edge.x - soft, edge.y + soft, world.y - fogNear[ 14 ].w + skip * fogNear[ 14 ].z );
}

float airLandLit( vec3 world, float skip ) {
	float inside = airLandInside( 0, world.xz );
	if ( inside > 90.0 ) return airLandLevel( 0, world, skip );
	if ( inside > 0.0 ) return mix( airLandLevel( 1, world, skip ), airLandLevel( 0, world, skip ), inside / 90.0 );
	inside = airLandInside( 1, world.xz );
	if ( inside > 300.0 ) return airLandLevel( 1, world, skip );
	if ( inside > 0.0 ) return mix( airLandLevel( 2, world, skip ), airLandLevel( 1, world, skip ), inside / 300.0 );
	return airLandInside( 2, world.xz ) > 0.0 ? airLandLevel( 2, world, skip ) : 1.0;
}

/** The same for points in the air, which have no surface: the middle map is fine enough for them. */
float airLandAloft( vec3 world ) {
	float inside = airLandInside( 1, world.xz );
	if ( inside > 300.0 ) return airLandLevel( 1, world, 0.0 );
	if ( inside > 0.0 ) return mix( airLandLevel( 2, world, 0.0 ), airLandLevel( 1, world, 0.0 ), inside / 300.0 );
	return airLandInside( 2, world.xz ) > 0.0 ? airLandLevel( 2, world, 0.0 ) : 1.0;
}

/** Share of the sun that clears the land, 0..1. */
float airLandSun( vec3 world, float near ) {
	if ( ! airLandOn ) return 1.0;
	if ( near <= 0.0 ) return airLandLit( world, 0.0 );
	float far = airLandLit( world, fogNear[ 21 ].w );
	return near >= 1.0 ? far : mix( airLandLit( world, 0.0 ), far, near );
}
float airLandSun( vec3 world ) { return airLandSun( world, 0.0 ); }

/** How much of the shadow map of the sun is there at a place seen from the light. Same border as its filter. */
float airNearMap( vec4 coord ) {
	vec3 c = coord.xyz / coord.w;
	vec2 rim = abs( c.xy * 2.0 - 1.0 );
	return c.z > 1.0 || c.z < 0.0 ? 0.0 : 1.0 - smoothstep( 0.78, 0.98, max( rim.x, rim.y ) );
}

/** Light that sunlit slopes throw to this place (x), the way it comes (yz) and the share of the sky the land leaves (w). */
vec4 airLandGather( vec3 world ) {
	if ( ! airLandOn ) return vec4( 0.0, 0.0, 0.0, 1.0 );
	vec2 at = ( world.xz - fogNear[ 22 ].xy ) * fogNear[ 22 ].zw;
	vec2 rim = min( at, 1.0 - at );
	float inside = smoothstep( 0.0, 0.06, min( rim.x, rim.y ) );
	if ( inside <= 0.0 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
	at = fogNear[ 23 ].xy + at * fogNear[ 23 ].zw;
	vec2 way = textureLod( fogFar[ 2 ], at, 0.0 ).xy;
	vec2 level = textureLod( fogFar[ 2 ], at + fogNear[ 24 ].xy, 0.0 ).xy;
	return vec4( vec3( level.x, way ) * inside, 1.0 - inside * fogNear[ 24 ].z * ( 1.0 - level.y ) );
}

/** How much of what is mirrored in this direction is the mountain that hides the sun, for a place in its shade. */
float airLandHides( vec3 dir ) {
	float toSun = dot( normalize( dir.xz + 1e-5 ), fogNear[ 14 ].xy );
	float top = fogNear[ 14 ].z + 0.35 * toSun;
	return smoothstep( top + 0.16, top - 0.16, dir.y ) * smoothstep( - 0.25, 0.45, toSun );
}

/** Irradiance of a surface there. */
vec3 airLandFill( vec4 gathered, vec3 normal ) {
	return fogNear[ 25 ].rgb * max( gathered.x + 0.5 * dot( gathered.yz, normal.xz ), 0.0 );
}
#endif
`;

/** Needs AIR_COMMON, and AIR_LAND where the land casts shade. Haze before the end of a ray, vertex and fragment shaders. */
const AIR_DEPTH = /* glsl */ `
#ifndef AIR_DEPTH
#define AIR_DEPTH
/** Mean density along a ray in a layer that thins out exponentially with height. */
float airLayer( float above, float rise, float inverseHeight ) {
	float k = max( rise * inverseHeight, - 30.0 );
	return exp( - max( above * inverseHeight, - 3.0 ) ) * ( abs( k ) > 1e-3 ? ( 1.0 - exp( - k ) ) / k : 1.0 );
}

/** How far a ray has come on the way to the far clip plane, where a steep extra term closes the view in any weather. */
float airClose( float dist ) { return dist * fogNear[ 3 ].w; }

/** Optical depth of the haze. */
float airDepth( vec3 ray, float dist ) {
	float tau = fogNear[ 1 ].w * dist * airLayer( cameraPosition.y, ray.y, fogNear[ 2 ].w );
	float close = airClose( dist );
	return tau + close * close * close * close;
}

#ifdef FOG_EXP2
/** Share of the haze before the end of a ray that the sun reaches past the mountains. */
float airLitAir( vec3 dir, float dist, float tau ) {
	float looks = fogNear[ 26 ].x;
	float seen = 1.0 - fogNear[ 9 ].w;
	// Thin air is as good as invisible, and nearly all pixels of a road look through nothing else.
	if ( looks < 1.0 || tau < 0.02 ) return seen;
	float full = 1.0 - exp( - tau );
	// One look in the middle is enough for a veil; the others part from it as the air gets thicker.
	float spread = smoothstep( 0.06, 0.15, tau );
	// Where the quality allows no others, that one draws hard borders on far slopes and counts for half.
	float sure = looks < 1.5 ? 0.5 * ( 2.0 - spread ) : 1.0;
	if ( spread <= 0.0 ) looks = 1.0;
	float lit = 0.0;
	for ( int i = 0; i < 4; i ++ ) {
		if ( float( i ) >= looks ) break;
		float t = - log( 1.0 - full * mix( 0.5, ( float( i ) + 0.5 ) / looks, spread ) ) * dist / tau;
		lit += airLandAloft( cameraPosition + dir * t );
	}
	return mix( seen, lit / looks, sure * smoothstep( 0.02, 0.05, tau ) );
}
#endif
#endif
`;

/** Needs AIR_COMMON. Fragment side: colour of the haze and what a ray through the air does to a colour. */
export const AIR_PERSPECTIVE = /* glsl */ `
#ifndef AIR_PERSPECTIVE
#define AIR_PERSPECTIVE
${AIR_DEPTH}

/** Forward peak of light scattered by droplets: the phase function of the sky model, g = 0.74. */
float airGlow( vec3 dir ) {
	float q = 1.5476 - 1.48 * dot( dir, airSun );
	return 0.036001 / ( q * sqrt( q ) );
}

/** What the horizon looks like in this direction: cool away from the sun, warm towards it. */
vec3 airHaze( vec3 dir, float glow ) {
	float nu = dot( dir, airSun );
	return fogNear[ 1 ].rgb + fogNear[ 2 ].rgb * ( nu * nu ) + fogNear[ 3 ].rgb * glow;
}

/** The same for a bank that fills everything below its top evenly and thins out above it. */
float airBank( float above, float rise, float inverseHeight ) {
	float a = min( above, 0.0 ) + ( 1.0 - exp( - max( above, 0.0 ) * inverseHeight ) ) / inverseHeight;
	float end = above + rise;
	float b = min( end, 0.0 ) + ( 1.0 - exp( - max( end, 0.0 ) * inverseHeight ) ) / inverseHeight;
	return abs( rise ) > 0.05 ? ( b - a ) / rise : exp( - max( above, 0.0 ) * inverseHeight );
}

/** What a ray finds on its way through an egg that is dense in the middle and thin at its skin. */
float airEgg( vec4 place, vec4 shape, vec3 dir, float dist ) {
	vec3 from = cameraPosition - place.xyz;
	vec3 o = vec3( dot( from.xz, shape.xy ), from.y * shape.w, ( from.x * shape.y - from.z * shape.x ) * shape.z );
	vec3 v = vec3( dot( dir.xz, shape.xy ), dir.y * shape.w, ( dir.x * shape.y - dir.z * shape.x ) * shape.z );
	float a = dot( v, v ), b = dot( o, v ), c = dot( o, o ) - 1.0;
	float d = b * b - a * c;
	if ( d <= 0.0 ) return 0.0;
	d = sqrt( d );
	float t0 = max( ( - b - d ) / a, 0.0 ), t1 = min( ( - b + d ) / a, dist );
	if ( t1 <= t0 ) return 0.0;
	float held = place.w * max( 0.0, - c * ( t1 - t0 ) - b * ( t1 * t1 - t0 * t0 ) - a * ( t1 * t1 * t1 - t0 * t0 * t0 ) / 3.0 );
	if ( shape.z > 0.0 || held < 0.01 ) return held;
	// A cloud, and not a bank of mist: it billows, which one look in the middle of the way tells well enough.
	vec3 at = cameraPosition + dir * mix( t0, t1, 0.4 );
	vec2 p = at.xz * 0.13 + at.y * vec2( 0.17, - 0.11 ) + airTime * vec2( 0.07, 0.03 );
	float n = 0.62 * airNoise( p ) + 0.38 * airNoise( p * 2.9 + 5.3 );
	return held * ( 0.12 + 2.3 * smoothstep( 0.22, 0.86, n ) );
}

/** Optical depth of the mist banks before the end of a ray, without what cars have torn out of them. */
float airStanding( vec3 dir, float dist ) {
	float tau = 0.0;
	for ( int i = 0; i < AIR_BANKS; i ++ ) {
		vec4 place = fogNear[ AIR_BANK + 2 * i ];
		if ( place.w <= 0.0 ) break;
		tau += airEgg( place, fogNear[ AIR_BANK + 1 + 2 * i ], dir, dist );
	}
	if ( tau <= 0.0 ) return 0.0;
	for ( int i = 0; i < ${AIR_TEARS}; i ++ ) {
		vec4 place = fogNear[ AIR_TEAR + 2 * i ];
		if ( place.w > 0.0 ) tau -= airEgg( place, fogNear[ AIR_TEAR + 1 + 2 * i ], dir, dist );
	}
	return max( tau, 0.0 );
}

/** Low mist and the flat white layer: everything that hides more than it tints. */
vec3 airMist( vec3 color, vec3 dir, float dist, float glow ) {
	float density = fogNear[ 7 ].w;
	if ( density > 0.0 ) {
		// Billows are drawn where the ray meets the top of the deck, from above or from below, so water, slopes and sky
		// agree about them. A ray that leads away from the top takes them from where it ends. When the camera passes the
		// top both come down to the camera itself: nothing jumps.
		float below = fogNear[ 7 ].z - cameraPosition.y;
		float reach = min( abs( below ) / max( abs( dir.y ), 1e-3 ), dist );
		if ( below * dir.y <= 0.0 ) reach = mix( reach, dist, smoothstep( 0.0, 12.0, abs( below ) ) );
		vec2 p = ( cameraPosition.xz + dir.xz * min( reach, 9000.0 ) ) * 0.0031 + vec2( airTime * 0.004, airTime * 0.0016 );
		float detail = exp( - reach * 0.00022 );
		float a = airNoise( p ) + detail * ( 0.5 * airNoise( p * 2.7 + 3.1 ) + 0.25 * airNoise( p * 6.1 + 9.4 ) );
		vec2 q = p + airSun.xz * 0.22;
		float b = airNoise( q ) + detail * ( 0.5 * airNoise( q * 2.7 + 3.1 ) + 0.25 * airNoise( q * 6.1 + 9.4 ) );
		// Close to the top the eye looks along it: billows far away shrink to stripes, and in the sky to curtains, so
		// only their mean is left of them.
		float squashed = reach * reach * 1e-5 / max( abs( below ), 0.5 );
		float clear = mix( 1.0 / ( 1.0 + squashed * squashed ), 1.0, smoothstep( 20.0, 34.0, - below ) );
		float mean = 0.5 + 0.375 * detail;
		a = mean + ( a - mean ) * clear;
		b = mean + ( b - mean ) * clear;
		float height = fogNear[ 8 ].w;
		float tau = density * dist * airLayer( cameraPosition.y - fogNear[ 7 ].z - ( a - 0.8 ) * 26.0, dir.y * dist, height );
		float relief = clamp( 0.5 + ( a - b ) * 1.15, 0.0, 1.0 );
		vec3 deck = fogNear[ 8 ].rgb * ( 0.8 + 0.25 * a ) + fogNear[ 9 ].rgb * ( relief + 3.0 * glow );
		deck = mix( airHaze( dir, glow ), deck, exp( - reach * fogNear[ 1 ].w * 0.8 ) );
		color = mix( deck, color, exp( - tau ) );
	}
	density = fogNear[ 5 ].w;
	float standing = fogNear[ AIR_BANK ].w > 0.0 ? airStanding( dir, dist ) : 0.0;
	if ( density > 0.0 || standing > 0.0 ) {
		float tau = 0.0;
		if ( density > 0.0 ) {
			// The first stretch of road always stays clear; behind it the mist drifts past in banks. It ends after a
			// kilometre: a thin veil over the road must not swallow the view.
			float run = min( dist, 1000.0 );
			float beyond = max( 0.0, run - fogNear[ 7 ].y );
			vec3 at = cameraPosition + dir * min( dist, 190.0 );
			float bank = airNoise( at.xz * 0.013 + vec2( airTime * 0.05, at.y * 0.03 ) );
			bank = 0.5 * bank + 0.5 * airNoise( ( cameraPosition.xz + dir.xz * min( dist, 420.0 ) ) * 0.007 + vec2( at.y * 0.012, - airTime * 0.03 ) );
			tau = density * beyond * airBank( cameraPosition.y - fogNear[ 7 ].x, dir.y * run, fogNear[ 6 ].w ) * ( 0.25 + 1.5 * bank );
		}
		vec3 mist = fogNear[ 5 ].rgb + fogNear[ 6 ].rgb * glow;
		#ifdef FOG_EXP2
			// In the shade of the land only the sky lights it. A limit keeps the road in sight.
			mist += fogNear[ 27 ].rgb * ( 1.0 - fogNear[ 9 ].w );
			tau = min( tau + standing, fogNear[ 26 ].w * dist );
		#else
			tau = max( tau, min( tau + standing, 0.02 * dist ) );
		#endif
		color = mix( mist, color, exp( - tau ) );
	}
	return color;
}

vec3 airPerspective( vec3 color, vec3 ray ) {
	float dist = max( length( ray ), 1e-3 );
	vec3 dir = ray / dist;
	float glow = airGlow( dir );
	float tau = airDepth( ray, dist );
	vec3 through = exp( - tau * fogNear[ 4 ].rgb );
	// Whatever hides the sun also shades the air in front of it: near slopes stay dark, far ones drown in light.
	float hidden = fogNear[ 9 ].w;
	float lit = 1.0 - 0.9 * exp( - dist * mix( 0.0008, 0.0004, hidden ) );
	#ifdef FOG_EXP2
		if ( airLandOn ) {
			// At the end of the view everything takes the colour of the sky behind it.
			#ifdef LAND_BY_VERTEX
				float reached = vAirLand.y;
			#else
				float reached = airLitAir( dir, dist, tau );
			#endif
			reached = mix( reached, 1.0, smoothstep( 0.3, 0.9, airClose( dist ) ) );
			lit = 1.0 - 0.9 * exp( - dist * 0.0008 );
			color = color * through + airHaze( dir, glow * lit * reached ) * mix( fogNear[ 25 ].w, 1.0, reached ) * ( 1.0 - through );
			return airMist( color, dir, dist, glow * ( 1.0 - hidden ) );
		}
	#endif
	color = color * through + airHaze( dir, glow * lit ) * ( 1.0 - through );
	return airMist( color, dir, dist, glow * mix( 1.0, lit, hidden ) );
}
#endif
`;

/**
 * Clouds among the land, needs AIR_COMMON. ../CloudSea.ts marches them for every ray of the picture before it is drawn;
 * any surface, sprite or piece of sky then only asks how much of them lies in front of it. The define FOG_EXP2 and the
 * uniform `fogFar` belong to the fog of three.js: `Air` sets both, so scenes without such clouds pay nothing.
 */
export const AIR_CLOUDS = /* glsl */ `
#ifndef AIR_CLOUDS
#define AIR_CLOUDS
// fogFar[ 0 ]: light and cover of the clouds along the ray; fogFar[ 1 ]: mean distance and spread, both times cover.
${AIR_MAPS}

/** Light of the clouds before the end of a ray (rgb) and what they let through (a). */
vec4 airCloudsBefore( vec3 ray ) {
	if ( fogNear[ 26 ].y <= 0.0 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
	if ( min( cameraPosition.y, cameraPosition.y + ray.y ) > fogNear[ 7 ].z ) return vec4( 0.0, 0.0, 0.0, 1.0 );
	vec2 at = gl_FragCoord.xy * fogNear[ 8 ].xy;
	vec4 light = textureLod( fogFar[ 0 ], at, 0.0 );
	if ( light.a < 0.002 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
	vec2 place = textureLod( fogFar[ 1 ], at, 0.0 ).xy / light.a;
	float gone = 1.0 - exp( - max( 0.0, length( ray ) - place.x + place.y ) / place.y );
	return vec4( light.rgb * gone, 1.0 - light.a * gone );
}

vec3 airClouds( vec3 color, vec3 ray ) {
	vec4 clouds = airCloudsBefore( ray );
	return color * clouds.a + clouds.rgb;
}
#endif
`;

/** Sunlight that is left below the clouds, needs AIR_COMMON. */
const UNDER_CLOUDS = /* glsl */ `
float airUnderClouds( float y ) {
	if ( fogNear[ 26 ].y <= 0.0 ) return 1.0;
	float depth = clamp( fogNear[ 9 ].x - y, 0.0, fogNear[ 9 ].z );
	return mix( 1.0, exp( - depth * fogNear[ 9 ].y ), fogNear[ 8 ].z );
}
`;

/**
 * Materials made of many small triangles in many layers, as plants are, set the define LAND_BY_VERTEX: the shade of the
 * land has soft borders, so it is enough to look it up at the corners.
 */
const LAND_VARYINGS = /* glsl */ `
	varying vec4 vAirGathered;
	/** Sun past the land, and the share of the haze before this point that it reaches. */
	varying vec2 vAirLand;
`;

export const FOG_PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
	${AIR_COMMON}
	varying vec3 vAirRay;
	varying float vAirSun;
	#ifdef FOG_EXP2
		${UNDER_CLOUDS}
		#ifdef LAND_BY_VERTEX
			${AIR_LAND}
			${AIR_DEPTH}
			${LAND_VARYINGS}
			#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
				uniform bool receiveShadow;
			#endif
		#endif
	#endif
#endif
`;

/** Like the original chunk it only relies on mvPosition. The view matrix is rigid, so its transpose turns back to world axes. */
export const FOG_VERTEX = /* glsl */ `
#ifdef USE_FOG
	vAirRay = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
	vAirSun = airSunlight( cameraPosition + vAirRay );
	#ifdef FOG_EXP2
		vAirSun *= airUnderClouds( cameraPosition.y + vAirRay.y );
		#ifdef LAND_BY_VERTEX
			vAirGathered = airLandGather( cameraPosition + vAirRay );
			#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
				vAirLand.x = airLandSun( cameraPosition + vAirRay, receiveShadow ? airNearMap( vDirectionalShadowCoord[ 0 ] ) : 0.0 );
			#else
				vAirLand.x = airLandSun( cameraPosition + vAirRay );
			#endif
			float airWay = max( length( vAirRay ), 1e-3 );
			vAirLand.y = airLandOn ? airLitAir( vAirRay / airWay, airWay, airDepth( vAirRay, airWay ) ) : 1.0;
		#endif
	#endif
#endif
`;

export const FOG_PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	#define AIR_READY
	${AIR_COMMON}
	#ifdef FOG_EXP2
		${AIR_LAND}
		/** Sun past the land at this pixel, once the light has been worked out. */
		float airLandHere = 1.0;
		#ifdef LAND_BY_VERTEX
			${LAND_VARYINGS}
		#endif
	#endif
	${AIR_PERSPECTIVE}
	#ifdef FOG_EXP2
		${AIR_CLOUDS}
	#endif
	${SNOW_PARS}
	varying vec3 vAirRay;
	varying float vAirSun;
	#define vFogDepth length( vAirRay )
#endif
`;

/**
 * Air belongs before tone mapping, but three.js places the fog chunk behind it. So the tone mapping chunk applies
 * the air first and the fog chunk only steps in for shaders that have no tone mapping chunk.
 * With `defines: { AIR_ADDITIVE: '' }` a glow is dimmed by the air instead of being mixed with its colour.
 */
export const AIR_APPLY = /* glsl */ `
#if defined( AIR_READY ) && ! defined( AIR_DONE )
	#define AIR_DONE
	#ifdef AIR_ADDITIVE
		gl_FragColor.rgb *= exp( - vFogDepth * ( fogNear[ 1 ].w + fogNear[ 5 ].w ) );
		#ifdef FOG_EXP2
			gl_FragColor.rgb *= airCloudsBefore( vAirRay ).a;
		#endif
	#else
		gl_FragColor.rgb = airPerspective( gl_FragColor.rgb, vAirRay );
		#ifdef FOG_EXP2
			gl_FragColor.rgb = airClouds( gl_FragColor.rgb, vAirRay );
		#endif
	#endif
#endif
`;
