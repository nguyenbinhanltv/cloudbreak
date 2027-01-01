import { DEFAULT_LANGUAGE } from '../i18n';
import { GRAPHICS } from '../config/GraphicsConfig';
import { betterSeason, readChampionship, type ChampionshipSave } from '../racing/Championship';
import { SCALES } from '../racing/dragon';
import { joinGiftLogs, readGiftLog, type GiftLog } from '../racing/gifts';
import { isHat, type HatId } from '../racing/hats';
import type { DayLog, DayRun, GameMode, RaceConfig, Settings, TrackRecord } from './types';

const KEY = 'vetnang.save.v1';

export const DEFAULT_SETTINGS: Settings = {
  language: DEFAULT_LANGUAGE,
  quality: 'auto',
  volume: { master: 0.85, engine: 0.75, effects: 0.85, ambience: 0.7 },
  camera: { distance: 1, height: 1, fov: 1, shake: 0.6 },
  reducedMotion: null,
  lessons: true,
  racingLine: 'off',
  telemetry: false,
  vibration: true,
  controls: { autoAccelerate: false, steerAssist: 0.35, touchOpacity: 0.55, touch: null },
};

/** Empty names stand for the first track, its own weather and the first paint: Game fills them in. */
export const DEFAULT_SELECTION: RaceConfig = {
  mode: 'quick',
  trackId: '',
  weatherId: '',
  vehicleId: 'saola',
  paintId: '',
  difficulty: 'normal',
  opponents: 3,
};

interface SaveFile {
  settings: Settings;
  selection: RaceConfig;
  /** By track id. */
  weathers: Record<string, string>;
  /** By vehicle id. */
  paints: Record<string, string>;
  records: Record<string, TrackRecord>;
  championship: ChampionshipSave;
  /** What was found in the snow and how often, by id. */
  finds: Record<string, number>;
  /** Hats that snowmen have lost, in the order in which they came, and the one the car wears. */
  hats: HatId[];
  hat: HatId | null;
  /** The days on which the dragon left a scale, seven at most, and whether its cloud follows the car. */
  scales: string[];
  wake: boolean;
  /** The best run on the snow of one day. */
  today: DayBest | null;
  /** What was done on the snow of the last day that was played. */
  log: DayLog | null;
  /** What was buried in the snow and dug out of it. */
  gifts: GiftLog;
}

export interface DayBest {
  day: string;
  points: number;
  run?: DayRun;
}

/** Keeps only the keys that exist in the defaults, with matching types, so an old or edited save cannot break the game. */
function merge<T>(defaults: T, stored: unknown): T {
  if (typeof defaults !== 'object' || defaults === null) return typeof stored === typeof defaults ? (stored as T) : defaults;
  const source = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>;
  const out = {} as Record<string, unknown>;
  for (const [key, value] of Object.entries(defaults)) out[key] = value === null ? (source[key] ?? null) : merge(value, source[key]);
  return out as T;
}

/** Settings that `merge` cannot judge by their type: unknown names and numbers outside the sliders. */
function sane(settings: Settings): Settings {
  const between = (value: number, lo: number, hi: number, or: number): number => (Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : or);
  const { volume, camera, controls } = settings;
  const fresh = DEFAULT_SETTINGS;
  if (settings.quality !== 'auto' && !Object.hasOwn(GRAPHICS, settings.quality)) settings.quality = 'auto';
  for (const key of Object.keys(volume) as (keyof typeof volume)[]) volume[key] = between(volume[key], 0, 1, fresh.volume[key]);
  camera.distance = between(camera.distance, 0.7, 1.5, 1);
  camera.height = between(camera.height, 0.7, 1.5, 1);
  camera.fov = between(camera.fov, 0.8, 1.25, 1);
  camera.shake = between(camera.shake, 0, 1, fresh.camera.shake);
  controls.steerAssist = between(controls.steerAssist, 0, 1, fresh.controls.steerAssist);
  controls.touchOpacity = between(controls.touchOpacity, 0.2, 1, fresh.controls.touchOpacity);
  if (typeof controls.touch !== 'boolean') controls.touch = null;
  if (!(['off', 'brake', 'full'] as const).includes(settings.racingLine)) settings.racingLine = fresh.racingLine;
  if (typeof settings.reducedMotion !== 'boolean') settings.reducedMotion = null;
  return settings;
}

function readFile(storage: Pick<Storage, 'getItem'> | null): Partial<SaveFile> {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(KEY) ?? '{}');
    if (typeof parsed === 'object' && parsed !== null) return parsed as Partial<SaveFile>;
  } catch {
    // Unreadable save: start fresh.
  }
  return {};
}

/** What a player has chosen himself for each track or car. Saves from before there was a list have only the last choice. */
function ownChoices(list: unknown, key?: string, last?: string): Record<string, string> {
  const source = list ?? (key ? { [key]: last } : {});
  if (typeof source !== 'object') return {};
  return Object.fromEntries(Object.entries(source as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
}

/** Every car has a record of its own on every road, for each mode. */
const place = (trackId: string, mode: string, vehicleId: string): string => `${trackId}:${mode}:${vehicleId}`;

/** The points of a run in the modes that are about points. */
const pointsOf = (run: TrackRecord, mode: string): number | undefined => (mode === 'drift' ? run.driftScore : run.points);
const BY_POINTS: readonly string[] = ['drift', 'snow'] satisfies GameMode[];

/** Whether run `a` beats run `b`: by points in the drift challenge and in the snow, by time everywhere else, both as exact as the screen shows them. */
function beats(a: TrackRecord, b: TrackRecord, mode: string): boolean {
  return BY_POINTS.includes(mode) ? Math.round(pointsOf(a, mode) ?? 0) > Math.round(pointsOf(b, mode) ?? 0) : Math.round(a.time * 1000) < Math.round(b.time * 1000);
}

/** Saves from the time with one car have no car in the name of a record: it goes to the one it was driven in. */
function goodRecords(stored: unknown): Record<string, TrackRecord> {
  const out: Record<string, TrackRecord> = {};
  if (typeof stored !== 'object' || stored === null) return out;
  for (const [key, r] of Object.entries(stored as Record<string, TrackRecord>)) {
    if (!r || !Number.isFinite(r.time) || r.time <= 0 || !Array.isArray(r.splits) || !r.splits.every(Number.isFinite)) continue;
    const [trackId, mode, vehicleId = r.vehicleId || DEFAULT_SELECTION.vehicleId] = key.split(':');
    if (BY_POINTS.includes(mode) && !Number.isFinite(pointsOf(r, mode))) continue;
    if ([r.driftScore, r.points].some((n) => n !== undefined && !Number.isFinite(n))) continue;
    const at = place(trackId, mode, vehicleId);
    if (!out[at] || beats(r, out[at], mode)) out[at] = r;
  }
  return out;
}

function goodFinds(stored: unknown): Record<string, number> {
  if (typeof stored !== 'object' || stored === null) return {};
  return Object.fromEntries(Object.entries(stored).filter((e): e is [string, number] => Number.isFinite(e[1]) && e[1] > 0));
}

const goodHats = (stored: unknown): HatId[] => (Array.isArray(stored) ? [...new Set(stored.filter(isHat))] : []);

const goodScales = (stored: unknown): string[] =>
  (Array.isArray(stored) ? [...new Set(stored.filter((day): day is string => typeof day === 'string' && !Number.isNaN(Date.parse(day))))].sort().slice(0, SCALES) : []);

function goodLog(stored: unknown): DayLog | null {
  const { day, done, streak } = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<DayLog>;
  if (typeof day !== 'string' || Number.isNaN(Date.parse(day)) || !Array.isArray(done)) return null;
  return { day, done: done.filter((key) => typeof key === 'string'), streak: Number.isInteger(streak) && streak! > 0 ? streak! : 1 };
}

function goodDay(stored: unknown): DayBest | null {
  const { day, points, run } = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<DayBest>;
  if (typeof day !== 'string' || !Number.isFinite(points)) return null;
  const good = typeof run?.ghost === 'string' && typeof run.vehicleId === 'string' && Array.isArray(run.marks) && run.marks.every(Number.isFinite);
  return { day, points: points!, ...(good && { run }) };
}

/** The parts another tab may change as well, as this tab last read or wrote them. */
interface Known {
  settings: string;
  hat: HatId | null;
  wake: boolean;
  selection: string;
  season: string;
  weathers: Record<string, string>;
  paints: Record<string, string>;
}

function withoutGhosts(records: Record<string, TrackRecord>): Record<string, TrackRecord> {
  return Object.fromEntries(Object.entries(records).map(([key, { ghost: _, ...run }]) => [key, run]));
}

/** Settings, last selection and personal records in localStorage. Works without storage too (private windows). */
export class SaveData {
  /** Called every time something could not be stored: the browser forbids it, or its room is used up. */
  onRefused: (() => void) | null = null;
  readonly settings: Settings;
  readonly selection: RaceConfig;
  /** The weather the player has chosen for a track, by track id. The others race in the weather they were made for. */
  readonly weathers: Record<string, string>;
  /** The paint the player has given to a car, by vehicle id. The others wear their own. */
  readonly paints: Record<string, string>;
  /** The season under way and the best ones. Championship.ts changes it in place. */
  readonly championship: ChampionshipSave;
  readonly finds: Record<string, number>;
  readonly hats: HatId[];
  readonly scales: string[];
  wake: boolean;
  /** On the roof of the car, on every road. */
  hat: HatId | null;
  /** A hat has come that is not stored yet. */
  private loose = false;
  /** src/core/GiftPost.ts changes it. */
  gifts: GiftLog;
  private today: DayBest | null;
  private log: DayLog | null;
  private readonly records: Record<string, TrackRecord>;
  private known: Known;

  /** `first`: the mode for somebody who has not chosen one yet. */
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage(), first: GameMode = DEFAULT_SELECTION.mode) {
    const stored = readFile(this.storage);
    this.settings = sane(merge(DEFAULT_SETTINGS, stored.settings));
    this.selection = merge({ ...DEFAULT_SELECTION, mode: first }, stored.selection);
    const last = stored.selection;
    this.weathers = ownChoices(stored.weathers, last?.trackId, last?.weatherId);
    this.paints = ownChoices(stored.paints, last?.vehicleId, last?.paintId);
    this.records = goodRecords(stored.records);
    this.championship = readChampionship(stored.championship);
    this.finds = goodFinds(stored.finds);
    this.hats = goodHats(stored.hats);
    this.hat = this.hats.find((id) => id === stored.hat) ?? null;
    this.scales = goodScales(stored.scales);
    this.wake = stored.wake !== false;
    this.today = goodDay(stored.today);
    this.log = goodLog(stored.log);
    this.gifts = readGiftLog(stored.gifts);
    this.known = this.present();
  }

  private present(): Known {
    return {
      settings: JSON.stringify(this.settings), selection: JSON.stringify(this.selection), season: JSON.stringify(this.championship.season),
      weathers: { ...this.weathers }, paints: { ...this.paints }, hat: this.hat, wake: this.wake,
    };
  }

  /** The record of one car, or the best of all of them. */
  record(trackId: string, mode: GameMode, vehicleId?: string): TrackRecord | null {
    if (vehicleId !== undefined) return this.records[place(trackId, mode, vehicleId)] ?? null;
    let best: TrackRecord | null = null;
    for (const [key, run] of Object.entries(this.records)) {
      if (key.startsWith(place(trackId, mode, '')) && (!best || beats(run, best, mode))) best = run;
    }
    return best;
  }

  /** What a run is measured against, and whose ghost comes along: the record of this car, or while it has none the best of the others. */
  reference(trackId: string, mode: GameMode, vehicleId: string): TrackRecord | null {
    return this.record(trackId, mode, vehicleId) ?? this.record(trackId, mode);
  }

  /** Stores the run when it beats the record of its car. Returns the one before. */
  submit(trackId: string, mode: GameMode, run: TrackRecord): { previous: TrackRecord | null; isRecord: boolean } {
    this.adopt();
    const previous = this.record(trackId, mode, run.vehicleId);
    const isRecord = !previous || beats(run, previous, mode);
    if (isRecord) {
      this.records[place(trackId, mode, run.vehicleId)] = run;
      this.save();
    }
    return { previous, isRecord };
  }

  /** Puts what was found into the album. Returns what is new in it. */
  collect(found: readonly string[]): string[] {
    this.adopt();
    const fresh = found.filter((id) => !this.finds[id]);
    for (const id of found) this.finds[id] = (this.finds[id] ?? 0) + 1;
    if (found.length) this.save();
    return fresh;
  }

  /** A snowman's hat stays with the player. Storing takes a while, so that has to wait for `store`: he is driving. */
  keepHat(id: HatId): void {
    if (this.hats.includes(id)) return;
    this.hats.push(id);
    this.loose = true;
  }

  /** One of the dragon's scales a day, until there are all of them. True when this one is new. Stored by `store` as well. */
  keepScale(day: string): boolean {
    if (this.scales.includes(day) || this.scales.length >= SCALES) return false;
    this.scales.push(day);
    this.loose = true;
    return true;
  }

  /** Whether the cloud follows the car. */
  trail(on: boolean): void {
    this.wake = on;
    this.save();
  }

  store(): void {
    if (this.loose) this.save();
  }

  /** Something has changed that `store` is to write. */
  later(): void {
    this.loose = true;
  }

  /** Null: none. */
  wear(id: HatId | null): void {
    this.hat = this.hats.find((own) => own === id) ?? null;
    this.save();
  }

  /** The best run on the snow of that day. */
  bestOf(day: string): number | null {
    return this.today?.day === day ? this.today.points : null;
  }

  /** That run itself. */
  runOf(day: string): DayRun | null {
    return (this.today?.day === day && this.today.run) || null;
  }

  /** What was done on that day, and how many days it is by now. */
  logOf(day: string): DayLog {
    const { log } = this;
    if (log?.day === day) return log;
    // Every day without a run takes one away; the day itself still has its evening.
    const missed = log ? Math.max(0, Math.round((Date.parse(day) - Date.parse(log.day)) / 864e5) - 1) : 0;
    return { day, done: [], streak: Math.max(0, (log?.streak ?? 0) - missed) };
  }

  /** The day of the last run on the snow that was driven to its end. */
  get lastDay(): string | null {
    return this.log?.day ?? null;
  }

  /** A run on the snow of a day is over, with these tasks done. */
  playDay(day: string, done: readonly string[]): DayLog {
    this.adopt();
    const before = this.logOf(day);
    const played = this.log?.day === day;
    const log = { day, done: [...new Set([...before.done, ...done])], streak: before.streak + (played ? 0 : 1) };
    // A clock that was put back changes nothing.
    if (!this.log || day >= this.log.day) {
      this.log = log;
      this.save();
    }
    return log;
  }

  /** Remembers a run on the snow of a day when it is the best one. Returns the best before. */
  submitDay(day: string, points: number, run?: DayRun): number | null {
    this.adopt();
    const before = this.bestOf(day);
    if (before === null || points > before) {
      this.today = { day, points, ...(run && { run }) };
      this.save();
    }
    return before;
  }

  /** The game may be open in several tabs: each one only writes what was changed in it. */
  save(): void {
    const file = this.adopt();
    const { known, weathers, paints, records, championship, finds, hats, hat, scales, wake, log, gifts } = this;
    this.loose = false;
    // Every tab goes on with its own settings and its own choice of car and track, but what another one has stored stays stored.
    const settings = JSON.stringify(this.settings) === known.settings && file.settings ? sane(merge(DEFAULT_SETTINGS, file.settings)) : this.settings;
    const selection = JSON.stringify(this.selection) === known.selection && file.selection ? merge(DEFAULT_SELECTION, file.selection) : this.selection;
    const write = (runs: Record<string, TrackRecord>, today: DayBest | null): boolean => {
      try {
        this.storage?.setItem(KEY, JSON.stringify({ settings, selection, weathers, paints, records: runs, championship, finds, hats, hat, scales, wake, today, log, gifts } satisfies SaveFile));
        return this.storage !== null;
      } catch {
        return false;
      }
    };
    // The ghosts are nearly all of a save. Where they do not fit, times and season come first.
    const day = this.today && { day: this.today.day, points: this.today.points };
    if (write(records, this.today) || write(records, day) || write(withoutGhosts(records), day)) this.known = this.present();
    // The game carries on with what is in memory, and tries again the next time.
    else this.onRefused?.();
  }

  /** Takes over what other tabs have stored meanwhile, except where something was changed here too. Returns the stored save. */
  adopt(): Partial<SaveFile> {
    const file = readFile(this.storage);
    const { known, championship } = this;
    this.adoptRecords(file);
    for (const [id, n] of Object.entries(goodFinds(file.finds))) this.finds[id] = Math.max(this.finds[id] ?? 0, n);
    for (const id of goodHats(file.hats)) if (!this.hats.includes(id)) this.hats.push(id);
    if (this.hat === known.hat && file.hats) this.hat = known.hat = this.hats.find((id) => id === file.hat) ?? null;
    for (const day of goodScales(file.scales)) if (!this.scales.includes(day) && this.scales.length < SCALES) this.scales.push(day);
    if (this.wake === known.wake && typeof file.wake === 'boolean') this.wake = known.wake = file.wake;
    const day = goodDay(file.today);
    if (day && (!this.today || day.day > this.today.day || (day.day === this.today.day && day.points > this.today.points))) this.today = day;
    const log = goodLog(file.log);
    if (log && (!this.log || log.day > this.log.day)) this.log = log;
    else if (log && this.log && log.day === this.log.day) this.log = { ...log, done: [...new Set([...log.done, ...this.log.done])], streak: Math.max(log.streak, this.log.streak) };
    this.gifts = joinGiftLogs(this.gifts, readGiftLog(file.gifts));
    for (const part of ['weathers', 'paints'] as const) {
      for (const [key, id] of Object.entries(ownChoices(file[part]))) if (this[part][key] === known[part][key]) this[part][key] = known[part][key] = id;
    }
    const { season, best } = readChampionship(file.championship);
    if (file.championship && JSON.stringify(championship.season) === known.season) {
      championship.season = season;
      known.season = JSON.stringify(season);
    }
    for (const level of Object.keys(best) as (keyof typeof best)[]) {
      const own = championship.best[level];
      if (!own || betterSeason(best[level]!, own)) championship.best[level] = best[level];
    }
    return file;
  }

  private adoptRecords(file: Partial<SaveFile>): void {
    for (const [key, run] of Object.entries(goodRecords(file.records))) {
      const mine = this.records[key];
      if (!mine || beats(run, mine, key.split(':')[1])) this.records[key] = run;
    }
  }
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
