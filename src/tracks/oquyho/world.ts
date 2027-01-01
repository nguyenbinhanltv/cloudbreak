import type { TrackWorld } from '../world';
import files from './files.json';
import { flora } from './flora';
import { landmarks } from './landmarks';
import { road } from './road';
import { rocks } from './rocks';
import { sound } from './sound';
import { streams } from './streams';
import { terrain } from './terrain';
import { weather } from './weather';

const world: TrackWorld = {
  terrain, weather, streams, flora, rocks, road, landmarks, sound, files,
  water: null,
  // The wind comes over the ridge from the west and carries the fog with it.
  wind: { x: 2.4, z: 1 },
  loading: {
    weather: { en: 'Filling the valleys with clouds', vi: 'Dâng biển mây' },
    terrain: { en: 'Raising the Hoàng Liên range', vi: 'Dựng dãy Hoàng Liên Sơn' },
    water: { en: 'Opening the Silver Falls', vi: 'Mở dòng Thác Bạc' },
    rocks: { en: 'Wetting the black rock', vi: 'Tưới ướt vách đá' },
    landmarks: { en: 'Lighting the reflectors in the fog', vi: 'Thắp cọc phản quang trong sương' },
    flora: { en: 'Growing the mossy forest', vi: 'Trồng rừng rêu' },
  },
};
export default world;
