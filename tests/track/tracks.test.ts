import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCatalog, TRACKS } from '../../src/config/GameConfig';
import { WEATHERS } from '../../src/config/WeatherPresets';
import { hasWorld, loadWorld } from '../../src/tracks/worlds';
import { RoadPath } from '../../src/world/RoadPath';
import { trackProblems } from '../../tools/track-rules';

describe('the list of tracks', () => {
  it('names every track once, and shows a plan only of those that are open', () => {
    const ids = TRACKS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const { tracks } = buildCatalog();
    expect(tracks.map((t) => t.id)).toEqual(ids);
    for (const [i, card] of tracks.entries()) {
      expect(card.available).toBe(TRACKS[i].available);
      expect(card.outline.length > 0).toBe(card.available);
      expect(card.weather).toBe(TRACKS[i].weather);
    }
    // For work on it, a track is open as soon as it has a world.
    for (const card of buildCatalog(hasWorld).tracks) expect(card.available).toBe(hasWorld(card.id));
  });
});

describe.each(TRACKS.map((def) => [def.id, def] as const))('%s', (id, def) => {
  const path = new RoadPath(def);

  it('keeps the rules every road has to keep', () => {
    expect(trackProblems(def, path)).toEqual([]);
  });

  it('banks into its bends', () => {
    for (let s = path.sMin; s <= path.sMax; s += 3) {
      const c = path.lookup(path.curvature, s);
      // Left bend (positive curvature): the right side is the outside and has to be higher.
      if (Math.abs(c) > 0.006) expect(Math.sign(path.lookup(path.bank, s)), `s ${s}`).toBe(Math.sign(c));
    }
  });

  it('finds the barrier its list names, before, on and behind the road', () => {
    // Off the whole metres as well: a run may begin anywhere.
    for (const side of ['left', 'right'] as const) for (let s = path.sMin - 20; s <= path.sMax + 20; s += 0.37) {
      const first = def.barriers.find((b) => b.side === side && s >= b.from && s < b.to);
      if (path.barrierAt(s, side) !== (first?.kind ?? 'parapet')) expect.fail(`${side} ${s}`);
    }
  });

  it('knows its weather', () => {
    expect(WEATHERS.map((w) => w.id as string)).toContain(def.weather);
  });

  it.runIf(def.available)('is complete: a world, an intro, tips, medals', () => {
    expect(hasWorld(id)).toBe(true);
    expect(def.intro.length).toBeGreaterThan(0);
    expect(def.tips?.length ?? 0).toBeGreaterThan(0);
    const { gold, silver, bronze } = def.medals;
    expect(gold).toBeLessThan(silver);
    expect(silver).toBeLessThan(bronze);
  });

  it.runIf(existsSync(`src/tracks/${id}/world.ts`))('has a world that speaks of its own zones', async () => {
    const world = await loadWorld(id);
    const zones = def.zones.map((z) => z.id);
    for (const zone of Object.keys(world.sound.zones ?? {})) expect(zones).toContain(zone);
    for (const point of world.sound.points ?? []) {
      expect(point.s).toBeGreaterThanOrEqual(path.sMin);
      expect(point.s).toBeLessThanOrEqual(path.sMax);
    }
  });
});
