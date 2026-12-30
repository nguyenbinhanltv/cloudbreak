import type { TerrainPlan } from '../../world/plans/terrain';

/**
 * Pines on red earth and needles above, dry forest and straw below, and the plain with its fields. The masks come from
 * blender/environments/terrain/places/ngoanmuc.py; `extra` = field, nearness of water, plantation, belt (1 = pine forest,
 * 0 = dry forest).
 */
export const terrain: TerrainPlan = {
  ground: {
    floor: { surface: 'pinefloor', tile: 4, spots: [0.82, 0.76, 0.72], tint: [1.12, 1.02, 0.94], saturation: 0.86 },
    grass: { surface: 'drygrass', tile: 6, saturation: 0.74, tint: [1.06, 0.98, 0.84] },
    soil: { surface: 'redearth', tile: 5, saturation: 0.7, tint: [1.0, 0.98, 0.9] },
    // Pale gravel along the river, ochre dust beside the lower road.
    sand: { surface: 'sand', tile: 6, tint: [0.8, 0.66, 0.5] },
    rock: { surface: 'honeygranite', tile: 8, saturation: 0.82, tint: [0.86, 0.84, 0.8] },
  },
  canopy: {
    surface: 'canopy_pine',
    tile: 64,
    height: 23,
    red: 1.12,
    tint: [1.0, 1.06, 0.86],
    dry: [1.12, 1.04, 0.9],
    damp: [0.74, 0.86, 0.82],
    undergrowth: 0.5,
    undergrowthTint: [1.3, 1.12, 0.85],
    clearing: [1.2, 1.12, 0.94],
  },
  faces: { bushes: 0.35, streaks: { tint: [0.5, 0.44, 0.38], amount: 0.4 }, stains: [[1.06, 1, 0.94], [0.8, 0.76, 0.72]] },
  wet: 0.05,
  tideline: 0.25,
  shader: {
    declarations: /* glsl */ `
/** Soft noise, 0..1. */
float ngoanmucCloud( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( landHash( i ), landHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( landHash( i + vec2( 0.0, 1.0 ) ), landHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

/** Field at a place of the plain: colour, and how much of it lies under a dark hedge. Blocks between farm tracks, rows of parcels inside. */
vec4 ngoanmucField( vec2 p, float green, float blur ) {
	// Along and across the canal; the lines swing with the river.
	vec2 q = vec2( p.x * 0.947 + p.y * 0.321, p.y * 0.947 - p.x * 0.321 );
	q += vec2( 60.0 * sin( q.y * 0.0034 + 1.0 ) + 160.0 * sin( q.y * 0.00071 ), 75.0 * sin( q.x * 0.0027 ) + 210.0 * sin( q.x * 0.00061 + 2.0 ) );
	const vec2 BLOCK = vec2( 430.0, 268.0 );
	vec2 b = floor( q / BLOCK );
	vec2 r = q - b * BLOCK;
	float own = landHash( b + 3.1 );
	vec2 side = BLOCK;
	if ( own > 0.66 ) { r = r.yx; side = side.yx; }
	float w = side.y / floor( side.y / mix( 27.0, 43.0, landHash( b + 8.4 ) ) + 0.5 );
	float j = floor( r.y / w );
	float l = side.x / floor( side.x / mix( 66.0, 135.0, landHash( vec2( j, b.x * 7.0 + b.y ) ) ) + 0.5 );
	float i = floor( r.x / l );
	float mine = landHash( b * 13.0 + vec2( i, j * 3.0 ) );
	float shade = landHash( b * 5.0 + vec2( i * 2.0, j ) + 40.0 );
	// Neighbours often grow the same.
	float grown = mix( mine, own, 0.35 );
	vec3 c = mix( vec3( 0.56, 0.38, 0.145 ), vec3( 0.40, 0.25, 0.095 ), shade );
	c = mix( c, vec3( 0.35, 0.33, 0.105 ), step( 0.66, grown ) );
	c = mix( c, vec3( 0.25, 0.145, 0.075 ), step( 0.84, grown ) );
	// The canals bring water to whole districts, some of them kilometres away from the river.
	float district = smoothstep( 0.40, 0.56, 0.7 * ngoanmucCloud( q * 0.00062 + 4.3 ) + 0.3 * ngoanmucCloud( q * 0.0021 + 9.1 ) );
	float watered = max( green, 0.92 * district );
	float rice = step( 1.0 - ( 0.04 + 0.86 * watered ), fract( mine * 7.13 + own * 0.3 ) );
	c = mix( c, mix( vec3( 0.135, 0.265, 0.050 ), vec3( 0.27, 0.385, 0.085 ), shade ), rice );
	c *= 0.82 + 0.36 * landHash( vec2( i + b.x * 3.0, j + b.y * 11.0 ) );
	// Paddies just flooded for the next crop, whole rows of them: they hold the light of the evening sky.
	float flooded = rice * step( 0.80 - 0.34 * smoothstep( 0.45, 0.75, ngoanmucCloud( q * 0.0034 + 21.0 ) ), fract( mine * 3.7 + 0.5 * landHash( b + 17.7 ) ) );
	c = mix( c, vec3( 0.60, 0.60, 0.56 ), flooded );
	// Bunds between the parcels, tracks between the blocks.
	vec2 e = min( vec2( r.x - i * l, r.y - j * w ), vec2( ( i + 1.0 ) * l - r.x, ( j + 1.0 ) * w - r.y ) );
	float bund = ( 1.0 - smoothstep( 0.35, 0.8 + blur, min( e.x, e.y ) ) ) * 0.8 / ( 0.8 + blur );
	c = mix( c, vec3( 0.15, 0.15, 0.055 ), bund * 0.75 );
	vec2 o = min( r, side - r );
	float border = min( o.x, o.y );
	c = mix( c, vec3( 0.50, 0.37, 0.22 ), ( 1.0 - smoothstep( 1.3, 2.0 + blur, border ) ) * 1.6 / ( 1.6 + blur ) );
	// Rows of trees beside some of the tracks.
	float along = o.x < o.y ? r.y : r.x;
	float stands = step( 0.42, landHash( b * 3.0 + vec2( o.x < o.y ? 1.0 : 2.0, step( side.x * 0.5, r.x ) + 2.0 * step( side.y * 0.5, r.y ) ) ) );
	float crowns = landHash( vec2( floor( along / 9.0 ), b.x + b.y * 7.0 ) );
	float hedge = stands * step( 0.28, crowns ) * ( 1.0 - smoothstep( 1.6 + 2.2 * crowns, 2.4 + 2.2 * crowns + blur, abs( border - 6.0 ) ) ) * 4.0 / ( 4.0 + blur );
	// Villages: long groves of bamboo, palms and fruit trees along the tracks, roofs between them.
	float near = ngoanmucCloud( q * vec2( 0.0031, 0.0052 ) + 31.0 ) * 0.65 + ngoanmucCloud( q * vec2( 0.011, 0.017 ) + 3.0 ) * 0.35;
	float village = smoothstep( 0.60, 0.66, near );
	float roof = village * step( 0.86, landHash( floor( q / vec2( 15.0, 11.0 ) ) + 5.0 ) );
	c = mix( c, mix( vec3( 0.40, 0.17, 0.10 ), vec3( 0.62, 0.58, 0.52 ), step( 0.5, own ) ), roof );
	hedge = max( hedge, village * ( 1.0 - roof ) * 0.88 );
	return vec4( c, hedge );
}
`,
    surface: /* glsl */ `
	// The dry forest below the pines: rust-red leaves, grey twigs.
	float bareWood = ( 1.0 - smoothstep( 0.05, 0.75, extra.w ) ) * forest;
	float grey = smoothstep( 0.38, 0.72, wide.a * 0.5 + mottle * 0.5 );
	vec3 dryLeaves = landLuma( color ) * mix( vec3( 2.05, 1.02, 0.52 ), vec3( 1.45, 1.2, 0.92 ), grey );
	color = mix( color, dryLeaves, 0.78 * bareWood * away * ( 1.0 - extra.x ) );
	// And the grass and thorn scrub round them, bleached.
	float bleached = ( 1.0 - smoothstep( 0.35, 0.95, extra.w ) ) * away * ( 1.0 - extra.x ) * ( 1.0 - max( rock, max( soil, sand ) ) );
	color = mix( color, landLuma( color ) * mix( vec3( 2.55, 1.72, 0.92 ), vec3( 2.15, 1.8, 1.22 ), grey ), 0.68 * bleached );
	// Between the trunks of the pine forest one looks at needles and bracken, not at a thicket.
	float under = forest * away * ( 1.0 - smoothstep( uLandRange.z, uLandRange.w, far ) ) * ( 1.0 - extra.x );
	color = mix( color, landLuma( color ) * mix( vec3( 1.62, 1.03, 0.62 ), vec3( 1.02, 1.12, 0.62 ), mottle ), 0.62 * under * extra.w );
	if ( extra.x > 0.01 ) {
		// A pixel sees a long strip of the plain: several looks along that strip.
		vec2 run = dot( Px.xz, Px.xz ) > dot( Py.xz, Py.xz ) ? Px.xz : Py.xz;
		vec2 across = dot( Px.xz, Px.xz ) > dot( Py.xz, Py.xz ) ? Py.xz : Px.xz;
		float blur = length( across ) + length( run ) * 0.2;
		vec4 field = vec4( 0.0 );
		for ( int i = 0; i < 5; i ++ ) field += 0.2 * ngoanmucField( P.xz + run * ( float( i ) - 2.0 ) * 0.2, extra.y, blur );
		vec3 tree = vec3( 0.052, 0.080, 0.024 ) * ( 0.7 + 0.6 * mottle );
		// Plantations: rows of round crowns, 8 m apart.
		vec2 rows = vec2( P.x * 0.947 + P.z * 0.321, P.z * 0.947 - P.x * 0.321 ) / 8.0;
		vec2 cell = fract( rows ) - 0.5;
		float crown = 1.0 - smoothstep( 0.30, 0.42, length( cell ) );
		vec3 planted = mix( field.rgb * 0.75, tree * ( 1.15 + 1.3 * dot( cell, uLandSun.xz ) ), mix( crown, 0.55, smoothstep( 2.0, 6.0, length( across ) + 0.3 * length( run ) ) ) );
		vec3 sown = mix( field.rgb, tree, field.a );
		sown = mix( sown, planted, extra.z );
		// Straw, clods and patches of weed from close by.
		float grain = landLuma( color ) / max( landLuma( landMean( 1.0 ) ), 0.01 );
		sown *= mix( 1.0, clamp( 0.35 + 0.75 * grain, 0.55, 1.5 ), mix( 0.8, 0.25, away ) ) * ( 0.86 + 0.28 * mottle ) * ( 0.8 + 0.4 * wide.a );
		color = mix( color, sown, extra.x );
		bump *= 1.0 - 0.85 * extra.x * away;
		open = mix( open, 1.0, 0.8 * extra.x * away );
	}
`,
  },
};
