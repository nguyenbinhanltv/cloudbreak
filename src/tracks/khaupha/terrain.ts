import type { TerrainPlan } from '../../world/plans/terrain';
import { terraceGround } from './terraceGround';
import { terraceShader } from './terraceShader';

/**
 * Deep soil under grass, shrub and hill forest. The masks come from blender/environments/terrain/places/khaupha.py;
 * `extra.x` = inside the fields.
 */

const surface = /* glsl */ `
	// Meadow: green at the root, straw at the tips; drier in patches and on the noses.
	float khauOpen = grass * ( 1.0 - extra.x );
	float khauDry = smoothstep( 0.42, 0.66, wide.a * 0.55 + mottle * 0.45 );
	color = mix( color, landLuma( color ) * mix( vec3( 0.84, 1.16, 0.4 ), vec3( 1.26, 1.08, 0.44 ), khauDry ), 0.55 * khauOpen );
	color *= 1.0 + 0.22 * khauOpen * ( khauDry - 0.35 );
`;

export const terrain: TerrainPlan = {
  ground: {
    floor: { surface: 'forestfloor', tile: 4, spots: [1.1, 1.5, 1.1], tint: [1.4, 1.4, 1.2] },
    grass: { surface: 'grass', tile: 5, tint: [2.3, 2.1, 1.35] },
    soil: { surface: 'redearth', tile: 5, saturation: 0.85, tint: [0.98, 1.2, 1.15] },
    // Gravel of the brooks.
    sand: { surface: 'sand', tile: 3, saturation: 0.45, tint: [0.62, 0.64, 0.64] },
    rock: { surface: 'granite', tile: 7, tint: [2.3, 2.3, 2.3] },
  },
  canopy: {
    tint: [1.02, 0.98, 0.68],
    dry: [1.28, 1.14, 0.84],
    damp: [0.74, 0.84, 0.78],
    undergrowth: 1,
    undergrowthTint: [1.75, 1.75, 0.95],
    clearing: [1.55, 1.7, 0.92],
  },
  faces: { bushes: 0.5, streaks: { tint: [0.62, 0.58, 0.52], amount: 0.4 } },
  wet: 0.12,
  shader: terraceShader({ surface }),
  overlay: terraceGround,
};
