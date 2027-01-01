import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { readDuel, RULES, snowOf, writeDuel, type Snow } from '../../src/racing/duel';
import { AVALANCHE, drawOfDay, layOut, LUNGE, MOST, NARROW, POINTS, SAOLA, SECOND, TRAILS_NEEDED } from '../../src/racing/SnowHunt';
import { kindOfDay, SNOW_KINDS } from '../../src/racing/snowKinds';
import { RoadPath } from '../../src/world/RoadPath';

const NOW = new Date('2027-01-05T10:00:00Z');
const read = (code: string | null) => readDuel(code, NOW);

describe('the link of a challenge', () => {
  it('brings back the snow and the points', () => {
    const snows: Snow[] = [{ day: '2026-12-31' }, { day: '2027-01-05' }, ...SNOW_KINDS.map((kind, i) => ({ draw: [0, 1, 999_999_999, 4_294_967_295, 77, 123_456, 2_027][i], kind }))];
    for (const snow of snows) for (const points of [1, 9_840, 100_000]) expect(read(writeDuel(snow, points))).toEqual({ points, marks: null, snow });
  });

  it('brings back what the friend had at every mark of the road', () => {
    // Nothing for a while, single things, a gold heap at the highest multiplier, and more than one sign can hold.
    const marks = Array.from({ length: 84 }, (_, i) => (i < 3 ? 0 : i * 250)).map((points, i) => points + (i > 20 ? 2_000 : 0) + (i > 60 ? 9_150 : 0));
    const code = writeDuel({ day: '2027-01-05' }, 33_333, marks);
    expect(read(code)).toEqual({ points: 33_333, marks, snow: { day: '2027-01-05' } });
    expect(encodeURIComponent(code)).toBe(code);
    expect(`https://cloudbreak.alandev.io.vn/?duel=${code}`.length).toBeLessThan(250);
    expect(read(code.replace('-', '-d'))).toBeNull();
    for (let i = 0; i < code.length; i++) expect(read(code.slice(0, i) + (code[i] === '7' ? '8' : '7') + code.slice(i + 1)), `changed at ${i}`).toBeNull();
  });

  it('still opens the links that were sent before there were marks and before the snowman', () => {
    expect(readDuel('1-dt-4c7-egzk', new Date('2027-01-05T10:00:00Z'))).toEqual({ points: 5623, marks: null, snow: { day: '2026-12-30' } });
  });

  it('is short, and safe in an address', () => {
    for (const snow of [{ day: '2027-01-05' }, { draw: 4_294_967_295, kind: 'dusk' }] as Snow[]) {
      const code = writeDuel(snow, 54_321);
      expect(code.length).toBeLessThan(24);
      expect(encodeURIComponent(code)).toBe(code);
    }
  });

  it('is nothing when it was cut off, mixed up or made up', () => {
    const code = writeDuel({ day: '2027-01-05' }, 12_340);
    expect(read(code)).not.toBeNull();
    for (let i = 0; i < code.length; i++) {
      expect(read(code.slice(0, i)), `cut at ${i}`).toBeNull();
      const other = code[i] === '7' ? '8' : '7';
      expect(read(code.slice(0, i) + other + code.slice(i + 1)), `changed at ${i}`).toBeNull();
    }
    for (const text of [null, '', ' ', 'constructor', '<img src=x>', '1-d0-1-0000', `${code} `, `${code}-1`, '9'.repeat(5000)]) expect(read(text)).toBeNull();
  });

  it('takes no points that nobody can have, and no snow that has not fallen', () => {
    expect(read(writeDuel({ day: '2027-01-05' }, 100_001))).toBeNull();
    expect(read(writeDuel({ day: '2027-01-05' }, 0))).toBeNull();
    expect(read(writeDuel({ day: '2027-01-06' }, 500))).not.toBeNull();
    expect(read(writeDuel({ day: '2027-01-12' }, 500))).toBeNull();
    expect(JSON.parse(readFileSync('run/rundot/leaderboard.config.json', 'utf8')).maxScore).toBe(100_000);
  });

  it('says so when it was made with other rules', () => {
    expect(read(writeDuel({ day: '2027-01-05' }, 500, null, RULES + 1))).toEqual({ points: 500, marks: null, snow: null });
    // Restless days have a second avalanche since rules 4, and since rules 6 a dragon brings points. All other snow is what it was.
    expect(kindOfDay('2027-01-04')).toBe('restless');
    for (const [snow, stays] of [[{ day: '2027-01-04' }, false], [{ day: '2027-01-05' }, true], [{ draw: 5, kind: 'restless' }, false], [{ draw: 5, kind: 'night' }, true]] as const) {
      expect(read(writeDuel(snow, 500, null, 3))!.snow).toEqual(stays ? snow : null);
      expect(read(writeDuel(snow, 500, null, 4))!.snow).toEqual(snow);
    }
  });

  it('is the snow of the day on its own day, and the same snow without the day afterwards', () => {
    expect(snowOf({ day: '2027-01-05' }, '2027-01-05')).toEqual({ daily: '2027-01-05' });
    expect(snowOf({ day: '2027-01-05' }, '2027-01-06')).toEqual({ draw: drawOfDay('2027-01-05'), kind: kindOfDay('2027-01-05') });
    expect(snowOf({ draw: 5, kind: 'gold' }, '2027-01-06')).toEqual({ draw: 5, kind: 'gold' });
  });

  /** A link of today has to open today's snow tomorrow. What this sums up may only change together with `RULES`. */
  it('has a new number when the snow or the points are not what they were', () => {
    const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);
    const text = JSON.stringify([
      [1, 2, 3, 999, 123_456_789].flatMap((seed) => SNOW_KINDS.map((kind) => layOut(path, seed, kind))),
      Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)).map((day) => [drawOfDay(day), kindOfDay(day)]),
      POINTS, MOST, TRAILS_NEEDED, AVALANCHE, LUNGE, NARROW, SAOLA, SECOND,
    ], (_, value) => (typeof value === 'number' ? Number(value.toFixed(2)) : value));
    const mark = [...text].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
    expect([RULES, mark], 'the snow or its points have changed: raise RULES in src/racing/duel.ts by one and write the new mark here').toEqual([6, 2320100428]);
  });
});
