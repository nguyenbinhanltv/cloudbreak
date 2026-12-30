import type { Vector3 } from 'three';
import type { Side, ViewDef } from '../../tracks/types';
import type { RoadPath } from '../RoadPath';
import type { TerrainQuery } from '../types';

/** Which plants grow here and how they are composed along the road. */
export interface FloraPlan<K extends string = string> {
  /**
   * Every kind this place uses, from the sets in `src/world/shaders/foliageSets/`. Only their models and leaf atlases are
   * loaded and only their distant pictures are taken. Each atlas in use costs one more material; the fewer trees and
   * tall shrubs share the pictures, the sharper these get.
   */
  plants: readonly PlantKind<K>[];
  /** Views that stay open. By default the `views` of the track. */
  views?: readonly ViewDef[];
  /** Things that must stay in view: no plant cuts the line from the driver to them. */
  sights?: readonly Sight[];
  /** Gaps in the trees beside the road through which the low sun reaches the asphalt. */
  sunGaps?: readonly Stretch[];
  /**
   * Ground that belongs to buildings, paths, signs and bridges. Default: everything the landmark plan puts up beside the
   * road or lists in its own `keepClear`, and the beds of the `streams`. To add to that, use a function of the road:
   * `(path) => [...keepClear(landmarks, path), ...brookBeds(streams), ...]`, both from landmarks/clear.ts.
   */
  keepClear?: readonly KeepClear[] | ((path: RoadPath) => readonly KeepClear[]);
  /** Factor on the distance at which trees and tall shrubs disappear altogether (1150 m on High), for places seen across open water. Default 1. */
  farther?: number;
  /** Colours of whole crowns, dealt out tree by tree on top of the texture. What is left of 1 stays as it is painted. */
  hues?: readonly Hue[];
  /** Colour of single kinds at this place on top of their texture, for example paler in the dry season. Linear factors. */
  tints?: Partial<Record<K, Rgb>>;
  /**
   * Plants everything. The order matters: a tree takes its place, and what comes later goes round it, so begin with what
   * the picture depends on. Use `kit.random(seed)` instead of Math.random, so that the place is the same every time.
   */
  compose(kit: FloraKit<K>): Promise<void>;
}

export type Rgb = readonly [r: number, g: number, b: number];
/** World x and z. */
export type Ground2 = readonly [x: number, z: number];
export type Random = () => number;
export type Range = readonly [least: number, most: number];

// ------------------------------------------------------------------ kinds of plants

/** How a plant grows. It decides how the tools set it on a slope and how much room it is given. */
export type Habit =
  /** One stem, plumb. Takes its place, gets a crown colour, keeps clear of what is built. */
  | 'tree'
  /** Plumb and soft: bananas, tree ferns, bamboo, maize. */
  | 'stem'
  /** Tall blades: lean half way with the slope and bow over the road. */
  | 'reed'
  /** Shrubs, ferns, grass: grow square to the slope. */
  | 'clump'
  /** So low that it may stand right under a line of sight. */
  | 'turf'
  /** Lies flat on the ground and does not hold on faces. */
  | 'creeper'
  /** Closed heaps of climbers or cushions; take their place like trees and follow the slope. */
  | 'mound'
  /** Hangs down from an edge; its foot is the upper end. */
  | 'hanging';

export interface PlantKind<K extends string = string> {
  name: K;
  /** File below `public/`, with the meshes `<name>_LOD0` to `_LOD2`. */
  model: string;
  /** Leaves and bark: `<atlas>_albedo.webp` and `<atlas>_surface.webp` below `public/`. */
  atlas: string;
  habit: Habit;
  /** Height in metres at scale 1. */
  height: number;
  /** Radius of the crown or clump: how much room the plant needs. */
  room: number;
  /** Radius of a ball round the whole plant, and the height of its middle. */
  radius: number;
  middle: number;
  /** Distance in metres at which the near, middle and far mesh end. */
  reach: readonly [near: number, middle: number, far: number];
  /** Goes on as a picture beyond the last mesh, and casts a shadow near the road. */
  picture: boolean;
  /** Its pictures only fill the places the trees leave free: the distance shows a limited number of plants per hectare. For grass and heath. */
  filler?: boolean;
  /** Correction of the texture, linear factors. */
  tint?: Rgb;
  /** Share of the light from behind that shines through the leaves in the picture, 0 to 1. The meshes have it from their atlas. Default 0.62, as broad leaves. */
  glow?: number;
}

// ------------------------------------------------------------------ what the plants respect

/** Something to be seen from the road between two stations. */
export interface Sight {
  from: number;
  to: number;
  x: number;
  y: number;
  z: number;
  /** Metres around it that stay free as well. */
  radius: number;
}

export interface Stretch {
  side: Side;
  from: number;
  to: number;
}

/** Ground that is not free for plants. All sizes in metres. */
export type KeepClear =
  /** A building or yard, by its middle and half sizes. `yaw` turns it, in degrees, positive to the left as seen from above. */
  | { shape: 'box'; x: number; z: number; halfX: number; halfZ: number; yaw?: number }
  | { shape: 'disc'; x: number; z: number; radius: number }
  /** A footpath or track of `half` its width. Crowns may close over it. */
  | { shape: 'path'; points: readonly Ground2[]; half: number }
  /** A strip beside the road, such as a lay-by or a forecourt, measured from the face of the barrier. Without `near` nothing hangs on its wall either. */
  | ({ shape: 'verge'; near?: number; far: number } & Stretch)
  /** Signs or curve boards beside the road, `step` apart from `from` to `to`. In front of them only low growth stands. */
  | { shape: 'sign'; side: Side; from: number; to?: number; step?: number }
  /** Any other outline: a pond, a terrace, a river bed. `margin` is the room in metres the plant wants around it. */
  | { shape: 'where'; covers(x: number, z: number, margin: number): boolean }
  /** A bridge, pipe or line up in the air: no trees within `trees` metres of it, and up to `half` metres away nothing above the height `y`. */
  | { shape: 'span'; points: readonly Ground2[]; trees: number; half: number; y: number };

export interface Hue {
  /** Share of the trees that wear it. */
  share: number;
  colour: Rgb;
  /** A flowering or dying tree that catches the eye: left out in thickets and mostly beside the road. */
  rare?: boolean;
}

// ------------------------------------------------------------------ places

/** A place beside the road. */
export interface RoadPoint {
  s: number;
  side: Side;
  /** 0..1 how much of a view opens here. */
  open: number;
  /** Height of the wall or cut in metres, 0 on the open side. */
  wall: number;
  /** 0..1 from the zones of the track, blended. */
  canopy: number;
  wetness: number;
}

/** A place on the slopes. The object is used again for the next place: do not keep it. */
export interface Site {
  x: number;
  y: number;
  z: number;
  /** Station of the nearest point of the road, metres to the right of it, and the distance as the crow flies. */
  s: number;
  d: number;
  dist: number;
  /** Upward part of the ground's normal: 1 = level, 0.71 = 45 degrees. */
  up: number;
  /** Masks of the land, see `TerrainMasks`. */
  forest: number;
  rock: number;
  sand: number;
  flow: number;
  /** Scale the grid asks for: it gets coarser with the distance, and its plants bigger. */
  grow: number;
  /** Two random numbers that belong to this place, for the choice of the kind and for its size. */
  pick: number;
  vary: number;
  /** 0..1 from the rim to the heart of a thicket; 1 on the grid of the trees. */
  inside: number;
}

// ------------------------------------------------------------------ tools

/** How a single plant stands. All optional. */
export interface Stance {
  /** Height factor on top of the scale, 0.75..1.25. By default a little chance. */
  stretch?: number;
  /** 0..1 share of the sky that lights its foot: 1 in the open, about 0.4 in a closed forest. */
  sky?: number;
  /** Colour factor, for example from `kit.hue`. */
  colour?: Rgb;
  /** Rise of the ground per metre towards x and z that the plant follows. */
  slopeX?: number;
  slopeZ?: number;
  /** Sideways shift per metre of height. */
  leanX?: number;
  leanZ?: number;
  /** Metres of growth between the plant and the road: what stands behind others gets by with less detail. */
  off?: number;
  /** Spread of the brightness from plant to plant. Default 0.24. */
  vary?: number;
  /** Metres of the plant that are under the ground. */
  ground?: number;
}

/** What stands at a place on the slopes. */
export interface Standing<K extends string> {
  kind: K;
  /** Scale. Multiply `site.grow` in, or the distant hills look thin. */
  size: number;
  /**
   * Share of a tree's height that sinks into the slope away from the road, so that closed forest shows crowns only.
   * By default 0.17 to 0.42 for trees; about 0 where trunks should be seen.
   */
  sink?: number;
  /** Radius that is fitted under the lines of sight. By default 0.7 of the kind's room. */
  radius?: number;
  sky?: number;
  leanX?: number;
  leanZ?: number;
}

export interface SlopeOptions<K extends string> {
  /** Share of the wooded ground that carries a tree. Woods, rock and steepness are taken from the land already. Default 0.97. */
  cover?(site: Site): number;
  /** What stands here. Null leaves the place empty. */
  species(site: Site, random: Random): Standing<K> | null;
  /** What stands here instead when only `free` metres are left under a line of sight. By default nothing. */
  under?(site: Site, free: number): K | null;
  /** Distance between the trees, 1 = 5 m near the road, 6 m from 120 m, 8.6 m from 420 m. */
  spacing?: number;
}

export interface ScrubOptions<K extends string> {
  /** Share of the ground that is overgrown at all. Rock, sand and steepness are taken from the land already. Default 1. */
  cover?(site: Site): number;
  /** How closed the growth is: 0 = single shrubs in a meadow, 1 = the heart of a thicket. By default thickets that follow the gullies. */
  closed?(site: Site): number;
  /** Distance between the plants, 1 = 2.1 m up to 58 m from the road and 3.1 m up to 230 m. Default 1. */
  spacing?: number;
  /** Plants of the thickets, bigger towards their heart. `far`: more than 58 m from the road, where one shrub stands for several. */
  shrub(site: Site, far: boolean): K;
  /** Low closed growth that replaces the shrubs far below a line of sight. By default the same shrubs, kept small. */
  mat?(site: Site): K;
  /** A tuft for the meadow between the thickets, where no more than `free` metres are left. By default nothing. */
  tuft?(site: Site, free: number): { kind: K; size: number } | null;
}

export interface Bed<K extends string> {
  kind: K;
  /** Metres between two plants of the kind along the road. */
  every: number;
  /** Metres from the start of the open ground: behind the parapet, or behind the edge of the wall. */
  o: Range;
  /** Scale. */
  size: Range;
}

/** A strip along the road, divided into beds of a few metres each: one leading kind and its companions. */
export interface Lane<K extends string> {
  /** The leading kind comes first: it stays on weak machines, the others get fewer. */
  beds: Readonly<Record<string, readonly Bed<K>[]>>;
  /** How likely each bed is at a place; negative counts as 0. */
  weights(at: RoadPoint): Readonly<Record<string, number>>;
  /** Length of a bed in metres. */
  length: Range;
}

export interface VergeOptions<K extends string> {
  /** From the road outwards. */
  lanes: readonly Lane<K>[];
  /** Thin cover under the trees behind the beds, 5 to 14 m from the barrier. Null leaves a gap. */
  behind?(at: RoadPoint, random: Random): K | null;
}

/** Growth on walls, cuts and parapets. What is not named does not grow. */
export interface WallOptions<K extends string> {
  /** Hangs from the upper edge: a long and a short kind. */
  curtains?: readonly [long: K, short: K];
  /** Grows out of joints and at the foot of the wall. */
  ferns?: K;
  /** Creeps over the parapet on the open side. */
  spill?: K;
  /** Stands in the drain. */
  weeds?: readonly [K, K];
  /** 0..1 how lush a station is, on top of its shade and wetness. */
  lush?(s: number): number;
}

/** A crop in rows. */
export interface FieldOptions<K extends string> {
  /** Corners of the field. */
  outline: readonly Ground2[];
  /** What stands at a place of the row. Null leaves a gap. */
  kind(x: number, z: number, random: Random): K | null;
  /** Metres between the rows, and between two plants of a row. */
  rows: number;
  every: number;
  size: Range;
  /** Heading of the rows in degrees, 0 = north, positive to the left. By default they run level along the slope. */
  heading?: number;
  /** 0..1 how far plants stray from their row. Default 0.25. */
  loose?: number;
  seed: number;
}

/** The tools of the engine. Kinds are named as in `FloraPlan.plants`; `s` is the station, `off` metres behind the barrier's face. */
export interface FloraKit<K extends string = string> {
  readonly path: RoadPath;
  readonly terrain: TerrainQuery;
  /** Points towards the sun. */
  readonly sun: Vector3;
  /** Amount of undergrowth the quality level allows, 0.3 to 1.3. The tools below respect it already. */
  readonly density: number;

  // Numbers
  random(seed: number): Random;
  /** Smooth noise in 0..1 with one cell per unit: `noise(x * 0.02, z * 0.02)` makes patches of about 50 m. */
  noise(x: number, y: number): number;
  /** 0 below `a`, 1 above `b`, smooth in between. */
  smooth(a: number, b: number, v: number): number;
  /** Works a function of the station out once per metre. */
  profile(f: (s: number) => number): (s: number) => number;

  // The road
  /** 0..1 how deep the road runs into a ravine, and how far round a spur, from its bends and the side of the mountain. */
  hollow(s: number): number;
  spur(s: number): number;
  at(s: number, side: Side): RoadPoint;
  /** Metres from the barrier's face to the start of the open ground. */
  start(s: number, side: Side): number;
  /** Station, metres to the right and distance of the nearest point of the road. The object is used again. */
  road(x: number, z: number): { readonly s: number; readonly d: number; readonly dist: number };

  // Single plants
  /** Height of a kind at scale 1. */
  top(kind: K): number;
  /** The colour of one crown. `rare` is the share of rare colours that is let through. */
  hue(random: Random, rare?: number): Rgb;
  /** Whether nothing built is nearer than `margin`. */
  clear(x: number, z: number, margin: number): boolean;
  /** Whether a tree or mound stands nearer than `gap`. */
  taken(x: number, z: number, gap: number): boolean;
  /** Marks a place as taken: later layers go round it. `put` does not do this, the other tools do. */
  take(x: number, z: number): void;
  /** Greatest height a plant of this radius may have here without closing a view. */
  room(x: number, y: number, z: number, radius: number): number;
  /** Puts a plant exactly here, without asking. `yaw` in radians. */
  put(kind: K, x: number, y: number, z: number, scale: number, yaw: number, random: Random, stance?: Stance): void;
  /** Sets a plant on the ground if the place is free and leaves the views open. For groves, gardens and single trees. */
  plant(kind: K, x: number, z: number, scale: number, random: Random, o?: { gap?: number } & Stance): boolean;
  /**
   * A tree beside the road that leans towards it (`lean` in metres per metre). It is made smaller until it leaves the
   * road and the views free; false when it does not fit at all. `turn` in radians: at 0 the plant's +x side faces the road.
   */
  tree(kind: K, s: number, side: Side, off: number, scale: number, random: Random, o?: { turn?: number; lean?: number; gap?: number }): boolean;
  /** One plant of the undergrowth beside the road, fitted to the slope and kept out of the road and of the views. */
  low(kind: K, s: number, side: Side, off: number, scale: number, random: Random): void;

  // Whole layers
  /** Walks along both sides of the road. The function plants something and returns the metres to the next stop. */
  walk(seed: number, stop: (s: number, side: Side, random: Random) => number): Promise<void>;
  /** Woods on every slope the land asks for. */
  slopes(o: SlopeOptions<K>): Promise<void>;
  /** Thickets and meadows where no trees stand, up to 230 m from the road. */
  scrub(o: ScrubOptions<K>): Promise<void>;
  /** Beds along both edges of the road. */
  verges(o: VergeOptions<K>): Promise<void>;
  /** Growth on walls, cuts and parapets. */
  walls(o: WallOptions<K>): Promise<void>;
  /** Maize, buckwheat, vines, vegetables. */
  field(o: FieldOptions<K>): Promise<void>;
}
