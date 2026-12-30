import type { TrackWorld } from '../world';

import { flora } from './flora';
import { landmarks } from './landmarks';
import { road } from './road';
import { rocks } from './rocks';
import { sound } from './sound';
import { terrain } from './terrain';
import { water } from './water';
import { weather } from './weather';

const world: TrackWorld = {
  terrain, weather, water, flora, rocks, road, landmarks, sound,
  // The breeze of the late morning comes in from the sea.
  wind: { x: -1.3, z: -1.1 },
  loading: {
    terrain: { en: 'Raising the Núi Chúa range', vi: 'Dựng dãy Núi Chúa' },
    rocks: { en: 'Stacking the honey rocks', vi: 'Xếp đá mật ong' },
    water: { en: 'Clearing the water of the bay', vi: 'Lọc trong nước vịnh' },
    landmarks: { en: 'Building Vĩnh Hy village', vi: 'Dựng làng chài Vĩnh Hy' },
    flora: { en: 'Planting cactus and thorn scrub', vi: 'Trồng xương rồng và cây bụi' },
  },
};
export default world;
