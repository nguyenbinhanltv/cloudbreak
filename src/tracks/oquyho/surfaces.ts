import type { SurfaceSet } from '../../world/landmarks/surfaces';

/** What the pass is built of and no other place has: split fokienia shingles, picked granite, stones in wire baskets. */
export const HOANG_LIEN: SurfaceSet = {
  folder: 'oquyho/built',
  layers: [
    { name: 'shingle', tile: 2, flat: [104, 98, 88, 0.9], metal: 0, glow: 0 },
    { name: 'granite', tile: 2.4, flat: [138, 135, 128, 0.88], metal: 0, glow: 0 },
    { name: 'gabion', tile: 2, flat: [120, 114, 102, 0.93], metal: 0, glow: 0 },
  ],
};
