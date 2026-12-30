import { plantSet } from '../foliagePlants';

/**
 * The lower forest of a mountain front at the end of the dry season: trees in rust-red leaves or in none, thorny bamboo, the
 * orchards at its foot, and two things of the pine forest above it. Models and atlas: blender/environments/flora/build.sh dryforest.
 */
const { tree, low } = plantSet('dryforest');

/** Dry leaves glow when the sun stands behind them, bare twigs do not. */
const glow = 0.45;

export const dryforest = [
  tree('dry_tree_a', 'dry', 10.7, 2.9, 5.9, { glow }),
  tree('dry_tree_a2', 'dry', 8.9, 1.9, 4.9, { glow }),
  tree('dry_tree_b', 'dry', 9.7, 2.7, 4.7, { glow: 0.1 }),
  tree('dry_tree_b2', 'dry', 9.4, 1.8, 5.2, { glow: 0.1 }),
  tree('bamboo_dry', 'dry', 9.3, 4.2, 6.7, { glow: 0.5 }),
  tree('orchard_tree', 'dry', 6.9, 2.9, 3.8, { glow: 0.3 }),
  /** Bent by the wind of an open crest: the crown is combed towards +x. Wears the needles of the pine set. */
  { ...tree('pine_edge', 'dry', 19.6, 6, 14.1, { glow: 0.2 }), atlas: 'textures/flora/pine/pine' },
  /** Lies along z with its torn roots at the origin. */
  low('pine_fallen', 'dry', 'clump', 2.5, 2, [30, 70, 160]),
  low('litter_dry', 'dry', 'creeper', 0.2, 1.5, [8, 22, 48]),
];
