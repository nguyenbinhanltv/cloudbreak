import { COUNTRY } from '../../world/landmarks/surfaces';
import type { LandmarkPlan } from '../../world/plans/landmarks';
import { keepClear, SMOKE } from './layout';
import { Smoke } from './smoke';
import { FarPipes } from './farpipes';
import { placeHalts } from './halts';
import { buildOverhead, buildPenstocks } from './penstocks';
import { roadside } from './roadside';
import { buildRoadWalls } from './roadwalls';
import { placeSites } from './sites';
import { PIPEWORK } from './surfaces';
import { placeTown } from './town';

/**
 * What people built at Ngoạn Mục: two white pipes straight down the mountain, which the road meets six times, with the valve
 * house above and the power station below; the walls that carry the hairpins; the piers of the old rack railway; a spirit house and
 * stalls with a view; the first houses of the plain.
 */
export const landmarks: LandmarkPlan = {
  models: ['furniture', 'gantry', 'signs', 'poles', 'street', 'farm', 'ngoanmuc/pipes', 'ngoanmuc/station', 'ngoanmuc/railway', 'ngoanmuc/town'],
  surfaces: [COUNTRY, PIPEWORK],
  prints: 'ngoanmuc',
  roadside,
  keepClear,
  build(kit) {
    buildPenstocks(kit);
    buildOverhead(kit);
    new FarPipes(kit);
    buildRoadWalls(kit);
    placeHalts(kit);
    placeSites(kit);
    placeTown(kit);
    // A farmer burns stubble far out on the plain; the evening wind leans the column towards the mountain. One kitchen in the hamlet.
    new Smoke(kit, SMOKE.map(({ at: [x, z], lift, ...plume }) => ({ x, y: kit.site.land(x, z, 8) + lift, z, ...plume })));
  },
};
