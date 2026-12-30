/**
 * What can be heard beside the road. Everything runs from 0 to 1, where 1 is the loudest such place there is; most
 * stretches live between 0.2 and 0.7, and two or three things at a time are enough.
 */
export interface Ambience {
  /** Surf below. Fades by itself with the height above the water (y = 0) and under trees. Default 0. */
  sea?: number;
  /** Wet forest: birds, a few cicadas, drops from the leaves. Follows the canopy of the zone by itself. Default 1. */
  forest?: number;
  /** The dense shrill of cicadas in dry scrub at noon. */
  cicadas?: number;
  /** Crickets in rice fields and meadows. */
  crickets?: number;
  /** Wind in the crowns of pines: a long soft rush that comes and goes. */
  pines?: number;
  /** Wind over a bare ridge or round towers of rock: hollow, gusty, now and then a whistle. */
  wind?: number;
  /** A river deep in the valley: an even, dull roar without direction. Water near the road is a point, see below. */
  river?: number;
  /** How strongly rock and walls beside the road throw the engine back. 0 never, 1 (default) stone, up to 1.4 for a gorge. */
  echo?: number;
}

/** Something that is heard from where it stands, louder and clearer the nearer the car comes. */
export interface SoundPoint {
  kind:
    /** Falling water. What the `streams` plan of the track builds is heard by itself and need not be listed. */
    | 'waterfall'
    /** Bells of grazing buffaloes and cows. */
    | 'herd'
    /** A cock, a dog, somebody hammering. Nothing modern, nobody talks. */
    | 'village'
    /** A wooden boat under way: one slow cylinder, thud after thud. */
    | 'boat'
    /** Water under pressure in a steel pipe: a low, hollow hum. */
    | 'pipe';
  /** Place on the road: station, metres to the right of the middle (negative left), metres above the road. */
  s: number;
  d: number;
  up?: number;
  /** 0..1. For water, 0.1 is a rill beside the road, 0.4 a stream over rocks, 1 a tall fall. For the others the loudness. Default 0.5. */
  size?: number;
  /** Metres at which it is lost. Default 80 to 420 for water, growing with its size; 380 for the others. */
  reach?: number;
}

/** The sound of a place. An empty plan is a mountain road whose forest follows the canopy of the zones. */
export interface SoundPlan {
  /** Holds wherever a zone says nothing else. */
  everywhere?: Ambience;
  /** By zone id of the track, each value replacing that of `everywhere`. Neighbours blend over about 80 m. */
  zones?: Readonly<Record<string, Ambience>>;
  points?: readonly SoundPoint[];
}
