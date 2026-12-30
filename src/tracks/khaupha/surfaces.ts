import type { SurfaceSet } from '../../world/landmarks/surfaces';

/** What only the valley of Khau Phạ is made of. Painted by blender/environments/landmarks/places/khaupha/surfaces.py. */
export const HARVEST: SurfaceSet = {
  folder: 'khaupha/built',
  layers: [
    { name: 'shingle', tile: 2.4, flat: [128, 122, 112, 0.92], metal: 0, glow: 0 },
    { name: 'hide', tile: 1.2, flat: [62, 56, 52, 0.8], metal: 0, glow: 0 },
    { name: 'grain', tile: 1.2, flat: [196, 158, 82, 0.95], metal: 0, glow: 0 },
  ],
};
