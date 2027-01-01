/** What makes one engine sound different from another. */
export interface EngineProfile {
  /** Exhaust side (0 left, 1 right) of every combustion, in firing order. */
  order: readonly (0 | 1)[];
  /** rev/min */
  idle: number;
  redline: number;
  /** Metres: valve to collector, collector to outlet, tailpipe. */
  header: number;
  pipe: number;
  tip: number;
  /** How bright the silencer lets the exhaust out, 1 = like the V8 of the SAO LA. */
  bright: number;
  /** How loud the second exhaust side is against the first: the more alike, the smoother. */
  farSide: number;
  /** 0..0.5 differences between cylinders: the growl between the main orders. */
  unevenness: number;
  /** Hz, resonances of the trumpets and the airbox. */
  intakeFormants: readonly [number, number, number];
  /** Relative levels. */
  intake: number;
  turbo: number;
  whine: number;
  crackle: number;
  level: number;
}

const even = (cylinders: number): (0 | 1)[] => Array.from({ length: cylinders }, (_, i) => (i % 2) as 0 | 1);

export const ENGINES = {
  /** Flat-plane V8 with two turbochargers: hard, bright, quick to rev. */
  v8: {
    order: even(8), idle: 1050, redline: 8700, header: 0.47, pipe: 1.45, tip: 0.49, bright: 1, farSide: 0.7, unevenness: 0.2,
    intakeFormants: [390, 940, 1850], intake: 0.5, turbo: 1, whine: 1, crackle: 1, level: 0.54,
  },
  /** Even-firing V10 without turbochargers: higher, more singing, more intake. */
  v10: {
    order: even(10), idle: 1000, redline: 9000, header: 0.42, pipe: 1.3, tip: 0.43, bright: 1, farSide: 0.7, unevenness: 0.17,
    intakeFormants: [450, 1080, 2150], intake: 0.8, turbo: 0, whine: 1.2, crackle: 0.9, level: 0.45,
  },
  /** BÁO GẤM. A small four that lives near its red line: rough, impatient, spitting on the overrun, one busy turbocharger. */
  four: {
    order: even(4), idle: 1250, redline: 12600, header: 0.16, pipe: 0.6, tip: 0.26, bright: 3.2, farSide: 0.62, unevenness: 0.5,
    intakeFormants: [640, 1500, 2700], intake: 1.05, turbo: 0.5, whine: 1.3, crackle: 1.2, level: 0.52,
  },
  /** TRĨ SAO. A V12 without turbochargers: twelve small pulses that melt into one high, silky note. */
  v12: {
    order: even(12), idle: 900, redline: 9200, header: 0.37, pipe: 1.22, tip: 0.36, bright: 1.25, farSide: 0.96, unevenness: 0.06,
    intakeFormants: [480, 1150, 2300], intake: 0.75, turbo: 0, whine: 0.6, crackle: 0.45, level: 0.46,
  },
  /** BÒ TÓT. A large V8 whose sides take turns unevenly: a limping rumble below, a hammer above. */
  bigV8: {
    order: [0, 1, 0, 0, 1, 0, 1, 1], idle: 760, redline: 6700, header: 0.64, pipe: 1.75, tip: 0.62, bright: 0.66, farSide: 0.7, unevenness: 0.2,
    intakeFormants: [290, 700, 1400], intake: 0.5, turbo: 0.65, whine: 0.7, crackle: 1.2, level: 0.58,
  },
  /** HỔ MANG CHÚA. A wide V6 with two large turbochargers: a hoarse throat, a long hiss on the way up, a cough when it lets go. */
  v6: {
    order: even(6), idle: 920, redline: 8300, header: 0.43, pipe: 1.5, tip: 0.52, bright: 0.84, farSide: 0.56, unevenness: 0.27,
    intakeFormants: [335, 810, 1620], intake: 0.5, turbo: 1.25, whine: 0.9, crackle: 1.35, level: 0.54,
  },
  /** CÁ BUỒM. A flat six without turbochargers: smooth, hollow, one clear voice all the way up. */
  flat6: {
    order: even(6), idle: 1000, redline: 9000, header: 0.4, pipe: 1.05, tip: 0.38, bright: 1.2, farSide: 0.9, unevenness: 0.09,
    intakeFormants: [420, 1020, 2060], intake: 0.95, turbo: 0, whine: 0.5, crackle: 0.55, level: 0.48,
  },
  /** TÊ TÊ. Five in a row with one turbocharger: an odd count that never quite settles, a warble under every gear. */
  five: {
    order: [0, 1, 0, 1, 0], idle: 880, redline: 7700, header: 0.52, pipe: 1.25, tip: 0.44, bright: 1.05, farSide: 0.8, unevenness: 0.33,
    intakeFormants: [360, 880, 1760], intake: 0.6, turbo: 0.85, whine: 0.8, crackle: 1.1, level: 0.54,
  },
} satisfies Record<string, EngineProfile>;

export type EngineKind = keyof typeof ENGINES;

const RIVAL_LEVELS: Record<EngineKind, number> = { v8: 0.54, v10: 0.45, four: 0.5, v12: 0.5, bigV8: 0.58, v6: 0.53, flat6: 0.49, five: 0.53 };

/** The order in which the parameter `kind` of a rival's voice counts the engines. */
export const ENGINE_KINDS = Object.keys(ENGINES) as readonly EngineKind[];

/** Rivals: only the exhaust fields matter, and the simpler model behind them wants levels of its own. */
export const RIVAL_ENGINES: readonly EngineProfile[] = ENGINE_KINDS.map((kind) => ({ ...ENGINES[kind], level: RIVAL_LEVELS[kind] }));
