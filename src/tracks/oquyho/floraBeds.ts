import type { Lane } from '../../world/plans/flora';
import type { Plant } from './flora';

/** Beds of undergrowth beside the road: one leading species and its companions. */
type Beds = Lane<Plant>['beds'];

/** The first two metres of open ground. */
export const FRONT: Beds = {
  /** The dripping forest floor right behind the parapet or on the coping of the wall. */
  ferns: [
    { kind: 'fern_bush', every: 0.8, o: [0.15, 1.7], size: [0.6, 1.15] }, { kind: 'moss_cushion', every: 1.1, o: [0, 1.2], size: [0.7, 1.5] },
    { kind: 'fern_wall', every: 1.5, o: [0, 0.7], size: [0.7, 1.2] }, { kind: 'grass_B', every: 1.8, o: [0, 0.8], size: [0.7, 1.1] },
  ],
  moss: [
    { kind: 'moss_cushion', every: 0.55, o: [0, 1.7], size: [0.8, 2.1] }, { kind: 'fern_wall', every: 1, o: [0, 1.4], size: [0.6, 1.2] },
    { kind: 'weed', every: 1.6, o: [0, 0.6], size: [0.8, 1.2] }, { kind: 'fern_bush', every: 2.8, o: [0.6, 1.8], size: [0.6, 1] },
  ],
  bamboo: [
    { kind: 'truc_clump', every: 2.6, o: [1, 1.9], size: [0.5, 0.85] }, { kind: 'fern_bush', every: 1.5, o: [0.1, 1.3], size: [0.6, 1] },
    { kind: 'grass_A', every: 1.5, o: [0, 0.8], size: [0.7, 1.1] },
  ],
  taro: [
    { kind: 'ray', every: 1.2, o: [0.4, 1.8], size: [0.7, 1.15] }, { kind: 'fern_bush', every: 1.2, o: [0.1, 1.4], size: [0.6, 1.1] },
    { kind: 'moss_cushion', every: 1.3, o: [0, 1.2], size: [0.8, 1.6] },
  ],
  bush: [
    { kind: 'bush_A', every: 2.2, o: [0.9, 1.8], size: [0.55, 0.95] }, { kind: 'bush_B', every: 1.8, o: [0.4, 1.5], size: [0.55, 0.95] },
    { kind: 'fern_bush', every: 1.8, o: [0.1, 1.2], size: [0.6, 1] },
  ],
  grass: [
    { kind: 'grass_A', every: 0.6, o: [0.05, 1.6], size: [0.7, 1.15] }, { kind: 'grass_B', every: 0.6, o: [0, 1.7], size: [0.8, 1.3] },
    { kind: 'weed', every: 1.6, o: [0, 0.6], size: [0.8, 1.2] }, { kind: 'bush_B', every: 6, o: [0.7, 1.7], size: [0.5, 0.8] },
  ],
  /** The sunny side after the ridge: straw and sedge with a fern in the shade. */
  dry: [
    { kind: 'sedge', every: 0.5, o: [0, 1.7], size: [0.7, 1.25] }, { kind: 'reed_B', every: 1.3, o: [0.5, 1.8], size: [0.5, 0.8] },
    { kind: 'grass_A', every: 1.1, o: [0, 1.4], size: [0.7, 1.1] }, { kind: 'bush_B', every: 5, o: [0.8, 1.7], size: [0.5, 0.85] },
  ],
  reeds: [
    { kind: 'reed_A', every: 1.2, o: [0.8, 1.9], size: [0.65, 0.95] }, { kind: 'reed_B', every: 0.9, o: [0.35, 1.7], size: [0.6, 0.95] },
    { kind: 'grass_A', every: 1, o: [0, 1.2], size: [0.7, 1.1] },
  ],
  bare: [{ kind: 'moss_cushion', every: 2.2, o: [0, 1.5], size: [0.6, 1.3] }, { kind: 'weed', every: 2.2, o: [0, 1.2], size: [0.7, 1.1] }],
};

/** Behind them, up to about six metres. */
export const BACK: Beds = {
  treeferns: [
    { kind: 'fern_tree', every: 3.2, o: [2, 6], size: [0.6, 1.1] }, { kind: 'fern_bush', every: 1.1, o: [1.7, 5], size: [0.8, 1.4] },
    { kind: 'moss_cushion', every: 1.4, o: [1.6, 4.5], size: [1, 2.4] },
  ],
  ferns: [
    { kind: 'fern_bush', every: 0.85, o: [1.7, 5.4], size: [0.8, 1.45] }, { kind: 'moss_cushion', every: 1, o: [1.6, 5], size: [1, 2.6] },
    { kind: 'bush_A', every: 5, o: [2.4, 5.4], size: [0.7, 1.2] },
  ],
  bamboo: [
    { kind: 'truc_clump', every: 1.9, o: [2, 5.6], size: [0.8, 1.2] }, { kind: 'fern_bush', every: 2, o: [1.7, 4.6], size: [0.8, 1.3] },
  ],
  shrubs: [
    { kind: 'bush_A', every: 2, o: [1.8, 5.6], size: [0.75, 1.3] }, { kind: 'do_quyen_tree', every: 13, o: [2.6, 5.8], size: [0.5, 0.85] },
    { kind: 'fern_bush', every: 1.8, o: [1.8, 5], size: [0.8, 1.4] }, { kind: 'bush_B', every: 2.6, o: [1.8, 4.4], size: [0.8, 1.3] },
  ],
  young: [
    { kind: 'tree_non2', every: 4.6, o: [2.4, 6], size: [0.6, 1] }, { kind: 'do_quyen_tree', every: 12, o: [2.6, 6], size: [0.55, 0.9] },
    { kind: 'fern_bush', every: 1.4, o: [1.8, 5], size: [0.8, 1.4] }, { kind: 'moss_cushion', every: 1.6, o: [1.6, 5], size: [1, 2.2] },
  ],
  scrub: [
    { kind: 'bush_B', every: 1.8, o: [1.8, 5.4], size: [0.65, 1.15] }, { kind: 'reed_B', every: 2, o: [1.8, 5], size: [0.6, 0.9] },
    { kind: 'sedge', every: 0.8, o: [1.7, 5.4], size: [0.9, 1.5] }, { kind: 'bush_A', every: 5, o: [2.2, 5.4], size: [0.6, 1] },
  ],
  reedbed: [
    { kind: 'reed_A', every: 1, o: [1.8, 5.2], size: [0.75, 1.1] }, { kind: 'reed_B', every: 1.3, o: [1.8, 4.2], size: [0.7, 1.05] },
    { kind: 'bush_A', every: 7, o: [2.6, 5], size: [0.7, 1.1] },
  ],
  meadow: [
    { kind: 'sedge', every: 0.5, o: [1.6, 6], size: [0.9, 1.5] }, { kind: 'grass_A', every: 1.6, o: [1.6, 5.4], size: [0.8, 1.3] },
    { kind: 'reed_B', every: 4, o: [2, 5.4], size: [0.5, 0.8] },
  ],
};
