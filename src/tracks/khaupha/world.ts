import type { TrackWorld } from '../world';
import { createCrops } from './cropPlan';
import { flora } from './flora';
import { landmarks } from './landmarks';
import { road } from './road';
import { rocks } from './rocks';
import { sound } from './sound';
import { streams } from './streams';
import { Terraces } from './terraces';
import { terrain } from './terrain';
import { water } from './water';
import { weather } from './weather';

const world: TrackWorld = {
  terrain, weather, water, streams, flora, rocks, road, landmarks, sound,
  extras: () => [new Terraces(), createCrops()],
  // The evening wind comes out of the west and combs the ripe fields.
  wind: { x: 1.95, z: -0.35 },
  loading: {
    terrain: { en: 'Shaping the bowl of Khau Phạ', vi: 'Dựng lòng chảo Khau Phạ' },
    water: { en: 'Letting water into the ditches', vi: 'Dẫn nước về mương' },
    rocks: { en: 'Laying stones in the brooks', vi: 'Xếp đá dưới lòng suối' },
    landmarks: { en: 'Raising the stilt houses', vi: 'Dựng nhà sàn bản Lìm' },
    flora: { en: 'Ripening the rice', vi: 'Chờ lúa chín vàng' },
  },
};
export default world;
