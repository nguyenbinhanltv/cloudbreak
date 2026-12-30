import type { Lane } from '../../world/plans/flora';
import type { Plant } from './flora';

/** Beds of undergrowth beside the road: one leading species and its companions. */
type Beds = Lane<Plant>['beds'];

/** The first two metres of open ground. */
export const FRONT: Beds = {
  grass: [
    { kind: 'grass_A', every: 0.5, o: [0.05, 1.5], size: [0.8, 1.3] }, { kind: 'grass_B', every: 0.5, o: [0, 1.7], size: [0.8, 1.4] },
    { kind: 'weed', every: 1.6, o: [0, 0.6], size: [0.8, 1.3] }, { kind: 'bush_B', every: 5, o: [0.7, 1.7], size: [0.5, 0.85] },
  ],
  reeds: [
    { kind: 'reed_A', every: 1.15, o: [0.7, 1.8], size: [0.75, 1.1] }, { kind: 'reed_B', every: 0.8, o: [0.35, 1.7], size: [0.7, 1.05] },
    { kind: 'grass_A', every: 0.9, o: [0, 1.2], size: [0.8, 1.3] },
  ],
  ferns: [
    { kind: 'fern_bush', every: 0.75, o: [0.1, 1.6], size: [0.7, 1.25] }, { kind: 'grass_B', every: 1.1, o: [0, 0.6], size: [0.8, 1.3] },
    { kind: 'ray', every: 4.5, o: [0.8, 1.7], size: [0.7, 1] },
  ],
  ray: [
    { kind: 'ray', every: 1.15, o: [0.45, 1.8], size: [0.75, 1.2] }, { kind: 'fern_bush', every: 1.5, o: [0.1, 1.2], size: [0.6, 1] },
  ],
  rieng: [
    { kind: 'rieng', every: 0.95, o: [0.4, 1.8], size: [0.75, 1.15] }, { kind: 'fern_bush', every: 1.6, o: [0.1, 1], size: [0.6, 1] },
  ],
  bush: [
    { kind: 'bush_A', every: 2.1, o: [0.9, 1.8], size: [0.65, 1.05] }, { kind: 'bush_B', every: 1.8, o: [0.4, 1.5], size: [0.6, 1] },
    { kind: 'fern_bush', every: 2, o: [0.1, 1], size: [0.6, 1] }, { kind: 'grass_A', every: 1.8, o: [0, 0.8], size: [0.8, 1.2] },
  ],
  mua: [
    { kind: 'bush_B', every: 1.05, o: [0.35, 1.8], size: [0.55, 1.05] }, { kind: 'grass_A', every: 0.95, o: [0, 1.4], size: [0.8, 1.2] },
    { kind: 'grass_B', every: 1, o: [0, 0.7], size: [0.8, 1.3] },
  ],
  creeper: [
    { kind: 'muong', every: 1.35, o: [0.3, 1.8], size: [0.6, 1.1] }, { kind: 'grass_B', every: 0.9, o: [0, 1.5], size: [0.8, 1.4] },
    { kind: 'fern_bush', every: 3.4, o: [0.4, 1.6], size: [0.6, 1] },
  ],
  vines: [
    { kind: 'vine_domeA', every: 3.1, o: [1.1, 1.9], size: [0.48, 0.78] }, { kind: 'muong', every: 1.6, o: [0.2, 1.4], size: [0.6, 1] },
    { kind: 'fern_bush', every: 2.2, o: [0.1, 0.9], size: [0.6, 1] },
  ],
  banana: [
    { kind: 'banana_B', every: 3.6, o: [1.1, 1.9], size: [0.62, 0.95] }, { kind: 'ray', every: 2.2, o: [0.5, 1.6], size: [0.7, 1.05] },
    { kind: 'fern_bush', every: 1.3, o: [0.1, 1.2], size: [0.6, 1.1] },
  ],
};

/** Behind them, up to about six metres. */
export const BACK: Beds = {
  domes: [
    { kind: 'vine_domeA', every: 3.6, o: [2.4, 5.4], size: [0.8, 1.25] }, { kind: 'vine_domeB', every: 5.6, o: [3.2, 6.2], size: [0.7, 1.1] },
    { kind: 'rieng', every: 5, o: [1.9, 3], size: [0.8, 1.1] },
  ],
  bananas: [
    { kind: 'banana_A', every: 5.4, o: [2.4, 5], size: [0.75, 1.1] }, { kind: 'banana_B', every: 5, o: [2, 5.6], size: [0.8, 1.1] },
    { kind: 'ray', every: 1.9, o: [1.7, 4.4], size: [0.9, 1.35] }, { kind: 'fern_bush', every: 1.9, o: [1.7, 4], size: [0.9, 1.4] },
  ],
  treeferns: [
    { kind: 'fern_tree', every: 3, o: [2, 6], size: [0.6, 1.05] }, { kind: 'fern_bush', every: 1.2, o: [1.7, 5], size: [0.9, 1.5] },
    { kind: 'ray', every: 3, o: [1.8, 4.6], size: [0.9, 1.3] },
  ],
  shrubs: [
    { kind: 'bush_A', every: 1.7, o: [1.8, 5.6], size: [0.85, 1.45] }, { kind: 'bush_B', every: 2.1, o: [1.8, 4.4], size: [0.9, 1.4] },
    { kind: 'fern_bush', every: 2.4, o: [1.8, 5], size: [0.9, 1.4] },
  ],
  reedbed: [
    { kind: 'reed_A', every: 0.95, o: [1.8, 5.2], size: [0.85, 1.2] }, { kind: 'reed_B', every: 1.1, o: [1.8, 4.2], size: [0.9, 1.2] },
    { kind: 'bush_A', every: 7, o: [2.6, 5], size: [0.8, 1.2] },
  ],
  scrub: [
    { kind: 'bush_B', every: 1.7, o: [1.8, 5.4], size: [0.7, 1.2] }, { kind: 'reed_B', every: 1.9, o: [1.8, 5], size: [0.7, 1] },
    { kind: 'muong', every: 2.4, o: [1.8, 5], size: [0.8, 1.3] }, { kind: 'grass_A', every: 1.5, o: [1.8, 5], size: [1, 1.5] },
  ],
  young: [
    { kind: 'tree_non2', every: 4.4, o: [2.4, 6], size: [0.6, 1] }, { kind: 'tree_non', every: 5.5, o: [2.6, 6.4], size: [0.65, 1] },
    { kind: 'bush_A', every: 2.6, o: [1.8, 5], size: [0.8, 1.3] }, { kind: 'fern_bush', every: 2, o: [1.8, 5], size: [0.9, 1.4] },
  ],
};
