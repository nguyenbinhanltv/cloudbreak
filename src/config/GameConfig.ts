import type { Difficulty, GameCatalog, GameMode, TrackCard } from '../core/types';
import { changing } from '../features/dynamic-weather/changes';
import { HaiVan } from '../tracks/HaiVan';
import { KhauPha } from '../tracks/KhauPha';
import { MaPiLeng } from '../tracks/MaPiLeng';
import { NgoanMuc } from '../tracks/NgoanMuc';
import { OQuyHo } from '../tracks/OQuyHo';
import type { TrackDefinition } from '../tracks/types';
import { VinhHy } from '../tracks/VinhHy';
import { RoadPath } from '../world/RoadPath';
import { PAINTS, VEHICLES } from './VehicleConfig';
import { RARE_WEATHERS, WEATHERS } from './WeatherPresets';

/**
 * All tracks in the order of the list, which "Next track" follows as well: the flagship, then harder and harder, and the
 * greatest view last, the same order as in a season (seasonRoute in src/racing/Championship.ts). A new one needs its definition here and its world in src/tracks/worlds.ts.
 * Players can drive those that are `available`; the others are listed as "Coming soon" and open with ?debug.
 */
export const TRACKS: readonly TrackDefinition[] = [HaiVan, KhauPha, VinhHy, OQuyHo, NgoanMuc, MaPiLeng];

/** Modes a race can be started in by choosing a track. The championship chooses its tracks itself: src/racing/Championship.ts. */
export const PLAYABLE_MODES: readonly GameMode[] = ['quick', 'timeTrial', 'drift', 'snow', 'free'];
/** The snow mode has a road and a weather of its own, whatever is chosen for the other modes. */
export const SNOW_PLACE = { trackId: 'oquyho' } as const;
/** Names shown of the list of the day, where there is one. */
export const BOARD_ROWS = 5;
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard', 'expert'];

/** Timing of a race evening, seconds of real time. */
export const FLOW = {
  /** The simulation runs at this speed while the car passes the camera at the finish. */
  finishSlowMotion: 0.5,
  hudFadeAfterFinish: 0.7,
  /** Seconds for which time runs slower when the saola stands there, and how slow it gets. */
  wonder: 3,
  wonderPace: 0.42,
} as const;

const paths = new Map<string, RoadPath>();

/** The centreline is immutable, so one instance per track serves the menu and every race. */
export function pathOf(track: TrackDefinition): RoadPath {
  let path = paths.get(track.id);
  if (!path) paths.set(track.id, (path = new RoadPath(track)));
  return path;
}

/** Plan of the road for the track list: 0..1 in both axes, y down (south), aspect kept, centred. */
export function outlineOf(path: RoadPath, step = 20): [number, number][] {
  const p = { x: 0, y: 0, z: 0 };
  const points: [number, number][] = [];
  for (let s = 0; s <= path.def.length; s += step) {
    p.x = path.lookup(path.x, s);
    p.z = path.lookup(path.z, s);
    points.push([p.x, p.z]);
  }
  const xs = points.map((q) => q[0]);
  const zs = points.map((q) => q[1]);
  const x0 = Math.min(...xs);
  const z0 = Math.min(...zs);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...zs) - z0;
  const size = Math.max(w, h);
  return points.map(([x, z]) => [(x - x0 + (size - w) / 2) / size, (z - z0 + (size - h) / 2) / size]);
}

function card(t: TrackDefinition, available: boolean): TrackCard {
  return {
    id: t.id, name: t.name, subtitle: t.subtitle, region: t.region, description: t.description, difficulty: t.difficulty,
    length: t.length, available, outline: available ? outlineOf(pathOf(t)) : [], medals: t.medals, weather: t.weather, tips: t.tips ?? [],
  };
}

/** What the menus show. `open` lets unfinished tracks in, for work on them. */
export function buildCatalog(open: (trackId: string) => boolean = () => false): GameCatalog {
  return {
    vehicles: VEHICLES,
    paints: PAINTS,
    tracks: TRACKS.map((t) => card(t, t.available || open(t.id))),
    weathers: [...WEATHERS.map(({ id }) => ({ id })), ...changing().map(({ id }) => ({ id })), ...RARE_WEATHERS.map(({ id, only }) => ({ id, only }))],
  };
}
