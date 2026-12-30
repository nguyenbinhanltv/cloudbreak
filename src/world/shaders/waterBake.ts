import { TILE_NOISE } from './skyBake';

/** Slopes are stored up to this many times the overall steepness of the tile. */
export const WAVE_RANGE = 3.2;
export const WAVE_COUNT = 56;
/** Seconds one loop of the tile lasts, per square root of its size in metres. */
export const WAVE_LOOP = 0.8;

/**
 * A tile of open sea that repeats in space and in time: slope x, slope z, height, squared slope. The last channel
 * makes it possible to know, on any mip level, how much steepness the averaging has removed.
 */
export const WAVES_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform float uPhase;
uniform float uHeight;
uniform vec4 uWaves[ ${WAVE_COUNT} ];   // cycles per tile in x and z, steepness, phase
void main() {
	vec2 slope = vec2( 0.0 );
	float height = 0.0;
	for ( int i = 0; i < ${WAVE_COUNT}; i ++ ) {
		vec4 w = uWaves[ i ];
		float n = length( w.xy );
		// Deep water: longer waves run faster. Whole turns per loop keep the tile seamless in time.
		float turns = max( 1.0, floor( ${(WAVE_LOOP * Math.sqrt(9.81 / (2 * Math.PI))).toFixed(4)} * sqrt( n ) + 0.5 ) );
		float a = 6.2831853 * ( dot( w.xy, vUv ) - turns * uPhase ) + w.w;
		slope += w.xy / n * w.z * cos( a );
		height += w.z / n * sin( a );
	}
	const float R = ${WAVE_RANGE.toFixed(1)};
	gl_FragColor = vec4( slope / R * 0.5 + 0.5, height * uHeight * 0.5 + 0.5, dot( slope, slope ) / ( R * R ) );
}
`;

/** Lace of foam, blotches, broad gusts, wind rows. */
export const FOAM_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${TILE_NOISE}

/** Thin walls between bubbles: bright lines, dark cells. */
float lace( vec2 uv, int cells, int salt ) {
	vec2 p = uv * float( cells );
	ivec2 i = ivec2( floor( p ) );
	vec2 f = p - vec2( i );
	float a = 9.0, b = 9.0;
	for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
		ivec2 o = ivec2( x, y );
		uvec2 h = mixBits( uvec2( ( i + o + cells ) % cells + salt * 131 ) );
		float d = length( vec2( o ) + vec2( h ) * ( 1.0 / 4294967295.0 ) - f );
		if ( d < a ) { b = a; a = d; } else b = min( b, d );
	}
	return 1.0 - smoothstep( 0.0, 0.42, b - a );
}

void main() {
	vec2 bend = vec2( layers( vUv, ivec2( 5 ), 3 ), layers( vUv, ivec2( 5 ), 13 ) ) - 0.5;
	vec2 uv = vUv + bend * 0.16;
	float patches = layers( vUv, ivec2( 6 ), 29 );
	float net = lace( uv, 13, 5 ) * 0.55 + lace( uv + bend * 0.05, 29, 9 ) * 0.45;
	float blotches = layers( uv, ivec2( 7 ), 41 );
	float gusts = layers( vUv + bend * 0.1, ivec2( 3 ), 53 );
	float rows = layers( vUv + bend * 0.05, ivec2( 3, 22 ), 67 );
	gl_FragColor = vec4( clamp( net * 0.72 + ( patches - 0.32 ) * 0.7, 0.0, 1.0 ), smoothstep( 0.22, 0.78, blotches ), smoothstep( 0.25, 0.75, gusts ), smoothstep( 0.25, 0.75, rows ) );
}
`;

// ---- distance to the shore, by jump flooding

/** Offset in texels to the point where the water line crosses the grid next to this texel. */
export const SHORE_SEED = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uBed;
void main() {
	ivec2 at = ivec2( gl_FragCoord.xy ), size = textureSize( uBed, 0 );
	float h = texelFetch( uBed, at, 0 ).r;
	vec2 best = vec2( 4000.0 );
	for ( int k = 0; k < 4; k ++ ) {
		ivec2 o = k == 0 ? ivec2( 1, 0 ) : k == 1 ? ivec2( - 1, 0 ) : k == 2 ? ivec2( 0, 1 ) : ivec2( 0, - 1 );
		float n = texelFetch( uBed, clamp( at + o, ivec2( 0 ), size - 1 ), 0 ).r;
		if ( ( h > 0.0 ) == ( n > 0.0 ) ) continue;
		vec2 crossing = vec2( o ) * ( h / ( h - n ) );
		if ( dot( crossing, crossing ) < dot( best, best ) ) best = crossing;
	}
	gl_FragColor = vec4( best, 0.0, 1.0 );
}
`;

export const SHORE_JUMP = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform int uStep;
void main() {
	ivec2 at = ivec2( gl_FragCoord.xy ), size = textureSize( uMap, 0 );
	vec2 best = texelFetch( uMap, at, 0 ).xy;
	for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
		ivec2 o = ivec2( x, y ) * uStep, q = at + o;
		if ( any( lessThan( q, ivec2( 0 ) ) ) || any( greaterThanEqual( q, size ) ) ) continue;
		vec2 n = texelFetch( uMap, q, 0 ).xy;
		if ( n.x > 3000.0 ) continue;
		n += vec2( o );
		if ( dot( n, n ) < dot( best, best ) ) best = n;
	}
	gl_FragColor = vec4( best, 0.0, 1.0 );
}
`;

/** Height of the bed, distance from the shore (positive on the water), sandiness of that shore, calm. */
export const SHORE_FINISH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uBed;
uniform sampler2D uMap;
uniform float uCell;
void main() {
	ivec2 at = ivec2( gl_FragCoord.xy ), size = textureSize( uBed, 0 );
	vec2 total = vec2( 0.0 );
	float weight = 0.0;
	for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
		ivec2 q = clamp( at + ivec2( x, y ), ivec2( 0 ), size - 1 );
		vec2 to = texelFetch( uMap, q, 0 ).xy;
		float d = min( length( to ) * uCell, 1000.0 );
		// A gentle slope across the water line means sand, a steep one rock. Far out no shore has a say any more.
		vec2 shore = ( vec2( q ) + 0.5 + to ) / vec2( size );
		vec2 e = 2.5 / vec2( size );
		vec2 slope = vec2(
			texture( uBed, shore + vec2( e.x, 0.0 ) ).r - texture( uBed, shore - vec2( e.x, 0.0 ) ).r,
			texture( uBed, shore + vec2( 0.0, e.y ) ).r - texture( uBed, shore - vec2( 0.0, e.y ) ).r ) / ( 5.0 * uCell );
		float w = float( ( 2 - abs( x ) ) * ( 2 - abs( y ) ) );
		total += w * vec2( texelFetch( uBed, q, 0 ).r > 0.0 ? - d : d, ( 1.0 - smoothstep( 0.09, 0.24, length( slope ) ) ) * ( 1.0 - smoothstep( 250.0, 900.0, d ) ) );
		weight += w;
	}
	vec2 bed = texelFetch( uBed, at, 0 ).rg;
	gl_FragColor = vec4( bed.r, total / weight, bed.g );
}
`;
