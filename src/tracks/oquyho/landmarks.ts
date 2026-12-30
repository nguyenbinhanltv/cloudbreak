import type { Ground2, KeepClear } from '../../world/plans/flora';
import type { LandmarkPlan, RoadsideSet } from '../../world/plans/landmarks';
import { COUNTRY } from '../../world/landmarks/surfaces';
import { placeLights, placeSmoke } from './air';
import { Birds } from './birds';
import { FOOTBRIDGE, placeFalls } from './falls';
import { HOMES, PATHS, placeHamlet } from './hamlet';
import { roadside } from './roadside';
import { LOOKOUT, LOOKOUT_PATH, placeLookout, placeRanger, placeStalls, placeStele, RANGER, STALLS, STELE } from './summit';
import { HOANG_LIEN } from './surfaces';
import { NORTH, NORTH_UP, SOUTH } from './stairs';

/** A box of `KeepClear` whose front looks along a compass bearing. */
const box = (x: number, z: number, halfX: number, halfZ: number, bearing: number): KeepClear => ({ shape: 'box', x, z, halfX, halfZ, yaw: 180 - bearing });
const path = (points: readonly Ground2[], half: number): KeepClear => ({ shape: 'path', points, half });

const keepClear: readonly KeepClear[] = [
  box(RANGER.x, RANGER.z, 7.5, 6, RANGER.bearing),
  path([[RANGER.x - 4.6, RANGER.z + 1.5], [31.5, 63.4]], 1.4),
  { shape: 'verge', side: 'left', from: STALLS.s - STALLS.halfW - 2, to: STALLS.s + STALLS.halfW + 2, near: 0, far: 10.5 },
  { shape: 'verge', side: 'left', from: STELE.s - 6, to: STELE.s + 5, near: 0, far: 6.5 },
  { shape: 'disc', x: LOOKOUT.x, z: LOOKOUT.z, radius: 7.5 },
  path(LOOKOUT_PATH, 1.4),
  // The bridge with the places to stop at both sides, and the stairs up to the footbridge.
  { shape: 'verge', side: 'left', from: 2960, to: 2992, near: 0, far: 8.5 },
  { shape: 'verge', side: 'right', from: 2966, to: 2986, near: 0, far: 7 },
  path(NORTH, 1.5),
  path(NORTH_UP, 1.5),
  path(SOUTH, 1.5),
  { shape: 'span', points: FOOTBRIDGE, trees: 5, half: 4, y: 332.5 },
  // The slope below the road that slid away.
  { shape: 'verge', side: 'left', from: 3555, to: 3595, near: 0, far: 6 },
  ...HOMES.map(({ x, z, yard, bearing }) => box(x, z, yard[0] + 1, yard[1] + 1, bearing)),
  ...PATHS.map((line) => path(line, 1.2)),
  ...[690, 965, 2628, 3250, 3800].map((s): KeepClear => ({ shape: 'verge', side: 'left', from: s - 3.5, to: s + 3.5, near: 0, far: 7.5 })),
  ...[690, 2628, 3250].map((s): KeepClear => ({ shape: 'verge', side: 'right', from: s - 3.5, to: s + 3.5, near: 0, far: 7.5 })),
];

/** The furniture is needed again for the lights in the reflectors. */
let furniture: RoadsideSet | null = null;

/**
 * The pass road from the ranger house in the fog to the hamlet on the shore of the clouds: reflectors, three stalls, the
 * stele and the lookout behind the notch, the bridges of the Silver Falls, five houses of the Mông.
 */
export const landmarks: LandmarkPlan = {
  models: ['furniture', 'gantry', 'signs', 'farm', 'street', 'oquyho/pass', 'oquyho/stalls', 'oquyho/boards', 'oquyho/falls', 'oquyho/hamlet'],
  surfaces: [COUNTRY, HOANG_LIEN],
  prints: 'oquyho',
  standIns: {
    mong: [[10, 4.4, 6], 'plank', [0.7, 0.62, 0.54]],
    ranger: [[9, 4.2, 5.5], 'render', [1.1, 0.8, 0.45]],
    pavilion: [[4, 4, 4], 'wood', [0.4, 0.3, 0.22]],
    stele: [[2.4, 2.6, 0.6], 'dressed', [0.8, 0.8, 0.8]],
    footbridge: [[14, 1.2, 1.6], 'paint', [1, 1, 1]],
  },
  keepClear,
  roadside: (road) => (furniture = roadside(road)),
  build(kit) {
    placeRanger(kit);
    placeStalls(kit);
    placeStele(kit);
    placeLookout(kit);
    placeFalls(kit);
    const yards = placeHamlet(kit);
    placeLights(kit, furniture ?? roadside(kit.path));
    placeSmoke(kit, yards);
    new Birds(kit);
  },
};
