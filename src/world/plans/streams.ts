import type { RGB } from './water';

/**
 * Flowing water above y = 0. Everything is found from lines on the map: the line finds the lowest ground beside it,
 * steep stretches turn into cascades, and where the ground drops away the water falls, however high the step is.
 * Where a line crosses the road the water disappears into a culvert.
 */
export interface StreamsPlan {
  streams: readonly StreamDef[];
  /** Texture set of the stones and the wet rock, public/textures/surfaces/<rock>_*.webp. Default 'granite'. */
  rock?: string;
  /** Multiplies the colour of that rock. Default 1. */
  rockTint?: RGB;
  /** Light the water of deep pools sends back, and what a metre of it takes away. Defaults: a clear mountain brook. */
  deep?: RGB;
  clear?: RGB;
}

/** x and z on the map, then the width of the water and its height, both optional. Metres. */
export type StreamPoint = readonly [x: number, z: number, width?: number, y?: number];

export interface StreamDef {
  /** 'brook' (default): stones, riffles, pools. 'channel': even and calm between low banks of earth, for irrigation. */
  kind?: 'brook' | 'channel';
  /**
   * Downstream, a point every 3 to 40 m. A height is only needed where the ground does not say it exactly enough:
   * two points close together with different heights make a clean step, as between two rice terraces.
   */
  course: readonly StreamPoint[];
  /** Width where a point has none. Default 3 for a brook, 0.6 for a channel. */
  width?: number;
  /** How far beside the line the water may look for lower ground. Default 4 for a brook, 0 for a channel. */
  seek?: number;
  /** Water carried, against what is usual for the width: 0.4 a trickle, 1 (default), 1.8 after rain. */
  flow?: number;
  /** For falls higher than 8 m along this line. */
  fall?: FallLook;
}

export interface FallLook {
  /** Width at the foot against the width at the lip. Default 1.5. */
  spread?: number;
  /** Ledges that catch the water and split it. Default: one for every 11 m of height. */
  ledges?: number;
  /** Strength of the mist at the foot, 0..2. Default 1. */
  mist?: number;
}

/** Where flowing water can be heard. */
export interface StreamSound {
  x: number;
  y: number;
  z: number;
  /** 0..1: a brook over stones about 0.1, a fall of 5 m 0.35, one of 60 m 1. */
  strength: number;
  kind: 'brook' | 'fall';
}
