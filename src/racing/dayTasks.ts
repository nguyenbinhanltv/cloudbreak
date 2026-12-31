import type { HuntResults } from '../core/types';
import { FROM, HARD_TASKS } from './hardTasks';
import { kindOfDay, type SnowKind } from './snowKinds';

export type TaskId = 'heaps' | 'things' | 'trails' | 'dodge' | 'points' | 'chain' | 'treasures' | 'escape' | 'saola';

/** Something to do in one run on the snow of the day. */
export interface DayTask {
  id: TaskId;
  need: number;
}

type Counts = Pick<HuntResults, 'opened' | 'finds' | 'trails' | 'dodged' | 'points' | 'multiplier' | 'treasures' | 'avalanche' | 'saola'>;

const COUNT: Record<TaskId, (r: Counts) => number> = {
  heaps: (r) => r.opened, things: (r) => r.finds.length, trails: (r) => r.trails, dodge: (r) => r.dodged, points: (r) => r.points,
  chain: (r) => r.multiplier, treasures: (r) => r.treasures, escape: (r) => Number(r.avalanche === 'escaped'), saola: (r) => Number(r.saola),
};

/**
 * Set with `tools/snow-hunt.ts days`, on the snow of the first sixty days: the first list is done in one run by nearly every
 * beginner, the second by most drivers, the third takes a good one. For the next months hardTasks.ts knows a better number for it.
 */
const EASY: readonly DayTask[] = [{ id: 'heaps', need: 15 }, { id: 'trails', need: 2 }, { id: 'things', need: 6 }, { id: 'dodge', need: 5 }, { id: 'points', need: 5000 }];
const MIDDLE: readonly DayTask[] = [{ id: 'chain', need: 3 }, { id: 'treasures', need: 2 }, { id: 'points', need: 8000 }, { id: 'escape', need: 1 }, { id: 'things', need: 9 }, { id: 'trails', need: 3 }];
const HARD: readonly DayTask[] = [{ id: 'chain', need: 4 }, { id: 'saola', need: 1 }, { id: 'points', need: 10000 }, { id: 'chain', need: 5 }];
/** What only such a day has enough of. */
const OF_KIND: Partial<Record<SnowKind, DayTask>> = { gold: { id: 'treasures', need: 5 }, restless: { id: 'dodge', need: 15 }, trails: { id: 'trails', need: 6 } };

/** What the third task of a day may ask for, the best idea first. */
export function hardIdeas(day: string): readonly TaskId[] {
  const n = Math.floor(Date.parse(day) / 864e5);
  const special = OF_KIND[kindOfDay(day)];
  return [...new Set([...(special ? [special.id] : []), ...HARD.map((_, k) => HARD[(n + k) % HARD.length].id), ...(['treasures', 'things', 'dodge'] as const)])];
}

/** The first one from place `n` on that is none of `not` and does not ask for the same thing as the others of the day. */
const pick = (list: readonly DayTask[], n: number, others: readonly DayTask[], not: readonly DayTask[] = []): DayTask =>
  list.map((_, k) => list[(n + k) % list.length]).find((task) => !not.includes(task) && others.every((o) => o.id !== task.id))!;

/** The three of a day, the easiest first. The same for everybody, and none twice running. */
export function tasksOfDay(day: string): readonly DayTask[] {
  const n = Math.floor(Date.parse(day) / 864e5);
  // Every other day looks at its two neighbours, which look at nobody: so no day has to be worked out from the first one on.
  const around = n % 2 ? [n - 1, n + 1].map((k) => three(k)) : [];
  return three(n, around);
}

/** The third task of a day whose snow has been driven for it. */
function driven(n: number): DayTask | null {
  const [, id, need] = /^(\D+)(\d+)$/.exec(HARD_TASKS[n - Date.parse(FROM) / 864e5] ?? '') ?? [];
  return id ? { id: id as TaskId, need: Number(need) } : null;
}

function three(n: number, around: readonly (readonly DayTask[])[] = []): readonly DayTask[] {
  const kind = kindOfDay(new Date(n * 864e5).toISOString().slice(0, 10));
  const hard = driven(n) ?? OF_KIND[kind] ?? HARD[n % HARD.length];
  // Prints lie where the treasures would be.
  const scarce = kind === 'trails' ? MIDDLE.filter((task) => task.id === 'treasures') : [];
  const middle = pick(MIDDLE, n, [hard], [...scarce, ...around.map((day) => day[1])]);
  return [pick(EASY, n, [hard, middle], around.map((day) => day[0])), middle, hard];
}

export const taskCount = (task: DayTask, run: Counts): number => COUNT[task.id](run);
export const taskDone = (task: DayTask, run: Counts): boolean => taskCount(task, run) >= task.need;

/** How it is stored. With the number, so that a task that was changed on the same day is not taken for the one that was done. */
export const taskKey = ({ id, need }: DayTask): string => `${id}${need}`;
