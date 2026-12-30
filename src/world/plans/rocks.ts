import type { Side, ViewDef } from '../../tracks/types';
import type { SurfaceName } from '../road/surfaces';
import type { RoadPath } from '../RoadPath';
import type { TerrainQuery } from '../types';
import type { Rgb } from './road';

/** Kind of rock, cut faces along the road, loose rocks, rocky shores. */
export interface RockPlan {
  look: RockLook;
  /** Modelled faces in front of the `rockcut` stretches of the road. Without them only the plain strip of the road mesh stands there. */
  cuts?: CutModels;
  /** Boulders, slabs and shore rocks. Leave out for a place without any. */
  loose?: LooseRocks;
  /** Rocks made for their place: towers, stacks, sea cliffs. They stand before the loose ones are strewn, which keep out of them. */
  heroes?: readonly HeroRocks[];
}

/** How the stone of this place looks. Colours are linear; tints are factors on the colour of the surface set. */
export interface RockLook {
  surface: SurfaceName;
  /** Tint of the darkest and of the lightest parts of the broad variation from face to face. Default: 0.8 and 1.05. */
  tint?: readonly [dark: Rgb, light: Rgb];
  /** Tint around joints where minerals bleed out, and 0..1 how strongly. */
  rust?: { tint: Rgb; amount: number };
  /** 1 = cushions all over as in a rainforest, 0.5 = in shade and at the foot, 0 (default) = none. Colours from shade to light. */
  moss?: { amount: number; colours?: readonly [shade: Rgb, light: Rgb] };
  /** 0..1 dark bands that rain has drawn down the faces. Default 0.5. */
  streaks?: number;
  /** 0..1 water that runs down the cut faces now and makes them glitter. Default 0. */
  wet?: number;
  /** Rotted rock and earth under the crest of a cut and in its deepest joints. Default: none. */
  soil?: { colour: Rgb; amount: number };
}

/** One set of modelled faces, made by blender/environments/rocks/cliffs.py and atlas.py. */
export interface CutModels {
  /** GLB with `<name>_LOD0` to `_LOD2` of every module. */
  model: string;
  /** Pictures of all modules together: relief (normal) and occlusion, ridges, height. */
  relief: string;
  mask: string;
  /** Width along the road in metres and the lower left corner of the module in the pictures, metres. */
  modules: readonly { name: string; width: number; cell: readonly [number, number] }[];
}

/** One set of loose rocks, made by blender/environments/rocks/boulders.py. Repeat a name to see that rock more often. */
export interface LooseModels {
  /** GLB with `<name>_LOD0` to `_LOD2` of every rock. Origin on the ground line, the front of slabs towards +z. */
  model: string;
  /** Up to about 1 m half width. */
  small: readonly string[];
  /** 1 to 2 m. */
  middle: readonly string[];
  /** Above 2 m. */
  large: readonly string[];
  /** Bedrock coming out of a slope. */
  slabs: readonly string[];
  /** Outcrops standing in the water, and stacks for exposed points. Only needed with a `coast`. */
  shore?: readonly string[];
  stacks?: readonly string[];
  /** Only for `RockKit.lay`. */
  others?: readonly string[];
}

/** One point of a rocky water line; the water lies on the right when walking from point to point. */
export type CoastPoint = readonly [x: number, z: number, character: number];
/** One big rock leaning against another with smaller ones at their feet. `behind` = metres from the barrier to its middle. */
export type RockGroup = readonly [s: number, side: Side, behind: number, size: number, seed: number];

export interface LooseRocks {
  models: LooseModels;
  /** Groups placed by hand at bends and view points. */
  groups?: readonly RockGroup[];
  /** Rocks strewn over the slopes within `reach` metres, where the land says rock or running water. Null for none. */
  slopes?: {
    /** Factor on their number, for the whole place or by road coordinates. Default 1. */
    density?: number | ((s: number, d: number) => number);
    /** Factor on their size. Default 1. */
    size?: number;
    /** Default 150. */
    reach?: number;
  } | null;
  /** Rocky water line at y = 0; character 0 = beach, 1 = rocks, 2 = headland. The rocks wear a dark tide band. */
  coast?: readonly CoastPoint[];
  /**
   * Stretches where no rock may rise into the view. Default: `views` of the track, below their sight line.
   * Without `drop` a rock may stand half a metre above the road.
   */
  views?: readonly (Pick<ViewDef, 'side' | 'from' | 'to'> & Partial<Pick<ViewDef, 'drop'>>)[];
  /** Rocks composed freely, laid after the groups and before everything strewn. */
  compose?(kit: RockKit): void;
}

/** What `LooseRocks.compose` works with. Everything is deterministic. */
export interface RockKit {
  readonly path: RoadPath;
  readonly terrain: TerrainQuery;
  /** 0..1, the same sequence on every load. */
  random(): number;
  /**
   * Lays one rock of the set into the ground; false when it would stand in the road, in a view, or inside another rock.
   * `yaw` turns it (radians, default random; slabs look downhill), `lean` 0 = upright, 1 = square to the slope,
   * `sink` = share of its height below the ground.
   */
  lay(name: string, x: number, z: number, o?: { scale?: number; yaw?: number; lean?: number; sink?: number }): boolean;
  /** The same composition as in `groups`. */
  group(...group: RockGroup): void;
}

/** One set of rocks with their own pictures, made by blender/environments/rocks/heroes. */
export interface HeroModels {
  /** GLB with `<name>_LOD0` to `_LOD3` of every rock, each with its own map. Origin on the ground line, y up, the front towards +z. */
  model: string;
  /** Pictures of all rocks together: normal in the space of the rock (octahedral, R G) and occlusion (B); colour of the stone. */
  relief: string;
  paint: string;
}

/** Hero rocks of one set; one draw call. */
export interface HeroRocks {
  models: HeroModels;
  /** Fields that differ from the `look` of the plan. */
  look?: Partial<RockLook>;
  compose(kit: HeroKit): void;
}

export interface HeroPose {
  /** Height of the ground line of the model. Default: the land there. */
  y?: number;
  /** Degrees; 0 = the front looks south (`put`) or at the road (`beside`), positive turns it to the left when seen from above. Default 0. */
  yaw?: number;
  /** Degrees by which it leans over, forwards and to its right. Default 0. */
  lean?: readonly [forward: number, right: number];
  scale?: number;
  /** Factor on the height alone. Default 1. */
  tall?: number;
  /** Metres below the ground line. Default 0. */
  sink?: number;
}

/** What `HeroRocks.compose` works with. Everything is deterministic. */
export interface HeroKit {
  readonly path: RoadPath;
  readonly terrain: TerrainQuery;
  /** 0..1, the same sequence on every load. */
  random(): number;
  /** Stands a rock at a place, whatever is there: look at the picture. */
  put(name: string, x: number, z: number, o?: HeroPose): void;
  /** The same in road coordinates: `behind` = metres from the barrier line to the origin of the rock. */
  beside(name: string, s: number, side: Side, behind: number, o?: HeroPose): void;
  /**
   * Strews rocks beside the road, one in every `each` metres, between `near` and `far` metres behind the barrier. They keep off the
   * road, below the views of the track and away from other rocks.
   */
  strew(o: { names: readonly string[]; side: Side; from: number; to: number; near: number; far: number; each: number; scale?: readonly [number, number]; sink?: number }): void;
}
