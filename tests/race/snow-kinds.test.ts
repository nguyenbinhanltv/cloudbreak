import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { weatherById } from '../../src/config/WeatherPresets';
import { en } from '../../src/i18n/en';
import { vi } from '../../src/i18n/vi';
import { AVALANCHE, drawOfDay, layOut, MOST_SLIDES, SLIDE_HALF, SLIDE_TIME, slideEdge } from '../../src/racing/SnowHunt';
import { anyKind, kindOfDay, SNOW_KINDS, weatherOfKind } from '../../src/racing/snowKinds';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);
const dayAfter = (n: number): string => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);

describe('the kind of a day', () => {
  it('comes from the day alone, never twice in a row, and each of them within eleven days', () => {
    const year = Array.from({ length: 400 }, (_, n) => kindOfDay(dayAfter(n)));
    for (let n = 1; n < year.length; n++) expect(year[n], dayAfter(n)).not.toBe(year[n - 1]);
    for (let n = 0; n + 11 <= year.length; n++) expect(new Set(year.slice(n, n + 11)).size, dayAfter(n)).toBe(SNOW_KINDS.length);
    expect(new Set(Array.from({ length: 20 }, (_, r) => year.slice(3 + r * 6, 9 + r * 6).join())).size).toBeGreaterThan(15);
  });

  it('leaves the days before it existed as they were', () => {
    for (const day of ['2026-12-30', '2026-12-31', 'nonsense', '']) expect(kindOfDay(day)).toBe('first');
  });

  it('has a name, a line about it and a snowy sky', () => {
    for (const kind of SNOW_KINDS) {
      expect(weatherById(weatherOfKind(kind)).id).toBe(weatherOfKind(kind));
      expect(weatherById(weatherOfKind(kind)).snow).toBeTruthy();
      for (const { snow } of [en, vi]) expect(snow.kinds[kind].name.length * snow.kinds[kind].about.length).toBeGreaterThan(0);
    }
  });

  it('can be drawn under the same sky, so that the next run starts at once', () => {
    const drawn = new Set(Array.from({ length: 50 }, (_, i) => anyKind('gold', () => i / 50)));
    expect(drawn.size).toBeGreaterThan(2);
    for (const kind of drawn) expect(weatherOfKind(kind)).toBe(weatherOfKind('gold'));
    expect(anyKind('night', () => 0.99)).toBe('night');
    expect(new Set(Array.from({ length: 50 }, (_, i) => anyKind(undefined, () => i / 50))).size).toBe(SNOW_KINDS.length);
  });

  it.each(SNOW_KINDS)('is fair: %s', (kind) => {
    for (let day = 0; day < 40; day++) {
      const { piles, trails, slides } = layOut(path, drawOfDay(`k${day}`), kind);
      expect(piles.length).toBeGreaterThan(50);
      expect(slides.length).toBeLessThanOrEqual(MOST_SLIDES);
      expect(piles.filter((p) => p.kind !== 'rock' && p.kind !== 'ice').length).toBeGreaterThan(piles.length * 0.55);
      for (const p of piles) if (p.kind === 'rock') expect(piles.filter((q) => q !== p && q.kind === 'rock' && Math.abs(q.s - p.s) < 12)).toHaveLength(0);
      for (const slide of slides) {
        for (const p of piles) expect(Math.abs(p.s - slide.s)).toBeGreaterThan(SLIDE_HALF);
        for (const t of trails) expect(slide.s + SLIDE_HALF < t.from || slide.s - SLIDE_HALF > t.to).toBe(true);
        expect(slide.early).toBe(slide.s < AVALANCHE.wakes || slide.s > AVALANCHE.ends);
        const edge = slideEdge(path, { ...slide, age: SLIDE_TIME });
        expect(edge + path.lookup(path.halfLeft, slide.s)).toBeGreaterThan(slide.early ? 4.6 : 2.6);
      }
      for (const [i, t] of trails.entries()) if (i) expect(t.from).toBeGreaterThan(trails[i - 1].to + 20);
    }
  });

  it('is what its name says', () => {
    const count = (kind: (typeof SNOW_KINDS)[number]) => {
      const all = Array.from({ length: 40 }, (_, day) => layOut(path, drawOfDay(`k${day}`), kind));
      const sum = (f: (l: (typeof all)[number]) => number): number => all.reduce((n, l) => n + f(l), 0) / all.length;
      return { golds: sum((l) => l.piles.filter((p) => p.kind === 'gold').length), stirs: sum((l) => l.slides.filter((s) => s.early).length), trails: sum((l) => l.trails.length) };
    };
    const plain = count('first');
    expect(count('gold').golds).toBeGreaterThan(plain.golds * 1.8);
    expect(count('restless').stirs).toBeGreaterThan(plain.stirs * 2.5);
    expect(count('trails').trails).toBe(plain.trails + 3);
    expect(count('night')).toEqual(plain);
  });
});
