import { RIVALS } from '../config/Rivals';
import type { Difficulty, RaceResults, SeasonEntry, TrackCard, VehicleCard } from '../core/types';
import { afterService, arriving, JOBS, leastOf, serviced, type Job, type Worn } from '../features/service/Service';
import { createRandom } from '../world/road/noise';

/**
 * The championship: one season over every pass that can be driven, always against the same seven rivals.
 *
 * The rules, as they are told to the player on the season page:
 *  - 15, 12, 10, 8, 6, 4, 2 and 1 point by place, for cars that finish. One more for the fastest final sector, which runs
 *    from the last checkpoint to the finish line: the same idea on every pass, and open to a car far behind.
 *  - Equal points: more wins decide, then more second places and so on, then the better place in the latest race.
 *  - A race can be driven again until the next one is started. The latest finish counts, not the best one; a run that is
 *    broken off changes nothing. So a player never loses a result by closing the page, and never has to pick one.
 *  - The player starts at the back, as in every race here. In front of him the rivals line up in reverse order of the
 *    table, so that their leader has work to do as well.
 *  - Between two races the crew has time for two of three jobs (src/features/service). The one left out may be chosen until
 *    the next race starts, and a race that is driven again starts with the same car.
 *  - The difficulty stays for the whole season. The car is whatever the player drives at the moment.
 *
 * Nothing in here knows a screen or a race in progress; what it holds is what is saved.
 */
export const POINTS: readonly number[] = [15, 12, 10, 8, 6, 4, 2, 1];
export const SPRINT_POINT = 1;
/** Fewer passes than this are no season. */
export const LEAST_TRACKS = 3;
/** The player's id among the drivers. */
export const PLAYER = 'player';

export interface SeasonRace {
  trackId: string;
  /** Drivers by place. */
  order: string[];
  /** Drivers at the end of `order` who did not finish: no points. */
  lost: number;
  /** Who was fastest through the final sector, and in how many seconds. */
  sprint: string | null;
  sprintTime: number | null;
  /** The player's race: seconds, car, whether it was his best on this track so far. */
  time: number;
  vehicleId: string;
  record: boolean;
  /** How the cars came to the crew afterwards, by driver. Missing where that does not count. */
  worn?: Record<string, Worn>;
}

export interface Season {
  difficulty: Difficulty;
  /** ISO date. Also decides the grid of the first race. */
  started: string;
  /** Track ids in the order of the season, fixed at its start: a track that is added later belongs to the next season. */
  route: string[];
  /** The cars of the rivals, by driver. */
  cars: Record<string, string>;
  /** Every race driven so far. */
  races: SeasonRace[];
  /** The last race may still be driven again. */
  open: boolean;
  /** By race: what the player's crew has left out before it, where the player has decided. */
  skips?: (Job | null)[];
}

/** The best season so far at one difficulty. */
export interface SeasonRecord {
  place: number;
  points: number;
  wins: number;
  races: number;
  date: string;
}

export interface ChampionshipSave {
  season: Season | null;
  best: Partial<Record<Difficulty, SeasonRecord>>;
}

/** One line of the points table. */
export interface SeasonRow {
  driver: string;
  points: number;
  /** Place in each race, 0 for a race that was not finished. */
  places: number[];
  /** Final sectors won. */
  sprints: number;
}

/** What the ceremony shows. */
export interface SeasonEnd {
  season: Season;
  table: SeasonRow[];
  /** The best season at this difficulty before this one. */
  previous: SeasonRecord | null;
  isBest: boolean;
}

const OPENER = 'haivan';
/** The canyon of Mã Pì Lèng: whatever comes after it would be less. */
const FINALE = 'mapileng';

/** The passes that can be driven, in the order of a season: Hải Vân, then harder and harder, the greatest view last. */
export function seasonRoute(tracks: readonly TrackCard[]): TrackCard[] {
  const rank = (t: TrackCard): number => (t.id === OPENER ? 0 : t.id === FINALE ? 9 : t.difficulty);
  // Sorting is stable, so equally hard passes stay in the order of the track list.
  return tracks.filter((t) => t.available).sort((a, b) => rank(a) - rank(b));
}

/** Points of each driver in one race. */
export function pointsOf(race: SeasonRace): Map<string, number> {
  const points = new Map(race.order.map((driver, i) => [driver, i < race.order.length - race.lost ? (POINTS[i] ?? 0) : 0]));
  if (race.sprint !== null) points.set(race.sprint, (points.get(race.sprint) ?? 0) + SPRINT_POINT);
  return points;
}

/** The points table after these races, champion first. */
export function seasonTable(races: readonly SeasonRace[], drivers: readonly string[] = [...RIVALS.map((r) => r.id), PLAYER]): SeasonRow[] {
  const rows = drivers.map((driver): SeasonRow => ({ driver, points: 0, places: [], sprints: 0 }));
  for (const race of races) {
    const points = pointsOf(race);
    for (const row of rows) {
      const place = race.order.indexOf(row.driver) + 1;
      row.points += points.get(row.driver) ?? 0;
      row.places.push(place > race.order.length - race.lost ? 0 : place);
      if (race.sprint === row.driver) row.sprints++;
    }
  }
  const count = (row: SeasonRow, place: number): number => row.places.filter((p) => p === place).length;
  return rows.sort((a, b) => {
    if (a.points !== b.points) return b.points - a.points;
    for (let place = 1; place <= drivers.length; place++) {
      const more = count(b, place) - count(a, place);
      if (more) return more;
    }
    // Nobody shares a place, so the latest race that both or one of them finished parts any two drivers.
    for (let i = races.length - 1; i >= 0; i--) {
      const gap = (a.places[i] || Infinity) - (b.places[i] || Infinity);
      if (gap) return gap;
    }
    return 0;
  });
}

/** Gives the rivals cars that suit them, every car of the game about equally often. */
export function assignCars(vehicles: readonly VehicleCard[]): Record<string, string> {
  const pairs = RIVALS.flatMap((rival) => vehicles.map((car) => {
    const { speed, acceleration, handling, boost } = car.stats;
    return { rival: rival.id, car: car.id, fit: car.stats[rival.suits] - (speed + acceleration + handling + boost) / 4 };
  })).sort((a, b) => b.fit - a.fit);
  const cars: Record<string, string> = {};
  const used = new Map<string, number>();
  for (let round = 1; Object.keys(cars).length < RIVALS.length && vehicles.length; round++) {
    for (const { rival, car } of pairs) {
      if (rival in cars || (used.get(car) ?? 0) >= round) continue;
      cars[rival] = car;
      used.set(car, (used.get(car) ?? 0) + 1);
    }
  }
  return cars;
}

const DRIVERS: ReadonlySet<string> = new Set([...RIVALS.map((r) => r.id), PLAYER]);
const LEVELS: readonly string[] = ['easy', 'normal', 'hard', 'expert'] satisfies Difficulty[];
const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

const isShare = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;

/** Of every driver, or of nobody. */
function goodWorn(stored: unknown): Record<string, Worn> | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const cars = stored as Record<string, Worn | null>;
  const out: Record<string, Worn> = {};
  for (const driver of DRIVERS) {
    const car = cars[driver];
    if (!isShare(car?.wear) || !isShare(car.damage)) return null;
    out[driver] = { wear: car.wear, damage: car.damage };
  }
  return out;
}

function goodRace(stored: unknown, trackId: string): SeasonRace | null {
  const r = stored as SeasonRace | null;
  if (typeof r !== 'object' || r === null || r.trackId !== trackId || !Array.isArray(r.order)) return null;
  // Every driver exactly once.
  if (r.order.length !== DRIVERS.size || new Set(r.order).size !== DRIVERS.size || !r.order.every((d) => DRIVERS.has(d))) return null;
  if (!isTime(r.time)) return null;
  const sprint = DRIVERS.has(r.sprint ?? '') && isTime(r.sprintTime) ? r.sprint : null;
  const worn = goodWorn(r.worn);
  return {
    trackId, order: [...r.order], time: r.time, sprint, sprintTime: sprint === null ? null : r.sprintTime, record: r.record === true,
    lost: Number.isInteger(r.lost) ? Math.min(DRIVERS.size - 1, Math.max(0, r.lost)) : 0, vehicleId: isText(r.vehicleId) ? r.vehicleId : '',
    ...(worn && { worn }),
  };
}

function goodSeason(stored: unknown): Season | null {
  const s = stored as Season | null;
  if (typeof s !== 'object' || s === null || !LEVELS.includes(s.difficulty) || !isText(s.started)) return null;
  if (!Array.isArray(s.route) || !s.route.length || !s.route.every(isText) || new Set(s.route).size !== s.route.length) return null;
  if (!Array.isArray(s.races) || s.races.length > s.route.length) return null;
  const races = s.races.map((race, i) => goodRace(race, s.route[i]));
  if (races.includes(null)) return null;
  const cars = typeof s.cars === 'object' && s.cars !== null ? s.cars : {};
  const skips = Array.isArray(s.skips) ? s.skips.slice(0, s.route.length).map((job) => JOBS.find((j) => j === job) ?? null) : null;
  return {
    difficulty: s.difficulty, started: s.started, route: [...s.route], races: races as SeasonRace[], open: s.open === true && races.length > 0,
    cars: Object.fromEntries(Object.entries(cars).filter(([driver, car]) => DRIVERS.has(driver) && isText(car))),
    ...(skips && { skips }),
  };
}

/** Reads a stored championship. A season that cannot be right is dropped as a whole: half of one would be worse. */
export function readChampionship(stored: unknown): ChampionshipSave {
  const source = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<ChampionshipSave>;
  const best: ChampionshipSave['best'] = {};
  if (typeof source.best === 'object' && source.best !== null) {
    for (const [level, r] of Object.entries(source.best) as [Difficulty, SeasonRecord][]) {
      if (!LEVELS.includes(level) || typeof r !== 'object' || r === null) continue;
      if ([r.place, r.points, r.wins, r.races].every((n) => Number.isInteger(n) && n >= 0) && r.place > 0 && r.races > 0 && isText(r.date)) best[level] = { ...r };
    }
  }
  return { season: goodSeason(source.season), best };
}

/** By place, then by the share of the points there were to win: seasons may differ in length. */
export function betterSeason(a: SeasonRecord, b: SeasonRecord): boolean {
  return a.place !== b.place ? a.place < b.place : a.points / a.races > b.points / b.races;
}

/** The season being driven, kept in the save. */
export class Championship {
  /** The passes of a season started today. */
  readonly route: readonly TrackCard[];
  /** The season that has just ended, for the ceremony. */
  last: SeasonEnd | null = null;
  /** The page of the season has still to show how the points of the latest race were added. */
  fresh = false;
  /** Runs of this visit: no two are drawn alike. */
  private tries = 0;

  constructor(private readonly o: { tracks: readonly TrackCard[]; vehicles: readonly VehicleCard[]; saved: ChampionshipSave; save(): void }) {
    this.route = seasonRoute(o.tracks);
  }

  /** Whether there are enough passes for one. */
  get offered(): boolean {
    return this.route.length >= LEAST_TRACKS;
  }

  /** The season under way. One with a pass that is closed today (a preview that is over) has to wait for it. */
  get season(): Season | null {
    return this.offered && !this.missing.length ? this.o.saved.season : null;
  }

  /** The closed passes a season under way is waiting for. A new season would take its place. */
  get missing(): string[] {
    return this.o.saved.season?.route.filter((id) => !this.route.some((t) => t.id === id)) ?? [];
  }

  best(difficulty: Difficulty): SeasonRecord | null {
    return this.o.saved.best[difficulty] ?? null;
  }

  begin(difficulty: Difficulty, now = new Date()): Season {
    this.fresh = false;
    this.o.saved.season = {
      difficulty, started: now.toISOString(), route: this.route.map((t) => t.id), cars: assignCars(this.o.vehicles), races: [], open: false,
    };
    this.o.save();
    return this.o.saved.season;
  }

  giveUp(): void {
    this.o.saved.season = null;
    this.fresh = false;
    this.o.save();
  }

  /** Races whose result stands. */
  get settled(): number {
    const { season } = this;
    return season ? season.races.length - (season.open ? 1 : 0) : 0;
  }

  /** The pass that comes next, null after the last one. While a race may still be driven again, the one after it. */
  get next(): TrackCard | null {
    const { season } = this;
    return this.route.find((t) => t.id === season?.route[season.races.length]) ?? null;
  }

  /** The race that may still be driven again. */
  get latest(): SeasonRace | null {
    const { season } = this;
    return season?.open ? season.races[season.races.length - 1] : null;
  }

  /** The table after so many races, by default after all that were driven. */
  table(races = Infinity): SeasonRow[] {
    return seasonTable(this.season?.races.slice(0, races) ?? []);
  }

  /** The car of a rival: his of this season, or the one he would get in the next. The first of the list if it has left the game. */
  carOf(driver: string, season = this.season): string {
    const { vehicles } = this.o;
    const id = (season?.cars ?? assignCars(vehicles))[driver];
    return vehicles.find((v) => v.id === id)?.id ?? vehicles[0].id;
  }

  /** What the crew finds before the next race, and the job it leaves out: the one the player has named, or else the one missed least. */
  get crew(): { car: Worn; skip: Job } | null {
    const { season } = this;
    const car = this.next && serviced() ? season?.races.at(-1)?.worn?.[PLAYER] : undefined;
    return car ? { car, skip: season!.skips?.[season!.races.length] ?? leastOf(car) } : null;
  }

  /** The player decides what is left out before the next race. */
  leaveOut(job: Job): void {
    const { season } = this;
    if (!season || !this.crew) return;
    const { length } = season.races;
    season.skips = Array.from({ length: length + 1 }, (_, i) => (i === length ? job : (season.skips?.[i] ?? null)));
    this.o.save();
  }

  /** The result of the latest race stands from now on: the next one is on the grid. */
  accept(): void {
    const { season } = this;
    if (!season?.open) return;
    season.open = false;
    this.o.save();
  }

  /**
   * What the race needs to know: the track, and the field in the order of the grid. While the latest race may be driven
   * again it is that one, with `next` the one after it.
   */
  entry(next = false): { trackId: string; entry: SeasonEntry } | null {
    const { season } = this;
    const round = next ? (season?.races.length ?? 0) : this.settled;
    if (!season || round >= season.route.length) return null;
    // The first grid is drawn, once for the season: a race that is driven again starts the same way.
    const random = createRandom([...season.started].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7));
    const lots = new Map(RIVALS.map((r) => [r.id, random()]));
    const table = seasonTable(season.races.slice(0, round));
    const place = (id: string): number => table.findIndex((row) => row.driver === id);
    const worn = serviced() ? season.races[round - 1]?.worn : undefined;
    const field = [...RIVALS].sort((a, b) => (round ? place(b.id) - place(a.id) : lots.get(a.id)! - lots.get(b.id)!));
    return {
      trackId: season.route[round],
      entry: {
        round: round + 1,
        rounds: season.route.length,
        seed: 5000 + round * 997 + 131 * this.tries++,
        field: field.map((r) => ({ driver: r.id, vehicleId: this.carOf(r.id), paintHex: r.paintHex })),
        ...(worn && {
          cars: Object.fromEntries(Object.entries(worn).map(([driver, car]) => [driver, afterService(car, (driver === PLAYER && season.skips?.[round]) || leastOf(car))])),
        }),
      },
    };
  }

  /** Writes down a finished race, over the last one if that was driven again. */
  submit(r: RaceResults): void {
    const { season } = this;
    const round = this.settled;
    if (!season || r.config.mode !== 'championship' || r.config.trackId !== season.route[round]) return;
    // A personal best stays one, also when the race is driven again more slowly.
    const record = r.isRecord || (season.races[round]?.record ?? false);
    const finished = r.standings.filter((s) => s.time !== null);
    const sprinter = finished.reduce<(typeof finished)[number] | null>((best, s) => (s.sprint !== null && (best === null || s.sprint < best.sprint!) ? s : best), null);
    season.races.length = round;
    // What was planned for the next race belonged to the run that this one replaces.
    if (season.skips) season.skips.length = Math.min(season.skips.length, round + 1);
    season.races.push({
      trackId: r.config.trackId,
      order: [...finished, ...r.standings.filter((s) => s.time === null)].map((s) => s.driver),
      lost: r.standings.length - finished.length,
      sprint: sprinter?.driver ?? null,
      sprintTime: sprinter?.sprint ?? null,
      time: r.time,
      vehicleId: r.config.vehicleId,
      record,
      ...(serviced() && r.standings.every((s) => s.worn) && { worn: Object.fromEntries(r.standings.map((s) => [s.driver, arriving(s.worn!)])) }),
    });
    season.open = true;
    this.fresh = true;
    this.o.save();
  }

  /** Every pass is driven: the table stands, the season goes into the records and makes room for the next one. */
  finish(): SeasonEnd | null {
    const { season } = this;
    if (!season || season.races.length < season.route.length) return null;
    season.open = false;
    const table = seasonTable(season.races);
    const mine = table.findIndex((row) => row.driver === PLAYER);
    const run: SeasonRecord = {
      place: mine + 1, points: table[mine].points, wins: table[mine].places.filter((p) => p === 1).length, races: season.races.length,
      date: new Date().toISOString(),
    };
    const previous = this.best(season.difficulty);
    const isBest = !previous || betterSeason(run, previous);
    if (isBest) this.o.saved.best[season.difficulty] = run;
    this.last = { season, table, previous, isBest };
    this.o.saved.season = null;
    this.fresh = false;
    this.o.save();
    return this.last;
  }
}
