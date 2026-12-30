/**
 * Track description shared by every system (road mesh, physics, AI, minimap, terrain bake, Blender).
 *
 * Conventions
 *  - 1 unit = 1 metre, Y up, north = -Z, east = +X.
 *  - `s` is the distance along the centreline in metres. 0 is the start line, `length` the finish line.
 *    Geometry continues before 0 (grid, run-up) and after `length` (run-off).
 *  - `d` is the lateral offset from the centreline, positive to the RIGHT of the direction of travel.
 *  - Heading 0 looks along -Z; positive headings and positive curvature turn LEFT.
 */

import type { LocalText } from '../i18n';

export type Side = 'left' | 'right';

/** [station, value] pairs, interpolated linearly unless a field says otherwise. */
export type Knot = readonly [s: number, value: number];

export interface BendDef {
  from: number;
  to: number;
  dir: 'L' | 'R';
  /** Radius where the bend is first fully developed. */
  radius: number;
  /** Radius at the end of the bend when it tightens or opens. Defaults to `radius`. */
  radiusEnd?: number;
  /** Length of the entry and exit transition curves (metres). */
  ease?: number;
  /** Share of the banking that `bankSpeed` gives this bend, default 1. 0 keeps its outer edge low, where the view goes over it. */
  bank?: number;
}

export type BarrierKind =
  /** Weathered concrete parapet, painted red and white. */
  | 'parapet'
  /** Galvanised W-beam rail on posts. */
  | 'wbeam'
  /** Moss-covered stone retaining wall behind a drainage channel. */
  | 'stonewall'
  /** Bare rock cut behind a drainage channel. */
  | 'rockcut'
  /** Row of low whitewashed concrete blocks with gaps between them, as on the old mountain roads of the north. */
  | 'blocks'
  /** Low wall of mortared field stones on the open side. */
  | 'stoneparapet'
  /** Wooden or bamboo fence on a stone kerb, where fields or gardens begin right beside the road. */
  | 'fence'
  /** Steep earth bank under grass on the uphill side, about as tall as a man. */
  | 'bank'
  /** Tall ribbed concrete retaining wall on the uphill side. */
  | 'concretewall';

export interface BarrierRun {
  side: Side;
  from: number;
  to: number;
  kind: BarrierKind;
}

export interface WidthKnot {
  s: number;
  /** Asphalt half width to the left / right of the centreline. */
  left: number;
  right: number;
}

export interface RampDef {
  id: string;
  /** Foot and lip stations. */
  from: number;
  to: number;
  /** Lateral extent of the launch surface. */
  dMin: number;
  dMax: number;
  height: number;
  /** Width of the bevelled sides. */
  flare: number;
}

export interface ZoneDef {
  id: string;
  /** Shown in the HUD when the zone is entered. */
  name: LocalText;
  from: number;
  to: number;
  /** 0..1 how much canopy closes over the road. */
  canopy: number;
  /** 0..1 local mist, on top of the weather preset. */
  mist: number;
  /** 0..1 how wet the asphalt is. */
  wetness: number;
  /** Which side the mountain rises on. */
  uphill: Side | 'both';
}

export interface PropPlacement {
  asset: string;
  s: number;
  d: number;
  /** Height above the road surface at the centreline of `s` (added after ground snapping when `snap`). */
  y?: number;
  /** Snap to terrain instead of the road surface. */
  snap?: boolean;
  /** Rotation about Y relative to the road heading, degrees. */
  yaw?: number;
  scale?: number;
}

/**
 * A stretch where the road stands on a bridge: the land passes below, so no ground strip lies beside the road, and the
 * terrain bake asks nothing of the ground there except that it stays under the deck. The deck, its piers and abutments are
 * landmarks, unless the road is told to draw plain ones.
 */
export interface BridgeDef {
  /** The opening: stations of the faces of the two abutments on the centre line. */
  from: number;
  to: number;
  /** Metres the opening moves forward per metre to the right of the centre line, where it crosses the road at an angle. Default 0. */
  skew?: number;
  /** Thickness of a plain concrete slab that the road draws under itself, metres. Default 0: a model of the place is the deck. */
  deck?: number;
  /**
   * The ground stands upright at both ends of the opening, and the road draws plain concrete abutment walls in front of it.
   * Default false: the ground slopes down from the ends of the opening, as around an abutment with a spill slope.
   */
  walls?: boolean;
  /** Metres these walls run on beyond the barrier line. Default 6, just over the width of the ground strip. */
  wings?: number;
}

/** An open view the composition depends on: land, plants and rocks stay below it on that side of the road. */
export interface ViewDef {
  side: Side;
  from: number;
  to: number;
  /** Degrees below the horizon that stay free, seen from 2.3 m above the road. */
  drop: number;
  /** 1 (default) = nothing at all stands in it; less lets groups of trees cover that share of it. */
  open?: number;
}

/** One aerial shot of the race intro. Eye and target move along their points with a smooth ease. */
export interface IntroShot {
  duration: number;
  fov: number;
  eye: readonly (readonly [x: number, y: number, z: number])[];
  target: readonly (readonly [x: number, y: number, z: number])[];
}

export interface TrackDefinition {
  id: string;
  name: string;
  subtitle: LocalText;
  /** Real places, start → finish. */
  region: string;
  description: LocalText;
  difficulty: 1 | 2 | 3 | 4 | 5;
  length: number;
  /** Geometry before the start line and after the finish line. */
  leadIn: number;
  runOff: number;
  /** Heading and elevation at the start line. */
  startHeadingDeg: number;
  startElevation: number;
  bends: BendDef[];
  /** Longitudinal grade (rise over run). Linear between knots, so crests and dips are parabolic. */
  grade: Knot[];
  width: WidthKnot[];
  /** Distance between the asphalt edge and the face of the barrier. */
  shoulder: number;
  /** Design speed used for superelevation, m/s. */
  bankSpeed: number;
  maxBankDeg: number;
  zones: ZoneDef[];
  barriers: BarrierRun[];
  ramps: RampDef[];
  checkpoints: number[];
  props: PropPlacement[];
  /** Stretches over open ground. */
  bridges?: readonly BridgeDef[];
  views?: ViewDef[];
  /** Advice for this road, shown while it loads. */
  tips?: LocalText[];
  intro: IntroShot[];
  /** Score that counts as a pass in the drift challenge. */
  driftTarget: number;
  weather: string;
  available: boolean;
  medals: { gold: number; silver: number; bronze: number };
}
