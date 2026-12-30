import { COUNTRY } from '../../world/landmarks/surfaces';
import type { LandmarkPlan } from '../../world/plans/landmarks';
import { TourBoats } from './boats';
import { keepClear } from './layout';
import { roadside } from './roadside';
import { placeSites } from './sites';
import { Smoke } from './smoke';
import { KARST_VILLAGE } from './surfaces';
import { placeVillages } from './village';

/**
 * What people built at Mã Pì Lèng, little and all of it of stone and earth: two villages of the H'Mông with their fences,
 * the memorial of the road, a lay-by, a stall with honey; far below the landing and its boats, across the canyon three hamlets.
 */
export const landmarks: LandmarkPlan = {
  models: ['furniture', 'gantry', 'signs', 'street', 'farm', 'mapileng/houses', 'mapileng/stone', 'mapileng/yard', 'mapileng/sites', 'mapileng/river', 'mapileng/poles'],
  surfaces: [COUNTRY, KARST_VILLAGE],
  prints: 'mapileng',
  roadside,
  keepClear,
  build(kit) {
    const plumes = [...placeVillages(kit), ...placeSites(kit)];
    new Smoke(kit, plumes);
    new TourBoats(kit);
  },
};
