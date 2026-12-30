import type { RoadLook } from '../../world/plans/road';

/**
 * Blue-grey asphalt between pale verges: the land is yellow and brown all over, so the road is the one cool, dark thing in it and
 * can be read at any speed. Sand blown over its edges, whitewashed stones with a red band. Nothing here is ever wet.
 */
export const road: RoadLook = {
  asphalt: { tint: [0.74, 0.77, 0.84], patches: 0.14, patchTone: 0.72, cracks: 0.3, dust: { colour: [0.3, 0.25, 0.18], amount: 0.09 } },
  lines: { centre: { colour: 'yellow', pattern: 'auto' }, edges: true, wear: 0.2 },
  edge: { surface: 'sand', colour: [1.1, 1.0, 0.8], width: 0.7, amount: 0.5 },
  shoulder: { surface: 'sand', tint: [1.0, 0.9, 0.7], drain: true },
  masonry: {
    moss: 0,
    stains: 0.16,
    parapet: { paint: [0.92, 0.9, 0.83], ends: null },
    // Low and far apart: the sea lies below the road, and the driver has to see it.
    blocks: { paint: [0.92, 0.9, 0.83], top: [0.62, 0.06, 0.04], height: 0.42, gap: 1.9 },
    stone: 'fieldstone',
    stoneTint: [1.35, 1.24, 1.02],
    fieldstoneTint: [1.35, 1.24, 1.02],
    earth: 'redearth',
    earthTint: [1.05, 1.12, 1.05],
    turf: [1.25, 0.95, 0.62],
    concreteWall: 'ribs',
    concreteTint: [2.15, 2.08, 1.9],
    // The village has painted its retaining walls: blue scallops of waves, boats with eyes, fish.
    mural: { ground: [0.8, 0.79, 0.72], waves: [[0.3, 0.66, 0.64], [0.05, 0.36, 0.5], [0.012, 0.13, 0.36]], accent: [0.72, 0.09, 0.035] },
  },
  hillside: [0.32, 0.26, 0.17],
};
