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
  // Up the canyon in the afternoon, over the rim to the north-east.
  wind: { x: 1.1, z: -1.1 },
  loading: {
    terrain: { en: 'Cutting the canyon of the Nho Quế', vi: 'Khắc hẻm vực Nho Quế' },
    water: { en: 'Letting in the green river', vi: 'Thả dòng sông xanh' },
    rocks: { en: 'Sharpening the cat’s-ear rocks', vi: 'Mài đá tai mèo' },
    landmarks: { en: 'Stacking the stone fences', vi: 'Xếp hàng rào đá' },
    flora: { en: 'Sowing buckwheat between the stones', vi: 'Gieo tam giác mạch vào hốc đá' },
  },
};
export default world;
