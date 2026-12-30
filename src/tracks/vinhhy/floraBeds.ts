import type { Lane } from '../../world/plans/flora';
import type { Plant } from './flora';

/** What stands together beside the road. The leading kind of every bed comes first. */
export const FRONT = {
  /** Straw on the dusty shoulder, in tufts with bare grit between them. */
  straw: [{ kind: 'grass_straw', every: 0.62, o: [0, 0.9], size: [0.6, 1.2] }, { kind: 'grass_mat', every: 1, o: [0, 0.7], size: [0.7, 1.3] }],
  /** Hardly anything: what the wind and the goats have left. */
  grit: [{ kind: 'grass_mat', every: 1.7, o: [0, 0.8], size: [0.6, 1.1] }, { kind: 'grass_straw', every: 3.4, o: [0.1, 1], size: [0.5, 0.9] }],
  cushions: [{ kind: 'scrub_low', every: 1.5, o: [0.3, 1.3], size: [0.7, 1.4] }, { kind: 'grass_straw', every: 1, o: [0, 0.8], size: [0.6, 1.1] }],
  cactus: [{ kind: 'cactus_low', every: 2.3, o: [0.5, 1.4], size: [0.6, 1.15] }, { kind: 'grass_straw', every: 0.95, o: [0, 0.8], size: [0.6, 1.1] }, { kind: 'grass_mat', every: 1.8, o: [0, 0.6], size: [0.7, 1.1] }],
  /** Beside the brook and in the gardens, the only green ground of the place. */
  green: [{ kind: 'weed', every: 0.9, o: [0, 0.9], size: [0.8, 1.4] }, { kind: 'grass_B', every: 1, o: [0.1, 1], size: [0.8, 1.3] }, { kind: 'grass_straw', every: 2.2, o: [0, 0.8], size: [0.6, 1] }],
} satisfies Lane<Plant>['beds'];

export const BACK = {
  straw: [{ kind: 'grass_straw', every: 0.55, o: [1, 5], size: [0.75, 1.4] }, { kind: 'scrub_low', every: 3.4, o: [1.2, 4.8], size: [0.7, 1.3] }],
  thorn: [{ kind: 'scrub_thorn', every: 2.6, o: [2, 5], size: [0.55, 0.95] }, { kind: 'scrub_low', every: 1.9, o: [1, 4], size: [0.7, 1.4] }, { kind: 'grass_straw', every: 1.1, o: [1, 5], size: [0.7, 1.2] }],
  bare: [{ kind: 'scrub_bare', every: 3, o: [1.5, 5], size: [0.65, 1.1] }, { kind: 'grass_straw', every: 0.8, o: [0.9, 5], size: [0.7, 1.3] }, { kind: 'scrub_low', every: 4, o: [1, 4.5], size: [0.7, 1.2] }],
  cactus: [{ kind: 'cactus_pad', every: 3.4, o: [1.3, 4.6], size: [0.65, 1.15] }, { kind: 'cactus_low', every: 3.4, o: [1, 5], size: [0.7, 1.2] }, { kind: 'grass_straw', every: 1, o: [0.9, 5], size: [0.7, 1.2] }],
  /** The street and its yards. */
  none: [{ kind: 'grass_mat', every: 6, o: [1, 4], size: [0.6, 1] }],
  green: [{ kind: 'bush_B', every: 2.4, o: [1.2, 4.6], size: [0.6, 1] }, { kind: 'weed', every: 1.3, o: [1, 5], size: [0.8, 1.5] }, { kind: 'grass_B', every: 1.4, o: [1, 5], size: [0.8, 1.4] }],
} satisfies Lane<Plant>['beds'];
