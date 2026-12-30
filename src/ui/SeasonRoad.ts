import type { TrackCard } from '../core/types';
import { t } from '../i18n';
import { h, named, svg, uid } from './dom';
import { formatDistance, titleCase } from './format';
import { layoutPlan, type Plan } from './outline';

/** What is known about one pass of a season. */
export interface Leg {
  track: TrackCard;
  state: 'done' | 'next' | 'coming';
  /** "2nd" and "+12" for a race that was driven. */
  place?: string;
  gain?: string;
  won?: boolean;
}

const WIDTH = 1800;
const HEIGHT = 176;
const PAD = 14;

const moved = ({ path }: Plan, dx: number, dy: number): string =>
  path.replace(/([ML])(-?[\d.]+) (-?[\d.]+)/g, (_, c: string, x: string, y: string) => `${c}${(Number(x) + dx).toFixed(1)} ${(Number(y) + dy).toFixed(1)}`);

/**
 * The season as one road: the plans of its passes in a row, the finish of each joined to the start of the next. Daylight
 * reaches as far as the player has come; a glint runs along the pass that is next. `arriving`: the light of the latest
 * race runs in while the page looks on.
 */
export function seasonRoad(legs: readonly Leg[], arriving = false): HTMLElement {
  const cell = WIDTH / legs.length;
  const box = Math.min(420, cell - 56);
  const id = uid('season');
  const done = legs.filter((leg) => leg.state === 'done').length;
  const parts: string[] = [];
  let from: [number, number] | null = null;
  legs.forEach(({ track, state }, i) => {
    const plan = layoutPlan(track.outline, box, HEIGHT, PAD);
    if (!plan) return;
    const x = i * cell;
    const path = moved(plan, x, 0);
    const start: [number, number] = [plan.start[0] + x, plan.start[1]];
    const latest = arriving && i === done - 1;
    if (from) {
      const reach = Math.max(18, (start[0] - from[0]) * 0.5);
      parts.push(`<path class="leg-link" d="M${from[0].toFixed(1)} ${from[1].toFixed(1)}C${(from[0] + reach).toFixed(1)} ${from[1].toFixed(1)} ${(start[0] - reach).toFixed(1)} ${start[1].toFixed(1)} ${start[0].toFixed(1)} ${start[1].toFixed(1)}"/>`);
    }
    parts.push(`<path class="leg-road" data-state="${state}" d="${path}"/>`);
    if (state === 'done') parts.push(`<path class="leg-lit${latest ? ' leg-latest' : ''}" pathLength="100" d="${path}" stroke="url(#${id})"/>`);
    if (state === 'next') parts.push(`<path class="leg-glint" pathLength="100" d="${path}"/>`);
    parts.push(`<circle class="leg-start" data-state="${state}" cx="${start[0].toFixed(1)}" cy="${start[1].toFixed(1)}" r="5.5"/>`);
    from = [plan.finish[0] + x, plan.finish[1]];
    if (i === legs.length - 1) {
      parts.push(`<path class="leg-finish" data-state="${state}" d="M0-12V12" transform="translate(${from[0].toFixed(1)} ${from[1].toFixed(1)}) rotate(${plan.finishAngle.toFixed(1)})"/>`);
    }
  });
  const drawing = svg(`
    <svg class="season-plan" viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true">
      <defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${Math.max(1, done) * cell}" y1="0" y2="0">
        <stop offset="0" stop-color="#e8432a"/><stop offset=".6" stop-color="#ff9a3d"/><stop offset="1" stop-color="#fff1d6"/>
      </linearGradient></defs>
      ${parts.join('')}
    </svg>`);
  const list = h('ol', { class: 'season-legs', 'aria-label': t.season.route }, ...legs.map(({ track, state, place, gain, won }) =>
    h('li', { 'data-state': state, 'aria-current': state === 'next' ? 'step' : null },
      named('b', null, titleCase(track.name)),
      state === 'done'
        ? h('span', { 'data-won': won ?? false }, won && h('i', 'sun sun-gold'), place ?? '', h('small', null, gain ?? ''))
        : h('span', null, state === 'next' ? t.season.next : formatDistance(track.length)))));
  list.style.setProperty('--legs', String(legs.length));
  return h('div', 'season-road', drawing, list);
}
