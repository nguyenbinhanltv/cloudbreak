/** What the snowman wears, one for every day of the week from Sunday on. Names are in src/i18n/, shapes in src/effects/snow/hats.ts. */
export const HATS = ['beanie', 'pot', 'cone', 'top-hat', 'party', 'non-la', 'helmet'] as const;
export type HatId = (typeof HATS)[number];

/** `day` as in `dayOf`. */
export const hatOfDay = (day: string): HatId => HATS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? HATS[0];

export const isHat = (id: unknown): id is HatId => (HATS as readonly unknown[]).includes(id);
