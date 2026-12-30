import type { LandmarkPlan } from '../../world/plans/landmarks';
import type { LampSpec } from '../../world/landmarks/lamps';
import { RED, SODIUM, TUBE, WARM } from '../../world/landmarks/lamps';
import { placeBoats } from './boats';
import { placeFort } from './fort';
import { Railway } from './railway';
import { roadside } from './roadside';
import { placeCity, placeLighthouse, placeVillage } from './shore';

const LAMPS: Record<string, readonly LampSpec[]> = {
  bridge_span: [[-7.5, 8, 3.6, SODIUM, 1.5], [7.5, 8, -3.6, SODIUM, 1.5]],
  gate: [[0, 3.4, 0.6, WARM, 1.5]],
  pavilion: [[0, 2.5, 0, WARM, 1.2]],
  church: [[0, 4.2, 1.6, WARM, 1.5], [0, 23, 0.6, TUBE, 1]],
  pagoda: [[-2.2, 3.4, 5.6, RED, 1], [2.2, 3.4, 5.6, RED, 1]],
  mast: [[0, 55.5, 0, RED, 2, 1]],
  eatery: [[-6, 3, 2.6, WARM, 1], [-1, 3, 2.6, WARM, 1], [4, 3, 2.6, TUBE, 1]],
  stilt: [[0, 3, 2, WARM, 0.9]],
  lighthouse: [[0, 14.8, 0, WARM, 7, 2]],
};
const HOUSES = [...'abcdefghij'].map((k) => `house_${k}`);

/** The gate on the saddle, the railway with its train, Lang Co with its bridge, Da Nang in the haze, and the boats. */
export const landmarks: LandmarkPlan = {
  models: ['furniture', 'gantry', 'gate', 'viaduct', 'train', 'village', 'boats'],
  lamps: { ...LAMPS, ...Object.fromEntries([...HOUSES, 'villa'].map((name) => [name, 'windows' as const])) },
  standIns: {
    gate: [[9.4, 7.2, 6.4], 'brick', [1, 1, 1]],
    bunker: [[5.4, 2.6, 5.4], 'concrete', [0.7, 0.7, 0.7]],
    bay: [[12, 1.6, 5], 'masonry', [1, 1, 1]],
    portal: [[9, 8, 2], 'masonry', [1, 1, 1]],
    loco: [[2.9, 3.6, 16.6], 'paint', [0.06, 0.16, 0.5]],
    coach: [[2.9, 3.4, 19.6], 'paint', [0.05, 0.1, 0.3]],
    church: [[5, 18, 24], 'render', [1, 0.95, 0.85]],
    bridge: [[10, 1.6, 30], 'concrete', [1, 1, 1]],
    lighthouse: [[4, 14, 4], 'render', [1.1, 1.1, 1.1]],
  },
  roadside,
  build(kit) {
    placeFort(kit);
    new Railway(kit);
    placeVillage(kit);
    placeLighthouse(kit);
    placeCity(kit);
    placeBoats(kit);
  },
};
