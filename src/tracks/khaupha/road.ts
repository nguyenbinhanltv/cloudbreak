import type { RoadLook } from '../../world/plans/road';

/** Asphalt bleached by the sun, straw blown over from the fields, field stones, whitewash, red-brown earth. */
export const road: RoadLook = {
  asphalt: { tint: [1.11, 1.13, 1.04], patches: 0.3, patchTone: 0.66, cracks: 0.45, dust: { colour: [0.474, 0.323, 0.144], amount: 0.1 } },
  lines: { centre: { colour: 'white', pattern: 'auto' }, wear: 0.6, slow: [2392] },
  edge: { colour: [0.4, 0.29, 0.12], width: 0.9, amount: 0.35, crown: 0.05 },
  // Dry earth and straw, clearly lighter than the asphalt: the driver has to see where the road ends.
  shoulder: { surface: 'sand', tint: [0.56, 0.45, 0.33], drain: true },
  masonry: {
    moss: 0.06,
    stains: 0.35,
    parapet: { paint: null },
    blocks: { paint: [0.6, 0.585, 0.53], top: [0.42, 0.05, 0.032] },
    stone: 'fieldstone',
    stoneTint: [1.2, 1.08, 0.92],
    fieldstoneTint: [1.28, 1.14, 0.94],
    earth: 'redearth',
    earthTint: [1.0, 1.3, 1.22],
    turf: [2.1, 1.75, 1.05],
  },
  hillside: [0.17, 0.17, 0.06],
};
