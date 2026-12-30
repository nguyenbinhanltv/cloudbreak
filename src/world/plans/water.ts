/** Red, green, blue; linear. */
export type RGB = readonly [r: number, g: number, b: number];

/** A line or a closed outline on the map, metres. */
export type MapLine = readonly (readonly [x: number, z: number])[];

/** What lies at y = 0: a sea that reaches the horizon, or a river (or reservoir) between its banks. */
export type WaterPlan = SeaPlan | RiverPlan;

/**
 * The sea. Depth, distance to the shore, and whether that shore is sand or rock all come from the terrain below y = 0,
 * so a drop-off, a sandbar or a cove is made by shaping the bed.
 */
export interface SeaPlan {
  kind: 'sea';
  /** Share of light that clear deep water sends back: the colour far out. */
  deep: RGB;
  /** What a metre of water takes away. Tropical water swallows red within a few metres and hardly any blue. */
  clear: RGB;
  /** What sand stirred up by the surf takes away on top of that, right at a beach. Default: nothing. */
  stirred?: RGB;
  /** The bottom, where the water is shallow enough to see it. */
  bed: { rock: RGB; sand: RGB };
  /** Steepness of all waves: 1 (default) is a light breeze with a few whitecaps, 0.6 a small clean sea. */
  wind?: number;
  /** Where waves and foam run to, degrees clockwise from north. Default 270, towards the west. */
  towards?: number;
  surf?: {
    /** Metres from a beach at which the waves break, nearest and farthest. Default [20, 82]. */
    sand?: readonly [near: number, far: number];
    /** Width of the white hem round rocks, 1 = open coast (default), 0.3 = a thin line. */
    rock?: number;
  };
  /** How much the light of the sun falls apart into single sparks near the camera, 0..1. Default 0.85. */
  glitter?: number;
  /** Tint of the sky mirrored away from the sun; it keeps bright clouds from greying the water. Default [0.66, 0.9, 1.12]. */
  mirror?: RGB;
  lagoon?: LagoonPlan;
  reef?: ReefPlan;
}

/** Sheltered water: hardly any waves, no surf, and the mountains round it stand on their heads in it. */
export interface LagoonPlan {
  outline: MapLine;
  /** What a metre of it takes away. */
  clear: RGB;
  /** Light the water itself sends back: silt and algae. */
  murk: RGB;
  bed: RGB;
  /** The mountains mirrored in it. */
  slopes: RGB;
}

/** Water clear enough to look at the ground: patches of coral and seagrass, the light of the waves dancing on the sand. */
export interface ReefPlan {
  coral: RGB;
  seagrass: RGB;
  /** Share of the bottom that is overgrown, 0..1. Default 0.4. */
  cover?: number;
  /** Strength of the light net on the bottom, 0..1. Default 1. */
  caustics?: number;
  /** Metres of water through which the real ground and its boulders show, not only the painted bottom. Default 1.2. */
  window?: number;
}

/**
 * A river or a narrow reservoir: still, opaque water without surf that mirrors the walls beside it. It lies wherever
 * the terrain is below y = 0. How sun, shadow and sky reach it is worked out from the terrain.
 */
export interface RiverPlan {
  kind: 'river';
  /** The middle of the river, downstream, a point every 20 to 100 m; the line is rounded between them. */
  course: MapLine;
  /** Greatest width of the water, metres. Default 80. */
  width?: number;
  /** Light the water sends back: minerals make it jade, silt brown. */
  body: RGB;
  /** What a metre of it takes away; high values hide the bed at once. */
  clear: RGB;
  bed: RGB;
  /** The walls as they appear in the water: bare rock, and what grows where it is less steep. */
  walls: { rock: RGB; green: RGB };
  /** Metres per second. Default 0.35. */
  current?: number;
  /** Steepness of the ripples: 1 is a light breeze, 0.35 (default) a sheltered canyon. */
  wind?: number;
  /** Boats that draw a wake. The model is up to the track: `riverBoat` in shaders/waterCourse.ts says where each one is. */
  boats?: readonly RiverBoat[];
}

/** Goes back and forth between two points of the course. */
export interface RiverBoat {
  /** Metres along the course. */
  from: number;
  to: number;
  /** Metres per second. */
  speed: number;
  /** Metres to the right of the middle, seen downstream. Default 0. */
  offset?: number;
}
