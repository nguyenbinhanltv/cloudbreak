import type { TrackWorld } from './world';

/** Every folder with a `world.ts` is a track that can be loaded. A race fetches its own when it needs it. */
const WORLDS = import.meta.glob<{ default: TrackWorld }>('./*/world.ts');
const fileOf = (id: string): string => `./${id}/world.ts`;

export const hasWorld = (id: string): boolean => fileOf(id) in WORLDS;

export async function loadWorld(id: string): Promise<TrackWorld> {
  const load = WORLDS[fileOf(id)];
  if (!load) throw new Error(`Track ${id} has no world yet: src/tracks/${id}/world.ts is missing. The bare road: /dev/drive.html?track=${id}`);
  return (await load()).default;
}
