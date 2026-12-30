import { plantSet } from '../foliagePlants';

/** Mossy mountain forest in the clouds at 2000 m, and what stands on the windy ridge above it. Models and atlases: blender/environments/flora/build.sh cloudforest. */
const { tree, low } = plantSet('cloudforest');

/** Small thick leaves and needles let less light through than broad leaves. */
const glow = 0.3;

export const cloudforest = [
  /** Two oaks in moss. The second leans over by 35 degrees towards +x. */
  tree('oak_moss_A', 'oak', 14.8, 5.4, 8.2, { glow }),
  tree('oak_moss_B', 'oak', 10.1, 6.4, 8.4, { glow }),
  /** The roof over the fog road: a clear stem of 6 m, limbs that reach 9 m towards +x. */
  tree('oak_vault', 'oak', 14.1, 8.8, 11.6, { glow }),
  /** Hemlock: level plates with the sky between them. */
  tree('tsuga', 'ridge', 22.2, 4.7, 12.3, { glow: 0.2 }),
  /** Fokienia: a slim cone. */
  tree('pomu', 'ridge', 20.4, 2.5, 11.3, { glow: 0.2 }),
  /** A dead conifer, silver and broken. */
  tree('snag', 'ridge', 13.2, 2.6, 7.3, { glow: 0.2 }),
  tree('do_quyen_tree', 'oak', 5, 2.5, 3.3, { glow }),
  /** The same with red flowers. */
  tree('do_quyen_red', 'oak', 5.2, 2.5, 3.2, { glow }),
  /** Wild peach in blossom, before its leaves. */
  tree('dao_rung', 'oak', 4.7, 2.4, 3.2, { glow: 0.8 }),
  /** Clipped by the wind; grows towards +x, the lee. */
  low('do_quyen_wind', 'oak', 'clump', 1.2, 1.3, [12, 34, 74], { picture: true, glow }),
  low('truc_clump', 'ridge', 'stem', 4.6, 1.9, [15, 42, 88], { picture: true, glow: 0.5 }),
  /** Combed by the wind towards +x. */
  low('truc_low', 'ridge', 'turf', 0.8, 1.2, [10, 30, 70], { picture: true, filler: true, glow: 0.5 }),
  low('sedge', 'ridge', 'turf', 0.5, 0.6, [7, 20, 48]),
  low('moss_cushion', 'ridge', 'creeper', 0.2, 0.5, [8, 20, 42]),
  /** Moss and ferns on the lip of a wet wall, 3 m wide, facing +x. */
  low('moss_curtain', 'ridge', 'hanging', 1.5, 1.6, [16, 42, 90]),
];
