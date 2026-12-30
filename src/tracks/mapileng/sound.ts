import type { SoundPlan } from '../../world/plans/sound';

/**
 * Dry limestone: hardly a bird, the engine thrown back by the cuts, and wind where the road stands over the void. In the trench
 * before the reveal the echo is loudest; at s 1346 the rock ends, and with it the echo (walls below 1.2 m throw nothing back),
 * so that only the wind is left.
 */
export const sound: SoundPlan = {
  everywhere: { forest: 0.1, wind: 0.3, echo: 1 },
  zones: {
    'ban-da': { crickets: 0.25, wind: 0.15, echo: 0.5 },
    'doc-tai-meo': { wind: 0.3, echo: 1.2 },
    'song-mui-ngua': { wind: 0.8, river: 0.15, echo: 1.4 },
    'khe-lanh': { forest: 0.25, wind: 0.35, echo: 1 },
    'vach-treo': { wind: 0.7, river: 0.2, echo: 0.9 },
    'mieng-vuc': { wind: 0.7, river: 0.25, echo: 0.5 },
    'nuong-da': { crickets: 0.45, wind: 0.25, echo: 0.5 },
  },
  points: [
    { kind: 'village', s: 20, d: -40, up: 9, size: 0.5 },
    { kind: 'waterfall', s: 1920, d: 9, up: 1, size: 0.15 },
    { kind: 'herd', s: 3150, d: 60, up: 1, size: 0.4 },
    { kind: 'village', s: 3300, d: 45, up: 4, size: 0.4 },
  ],
};
