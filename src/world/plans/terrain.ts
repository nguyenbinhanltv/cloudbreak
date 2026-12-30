import type { Vector3 } from 'three';
import type { GraphicsPreset } from '../../config/GraphicsConfig';
import type { AssetManager } from '../../core/AssetManager';
import type { RoadPath } from '../RoadPath';

/** Factors for red, green and blue in linear light. 1 leaves a channel as it is. */
export type Tint = readonly [r: number, g: number, b: number];

/** One kind of ground. */
export interface GroundLayer {
  /** Texture set: `public/textures/surfaces/<surface>_{albedo,normal,orm}.webp`. */
  surface: string;
  /** Metres covered by one tile. */
  tile: number;
  /** How the texture is coloured here. */
  tint?: Tint;
  /** Forest floor only: a second tint, in spots of some 20 m (wet leaves between moss). */
  spots?: Tint;
  /** 0 = grey, 1 (default) = as in the texture. */
  saturation?: number;
}

/** The kinds of ground the masks of the baked land tell apart. */
export type GroundName = 'floor' | 'grass' | 'soil' | 'sand' | 'rock';

/** The forest seen from above and from afar, and the thicket below it. */
export interface CanopyLook {
  /** Texture set of tree tops seen from above. Default `canopy`, a rainforest. */
  surface?: string;
  /** Side of that tile, metres. Default 64. */
  tile?: number;
  /** Metres between the deepest gap and the highest crown of the tile. Default 12. */
  height?: number;
  /** Colour of the leaves. Default no change. */
  tint?: Tint;
  /** Most red a leaf may have, as a share of its green. Default 0.94: nothing is brown. Dry scrub and pines need about 1.3. */
  red?: number;
  /** Extra tint on dry noses and in wet ravines. Default none. */
  dry?: Tint;
  damp?: Tint;
  /** Colour of climbing plants, where the masks have any (linear). */
  vines?: Tint;
  /** 0..1 how much knee-high plants close the ground between the trees from a few steps away. Default 1. */
  undergrowth?: number;
  undergrowthTint?: Tint;
  /** Reeds and grass of the clearings seen from afar. Default no change. */
  clearing?: Tint;
}

/** High rock faces. Without `beds` and `flutes` a face shows three sizes of its texture: enough for cliffs of some 60 m. */
export interface RockFaces {
  /** Dark lines that water draws down the faces: colour factor, and 0..1 how strong on rock (half of that on earth). */
  streaks?: { tint: Tint; amount: number };
  /** 0..1 how much of a face the bushes on its ledges cover, seen from afar. Default 0.6. */
  bushes?: number;
  /**
   * Layers of the rock: metres from one ledge to the next, 0..1 how deep they are cut. Limestone and schist, not granite.
   * `dip` = metres they fall for every metre towards the east (x) and the south (z), for example [0.1, 0.18]. Default level.
   */
  beds?: { size: number; depth: number; dip?: readonly [x: number, z: number] };
  /** Vertical folds, cracks and chimneys: metres from one to the next, 0..1 how deep. */
  flutes?: { size: number; depth: number };
  /** Large stains, 100 m and more across: the first tint on fresh faces, the second on weathered ones. */
  stains?: readonly [Tint, Tint];
}

/**
 * GLSL of a place, inserted into the ground shader. Both parts may read `P` (world position), `Px`, `Py` (its change from
 * pixel to pixel), `N` (ground normal), `far` (distance to the camera), `wide` (rgba noise of 1130 m), the masks `grass`,
 * `vine`, `rock`, `sand`, `soil`, `flow` and, with masks of the place's own, `extra` (vec4, in the order of `extra_masks`).
 */
export interface LandSnippets {
  /** Functions and uniforms, outside of `main`. Prefix the names with the track id. */
  declarations?: string;
  /** Runs once the masks are read: may change the masks and `N`, for example to draw terraces. What the masks leave over
   *  is forest. */
  cover?: string;
  /** Runs when the ground is painted: may change `color`, `bump` (added to the normal), `rough`, `open` (0..1 light that
   *  reaches it) and `shine`. Also knows `forest`, `mottle` (0..1 noise of 47 m) and `away` (1 = drawn as seen from afar). */
  surface?: string;
  /** Values for the uniforms named in `declarations`, asked for once while the land loads. */
  uniforms?: (assets: AssetManager) => Promise<Record<string, { value: unknown }>>;
}

/**
 * A rough land for the case that the baked files are missing. Outlines are lists of [x, z], ridges lists of
 * [x, z, height]. Without a sketch the land simply rises on the uphill side of the road and falls on the other.
 */
export interface LandSketch {
  /** North-west corner and spacing of the three grids of 257 x 513 samples, finest first. */
  grids: readonly { x0: number; z0: number; cell: number }[];
  /** Outlines of the land in the sea, the mainland first. */
  coasts: readonly (readonly (readonly number[])[])[];
  ridges: readonly (readonly (readonly number[])[])[];
  /** Outside of this box the mesh is as coarse as it gets. Default 3 km around the road. */
  detail?: { x0: number; z0: number; x1: number; z1: number };
  /** What a shore is made of: 0..1 rock, and more (0.5) or less sand than chance would put there. Default rock. */
  shoreAt?: (x: number, z: number) => { rock: number; sand: number };
}

/**
 * Ground that a place lays over the baked land with code of its own: rice terraces, a quay, a dam. Everything that asks the
 * terrain for heights stands on it. Whoever makes it also draws it (`TrackWorld.extras`).
 */
export interface LandOverlay {
  /** Runs before anything asks for a height. `land` is the height of the bare baked ground. */
  load(o: { assets: AssetManager; path: RoadPath; quality: GraphicsPreset; land(x: number, z: number): number }): Promise<void>;
  /** Height at a place where the bare land has the height `land`; `land` itself where there is nothing. */
  heightAt(x: number, z: number, land: number): number;
  /** Most metres it lies below the bare land. When given, long lines of sight ask the bare land less this much, which is several times faster. */
  below?: number;
  /** Sets `out` to the normal of the ground and returns true, or returns false where there is nothing. */
  normalAt?(x: number, z: number, out: Vector3): boolean;
  /** True where the land below is never seen, up to `margin` metres around the place: triangles that lie in there are left out. */
  hides?(x: number, z: number, margin: number): boolean;
  /** Lets go of everything load() has read and of `land`. The plan itself stays in memory when the player goes elsewhere. */
  dispose?(): void;
}

/** The baked land and what its ground is made of. */
export interface TerrainPlan {
  /** Folder with the baked land inside `public/`. Default `environments/<track id>/`. */
  folder?: string;
  /** What differs from the ground of a wet tropical mountain on granite. */
  ground?: Partial<Record<GroundName, GroundLayer>>;
  canopy?: CanopyLook;
  faces?: RockFaces;
  /** 0 = dry, 1 = after rain: dark, shiny litter and water on steep rock. Default 0.6. */
  wet?: number;
  /** How high water wets the shore: 1 = surf, which darkens rocks up to 2.4 m. Default 1 by the sea, 0.3 on a river, 0 where
   *  the place has no water at y = 0. */
  tideline?: number;
  /** Factor on the error the mesh may have. Between rock walls, where much land stands close, 1.6 looks the same and saves
   *  a quarter of the triangles. Default 1. */
  coarser?: number;
  /** Land deeper than this many metres is never drawn, the water hides it. Default -9. */
  deepest?: number;
  shader?: LandSnippets;
  /** Ground of the place's own on top of the land. */
  overlay?: LandOverlay;
  sketch?: LandSketch;
}
