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
  // At sunrise the air moves gently from the sea to the hills.
  wind: { x: -1.1, z: 0.45 },
  legs: 'apart',
  loading: {
    terrain: { en: 'Raising the Bạch Mã range', vi: 'Dựng dãy Bạch Mã' },
    water: { en: 'Bringing in the tide', vi: 'Đón thủy triều' },
    landmarks: { en: 'Opening the Hải Vân gate', vi: 'Mở cổng Hải Vân Quan' },
    flora: { en: 'Growing the rainforest', vi: 'Trồng lại rừng già' },
  },
};
export default world;
