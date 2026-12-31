import { t } from '../i18n';
import { dayOf } from '../racing/SnowHunt';
import { tetOf } from '../racing/tet';
import { h } from './dom';

/** What the snow of a day is called: "Today's snow", or by the day of the lunar new year in the week around it. */
export function dayName(day: string): string {
  const since = tetOf(day);
  return since === null ? t.snow.today : t.snow.tet(since);
}

const HOUR = 36e5;

/** The day whose snow comes after that of `day`. */
export const dayAfter = (day: string): string => dayOf(new Date(Date.parse(day) + 24 * HOUR));

/** How long it still is to the snow of `day`: "21 hours", for the last hour and a half "40 minutes", null once it lies there. */
export function timeTo(day: string, now = Date.now()): string | null {
  const left = Date.parse(day) - now;
  if (left <= 0) return null;
  return left < 1.5 * HOUR ? t.snow.minutes(Math.ceil(left / 6e4)) : t.snow.hours(Math.round(left / HOUR));
}

/** Words that change with the clock. They stay right for as long as they are on the page. */
export function ticking(tag: 'small' | 'span', className: string | null, words: () => string): HTMLElement {
  const el = h(tag, className, words());
  const timer = setInterval(() => (el.isConnected ? (el.textContent = words()) : clearInterval(timer)), 15_000);
  return el;
}
