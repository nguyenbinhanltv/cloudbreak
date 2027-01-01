import type { FloraPlan } from '../world/plans/flora';
import type { LandmarkPlan } from '../world/plans/landmarks';
import type { RoadLook } from '../world/plans/road';
import type { RockPlan } from '../world/plans/rocks';
import type { SoundPlan } from '../world/plans/sound';
import type { StreamsPlan } from '../world/plans/streams';
import type { TerrainPlan } from '../world/plans/terrain';
import type { WaterPlan } from '../world/plans/water';
import type { WeatherPlan } from '../world/plans/weather';
import type { PlaceFiles } from '../core/AssetManager';
import type { LocalText } from '../i18n';
import type { WorldSystem } from '../world/types';

/** The parts that have a line of their own on the loading screen. */
export type LoadingPart = 'weather' | 'terrain' | 'road' | 'water' | 'rocks' | 'landmarks' | 'flora';

/** Something only one place has, built by code in the track's own folder. */
export interface Extra extends WorldSystem {
  /** What the loading screen says meanwhile. Default: the line of the landmarks. */
  readonly label?: LocalText;
  /** Share of the loading bar. The built-in parts have 1 together; one that takes about as long as the rocks has 0.08. Default 0.04. */
  readonly weight?: number;
}

/**
 * What makes one place look and sound like itself: everything the world systems need to know beyond the road.
 * Each track has a folder `src/tracks/<id>/` whose `world.ts` exports one of these. It is loaded together with the race,
 * so the menu never downloads it. The systems in `src/world/` know how land, plants or water behave, never where they are.
 */
export interface TrackWorld {
  terrain: TerrainPlan;
  weather: WeatherPlan;
  /** Null when no lake, river or sea lies at y = 0. */
  water: WaterPlan | null;
  /** Brooks, irrigation channels and waterfalls. */
  streams?: StreamsPlan;
  flora: FloraPlan;
  rocks: RockPlan;
  road: RoadLook;
  landmarks: LandmarkPlan;
  sound: SoundPlan;
  /** How the air over the road moves, metres per second towards the east (x) and the south (z): dust, smoke, leaves. Default a breath of 1 m/s. */
  wind?: { x: number; z: number };
  /**
   * 'stacked' (default) for roads that pass above themselves or look far down from their edge: what can be seen is worked
   * out from both edges of the road, the map shows only cars on the stretch it draws, and a rival on another leg sounds
   * as if the hill were in between. 'apart' for a road that hardly meets itself: the same work in a third of the time.
   */
  legs?: 'apart' | 'stacked';
  /** Things only this place has (terraces, waterfalls, pipelines …). Loaded last, after everything they may stand on. */
  extras?: () => Extra[];
  /** What it fetches, to be asked for all at once. Without it every part waits for its own files when its turn comes. */
  files?: PlaceFiles;
  /** Lines of the loading screen that fit this place better than the general ones, such as "Raising the limestone towers". */
  loading?: Partial<Record<LoadingPart, LocalText>>;
}
