import type { TrackWorld } from '../src/tracks/world';
import { hasWorld, loadWorld } from '../src/tracks/worlds';

/** The world of a track, or just enough of one to build its road while nobody has written it yet. */
export async function worldOf(id: string): Promise<TrackWorld> {
  return hasWorld(id) ? loadWorld(id) : ({ road: {}, weather: {}, sound: {}, rocks: { look: { surface: 'granite' } } } as unknown as TrackWorld);
}
