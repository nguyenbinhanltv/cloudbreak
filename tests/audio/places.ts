/**
 * How the five other tracks may sound: first drafts to listen to and to measure against Hải Vân. A track with a
 * `src/tracks/<id>/sound.ts` of its own is played with that one, see dev/audio.html.
 */
import { KhauPha } from '../../src/tracks/KhauPha';
import { MaPiLeng } from '../../src/tracks/MaPiLeng';
import { NgoanMuc } from '../../src/tracks/NgoanMuc';
import { OQuyHo } from '../../src/tracks/OQuyHo';
import type { TrackDefinition } from '../../src/tracks/types';
import { VinhHy } from '../../src/tracks/VinhHy';
import type { SoundPlan, SoundPoint } from '../../src/world/plans/sound';

/** A point at a share of the way, so that these drafts survive a change of the road. */
const along = (track: TrackDefinition, share: number, kind: SoundPoint['kind'], d: number, up: number, size: number): SoundPoint => ({ kind, s: share * track.length, d, up, size });

export const PLACES: Record<string, { track: TrackDefinition; sound: SoundPlan }> = {
  mapileng: {
    track: MaPiLeng,
    sound: {
      everywhere: { forest: 0.25, wind: 0.7, river: 0.4, echo: 1.3 },
      points: [along(MaPiLeng, 0.3, 'herd', 60, 20, 0.6), along(MaPiLeng, 0.75, 'waterfall', -14, 4, 0.25)],
    },
  },
  khaupha: {
    track: KhauPha,
    sound: {
      everywhere: { forest: 0.35, crickets: 0.7, wind: 0.15 },
      points: [along(KhauPha, 0.2, 'village', 130, -20, 0.7), along(KhauPha, 0.45, 'herd', 50, -8, 0.8), along(KhauPha, 0.6, 'waterfall', -9, 0, 0.12)],
    },
  },
  oquyho: {
    track: OQuyHo,
    sound: {
      everywhere: { forest: 1, wind: 0.35 },
      points: [along(OQuyHo, 0.3, 'waterfall', -28, 12, 0.9), along(OQuyHo, 0.62, 'waterfall', -10, 1, 0.2)],
    },
  },
  vinhhy: {
    track: VinhHy,
    sound: { everywhere: { sea: 0.9, forest: 0.1, cicadas: 0.75, echo: 0.9 }, points: [along(VinhHy, 0.8, 'village', 160, -15, 0.5)] },
  },
  ngoanmuc: {
    track: NgoanMuc,
    sound: { everywhere: { forest: 0.35, pines: 0.8, cicadas: 0.12 }, points: [along(NgoanMuc, 0.5, 'waterfall', 24, -4, 0.45)] },
  },
};
