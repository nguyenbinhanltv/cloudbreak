import type { SoundPlan } from '../../world/plans/sound';

/**
 * Drops in a mossy forest, then nothing but wind: the change at the notch is half of the reveal. The falls and rills are heard
 * by themselves (they come with the streams), so only the hamlet is a point here.
 */
export const sound: SoundPlan = {
  everywhere: { forest: 0.4, wind: 0.1, echo: 1 },
  zones: {
    'rung-mu-suong': { forest: 0.75, wind: 0, echo: 1 },
    'cua-reu': { forest: 0.8, wind: 0.05, echo: 1 },
    // Rock on both sides of the notch throws the engine back; behind it there is no wall any more.
    'cong-troi': { forest: 0, wind: 0.6, echo: 1.3 },
    'song-may': { forest: 0, wind: 0.75, echo: 0.1 },
    'thac-bac': { forest: 0.2, wind: 0.12, echo: 1 },
    'vach-nang': { forest: 0.3, wind: 0.2, echo: 1.1 },
    'ben-may': { forest: 0.4, wind: 0.15, echo: 0.8 },
  },
  points: [{ kind: 'village', s: 4060, d: 42, up: 14, size: 0.45 }],
};
