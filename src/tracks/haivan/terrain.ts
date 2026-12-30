import type { TerrainPlan } from '../../world/plans/terrain';
import { sketch } from './terrainSketch';

/** Wet tropical forest on granite: most of it is what the engine assumes anyway. */
export const terrain: TerrainPlan = {
  ground: {
    // Rain turns fallen leaves dark; moss and seedlings cover them in spots.
    floor: { surface: 'forestfloor', tile: 4, spots: [0.4, 0.78, 0.86], tint: [0.66, 0.84, 0.92] },
    grass: { surface: 'grass', tile: 6, tint: [0.86, 1.06, 1.2] },
    // The earth here is a dull yellowish brown; the low sun adds all the warmth it needs.
    soil: { surface: 'soil', tile: 5, saturation: 0.62, tint: [0.92, 1, 0.96] },
  },
  canopy: {
    // No tree here turns red; a few carry young bronze leaves.
    red: 0.94,
    tint: [1.12, 1.12, 1.12],
    dry: [1.06, 1.02, 0.94],
    damp: [0.78, 0.92, 0.86],
    undergrowthTint: [1.22, 1.38, 1.1],
    clearing: [1.02, 1.12, 1.35],
  },
  faces: { bushes: 0.62 },
  sketch,
};
