import type { PaintCard } from '../core/types';
/** What the heaps of snow can hide, and the keepsake for whoever meets the saola. `tet`: how many times more often in the week of Tết. Names and pictures are in src/i18n/ and src/ui/findIcons.ts. */
export const FINDS = [
  { id: 'li-xi', rare: false, tet: 6 },
  { id: 'banh-chung', rare: false, tet: 3 },
  { id: 'canh-dao', rare: false, tet: 3 },
  { id: 'mut-gung', rare: false },
  { id: 'hat-de', rare: false },
  { id: 'tao-meo', rare: false },
  { id: 'khan-len', rare: false },
  { id: 'den-bao', rare: false },
  { id: 'luc-lac', rare: false },
  { id: 'khen', rare: true },
  { id: 'vong-bac', rare: true },
  { id: 'la-ban', rare: true },
] as const satisfies readonly { id: string; rare: boolean; tet?: number }[];

/** One of these lies in today's snow, in the first treasure of a run. In the order of the days, over and over. Sources: docs/OQUYHO_REFERENCE.md. */
export const DAY_FINDS = [
  'pao', 'banh-giay', 'chiec-o', 'com-lam', 'do-quyen', 'tu-lu', 'ca-hoi', 'khan-pieu', 'thao-qua', 'dan-moi', 'che-shan', 'gui', 'mac-khen', 'cau-doi',
] as const;
export type DayFindId = (typeof DAY_FINDS)[number];

/** Days until the snow holds it, 0 for today; null for what can lie there every day. `day` as in `dayOf`. */
export function daysUntil(id: string, day: string): number | null {
  const place = (DAY_FINDS as readonly string[]).indexOf(id);
  const { length } = DAY_FINDS;
  return place < 0 ? null : (((place - Math.round(Date.parse(day) / 864e5)) % length) + length) % length;
}
export const findOfDay = (day: string): DayFindId => DAY_FINDS.find((id) => daysUntil(id, day) === 0)!;

export type FindId = (typeof FINDS)[number]['id'] | DayFindId;
/** The page of the saola in the album. */
export const SAOLA_PAGE = 'sao-la';
export type AlbumId = FindId | typeof SAOLA_PAGE;
export const ALBUM: readonly AlbumId[] = [...FINDS.map((f) => f.id), SAOLA_PAGE, ...DAY_FINDS];

/** Some paints are earned by meeting the saola often enough. */
export const meetings = (finds: Readonly<Record<string, number>>): number => finds[SAOLA_PAGE] ?? 0;
export const paintOpen = ({ saola = 0 }: PaintCard, finds: Readonly<Record<string, number>>): boolean => meetings(finds) >= saola;
