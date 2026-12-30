import type { SurfaceName } from '../road/surfaces';

/** A linear colour, or a factor on one. */
export type Rgb = readonly [red: number, green: number, blue: number];

/** Asphalt, paint, barriers and walls of this road. Which barrier stands where is part of the TrackDefinition. */
export interface RoadLook {
  asphalt?: AsphaltLook;
  lines?: LineLook;
  /** What gathers along both edges of the asphalt. Default: a little grey-brown dirt. Null for a swept road. */
  edge?: EdgeLook | null;
  shoulder?: ShoulderLook;
  /** Reflective studs along the lines. Default true. */
  studs?: boolean;
  masonry?: MasonryLook;
  /**
   * Metres from the camera beyond which a coarse copy of the road is drawn, with about a quarter of the triangles.
   * Default 320; Infinity for the full road everywhere.
   */
  coarseFrom?: number;
  /** Average colour of hillside and plants, as wet asphalt mirrors them where they hide the sky. Default: forest green. */
  hillside?: Rgb;
}

export interface AsphaltLook {
  /**
   * Factor on the colour of the asphalt set, a middle grey (linear 0.14). Fresh asphalt about [0.55, 0.56, 0.6],
   * bleached by years of sun [1.6, 1.55, 1.45]. Default 1.
   */
  tint?: Rgb;
  /** Share of all 26 m sections with a repair, 0..1. Default 0.3. */
  patches?: number;
  /** Factor on the colour inside a repair. Default 0.74; on bleached asphalt fresh patches are darker, about 0.5. */
  patchTone?: number;
  /** 0 = whole, 0.5 = tired places and edges (default), 1 = cracked all over. */
  cracks?: number;
  /** Fine dust lying on the whole road, thinner where wheels sweep it away; amount 0..1. */
  dust?: { colour: Rgb; amount: number };
}

export interface LineLook {
  /** `auto` (default) = broken on open straights, solid in bends, double in tight ones. Null for a road without centre line. */
  centre?: { colour?: 'yellow' | 'white'; pattern?: 'auto' | 'broken' | 'solid' } | null;
  /** White lines along both edges. Default true. */
  edges?: boolean;
  /** 0 = freshly painted, 0.5 = worn in patches (default), 1 = traces only. */
  wear?: number;
  /** `from` of the bends that get the word CHẬM on the asphalt. Default: the tightest one of the track. */
  slow?: readonly number[];
}

export interface EdgeLook {
  colour: Rgb;
  /** Metres it reaches in from the edge. Default 1.5. */
  width?: number;
  /** 0..1 how much of the asphalt it hides. Default 0.65. */
  amount?: number;
  /** 0..1 share of it that only lies where trees close over the road. Default 0. */
  shade?: number;
  /** Surface set that shows the single pieces: needles, leaves, gravel, sand. `colour` then tints it (1 = as it is). */
  surface?: SurfaceName;
  /** 0..1 how much of it also lies along the centre line, where no wheel passes. Default 0. */
  crown?: number;
}

export interface ShoulderLook {
  /** Default concrete. Any ground set makes an unpaved shoulder. */
  surface?: SurfaceName;
  /** Factor on its colour. */
  tint?: Rgb;
  /** Lined channel at the foot of walls instead of a flat strip. Default true. */
  drain?: boolean;
  /** The strip follows the bank of the road and closes against the asphalt. Default true; false leaves it level, with a gap in bends. */
  flush?: boolean;
}

/** Walls and barriers. The numbers for moss and stains apply to all of them. */
export interface MasonryLook {
  /** 1 = rainforest, 0 = dry country. Default 0.4. */
  moss?: number;
  mossColour?: Rgb;
  /** Dark damp streaks, 0..1. Default 0.6. */
  stains?: number;
  /**
   * Paint of the concrete parapet and its ends; null for bare concrete. Default: whitewash all over. With `openEnds` the end
   * faces of the blocks can only be seen from inside: the look of the first finished track. Leave it out everywhere else.
   */
  parapet?: { paint: Rgb | null; ends?: Rgb | null; openEnds?: boolean };
  /**
   * Whitewash of the separate blocks, with an optional band along their tops; null for bare concrete. `height` (0.6) and
   * `gap` (0.5) in metres: low blocks far apart let the eye pass where the view lies below the road.
   */
  blocks?: { paint: Rgb | null; top?: Rgb | null; height?: number; gap?: number };
  /** Stones of the tall retaining walls. Default stonewall. */
  stone?: SurfaceName;
  /** Factor on the colour of `stone`. */
  stoneTint?: Rgb;
  /** Stones of the low parapet and of the kerb under the fence. Default fieldstone. */
  fieldstone?: SurfaceName;
  fieldstoneTint?: Rgb;
  /** Earth of the banks. Default soil. */
  earth?: SurfaceName;
  earthTint?: Rgb;
  /** Factor on the green of the grass that hangs over the banks. */
  turf?: Rgb;
  /** Ribs with recessed fields between them, or flat panels with joints. Default ribs. */
  concreteWall?: 'ribs' | 'panels';
  /** Factor on the colour of its concrete. */
  concreteTint?: Rgb;
  /** Paints the ribbed concrete wall as the fishing villages of the central coast paint theirs. Default: bare concrete. */
  mural?: MuralLook;
  /** The end of a wall runs on behind the barrier that follows it until it has sunk into the ground. Default true. */
  wings?: boolean;
}

/** Whitewash with rows of waves, boats, fish and suns; one figure in every field between two ribs. */
export interface MuralLook {
  ground: Rgb;
  /** The three rows of waves, from the one behind to the one in front. The last also paints the hulls. */
  waves: readonly [Rgb, Rgb, Rgb];
  /** Rails of the boats, fish and suns. */
  accent: Rgb;
  /** 0..1 how much of the concrete the paint hides where it has not flaked off. Default 0.92. */
  cover?: number;
}
