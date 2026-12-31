import { describe, expect, it } from 'vitest';
import { pathOf, SNOW_PLACE, TRACKS } from '../../src/config/GameConfig';
import { LANGUAGES, setLanguage } from '../../src/i18n';
import { taskCount, taskDone, taskKey, tasksOfDay, type DayTask } from '../../src/racing/dayTasks';
import { RULES } from '../../src/racing/duel';
import { FROM, HARD_RULES, HARD_TASKS } from '../../src/racing/hardTasks';
import { dayOf, drawOfDay, layOut, secondsToNewSnow } from '../../src/racing/SnowHunt';
import { kindOfDay } from '../../src/racing/snowKinds';
import { taskText } from '../../src/ui/TaskList';

const path = pathOf(TRACKS.find((track) => track.id === SNOW_PLACE.trackId)!);
const days = Array.from({ length: 400 }, (_, i) => dayOf(new Date(Date.parse('2026-12-31') + i * 864e5)));

describe('the three tasks of a day', () => {
  it('are three different things, and none comes twice running', () => {
    let before: readonly DayTask[] = [];
    for (const day of days) {
      const tasks = tasksOfDay(day);
      expect(new Set(tasks.map((task) => task.id)).size, day).toBe(3);
      tasks.forEach((task, i) => before[i] && expect(taskKey(task), day).not.toBe(taskKey(before[i])));
      expect(tasksOfDay(day)).toEqual(tasks);
      before = tasks;
    }
  });

  it('can be done on the snow of every day, with something to spare', () => {
    for (const day of days) {
      const { piles, trails, slides } = layOut(path, drawOfDay(day), kindOfDay(day));
      const there: Partial<Record<DayTask['id'], number>> = {
        heaps: piles.filter((p) => p.kind !== 'rock' && p.kind !== 'ice').length / 2,
        treasures: piles.filter((p) => p.kind === 'gold').length - 1,
        trails: trails.length,
        dodge: slides.length - 2,
      };
      for (const { id, need } of tasksOfDay(day)) if (there[id] !== undefined) expect(there[id], `${day} ${id}`).toBeGreaterThanOrEqual(need);
    }
  });

  it('end with what was found by driving the snow of that day', () => {
    const third = HARD_TASKS.map((_, i) => taskKey(tasksOfDay(dayOf(new Date(Date.parse(FROM) + i * 864e5)))[2]));
    expect(third).toEqual(HARD_TASKS);
    // Another layout, other numbers: run tools/snow-hunt.ts hard again.
    expect(HARD_RULES).toBe(RULES);
    // The day before the first of them keeps its own.
    expect(taskKey(tasksOfDay('2027-01-01')[2])).toBe('dodge15');
  });

  it('are done with the number that was asked for', () => {
    const run = { opened: 15, finds: ['khen', 'li-xi'], trails: 3, dodged: 4, points: 7999, multiplier: 4, treasures: 2, avalanche: 'buried', saola: false } as const;
    const done = (id: DayTask['id'], need: number): boolean => taskDone({ id, need }, run);
    expect([done('heaps', 15), done('things', 2), done('trails', 3), done('chain', 4), done('treasures', 2)]).toEqual([true, true, true, true, true]);
    expect([done('heaps', 16), done('dodge', 5), done('points', 8000), done('escape', 1), done('saola', 1)]).toEqual([false, false, false, false, false]);
    // The pause page says how far each one has come.
    expect([taskCount({ id: 'dodge', need: 5 }, run), taskCount({ id: 'points', need: 8000 }, run), taskCount({ id: 'things', need: 9 }, run)]).toEqual([4, 7999, 2]);
  });

  it('are followed by others, of which one can be told on the next morning', () => {
    for (let hour = 0; hour < 48; hour++) {
      const now = new Date(Date.parse('2027-01-05T00:20:00Z') + hour * 3600e3);
      const then = new Date(now.getTime() + secondsToNewSnow(now) * 1000);
      expect(then.getHours()).toBe(10);
      expect(dayOf(then) > dayOf(now)).toBe(true);
      expect(then.getTime() - now.getTime()).toBeLessThanOrEqual(48 * 3600e3);
    }
  });

  it('are said in a few words in every language', () => {
    for (const { value } of LANGUAGES) {
      setLanguage(value);
      for (const day of days.slice(0, 60)) for (const task of tasksOfDay(day)) expect(taskText(task).length, taskText(task)).toBeLessThan(32);
    }
    setLanguage('en');
  });
});
