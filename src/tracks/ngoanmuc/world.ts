import type { TrackWorld } from '../world';
import { flora } from './flora';
import { landmarks } from './landmarks';
import { road } from './road';
import { rocks } from './rocks';
import { sound } from './sound';
import { streams } from './streams';
import { terrain } from './terrain';
import { water } from './water';
import { weather } from './weather';

const world: TrackWorld = {
  terrain, weather, water, streams, flora, rocks, road, landmarks, sound,
  // The warm air of the plain climbs the slope in the afternoon.
  wind: { x: 1.2, z: -0.9 },
  loading: {
    terrain: { en: 'Raising the edge of the plateau', vi: 'Dựng mép cao nguyên' },
    water: { en: 'Letting water into the fields', vi: 'Dẫn nước vào đồng' },
    landmarks: { en: 'Laying the two pipelines', vi: 'Đặt hai đường ống' },
    flora: { en: 'Planting the old pines', vi: 'Trồng rừng thông già' },
  },
};
export default world;
