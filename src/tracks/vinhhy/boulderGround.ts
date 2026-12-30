import type { LandSnippets } from '../../world/plans/terrain';

/**
 * Bare granite on these hills is never a smooth patch: it is a heap of boulders with black gaps. From some way off the ground
 * shader draws them, two sizes of round backs side by side, wherever the land says rock; near the camera modelled boulders lie.
 * Far slopes get the shrubs that are no longer planted there.
 * Where the water is so thin that the ground itself shows through, it takes the red out of the sand as deep water does.
 */
export const boulderGround: LandSnippets = {
  declarations: /* glsl */ `
vec2 vinhhyHash( vec2 p ) {
	vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
	q += dot( q, q.yzx + 33.33 );
	return fract( ( q.xx + q.yz ) * q.zy );
}

/** From a place to the middle of its boulder (x, z), distance to the gap beside it, and a number that belongs to the boulder. */
vec4 vinhhyStones( vec2 p ) {
	vec2 cell = floor( p );
	vec2 f = p - cell;
	float best = 9.0;
	float next = 9.0;
	vec2 to = vec2( 0.0 );
	float own = 0.0;
	for ( int j = - 1; j <= 1; j ++ ) {
		for ( int i = - 1; i <= 1; i ++ ) {
			vec2 g = vec2( float( i ), float( j ) );
			vec2 o = vinhhyHash( cell + g );
			vec2 r = g + 0.12 + 0.76 * o - f;
			float size = 0.72 + 0.6 * fract( o.x * 7.3 + o.y * 3.1 );
			float d = length( r * vec2( 1.0, 0.86 + 0.3 * o.x ) ) / size;
			if ( d < best ) {
				next = best;
				best = d;
				to = r / size;
				own = fract( o.x * 3.7 + o.y * 11.9 );
			} else next = min( next, d );
		}
	}
	return vec4( to, next - best, own );
}
`,
  surface: /* glsl */ `
	color *= mix( vec3( 1.0 ), vec3( 0.87, 1.03, 1.0 ), smoothstep( 0.4, - 0.15, P.y ) ) * exp( - vec3( 0.36, 0.047, 0.027 ) * 2.2 * max( - P.y, 0.0 ) );
	if ( rock > 0.03 && far > 24.0 ) {
		float print = length( Px.xz ) + length( Py.xz );
		float shown = smoothstep( 24.0, 85.0, far ) * smoothstep( 0.12, 0.55, rock );
		vec2 bent = P.xz + ( wide.a - 0.5 ) * 9.0 + ( mottle - 0.5 ) * 5.0;
		for ( int k = 0; k < 2; k ++ ) {
			float size = k == 0 ? 10.5 : 4.3;
			float seen = shown * ( 1.0 - smoothstep( 0.18, 0.62, print / size ) ) * ( k == 0 ? 1.0 : 0.75 );
			if ( seen < 0.02 ) continue;
			vec4 stone = vinhhyStones( bent / size + float( k ) * 31.7 );
			float gap = 1.0 - smoothstep( 0.03, 0.42, stone.z );
			float back = dot( stone.xy, stone.xy );
			// Here and there the rock is still whole.
			seen *= smoothstep( 0.30, 0.52, mottle * 0.5 + wide.a * 0.5 + ( k == 0 ? 0.08 : - 0.02 ) );
			color *= mix( 1.0, ( 0.9 + 0.36 * stone.w ) * ( 1.08 - 0.42 * min( back, 1.0 ) ) * ( 1.0 - 0.5 * gap ), seen );
			bump += vec3( - stone.x, 0.0, - stone.y ) * 1.35 * seen * ( 1.0 - 0.4 * gap );
			open *= 1.0 - 0.45 * gap * seen;
		}
	}
	// Closed scrub: from far off its dust and dry twigs show more than the shade in it.
	color = mix( color, color * 1.45 + vec3( 0.022, 0.022, 0.008 ), forest * smoothstep( 300.0, 1100.0, far ) );
	// Shrubs stand on the straw as far as one sees, but as plants only on the nearer slopes. Higher up they close.
	float straw = clamp( 1.0 - rock - sand - soil - forest, 0.0, 1.0 ) * smoothstep( 400.0, 760.0, far ) * smoothstep( 4.0, 14.0, P.y );
	if ( straw > 0.05 ) {
		float print = length( Px.xz ) + length( Py.xz );
		float most = mix( 0.34, 0.92, smoothstep( 40.0, 300.0, P.y ) ) * smoothstep( 0.24, 0.62, wide.a * 0.55 + mottle * 0.45 );
		vec4 shrub = vinhhyStones( P.xz / 9.0 + 7.3 );
		float wideness = 0.2 + 0.24 * fract( shrub.w * 5.7 );
		float one = step( shrub.w, most ) * ( 1.0 - smoothstep( wideness - 0.1, wideness + 0.1, length( shrub.xy ) ) );
		float leaves = straw * mix( one, most * 0.34, smoothstep( 0.25, 0.8, print / 9.0 ) );
		color = mix( color, vec3( 0.085, 0.092, 0.05 ) * ( 0.7 + 0.6 * mottle ), leaves * 0.92 );
		bump += vec3( - shrub.x, 0.0, - shrub.y ) * one * leaves;
	}
`,
};
