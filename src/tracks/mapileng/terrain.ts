import type { TerrainPlan } from '../../world/plans/terrain';

/**
 * Grey limestone, straw-coloured grass and thorny scrub; earth only where people carried it together. The masks come from
 * blender/environments/terrain/places/mapileng.py: `sand` is scree here, `extra` = beds of buckwheat, beds of maize.
 */
export const terrain: TerrainPlan = {
  ground: {
    // Under the scrub: thin litter over earth and stones.
    floor: { surface: 'forestfloor', tile: 4, spots: [1.05, 1.05, 0.95], tint: [1.78, 1.68, 1.34], saturation: 0.62 },
    grass: { surface: 'drygrass', tile: 6, tint: [0.92, 0.98, 1] },
    soil: { surface: 'soil', tile: 5, tint: [1.42, 1.18, 1.02] },
    sand: { surface: 'scree', tile: 6, tint: [1.06, 1.06, 1.06] },
    rock: { surface: 'limestone', tile: 8, tint: [1.44, 1.42, 1.4] },
  },
  canopy: {
    // Shrubs of one to three metres, dense and small-leaved, grey-green after a month without rain.
    tile: 27,
    height: 4,
    red: 1.12,
    tint: [1.1, 0.98, 0.86],
    dry: [1.22, 1.08, 0.86],
    damp: [0.82, 0.9, 0.84],
    undergrowth: 0.55,
    undergrowthTint: [1.3, 1.12, 0.92],
    clearing: [0.88, 0.92, 0.9],
  },
  faces: {
    streaks: { tint: [0.3, 0.33, 0.37], amount: 0.62 },
    bushes: 0.42,
    beds: { size: 7, depth: 0.55, dip: [0.179, 0.115] },
    flutes: { size: 9, depth: 0.55 },
    stains: [[1.16, 1.1, 1], [0.74, 0.79, 0.86]],
  },
  wet: 0.12,
  tideline: 0.25,
  // Much of the land lies behind the rims, and walls as rough as these forgive a pixel.
  coarser: 1.6,
  shader: {
    cover: /* glsl */ `
	// The edge beside the road is rounder than the baked normals say, which know the face below it: painted by those it would be
	// smeared and black. Near by, ground that lies flatter than its normal takes the normal of its triangle.
	vec3 mapilengLie = cross( Px, Py );
	mapilengLie *= ( mapilengLie.y < 0.0 ? - 1.0 : 1.0 ) / max( length( mapilengLie ), 1e-20 );
	float mapilengMore = mapilengLie.y - N.y;
	float mapilengFlat = max(
		smoothstep( 0.02, 0.14, mapilengMore ) * smoothstep( 0.3, 0.5, mapilengLie.y ),
		smoothstep( 0.08, 0.2, mapilengMore ) * smoothstep( 0.1, 0.25, mapilengLie.y )
	) * ( 1.0 - smoothstep( 45.0, 70.0, far ) );
	// Raised a little, for no water marks run down over an edge.
	N = normalize( mix( N, normalize( mapilengLie + vec3( 0.0, 0.7, 0.0 ) ), mapilengFlat ) );
	// The walls between the beds of a terraced field: stones picked out of it.
	float mapilengField = max( extra.x, extra.y );
	float mapilengWall = smoothstep( 0.45, 0.75, mapilengField ) * smoothstep( 0.035, 0.085, 1.0 - N.y );
	rock = max( rock, mapilengWall );
	soil *= 1.0 - mapilengWall;
	grass *= 1.0 - mapilengWall;
`,
    surface: /* glsl */ `
	// Scars where a slab came off lately: cream, rust at the rim.
	vec2 mapilengFace = vec2( abs( N.x ) > abs( N.z ) ? P.z : P.x, P.y );
	float mapilengScar = landNoise( mapilengFace / vec2( 31.0, 23.0 ) + 71.0 ) + 0.16 * landNoise( mapilengFace / 5.3 );
	color *= mix( vec3( 1.0 ), vec3( 1.3, 0.98, 0.66 ), rock * smoothstep( 0.88, 0.93, mapilengScar ) * ( 1.0 - mapilengWall ) );
	color *= mix( vec3( 1.0 ), vec3( 1.22, 1.3, 1.36 ), rock * smoothstep( 0.935, 0.965, mapilengScar ) * ( 1.0 - mapilengWall ) );
	// Across the canyon the walls are ochre: clay and rust of a thousand cracks, which close by one sees one by one.
	color *= mix( vec3( 1.0 ), vec3( 1.2, 0.99, 0.74 ), rock * smoothstep( 260.0, 900.0, far ) );
	// Fields from afar: buckwheat in flower, no two beds of the same age; stubble and litter of maize.
	float mapilengBed = landNoise( vec2( floor( P.y / 1.4 ) * 3.7, floor( ( P.x * 0.84 + P.z * 0.54 ) / 38.0 ) ) );
	vec3 mapilengBloom = mix( vec3( 0.62, 0.36, 0.42 ), vec3( 0.72, 0.6, 0.56 ), mapilengBed ) * ( 0.62 + 0.7 * mottle );
	float mapilengSeen = smoothstep( 45.0, 150.0, far ) * ( 1.0 - mapilengWall );
	color = mix( color, mapilengBloom, smoothstep( 0.3, 0.7, extra.x ) * ( 0.25 + 0.6 * mapilengSeen ) );
	color = mix( color, vec3( 0.40, 0.285, 0.115 ) * ( 0.6 + 0.75 * mottle ), smoothstep( 0.3, 0.7, extra.y ) * ( 0.2 + 0.6 * mapilengSeen ) );
	// Stones of the walls lie in the sun and have no water marks.
	color = mix( color, vec3( 0.31, 0.305, 0.285 ) * ( 0.6 + 0.8 * mottle ), 0.6 * mapilengWall );
`,
  },
};
