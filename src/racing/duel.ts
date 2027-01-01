import { drawOfDay } from './SnowHunt';
import { kindOfDay, SNOW_KINDS, type SnowKind } from './snowKinds';

/**
 * Number of the rules that lay out the snow and count the points. A link says which it was made with, because another
 * layout under the same number would be another snow. tests/race/duel.test.ts notices a change and asks for the next one.
 */
export const RULES = 6;
/** The first number under which the heaps, prints and slides lie as they do now. Since 2 a snowman stands among them as well. */
const SAME = 1;
/** The same for restless days: since then a second avalanche comes, with slides of its own. */
const SAME_RESTLESS = 4;
/** More than anybody can reach. */
const MOST = 100_000;
const DAY = 864e5;
const EPOCH = Date.UTC(2026, 11, 1) / DAY;

/** Which snow it is: that of a day, or one that was drawn. */
export type Snow = { day: string } | { draw: number; kind: SnowKind };

/** What somebody sends to a friend: their snow and their points. Nothing about the person. */
export interface Duel {
  points: number;
  /** What they had at every mark of the road, see `SnowHunt.marks`. Null when the link does not tell. */
  marks: number[] | null;
  /** Null when it was made with other rules: that snow is not to be had any more. */
  snow: Snow | null;
}

const short = (n: number): string => n.toString(36);
/** Four signs that fit only what stands before them. They find a link that was cut off or changed by hand. */
const sum = (text: string): string => ([...`duel ${text}`].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0).toString(36).padStart(7, '0').slice(-4);

/** All points on the road are multiples of this. */
const UNIT = 50;
const SIGNS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** One sign for what was won between two marks; for more than one sign holds "_" and two of them. */
function pack(marks: readonly number[]): string {
  let before = 0;
  return marks.map((points) => {
    const n = Math.max(0, Math.min(1295, Math.round((points - before) / UNIT)));
    before += n * UNIT;
    return n < SIGNS.length ? SIGNS[n] : `_${short(n).padStart(2, '0')}`;
  }).join('');
}

function unpack(text: string): number[] {
  let points = 0;
  return [...text.matchAll(/_([\da-z]{2})|([\dA-Za-z])/g)].map(([, more, one]) => (points += UNIT * (more ? parseInt(more, 36) : SIGNS.indexOf(one))));
}

/** "1-d14-9ix-002040-k3f2": rules, snow, points, what was won from mark to mark, sum. The fourth part may be missing. */
export function writeDuel(snow: Snow, points: number, marks: readonly number[] | null = null, rules = RULES): string {
  const place = 'day' in snow ? `d${short(Date.parse(snow.day) / DAY - EPOCH)}` : `${SNOW_KINDS.indexOf(snow.kind)}${short(snow.draw)}`;
  const text = `${rules}-${place}-${short(Math.round(points))}${marks?.length ? `-${pack(marks)}` : ''}`;
  return `${text}-${sum(text)}`;
}

/** Null for anything that `writeDuel` has not written. */
export function readDuel(code: string | null | undefined, now = new Date()): Duel | null {
  const parts = /^(\d{1,4})-([\da-z]{2,8})-([\da-z]{1,4})(?:-((?:[\dA-Za-z]|_[\da-z]{2}){1,200}))?-([\da-z]{4})$/.exec(code ?? '');
  if (!parts) return null;
  const [text, rules, place, score, won, check] = parts;
  const points = parseInt(score, 36);
  if (sum(text.slice(0, -5)) !== check || points < 1 || points > MOST) return null;
  const marks = won ? unpack(won) : null;
  if (Number(rules) < SAME || Number(rules) > RULES) return { points, marks, snow: null };
  const n = parseInt(place.slice(1), 36);
  const there = (kind: SnowKind): boolean => kind !== 'restless' || Number(rules) >= SAME_RESTLESS;
  if (place[0] === 'd') {
    const at = (EPOCH + n) * DAY;
    // A clock may be a little wrong; next week's snow nobody can have driven on.
    if (at >= now.getTime() + 2 * DAY) return null;
    const day = new Date(at).toISOString().slice(0, 10);
    return { points, marks, snow: there(kindOfDay(day)) ? { day } : null };
  }
  const kind = SNOW_KINDS[Number(place[0])];
  return kind && n < 2 ** 32 ? { points, marks, snow: there(kind) ? { draw: n, kind } : null } : null;
}

/** What a race on that snow needs to know. On its own day it is the snow of the day, with everything that belongs to one. */
export function snowOf(snow: Snow, today: string): { daily: string } | { draw: number; kind: SnowKind } {
  if (!('day' in snow)) return snow;
  return snow.day === today ? { daily: today } : { draw: drawOfDay(snow.day), kind: kindOfDay(snow.day) };
}
