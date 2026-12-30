import type { Lane } from '../../world/plans/flora';
import type { Plant } from './flora';

/** What stands together beside the road. The leading kind of every bed comes first. */
export const FRONT = {
  /** Under the pines: drifts of needles, ferns that reach over the edge of the bank, tufts of pale grass where light falls. */
  needles: [{ kind: 'needles', every: 1.2, o: [0.2, 1.7], size: [0.7, 1.2] }, { kind: 'tussock', every: 1.5, o: [0, 0.7], size: [0.7, 1.2] }],
  bracken: [{ kind: 'bracken', every: 1, o: [0.4, 1.7], size: [0.75, 1.2] }, { kind: 'bracken_low', every: 1.1, o: [0, 0.9], size: [0.8, 1.25] }, { kind: 'needles', every: 2, o: [0.2, 1.4], size: [0.7, 1.1] }],
  /** Copper grass with seed heads, in long drifts. */
  copper: [{ kind: 'straw_tall', every: 0.62, o: [0.2, 1.5], size: [0.7, 1.15] }, { kind: 'straw', every: 0.7, o: [0, 0.7], size: [0.8, 1.3] }],
  straw: [{ kind: 'straw', every: 0.62, o: [0, 0.9], size: [0.8, 1.4] }, { kind: 'tussock', every: 0.8, o: [0, 0.5], size: [0.8, 1.4] }],
  /** Dust with hardly anything in it. */
  dust: [{ kind: 'tussock', every: 1.5, o: [0, 0.8], size: [0.7, 1.2] }, { kind: 'straw', every: 2.6, o: [0.1, 1], size: [0.6, 1] }],
  thorn: [{ kind: 'scrub_low', every: 1.5, o: [0.3, 1.4], size: [0.8, 1.5] }, { kind: 'straw', every: 0.9, o: [0, 0.8], size: [0.7, 1.2] }],
} satisfies Lane<Plant>['beds'];

export const BACK = {
  needles: [{ kind: 'needles', every: 0.9, o: [1.2, 5.5], size: [0.8, 1.35] }, { kind: 'bracken_low', every: 2, o: [1.2, 5], size: [0.8, 1.2] }],
  bracken: [{ kind: 'bracken', every: 0.85, o: [1.4, 5], size: [0.85, 1.35] }, { kind: 'needles', every: 2.2, o: [1.5, 5], size: [0.8, 1.3] }],
  copper: [{ kind: 'straw_tall', every: 0.5, o: [1.2, 5], size: [0.8, 1.3] }, { kind: 'heath', every: 6, o: [1.8, 4.5], size: [0.6, 1] }],
  straw: [{ kind: 'straw', every: 0.5, o: [1, 5], size: [0.8, 1.4] }, { kind: 'straw_tall', every: 1.6, o: [1.4, 5], size: [0.65, 1] }, { kind: 'scrub_low', every: 4, o: [1.2, 4.8], size: [0.7, 1.4] }],
  thorn: [{ kind: 'scrub_thorn', every: 2.8, o: [2, 5], size: [0.5, 0.9] }, { kind: 'scrub_low', every: 2, o: [1, 4], size: [0.8, 1.5] }, { kind: 'straw', every: 0.9, o: [1, 5], size: [0.8, 1.3] }],
  bare: [{ kind: 'scrub_bare', every: 2.8, o: [1.5, 5], size: [0.65, 1.15] }, { kind: 'straw', every: 0.7, o: [0.9, 5], size: [0.8, 1.3] }, { kind: 'litter_dry', every: 1.6, o: [0.8, 5], size: [0.8, 1.3] }],
} satisfies Lane<Plant>['beds'];
