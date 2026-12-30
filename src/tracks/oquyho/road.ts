import type { RoadLook } from '../../world/plans/road';

/** Grey mountain asphalt, black and mossy in the forest, bleached on the ridge; white blocks along the edge of the sky. */
export const road: RoadLook = {
  asphalt: { tint: [1.14, 1.13, 1.1], patches: 0.4, patchTone: 0.74, cracks: 0.5 },
  lines: { centre: { colour: 'yellow', pattern: 'auto' }, wear: 0.6, slow: [2330] },
  // Wet leaves and moss under the trees; straw and grit on the ridge are drawn by the same strip, thinner.
  edge: { colour: [0.078, 0.072, 0.036], width: 1.3, amount: 0.62, shade: 0.7 },
  masonry: {
    moss: 0.9,
    mossColour: [0.06, 0.08, 0.022],
    stains: 0.9,
    parapet: { paint: [0.62, 0.6, 0.54], ends: [0.42, 0.05, 0.035] },
    blocks: { paint: [0.7, 0.69, 0.65], top: [0.45, 0.045, 0.03] },
    stoneTint: [0.82, 0.84, 0.84],
    fieldstoneTint: [0.72, 0.72, 0.7],
    earthTint: [0.56, 0.7, 0.8],
    turf: [1.15, 0.95, 0.62],
  },
  hillside: [0.085, 0.105, 0.075],
};
