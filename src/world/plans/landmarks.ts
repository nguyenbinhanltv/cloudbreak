import type { Side } from '../../tracks/types';
import type { Kit } from '../landmarks/kit';
import type { LampSpec } from '../landmarks/lamps';
import type { StandIn } from '../landmarks/library';
import type { SurfaceSet } from '../landmarks/surfaces';
import type { RoadPath } from '../RoadPath';
import type { Ground2, KeepClear } from './flora';

/** Everything people built beside the road and further away. How to use it: blender/environments/landmarks/README.md. */
export interface LandmarkPlan {
  /**
   * Model files under `public/models/`, without the ending. A plain name is a shared file (`landmarks/<name>.glb`):
   * `furniture` and `gantry` belong to every road; `signs`, `poles`, `farm`, `street` and `houses` hold what several places need.
   * Files of one place are named with their folder: `<track id>/village`.
   */
  models: readonly string[];
  /** Surface layers on top of those every place has: `COUNTRY` and layers of the place's own. */
  surfaces?: readonly SurfaceSet[];
  /** Folder under `public/textures/` that holds the place's own print sheet. */
  prints?: string;
  /** Signs, posts, stones, poles and flags: a finished set, or a function that lays one out (`layOutRoadside`) and changes it. */
  roadside?: RoadsideSet | ((path: RoadPath) => RoadsideSet);
  /** Lamps of the place's own models, in their coordinates. `windows` lights a window here and there on every floor. */
  lamps?: Readonly<Record<string, readonly LampSpec[] | 'windows'>>;
  /** Plain blocks that stand in for the place's own models while a file is missing, by the beginning of their names. */
  standIns?: Readonly<Record<string, StandIn>>;
  /** Ground that belongs to what `build` puts up. `keepClear` (landmarks/clear.ts) adds the roadside, for the plants. */
  keepClear?: readonly KeepClear[];
  /** Puts up the buildings, bridges and boats of the place. Called once, after the roadside. */
  build?(kit: Kit): void;
}

// ---------------------------------------------------------------- the roadside

/** Where something stands beside the road. */
export interface RoadSpot {
  s: number;
  side: Side;
  /** Metres outwards from the face of the barrier or wall. By default right behind the rail, or on the coping of the wall. */
  out?: number;
}

/** A single thing beside the road, whatever it is. */
export interface RoadThing extends RoadSpot {
  model: string;
  /** Metres above the ground. */
  lift?: number;
  /** Radians away from facing the arriving driver, positive to the left. */
  turn?: number;
  scale?: number;
  /** Stands level on the highest ground under this footprint: half its width along the road, metres towards the road, metres away from it. */
  pad?: readonly [half: number, front: number, back: number];
  /** Pictures shown instead of the model's own: name on the model, name on a print sheet. */
  pictures?: Readonly<Record<string, string>>;
  /** Multiplies the distance at which details change; 2 = sharper for longer. */
  detail?: number;
}

export interface SignSpot extends Omit<RoadSpot, 'side'> {
  /** Number in QCVN 41: a model of that name, or a picture of that name that is printed on a blank sign. */
  sign: string;
  /** Picture of a plate below it. */
  plate?: string;
  /** Default: right, where the arriving driver looks. */
  side?: Side;
}

/** Things at equal distances. */
export interface Run {
  side: Side;
  from: number;
  to: number;
  /** Metres between two of them. */
  step: number;
}

export interface CurveBoards extends Run {
  /** White arrows on red, for the serious bends. */
  red?: boolean;
}

export interface PostRun extends Run {
  /** Default: `guidepost`. */
  model?: string;
}

/** A kilometre stone (`km`) or one of the small posts that count the hundreds between two of them (`hundred`, 1 to 9). */
export type StoneSpot = { s: number; side?: Side } & ({ km: number } | { hundred: number });

export interface PoleSpot extends RoadSpot {
  /** Model with `wires` in its extras. */
  model: string;
}

export interface FlagRow extends Run {
  /** Taken in turn. Default: the three tall flags of the race. */
  models?: readonly string[];
  out?: number;
  lift?: number;
  turn?: number;
}

/** Everything small that stands along one road, as plain data: a plan may add, move, replace or remove single things. */
export interface RoadsideSet {
  signs: SignSpot[];
  curves: CurveBoards[];
  posts: PostRun[];
  stones: StoneSpot[];
  mirrors: RoadSpot[];
  /** Stations where a ramp begins: boards stand 150, 100 and 50 m before it. */
  ramps: number[];
  /** Grates over the channel, left out where the wall is low. */
  grates: Run[];
  /** Power lines from pole to pole. */
  lines: PoleSpot[][];
  /** High-voltage lines across the land. */
  pylons: Ground2[][];
  things: RoadThing[];
  flags: FlagRow[];
  bunting: { side: Side; from: number; to: number }[];
  gantries: { model: string; s: number; pictures?: Readonly<Record<string, string>> }[];
}
