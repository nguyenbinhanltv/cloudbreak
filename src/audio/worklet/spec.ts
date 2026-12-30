import { silentPlace } from '../dsp/places';

/**
 * Names and parameters of the audio processors, shared by both threads. All parameters are read once per block;
 * the synths smooth them inside. `run`: 1 plays, 0 rests (silent, almost free), below 0 ends the processor.
 */
export const SPEC = {
  'vn-engine': { rpm: 0, throttle: 0, blip: 0, cut: 0, gear: 0, speed: 0, boost: 0, doppler: 1, run: 1 },
  'vn-rival': { rpm: 0, throttle: 0, cut: 0, doppler: 1, air: 0, kind: 0, run: 1 },
  'vn-road': { speed: 0, wet: 0, rough: 0, contact: 1, slip0: 0, slip1: 0, slip2: 0, slip3: 0, scrape: 0, side: 0, boost: 0, run: 1 },
  'vn-ambience': { sea: 0, forest: 0, rain: 0, breeze: 0, train: 0, trainPan: 0, ...silentPlace(), run: 1 },
  'vn-master': { run: 1 },
} as const;

export type ProcessorName = keyof typeof SPEC;
export type ParamName<P extends ProcessorName> = keyof (typeof SPEC)[P] & string;
