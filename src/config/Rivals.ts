import type { VehicleCard } from '../core/types';
import type { LocalText } from '../i18n';

export interface Rival {
  /** Id of the personality in OpponentAI.ts, which makes the strength true on the road. */
  id: string;
  name: string;
  strength: LocalText;
  /** The figure of a car that suits this driver. */
  suits: keyof VehicleCard['stats'];
  /** The paint of a team, unlike any that the player can choose. */
  paintHex: string;
}

/** The seven the player meets all season long. In other races the same drivers come in changing company and colours. */
export const RIVALS: readonly Rival[] = [
  { id: 'bao-phong', name: 'Bảo Phong', strength: { en: 'Overtaking', vi: 'Vượt xe' }, suits: 'acceleration', paintHex: '#3C434D' },
  { id: 'dieu-linh', name: 'Diệu Linh', strength: { en: 'Corner speed', vi: 'Tốc độ trong cua' }, suits: 'handling', paintHex: '#19A7A3' },
  { id: 'khac-truong', name: 'Khắc Trường', strength: { en: 'Hard to pass', vi: 'Rất khó vượt' }, suits: 'handling', paintHex: '#7A7440' },
  { id: 'hai-dang', name: 'Hải Đăng', strength: { en: 'Long straights', vi: 'Đường thẳng' }, suits: 'speed', paintHex: '#3F8FE0' },
  { id: 'tuong-van', name: 'Tường Vân', strength: { en: 'Drifting', vi: 'Drift' }, suits: 'boost', paintHex: '#E88FB0' },
  { id: 'gia-kiet', name: 'Gia Kiệt', strength: { en: 'Late braking', vi: 'Phanh muộn' }, suits: 'acceleration', paintHex: '#9CCB2F' },
  { id: 'minh-sa', name: 'Minh Sa', strength: { en: 'Boost timing', vi: 'Tăng đà đúng lúc' }, suits: 'boost', paintHex: '#D8B68C' },
];
