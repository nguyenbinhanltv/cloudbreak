import type { TerrainPlan } from '../../world/plans/terrain';

/**
 * Cloud forest on dark schist in the west, wind-bitten winter turf on the ridge, dwarf bamboo and oaks in the sun of the
 * east. The masks come from blender/environments/terrain/places/oquyho.py; `extra` = damp (fog forest, spray of the
 * falls), turf of the ridge.
 */
export const terrain: TerrainPlan = {
  ground: {
    // Black humus, moss over roots and stones.
    floor: { surface: 'cloudfloor', tile: 4, spots: [1.05, 1.16, 1.24], tint: [1.28, 1.34, 1.2] },
    grass: { surface: 'drygrass', tile: 6, saturation: 0.72, tint: [0.66, 0.74, 0.57] },
    soil: { surface: 'soil', tile: 5, saturation: 0.76, tint: [1.06, 0.96, 0.82] },
    sand: { surface: 'soil', tile: 5 },
    // Lichen makes the dry faces pale; the low sun turns them to gold.
    rock: { surface: 'schist', tile: 8, saturation: 0.32, tint: [1.12, 1.22, 1.32] },
  },
  canopy: {
    surface: 'canopy_cloudforest',
    height: 17,
    // Evergreen oaks, dark and blue in the shade of the morning.
    red: 0.94,
    tint: [0.98, 1.06, 1.08],
    dry: [1.16, 1.06, 0.84],
    damp: [0.66, 0.82, 0.86],
    undergrowth: 0.85,
    undergrowthTint: [0.95, 1.08, 0.8],
    // Dwarf bamboo thickets.
    vines: [0.1, 0.125, 0.04],
    clearing: [0.78, 0.83, 0.66],
  },
  faces: {
    streaks: { tint: [0.34, 0.36, 0.36], amount: 0.6 },
    bushes: 0.72,
    beds: { size: 9, depth: 0.35 },
    flutes: { size: 11, depth: 0.5 },
    stains: [[1.12, 1.06, 0.96], [0.72, 0.76, 0.8]],
  },
  wet: 0.5,
  tideline: 0,
  // The clouds end at 206: what lies far below them is never seen.
  deepest: 118,
  shader: {
    // Steep ground beside the road is wet rock with moss on it. Litter and herbs, laid on from above, would be drawn out into streaks.
    cover: /* glsl */ `
	float oquyhoFace = smoothstep( 0.3, 0.46, steep + ( wide.a - 0.5 ) * 0.22 ) * ( 1.0 - smoothstep( 70.0, 190.0, far ) ) * clamp( 1.0 - rock - sand - soil, 0.0, 1.0 );
	rock += oquyhoFace * 0.85;
	grass *= 1.0 - oquyhoFace;
`,
    surface: /* glsl */ `
	// Turf on the ridge is straw, elsewhere it is dwarf bamboo and half green.
	float meadow = grass / max( grass + forest + rock + soil, 0.01 );
	color *= mix( vec3( 1.0 ), mix( vec3( 0.62, 0.8, 0.5 ), vec3( 1.0 ), max( extra.y, smoothstep( 0.45, 0.7, mottle ) * 0.5 ) ), meadow );
	// Lichen on the bare rock of the ridge: against the sun the Tooth is dark, not black.
	color *= 1.0 + 0.7 * rock * extra.y;
	// Fog and spray: black rock, dark leaves, everything glistens.
	float oquyhoWet = extra.x * smoothstep( 0.0, 0.25, extra.x );
	color *= mix( vec3( 1.0 ), vec3( 0.36, 0.40, 0.42 ), oquyhoWet * rock * 0.9 );
	color *= mix( vec3( 1.0 ), vec3( 0.82, 0.90, 0.92 ), oquyhoWet * ( 1.0 - rock ) );
	// Moss where the rock is not too steep.
	float oquyhoMoss = oquyhoWet * rock * smoothstep( 0.42, 0.62, mottle * 0.6 + N.y * 0.5 + bump.y * 0.25 );
	color = mix( color, vec3( 0.045, 0.062, 0.018 ) * ( 0.6 + 0.8 * mottle ), oquyhoMoss * 0.7 );
	rough = mix( rough, 0.34, oquyhoWet * rock * ( 1.0 - oquyhoMoss ) * 0.75 );
	shine = mix( shine, 1.0, oquyhoWet * rock );
`,
  },
};
