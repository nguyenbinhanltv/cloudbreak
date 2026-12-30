import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import type { TrackCard } from '../../src/core/types';
import { seasonRoute } from '../../src/racing/Championship';
import { stillOf } from '../../src/ui/Still';

const FOLDER = new URL('../../src/ui/stills/', import.meta.url);

describe('the picture of each place', () => {
  it.each(TRACKS.map((track) => track.id))('%s has one, small enough to be there at once', (id) => {
    expect(stillOf(id)).toContain(`${id}.webp`);
    expect(statSync(new URL(`${id}.webp`, FOLDER)).size).toBeLessThan(200_000);
    expect(readFileSync(new URL(`${id}.webp`, FOLDER)).subarray(8, 12).toString()).toBe('WEBP');
  });

  it('there are no others', () => {
    expect(readdirSync(FOLDER).filter((name) => !name.startsWith('.')).sort()).toEqual(TRACKS.map((track) => `${track.id}.webp`).sort());
    expect(stillOf('nowhere')).toBeNull();
  });
});

describe('the list of tracks', () => {
  it('runs from easy to hard, in the order of the season, because "Next" follows it', () => {
    const cards = TRACKS.map(({ id, difficulty }) => ({ id, difficulty, available: true }) as TrackCard);
    expect(seasonRoute(cards).map((card) => card.id)).toEqual(TRACKS.map((track) => track.id));
  });
});
