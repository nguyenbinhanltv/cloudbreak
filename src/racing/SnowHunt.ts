import type { EventSink, GameEventMap, HuntResults, HuntSnapshot, PileKind } from '../core/types';
import type { Vehicle } from '../vehicle/Vehicle';
import { createRandom } from '../world/road/noise';
import { HATS, type HatId } from './hats';
import type { RoadPath } from '../world/RoadPath';
import { taskDone, type DayTask } from './dayTasks';
import { DragonRun } from './dragon';
import { FINDS, type FindId } from './finds';
import { GIFT_POINTS, GIFT_TOLD, layGifts, type Gift, type GiftHeap } from './gifts';
import { BIRD, flightOf, type Flight } from './pheasant';
import type { SnowKind } from './snowKinds';

/**
 * Snow Secrets: one run over the pass after the first snow. Heaps of snow hide presents, boost, ice and stones; hoofprints
 * lead from lane to lane; on the way down an avalanche comes after the car. Who has followed enough prints meets the
 * saola at the end. Rules only: what it looks like is in src/effects/snow/.
 */

/** A heap of snow on the road. It says a little about what is in it to those who look closely. */
export interface Pile {
  readonly s: number;
  readonly d: number;
  readonly kind: PileKind;
  readonly size: number;
  readonly turn: number;
  /** Nothing looks out of it: anything but a stone may be inside. */
  readonly plain: boolean;
  /** Time of the race when it burst, -1 while it stands. */
  burst: number;
}

/** One hoofprint in the snow. */
export interface Print {
  readonly s: number;
  readonly d: number;
  readonly trail: number;
  found: boolean;
  passed: boolean;
}

export interface Trail {
  readonly from: number;
  readonly to: number;
  readonly prints: readonly Print[];
  /** Null while it can still be followed. */
  found: boolean | null;
}

/** Snow that slides from the mountain over the road, from its right side to the left. */
export interface Slide {
  readonly s: number;
  /** A small one on the way up, long before the avalanche: it lets go when the car comes, whatever the avalanche does. */
  readonly early: boolean;
  /** Share of the road it covers in the end. */
  readonly most: number;
  /** Seconds before the car gets there at which it lets go. */
  readonly lead: number;
  /** Seconds it has been moving, -1 while it hangs above. */
  age: number;
  touched: boolean;
  passed: boolean;
}

export interface Avalanche {
  phase: 'asleep' | 'chasing' | 'buried' | 'over';
  /** Station of its front, and its speed. */
  s: number;
  speed: number;
}

/** Stations between which an avalanche runs, metres behind the car at which it starts, and those it means to come to. */
export interface Reach {
  wakes: number;
  ends: number;
  head: number;
  near: number;
}

/** What things are worth. */
export const POINTS = { gift: 100, boost: 50, gold: 400, man: 300, trail: 150, dodge: 100, escape: 500, close: 250, again: 200, closeAgain: 100, saola: 1000, feather: 50, bird: 200, gate: 500, scale: 250 } as const;
/** Medals of this mode. */
export const HUNT_MEDALS = { gold: 16000, silver: 10000, bronze: 5000 } as const;
export const MEDALS = ['bronze', 'silver', 'gold'] as const;
/** How many of them so many points are worth. */
export const medalsFor = (points: number): number => MEDALS.filter((medal) => points >= HUNT_MEDALS[medal]).length;
/** Trails to follow before the saola shows itself. */
export const TRAILS_NEEDED = 4;
/** Good things for the next step of the multiplier, and the highest one. */
const CHAIN = 4;
export const MOST = 5;
/** Points for every second below this time. */
const PAR = 125;
const PER_SECOND = 50;

/** Where the prints run: gentle stretches, on which one can look for them. */
const TRAILS: readonly (readonly [from: number, to: number])[] = [[236, 326], [474, 562], [1344, 1440], [1612, 1704], [2050, 2160], [3640, 3730]];
/** Rows of heaps: from, to, metres between two rows, and what the snow of the stretch is like. */
const ROWS: readonly { from: number; to: number; gap: number; mix: Partial<Record<PileKind, number>> }[] = [
  { from: 118, to: 226, gap: 48, mix: { gift: 5, boost: 2 } },
  { from: 384, to: 464, gap: 40, mix: { gift: 5, boost: 2, rock: 2 } },
  { from: 590, to: 1010, gap: 50, mix: { gift: 5, boost: 3, rock: 2, ice: 2, gold: 0.5 } },
  { from: 1050, to: 1320, gap: 54, mix: { gift: 5, boost: 3, rock: 2, ice: 2, gold: 0.5 } },
  { from: 1470, to: 1590, gap: 44, mix: { gift: 5, boost: 3, rock: 3, ice: 1, gold: 1 } },
  { from: 1730, to: 2030, gap: 46, mix: { gift: 5, boost: 3, rock: 3, ice: 2, gold: 1 } },
  { from: 2180, to: 2290, gap: 46, mix: { gift: 4, boost: 4, rock: 3, ice: 2, gold: 1 } },
  { from: 3470, to: 3620, gap: 46, mix: { gift: 5, boost: 2, gold: 1 } },
  { from: 3760, to: 3900, gap: 46, mix: { gift: 5, boost: 1, rock: 1, gold: 1.5 } },
];
/** Lanes in shares of the room on each side of the middle. */
const LANES = [-0.74, -0.26, 0.26, 0.74];

/** The mountain lets go once the car is round the hairpin, and rests where its walls get lower. */
export const AVALANCHE = { wakes: 2500, ends: 3425, head: 80, near: 20 } as const;
/** On a restless day the mountain has not done with it: a short, second one on the last slope before the finish. */
export const SECOND: Reach = { wakes: 3572, ends: 3905, head: 46, near: 18 };
/**
 * Under the avalanche. After `stuck` seconds it lets go by itself. Every swing of the wheel from one side to the other
 * shakes off `swing` seconds of that. Whoever is out `quick` seconds early keeps half of the multiplier.
 */
export const DIG = { stuck: 1.7, swing: 0.24, side: 0.2, least: 0.55, quick: 0.5 } as const;
/**
 * It does not come out of nothing. Stations of the car at which the birds of the rocks around the hairpin leave and at which
 * something breaks up there, and the parts of the wall outside of it where that is seen.
 */
export const OMEN = { birds: 2304, crack: 2400, rocks: [2384, 2436], wall: [2412, 2452] } as const;
/**
 * A mistake lets it come closer: metres for driving into a slide and for a hard wall, the most it can be, and how many of
 * them every clean second takes back. One is a fright, two or three soon after each other are the end.
 */
export const LUNGE = { slide: 17, wall: 7, most: 45, calms: 1.25 } as const;
/** Seconds in which an avalanche that has lost the car comes to rest. */
export const DIES = 1.9;
/** Metres between car and avalanche that count as a narrow escape. Without a mistake it never comes so close. */
export const NARROW = 9;
const SLIDES = [2606, 2712, 2806, 2896, 3034, 3140, 3240, 3344];
/** Those of the second one. The prints between them stay free. */
const MORE_SLIDES = [3770, 3868];
/**
 * On the way up, below walls on the right, the mountain gives notice: at the first of these places in every run, some twelve
 * seconds after the start, and at one or both of the others. Metres each may be off its place.
 */
const EARLY = [{ s: 352, off: 6 }, { s: 1030, off: 4 }, { s: 1453, off: 3.5 }] as const;
/** And on a restless day everywhere below a wall, once more after the avalanche. */
const RESTLESS = [352, 700, 806, 930, 1030, 1180, 1453, 3556] as const;
/** How many slides there can be in one run. */
export const MOST_SLIDES = SLIDES.length + MORE_SLIDES.length + RESTLESS.length;
/** More prints, on days that belong to the saola. They take the place of the heaps there. */
const MORE_TRAILS: typeof TRAILS = [[1768, 1858], [1912, 2002], [3500, 3590]];
/** Metres of road one slide covers, half of it, and seconds until it lies still. */
export const SLIDE_HALF = 7;
export const SLIDE_TIME = 2.6;
/** Where the saola waits before the finish, on the left edge of the road with nothing but clouds behind it, and where it shows itself once from afar. Sides in metres beside the road, positive = right. */
export const SAOLA = { glimpse: 1588, glimpseSide: -9, meets: 4030, side: -0.45, seen: 70 } as const;

/** Days change at midnight UTC, at the same moment for everybody. */
export const dayOf = (at: Date): string => at.toISOString().slice(0, 10);
/** Until the first ten o'clock in the morning, where the player is, with another snow on the road than now. */
export function secondsToNewSnow(now: Date): number {
  const midnight = Date.parse(dayOf(now)) + 864e5;
  const morning = new Date(now);
  morning.setHours(10, 0, 0, 0);
  while (morning.getTime() < midnight) morning.setDate(morning.getDate() + 1);
  return Math.ceil((morning.getTime() - now.getTime()) / 1000);
}
/** The number that brings the snow of a day. */
export const drawOfDay = (day: string): number => [...`snow ${day}`].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

/** Boost energy for driving through the gate. */
const BREATH = 60;
/** Half the width of the car plus what of a heap still counts. */
const REACH = 1.62;
/** Metres of road between two marks at which the points are written down and compared. */
const MARK = 50;
/** Metres one can make out what looks out of a heap. */
const SIGHT = 140;
/** How far beside a print the car may be. */
const NEAR_PRINT = 1.7;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Metres it wants to be behind the car: it closes in, breathes down its neck, and falls back a little before the end. */
function threat({ wakes, ends, head, near }: Reach, s: number): number {
  const u = (s - wakes) / (ends - wakes);
  return u < 0.45 ? head + (near - head) * (u / 0.45) : near + 8 * Math.sin((u - 0.45) * 14);
}

/** 0..1 of its way that a slide has come after `age` seconds: it shoots out and creeps to a halt. */
export const slideReach = (age: number): number => (age <= 0 ? 0 : 1 - (1 - Math.min(1, age / SLIDE_TIME)) ** 2.2);

/** Offset of a slide's edge: it covers everything to the right of it. */
export function slideEdge(path: RoadPath, slide: Slide): number {
  const right = path.lookup(path.halfRight, slide.s) + 0.8;
  const width = right + path.lookup(path.halfLeft, slide.s);
  return right - width * slide.most * slideReach(slide.age);
}

/** What the snow of a stretch hides on a golden day: treasures, and more stones that guard them. */
const gilded = (mix: Partial<Record<PileKind, number>>): Partial<Record<PileKind, number>> =>
  ({ ...mix, gift: (mix.gift ?? 0) * 0.6, gold: 1.2 + (mix.gold ?? 0), ...(mix.rock && { rock: mix.rock * 1.5 }) });

/** One snowman stands at the edge of the road in every run. `hit`: when a car went through, -1 before. */
export interface SnowmanPlace {
  s: number;
  d: number;
  hit: number;
}
/** Early enough for whoever does not get far, and late enough to be a surprise. `edge`: metres from the edge of the road. */
export const SNOWMAN = { from: 580, to: 2050, edge: 2 } as const;
/** Seconds from the blow until his hat sits on the roof of the car. */
export const HAT_FLIES = 0.95;

/** Draws on its own, so that the rest of the snow is the same with him and without him. */
function placeMan(path: RoadPath, seed: number, piles: readonly Pile[], trails: readonly Trail[], slides: readonly Slide[]): SnowmanPlace {
  const random = createRandom(seed ^ 0x3a7f11);
  let best: SnowmanPlace = { s: SNOWMAN.from, d: 0, hit: -1 };
  let most = -Infinity;
  for (let i = 0; i < 40; i++) {
    const s = SNOWMAN.from + random() * (SNOWMAN.to - SNOWMAN.from);
    const side = random() < 0.5 ? -1 : 1;
    const d = side * (path.lookup(side < 0 ? path.halfLeft : path.halfRight, s) - SNOWMAN.edge);
    const free = Math.min(
      ...piles.map((p) => Math.hypot((p.s - s) / 3, p.d - d) - 2.5),
      ...trails.map(({ from, to }) => (s < from ? from - s : s - to) - 12),
      ...slides.map((l) => Math.abs(l.s - s) - SLIDE_HALF - 14),
    );
    // The first place at which he can be seen from afar, or the one with the most room around it.
    const straight = Math.max(...[15, 35, 55, 75].map((b) => Math.abs(path.curvatureAt(s - b)))) < 0.009;
    const worth = Math.min(0, free) + (straight ? 0 : -3);
    if (worth > most) [best, most] = [{ s, d, hit: -1 }, worth];
    if (worth === 0) break;
  }
  return best;
}

/** The same number brings the same snow. */
export function layOut(path: RoadPath, seed: number, kind: SnowKind = 'first'): { piles: Pile[]; trails: Trail[]; slides: Slide[]; man: SnowmanPlace } {
  const random = createRandom(seed ^ 0x5a01a);
  const room = (s: number, side: number): number => (side < 0 ? path.lookup(path.halfLeft, s) : path.lookup(path.halfRight, s)) - 1.1;
  const piles: Pile[] = [];
  let golds = 0;
  const golden = kind === 'gold';
  for (const { from, to, gap, mix: usual } of ROWS) {
    const mix = golden ? gilded(usual) : usual;
    const kinds = Object.entries(mix) as [PileKind, number][];
    const total = kinds.reduce((n, [, w]) => n + w, 0);
    const draw = (): PileKind => {
      let at = random() * total;
      for (const [kind, w] of kinds) if ((at -= w) <= 0) return kind;
      return 'gift';
    };
    // Those in the first row all show what they are: that is what this is about.
    const rows = Math.max(1, Math.round((to - from) / gap) + 1);
    for (let r = 0; r < rows; r++) {
      const s = from + (rows > 1 ? (r * (to - from)) / (rows - 1) : 0);
      const lanes = [...LANES].sort(() => random() - 0.5).slice(0, random() < 0.45 ? 3 : 2);
      const row = lanes.map((lane) => ({ lane, kind: draw() }));
      // Something good in every row, at most one stone, and never more than one treasure in four rows.
      if (row.every(({ kind }) => kind === 'rock' || kind === 'ice')) row[0].kind = 'gift';
      let stones = 0;
      for (const p of row) if (p.kind === 'rock' && stones++) p.kind = 'gift';
      for (const p of row) if (p.kind === 'gold' && (golds > piles.length / (golden ? 5 : 11) || row.filter((q) => q.kind === 'gold').length > 1)) p.kind = 'gift';
      for (const { lane, kind } of row) {
        const at = s + (random() - 0.5) * 9;
        if (kind === 'gold') golds++;
        piles.push({ s: at, d: lane * room(at, lane) + (random() - 0.5) * 0.5, kind, size: 0.88 + random() * 0.3, turn: random() * Math.PI * 2, plain: kind !== 'rock' && random() < 0.3 && !(from === ROWS[0].from && r === 0), burst: -1 });
      }
    }
  }
  const places = kind === 'trails' ? [...TRAILS, ...MORE_TRAILS].sort((a, b) => a[0] - b[0]) : TRAILS;
  const trails = places.map(([from, to], trail): Trail => {
    // From one lane to another in one soft bend, sometimes back again.
    const start = LANES[Math.floor(random() * 4)];
    const others = LANES.filter((l) => Math.abs(l - start) > 0.4);
    const end = others[Math.floor(random() * others.length)];
    const back = random() < 0.4;
    const prints: Print[] = [];
    for (let s = from; s <= to; s += 2.3) {
      const u = (s - from) / (to - from);
      const w = back ? Math.sin(u * Math.PI) ** 2 : u * u * (3 - 2 * u);
      const lane = start + (end - start) * w;
      prints.push({ s, d: lane * room(s, lane), trail, found: false, passed: false });
    }
    return { from, to, prints, found: null };
  });

  const slides = SLIDES.map((s, i): Slide => ({
    s, early: false, most: 0.6 + 0.14 * random(), lead: 2.15 - 0.05 * i + (random() - 0.5) * 0.5, age: -1, touched: false, passed: false,
  }));
  // Half the road stays free, and there is more time: nobody expects them.
  const [first, ...later] = EARLY;
  const both = random() < 0.35;
  const picked = both ? later : [later[random() < 0.5 ? 0 : 1]];
  const early = (kind === 'restless' ? RESTLESS.map((s) => ({ s, off: 3 })) : [first, ...picked]).map(({ s, off }): Slide => ({
    s: s + (random() * 2 - 1) * off, early: true, most: 0.4 + 0.13 * random(), lead: 3.1 + 0.5 * random(), age: -1, touched: false, passed: false,
  }));
  // Nothing lies below a slide or in the way of prints.
  const more = (kind === 'restless' ? MORE_SLIDES : []).map((s): Slide => ({ s, early: false, most: 0.6 + 0.1 * random(), lead: 2 + 0.3 * random(), age: -1, touched: false, passed: false }));
  const free = ({ s }: Pile): boolean => ![...early, ...more].some((l) => Math.abs(l.s - s) < SLIDE_HALF + 1) && !trails.some((r) => s > r.from - 4 && s < r.to + 4);
  const heaps = piles.filter(free).sort((a, b) => a.s - b.s);
  const all = [...early, ...slides, ...more];
  return { piles: heaps, trails, slides: all, man: placeMan(path, seed, heaps, trails, all) };
}

export class SnowHunt {
  readonly piles: readonly Pile[];
  readonly trails: readonly Trail[];
  readonly slides: readonly Slide[];
  readonly man: SnowmanPlace;
  /** The silver pheasant, which shows the way through the quietest part of the pass. */
  readonly flight: Flight;
  bird: 'hidden' | 'flies' | 'gone' = 'hidden';
  /** What sleeps under the snow. */
  readonly dragon: DragonRun;
  /** What he wears. */
  hat: HatId = HATS[0];
  readonly avalanche: Avalanche = { phase: 'asleep', s: 0, speed: 0 };
  /** Where they run, one after the other, and the one whose turn it is. */
  private readonly runs: readonly Reach[];
  private turn = 0;
  /** How many of its signs were given. */
  private omens = 0;
  /** What the presents were, in the order in which they were found. */
  readonly finds: FindId[] = [];
  readonly snapshot: HuntSnapshot = { ahead: { gift: Infinity, rock: Infinity, ice: Infinity, trail: Infinity }, points: 0, multiplier: 1, chain: 0, trails: 0, needed: TRAILS_NEEDED, left: 0, lead: null, goal: null, gap: null, fled: null, danger: 0, buried: false, dug: 0, leaps: false };
  /** Whether the saola waits at the end, once that is certain. */
  saola: 'unknown' | 'waits' | 'gone' | 'met' = 'unknown';

  /** Points at every mark passed. */
  readonly marks: number[] = [];
  /** Those of the run that is driven against. */
  rival: readonly number[] | null = null;

  /** Of the day, those not done yet. */
  tasks: readonly DayTask[] = [];
  /** The week of Tết: more lucky envelopes, and blossom beside the road. */
  tet = false;
  /** What only the snow of this day holds. */
  special: FindId | null = null;
  /** What other players have buried here. */
  gifts: readonly GiftHeap[] = [];
  /** Points that others have earned the player by digging out their gifts. */
  thanks = 0;

  private opened = 0;
  private treasures = 0;
  private stones = 0;
  private dodged = 0;
  /** Feathers of the pheasant. */
  private caught = 0;
  private escapes = 0;
  /** Seconds since then. */
  private free = 0;
  private wasBuried = false;
  private closest = Infinity;
  /** The same for the one that is coming. */
  private near = Infinity;
  private bestMultiplier = 1;
  private time = 0;
  private before = -Infinity;
  /** First heap that can still be met. */
  private nextPile = 0;
  private iceLeft = 0;
  /** His hat is on the car. */
  private worn = false;
  /** Seconds that the snow still holds the car, and those it has held it; the side the wheel was turned to last. */
  private stuck = 0;
  private under = 0;
  private side = 0;
  /** The multiplier before the snow came. */
  private lost = 1;
  /** Metres the last mistakes have brought it closer. */
  private lunge = 0;
  private glimpsed = false;

  constructor(
    private readonly path: RoadPath,
    private readonly events: EventSink,
    private readonly car: Vehicle,
    seed: number,
    /** Speed of a fair driver on this road, m/s. */
    private readonly pace: (s: number) => number,
    /** Which present it is says nothing about the points, so it need not be the same for everybody. */
    private readonly luck: () => number = Math.random,
    readonly kind: SnowKind = 'first',
  ) {
    const { piles, trails, slides, man } = layOut(path, seed, kind);
    this.man = man;
    this.hat = HATS[seed % HATS.length];
    this.snapshot.left = trails.length;
    this.piles = piles;
    this.trails = trails;
    this.slides = slides;
    this.flight = flightOf(piles, trails);
    this.dragon = new DragonRun(path, AVALANCHE.ends);
    this.runs = kind === 'restless' ? [AVALANCHE, SECOND] : [AVALANCHE];
  }

  /** Seconds since the start signal. */
  get clock(): number {
    return this.time;
  }

  /** After the car has made its step. */
  update(dt: number, time: number): void {
    this.time = time;
    const { car } = this;
    const { s, d, speed } = car.physics;
    // Whoever is put back on the road has not driven over what lies between.
    const from = Math.max(this.before, s - 6);
    this.before = s;
    this.meetPiles(from, s, d);
    this.meetMan(from, s, d);
    this.meetGifts(from, s, d);
    this.follow(s, d);
    this.chase(from, s, d);
    this.slip(dt);
    this.foretell(s);
    this.wake(dt, s, speed);
    this.slideOver(dt, s, d, speed);
    this.stir(dt, s, d, speed);
    this.lookForSaola(s);
    this.lookAhead(s);
    this.compare(s);
  }

  /** Tells of what has been done. The time bonus is still to come, so a task may also be done at the finish. */
  private tick(): void {
    const now = this.results(Infinity);
    for (const task of this.tasks) if (taskDone(task, now)) this.events.emit('snow:task', { task });
    this.tasks = this.tasks.filter((task) => !taskDone(task, now));
  }

  private compare(s: number): void {
    const { marks, rival, snapshot } = this;
    while ((marks.length + 1) * MARK <= s) {
      const at = marks.push(snapshot.points) - 1;
      if (rival) snapshot.lead = snapshot.points - (rival[at] ?? rival[rival.length - 1] ?? 0);
      if (this.tasks.length) this.tick();
    }
  }

  /** How far it is to the next of each kind that shows what it is. */
  private lookAhead(s: number): void {
    const { ahead } = this.snapshot;
    ahead.gift = ahead.rock = ahead.ice = ahead.trail = Infinity;
    for (let i = this.nextPile; i < this.piles.length && this.piles[i].s < s + SIGHT; i++) {
      const { kind, plain, s: at } = this.piles[i];
      if (at > s && !plain && (kind === 'gift' || kind === 'rock' || kind === 'ice')) ahead[kind] = Math.min(ahead[kind], at - s);
    }
    for (const { from } of this.trails) if (from > s && from < s + SIGHT) ahead.trail = Math.min(ahead.trail, from - s);
  }

  // ------------------------------------------------------------------------------------------------ points

  private earn(points: number): number {
    const { snapshot } = this;
    const got = points * snapshot.multiplier;
    snapshot.points += got;
    // At the top a chain has nothing left to gain, so that the next mistake costs a step at once.
    snapshot.chain = Math.min(CHAIN * (MOST - 1), snapshot.chain + 1);
    snapshot.multiplier = 1 + Math.floor(snapshot.chain / CHAIN);
    this.bestMultiplier = Math.max(this.bestMultiplier, snapshot.multiplier);
    return got;
  }

  /**
   * A mistake costs one step of the multiplier and what was collected for the next one. It does not cost all of them:
   * with a stone or a slide every few seconds nobody would ever see the high ones.
   */
  private stepBack(lunge = 0): void {
    const { snapshot } = this;
    this.lunge = Math.min(LUNGE.most, this.lunge + lunge);
    snapshot.multiplier = Math.max(1, snapshot.multiplier - 1);
    snapshot.chain = CHAIN * (snapshot.multiplier - 1);
  }

  private breakChain(): void {
    this.snapshot.chain = 0;
    this.snapshot.multiplier = 1;
  }

  /** A hard wall is a mistake as well. */
  bumped(impact: number): void {
    if (impact > 4) this.stepBack(this.avalanche.phase === 'chasing' ? LUNGE.wall : 0);
  }

  // ------------------------------------------------------------------------------------------------ heaps

  private meetPiles(from: number, s: number, d: number): void {
    const { piles, car } = this;
    const front = s + car.physics.halfLength - 0.4;
    while (this.nextPile < piles.length && piles[this.nextPile].s < from - 12) this.nextPile++;
    for (let i = this.nextPile; i < piles.length && piles[i].s < front; i++) {
      if (this.touches(piles[i], from, front, d)) this.open(piles[i]);
    }
  }

  private touches(pile: Pile, from: number, front: number, d: number): boolean {
    return pile.burst < 0 && pile.s < front && pile.s >= from - 2.4 && Math.abs(pile.d - d) <= REACH * (0.6 + 0.4 * pile.size) && this.car.physics.wheelsDown > 0;
  }

  /** What others have buried. It brings the thing itself, and points only at the finish: the chain and the tasks are about the snow that everybody has. */
  private meetGifts(from: number, s: number, d: number): void {
    const { gifts, car, events } = this;
    for (const heap of gifts) {
      const { pile, gift } = heap;
      const tell = (phase: GameEventMap['snow:gift']['phase']): void => events.emit('snow:gift', { phase, id: gift.id, thing: gift.thing, by: gift.by, s: pile.s, d: pile.d });
      if (!heap.told && pile.s > s && pile.s < s + GIFT_TOLD) {
        heap.told = true;
        tell('near');
      }
      if (!this.touches(pile, from, s + car.physics.halfLength - 0.4, d)) continue;
      pile.burst = this.time;
      car.physics.knock(0.985, false);
      tell('dug');
    }
  }

  /** Puts a flag on everything that other players have left for this run. */
  plant(gifts: readonly Gift[]): void {
    this.gifts = layGifts(this.path, gifts, this);
  }

  private meetMan(from: number, s: number, d: number): void {
    const { man, car, events, hat } = this;
    if (man.hit >= 0) {
      if (this.worn || this.time - man.hit < HAT_FLIES) return;
      this.worn = true;
      events.emit('snow:man', { phase: 'worn', hat, points: 0, multiplier: 1 });
    } else if (man.s < s + car.physics.halfLength - 0.4 && man.s > from - 2.4 && Math.abs(man.d - d) < REACH && car.physics.wheelsDown > 0) {
      man.hit = this.time;
      const { multiplier } = this.snapshot;
      const points = this.earn(POINTS.man);
      car.physics.knock(0.97, false);
      events.emit('snow:man', { phase: 'hit', hat, points, multiplier });
    }
  }

  private open(pile: Pile): void {
    const { car } = this;
    pile.burst = this.time;
    const { multiplier } = this.snapshot;
    let points = 0;
    let find: FindId | null = null;
    switch (pile.kind) {
      case 'gift':
      case 'gold': {
        const list = FINDS.filter((f) => f.rare === (pile.kind === 'gold')).flatMap((f) => Array<typeof f>(this.tet && 'tet' in f ? f.tet : 1).fill(f));
        find = list[Math.min(list.length - 1, Math.floor(this.luck() * list.length))].id;
        if (pile.kind === 'gold' && this.treasures === 0 && this.special) find = this.special;
        this.finds.push(find);
        points = this.earn(POINTS[pile.kind]);
        break;
      }
      case 'boost':
        car.addEnergy(26);
        points = this.earn(POINTS.boost);
        break;
      case 'ice':
        this.iceLeft = 1.5;
        this.stepBack();
        break;
      case 'rock':
        this.stones++;
        this.stepBack();
        car.physics.knock(0.52);
        break;
    }
    if (pile.kind !== 'rock' && pile.kind !== 'ice') this.opened++;
    if (pile.kind === 'gold') this.treasures++;
    // Loose snow holds a car back a little, whatever is in it.
    if (pile.kind !== 'rock') car.physics.knock(0.985, false);
    this.events.emit('snow:pile', { vehicle: car.id, kind: pile.kind, find, points, multiplier, s: pile.s, d: pile.d });
  }

  private slip(dt: number): void {
    this.iceLeft = Math.max(0, this.iceLeft - dt);
    this.car.physics.slick = 0.5 * Math.min(1, this.iceLeft * 2.5);
  }

  // ------------------------------------------------------------------------------------------------ prints

  private follow(s: number, d: number): void {
    const { snapshot } = this;
    for (const [i, trail] of this.trails.entries()) {
      if (trail.found !== null || s < trail.from) continue;
      for (const p of trail.prints) {
        if (p.passed || p.s > s) continue;
        p.passed = true;
        p.found = s - p.s < 8 && Math.abs(p.d - d) < NEAR_PRINT;
      }
      if (s < trail.to) continue;
      trail.found = trail.prints.filter((p) => p.found).length >= trail.prints.length * 0.55;
      const { multiplier } = snapshot;
      let points = 0;
      if (trail.found) {
        snapshot.trails++;
        points = this.earn(POINTS.trail);
      }
      snapshot.left--;
      this.events.emit('snow:trail', { vehicle: this.car.id, trail: i, found: trail.found, points, multiplier, trails: snapshot.trails, needed: TRAILS_NEEDED });
      if (snapshot.trails >= TRAILS_NEEDED) this.saola = this.saola === 'unknown' ? 'waits' : this.saola;
      else if (snapshot.trails + snapshot.left < TRAILS_NEEDED) this.saola = 'gone';
    }
  }

  // ------------------------------------------------------------------------------------------------ the pheasant

  private chase(from: number, s: number, d: number): void {
    const { flight: { feathers, to }, car, events, snapshot } = this;
    if (this.bird === 'gone') return;
    if (this.bird === 'hidden') {
      if (s < this.flight.from - BIRD.seen) return;
      this.bird = 'flies';
      events.emit('snow:bird', { phase: 'rises', caught: 0, of: feathers.length, points: 0, s: this.flight.from, d: this.flight.at(this.flight.from) });
    }
    const front = s + car.physics.halfLength - 0.4;
    for (const f of feathers) {
      if (f.passed || f.s > front) continue;
      f.passed = true;
      if (f.s < from - 2.4 || Math.abs(f.d - d) > REACH) continue;
      f.caught = this.time;
      this.caught++;
      // There are many of them, one after the other: they count for themselves, and not for the chain.
      snapshot.points += POINTS.feather;
      events.emit('snow:bird', { phase: 'feather', caught: this.caught, of: feathers.length, points: POINTS.feather, s: f.s, d: f.d });
    }
    if (s < to) return;
    this.bird = 'gone';
    const stayed = this.caught >= feathers.length * BIRD.share;
    if (stayed) snapshot.points += POINTS.bird;
    events.emit('snow:bird', { phase: stayed ? 'followed' : 'left', caught: this.caught, of: feathers.length, points: stayed ? POINTS.bird : 0, s: to, d: this.flight.at(to) });
  }

  // ------------------------------------------------------------------------------------------------ the dragon

  private stir(dt: number, s: number, d: number, speed: number): void {
    const { dragon, avalanche, car, events, snapshot } = this;
    const front = s + car.physics.halfLength;
    const news = dragon.update(dt, s, front, speed, this.turn === 0 && avalanche.phase === 'chasing');
    const tell = (phase: GameEventMap['snow:dragon']['phase'], points = 0): void => events.emit('snow:dragon', { phase, points, s, d });
    snapshot.leaps = dragon.act === 'leaps' && dragon.passed === null;
    if (news) {
      // Worth the same for everybody, as with the saola: the chain does not count here.
      const points = news === 'gate' ? POINTS.gate : 0;
      snapshot.points += points;
      // Its breath is in the car.
      if (points) car.addEnergy(BREATH);
      tell(news, points);
    }
    if (dragon.reach(dt, this.time, front, d)) {
      snapshot.points += POINTS.scale;
      tell('scale', POINTS.scale);
    }
  }

  /** 0..1 how much the ground shakes because a slide on the way up has just let go. */
  get tremor(): number {
    let most = 0;
    for (const { early, age } of this.slides) if (early && age >= 0) most = Math.max(most, 1 - age / 1.8);
    return most;
  }

  /** 0..1 how well the trail under the car has been followed so far; null between trails. */
  get following(): number | null {
    const { s } = this.car.physics;
    const trail = this.trails.find((t) => t.found === null && s > t.from && s < t.to);
    if (!trail) return null;
    const passed = trail.prints.filter((p) => p.passed);
    return passed.length ? passed.filter((p) => p.found).length / passed.length : 1;
  }

  // ------------------------------------------------------------------------------------------------ avalanche

  private foretell(s: number): void {
    const phase = (['birds', 'crack'] as const)[this.omens];
    if (!phase || s < OMEN[phase]) return;
    this.omens++;
    this.events.emit('snow:omen', { phase });
  }

  private wake(dt: number, s: number, speed: number): void {
    const { avalanche: a, snapshot, car, events, runs } = this;
    if (a.phase === 'over' && snapshot.fled === null && this.turn + 1 < runs.length) {
      this.turn++;
      a.phase = 'asleep';
    }
    const run = runs[this.turn];
    if (a.phase === 'asleep') {
      if (s < run.wakes || s > run.ends) return;
      a.phase = 'chasing';
      a.s = s - run.head;
      // The second one has no long way: it comes down at full pace.
      a.speed = this.turn ? Math.max(18, 0.95 * speed) : 18;
      this.near = Infinity;
      this.lunge = this.free = 0;
      events.emit('snow:avalanche', { phase: 'start', gap: run.head, points: 0, again: this.turn > 0 });
    }
    if (a.phase === 'over') {
      // Whoever got away sees it slow down and fall back.
      if (snapshot.fled === null) return;
      this.free += dt;
      a.speed *= Math.exp(-dt / 0.55);
      a.s += a.speed * dt;
      snapshot.fled = this.free < DIES ? s - car.physics.halfLength - a.s : null;
      return;
    }
    if (a.phase === 'chasing') {
      // It means to come as close as `threat` says, and does so behind everybody. Closer than that it runs no faster than
      // a fair driver: only mistakes let it catch the car, by what they cost and by what it gains from them.
      const gap = s - car.physics.halfLength - a.s;
      this.lunge = Math.max(0, this.lunge - LUNGE.calms * dt);
      const spare = gap - threat(run, s) + this.lunge;
      const want = Math.max(this.pace(s), spare > 0 ? speed + Math.min(4.5 + 0.4 * this.lunge, spare * 0.9) : 0);
      a.speed += (want - a.speed) * (1 - Math.exp(-dt / 0.6));
      a.s += a.speed * dt;
      const left = s - car.physics.halfLength - a.s;
      this.near = Math.min(this.near, left);
      this.closest = Math.min(this.closest, left);
      snapshot.gap = Math.max(0, left);
      snapshot.danger = 1 - clamp((left - 6) / 60, 0, 1);
      if (s >= run.ends) {
        a.phase = 'over';
        this.escapes++;
        snapshot.fled = left;
        const close = this.near < NARROW;
        const points = this.earn(this.turn ? POINTS.again + (close ? POINTS.closeAgain : 0) : POINTS.escape + (close ? POINTS.close : 0));
        events.emit('snow:avalanche', { phase: close ? 'close' : 'escaped', gap: this.near, points });
        if (this.turn === 0) {
          this.dragon.leave(a.s, speed);
          events.emit('snow:dragon', { phase: 'leaves', points: 0, s, d: car.physics.d });
        }
      } else if (left <= 0) {
        a.phase = 'buried';
        this.wasBuried = snapshot.buried = true;
        snapshot.dug = this.under = this.side = 0;
        this.stuck = DIG.stuck;
        this.lost = snapshot.multiplier;
        this.breakChain();
        events.emit('snow:avalanche', { phase: 'buried', gap: 0, points: 0 });
      }
      if (this.avalanche.phase !== 'chasing') {
        snapshot.gap = null;
        snapshot.danger = 0;
      }
    } else {
      // It rolls over the car and on to where it comes to rest.
      a.speed += (34 - a.speed) * (1 - Math.exp(-dt / 0.5));
      a.s = Math.min(run.ends, a.s + a.speed * dt);
      if (snapshot.buried) this.dig(dt);
      if (a.s >= run.ends) a.phase = 'over';
    }
    if (a.phase === 'over') snapshot.buried = false;
  }

  private dig(dt: number): void {
    const { snapshot, car, events } = this;
    const { steer } = car.physics;
    this.under += dt;
    this.stuck -= dt;
    const side = Math.abs(steer) > DIG.side ? Math.sign(steer) : this.side;
    if (side !== this.side) {
      // The first turn of the wheel only says which side it starts from.
      if (this.side !== 0) {
        this.stuck -= DIG.swing;
        events.emit('snow:dig', { phase: 'swing', side, kept: 0 });
      }
      this.side = side;
    }
    const left = Math.max(this.stuck, DIG.least - this.under);
    snapshot.dug = clamp(1 - left / DIG.stuck, 0, 1);
    if (left > 0) return;
    snapshot.buried = false;
    const kept = DIG.stuck - this.under >= DIG.quick ? Math.ceil(this.lost / 2) : 1;
    if (kept > snapshot.multiplier) {
      snapshot.multiplier = kept;
      snapshot.chain = CHAIN * (kept - 1);
    }
    events.emit('snow:dig', { phase: 'free', side: this.side, kept });
  }

  private slideOver(dt: number, s: number, d: number, speed: number): void {
    const { car, avalanche, events } = this;
    let deep = this.snapshot.buried ? 1 : 0;
    let shove = 0;
    for (const [i, slide] of this.slides.entries()) {
      if (slide.age < 0) {
        const due = (slide.early || avalanche.phase === 'chasing') && s < slide.s && (slide.s - s) / Math.max(8, speed) < slide.lead;
        const swept = avalanche.phase !== 'asleep' && avalanche.s > slide.s - 4;
        if (!due && !swept) continue;
        slide.age = 0;
        events.emit('snow:slide', { phase: 'loose', index: i, early: slide.early, s: slide.s, points: 0 });
      }
      slide.age += dt;
      if (slide.passed) continue;
      const beside = Math.abs(s - slide.s) - SLIDE_HALF;
      if (beside < 0) {
        const depth = clamp((d + 0.9 - slideEdge(this.path, slide)) / 1.6, 0, 1) * clamp(-beside / 2, 0, 1);
        if (depth > 0.15 && !slide.touched) {
          slide.touched = true;
          this.stepBack(slide.early ? 0 : LUNGE.slide);
          events.emit('snow:slide', { phase: 'hit', index: i, early: slide.early, s: slide.s, points: 0 });
        }
        deep = Math.max(deep, depth * 0.62);
        shove = Math.max(shove, depth * (slide.age < SLIDE_TIME ? 5 : 1));
      } else if (s > slide.s) {
        slide.passed = true;
        if (slide.touched || (!slide.early && avalanche.phase !== 'chasing')) continue;
        this.dodged++;
        events.emit('snow:slide', { phase: 'dodged', index: i, early: slide.early, s: slide.s, points: this.earn(POINTS.dodge) });
      }
    }
    car.physics.mire = deep;
    car.physics.shove = shove;
  }

  // ------------------------------------------------------------------------------------------------ saola

  private lookForSaola(s: number): void {
    const { events } = this;
    if (!this.glimpsed && s > SAOLA.glimpse - 120) {
      this.glimpsed = true;
      if (s < SAOLA.glimpse) events.emit('snow:saola', { phase: 'glimpse', points: 0 });
    }
    if (s < SAOLA.meets - SAOLA.seen || this.saola === 'met' || this.saola === 'gone') return;
    if (this.saola !== 'waits') {
      this.saola = 'gone';
      return;
    }
    this.saola = 'met';
    // Worth the same for everybody: the chain does not count here.
    this.snapshot.points += POINTS.saola;
    events.emit('snow:saola', { phase: 'met', points: POINTS.saola });
  }

  // ------------------------------------------------------------------------------------------------ the end

  results(time: number): HuntResults {
    const timeBonus = Math.round(Math.max(0, PAR - time) * PER_SECOND);
    const dug = this.gifts.filter(({ pile }) => pile.burst >= 0).map(({ gift }) => gift);
    // Like the time, they count once the run is over.
    const giftBonus = Number.isFinite(time) ? dug.length * GIFT_POINTS + this.thanks : 0;
    const points = this.snapshot.points + timeBonus + giftBonus;
    return {
      kind: this.kind, points, timeBonus, gifts: dug, giftBonus, medal: MEDALS[medalsFor(points) - 1] ?? null,
      opened: this.opened, heaps: this.piles.filter((p) => p.kind !== 'rock' && p.kind !== 'ice').length, stones: this.stones,
      treasures: this.treasures, trails: this.snapshot.trails, laid: this.trails.length, dodged: this.dodged, slides: this.slides.length,
      avalanche: this.wasBuried ? 'buried' : this.escapes ? 'escaped' : 'none', escapes: this.escapes, closest: Number.isFinite(this.closest) ? Math.max(0, this.closest) : null,
      saola: this.saola === 'met', gate: this.dragon.passed === true, scale: this.dragon.scale.caught >= 0, multiplier: this.bestMultiplier, finds: [...new Set(this.finds)], marks: [...this.marks],
    };
  }
}
