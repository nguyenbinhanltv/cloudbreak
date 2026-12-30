import { plantSet } from '../foliagePlants';

const { tree, low } = plantSet('');

/** Wet tropical lowland forest: tall broadleaf trees under climbers, bananas, ferns, reeds, and the palms and casuarinas of its coast. */
export const rainforest = [
  tree('tree_cho', 'tree', 21.8, 5.2, 13),
  tree('tree_de', 'tree', 18, 5, 12),
  tree('tree_rang', 'tree', 17, 4.2, 10.5),
  tree('tree_troi', 'tree', 24.2, 3.8, 13.5),
  tree('tree_soi', 'tree', 9.9, 3.8, 7),
  tree('tree_deo', 'tree', 13.7, 4, 9),
  tree('tree_non', 'tree', 10, 1.8, 6),
  tree('tree_non2', 'tree', 7.7, 1.7, 4.8),
  tree('tree_phi', 'tree', 14, 2.6, 8.6, { tint: [0.8, 0.92, 1.12] }),
  tree('palm_dua', 'tree', 12.8, 4.4, 9),
  low('vine_domeA', 'tree', 'mound', 3.1, 2.1, [16, 40, 74], { picture: true, tint: [0.86, 0.9, 0.94] }),
  low('vine_domeB', 'tree', 'mound', 4.7, 2.2, [16, 40, 78], { picture: true, tint: [0.84, 0.89, 0.94] }),
  low('vine_tower', 'tree', 'mound', 11, 1.8, [18, 45, 88], { picture: true, tint: [0.86, 0.9, 0.95] }),
  low('vine_curtainA', 'tree', 'hanging', 3.8, 1.8, [22, 60, 130], { tint: [0.84, 0.88, 0.92] }),
  low('vine_curtainB', 'tree', 'hanging', 2.2, 1.3, [18, 50, 110], { tint: [0.84, 0.88, 0.92] }),
  low('vine_spill', 'tree', 'hanging', 1.2, 1.5, [16, 45, 90], { tint: [0.88, 0.92, 0.94] }),
  low('banana_A', 'under', 'stem', 5.1, 1.7, [15, 42, 88], { picture: true, tint: [0.9, 0.95, 1] }),
  low('banana_B', 'under', 'stem', 4.1, 1.4, [14, 40, 80], { picture: true, tint: [0.92, 0.96, 1] }),
  low('fern_tree', 'under', 'stem', 4.6, 1.6, [15, 42, 88], { picture: true }),
  low('fern_bush', 'under', 'clump', 1.1, 1, [13, 32, 60]),
  low('fern_wall', 'under', 'clump', 0.4, 0.4, [11, 24, 45]),
  low('ray', 'under', 'clump', 1.6, 1.1, [13, 32, 60]),
  low('rieng', 'under', 'clump', 1.75, 1.1, [13, 32, 65]),
  low('bush_A', 'under', 'clump', 2.4, 1.3, [14, 36, 72], { picture: true }),
  low('bush_B', 'under', 'clump', 1.6, 1.2, [13, 32, 70]),
  low('reed_A', 'under', 'reed', 3.2, 1.3, [18, 45, 90], { picture: true }),
  low('reed_B', 'under', 'reed', 2.6, 0.8, [16, 40, 90]),
  low('grass_A', 'under', 'clump', 0.8, 0.7, [14, 34, 85], { tint: [0.84, 0.97, 1.2] }),
  low('grass_B', 'under', 'turf', 0.55, 0.45, [10, 22, 40]),
  low('weed', 'under', 'clump', 0.35, 0.45, [10, 22, 38]),
  low('muong', 'under', 'creeper', 0.3, 1.8, [14, 40, 90], { tint: [1.02, 1, 0.74] }),
];
