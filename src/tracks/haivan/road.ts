import type { RoadLook } from '../../world/plans/road';

/** Grey asphalt after rain, worn yellow and white lines, red and white parapets, moss on every wall. */
export const road: RoadLook = {
  asphalt: { patches: 0.48, patchTone: 0.74, cracks: 0.5 },
  lines: { centre: { colour: 'yellow', pattern: 'auto' }, wear: 0.5 },
  // Dirt, moss and leaf litter, most of it on the damp, shaded mountain side.
  edge: { colour: [0.075, 0.07, 0.045], width: 1.5, amount: 0.65, shade: 0.65 },
  masonry: {
    moss: 1,
    mossColour: [0.055, 0.075, 0.022],
    stains: 1,
    parapet: { paint: [0.66, 0.65, 0.6], ends: [0.5, 0.045, 0.03], openEnds: true },
    wings: false,
  },
  shoulder: { flush: false },
  coarseFrom: Infinity,
  hillside: [0.13, 0.16, 0.1],
};
