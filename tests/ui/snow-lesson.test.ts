import { describe, expect, it } from 'vitest';
import { pathOf, SNOW_PLACE, TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import type { RaceSnapshot } from '../../src/core/types';
import { LANGUAGES, setLanguage, t } from '../../src/i18n';
import { layOut, SnowHunt } from '../../src/racing/SnowHunt';
import { DriftLesson } from '../../src/ui/DriftLesson';
import { SNOW_LESSONS, SnowLesson, toTeach } from '../../src/ui/SnowLesson';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { DT, Recorder } from '../../tools/sim-kit';

function store(first?: string): { value: string | null; getItem(): string | null; setItem(_: string, v: string): void } {
  return { value: first ?? null, getItem() { return this.value; }, setItem(_, v) { this.value = v; } };
}

const path = pathOf(TRACKS.find((track) => track.id === SNOW_PLACE.trackId)!);

/** Drives through the snow of `seed` in one lane, getting faster, and returns what was explained where and for how long. */
function drive(lesson: SnowLesson, seed: number, to: number, drift?: DriftLesson): { name: string; s: number; seconds: number }[] {
  const car = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events: new Recorder(), wetnessAt: () => 0 });
  const hunt = new SnowHunt(path, new Recorder(), car, seed, () => 30);
  const shown: { name: string; s: number; seconds: number }[] = [];
  let was: string | null = null;
  lesson.restart();
  for (let time = 0, s = 60, speed = 0; s < to; time += DT) {
    speed = Math.min(32, speed + 6 * DT);
    s += speed * DT;
    car.reset(s, 1.2, speed);
    hunt.update(DT, time);
    const now = { phase: 'racing', distance: s, speedKmh: speed * 3.6, drifting: false, wrongWay: false, hunt: hunt.snapshot } as RaceSnapshot;
    const line = drift ? toTeach(now, DT, lesson, drift) : lesson.update(now, DT);
    if (line && line !== was) shown.push({ name: line, s, seconds: 0 });
    if (line) shown[shown.length - 1].seconds += DT;
    was = line;
  }
  return shown;
}

describe('the lessons in the snow', () => {
  it('explain every thing once, shortly before it comes, and never again', () => {
    for (let seed = 0; seed < 12; seed++) {
      const memory = store();
      const shown = drive(new SnowLesson(memory), seed, 2400);
      expect(new Set(shown.map((l) => l.name)).size).toBe(shown.length);
      expect(shown.length).toBeGreaterThanOrEqual(4);
      expect(shown[0].name).toBe('gift');
      expect(shown[0].s).toBeLessThan(125);
      for (const { name, seconds } of shown) if (name !== 'double') expect(seconds).toBeGreaterThan(1.8);
      const { piles, trails } = layOut(path, seed);
      const stone = shown.find((l) => l.name === 'rock')!;
      expect(piles.some((p) => p.kind === 'rock' && p.s > stone.s + 30 && p.s < stone.s + 115)).toBe(true);
      const prints = shown.find((l) => l.name === 'trail')!;
      expect(trails.some((r) => r.from > prints.s + 30 && r.from < prints.s + 115)).toBe(true);
      // A later visit has nothing left to say about those.
      const again = drive(new SnowLesson(memory), seed + 100, 2400).map((l) => l.name);
      for (const { name } of shown) expect(again).not.toContain(name);
    }
  });

  it('leave the drift for later, and then say it once in a run', () => {
    const points = Array.from({ length: 430 }, (_, i): [number, number] => [path.lookup(path.x, i * 10), path.lookup(path.z, i * 10)]);
    let drifts = 0;
    for (let seed = 0; seed < 12; seed++) {
      const drift = new DriftLesson(null);
      drift.setRoad({ points, start: 0 });
      const names = drive(new SnowLesson(null), seed, 2400, drift).map((l) => l.name);
      expect(new Set(names).size, names.join()).toBe(names.length);
      if (!names.includes('drift')) continue;
      drifts++;
      for (const name of ['gift', 'trail', 'rock', 'ice']) expect(names.indexOf(name), names.join()).toBeLessThan(names.indexOf('drift'));
    }
    expect(drifts).toBeGreaterThan(6);
    // On the next run somebody who knows the snow hears of the drift at its first good bend.
    const drift = new DriftLesson(null);
    drift.setRoad({ points, start: 0 });
    expect(drive(new SnowLesson(store('gift,trail,rock,ice,double')), 3, 2400, drift).map((l) => l.name)).toEqual(['drift']);
  });

  it('begin anew when the player wants to see them again', () => {
    const lesson = new SnowLesson(store(SNOW_LESSONS.join(',')));
    expect(drive(lesson, 1, 1500)).toEqual([]);
    lesson.again();
    expect(drive(lesson, 1, 1500).length).toBeGreaterThan(2);
  });

  it('introduce the car of the best run when there is one, after what is more urgent', () => {
    const lesson = new SnowLesson(null);
    const at = (lead: number | null, rock: number): RaceSnapshot =>
      ({ phase: 'racing', speedKmh: 100, wrongWay: false, hunt: { gap: null, fled: null, leaps: false, buried: false, multiplier: 1, lead, ahead: { gift: 400, rock, ice: 400, trail: 400 } } }) as RaceSnapshot;
    expect(lesson.update(at(null, 400), DT)).toBeNull();
    expect(lesson.update(at(-50, 60), DT)).toBe('rock');
    lesson.restart();
    expect(lesson.update(at(-50, 400), DT)).toBe('ghost');
  });

  it('say nothing with an avalanche behind the car, on other roads, or without a place to remember', () => {
    const lesson = new SnowLesson(null);
    const at = (hunt: unknown): RaceSnapshot => ({ phase: 'racing', speedKmh: 100, wrongWay: false, hunt }) as RaceSnapshot;
    const ahead = { gift: 60, rock: 60, ice: 60, trail: 60 };
    expect(lesson.update(at(null), DT)).toBeNull();
    const calm = { gap: null, fled: null, leaps: false, buried: false, multiplier: 1, ahead };
    expect(lesson.update(at({ ...calm, gap: 30, multiplier: 2 }), DT)).toBeNull();
    // Nor while it still rolls out behind somebody who got away, or with a dragon in the air.
    expect(lesson.update(at({ ...calm, fled: 40 }), DT)).toBeNull();
    expect(lesson.update(at({ ...calm, leaps: true }), DT)).toBeNull();
    expect(lesson.update(at(calm), DT)).toBe('rock');
  });

  it('are short enough to be read at speed, in every language', () => {
    for (const { value } of LANGUAGES) {
      setLanguage(value);
      for (const name of SNOW_LESSONS) expect(t.snow.lessons[name].split(/\s+/).length, t.snow.lessons[name]).toBeLessThan(7);
    }
  });
});
