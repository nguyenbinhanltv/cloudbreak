import type { DayLog } from '../core/types';
import { t } from '../i18n';
import { taskKey, tasksOfDay, type DayTask } from '../racing/dayTasks';
import { h } from './dom';
import { formatInt } from './format';

export const taskText = ({ id, need }: DayTask): string => t.snow.tasks[id](formatInt(need));

/** The three things to do on the snow of a day, with a mark at those done. */
export function taskList(log: DayLog, before?: DayLog): HTMLElement {
  return h('ul', 'tasks', ...tasksOfDay(log.day).map((task) => {
    const done = log.done.includes(taskKey(task));
    return h('li', { class: 'task', 'data-done': done, 'data-fresh': done && before !== undefined && !before.done.includes(taskKey(task)) },
      h('i', { class: 'task-mark', role: 'img', 'aria-label': done ? t.snow.done : t.snow.open }), taskText(task));
  }));
}

/** The same in the room of three letters. */
export const taskMarks = (log: DayLog): HTMLElement =>
  h('span', { class: 'task-marks', role: 'img', 'aria-label': t.snow.tasksDone(tasksOfDay(log.day).filter((task) => log.done.includes(taskKey(task))).length) },
    ...tasksOfDay(log.day).map((task) => h('i', { class: 'task-mark', 'data-done': log.done.includes(taskKey(task)) })));

/** One day is no row of days yet. */
export const streakText = ({ streak }: DayLog): string => (streak > 1 ? t.snow.streak(streak) : '');
