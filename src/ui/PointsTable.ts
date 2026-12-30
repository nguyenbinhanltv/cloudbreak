import { RIVALS } from '../config/Rivals';
import type { VehicleCard } from '../core/types';
import { say, t } from '../i18n';
import { PLAYER, type SeasonRow } from '../racing/Championship';
import { h, named } from './dom';
import { titleCase } from './format';
import { motion } from './motion';

/** Milliseconds: a look at the old table, the points of the race appear, they are added, the drivers change places. */
const LOOK = 650;
const GAINS = 750;
const COUNT = 950;
const SETTLE = 200;

interface Line {
  el: HTMLElement;
  place: HTMLElement;
  move: HTMLElement;
  gain: HTMLElement;
  points: HTMLElement;
  before: number;
  after: number;
  from: number;
  to: number;
}

const rivalOf = (driver: string) => RIVALS.find((r) => r.id === driver);
export const driverName = (driver: string): string => rivalOf(driver)?.name ?? t.you;
export const driverColor = (driver: string, playerHex: string): string => rivalOf(driver)?.paintHex ?? playerHex;

export function dot(color: string): HTMLElement {
  const el = h('i', 'racer-dot');
  el.style.backgroundColor = color;
  return el;
}

/**
 * The points table. Every line has its fixed place in a stack of equal lines and is only moved, so nothing around it
 * shifts while places change. With `before`, the table starts as it was before the latest race and plays what that race
 * changed; `finish()` jumps to the end.
 */
export class PointsTable {
  readonly el: HTMLElement;
  private readonly lines: Line[];
  private readonly timers: number[] = [];
  private raf = 0;
  private playing = false;

  constructor(after: readonly SeasonRow[], playerHex: string, before: readonly SeasonRow[] | null = null) {
    // Before the first race nobody had a place that he could lose.
    const ranked = before?.some((row) => row.points > 0) ?? false;
    this.lines = after.map((row, to) => {
      const from = before ? before.findIndex((r) => r.driver === row.driver) : to;
      const old = before ? before[from].points : row.points;
      const place = h('span', 'pt-place', String(to + 1));
      const move = h('i', { class: 'pt-move', role: 'img' });
      const gain = h('span', 'pt-gain', before && row.points > old ? `+${row.points - old}` : '');
      const points = h('span', 'pt-points', String(row.points));
      const el = h('li', { 'data-me': row.driver === PLAYER },
        place, move,
        h('span', 'pt-name', dot(driverColor(row.driver, playerHex)), h('span', { lang: row.driver === PLAYER ? null : 'vi' }, driverName(row.driver))),
        h('span', 'pt-about', rivalOf(row.driver) ? say(rivalOf(row.driver)!.strength) : ''),
        gain, points);
      el.dataset.rises = to < from ? '1' : '';
      if (ranked && from !== to) {
        move.dataset.to = to < from ? 'up' : 'down';
        move.setAttribute('aria-label', to < from ? t.season.up : t.season.down);
      } else move.setAttribute('aria-hidden', 'true');
      return { el, place, move, gain, points, before: old, after: row.points, from, to };
    });
    this.el = h('ol', 'points', ...this.lines.map((line) => line.el));
    this.el.style.setProperty('--rows', String(after.length));
    this.stack(true);
  }

  private stack(settled: boolean): void {
    for (const { el, place, from, to } of this.lines) {
      const at = settled ? to : from;
      el.style.setProperty('--at', String(at));
      place.textContent = String(at + 1);
    }
    this.el.dataset.settled = settled ? '1' : '';
  }

  /** Plays the change from the old table to the new one. */
  play(): void {
    if (motion.reduced || this.lines.every((line) => line.before === line.after)) return;
    this.playing = true;
    this.el.dataset.gains = '';
    this.el.dataset.playing = '1';
    this.stack(false);
    for (const { points, before } of this.lines) points.textContent = String(before);
    this.later(LOOK, () => (this.el.dataset.gains = '1'));
    this.later(LOOK + GAINS, () => this.count(performance.now()));
    this.later(LOOK + GAINS + COUNT + SETTLE, () => this.finish());
  }

  private later(ms: number, run: () => void): void {
    this.timers.push(window.setTimeout(run, ms));
  }

  private count(start: number): void {
    const step = (now: number): void => {
      const u = Math.min(1, (now - start) / COUNT);
      const eased = 1 - (1 - u) ** 2;
      for (const { points, before, after } of this.lines) {
        const text = String(Math.round(before + (after - before) * eased));
        if (points.textContent !== text) points.textContent = text;
      }
      if (u < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  /** The table as it is, at once. */
  finish(): void {
    if (!this.playing) return;
    this.playing = false;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.length = 0;
    cancelAnimationFrame(this.raf);
    this.el.dataset.gains = '1';
    this.stack(true);
    for (const { points, after } of this.lines) points.textContent = String(after);
  }
}

/** The rivals before the first race: who they are, what they drive, what they are good at. */
export function rivalList(vehicles: readonly VehicleCard[], carOf: (driver: string) => string): HTMLElement {
  const el = h('ol', 'points points-rivals', ...RIVALS.map((r, i) => {
    const car = vehicles.find((v) => v.id === carOf(r.id));
    const line = h('li', null,
      h('span', 'pt-name', dot(r.paintHex), named('span', null, r.name)),
      h('span', 'pt-about', say(r.strength)),
      named('span', 'pt-car', titleCase(car?.name ?? '')));
    line.style.setProperty('--at', String(i));
    return line;
  }));
  el.style.setProperty('--rows', String(RIVALS.length));
  return el;
}
