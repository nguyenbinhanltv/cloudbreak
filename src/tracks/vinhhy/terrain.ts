import type { TerrainPlan } from '../../world/plans/terrain';
import { boulderGround } from './boulderGround';

/** Dry granite country: yellow grit, straw, bare rock, and olive scrub that closes only high up on the slopes. */
export const terrain: TerrainPlan = {
  ground: {
    floor: { surface: 'drygrit', tile: 5, tint: [1, 1, 1], spots: [0.8, 0.76, 0.7] },
    grass: { surface: 'drygrass', tile: 6, tint: [1.0, 0.985, 1.06] },
    soil: { surface: 'redearth', tile: 5, tint: [1.45, 1.75, 1.6], saturation: 0.85 },
    sand: { surface: 'coralsand', tile: 6, tint: [1.0, 0.96, 0.88] },
    rock: { surface: 'honeygranite', tile: 8, tint: [1.42, 1.26, 0.98] },
  },
  canopy: {
    surface: 'canopy_dryscrub',
    tile: 64,
    height: 3,
    red: 1.3,
    tint: [1.8, 1.8, 1.2],
    dry: [1.15, 1.06, 0.9],
    damp: [0.95, 1.0, 0.9],
    undergrowth: 0.35,
    undergrowthTint: [1.3, 1.1, 0.9],
    clearing: [1.5, 1.45, 1.35],
  },
  faces: { streaks: { tint: [0.62, 0.5, 0.4], amount: 0.5 }, bushes: 0.25, stains: [[1.06, 1.03, 0.98], [0.86, 0.82, 0.76]] },
  wet: 0,
  tideline: 0.6,
  shader: boulderGround,
};
