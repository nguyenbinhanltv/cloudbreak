import type { SoundPlan } from '../../world/plans/sound';

/**
 * Crickets in the ripe rice, bamboo that rustles over the road, wind where the land falls away behind the saddle. The brooks
 * under the bridges and the fall at s 1975 come from streams.ts by themselves.
 */
export const sound: SoundPlan = {
  everywhere: { forest: 0.25, crickets: 0.4, echo: 0.5 },
  zones: {
    'huong-nep': { crickets: 0.5, forest: 0.25, echo: 0.3 },
    'bo-ruong': { crickets: 0.35, forest: 0.4, echo: 0.5 },
    'vom-tre': { crickets: 0.1, forest: 0.6, wind: 0.4, echo: 0.3 },
    'sung-troi': { crickets: 0.2, forest: 0.1, wind: 0.4, echo: 0.2 },
    'thang-vang': { crickets: 0.45, forest: 0.15, wind: 0.2, echo: 0.7 },
    'mam-xoi': { crickets: 0.4, forest: 0.2, echo: 0.5 },
    'ban-lim': { crickets: 0.5, forest: 0.2, echo: 0.3 },
    'bien-lua': { crickets: 0.7, forest: 0.1, wind: 0.25, echo: 0.1 },
  },
  points: [
    { kind: 'village', s: -40, d: 38, up: 3, size: 0.5 },
    { kind: 'village', s: 2800, d: -70, up: 12, size: 0.5 },
    { kind: 'herd', s: 3205, d: -36, size: 0.45 },
    { kind: 'herd', s: 3655, d: -32, size: 0.4 },
  ],
};
