import type { RoadLook } from '../../world/plans/road';

/** Old asphalt, bleached by the sun and patched every winter, lime dust along its edges, walls of the same grey stone it was cut from. */
export const road: RoadLook = {
  asphalt: { tint: [1.08, 1.06, 1.03], patches: 0.45, patchTone: 0.62, cracks: 0.6, dust: { colour: [0.36, 0.34, 0.3], amount: 0.35 } },
  lines: { centre: { colour: 'yellow', pattern: 'auto' }, wear: 0.65, slow: [742, 1664, 2770] },
  // Crumbs of limestone and pale dust, washed to both sides.
  edge: { colour: [0.27, 0.255, 0.225], width: 1.4, amount: 0.7 },
  shoulder: { drain: true },
  masonry: {
    moss: 0.12,
    mossColour: [0.07, 0.075, 0.035],
    stains: 0.75,
    // Whitewash of last spring; the red of the tops has faded.
    // Knee-high and far apart: the river lies beyond them.
    blocks: { paint: [0.6, 0.59, 0.55], top: [0.36, 0.1, 0.075], height: 0.42, gap: 0.95 },
    stone: 'stonewall',
    stoneTint: [1.12, 1.16, 1.22],
    fieldstone: 'fieldstone',
    fieldstoneTint: [0.82, 0.88, 0.95],
    earth: 'soil',
    earthTint: [1.25, 1.12, 0.98],
    turf: [1.25, 1.02, 0.62],
    concreteWall: 'panels',
  },
  // Dry rock and straw-coloured grass.
  hillside: [0.17, 0.165, 0.14],
};
