import type { Object3D, Vector3 } from 'three';
import type { GraphicsPreset } from '../../config/GraphicsConfig';
import type { RoadPath } from '../RoadPath';
import type { TerrainQuery, WorldContext, WorldView } from '../types';
import type { Area, Batch, PlaceOptions } from './batch';
import type { Cables } from './cables';
import type { Lamps } from './lamps';
import type { Library } from './library';
import type { ShapeBuilder } from './shapes';
import type { Site } from './site';

/** Something that moves in a place: a train, boats, a turning wheel. */
export interface Mover {
  update(dt: number, view: WorldView): void;
  /** Back to the state at the start of a race. */
  reset?(): void;
  dispose?(): void;
  /** Where its sound comes from, null while it is silent. The first mover that has this is the train of the sound system. */
  readonly position?: Vector3 | null;
}

/**
 * The tools a place builds with. Ready-made parts: `lane`, `steps`, `wallAlong` and `walk` in shapes.ts, `Fleet` in fleet.ts,
 * `putThing` and `runLine` in roadside.ts.
 */
export interface Kit {
  readonly ctx: WorldContext;
  readonly path: RoadPath;
  readonly terrain: TerrainQuery;
  readonly quality: GraphicsPreset;
  /** Where things stand: heights of the land and of the strip beside the road, and placements made from them. */
  readonly site: Site;
  /** The models of the plan by name; also takes shapes built at run time. */
  readonly library: Library;
  /** What throws shadows: everything a car comes close to. */
  readonly near: Batch;
  /** What is too far away for shadows: villages across the bay, a city. */
  readonly far: Batch;
  /** A new batch for things that move, two draw calls. Place them once, then `move` and `show` them by their handle. */
  moving(name: string, o?: { shadows?: boolean }): Batch;
  /** Hanging wires. */
  readonly cables: Cables;
  /** Single lamps. Those of models are listed in the plan. */
  readonly lamps: Lamps;
  /** Geometry that follows the land. Hand it to `raise`. */
  shape(): ShapeBuilder;
  /** Puts up a finished shape, whose corners are world coordinates. Returns false when nothing was drawn. */
  raise(name: string, shape: ShapeBuilder, o?: PlaceOptions & { batch?: Batch }): boolean;
  /**
   * A place that a mountain can hide as a whole. `points` are what shows first (roof tops, ends of a bridge); hidden = stretches of
   * the road from which it is never drawn. Lines of sight are followed once after loading.
   */
  area(points: readonly Vector3[], hidden?: readonly (readonly [from: number, to: number])[]): Area;
  /** The sight area of the roadside at a station. */
  areaAt(s: number): Area;
  /** For things that no hill hides, such as pylons on ridges. */
  readonly open: Area;
  /** Any other object, such as an InstancedMesh with a material of its own. Its mover disposes it. */
  add(object: Object3D): void;
  /** Registers something that moves. */
  animate(mover: Mover): void;
}
