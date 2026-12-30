import type { SoundPlan } from '../../world/plans/sound';

/**
 * A dry coast at ten in the morning: cicadas in the scrub, wind at the capes, small waves on sand. In the gap sea and wind are
 * cut off and only the engine comes back from both walls; behind its last block everything opens again.
 */
export const sound: SoundPlan = {
  everywhere: { forest: 0, sea: 0.5, wind: 0.2, echo: 0.4 },
  zones: {
    'mien-nang-gio': { cicadas: 0.55, sea: 0.35, wind: 0.3, echo: 0.3 },
    'mui-san-ho': { cicadas: 0.15, sea: 0.95, wind: 0.65, echo: 0.8 },
    'bai-cat-trang': { cicadas: 0.25, sea: 0.6, wind: 0.12, echo: 0.4 },
    'doc-xuong-rong': { cicadas: 0.85, sea: 0.25, wind: 0.35, echo: 0.6 },
    'hem-da': { cicadas: 0.12, sea: 0, wind: 0, echo: 1.35 },
    'vinh-lam-ngoc': { cicadas: 0.12, sea: 0.7, wind: 0.6, echo: 0.5 },
    'luon-quanh-vinh': { cicadas: 0.3, sea: 0.55, wind: 0.2, echo: 0.3 },
    'lang-chai': { cicadas: 0.1, sea: 0.4, wind: 0.1, echo: 0.5 },
  },
  points: [
    // The goats between the cactus, and those on the boulders over the bay.
    { kind: 'herd', s: 2010, d: 24, up: 6, size: 0.6 },
    { kind: 'herd', s: 3320, d: 26, up: 9, size: 0.4, reach: 220 },
    // The motor of a boat going out past the farms, and one that comes in below the wide bend.
    { kind: 'boat', s: 3000, d: -190, up: -40, size: 1, reach: 520 },
    { kind: 'boat', s: 3700, d: -120, up: -22, size: 0.75 },
    { kind: 'village', s: 4290, d: 34, up: 2, size: 0.55 },
    { kind: 'village', s: 4460, d: 30, up: 2, size: 0.6 },
    { kind: 'village', s: 4660, d: -22, up: -5, size: 0.5 },
  ],
};
