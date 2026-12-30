import type { SurfaceSet } from '../../world/landmarks/surfaces';

/**
 * What the stone villages below the pass are made of, painted by blender/environments/landmarks/places/mapileng/surfaces.py.
 * The grey limestone has the colours of the rock beside the road, so that a fence looks as if it had been picked up there.
 */
export const KARST_VILLAGE: SurfaceSet = {
  folder: 'mapileng/surfaces',
  layers: [
    { name: 'drystone', tile: 2.6, flat: [122, 122, 118, 0.94], metal: 0, glow: 0 },
    { name: 'limestone', tile: 2, flat: [146, 146, 142, 0.92], metal: 0, glow: 0 },
    { name: 'rammed', tile: 3.15, flat: [158, 124, 86, 0.95], metal: 0, glow: 0 },
    { name: 'yinyang', tile: 1.6, flat: [98, 98, 96, 0.9], metal: 0, glow: 0 },
  ],
};
