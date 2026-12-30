import { t } from '../i18n';
import type { TrackCard } from '../core/types';
import { h, named, svg, uid } from './dom';
import { titleCase } from './format';

type Point = readonly [number, number];

export interface Plan {
  path: string;
  start: Point;
  finish: Point;
  /** Direction of travel at the finish, degrees clockwise on screen. */
  finishAngle: number;
}

/**
 * Turns the plan of a road so that start and finish lie level, start on the left, and fits it into a box.
 * A mountain road then reads like a horizon line. Closed circuits keep their orientation.
 */
export function layoutPlan(points: readonly Point[], width: number, height: number, pad = 0): Plan | null {
  if (points.length < 2) return null;
  const a = points[0];
  const b = points[points.length - 1];
  const spanX = Math.max(...points.map((p) => p[0])) - Math.min(...points.map((p) => p[0]));
  const spanY = Math.max(...points.map((p) => p[1])) - Math.min(...points.map((p) => p[1]));
  const open = Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.15 * Math.max(spanX, spanY);
  const angle = open ? -Math.atan2(b[1] - a[1], b[0] - a[0]) : 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const turned = points.map(([x, y]): Point => [x * cos - y * sin, x * sin + y * cos]);
  const xs = turned.map((p) => p[0]);
  const ys = turned.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(1e-6, Math.max(...xs) - minX);
  const t = Math.max(1e-6, Math.max(...ys) - minY);
  const scale = Math.min((width - 2 * pad) / w, (height - 2 * pad) / t);
  const ox = (width - w * scale) / 2;
  const oy = (height - t * scale) / 2;
  const placed = turned.map(([x, y]): Point => [ox + (x - minX) * scale, oy + (y - minY) * scale]);
  const last = placed[placed.length - 1];
  const before = placed[Math.max(0, placed.length - 4)];
  return {
    path: placed.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(''),
    start: placed[0],
    finish: last,
    finishAngle: (Math.atan2(last[1] - before[1], last[0] - before[0]) * 180) / Math.PI,
  };
}

/** "Start → Finish" -> its two ends. */
export function regionEnds(region: string): [string, string] | null {
  const parts = region.split(/\s*(?:→|->|–|—)\s*/);
  return parts.length === 2 && parts[0] && parts[1] ? [parts[0], parts[1]] : null;
}

const WIDTH = 1000;

/**
 * The drawn road. `glint` lets a streak of light run along it, `progress` lights it from the start
 * up to `--f` (0..1), which the loading screen uses as its progress bar.
 */
export function trackOutline(track: TrackCard, mode: 'glint' | 'progress', height = 240): HTMLElement | null {
  const plan = layoutPlan(track.outline, WIDTH, height, 16);
  if (!plan) return null;
  const id = uid('road');
  const at = (p: Point): string => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  const drawing = svg(`
    <svg class="plan plan-${mode}" viewBox="0 0 ${WIDTH} ${height}" role="img">
      <defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${WIDTH}" y1="0" y2="0">
        <stop offset="0" stop-color="#e8432a"/><stop offset=".55" stop-color="#ff9a3d"/><stop offset="1" stop-color="#fff1d6"/>
      </linearGradient></defs>
      <path class="plan-road" pathLength="100" d="${plan.path}"/>
      <path class="plan-lit" pathLength="100" d="${plan.path}" stroke="url(#${id})"/>
      <path class="plan-head" pathLength="100" d="${plan.path}"/>
      <circle class="plan-start" cx="${plan.start[0].toFixed(1)}" cy="${plan.start[1].toFixed(1)}" r="6.5"/>
      <path class="plan-finish" d="M0-12V12" transform="translate(${at(plan.finish)}) rotate(${plan.finishAngle.toFixed(1)})"/>
    </svg>`);
  drawing.setAttribute('aria-label', t.tracks.outline(titleCase(track.name)));
  const ends = regionEnds(track.region);
  const names = ends && h('div', 'plan-ends', named('span', null, ends[0]), named('span', null, ends[1]));
  if (names) {
    names.style.setProperty('top', `${((plan.start[1] / height) * 100).toFixed(1)}%`);
    // A road that turns back leaves the box half empty: then the names stand next to its ends, not at the borders.
    if (plan.finish[0] - plan.start[0] < WIDTH / 2) {
      names.dataset.close = '';
      names.style.setProperty('--start', `${(plan.start[0] / WIDTH) * 100}%`);
      names.style.setProperty('--finish', `${(plan.finish[0] / WIDTH) * 100}%`);
    }
  }
  return h('div', 'plan-box', drawing, names);
}
