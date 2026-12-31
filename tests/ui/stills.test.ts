import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SNOW_PLACE, TRACKS } from '../../src/config/GameConfig';
import type { TrackCard } from '../../src/core/types';
import { seasonRoute } from '../../src/racing/Championship';
import { SNOW_KINDS, weatherOfKind } from '../../src/racing/snowKinds';
import { stillOf } from '../../src/ui/Still';

/** Weathers that turn a road into another place have a picture of their own. */
const SNOW = ['first-snow', 'snow-night', 'snow-dusk', 'snow-storm'].map((weather) => `oquyho-${weather}`);
const FOLDER = new URL('../../src/ui/stills/', import.meta.url);

describe('the picture of each place', () => {
  it.each([...TRACKS.map((track) => track.id), ...SNOW])('%s has one, small enough to be there at once', (id) => {
    expect(stillOf(id)).toContain(`${id}.webp`);
    expect(statSync(new URL(`${id}.webp`, FOLDER)).size).toBeLessThan(200_000);
    expect(readFileSync(new URL(`${id}.webp`, FOLDER)).subarray(8, 12).toString()).toBe('WEBP');
  });

  it('every kind of day in the snow has the one of its own light', () => {
    for (const kind of SNOW_KINDS) expect(stillOf(SNOW_PLACE.trackId, weatherOfKind(kind))).toContain(`oquyho-${weatherOfKind(kind)}.webp`);
    expect(stillOf('haivan', 'first-snow')).toContain('haivan.webp');
  });

  it('there are no others', () => {
    expect(readdirSync(FOLDER).filter((name) => !name.startsWith('.')).sort()).toEqual([...TRACKS.map((track) => track.id), ...SNOW].map((name) => `${name}.webp`).sort());
    expect(stillOf('nowhere')).toBeNull();
  });
});

describe('the list of tracks', () => {
  it('runs from easy to hard, in the order of the season, because "Next" follows it', () => {
    const cards = TRACKS.map(({ id, difficulty }) => ({ id, difficulty, available: true }) as TrackCard);
    expect(seasonRoute(cards).map((card) => card.id)).toEqual(TRACKS.map((track) => track.id));
  });
});
