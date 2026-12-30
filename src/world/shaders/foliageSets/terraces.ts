import { plantSet } from '../foliagePlants';

/** Rice terraces of the northern mountains at harvest. Models and atlases: blender/environments/flora/build.sh terraces. */
const { tree, low } = plantSet('terraces');

/** Needles let less light through than broad leaves, bamboo more. */
const needles = { glow: 0.2 };
const bamboo = { glow: 0.72 };

export const terraces = [
  tree('tre_A', 'grove', 13.9, 4.2, 9.6, bamboo),
  tree('tre_B', 'grove', 8.9, 3, 6.5, bamboo),
  /** The clump of the vault: its +x side, which `kit.tree` turns to the road, reaches some fourteen metres out at a height of nine. */
  tree('tre_vom', 'grove', 15, 5, 15.4, bamboo),
  tree('truc_A', 'grove', 9.8, 1.5, 5.7, bamboo),
  tree('thong_A', 'grove', 17.6, 3.2, 9.7, needles),
  tree('thong_B', 'grove', 8.4, 2.1, 5.3, needles),
  /** Hawthorn round the houses of the Hmông. */
  tree('son_tra', 'grove', 4.7, 1.9, 3),
  low('lau_bong', 'verge', 'reed', 1.85, 0.8, [15, 36, 75], { picture: true, filler: true, glow: 0.6 }),
  low('cuc_dai', 'verge', 'turf', 0.5, 0.5, [9, 22, 46]),
  low('ngo', 'verge', 'stem', 2.3, 0.8, [14, 34, 75], { picture: true, filler: true, glow: 0.6 }),
  /**
   * Rice in square patches of 1.2 m, and the grass of the bunds between the fields. Whole fields are planted by
   * `src/tracks/khaupha/crops.ts`, which adds a fourth level, the waves of the wind and the way to the far fields; here they are
   * for a few plants in a garden or a corner.
   */
  low('lua_chin', 'rice', 'reed', 1.1, 0.7, [16, 32, 75], { glow: 0.5 }),
  low('lua_xanh', 'rice', 'reed', 1.1, 0.7, [16, 32, 75], { glow: 0.55 }),
  low('goc_ra', 'rice', 'turf', 0.2, 0.7, [14, 28, 60], { glow: 0.1 }),
  low('lua_bo', 'rice', 'clump', 0.8, 0.5, [16, 36, 80], { glow: 0.2 }),
  low('co_bo', 'verge', 'turf', 0.32, 0.6, [10, 22, 40], { glow: 0.5 }),
];
