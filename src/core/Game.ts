import host from 'virtual:host';
import { AudioManager } from '../audio/AudioManager';
import type { BoardPage, Touch } from '../host/Host';
import { BOARD_ROWS, DIFFICULTIES, FLOW, PLAYABLE_MODES, SNOW_PLACE, TRACKS, buildCatalog, pathOf } from '../config/GameConfig';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import { PAINTS, VEHICLES } from '../config/VehicleConfig';
import { CarFeel } from '../features/feedback/CarFeel';
import { FEATURE_FLAGS } from '../features/flags';
import type { ReplayControls } from '../features/replay/Replay';
import { SetupStore } from '../features/setup/SetupStore';
import { t } from '../i18n';
import { Championship } from '../racing/Championship';
import { findOfDay, paintOpen, SAOLA_PAGE } from '../racing/finds';
import { hatOfDay } from '../racing/hats';
import type { RaceSession } from '../racing/RaceSession';
import { taskDone, taskKey, tasksOfDay } from '../racing/dayTasks';
import { readDuel } from '../racing/duel';
import { dayOf, drawOfDay } from '../racing/SnowHunt';
import { tetOf } from '../racing/tet';
import { anyKind, kindOfDay, weatherOfKind } from '../racing/snowKinds';
import type { TrackWorld } from '../tracks/world';
import { hasWorld, loadWorld } from '../tracks/worlds';
import { readKeyboard } from '../ui/keys';
import { motion } from '../ui/motion';
import { storage, UIManager } from '../ui/UIManager';
import { GarageScene } from '../world/GarageScene';
import { installAtmosphere } from '../world/atmosphere';
import { AssetManager } from './AssetManager';
import { BackButton } from './BackButton';
import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';
import { FirstRun } from './FirstRun';
import { GiftPost } from './GiftPost';
import { setQuiet } from './pace';
import { within } from './patience';
import { InputManager, createRawInput, type InputAction } from './InputManager';
import { textureLimits } from './ktx2/limits';
import { Renderer } from './Renderer';
import { Rumble } from './Rumble';
import { DEFAULT_SELECTION, type SaveData } from './SaveData';
import type { DayRun, GameCatalog, GameEventMap, GameEventName, GameMode, HuntResults, QualityLevel, RaceConfig, SeasonEntry, Settings, TrackCard, TrackRecord, VehicleId } from './types';

export type Stage = 'boot' | 'menu' | 'loading' | 'intro' | 'race' | 'finish' | 'results' | 'replay';

/** Everything a race needs and the menu does not: road, land, plants, water, rivals. */
const raceCode = (): Promise<typeof import('../racing/RaceSession')> => import('../racing/RaceSession');

/** Seconds in which this code has to arrive once somebody waits for it. */
const CODE_PATIENCE = 30;

/** Seconds of stuttering after which a lower graphics level is offered, and which one. */
const STRAIN = 7;
const LOWER: Partial<Record<QualityLevel, QualityLevel>> = { ultra: 'high', high: 'medium', medium: 'low' };

/** Milliseconds between the results and the question whether somebody likes the game. */
const LIKE_DELAY = 4000;

/** What the statistics of the place call the stages, where they have a word of their own for one. */
const SCREENS: Partial<Record<Stage, string>> = { menu: 'main_menu', race: 'gameplay' };

/** A championship race is driven like a quick race, so both share one personal best. */
const bookOf = (mode: GameMode): GameMode => (mode === 'championship' ? 'quick' : mode);

/** A world that is built before anybody has asked for it. */
interface Ahead {
  key: string;
  session: RaceSession;
  /** False when nothing came of it. Never rejects. */
  done: Promise<boolean>;
  working: boolean;
  /** Nobody will come for it any more. */
  dropped: () => boolean;
  /** Who watches it, once somebody does, and how far it has come. */
  tell: ((fraction: number, label: string) => void) | null;
  reached: [fraction: number, label: string];
}

/** Owns the systems and moves the player from the menu through the race to the results and back. */
export class Game {
  stage: Stage = 'boot';
  paused = false;
  session: RaceSession | null = null;
  /** While the stage is 'replay'. */
  private replay: ReplayControls | null = null;

  readonly renderer: Renderer;
  readonly loop: GameLoop;
  readonly events = new EventBus();
  readonly input = new InputManager();
  readonly rumble = new Rumble(host, () => this.input.pad);
  /** Only what a gamepad feels of the road and of the car. */
  private readonly carFeel = FEATURE_FLAGS.F10_FEEDBACK ? new CarFeel(this.rumble) : null;
  readonly championship: Championship;

  private readonly assets = new AssetManager();
  private readonly audio = new AudioManager({ light: () => this.renderer.quality.level === 'low' });
  private readonly catalog: GameCatalog;
  private readonly raw = createRawInput();
  /** The run that is going on has brought a scale that was not there. */
  private newScale = false;
  /** What the player has set up in the garage, car by car. */
  private readonly setups = new SetupStore(storage());
  private garage!: GarageScene;
  private ui!: UIManager;
  private backButton!: BackButton;
  private sessionKey = '';
  private readonly firstRun = new FirstRun(host);
  /** What players bury for each other, where the place keeps it. */
  private readonly gifts: GiftPost | null;
  /** The flight over the snow has been shown on this visit. */
  private flown = false;
  /** What the first button of the menu is about to ask for. */
  private ahead: Ahead | null = null;
  /** Track whose world is, or was last, in memory. */
  private place = '';
  private config: RaceConfig;
  private finishClock = 0;
  /** Seconds left of the slow moment with the saola. */
  private wonder = 0;
  private hudHidden = false;
  /** Rises with every request to load or leave, so that an outdated load can tell that it is outdated. */
  private ticket = 0;
  /** The load under way, or the last one. The next one waits for its end: two at a time would take each other's files away. */
  private loading: Promise<void> = Promise.resolve();
  /** The window has lost the keyboard to another one. */
  private away = false;
  /** What keepSelection() last saw. */
  private kept = '';
  private soundAsked = false;
  private refusalTold = false;
  /** Seconds the picture has stuttered on the road, and the levels for which something was said about it. */
  private strain = 0;
  private strainOn: GraphicsPreset | null = null;
  private readonly strainTold = new Set<QualityLevel>();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly uiRoot: HTMLElement,
    readonly save: SaveData,
    /** Lets tracks in that are not finished yet, as soon as they have a world. */
    unfinished = false,
  ) {
    this.gifts = host.gifts && new GiftPost(host.gifts, save);
    // Before any material is compiled: every shader gets the same air.
    installAtmosphere();
    this.renderer = new Renderer(canvas, this.save.settings.quality);
    this.rumble.on = save.settings.vibration;
    this.limitTextures();
    this.catalog = buildCatalog(unfinished ? hasWorld : undefined);
    for (const [track, id] of Object.entries(save.weathers)) if (!this.hasWeather(id, track)) delete save.weathers[track];
    for (const [car, id] of Object.entries(save.paints)) if (!this.hasPaint(id)) delete save.paints[car];
    this.config = this.validated(this.save.selection);
    this.championship = new Championship({ tracks: this.catalog.tracks, vehicles: VEHICLES, saved: save.championship, save: () => save.save() });
    this.loop = new GameLoop({ fixed: (dt) => this.fixed(dt), frame: (dt, alpha) => this.frame(dt, alpha) });
    this.events.tap((name, payload) => {
      if (this.config.mode === 'snow') this.firstRun.onEvent(name, payload);
      this.ui.onEvent(name, payload);
      this.audio.onEvent(name, payload);
      this.session?.onEvent(name, payload);
      if (this.stage !== 'race' || this.paused) return;
      const me = this.session?.race.player.id;
      const touch = touchOf(name, payload, me);
      if (touch) this.rumble.knock(touch);
      this.carFeel?.onEvent(name, payload, me);
    });
    this.events.on('snow:man', ({ phase, hat }) => phase === 'worn' && save.keepHat(hat));
    this.events.on('snow:gift', ({ phase, id, thing }) => {
      if (phase !== 'dug') return;
      this.gifts?.dig(id);
      host.note('gift_dug', { thing });
    });
    this.events.on('snow:dragon', ({ phase }) => {
      const race = this.session?.race;
      if (phase !== 'scale' || !race) return;
      this.newScale = save.keepScale(dayOf(new Date()));
      // It follows the car at once.
      if (this.newScale && save.wake) race.config.wake = save.scales.length;
    });
    this.events.on('snow:saola', ({ phase }) => {
      if (phase === 'met' && !motion.reduced) this.wonder = FLOW.wonder;
    });
    this.events.on('finish', ({ vehicle }) => {
      if (vehicle === this.session?.race.player.id) this.onFinish();
    });
  }

  async start(): Promise<void> {
    const { renderer, assets, save } = this;
    this.garage = new GarageScene(renderer.gl, assets, renderer.quality);
    this.garage.setWinter(this.winter);
    await Promise.all([this.garage.load(), this.showInGarage(this.config.vehicleId, this.config.paintId)]);
    renderer.onResize((w, h) => this.garage.resize(w, h));
    // Before the menu exists: its keys never reach a listener that was added later, and sound may only start from one.
    const unlock = (): void => void this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    await readKeyboard();
    this.backButton = new BackButton(() => this.goBack());
    this.ui = new UIManager(this.uiRoot, {
      catalog: this.catalog,
      settings: save.settings,
      selection: { ...this.config, opponents: this.config.opponents || DEFAULT_SELECTION.opponents },
      weathers: save.weathers,
      paints: save.paints,
      championship: this.championship,
      records: (trackId, mode, vehicleId) => save.record(trackId, mode, vehicleId),
      finds: save.finds,
      hats: save.hats,
      hat: () => save.hat,
      scales: save.scales,
      wake: () => save.wake,
      setups: this.setups,
      bestOfDay: (day) => save.bestOf(day),
      logOfDay: (day) => save.logOf(day),
      gifts: this.gifts,
      huntNow: () => {
        const run = this.session?.race.hunt?.results(Infinity);
        return run ? { run, day: this.config.daily ?? null } : null;
      },
      actions: {
        startRace: (config) => void this.startRace(config),
        startSeasonRace: (next) => void this.startSeasonRace(next),
        pageOpened: () => this.keepWayBack(),
        resume: () => this.resume(),
        restart: () => void this.restart(),
        quitToMenu: () => this.toMenu(),
        pause: () => this.pause(),
        respawn: () => this.onAction('respawn'),
        previewVehicle: (vehicleId, paintId) => void this.showInGarage(vehicleId, paintId),
        showWinner: (vehicleId, paintHex, mine) => {
          void this.garage.wear(null);
          void this.garage.show(VEHICLES.find((v) => v.id === vehicleId) ?? VEHICLES[0], paintHex, mine ? this.setups.of(vehicleId) : undefined);
        },
        wearHat: (hat) => {
          save.wear(hat);
          void this.garage.wear(save.hat, true);
        },
        showWake: (on) => save.trail(on),
        setGarage: (pose) => this.garage.setPose(pose),
        applySettings: (settings) => this.applySettings(settings),
        photoMode: (on) => this.setPhoto(on),
        hasReplay: () => this.session?.replayable ?? false,
        openReplay: () => this.openReplay(),
        closeReplay: () => this.closeReplay(),
        capturePhoto: () => void this.capturePhoto(),
        uiSound: (kind) => {
          this.audio.ui(kind);
          if (kind !== 'move') this.unlockByPad();
        },
      },
    });
    this.kept = this.choices(this.ui.selection);
    save.onRefused = () => {
      if (this.refusalTold || document.hidden) return;
      this.refusalTold = true;
      this.ui.say(t.loading.notSaved);
    };
    this.input.touch = this.ui.touchInput;
    this.input.onAction((action) => this.onAction(action));
    this.input.onPadLost = () => {
      if (this.stage !== 'race' || this.paused) return;
      this.pause();
      this.ui.say(t.race.padLost);
    };
    this.audio.setVolumes(save.settings.volume);
    renderer.canvas.addEventListener('pointerdown', () => this.stage === 'intro' && this.onAction('skip'));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      if (this.stage === 'race') this.pause();
      this.keepSelection(this.ui.selection);
    });
    window.addEventListener('pagehide', () => this.keepSelection(this.ui.selection));
    // Another window in front, or a click beside a frame the game runs in: the picture stays, but no key arrives any more.
    window.addEventListener('blur', () => {
      this.away = true;
      this.pause();
    });
    window.addEventListener('focus', () => (this.away = false));
    host.watch({
      away: (covered) => {
        this.audio.cover(covered);
        if (!covered) return;
        if (this.stage === 'race') this.pause();
        this.keepSelection(this.ui.selection);
      },
      back: () => this.goBack(),
      where: () => (this.paused ? 'pause' : SCREENS[this.stage] ?? this.stage),
    });
    // Another tab has saved something.
    window.addEventListener('storage', () => save.adopt());
    if (this.gifts) this.gifts.onNews = () => this.ui.news();
    this.toMenu();
    this.firstRun.reach('menu');
    void host.invitation().then((code) => {
      const duel = readDuel(code);
      if (duel) this.ui.challenge(duel);
    });
    this.loop.start();
    // Fetched while the player looks at the menu. If that fails, the race asks again and says so.
    setTimeout(() => {
      this.fetchAhead();
      const code = raceCode();
      void code
        .then(async ({ bakeFxAhead }) => {
          await Promise.all([bakeFxAhead(), this.garage.settle()]);
          this.buildAhead(await code);
        })
        .catch(() => this.garage.settle());
    }, 400);
  }

  /** Buttons of a gamepad send no event that could start the sound. Whether they are allowed to is up to the browser. */
  private unlockByPad(): void {
    void this.audio.unlock();
    if (this.soundAsked) return;
    this.soundAsked = true;
    setTimeout(() => this.audio.muzzled && this.ui.say(t.loading.sound), 1500);
  }

  /** The graphics card is gone: nothing can be drawn or played any more. */
  halt(): void {
    this.loop.stop();
    this.input.enabled = false;
    this.audio.dispose();
    // The menus may not be there yet.
    (this.ui as UIManager | undefined)?.halt();
  }

  private limitTextures(): void {
    this.assets.setLimits(textureLimits(this.renderer.quality, this.renderer.gl));
  }

  private hasWeather(id: string, trackId: string): boolean {
    return this.catalog.weathers.some((w) => w.id === id && (w.only?.includes(trackId) ?? true));
  }

  private hasPaint(id: string): boolean {
    return PAINTS.some((p) => p.id === id && paintOpen(p, this.save.finds));
  }

  /** Old saves may name a car or track that no longer exists; names left empty take what fits the track. */
  private validated(c: RaceConfig): RaceConfig {
    const open = this.catalog.tracks.filter((t) => t.available);
    const track = open.find((t) => t.id === c.trackId) ?? open[0];
    const car = VEHICLES.find((v) => v.id === c.vehicleId) ?? VEHICLES[0];
    return {
      ...c,
      trackId: track.id,
      vehicleId: car.id,
      paintId: car.id === c.vehicleId && this.hasPaint(c.paintId) ? c.paintId : (this.save.paints[car.id] ?? car.paintId),
      weatherId: track.id === c.trackId && this.hasWeather(c.weatherId, track.id) ? c.weatherId : (this.save.weathers[track.id] ?? track.weather),
      mode: PLAYABLE_MODES.includes(c.mode) ? c.mode : 'quick',
      difficulty: DIFFICULTIES.includes(c.difficulty) ? c.difficulty : 'normal',
      opponents: Math.min(7, Math.max(0, Math.round(Number(c.opponents)) || 0)),
    };
  }

  /**
   * Car, paint and race setup survive a reload. Solo modes race without opponents, which must not become the next race's setup.
   * A tab in which nothing was chosen stores nothing: another one may have moved on.
   */
  private keepSelection(c: RaceConfig): void {
    this.save.store();
    const choices = this.choices(c);
    if (choices === this.kept) return;
    this.kept = choices;
    const { selection } = this.save;
    Object.assign(selection, c, { opponents: c.opponents || selection.opponents || DEFAULT_SELECTION.opponents });
    this.save.save();
  }

  private choices(c: RaceConfig): string {
    return JSON.stringify([c, this.save.weathers, this.save.paints]);
  }

  private trackCard(id: string): TrackCard {
    return this.catalog.tracks.find((t) => t.id === id) ?? this.catalog.tracks[0];
  }

  private async showInGarage(vehicleId: string, paintId: string): Promise<void> {
    const spec = VEHICLES.find((v) => v.id === vehicleId) ?? VEHICLES[0];
    const paint = PAINTS.find((p) => p.id === paintId) ?? PAINTS[0];
    void this.garage.wear(this.save.hat);
    await this.garage.show(spec, paint.hex, this.setups.of(spec.id));
    // A road may be in the making meanwhile, and would take the car along when it goes.
    this.assets.keep(spec.modelPath);
  }

  /** Snow lies before the garage of whoever drove through it last, and always where the snow run is what people come for. */
  private get winter(): boolean {
    return host.framed || this.config.mode === 'snow';
  }

  // ── Flow ────────────────────────────────────────────────────────────────────────────────────────

  async startRace(request: RaceConfig): Promise<void> {
    if (this.stage === 'loading') return;
    const config = this.validated(request);
    this.keepSelection(config);
    if (config.mode === 'snow') {
      const kind = request.kind ?? (config.daily ? kindOfDay(config.daily) : anyKind());
      await this.enter({ ...config, ...SNOW_PLACE, kind, weatherId: weatherOfKind(kind) });
    } else await this.enter(config);
  }

  /** The last race of the season again as long as its result is open, or with `next` always the one after it. */
  async startSeasonRace(next = false): Promise<void> {
    const race = this.championship.entry(next);
    if (!race || this.stage === 'loading') return;
    this.keepSelection(this.ui.selection);
    await this.enter(this.seasonConfig(race));
  }

  /** The player's present car, and everything else as the season says. */
  private seasonConfig({ trackId, entry }: { trackId: string; entry: SeasonEntry }): RaceConfig {
    return {
      ...this.validated({ ...this.ui.selection, trackId, weatherId: this.trackCard(trackId).weather }),
      mode: 'championship', difficulty: this.championship.season!.difficulty, opponents: entry.field.length, season: entry,
    };
  }

  /** What the player's car brings from the garage. */
  private own(car: string): Pick<RaceConfig, 'hat' | 'wake' | 'setup'> {
    return { hat: this.save.hat, wake: this.save.wake ? this.save.scales.length : 0, ...(FEATURE_FLAGS.F07_SETUP && { setup: this.setups.of(car) }) };
  }

  private async enter(request: RaceConfig): Promise<void> {
    // Every race draws its rivals anew; driving the same one again (restart) keeps them.
    const config = (this.config = { ...request, ...this.own(request.vehicleId), tet: request.mode === 'snow' ? tetOf(request.daily ?? dayOf(new Date())) : null, draw: request.draw ?? (request.daily ? drawOfDay(request.daily) : Math.floor(Math.random() * 1e9)) });
    const ticket = ++this.ticket;
    this.stage = 'loading';
    // Somebody waits now.
    setQuiet(false);
    this.setPaused(false);
    this.audio.menuAmbience(false);
    // The cars of the last race would go on computing, unheard, through the whole loading.
    this.audio.stopRace();
    this.ui.showLoading(this.trackCard(config.trackId), config);
    goFullscreenOnPhones();
    host.note('race_start', { mode: config.mode, track: config.trackId });
    if (config.mode === 'snow') this.firstRun.reach('race_pressed');
    this.keepWayBack();
    // Let the loading screen appear before the heavy work begins.
    await nextFrames(2);
    await (this.loading = this.loading.then(() => this.load(config, ticket)));
  }

  /** Who drives along on the snow of the day. */
  private rival({ mode, daily, duel }: RaceConfig): DayRun | null {
    // Against a friend one number is enough to look at.
    return mode === 'snow' && daily && duel === undefined ? this.save.runOf(daily) : null;
  }

  /** Whether the first button of the menu starts today's snow, and nothing speaks against having it ready. */
  private get snowNext(): boolean {
    const thrifty = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    return this.stage === 'menu' && !this.session && this.ui.selection.mode === 'snow' && !thrifty;
  }

  /** The files of that pass, before anything else: for somebody who presses at once every second counts. */
  private fetchAhead(): void {
    if (!this.snowNext) return;
    const { trackId } = SNOW_PLACE;
    const { ticket } = this;
    this.loading = this.loading.then(async () => {
      const world = await within(CODE_PATIENCE, loadWorld(trackId), () => ticket !== this.ticket).catch(() => null);
      if (world && ticket === this.ticket) this.takePlace(trackId, world);
    });
  }

  /**
   * Builds the pass of today's snow while the menu is on the screen, when that is what its first button starts. Only the
   * world: nobody knows yet who drives. Once for every visit, and never over a world that is already there.
   */
  private buildAhead({ RaceSession }: Awaited<ReturnType<typeof raceCode>>): void {
    if (!this.snowNext) return;
    const track = TRACKS.find((t) => t.id === SNOW_PLACE.trackId)!;
    const weatherId = weatherOfKind(kindOfDay(dayOf(new Date())));
    const { ticket } = this;
    this.loading = this.loading.then(async () => {
      const world = await within(CODE_PATIENCE, loadWorld(track.id), () => ticket !== this.ticket).catch(() => null);
      if (!world || ticket !== this.ticket) return;
      this.takePlace(track.id, world);
      const session = new RaceSession(this.renderer, this.assets, this.events, this.save.settings, pathOf(track), world, weatherId);
      const me: Ahead = {
        key: this.keyOf(track.id, weatherId), session, working: true, dropped: () => this.ahead !== me, tell: null, reached: [0, t.loading.ready], done: Promise.resolve(false),
      };
      this.ahead = me;
      me.done = session.build((f, label) => (me.tell ? me.tell(f, label) : (me.reached = [f, label])), () => me.dropped()).then(
        () => true,
        (error: unknown) => {
          if (!me.dropped()) console.warn('Not built ahead', error);
          return false;
        },
      ).finally(() => (me.working = false));
    });
  }

  /** The world that was built ahead if it is this one. Any other is given back first. */
  private async claimAhead(key: string, left: () => boolean, tell: Ahead['tell']): Promise<RaceSession | null> {
    const { ahead } = this;
    if (!ahead) return null;
    if (ahead.key === key) {
      ahead.dropped = left;
      ahead.tell = tell;
      tell!(...ahead.reached);
      this.ahead = null;
      if (await ahead.done) return ahead.session;
    }
    this.ahead = null;
    await ahead.done;
    ahead.session.dispose();
    return null;
  }

  private keyOf(trackId: string, weatherId: string): string {
    return `${trackId}|${weatherId}|${this.renderer.quality.level}`;
  }

  /** A new track finds an empty memory; another weather over the same one finds its pictures again. */
  private takePlace(trackId: string, { files }: TrackWorld): void {
    const fresh = this.place !== trackId;
    if (fresh) this.assets.releasePlace();
    this.place = trackId;
    this.limitTextures();
    this.assets.takeLost();
    if (fresh && files) this.assets.expect(files);
  }

  /** Never throws. Leaving the loading screen raises the ticket, which ends the work before its next part. */
  private async load(config: RaceConfig, ticket: number): Promise<void> {
    if (ticket !== this.ticket) return;
    this.garage.rest();
    const track = TRACKS.find((t) => t.id === config.trackId)!;
    let session: RaceSession | null = null;
    let fetched = false;
    try {
      this.renderer.arrive();
      const best = this.save.reference(track.id, bookOf(config.mode), config.vehicleId);
      const key = this.keyOf(track.id, config.weatherId);
      if (this.session && this.sessionKey === key) {
        fetched = true;
        await this.session.newRace(config, best, this.rival(config));
        this.ui.setLoading(1, t.loading.ready);
      } else {
        this.session?.dispose();
        this.session = null;
        const left = (): boolean => ticket !== this.ticket;
        const tell = (f: number, label: string): void => void (left() || this.ui.setLoading(f, label));
        session = await this.claimAhead(key, left, tell);
        if (left()) throw new Error('left');
        if (!session) {
          const [code, world] = await within(CODE_PATIENCE, Promise.all([raceCode(), loadWorld(track.id)]), left);
          this.takePlace(track.id, world);
          session = new code.RaceSession(this.renderer, this.assets, this.events, this.save.settings, pathOf(track), world, config.weatherId);
        }
        fetched = true;
        await session.load(config, best, this.rival(config), tell, left);
        this.session = session;
        // With stand-ins in it the track is good for this race only.
        const lost = this.assets.takeLost();
        this.sessionKey = lost ? '' : key;
        if (lost && ticket === this.ticket) this.ui.say(t.loading.partly);
      }
      if (ticket === this.ticket) this.beginIntro(this.trackCard(track.id), config);
    } catch (error) {
      if (session !== this.session) session?.dispose();
      this.failed(error, ticket, fetched);
    }
  }

  /** Back to the menu with a word about it, or silently when the player has left already. */
  private failed(error: unknown, ticket: number, fetched = true): void {
    this.session?.dispose();
    this.session = null;
    this.sessionKey = '';
    if (ticket !== this.ticket) return;
    console.error('Loading the track failed', error);
    this.toMenu();
    // Code that did not arrive: some browsers never ask for it again on the same page, and after an update it has another name.
    if (fetched) this.ui.say(t.loading.failed);
    else this.ui.say(t.loading.failedCode, { label: t.loading.reload, go: () => location.reload() });
  }

  private beginIntro(card: TrackCard, config: RaceConfig): void {
    const session = this.session!;
    // The next race of the season is on the grid: from now on the last one stands.
    if (config.season && config.season.round > this.championship.settled + 1) this.championship.accept();
    this.renderer.post.setGrade(session.environment.weather.preset);
    this.ui.setMinimap({ points: minimapPoints(session.path), start: MAP_START, ownLeg: session.world.legs !== 'apart' });
    this.audio.startRace(session.race.entries.length - 1, session.race.player.spec.voice);
    this.ui.hideLoading();
    if (motion.reduced) {
      this.toGrid();
      return;
    }
    this.stage = 'intro';
    this.input.enabled = true;
    this.loop.timeScale = 1;
    session.cinematic.playIntro(session.environment.weather.sight, this.inHaste(config));
    this.ui.showRaceIntro(card, config);
  }

  /**
   * Whoever comes to the snow for the first time wants to drive, and whoever has seen the pass today has seen it. The
   * flight over it is for the first run of another day.
   */
  private inHaste({ mode }: RaceConfig): boolean {
    if (mode !== 'snow') return false;
    const { lastDay } = this.save;
    const seen = this.flown || lastDay === null || lastDay === dayOf(new Date());
    this.flown = true;
    return seen;
  }

  private toGrid(): void {
    const session = this.session!;
    this.stage = 'race';
    this.finishClock = this.wonder = 0;
    const { hunt } = session.race;
    const { daily } = this.config;
    if (hunt && daily) {
      hunt.tasks = tasksOfDay(daily).filter((task) => !this.save.logOf(daily).done.includes(taskKey(task)));
      hunt.special = findOfDay(daily);
      hunt.hat = hatOfDay(daily);
      // A friend has driven without them.
      if (this.gifts && !this.config.duel) {
        hunt.plant(this.gifts.lying(daily));
        hunt.thanks = this.gifts.news()?.points ?? 0;
      }
    }
    this.newScale = false;
    if (hunt) hunt.snapshot.goal = this.config.duel?.points ?? null;
    this.hudHidden = false;
    this.loop.timeScale = 1;
    this.input.enabled = true;
    session.cinematic.skip();
    session.chase.snap();
    session.race.startCountdown();
    this.ui.showHUD(this.renderer.quality.post);
    // Nobody at the wheel: the loading took its time, and the player is somewhere else. Not every browser reports the return.
    if (this.away && !document.hasFocus()) this.pause();
  }

  async restart(): Promise<void> {
    if (!this.session || this.stage === 'loading') return;
    const race = this.config.mode === 'championship' ? this.championship.entry() : null;
    if (race && race.trackId !== this.config.trackId) {
      // The season was driven on in another tab: here too it goes on with the next pass, on its own road.
      this.audio.stopRace();
      await this.enter(this.seasonConfig(race));
      return;
    }
    if (race) {
      const config = this.seasonConfig(race);
      this.config = { ...config, ...this.own(config.vehicleId) };
    }
    // Snow that has been driven through hides nothing any more, unless it is the one of the day or of a friend.
    if (this.config.mode === 'snow' && !this.config.daily && this.config.duel === undefined) this.config = { ...this.config, draw: Math.floor(Math.random() * 1e9), kind: anyKind(this.config.kind) };
    const ticket = ++this.ticket;
    this.setPaused(false);
    this.stage = 'loading';
    this.audio.stopRace();
    try {
      await this.session.newRace(this.config, this.save.reference(this.config.trackId, bookOf(this.config.mode), this.config.vehicleId), this.rival(this.config));
    } catch (error) {
      this.failed(error, ticket);
      return;
    }
    if (ticket !== this.ticket) return;
    this.audio.startRace(this.session.race.entries.length - 1, this.session.race.player.spec.voice);
    this.toGrid();
  }

  toMenu(): void {
    this.ticket++;
    this.setPaused(false);
    this.session?.closePhoto();
    this.stage = 'menu';
    setQuiet(true);
    this.input.enabled = false;
    this.loop.timeScale = 1;
    this.audio.stopRace();
    this.audio.menuAmbience(true);
    this.save.store();
    void this.gifts?.look();
    this.garage.setPose('menu');
    this.renderer.arrive();
    this.renderer.post.setGrade(GarageScene.grade);
    this.garage.setWinter(this.winter);
    void this.showInGarage(this.config.vehicleId, this.config.paintId);
    this.ui.hideHUD();
    this.ui.showMenu();
  }

  pause(): void {
    if (this.stage !== 'race' || this.paused) return;
    this.setPaused(true);
    this.input.enabled = false;
    this.ui.showPause();
  }

  resume(): void {
    if (!this.paused) return;
    this.session?.closePhoto();
    this.ui.hidePause();
    this.setPaused(false);
    this.input.enabled = true;
    this.keepWayBack();
  }

  /** The Back button of a phone or a browser does what Escape does. False on the main menu, where it leaves the game. */
  private goBack(): boolean {
    if (this.stage === 'intro' || (this.stage === 'race' && !this.paused)) this.onAction('pause');
    else if (!this.ui.goBack()) return false;
    this.keepWayBack();
    return true;
  }

  /** On the road there are two steps back, so that the pause page has one of its own. */
  private keepWayBack(): void {
    this.backButton.reach(this.stage === 'menu' ? this.ui.depth : this.paused ? 1 : 2);
  }

  /** Time runs slower for a moment when the saola of the snow mode stands there. */
  private marvel(dt: number): void {
    if (this.wonder <= 0) return;
    this.wonder = Math.max(0, this.wonder - dt);
    const since = FLOW.wonder - this.wonder;
    const slow = Math.min(1, since / 0.35, this.wonder / 0.8);
    this.loop.timeScale = 1 - (1 - FLOW.wonderPace) * slow * slow * (3 - 2 * slow);
  }

  private setPaused(on: boolean): void {
    this.paused = on;
    if (on) this.rumble.stop();
    this.loop.timeScale = on ? 0 : 1;
  }

  private onFinish(): void {
    const session = this.session!;
    this.stage = 'finish';
    this.rumble.stop();
    this.finishClock = 0;
    this.hudHidden = false;
    this.input.enabled = false;
    const pace = motion.reduced ? 1 : FLOW.finishSlowMotion;
    this.loop.timeScale = pace;
    session.cinematic.playFinish(session.race.player.telemetry, pace);
  }

  /** At the camera cut after the finish the rest of the race is played out unseen, so the standings are real. */
  private showResults(): void {
    const { race } = this.session!;
    this.stage = 'results';
    this.loop.timeScale = 1;
    this.session!.settle();
    const { config } = race;
    const run: TrackRecord = {
      time: race.finishTime ?? race.time, splits: [...race.splits], vehicleId: config.vehicleId, date: new Date().toISOString(),
    };
    if (config.mode === 'drift') run.driftScore = race.results(null, false).driftScore;
    if (race.hunt) run.points = race.results(null, false).hunt!.points;
    const ghost = this.session!.recordedRun();
    // The snow keeps the best run of the day only, not one for each car.
    if (ghost && !race.hunt) run.ghost = ghost;
    const { previous, isRecord } = this.save.submit(config.trackId, bookOf(config.mode), run);
    const results = race.results(previous, isRecord);
    if (config.mode === 'championship') this.championship.submit(results);
    const { hunt } = results;
    this.save.store();
    if (hunt) {
      if (this.firstRun.finish(this.save.lastDay === null, hunt.medal !== null)) this.askForLike();
      hunt.duel = config.duel?.points;
      hunt.card = this.session!.postcard(hunt);
      hunt.fresh = this.save.collect([...new Set([...hunt.finds, ...hunt.gifts.map(({ thing }) => thing), ...(hunt.saola ? [SAOLA_PAGE] : [])])]);
      // For the next run, while this one is looked at.
      void this.gifts?.look();
      const { scales } = this.save;
      hunt.scales = { count: scales.length, today: scales.includes(dayOf(new Date())), fresh: this.newScale };
      if (config.daily) {
        const before = this.save.logOf(config.daily);
        const log = this.save.playDay(config.daily, tasksOfDay(config.daily).filter((task) => taskDone(task, hunt)).map(taskKey));
        hunt.today = { day: config.daily, before, log, best: this.save.submitDay(config.daily, hunt.points, ghost ? { vehicleId: config.vehicleId, ghost, marks: [...hunt.marks] } : undefined), board: this.enlist(config.daily, hunt, run.time) };
      }
    }
    host.note('race_finish', { mode: config.mode, track: config.trackId, seconds: Math.round(run.time), ...(hunt && { points: hunt.points, saola: hunt.saola ? 1 : 0, avalanche: hunt.avalanche, gate: hunt.gate ? 1 : 0, scale: hunt.scale ? 1 : 0 }) });
    this.ui.hideHUD();
    this.ui.showResults(results);
  }

  /** Not over the numbers that somebody has just waited for, and not when they have gone on already. */
  private askForLike(): void {
    const { ticket } = this;
    setTimeout(() => {
      if (this.stage === 'results' && ticket === this.ticket) this.firstRun.askForLike();
    }, LIKE_DELAY);
  }

  /** From the results: the race once more, while the physics rests. */
  private openReplay(): ReplayControls | null {
    const { session } = this;
    if (this.stage !== 'results' || !session) return null;
    const replay = session.openReplay((name, payload) => this.audio.onEvent(name, payload));
    if (!replay) return null;
    this.stage = 'replay';
    this.replay = replay;
    this.audio.startRace(session.race.entries.length - 1, session.race.player.spec.voice);
    return replay;
  }

  private closeReplay(): void {
    if (this.stage !== 'replay') return;
    this.stage = 'results';
    this.replay = null;
    this.session!.closeReplay();
    this.audio.calmDown();
  }

  /** Puts a run on the list of its day and asks for the list. A day that has ended meanwhile has a list no more. */
  private async enlist(day: string, hunt: HuntResults, seconds: number): Promise<BoardPage | null> {
    const { board } = host;
    if (!board || dayOf(new Date()) !== day) return null;
    await board.submit(hunt.points, seconds, { heaps: hunt.opened, trails: hunt.trails, saola: hunt.saola ? 1 : 0 });
    return board.top(BOARD_ROWS);
  }

  private onAction(action: InputAction): void {
    const { session } = this;
    if (!session) return;
    if (this.stage === 'intro') {
      if (action !== 'camera' && action !== 'line' && action !== 'telemetry') this.toGrid();
      return;
    }
    if (this.stage !== 'race' || this.paused) return;
    if (action === 'pause') this.pause();
    else if (action === 'camera') session.chase.cycle();
    else if (action === 'line') this.changeLine(session);
    else if (action === 'telemetry') this.changeTelemetry();
    else if (action === 'respawn') {
      session.race.respawnPlayer();
      this.ui.carReset();
    }
  }

  /** Stored a little later: writing the save takes longer than a picture. */
  private changeLine(session: RaceSession): void {
    if (!FEATURE_FLAGS.F03_RACING_LINE || session.race.hunt) return;
    this.save.settings.racingLine = this.ui.nextLine();
    this.save.later();
    session.setSettings(this.save.settings);
  }

  private changeTelemetry(): void {
    if (!FEATURE_FLAGS.F09_TELEMETRY) return;
    this.save.settings.telemetry = this.ui.toggleTelemetry();
    this.save.later();
  }

  applySettings(settings: Settings): void {
    Object.assign(this.save.settings, structuredClone(settings));
    this.save.save();
    this.audio.setVolumes(settings.volume);
    this.felt();
    this.session?.setSettings(this.save.settings);
    // Resolution and post effects change now, on the road without a standstill; shadows, plants and terrain detail with the next race.
    this.renderer.setQuality(settings.quality, this.session && this.stage !== 'menu' && this.stage !== 'loading' ? this.session : undefined);
  }

  /** Whoever turns it on feels at once what it is. */
  private felt(): void {
    const { rumble, save } = this;
    if (rumble.on === save.settings.vibration) return;
    rumble.on = save.settings.vibration;
    if (rumble.on) rumble.knock('medium');
    else rumble.stop();
  }

  private setPhoto(on: boolean): void {
    if (!this.session || !this.paused) return;
    if (on) this.session.openPhoto();
    else this.session.closePhoto();
  }

  private async capturePhoto(): Promise<void> {
    if (!this.session) return;
    this.draw(0);
    const blob = await this.renderer.capture();
    if (!blob) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `cloudbreak-${this.config.trackId}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }

  // ── Every frame ─────────────────────────────────────────────────────────────────────────────────

  private fixed(dt: number): void {
    if (this.stage === 'race' || this.stage === 'finish' || this.stage === 'results') this.session!.fixed(dt, this.raw);
  }

  private frame(dt: number, alpha: number): void {
    if (this.stage === 'boot' || this.stage === 'loading') return;
    this.input.read(this.raw);
    const { renderer } = this;
    renderer.beginFrame();
    if (this.stage === 'menu') {
      this.garage.update(dt);
      this.garage.render(renderer, dt, motion.reduced);
      // The work for a road that is built meanwhile says nothing about the menu.
      renderer.endFrame(dt, !this.ahead?.working);
      return;
    }
    const session = this.session!;
    if (this.stage === 'intro' && !session.cinematic.playing) this.toGrid();
    const { replay } = this;
    const pace = replay ? (replay.playing ? replay.rate : 0) : this.loop.timeScale;
    session.frame(dt * pace, dt, alpha);
    if (this.stage === 'finish') {
      this.finishClock += dt;
      if (!this.hudHidden && this.finishClock > FLOW.hudFadeAfterFinish) {
        this.hudHidden = true;
        this.ui.hideHUD();
      }
      if (session.cinematic.shot > 0) this.showResults();
    }
    if (this.stage === 'race' && !this.paused) {
      this.watchPace(dt);
      this.marvel(dt);
      this.rumble.update(dt, session.menace, this.carFeel?.of(session.race));
    }
    if (this.stage === 'race' || this.stage === 'finish') this.ui.updateHUD(session.race.snapshot, dt, session.race.dash);
    this.audio.update(dt, session.audio(this.paused || pace === 0));
    session.render(dt, this.paused);
    renderer.endFrame(dt, !this.paused);
  }

  /** "Auto" goes by what the device says about itself. The road shows what it can do, so the next lower level is offered there, once. */
  private watchPace(dt: number): void {
    const { quality, strained } = this.renderer;
    this.strain = strained && quality === this.strainOn ? this.strain + dt : 0;
    this.strainOn = quality;
    const lower = LOWER[quality.level];
    // Who took the first offer is no longer on "Auto" and may get a second one.
    const asked = this.save.settings.quality === 'auto' || this.strainTold.size > 0;
    if (this.strain < STRAIN || !lower || !asked || this.strainTold.has(quality.level)) return;
    this.strainTold.add(quality.level);
    this.ui.offerQuality(lower);
  }

  /** Redraws the race without moving it. */
  private draw(dt: number): void {
    this.renderer.beginFrame();
    this.session!.render(dt, this.paused);
    this.renderer.endFrame(0, false);
  }
}

/** Station where the road on the map begins, just behind the grid. */
const MAP_START = -40;

function minimapPoints(path: ReturnType<typeof pathOf>): [number, number][] {
  const points: [number, number][] = [];
  for (let s = MAP_START; s <= path.def.length + 60; s += 10) points.push([path.lookup(path.x, s), path.lookup(path.z, s)]);
  return points;
}

function nextFrames(n: number): Promise<void> {
  return new Promise((resolve) => {
    const step = (left: number): void => void (left ? requestAnimationFrame(() => step(left - 1)) : resolve());
    step(n);
  });
}

/** What the hands feel of an event, null for nothing. */
function touchOf<K extends GameEventName>(name: K, payload: GameEventMap[K], me: VehicleId | undefined): Touch | null {
  const event = { name, payload } as { [N in GameEventName]: { name: N; payload: GameEventMap[N] } }[GameEventName];
  switch (event.name) {
    case 'snow:pile': return event.payload.kind === 'rock' ? 'heavy' : event.payload.kind === 'ice' ? 'medium' : 'light';
    case 'snow:avalanche': return event.payload.phase === 'escaped' || event.payload.phase === 'close' ? 'success' : 'heavy';
    case 'snow:gift': return event.payload.phase === 'dug' ? 'success' : null;
    case 'snow:man': return event.payload.phase === 'hit' ? 'medium' : 'light';
    case 'snow:dig': return event.payload.phase === 'free' ? 'medium' : 'light';
    case 'snow:omen': return event.payload.phase === 'crack' ? 'medium' : null;
    case 'snow:slide': return event.payload.phase === 'hit' ? 'medium' : null;
    case 'snow:bird': return event.payload.phase === 'feather' ? 'light' : event.payload.phase === 'followed' ? 'success' : null;
    case 'snow:task': return 'success';
    case 'snow:dragon': return ({ swims: 'light', leaps: 'medium', gate: 'success', missed: null, leaves: 'heavy', scale: 'success' } as const)[event.payload.phase];
    case 'snow:saola': return event.payload.phase === 'met' ? 'success' : null;
    case 'collision': return event.payload.vehicle === me && event.payload.impact > 4 ? (event.payload.impact > 9 ? 'heavy' : 'medium') : null;
    case 'land': return FEATURE_FLAGS.F10_FEEDBACK && event.payload.vehicle === me && event.payload.impact > 3 ? (event.payload.impact > 7 ? 'heavy' : 'medium') : null;
    default: return null;
  }
}

/** Phones play in landscape without browser bars. Called from the tap that starts the race; refusal is fine. */
function goFullscreenOnPhones(): void {
  if (host.framed || !window.matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return;
  const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  document.documentElement
    .requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => orientation.lock?.('landscape'))
    .catch(() => undefined);
}
