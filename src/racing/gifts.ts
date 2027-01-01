import { createRandom } from '../world/road/noise';
import type { RoadPath } from '../world/RoadPath';
import { ALBUM, SAOLA_PAGE, type FindId } from './finds';
import type { Pile, Slide, SnowmanPlace, Trail } from './SnowHunt';

/**
 * Presents that players bury in the snow for whoever comes over the pass after them, with a flag on each. Rules only:
 * where they are kept is the matter of src/host/, what they look like of src/effects/snow/Pennants.ts.
 */
export interface Gift {
  readonly id: string;
  readonly thing: FindId;
  /** In `GIFT_PLACES`. */
  readonly place: number;
  /** The name of who has buried it, empty when nobody knows, and their account. */
  readonly by: string;
  readonly author: string;
  /** When, in milliseconds. */
  readonly at: number;
  /** How many times it was dug out. */
  readonly dug: number;
}

/** A present in the snow of one run. */
export interface GiftHeap {
  readonly gift: Gift;
  readonly pile: Pile;
  /** The driver was told whose it is. */
  told: boolean;
}

/** What the player has to do with gifts, as the save keeps it. */
export interface GiftLog {
  /** The day on which they buried the last one. */
  buried: string | null;
  /** How often each of their own had been dug out when that was told the last time, by id. */
  told: Record<string, number>;
  /** What was new on the last day with news: how often each was dug out. */
  news: { day: string; of: Record<string, number> } | null;
  /** Those of others they have dug out, the last ones. */
  dug: string[];
}

/** Stretches of the road on which one can be buried: below the clouds, around the stone at the top, and after the avalanche. */
export const GIFT_PLACES = [{ from: 600, to: 1000 }, { from: 1464, to: 1596 }, { from: 3462, to: 3912 }] as const;
/** Days it lies there, the one on which it was buried among them. */
export const GIFT_LASTS = 3;
/** The most in one run. */
export const MOST_GIFTS = 3;
/** Points at the finish for each that was dug out, and on the day of good news for every time that somebody has found an own one. Small, and the same for everybody: the list of the day is about driving. */
export const GIFT_POINTS = 50;
export const GIFT_THANKS = 50;
const MOST_THANKS = 250;
/** Ids that are remembered. Older ones are out of the snow by then. */
const REMEMBERED = 60;
/** Lanes in shares of the room on each side of the middle. */
const LANES = [-0.74, -0.26, 0.26, 0.74];
/** Metres at which the driver is told whose it is. */
export const GIFT_TOLD = 95;

const dayNumber = (day: string): number => Math.round(Date.parse(day) / 864e5);

/** Whatever was found on the pass can be given away. The saola belongs to nobody. */
export const isThing = (id: unknown): id is FindId => id !== SAOLA_PAGE && (ALBUM as readonly unknown[]).includes(id);

/** What comes from others, or null where it is nothing this game knows. */
export function readGift(raw: { id: unknown; data: unknown; by?: unknown; author?: unknown; at: unknown; dug?: unknown }): Gift | null {
  const { thing, place } = (typeof raw.data === 'object' && raw.data !== null ? raw.data : {}) as { thing?: unknown; place?: unknown };
  if (typeof raw.id !== 'string' || !raw.id || !isThing(thing) || !Number.isInteger(place) || !GIFT_PLACES[place as number] || !Number.isFinite(raw.at)) return null;
  // Signs that cannot be seen, or that turn the line around.
  const by = typeof raw.by === 'string' ? raw.by.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim() : '';
  return { id: raw.id, thing, place: place as number, by, author: typeof raw.author === 'string' ? raw.author : '', at: raw.at as number, dug: Number.isInteger(raw.dug) && (raw.dug as number) > 0 ? (raw.dug as number) : 0 };
}

/** A name as it fits on a flag. */
export function shortName(name: string, most = 16): string {
  const letters = [...name];
  return letters.length > most ? `${letters.slice(0, most - 1).join('').trimEnd()}…` : name;
}

/** Those that lie in the snow of a run on this day: of others, not dug out yet by this player, and those first that hardly anybody has found. */
export function giftsFor(all: readonly Gift[], day: string, dug: readonly string[], random: () => number): Gift[] {
  const today = dayNumber(day);
  const known = new Set(dug);
  const lying = all
    .filter(({ id, at }) => {
      const age = today - Math.floor(at / 864e5);
      // The clock of the player may be behind that of the place.
      return !known.has(id) && age < GIFT_LASTS && age >= -1;
    })
    .map((gift) => ({ gift, order: gift.dug + random() * 3 }))
    .sort((a, b) => a.order - b.order)
    .map(({ gift }) => gift);
  // One from everybody before a second one from anybody.
  const authors = new Set<string>();
  const first = lying.filter(({ author }) => !authors.has(author) && authors.add(author));
  return [...first, ...lying.filter((gift) => !first.includes(gift))].slice(0, MOST_GIFTS);
}

/** Half a slide and the room beside it. */
const SLIDE_ROOM = 16;

/**
 * Where each of them lies: in its stretch, clear of everything else in the snow of this run, which stays exactly as it
 * is without them. The same gift on the same snow lies in the same place for everybody, unless another one is there.
 */
export function layGifts(
  path: RoadPath, gifts: readonly Gift[],
  snow: { piles: readonly Pile[]; trails: readonly Trail[]; slides: readonly Slide[]; man: SnowmanPlace },
): GiftHeap[] {
  const room = (s: number, lane: number): number => path.lookup(lane < 0 ? path.halfLeft : path.halfRight, s) - 1.1;
  const heaps: GiftHeap[] = [];
  for (const gift of gifts) {
    const random = createRandom([...gift.id].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0);
    const { from, to } = GIFT_PLACES[gift.place];
    let best: { s: number; d: number } | null = null;
    let most = -Infinity;
    for (let i = 0; i < 70; i++) {
      const s = from + random() * (to - from);
      const lane = LANES[Math.floor(random() * LANES.length)];
      const d = lane * room(s, lane);
      const free = Math.min(
        ...snow.piles.map((p) => Math.hypot((p.s - s) / 3, p.d - d) - 3.2),
        ...snow.trails.map((t) => (s < t.from ? t.from - s : s - t.to) - 6),
        ...snow.slides.map((l) => Math.abs(l.s - s) - SLIDE_ROOM),
        Math.abs(snow.man.s - s) - 12,
        ...heaps.map(({ pile }) => (Math.abs(pile.s - s) - 34) / 4),
      );
      // A flag is there to be seen from afar.
      const straight = Math.max(...[15, 35, 55, 75].map((b) => Math.abs(path.curvatureAt(s - b)))) < 0.009;
      const worth = Math.min(0, free) + (straight ? 0 : -1.5);
      if (worth > most) [best, most] = [{ s, d }, worth];
      if (worth === 0) break;
    }
    // Between all the rest there is no room left: it stays where it is, unseen.
    if (best && most > -2) heaps.push({ gift, told: false, pile: { ...best, kind: 'gift', size: 1.12, turn: random() * Math.PI * 2, plain: false, burst: -1 } });
  }
  return heaps.sort((a, b) => a.pile.s - b.pile.s);
}

// -------------------------------------------------------------------------------------------------- the log

const isDay = (day: unknown): day is string => typeof day === 'string' && !Number.isNaN(Date.parse(day));
const counts = (stored: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(typeof stored === 'object' && stored !== null ? stored : {}).filter((e): e is [string, number] => Number.isInteger(e[1]) && e[1] >= 0));

/** What a save holds, as far as it makes sense. */
export function readGiftLog(stored: unknown): GiftLog {
  const { buried, told, news, dug } = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<Record<keyof GiftLog, unknown>>;
  const { day, of } = (typeof news === 'object' && news !== null ? news : {}) as { day?: unknown; of?: unknown };
  return {
    buried: isDay(buried) ? buried : null, told: counts(told), news: isDay(day) ? { day, of: counts(of) } : null,
    dug: Array.isArray(dug) ? dug.filter((id) => typeof id === 'string').slice(-REMEMBERED) : [],
  };
}

const larger = (a: Record<string, number>, b: Record<string, number>): Record<string, number> => {
  const out = { ...a };
  for (const [id, n] of Object.entries(b)) out[id] = Math.max(out[id] ?? 0, n);
  return out;
};

/** What two tabs of the same player know together. */
export function joinGiftLogs(a: GiftLog, b: GiftLog): GiftLog {
  const [early, late] = [a, b].sort((x, y) => (x.news?.day ?? '').localeCompare(y.news?.day ?? ''));
  return {
    buried: [a.buried, b.buried].sort().filter((day) => day !== null).pop() ?? null,
    told: larger(a.told, b.told),
    news: early.news && late.news && early.news.day === late.news.day ? { day: late.news.day, of: larger(early.news.of, late.news.of) } : late.news,
    dug: [...new Set([...a.dug, ...b.dug])].slice(-REMEMBERED),
  };
}

export const withDug = (log: GiftLog, id: string): GiftLog => ({ ...log, dug: [...log.dug.filter((other) => other !== id), id].slice(-REMEMBERED) });

/** The place has answered how often the own ones were dug out. What is more than last time is the news of this day. */
export function hearOf(log: GiftLog, own: readonly Gift[], day: string): GiftLog {
  const of = log.news?.day === day ? { ...log.news.of } : {};
  for (const { id, dug } of own) {
    const more = dug - (log.told[id] ?? 0);
    if (more > 0) of[id] = (of[id] ?? 0) + more;
  }
  // Whoever plays on another device has buried one all the same.
  const last = own.map(({ at }) => new Date(at).toISOString().slice(0, 10)).sort().pop() ?? null;
  return {
    ...log,
    buried: last && (!log.buried || last > log.buried) ? last : log.buried,
    told: larger(log.told, Object.fromEntries(own.map(({ id, dug }) => [id, dug]))),
    news: Object.keys(of).length ? { day, of } : log.news,
  };
}

/** The news of this day. `one`: all of it is about a single gift, so that as many people have found it as it was times. */
export function newsOf({ news }: GiftLog, day: string): { times: number; one: boolean; points: number } | null {
  if (news?.day !== day) return null;
  const all = Object.values(news.of);
  const times = all.reduce((n, more) => n + more, 0);
  return times ? { times, one: all.length === 1, points: Math.min(MOST_THANKS, times * GIFT_THANKS) } : null;
}
