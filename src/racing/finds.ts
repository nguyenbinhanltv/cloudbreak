/** What the heaps of snow can hide, and the keepsake for whoever meets the saola. Names and pictures are in src/i18n/ and src/ui/findIcons.ts. */
export const FINDS = [
  { id: 'li-xi', rare: false },
  { id: 'banh-chung', rare: false },
  { id: 'canh-dao', rare: false },
  { id: 'mut-gung', rare: false },
  { id: 'hat-de', rare: false },
  { id: 'tao-meo', rare: false },
  { id: 'khan-len', rare: false },
  { id: 'den-bao', rare: false },
  { id: 'luc-lac', rare: false },
  { id: 'khen', rare: true },
  { id: 'vong-bac', rare: true },
  { id: 'la-ban', rare: true },
] as const satisfies readonly { id: string; rare: boolean }[];

export type FindId = (typeof FINDS)[number]['id'];
/** The page of the saola in the album. */
export const SAOLA_PAGE = 'sao-la';
export type AlbumId = FindId | typeof SAOLA_PAGE;
export const ALBUM: readonly AlbumId[] = [...FINDS.map((f) => f.id), SAOLA_PAGE];
