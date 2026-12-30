import type { Lane } from '../../world/plans/flora';
import type { Plant } from './flora';

/** Beds beside the road: one leading kind and its companions. Everything stays low, the rock and the depth are what one looks at. */
type Beds = Lane<Plant>['beds'];

/** The first metre and a half of open ground. */
export const FRONT: Beds = {
  /** Gravel and single tussocks. */
  bare: [{ kind: 'dry_grass', every: 2.1, o: [0, 1.3], size: [0.5, 0.95] }, { kind: 'wormwood', every: 7, o: [0.1, 1.2], size: [0.5, 0.8] }],
  straw: [{ kind: 'dry_grass', every: 0.62, o: [0, 1.3], size: [0.7, 1.25] }, { kind: 'wormwood', every: 3.4, o: [0, 1.1], size: [0.6, 1] }, { kind: 'grass_B', every: 2.4, o: [0, 0.6], size: [0.7, 1.1] }],
  mugwort: [{ kind: 'wormwood', every: 0.6, o: [0.05, 1.2], size: [0.7, 1.15] }, { kind: 'dry_grass', every: 0.95, o: [0, 1], size: [0.6, 1.1] }, { kind: 'weed', every: 2.2, o: [0, 0.5], size: [0.7, 1.1] }],
  thorn: [{ kind: 'crag_shrub', every: 2.1, o: [0.6, 1.6], size: [0.42, 0.8] }, { kind: 'dry_grass', every: 0.8, o: [0, 1.4], size: [0.65, 1.1] }],
  green: [{ kind: 'fern_bush', every: 0.95, o: [0.1, 1.4], size: [0.55, 0.95] }, { kind: 'grass_B', every: 0.7, o: [0, 1.2], size: [0.8, 1.3] }, { kind: 'bush_B', every: 3.4, o: [0.7, 1.7], size: [0.5, 0.8] }, { kind: 'weed', every: 1.6, o: [0, 0.6], size: [0.8, 1.2] }],
};

/** Behind them, up to six metres. */
export const BACK: Beds = {
  bare: [{ kind: 'grass_drift', every: 5.5, o: [1.6, 5], size: [0.55, 0.85] }, { kind: 'crag_shrub', every: 13, o: [1.8, 5], size: [0.5, 0.85] }],
  straw: [{ kind: 'grass_drift', every: 1.9, o: [1.6, 5.4], size: [0.7, 1.15] }, { kind: 'dry_grass', every: 0.9, o: [1.2, 4.5], size: [0.8, 1.35] }, { kind: 'wormwood', every: 3, o: [1.2, 4], size: [0.8, 1.15] }],
  silver: [{ kind: 'silver_grass', every: 1.5, o: [1.5, 5], size: [0.68, 1.05] }, { kind: 'grass_drift', every: 2.6, o: [1.4, 5.4], size: [0.7, 1.1] }, { kind: 'dry_grass', every: 1.3, o: [1.2, 3.5], size: [0.8, 1.3] }],
  thorn: [{ kind: 'crag_shrub', every: 1.8, o: [1.6, 5.2], size: [0.6, 1.15] }, { kind: 'grass_drift', every: 2.6, o: [1.5, 5.4], size: [0.65, 1.1] }],
  green: [{ kind: 'bush_A', every: 2.6, o: [1.6, 5], size: [0.55, 0.85] }, { kind: 'bush_B', every: 1.8, o: [1.4, 5], size: [0.6, 0.95] }, { kind: 'fern_bush', every: 1.1, o: [1.2, 4.5], size: [0.7, 1.1] }, { kind: 'reed_B', every: 3.2, o: [1.6, 5], size: [0.5, 0.72] }],
};
