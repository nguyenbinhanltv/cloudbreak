import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import type { Side } from '../../src/tracks/types';
import { clearStretch, findBends, layOutRoadside, nearestTo } from '../../src/world/landmarks/layout';
import { across, boardStations, runStations } from '../../src/world/landmarks/verge';
import { RoadPath } from '../../src/world/RoadPath';

const RULES = { stones: { s: 400, km: 47, count: -1 as const } };

describe.each(TRACKS.map((t) => [t.id, t] as const))('the derived road furniture of %s', (_, def) => {
  const path = new RoadPath(def);
  const bends = findBends(path);
  const set = layOutRoadside(path, RULES);

  it('is the same every time', () => {
    expect(layOutRoadside(path, RULES)).toEqual(set);
  });

  it('leaves time to read one sign before the next', () => {
    set.signs.slice(1).forEach((sign, i) => expect(sign.s - set.signs[i].s).toBeGreaterThanOrEqual(35));
  });

  it('announces every hairpin in time', () => {
    for (const b of bends.filter((x) => x.turn > 110 && x.radius < 62 && x.from > 200)) {
      const letter = b.dir === 'L' ? 'a' : 'b';
      const ahead = set.signs.filter((sign) => sign.sign.endsWith(`${letter}`) && sign.sign.startsWith('w20')).map((sign) => b.from - sign.s);
      expect(ahead.some((m) => m >= 60 && m <= 140), `hairpin at ${b.from}`).toBe(true);
    }
  });

  it('puts the arrows on the outside, red ones where it is tight', () => {
    expect(set.curves.length).toBeGreaterThan(0);
    for (const row of set.curves) {
      const middle = (row.from + row.to) / 2;
      const bend = bends.find((b) => middle >= b.from && middle <= b.to)!;
      expect(row.side).toBe(bend.dir === 'L' ? 'right' : 'left');
      expect(!!row.red).toBe(bend.radius < 90);
    }
  });

  it('puts mirrors opposite the wall that hides the bend, clear of boards and poles', () => {
    for (const { s, side } of set.mirrors) {
      expect(path.wallHeight(s, across(side))).toBeGreaterThan(0.6);
      for (const row of set.curves) if (row.side === side) for (const b of boardStations(row)) expect(Math.abs(b - s)).toBeGreaterThan(3);
      for (const pole of set.lines.flat()) if (pole.side === side) expect(Math.abs(pole.s - s)).toBeGreaterThan(3.9);
    }
  });

  it('keeps the poles out of the views and close enough for their wires', () => {
    const views = def.views ?? [];
    for (const line of set.lines) {
      line.forEach((pole, i) => {
        expect(views.some((v) => v.side === pole.side && pole.s > v.from && pole.s < v.to), `pole at ${pole.s} ${pole.side}`).toBe(false);
        if (i) expect(pole.s - line[i - 1].s).toBeLessThanOrEqual(43);
        // Wires cross the road only where nobody looks into the open.
        if (i && line[i - 1].side !== pole.side) expect(views.some((v) => v.from < line[i - 1].s && v.to > pole.s && (v.open ?? 1) === 1 && v.side !== pole.side && v.side !== line[i - 1].side)).toBe(false);
      });
    }
  });

  it('counts the stones without a gap in the numbers', () => {
    for (const stone of set.stones) {
      const metres = RULES.stones.km * 1000 - (stone.s - RULES.stones.s);
      if ('km' in stone) expect(stone.km * 1000).toBe(metres);
      else expect(stone.hundred).toBe((metres % 1000) / 100);
    }
    expect(set.stones.filter((stone) => 'km' in stone).length).toBeGreaterThanOrEqual(Math.floor(def.length / 1000) - 1);
  });

  it('has posts only where nothing higher marks the edge, and grates only at walls', () => {
    for (const run of set.posts) for (const s of runStations(run)) expect(path.wallHeight(s, run.side)).toBeLessThan(2);
    for (const run of set.grates) expect(path.wallHeight((run.from + run.to) / 2, run.side)).toBeGreaterThan(0);
  });
});

describe('changing a derived set', () => {
  const path = new RoadPath(TRACKS.find((t) => t.id === 'vinhhy')!);

  it('leaves out whole parts and spares stretches', () => {
    const spare = { from: 1700, to: 1800, side: 'right' as Side };
    const set = layOutRoadside(path, { ...RULES, without: ['lines', 'flags'], spare: [spare] });
    expect(set.lines).toEqual([]);
    expect(set.flags).toEqual([]);
    const all = layOutRoadside(path, RULES);
    expect(all.curves.length).toBeGreaterThan(0);
    for (const row of set.curves) if (row.side === 'right') expect(boardStations(row).some((s) => s >= spare.from && s <= spare.to)).toBe(false);
    for (const stone of set.stones) if ((stone.side ?? 'right') === 'right') expect(stone.s >= spare.from && stone.s <= spare.to).toBe(false);
  });

  it('cuts a power line in two where a stretch is cleared', () => {
    const set = layOutRoadside(path, RULES);
    const lines = set.lines.length;
    const pole = set.lines[0][10];
    clearStretch(set, { from: pole.s - 1, to: pole.s + 1 });
    expect(set.lines.length).toBe(lines + 1);
  });

  it('finds the nearest thing', () => {
    expect(nearestTo([{ s: 10 }, { s: 50 }, { s: 90 }], 60)).toEqual({ s: 50 });
    expect(nearestTo([], 60)).toBeUndefined();
  });
});
