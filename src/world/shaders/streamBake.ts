import { TILE_NOISE } from './skyBake';

/** Rounded stones packed on the bed of a brook: slope x, slope y, tint of the stone, height. Tiles. */
export const PEBBLE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${TILE_NOISE}
vec2 hash2( ivec2 c, int salt ) { return vec2( mixBits( uvec2( c + salt * 131 ) ) ) * ( 1.0 / 4294967295.0 ); }

/** Height of the stones of one size, and the tint of the one on top. */
vec2 stones( vec2 uv, int cells, int salt ) {
	vec2 p = uv * float( cells );
	ivec2 i = ivec2( floor( p ) );
	vec2 best = vec2( 0.0 );
	for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
		ivec2 c = ( i + ivec2( x, y ) + cells ) % cells;
		vec2 a = hash2( c, salt ), b = hash2( c, salt + 1 );
		vec2 o = p - vec2( i + ivec2( x, y ) ) - 0.5 - ( a - 0.5 ) * 0.7;
		float turn = b.x * 6.2831853, size = 0.38 + 0.42 * b.y * b.y;
		o = vec2( o.x * cos( turn ) + o.y * sin( turn ), ( o.y * cos( turn ) - o.x * sin( turn ) ) * 1.35 ) / size;
		// Between a circle and a square, as stones are.
		vec2 q = o * o;
		float h = 1.0 - sqrt( sqrt( q.x * q.x + q.y * q.y + 0.6 * q.x * q.y ) );
		h = h > 0.0 ? pow( h, 0.55 ) * size : 0.0;
		if ( h > best.x ) best = vec2( h, a.y );
	}
	return best;
}
vec2 field( vec2 uv ) {
	uv += ( vec2( layers( uv, ivec2( 9 ), 3 ), layers( uv, ivec2( 9 ), 7 ) ) - 0.5 ) * 0.03;
	vec2 big = stones( uv, 7, 11 ), small = stones( uv, 17, 23 );
	small.x *= 0.42;
	vec2 top = big.x > small.x ? big : small;
	top.x += ( layers( uv, ivec2( 24 ), 5 ) - 0.5 ) * 0.1;
	return top;
}
void main() {
	const float E = 1.0 / 512.0;
	vec2 here = field( vUv );
	float dx = field( vUv + vec2( E, 0.0 ) ).x - here.x, dy = field( vUv + vec2( 0.0, E ) ).x - here.x;
	gl_FragColor = vec4( clamp( vec2( dx, dy ) * 14.0 * 0.5 + 0.5, 0.0, 1.0 ), here.y, clamp( here.x, 0.0, 1.0 ) );
}
`;

/** The skin of running water: slope x, slope y of small waves, lace of foam, clots of foam. Tiles. */
export const RIPPLE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${TILE_NOISE}
float waves( vec2 uv ) {
	vec2 bend = vec2( layers( uv, ivec2( 4 ), 3 ), layers( uv, ivec2( 4 ), 13 ) ) - 0.5;
	float a = layers( uv + bend * 0.12, ivec2( 7, 5 ), 19 ), b = layers( uv - bend * 0.09, ivec2( 11, 9 ), 37 );
	// Sharp crests between round troughs.
	return ( 1.0 - abs( a * 2.0 - 1.0 ) ) * 0.65 + ( 1.0 - abs( b * 2.0 - 1.0 ) ) * 0.35;
}
float lace( vec2 uv, int cells, int salt ) {
	vec2 p = uv * float( cells );
	ivec2 i = ivec2( floor( p ) );
	vec2 f = p - vec2( i );
	float a = 9.0, b = 9.0;
	for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
		ivec2 o = ivec2( x, y );
		float d = length( vec2( o ) + vec2( mixBits( uvec2( ( i + o + cells ) % cells + salt * 131 ) ) ) * ( 1.0 / 4294967295.0 ) - f );
		if ( d < a ) { b = a; a = d; } else b = min( b, d );
	}
	return 1.0 - smoothstep( 0.0, 0.36, b - a );
}
void main() {
	const float E = 1.0 / 512.0;
	float h = waves( vUv );
	vec2 slope = vec2( waves( vUv + vec2( E, 0.0 ) ), waves( vUv + vec2( 0.0, E ) ) ) - h;
	vec2 bend = vec2( layers( vUv, ivec2( 5 ), 43 ), layers( vUv, ivec2( 5 ), 47 ) ) - 0.5;
	float net = lace( vUv + bend * 0.14, 11, 5 ) * 0.6 + lace( vUv + bend * 0.1, 23, 9 ) * 0.4;
	float clots = layers( vUv + bend * 0.1, ivec2( 6 ), 61 );
	gl_FragColor = vec4( clamp( slope * 24.0 * 0.5 + 0.5, 0.0, 1.0 ), clamp( net, 0.0, 1.0 ), smoothstep( 0.25, 0.75, clots ) );
}
`;

/**
 * Falling water before it is stretched by its fall. u runs across, v is the moment a drop left the lip. Threads,
 * clots (each with a hard front and a long tail, because the air tears drops off behind it), broad lanes, drops.
 */
export const VEIL_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${TILE_NOISE}
vec2 hash2( ivec2 c, int salt ) { return vec2( mixBits( uvec2( c + salt * 131 ) ) ) * ( 1.0 / 4294967295.0 ); }
float clots( vec2 uv, ivec2 cells, int salt ) {
	uv.x += ( value( uv, ivec2( 5, 9 ), salt + 5 ) - 0.5 ) * 0.05;
	vec2 p = uv * vec2( cells );
	ivec2 i = ivec2( floor( p ) );
	float sum = 0.0;
	for ( int y = - 2; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
		ivec2 c = ( ( i + ivec2( x, y ) ) % cells + cells ) % cells;
		vec2 a = hash2( c, salt ), b = hash2( c, salt + 1 );
		vec2 o = p - vec2( i + ivec2( x, y ) ) - a;
		// The front left the lip first, so the tail lies at later moments.
		float along = o.y < 0.0 ? exp( - o.y * o.y * 90.0 ) : exp( - o.y * ( 1.6 + 2.4 * b.x ) );
		float wide = ( 0.16 + 0.22 * b.y ) * ( 1.0 + 0.5 * max( o.y, 0.0 ) );
		sum += along * exp( - o.x * o.x / ( wide * wide ) ) * ( 0.4 + 0.6 * a.x );
	}
	return sum;
}
void main() {
	vec2 bend = vec2( ( layers( vUv, ivec2( 6, 4 ), 3 ) - 0.5 ) * 0.05, 0.0 );
	float threads = value( vUv + bend, ivec2( 37, 5 ), 11 ) * 0.4 + value( vUv + bend, ivec2( 73, 9 ), 17 ) * 0.35 + value( vUv + bend, ivec2( 131, 21 ), 23 ) * 0.25;
	float torn = clots( vUv + bend, ivec2( 9, 7 ), 31 ) * 0.62 + clots( vUv + bend + 0.37, ivec2( 19, 13 ), 47 ) * 0.5;
	torn *= 0.55 + 0.9 * threads;
	float lanes = layers( vUv, ivec2( 7, 2 ), 61 );
	float drops = value( vUv, ivec2( 97, 61 ), 71 ) * 0.5 + value( vUv, ivec2( 201, 127 ), 73 ) * 0.5;
	gl_FragColor = vec4( smoothstep( 0.22, 0.78, threads ), clamp( torn * 0.85, 0.0, 1.0 ), smoothstep( 0.28, 0.72, lanes ), drops );
}
`;

/** A puff of spray: thick in the middle, torn at the rim. Four different ones side by side in the channels. */
export const PUFF_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${TILE_NOISE}
float puff( int salt ) {
	vec2 p = vUv * 2.0 - 1.0;
	vec2 bend = vec2( layers( vUv, ivec2( 3 ), salt ), layers( vUv, ivec2( 3 ), salt + 9 ) ) - 0.5;
	float r = length( p + bend * 0.9 );
	float body = layers( vUv + bend * 0.35, ivec2( 4 ), salt + 17 );
	return smoothstep( 1.0, 0.1, r ) * smoothstep( 1.0, 0.86, length( p ) ) * ( 0.35 + 1.1 * body );
}
void main() { gl_FragColor = clamp( vec4( puff( 3 ), puff( 41 ), puff( 83 ), puff( 127 ) ), 0.0, 1.0 ); }
`;
