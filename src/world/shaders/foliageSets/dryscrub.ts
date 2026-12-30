import { plantSet } from '../foliagePlants';

/** Thorn scrub, prickly pear and straw of the driest coast of Vietnam in May. Models and atlases: blender/environments/flora/build.sh dryscrub. */
const { tree, low } = plantSet('dryscrub');

/** Small hard leaves let little light through. */
const glow = 0.2;

export const dryscrub = [
  low('scrub_thorn', 'scrub', 'clump', 2.6, 1.3, [13, 34, 78], { picture: true, glow }),
  /** Cut by the sea wind: rises towards +x, away from the sea. */
  low('scrub_wind', 'scrub', 'clump', 1.6, 1.4, [12, 32, 72], { picture: true, glow }),
  low('scrub_low', 'scrub', 'clump', 0.7, 0.6, [8, 22, 50], { picture: true, filler: true, glow }),
  low('scrub_bare', 'scrub', 'clump', 1.8, 0.9, [11, 28, 62], { picture: true, filler: true, glow: 0.1 }),
  tree('tree_coc', 'scrub', 5.5, 2.6, 3.4, { glow: 0.35 }),
  tree('tree_coc_bare', 'scrub', 5.5, 2.2, 3.2, { glow: 0.1 }),
  /** Combed by the wind towards +x. */
  tree('tree_wind', 'scrub', 3.4, 2.6, 3.8, { glow }),
  tree('tree_bang', 'scrub', 6.6, 2.4, 3.8, { glow: 0.45 }),
  low('hoa_giay', 'scrub', 'clump', 2.8, 1.2, [12, 32, 80], { picture: true, glow: 0.5 }),
  low('hoa_giay_white', 'scrub', 'clump', 2.7, 1.2, [12, 32, 80], { picture: true, glow: 0.5 }),
  low('cactus_pad', 'stem', 'clump', 1.5, 0.95, [11, 34, 72], { picture: true, glow: 0 }),
  low('cactus_low', 'stem', 'clump', 0.9, 0.9, [10, 30, 60], { glow: 0 }),
  low('cactus_tall', 'stem', 'stem', 3.5, 0.9, [12, 40, 90], { picture: true, glow: 0 }),
  low('dracaena', 'stem', 'stem', 2.9, 0.8, [14, 38, 90], { picture: true, glow }),
  low('agave', 'stem', 'clump', 1.1, 0.9, [9, 26, 62], { glow: 0.1 }),
  /** The dying rosette with its mast. */
  low('agave_mast', 'stem', 'stem', 4.3, 0.8, [11, 32, 90], { picture: true, glow: 0.1 }),
  low('dua_dai', 'stem', 'clump', 2.4, 1.6, [13, 36, 84], { picture: true, glow }),
  low('grass_straw', 'stem', 'turf', 0.6, 0.55, [8, 24, 58], { picture: true, filler: true, glow: 0.35 }),
  low('grass_mat', 'stem', 'turf', 0.35, 0.5, [6, 18, 42], { glow: 0.3 }),
];
