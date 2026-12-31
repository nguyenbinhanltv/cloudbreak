/** What a replay can be seen from. On its own, because the menu knows these before the code of a race is there. */
export const VIEWS = ['auto', 'road', 'chase', 'nose'] as const;
export type ReplayView = (typeof VIEWS)[number];
