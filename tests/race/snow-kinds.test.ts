import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CinematicCamera } from '../../src/camera/CinematicCamera';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { weatherById } from '../../src/config/WeatherPresets';
import type { VehicleTelemetry } from '../../src/core/types';
import { en } from '../../src/i18n/en';
import { vi } from '../../src/i18n/vi';
import { AVALANCHE, drawOfDay, layOut, MOST_SLIDES, SECOND, SLIDE_HALF, SLIDE_TIME, slideEdge } from '../../src/racing/SnowHunt';
import { anyKind, kindOfDay, SNOW_KINDS, weatherOfKind } from '../../src/racing/snowKinds';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);
const dayAfter = (n: number): string => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);

describe('the kind of a day', () => {
  it('comes from the day alone, never twice in a row, and each of them within thirteen days', () => {
    const year = Array.from({ length: 400 }, (_, n) => kindOfDay(dayAfter(n)));
    for (let n = 1; n < year.length; n++) expect(year[n], dayAfter(n)).not.toBe(year[n - 1]);
    for (let n = 3; n + 13 <= year.length; n++) expect(new Set(year.slice(n, n + 13)).size, dayAfter(n)).toBe(SNOW_KINDS.length);
    expect(new Set(Array.from({ length: 20 }, (_, r) => year.slice(3 + r * 7, 10 + r * 7).join())).size).toBeGreaterThan(15);
  });

  it('leaves the days before it existed as they were', () => {
    for (const day of ['2026-12-30', '2026-12-31', 'nonsense', '']) expect(kindOfDay(day)).toBe('first');
    // What was played before there were storms.
    expect(['2027-01-01', '2027-01-02', '2027-01-03'].map(kindOfDay)).toEqual(['restless', 'dusk', 'night']);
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
        const chased = (kind === 'restless' ? [AVALANCHE, SECOND] : [AVALANCHE]).some(({ wakes, ends }) => slide.s > wakes && slide.s < ends);
        expect(slide.early).toBe(!chased);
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
    // A storm takes the view, not the presents.
    expect(count('storm')).toEqual(plain);
    expect(weatherById(weatherOfKind('storm')).snow!.gale).toBe(1);
  });
});

describe('the opening for somebody in haste', () => {
  it('is over within two and a half seconds', () => {
    const cinematic = new CinematicCamera(new PerspectiveCamera(), path);
    const car = { quaternion: new Quaternion(), position: new Vector3(), spec: VEHICLES[0], s: 0 } as unknown as VehicleTelemetry;
    cinematic.playIntro(undefined, true);
    let t = 0;
    while (cinematic.update(0.05, car)) t += 0.05;
    expect(t).toBeGreaterThan(1);
    expect(t).toBeLessThan(2.5);
  });
});

describe('a storm', () => {
  it('leaves out the shots of the opening that would only show white', () => {
    const { intro } = TRACKS.find((t) => t.id === 'oquyho')!;
    const camera = new PerspectiveCamera();
    const lengthOf = (sight?: number): number => {
      const cinematic = new CinematicCamera(camera, path);
      cinematic.playIntro(sight);
      const car = { quaternion: new Quaternion(), position: new Vector3(), spec: VEHICLES[0], s: 0 } as unknown as VehicleTelemetry;
      let t = 0;
      while (cinematic.update(0.05, car)) t += 0.05;
      return t;
    };
    const all = lengthOf();
    expect(all).toBeGreaterThan(intro.reduce((sum, shot) => sum + shot.duration, 0) + 3);
    // The one down the tunnel of trees stays.
    expect(all - lengthOf(200)).toBeCloseTo(intro[0].duration + intro[1].duration, 0);
  });
});
