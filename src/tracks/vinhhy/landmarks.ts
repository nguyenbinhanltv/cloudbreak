import { COUNTRY } from '../../world/landmarks/surfaces';
import type { LandmarkPlan } from '../../world/plans/landmarks';
import { placeBay } from './bay';
import { placeHarbour } from './harbour';
import { builtGround } from './layout';
import { placePoles, poleGround } from './poles';
import { roadside } from './roadside';
import { placeShore } from './shore';
import { placeStops, stopsClear } from './stops';
import { Terns } from './terns';
import { placeVillage } from './village';

/** The fishing village with its harbour, what floats in the bay before it, the white cove, the shrine and one power line. */
export const landmarks: LandmarkPlan = {
  models: ['furniture', 'gantry', 'signs', 'poles', 'farm', 'street', 'vinhhy/shore', 'vinhhy/quay', 'vinhhy/houses', 'vinhhy/boats', 'vinhhy/bay'],
  surfaces: [COUNTRY],
  prints: 'vinhhy',
  standIns: {
    shop: [[4.7, 4.2, 11], 'render', [0.9, 0.82, 0.68]],
    tube: [[4.6, 7, 12], 'render', [0.62, 0.78, 0.84]],
    porch: [[5.4, 4, 11], 'render', [0.86, 0.66, 0.5]],
    cafe: [[5.8, 4.2, 11], 'render', [0.86, 0.8, 0.66]],
    back: [[5.2, 4.4, 9], 'render', [0.84, 0.82, 0.76]],
    fisher: [[3, 2.4, 10], 'paint', [0.12, 0.34, 0.6], -0.5],
    tour: [[3, 2.6, 11], 'paint', [0.86, 0.86, 0.82], -0.4],
    coracle: [[2, 0.6, 2], 'weave', [0.3, 0.24, 0.18]],
    cage: [[12.6, 0.3, 8.4], 'wood', [0.6, 0.5, 0.38]],
    hut: [[4, 3, 4], 'wood', [0.4, 0.44, 0.44]],
    pole: [[0.24, 8.5, 0.24], 'concrete', [0.9, 0.87, 0.8]],
  },
  roadside,
  get keepClear() {
    return [...builtGround(), ...poleGround(), ...stopsClear];
  },
  build(kit) {
    placeVillage(kit, placePoles(kit));
    placeHarbour(kit);
    placeShore(kit);
    placeStops(kit);
    placeBay(kit);
    new Terns(kit);
  },
};
