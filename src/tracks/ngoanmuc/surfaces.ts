import type { SurfaceSet } from '../../world/landmarks/surfaces';

/**
 * What only the front of the Ngoạn Mục pass is built of. On the two pipe layers v runs from the underside (0) to the crown (1) of a
 * pipe, the same on both of its sides, and u along one plate of 3 m.
 */
export const PIPEWORK: SurfaceSet = {
  folder: 'ngoanmuc/built',
  layers: [
    { name: 'pipe', tile: 3, flat: [214, 206, 190, 0.55], metal: 0, glow: 0 },
    { name: 'pipeworn', tile: 3, flat: [176, 136, 100, 0.72], metal: 0, glow: 0 },
    { name: 'rubble', tile: 3, flat: [168, 150, 122, 0.93], metal: 0, glow: 0 },
    { name: 'oldcrete', tile: 3, flat: [150, 142, 128, 0.9], metal: 0, glow: 0 },
  ],
};
