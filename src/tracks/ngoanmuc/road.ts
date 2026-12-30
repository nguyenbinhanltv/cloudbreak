import type { RoadLook } from '../../world/plans/road';

/** Warm dark asphalt, patched, with needles along its edges in the pines and ochre dust on the way down to the plain. */
export const road: RoadLook = {
  asphalt: { tint: [0.97, 0.99, 0.93], patches: 0.4, patchTone: 0.7, cracks: 0.5, dust: { colour: [0.42, 0.32, 0.22], amount: 0.1 } },
  lines: { centre: { colour: 'yellow', pattern: 'auto' }, wear: 0.55 },
  // Needles above, below only their red-brown crumbs and dust.
  edge: { colour: [1.15, 1.0, 0.88], surface: 'pinefloor', width: 1.6, amount: 0.72, shade: 0.45, crown: 0.12 },
  shoulder: { tint: [1.0, 0.92, 0.82] },
  masonry: {
    moss: 0.06,
    stains: 0.7,
    parapet: { paint: [0.66, 0.62, 0.55], ends: [0.5, 0.06, 0.04] },
    stone: 'stonewall',
    stoneTint: [1.08, 1.0, 0.9],
    fieldstoneTint: [1.02, 0.98, 0.9],
    earth: 'redearth',
    earthTint: [0.95, 0.88, 0.76],
    turf: [1.3, 0.98, 0.62],
    concreteWall: 'panels',
  },
  hillside: [0.16, 0.115, 0.06],
};
