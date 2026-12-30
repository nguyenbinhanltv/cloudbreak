import type { LandmarkPlan } from '../../world/plans/landmarks';
import { COUNTRY } from '../../world/landmarks/surfaces';
import { buildBridges } from './bridges';
import { Egrets } from './egrets';
import { buildFields, FIELD_GROUND } from './fields';
import { Paragliders } from './paragliders';
import { roadside } from './roadside';
import { SunShafts } from './shafts';
import { HARVEST } from './surfaces';
import { buildVillages, VILLAGE_GROUND } from './villages';

/** Thái and Hmông villages, three bridges, what the harvest needs in the fields, and nine wings over the bowl. */
export const landmarks: LandmarkPlan = {
  models: ['furniture', 'gantry', 'signs', 'farm', 'street', 'khaupha/houses', 'khaupha/farm', 'khaupha/living', 'khaupha/wings'],
  surfaces: [COUNTRY, HARVEST],
  prints: 'khaupha',
  standIns: {
    thai: [[10, 6.5, 6.5], 'wood', [0.55, 0.42, 0.3]],
    mong: [[11, 4, 6], 'wood', [0.5, 0.44, 0.36]],
    field_hut: [[2.6, 3, 2.6], 'wood', [0.6, 0.5, 0.35]],
    buffalo: [[0.8, 1.3, 2.2], 'earth', [0.1, 0.1, 0.1]],
    glider_wing: [[11, 0.4, 2.9], 'paint', [0.8, 0.1, 0.05], 6.6],
    glider: [[0.6, 1.2, 1], 'cloth', [0.1, 0.1, 0.15]],
  },
  roadside,
  keepClear: [...VILLAGE_GROUND, ...FIELD_GROUND],
  build(kit) {
    kit.near.castSimply();
    buildBridges(kit);
    buildVillages(kit);
    buildFields(kit);
    new Paragliders(kit);
    new Egrets(kit);
    new SunShafts(kit);
  },
};
