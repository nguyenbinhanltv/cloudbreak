import type { CutModels, HeroModels, LooseModels } from '../plans/rocks';

/** Rock models that any place can use; what they are made of is decided by the look of its rock. */

/** Jointed crystalline rock: blocks, sheets, columns. */
export const BLOCKY_CUTS: CutModels = {
  model: 'models/rocks/cliffs.glb',
  relief: 'models/rocks/cliff_detail.webp',
  mask: 'models/rocks/cliff_mask.webp',
  modules: [
    { name: 'cliff_a', width: 13, cell: [16.5, 0] },
    { name: 'cliff_b', width: 16, cell: [0, 0] },
    { name: 'cliff_c', width: 11, cell: [14.5, 11] },
    { name: 'cliff_d', width: 14, cell: [0, 11] },
    { name: 'cliff_e', width: 10, cell: [0, 22] },
  ],
};

/** Weathered blocks with rounded corners, sheets coming out of the slope, outcrops rounded by the sea. */
export const ROUNDED_BLOCKS: LooseModels = {
  model: 'models/rocks/loose.glb',
  small: ['boulder_a', 'boulder_b', 'boulder_b'],
  middle: ['boulder_c', 'boulder_d', 'boulder_c'],
  large: ['boulder_e', 'boulder_f'],
  slabs: ['slab_a', 'slab_b', 'ledge_a', 'slab_a'],
  shore: ['shore_a', 'shore_b', 'shore_a'],
  stacks: ['shore_c'],
};

/** Limestone: thick beds and upright joints, sharp edges, channels dissolved down every face. For `limestone`. */
export const KARST_CUTS: CutModels = {
  model: 'models/rocks/karst_cuts.glb',
  relief: 'models/rocks/karst_relief.webp',
  mask: 'models/rocks/karst_mask.webp',
  modules: [
    { name: 'karst_a', width: 14, cell: [17.5, 0] },
    { name: 'karst_b', width: 17, cell: [0, 0] },
    { name: 'karst_c', width: 12, cell: [0, 11] },
    { name: 'karst_d', width: 13, cell: [12.5, 11] },
  ],
};

/** Fallen blocks with sharp edges, and blades of limestone that grow out of the ground, up to 7 m high. */
export const KARST_ROCKS: LooseModels = {
  model: 'models/rocks/karst_loose.glb',
  small: ['rock_a', 'rock_b', 'spire_a'],
  middle: ['rock_c', 'spire_b', 'rock_c'],
  large: ['rock_d', 'spire_c'],
  slabs: ['clint_a', 'clint_b', 'clint_a'],
};

/** Round granite boulders up to 7 m, flat backs of rock, piles of round blocks in the sea. For `honeygranite`. */
export const ROUND_TORS: LooseModels = {
  model: 'models/rocks/tors_loose.glb',
  small: ['tor_a', 'tor_b', 'tor_b'],
  middle: ['tor_c', 'tor_d', 'tor_c'],
  large: ['tor_e', 'tor_d'],
  slabs: ['back_a', 'back_b', 'back_a'],
  shore: ['coast_a', 'coast_b', 'coast_a'],
  stacks: ['coast_c'],
};

/** Granite cut open by a road in a hot dry country: loaves and whole corestones in two storeys, sheets that peel off. For `honeygranite`. */
export const HONEY_CUTS: CutModels = {
  model: 'models/rocks/honey_cuts.glb',
  relief: 'models/rocks/honey_relief.webp',
  mask: 'models/rocks/honey_mask.webp',
  modules: [
    { name: 'honey_a', width: 15, cell: [17.5, 0] },
    { name: 'honey_b', width: 17, cell: [0, 0] },
    { name: 'honey_c', width: 12, cell: [0, 11] },
    { name: 'honey_d', width: 14, cell: [12.5, 11] },
    { name: 'honey_e', width: 12.5, cell: [0, 22] },
    { name: 'honey_f', width: 13.5, cell: [13, 22] },
  ],
};

/** Limestone against the sky: towers, needles, a leaning plate, ranks of cat's-ear blades. Sizes: blender/environments/rocks/heroes/karst.py. */
export const KARST_HEROES: HeroModels = {
  model: 'models/rocks/karst_heroes.glb',
  relief: 'models/rocks/karst_heroes_relief.webp',
  paint: 'models/rocks/karst_heroes_paint.webp',
};

/** Honey granite: crowns for cut walls, stacks, balanced boulders, sea cliffs, platforms. Sizes: blender/environments/rocks/heroes/honey.py. */
export const HONEY_HEROES: HeroModels = {
  model: 'models/rocks/honey_heroes.glb',
  relief: 'models/rocks/honey_heroes_relief.webp',
  paint: 'models/rocks/honey_heroes_paint.webp',
};
