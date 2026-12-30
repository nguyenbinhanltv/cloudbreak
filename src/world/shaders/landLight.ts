/**
 * Sun and light among mountains, worked out from the height grids when a place is loaded; see ../LandLight.ts.
 *
 * Shade: for every place the height up to which it lies in the shadow of the land, twice: where the last bit of the sun
 * goes (umbra) and where the first bit goes (penumbra). Both come from passes that look twice as far each time.
 */

const PICK = /* glsl */ `
precision highp sampler2D;
/** Reads between four texels. Large floats cannot be filtered everywhere. */
vec2 pick( sampler2D map, vec2 at ) {
	ivec2 last = textureSize( map, 0 ) - 1;
	vec2 i = floor( at );
	vec2 f = at - i;
	ivec2 a = clamp( ivec2( i ), ivec2( 0 ), last );
	ivec2 b = min( a + 1, last );
	return mix(
		mix( texelFetch( map, a, 0 ).xy, texelFetch( map, ivec2( b.x, a.y ), 0 ).xy, f.x ),
		mix( texelFetch( map, ivec2( a.x, b.y ), 0 ).xy, texelFetch( map, b, 0 ).xy, f.x ), f.y );
}
`;

/** The bare heights, every uSkip-th sample. */
export const SHADE_SEED = /* glsl */ `
precision highp sampler2D;
uniform sampler2D uHeights;
uniform int uSkip;
void main() {
	gl_FragColor = vec4( texelFetch( uHeights, ivec2( gl_FragCoord.xy ) * uSkip, 0 ).xx, 0.0, 1.0 );
}
`;

/** Looks uStep metres towards the sun, at what has been gathered so far; past the border of the level at the coarser one. */
export const SHADE_SWEEP = /* glsl */ `
${PICK}
uniform sampler2D uFrom;
uniform sampler2D uOuter;
uniform vec3 uPlace;        // corner of this level, size of a texel in metres
uniform vec3 uOuterPlace;   // corner of the coarser one, texels a metre; 0 = there is none
uniform vec4 uStep;         // east, south, drop of the lower and of the upper rim of the sun
void main() {
	vec2 here = floor( gl_FragCoord.xy );
	vec2 best = texelFetch( uFrom, ivec2( here ), 0 ).xy;
	vec2 to = here + uStep.xy / uPlace.z;
	vec2 last = vec2( textureSize( uFrom, 0 ) - 1 );
	if ( all( greaterThanEqual( to, vec2( 0.0 ) ) ) && all( lessThanEqual( to, last ) ) ) best = max( best, pick( uFrom, to ) - uStep.zw );
	else if ( uOuterPlace.z > 0.0 ) {
		vec2 far = ( uPlace.xy + to * uPlace.z - uOuterPlace.xy ) * uOuterPlace.z;
		if ( all( greaterThanEqual( far, vec2( 0.0 ) ) ) && all( lessThanEqual( far, vec2( textureSize( uOuter, 0 ) - 1 ) ) ) ) best = max( best, pick( uOuter, far ) - uStep.zw );
	}
	gl_FragColor = vec4( best, 0.0, 1.0 );
}
`;

/** Puts a level into the shared map. Across the light it is smoothed a little, or upright edges would throw saw teeth. */
export const SHADE_STORE = /* glsl */ `
${PICK}
uniform sampler2D uFrom;
uniform vec2 uCorner;
uniform vec2 uAcross;
uniform float uBase;
void main() {
	vec2 at = floor( gl_FragCoord.xy ) - uCorner;
	vec2 sum = 0.375 * pick( uFrom, at ) + 0.25 * ( pick( uFrom, at + uAcross ) + pick( uFrom, at - uAcross ) )
		+ 0.0625 * ( pick( uFrom, at + 2.0 * uAcross ) + pick( uFrom, at - 2.0 * uAcross ) );
	gl_FragColor = vec4( sum - uBase, 0.0, 1.0 );
}
`;

/**
 * What the land sends into the shade. From a little above the ground of each place the land is looked at in all
 * directions: sunlit slopes send light, everything that rises covers a part of the sky. Writes the horizontal direction
 * of the light, the light on level ground, and the share of the sky that is left. One = a white wall in full sun.
 */
export const LAND_FILL = /* glsl */ `
precision highp sampler2D;
varying vec2 vUv;
uniform sampler2D uHeights[ 3 ];
uniform vec3 uGrid[ 3 ];      // corner and samples a metre
uniform sampler2D uShade;
uniform vec4 uLevel[ 3 ];     // corner and 1 / size
uniform vec4 uRegion[ 3 ];    // place in uShade
uniform vec4 uArea;           // corner and size
uniform vec2 uTexels;
uniform vec3 uSun;
uniform float uBase;
uniform float uOutside;

bool on( int k, vec2 at ) { return at.x >= 0.0 && at.y >= 0.0 && at.x <= 1.0 && at.y <= 1.0; }

float landAt( vec2 p ) {
	if ( on( 0, ( p - uLevel[ 0 ].xy ) * uLevel[ 0 ].zw ) ) return texelFetch( uHeights[ 0 ], ivec2( ( p - uGrid[ 0 ].xy ) * uGrid[ 0 ].z + 0.5 ), 0 ).x;
	if ( on( 1, ( p - uLevel[ 1 ].xy ) * uLevel[ 1 ].zw ) ) return texelFetch( uHeights[ 1 ], ivec2( ( p - uGrid[ 1 ].xy ) * uGrid[ 1 ].z + 0.5 ), 0 ).x;
	if ( on( 2, ( p - uLevel[ 2 ].xy ) * uLevel[ 2 ].zw ) ) return texelFetch( uHeights[ 2 ], ivec2( ( p - uGrid[ 2 ].xy ) * uGrid[ 2 ].z + 0.5 ), 0 ).x;
	return uOutside;
}

float litAt( vec2 p, float y ) {
	vec2 q = p + normalize( uSun.xz ) * 60.0;
	for ( int k = 0; k < 3; k ++ ) {
		vec2 at = ( q - uLevel[ k ].xy ) * uLevel[ k ].zw;
		if ( ! on( k, at ) ) continue;
		vec2 shade = textureLod( uShade, uRegion[ k ].xy + at * uRegion[ k ].zw, 0.0 ).xy;
		return smoothstep( shade.x - 4.0, shade.y + 4.0, y - uBase + 60.0 * uSun.y / length( uSun.xz ) );
	}
	return 1.0;
}

const int AROUND = 24;
void main() {
	vec2 p = uArea.xy + ( vUv * uTexels - 0.5 ) / ( uTexels - 1.0 ) * uArea.zw;
	float eye = landAt( p ) + 6.0;
	vec3 flux = vec3( 0.0 );
	float sum = 0.0, sky = 0.0;
	for ( int i = 0; i < AROUND; i ++ ) {
		float a = ( float( i ) + 0.5 ) * 6.2831853 / float( AROUND );
		vec2 way = vec2( cos( a ), sin( a ) );
		float seen = - 1.3;
		float t = 14.0;
		for ( int j = 0; j < 30; j ++ ) {
			vec2 q = p + way * t;
			float h = landAt( q );
			float rise = atan( h - eye, t );
			if ( rise > seen ) {
				float e = max( 12.0, t * 0.05 );
				vec3 n = normalize( vec3( landAt( q - vec2( e, 0.0 ) ) - landAt( q + vec2( e, 0.0 ) ), 2.0 * e, landAt( q - vec2( 0.0, e ) ) - landAt( q + vec2( 0.0, e ) ) ) );
				float light = max( dot( n, uSun ), 0.0 );
				if ( light > 0.0 ) light *= litAt( q, h );
				if ( light > 0.0 ) {
					vec2 s = sin( vec2( seen, rise ) );
					flux.xz += way * light * 0.5 * ( rise - seen + 0.5 * ( sin( 2.0 * rise ) - sin( 2.0 * seen ) ) );
					flux.y += light * 0.5 * ( s.y * s.y - s.x * s.x );
					sum += light * ( s.y - s.x );
				}
				seen = rise;
			}
			t *= 1.21;
		}
		float top = sin( max( seen, 0.0 ) );
		sky += 1.0 - top * top;
	}
	float part = 6.2831853 / float( AROUND );
	gl_FragColor = vec4( flux.xz * part, max( 0.0, ( 0.25 * sum + 0.5 * flux.y ) * part ), sky / float( AROUND ) );
}
`;

/** Two channels of the light above, side by side in the shared map. */
export const FILL_STORE = /* glsl */ `
precision highp sampler2D;
uniform sampler2D uFrom;
uniform vec2 uCorner;
uniform float uSecond;
void main() {
	vec4 fill = texelFetch( uFrom, ivec2( gl_FragCoord.xy - uCorner ), 0 );
	gl_FragColor = vec4( uSecond > 0.5 ? fill.zw : fill.xy, 0.0, 1.0 );
}
`;
