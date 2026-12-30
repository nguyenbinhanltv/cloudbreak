import type { SoundPlan } from '../../world/plans/sound';

/**
 * Wind in the crowns of the pines above, which stops at the first hairpin: from there on the wind of the open slope. The deep
 * ravine throws the engine back; further down cicadas and dry leaves, at the end the water of the power station and the hamlet.
 * Every time the road meets the two pipes they hum.
 */
export const sound: SoundPlan = {
  everywhere: { forest: 0.05, wind: 0.3, echo: 0.8 },
  zones: {
    'eo-gio': { forest: 0.12, pines: 0.9, wind: 0.3, echo: 0.6 },
    'thong-gia': { forest: 0.18, pines: 0.7, wind: 0.1, echo: 0.8 },
    bellevue: { pines: 0.12, wind: 0.75, echo: 0.45 },
    'khe-rang-cua': { forest: 0.12, wind: 0.45, river: 0.12, echo: 1.25 },
    'doc-ong': { cicadas: 0.25, wind: 0.4, river: 0.1, echo: 1 },
    'cua-chong-cua': { cicadas: 0.85, wind: 0.25, echo: 0.9 },
    'song-pha': { cicadas: 0.3, crickets: 0.35, wind: 0.2, river: 0.3, echo: 0.5 },
  },
  points: [
    // The thread of water in the ravine of the old piers, heard from the hairpin above it.
    { kind: 'waterfall', s: 310, d: -22, up: -20, size: 0.16 },
    { kind: 'waterfall', s: 1575, d: -70, up: -22, size: 0.25 },
    { kind: 'waterfall', s: 3440, d: 6, up: -3, size: 0.12 },
    // Where the water of the pipes leaves the machine hall.
    { kind: 'waterfall', s: 3060, d: 190, up: -20, size: 0.6 },
    // The water inside the two white pipes, wherever they pass under or over the road.
    ...[495, 1417, 1739, 2064, 2406, 3210].map((s) => ({ kind: 'pipe', s, d: 0, up: 1, size: 0.8, reach: 130 }) as const),
    { kind: 'village', s: 3500, d: 28, up: 0, size: 0.45 },
    { kind: 'village', s: 3680, d: 40, up: 0, size: 0.6 },
    { kind: 'herd', s: 3380, d: 110, up: -8, size: 0.3 },
  ],
};
