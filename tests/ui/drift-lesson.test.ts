import { describe, expect, it } from 'vitest';
import { pathOf, TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import type { RaceSnapshot } from '../../src/core/types';
import { bendsOf, DriftLesson } from '../../src/ui/DriftLesson';
import { drivingTip } from '../../src/ui/text';
import { LANGUAGES, setLanguage, t } from '../../src/i18n';

function store(first?: string): { value: string | null; getItem(): string | null; setItem(_: string, v: string): void } {
  return { value: first ?? null, getItem() { return this.value; }, setItem(_, v) { this.value = v; } };
}

function roadOf(def: (typeof TRACKS)[number]): { points: [number, number][]; start: number } {
  const path = pathOf(def);
  const points: [number, number][] = [];
  for (let s = -40; s <= def.length + 60; s += 10) points.push([path.lookup(path.x, s), path.lookup(path.z, s)]);
  return { points, start: -40 };
}

const at = (distance: number, more: Partial<RaceSnapshot> = {}): RaceSnapshot =>
  ({ phase: 'racing', distance, speedKmh: 144, drifting: false, wrongWay: false, ...more }) as RaceSnapshot;

/** Drives the road at a constant 40 m/s and returns the stations at which the line appears. */
function drive(lesson: DriftLesson, length: number, more: Partial<RaceSnapshot> = {}): number[] {
  const shown: number[] = [];
  let was = false;
  for (let s = 0; s < length; s += 40 / 60) {
    const on = lesson.update(at(s, more), 1 / 60);
    if (on && !was) shown.push(s);
    was = on;
  }
  return shown;
}

describe('the drift lesson', () => {
  it.each(TRACKS.map((def) => [def.id, def] as const))('speaks before a real bend on %s, a few times in a race', (_, def) => {
    const lesson = new DriftLesson(null);
    const road = roadOf(def);
    lesson.setRoad(road);
    const bends = bendsOf(road.points, road.start);
    const shown = drive(lesson, def.length);
    expect(shown.length).toBeGreaterThan(1);
    expect(shown.length).toBeLessThanOrEqual(4);
    for (const s of shown) expect(bends.some((bend) => bend - s > 40 && bend - s < 80)).toBe(true);
  });

  it('is over with the first drift, for good', () => {
    const memory = store();
    const lesson = new DriftLesson(memory);
    const road = roadOf(TRACKS[0]);
    lesson.setRoad(road);
    const [first] = drive(lesson, 1200);
    lesson.restart();
    expect(lesson.update(at(first), 0.01)).toBe(true);
    lesson.learnt();
    expect(lesson.update(at(first), 0.01)).toBe(false);
    lesson.restart();
    expect(drive(lesson, 3600)).toEqual([]);
    const later = new DriftLesson(memory);
    later.setRoad(road);
    expect(later.open).toBe(false);
    expect(drive(later, 3600)).toEqual([]);
  });

  it('gives up on a driver who does not want to drift', () => {
    const memory = store();
    let lines = 0;
    for (let race = 0; race < 20; race++) {
      const lesson = new DriftLesson(memory);
      lesson.setRoad(roadOf(TRACKS[0]));
      lines += drive(lesson, 3600).length;
    }
    expect(lines).toBe(12);
  });

  it('keeps quiet below the speed a drift needs, during a drift, before the start, after the finish and before an avalanche', () => {
    for (const more of [{ speedKmh: 60 }, { drifting: true }, { phase: 'countdown' }, { phase: 'finished' }, { wrongWay: true }, { hunt: { gap: 40 } }] as Partial<RaceSnapshot>[]) {
      const lesson = new DriftLesson(null);
      lesson.setRoad(roadOf(TRACKS[0]));
      expect(drive(lesson, 3600, more)).toEqual([]);
    }
    for (const car of VEHICLES) expect(car.tuning.drift.minSpeed * 3.6).toBeLessThan(80);
  });

  it('survives a store that is forbidden or damaged', () => {
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    const lesson = new DriftLesson(broken);
    expect(lesson.open).toBe(true);
    lesson.learnt();
    expect(lesson.open).toBe(false);
    for (const value of ['x', '-3', '99']) expect(new DriftLesson(store(value)).open).toBe(true);
  });
});

describe('what a beginner reads', () => {
  it.each(LANGUAGES.map((l) => l.value))('names the button once in the line over the road, and explains drift and boost first while loading (%s)', (language) => {
    setLanguage(language);
    expect(t.race.howToDrift.split('{key}')).toHaveLength(2);
    const own = TRACKS[0].tips!;
    const beginner = [0, 1, 2].map((turn) => drivingTip(own, turn, true));
    expect(beginner.slice(0, 2)).toEqual(t.tips.slice(0, 2));
    expect(beginner[0].toLowerCase()).toContain('drift');
    expect(beginner[2]).toBe(own[0][language]);
    expect(drivingTip(own, 0)).toBe(own[0][language]);
    // Nothing is lost and nothing comes twice.
    const all = Array.from({ length: own.length + t.tips.length }, (_, turn) => drivingTip(own, turn, true));
    expect(new Set(all).size).toBe(all.length);
    // What only counts in a race against others is only told there.
    const read = (rivals: boolean): string[] => Array.from({ length: 40 }, (_, turn) => drivingTip(own, turn, false, rivals));
    expect(read(true)).toContain(t.featureTips.slipstream);
    expect(read(false)).not.toContain(t.featureTips.slipstream);
    expect(read(false)).not.toContain(t.featureTips.tyres);
    for (const tip of read(true)) expect(tip).not.toContain('{');
    setLanguage('en');
  });
});
