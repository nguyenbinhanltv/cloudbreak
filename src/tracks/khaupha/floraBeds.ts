import type { Lane } from '../../world/plans/flora';
import type { Plant } from './flora';

/** Beds of undergrowth beside the road: one leading kind and its companions. */
type Beds = Lane<Plant>['beds'];

/** The first two metres and a half of open ground. Behind the fences the rice begins where this strip ends. */
export const FRONT: Beds = {
  grass: [
    { kind: 'grass_B', every: 0.36, o: [0, 2.2], size: [0.8, 1.4] }, { kind: 'grass_A', every: 0.85, o: [0.1, 1.9], size: [0.7, 1.15] },
    { kind: 'weed', every: 1.9, o: [0, 0.6], size: [0.8, 1.3] },
  ],
  daisies: [
    { kind: 'cuc_dai', every: 0.7, o: [0.1, 1.8], size: [0.75, 1.25] }, { kind: 'grass_B', every: 0.5, o: [0, 2.1], size: [0.8, 1.3] },
    { kind: 'grass_A', every: 1.9, o: [0.4, 1.9], size: [0.7, 1.05] },
  ],
  plumes: [
    { kind: 'lau_bong', every: 0.95, o: [0.7, 1.9], size: [0.72, 1.12] }, { kind: 'grass_A', every: 1, o: [0, 1.3], size: [0.8, 1.2] },
    { kind: 'grass_B', every: 0.8, o: [0, 0.9], size: [0.8, 1.3] },
  ],
  ferns: [
    { kind: 'fern_bush', every: 0.95, o: [0.15, 1.8], size: [0.6, 1.1] }, { kind: 'grass_B', every: 1.2, o: [0, 0.7], size: [0.8, 1.2] },
    { kind: 'weed', every: 2.4, o: [0, 0.5], size: [0.8, 1.2] },
  ],
  shrubs: [
    { kind: 'bush_B', every: 1.7, o: [0.5, 1.8], size: [0.5, 0.95] }, { kind: 'grass_A', every: 0.9, o: [0, 1.4], size: [0.8, 1.2] },
    { kind: 'grass_B', every: 1, o: [0, 0.8], size: [0.8, 1.3] },
  ],
  /** Under the rim of the bowl and at the end of the vault: nothing rises above the parapet. */
  turf: [
    { kind: 'grass_B', every: 0.34, o: [0, 2.2], size: [0.7, 1.05] }, { kind: 'weed', every: 1.7, o: [0, 0.8], size: [0.8, 1.2] },
    { kind: 'cuc_dai', every: 3.4, o: [0.2, 1.8], size: [0.6, 0.85] },
  ],
};

/** Behind them, where there are no fields, up to about six metres. */
export const BACK: Beds = {
  meadow: [
    { kind: 'grass_A', every: 0.55, o: [2, 5.6], size: [0.8, 1.35] }, { kind: 'cuc_dai', every: 2.6, o: [2, 5], size: [0.8, 1.2] },
    { kind: 'bush_B', every: 8, o: [2.6, 5.5], size: [0.6, 1] },
  ],
  plumes: [
    { kind: 'lau_bong', every: 1.05, o: [2, 5.4], size: [0.85, 1.2] }, { kind: 'grass_A', every: 1.2, o: [2, 5], size: [0.8, 1.3] },
  ],
  shrubs: [
    { kind: 'bush_A', every: 2.7, o: [2.6, 5.8], size: [0.6, 1.05] }, { kind: 'bush_B', every: 1.9, o: [2, 5.4], size: [0.7, 1.15] },
    { kind: 'lau_bong', every: 5, o: [2.2, 5], size: [0.8, 1.1] }, { kind: 'fern_bush', every: 3.2, o: [2, 4.6], size: [0.7, 1.1] },
  ],
  ferns: [
    { kind: 'fern_bush', every: 1.5, o: [2, 6], size: [0.7, 1.25] }, { kind: 'bush_B', every: 6, o: [2.4, 5.8], size: [0.5, 0.85] },
  ],
};
