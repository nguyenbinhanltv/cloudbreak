import host from 'virtual:host';
import './styles.css';
import './hud.css';
import './season.css';
import type { VehicleSpec } from '../config/VehicleConfig';
import type { SetupStore } from '../features/setup/SetupStore';
import { TuneScreen } from '../features/setup/TuneScreen';
import type { ReplayControls } from '../features/replay/Replay';
import { ReplayScreen } from '../features/replay/ReplayScreen';
import type { Dash } from '../features/telemetry/TelemetryPanel';
import type { Store } from '../host/Host';
import { language, setLanguage, t, type Language } from '../i18n';
import type { Championship } from '../racing/Championship';
import type { HatId } from '../racing/hats';
import type { Duel } from '../racing/duel';
import { dayOf } from '../racing/SnowHunt';
import type {
  DayLog, HuntResults, GameCatalog, GameEventMap, GameEventName, GameMode, QualityLevel, RaceConfig, RaceResults, RaceSnapshot, RacingLineHelp, RawInput, Settings, TrackCard, TrackRecord,
} from '../core/types';
import { AlbumScreen } from './AlbumScreen';
import { BuryScreen } from './BuryScreen';
import { CeremonyScreen } from './CeremonyScreen';
import { h, svg } from './dom';
import { DriftLesson } from './DriftLesson';
import { DuelScreen } from './DuelScreen';
import { SnowLesson, toTeach, type SnowThing } from './SnowLesson';
import { keyName, shortKeys } from './keys';
import { GarageScreen, VehiclesScreen } from './Garage';
import { ICONS } from './icons';
import { LoadingScreen } from './LoadingScreen';
import { ChallengesScreen, MainMenu } from './MainMenu';
import type { MapRoad } from './Minimap';
import { motion } from './motion';
import { FOCUSABLE, Navigator, type Device } from './nav';
import { Overlays } from './Overlays';
import { PauseScreen } from './PauseMenu';
import { PhotoScreen } from './PhotoBar';
import { RaceHUD } from './RaceHUD';
import { ResultsScreen } from './ResultsScreen';
import { PostcardScreen } from './PostcardScreen';
import type { GiftPost } from '../core/GiftPost';
import type { Screen, ScreenName, Shell } from './screen';
import { SeasonScreen } from './SeasonScreen';
import { SettingsScreen } from './SettingsPanel';
import { bindings, LINE_HELPS, MODES } from './text';
import { TouchControls } from './TouchControls';
import { SetupScreen, TracksScreen } from './TrackSelect';

export interface UIActions {
  startRace(config: RaceConfig): void;
  /** The last race of the championship again as long as its result is open, or with `next` always the one after it. */
  startSeasonRace(next?: boolean): void;
  /** A page has opened, from which the Back button of the phone leads back. */
  pageOpened(): void;
  resume(): void;
  restart(): void;
  quitToMenu(): void;
  pause(): void;
  /** Puts the car back on the road. */
  respawn(): void;
  /** The 3D garage behind the menu shows this car. */
  previewVehicle(vehicleId: string, paintId: string): void;
  /** The garage shows this car in this colour, whoever drives it. */
  /** `mine`: it is the player's, with everything from the garage. */
  showWinner(vehicleId: string, paintHex: string, mine: boolean): void;
  /** Puts a hat on the roof of the player's car, or none. */
  wearHat(hat: HatId | null): void;
  /** Whether the cloud of the dragon follows the player's car. */
  showWake(on: boolean): void;
  /** Where the garage camera stands: car beside the menu, beside the car page's figures, alone, or with the trophy. */
  setGarage(pose: 'menu' | 'cars' | 'tune' | 'garage' | 'podium'): void;
  applySettings(settings: Settings): void;
  photoMode(on: boolean): void;
  /** Whether the race just driven can be seen again. */
  hasReplay(): boolean;
  /** Shows it, null if there is nothing to show. */
  openReplay(): ReplayControls | null;
  closeReplay(): void;
  capturePhoto(): void;
  uiSound(kind: 'move' | 'select' | 'back' | 'start'): void;
}

export interface UIOptions {
  catalog: GameCatalog;
  actions: UIActions;
  settings: Settings;
  selection: RaceConfig;
  /** Weathers chosen by the player, by track id. The interface writes new choices into it. */
  weathers: Record<string, string>;
  /** Paints chosen by the player, by vehicle id. Written the same way. */
  paints: Record<string, string>;
  championship: Championship;
  /** The record of one car, or the best of all of them. */
  records: (trackId: string, mode: GameMode, vehicleId?: string) => TrackRecord | null;
  finds: Readonly<Record<string, number>>;
  hats: readonly HatId[];
  hat: () => HatId | null;
  scales: readonly string[];
  wake: () => boolean;
  setups: SetupStore;
  bestOfDay: (day: string) => number | null;
  logOfDay: (day: string) => DayLog;
  gifts: GiftPost | null;
  huntNow: () => { run: HuntResults; day: string | null } | null;
}

/** Set once the player has chosen about automatic acceleration on the touch controls of this device. */
const TOUCH_KEY = 'vetnang.touch.v1';

function storedTouchChoice(): boolean {
  try {
    return storage()?.getItem(TOUCH_KEY) != null;
  } catch {
    return false;
  }
}

/** Reading the property alone can fail where a browser forbids to store anything. */
export function storage(): Store | null {
  try {
    return host.store ?? localStorage;
  } catch {
    return null;
  }
}

/** km/h from which on nobody needs to be told where the keys are. */
const UNDER_WAY = 50;

type Pages = Record<ScreenName, Screen> & { main: MainMenu; setup: SetupScreen; settings: SettingsScreen; pause: PauseScreen; results: ResultsScreen };

/** Builds the interface once and shows the part that the game asks for. Only a new language builds the pages again. */
export class UIManager {
  /** Touch controls write here; InputManager merges it with keys and gamepad. */
  readonly touchInput: RawInput & { active: boolean };

  private readonly layer: HTMLElement;
  private readonly hud: RaceHUD;
  private readonly touch: TouchControls;
  private readonly overlays: Overlays;
  private readonly loading: LoadingScreen;
  private readonly coach = h('div', 'coach');
  /** How a drift is started, above the car when a bend comes near. */
  private readonly lesson = h('p', { class: 'lesson', role: 'status' });
  private readonly drift = new DriftLesson(storage());
  private readonly snow = new SnowLesson(storage());
  /** What the line says at the moment, null while it has to be written anew. */
  private taught: 'drift' | SnowThing | null = null;
  private teaches = true;
  /** One sentence that something did not work, over whatever page is open. */
  private readonly toast = h('p', { class: 'toast', role: 'status' });
  /** Offers to put the car back on the road while it stands still or points the wrong way. */
  private readonly rescue = h('button', { type: 'button', class: 'rescue', tabindex: '-1' });
  private toastTimer = 0;
  /** Seconds the car has been standing. */
  private standing = 0;
  /** What the car has reached since the start of the race: 0 it has not moved, 1 it has, 2 it is under way. */
  private rolled = 0;
  private readonly shell: Shell;
  private screens: Pages;
  private readonly pages = h('div', 'pages');
  private readonly hintLine = h('footer', { class: 'hints not-touch', 'aria-hidden': 'true' });
  /** Covers everything while the window is too narrow for the pages. */
  private readonly turn = h('div', { class: 'turn', role: 'alert' });
  private readonly navigator: Navigator;
  private readonly settings: Settings;
  /** What the player has chosen so far, also without starting a race. */
  readonly selection: RaceConfig;
  private readonly catalog: GameCatalog;
  private readonly actions: UIActions;
  private readonly stack: ScreenName[] = [];
  /** What had the focus when a page was left for another one on top of it. */
  private readonly memory = new Map<ScreenName, Element | null>();
  private readonly coarse = window.matchMedia('(pointer: coarse)');
  /** An upright phone or tablet, or a slim window on a computer. The style sheet asks `data-turn`, so this is the only place that decides. A frame asks the player to turn the phone by itself. */
  private readonly narrow = window.matchMedia(host.framed ? 'not all' : '(orientation: portrait) and (pointer: coarse), (orientation: portrait) and (max-width: 800px)');
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  private snapshot: RaceSnapshot | null = null;
  private hudOn = false;
  private device: Device | null = null;
  private touchDevice: boolean;
  private touchChosen = storedTouchChoice();
  private quiet = false;
  private races = 0;
  /** Seconds until the next look for a gamepad while the touch buttons are shown. */
  private padLook = 0;
  /** Page to open on top of the main menu the next time it is shown. */
  private next: ScreenName | null = null;
  private hovered: Element | null = null;
  /** What had the focus when the window became too narrow. */
  private covered: Element | null = null;

  constructor(private readonly root: HTMLElement, o: UIOptions) {
    this.actions = o.actions;
    this.settings = structuredClone(o.settings);
    this.touchDevice = this.coarse.matches;
    this.catalog = o.catalog;
    const selection = (this.selection = { ...o.selection });
    this.shell = {
      catalog: o.catalog,
      actions: o.actions,
      selection,
      weathers: o.weathers,
      paints: o.paints,
      settings: this.settings,
      championship: o.championship,
      record: o.records,
      finds: o.finds,
      hats: o.hats,
      hat: o.hat,
      scales: o.scales,
      wake: o.wake,
      setups: o.setups,
      bestOfDay: o.bestOfDay,
      logOfDay: o.logOfDay,
      huntNow: o.huntNow,
      snowToday: true,
      board: host.board,
      remind: host.remind,
      reminded: false,
      gifts: o.gifts,
      found: [],
      share: host.share,
      home: host.home,
      saves: !host.framed,
      card: null,
      duel: null,
      invite: host.invite,
      open: (name) => this.open(name),
      back: () => this.back(),
      autoAccelerates: () => this.autoAccelerates(),
      setAutoAccelerate: (on) => {
        this.settings.controls.autoAccelerate = on;
        if (this.touchOn()) this.keepTouchChoice();
      },
      startRace: () => o.actions.startRace({
        ...selection, opponents: MODES[selection.mode].solo ? 0 : selection.opponents,
        ...(selection.mode === 'snow' && this.shell.snowToday && { daily: dayOf(new Date()) }),
      }),
      applySettings: () => {
        o.actions.applySettings(structuredClone(this.settings));
        this.adopt();
      },
      setLanguage: (to) => this.changeLanguage(to),
    };

    this.touch = new TouchControls(() => {
      o.actions.uiSound('select');
      o.actions.pause();
    });
    this.touchInput = this.touch.input;
    this.hud = new RaceHUD((level) => this.touch.setReady(level));
    this.overlays = new Overlays();
    this.loading = new LoadingScreen(o.actions, this.drift);
    this.layer = h('div', 'vn',
      this.hud.el, this.touch.el, this.rescue, this.lesson, this.coach, this.overlays.el,
      h('div', 'shade'), this.pages, this.hintLine, this.loading.el,
      this.toast, this.turn,
    );
    this.screens = this.write();
    // Not "click": that needs a finger alone on the glass.
    this.rescue.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      o.actions.respawn();
    });
    // The canvas below gets every touch and drag that no control wants.
    root.style.pointerEvents = 'none';
    root.append(this.layer);

    this.navigator = new Navigator({
      screen: () => (this.narrow.matches ? null : this.reading()), device: (kind) => this.setDevice(kind), photo: () => this.photo(),
      unknownPad: () => this.say(t.race.padUnknown),
    });
    this.layer.addEventListener('focusin', this.onFocus);
    this.layer.addEventListener('click', this.onClick, true);
    this.layer.addEventListener('change', this.onFocus);
    this.layer.addEventListener('pointermove', this.onHover);
    this.layer.addEventListener('gesturestart', this.prevent);
    window.addEventListener('pointerdown', this.onPointer, true);
    window.addEventListener('resize', this.onResize);
    this.narrow.addEventListener('change', this.onTurn);
    this.calm.addEventListener('change', this.adopt);
    this.setDevice(this.touchDevice ? 'touch' : 'keys');
    this.adopt();
    this.onTurn();
  }

  // ── Language ────────────────────────────────────────────────────────────────────────────────────

  /** Something was heard about the gifts of the player. */
  news(): void {
    this.screens.main.tell();
  }

  private buildPages(): Pages {
    const { shell } = this;
    const prepare = (mode: GameMode): void => {
      this.screens.setup.prepare(mode);
      this.open('setup');
    };
    return {
      main: new MainMenu(shell, () => prepare('snow')),
      tracks: new TracksScreen(shell),
      setup: new SetupScreen(shell),
      vehicles: new VehiclesScreen(shell),
      garage: new GarageScreen(shell),
      tune: new TuneScreen(shell),
      challenges: new ChallengesScreen(shell, (mode) => {
        if (mode === 'championship') {
          this.open('season');
          return;
        }
        prepare(mode);
      }),
      settings: new SettingsScreen(shell),
      pause: new PauseScreen(shell, () => {
        this.screens.settings.startWithKeys();
        this.open('settings');
      }),
      results: new ResultsScreen(shell, (page) => {
        this.next = page;
        this.actions.quitToMenu();
      }),
      photo: new PhotoScreen(shell),
      replay: new ReplayScreen(shell),
      season: new SeasonScreen(shell),
      podium: new CeremonyScreen(shell),
      album: new AlbumScreen(shell),
      bury: new BuryScreen(shell),
      postcard: new PostcardScreen(shell),
      duel: new DuelScreen(shell),
    };
  }

  /** Every text that stands on the screen for longer than a moment, in the current language. Returns the new pages. */
  private write(): Pages {
    const pages = this.buildPages();
    this.pages.replaceChildren(...Object.values(pages).map((page) => page.el));
    this.layer.lang = document.documentElement.lang = language;
    document.title = t.brand.title;
    document.querySelector('#view')?.setAttribute('aria-label', t.boot.canvas);
    this.hintLine.replaceChildren(...hints());
    this.writeTurn();
    this.rescue.replaceChildren(h('kbd', 'only-keys', keyName('R')), h('kbd', 'only-pad', 'Back'), h('span', 'only-touch', svg(ICONS.reset)), t.keys.respawn);
    this.taught = null;
    return pages;
  }

  private writeTurn(): void {
    const device = this.coarse.matches;
    this.turn.replaceChildren(svg(device ? ICONS.rotate : ICONS.widen), h('p', null, device ? t.race.turn : t.race.widen));
  }

  /** Offered in the main menu and in the settings, which may lie on top of a paused race. */
  private changeLanguage(to: Language): void {
    if (to === language) return;
    // A pointer has put the focus on the new button already, and that made the sound.
    const heard = document.activeElement?.getAttribute('aria-checked') === 'true';
    this.settings.language = setLanguage(to);
    this.shell.applySettings();
    // The pages below the open one keep their place: the same button of the new page gets the focus back.
    const focusable = (name: ScreenName): Element[] => [...this.screens[name].el.querySelectorAll(FOCUSABLE)];
    const places = [...this.memory].map(([name, el]) => [name, el ? focusable(name).indexOf(el) : -1] as const);
    this.screens = this.write();
    for (const [name, place] of places) this.memory.set(name, focusable(name)[place] ?? null);
    this.hud.relabel();
    this.touch.relabel();
    this.showCoach(false);
    this.loading.clear();
    this.screens.pause.describe(this.snapshot);
    const name = this.stack[this.stack.length - 1];
    if (!name) return;
    this.enter(name);
    const { el } = this.screens[name];
    this.quiet = heard;
    el.querySelector<HTMLElement>('[data-language] [aria-checked="true"]')?.focus({ preventScroll: true });
    this.quiet = false;
    // The words change in place: nothing slides in as on a page that was just opened.
    for (const animation of el.getAnimations({ subtree: true })) {
      if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) animation.finish();
    }
  }

  // ── Pages ───────────────────────────────────────────────────────────────────────────────────────

  private top(): Screen | null {
    return this.stack.length ? this.screens[this.stack[this.stack.length - 1]] : null;
  }

  /** What answers to keys and buttons: the open page, or the loading screen that lies over all of them. */
  private reading(): Screen | null {
    return this.loading.open ? this.loading : this.top();
  }

  private open(name: ScreenName): void {
    const from = this.stack[this.stack.length - 1];
    if (from === name) return;
    if (from) {
      this.memory.set(from, document.activeElement);
      this.leave(from);
    }
    this.memory.delete(name);
    this.stack.push(name);
    this.enter(name);
    this.actions.pageOpened();
  }

  /** How many pages lie below the open one. */
  get depth(): number {
    return Math.max(0, this.stack.length - 1);
  }

  /** The same as Escape on the open page. False on the main menu: nothing is left to go back to. */
  goBack(): boolean {
    const screen = this.reading();
    if (screen === this.screens.main) return false;
    screen?.back();
    return true;
  }

  private back(): void {
    const name = this.stack.pop();
    if (!name) return;
    this.leave(name);
    const to = this.stack[this.stack.length - 1];
    this.actions.uiSound('back');
    if (to) this.enter(to);
    else this.layer.dataset.page = '';
  }

  private enter(name: ScreenName): void {
    const screen = this.screens[name];
    screen.el.dataset.open = '1';
    this.layer.dataset.page = name;
    screen.opened?.();
    const kept = this.memory.get(name);
    // "Continue season" is gone when the player comes back from giving the season up.
    const target = kept instanceof HTMLElement && screen.el.contains(kept) && kept.getClientRects().length ? kept : screen.first();
    this.quiet = true;
    target?.focus({ preventScroll: true });
    this.quiet = false;
    // The results appear while many players still tap the drift key.
    this.navigator.wake(name === 'results' ? 750 : 0);
  }

  private leave(name: ScreenName): void {
    this.screens[name].el.dataset.open = '';
    this.screens[name].closed?.();
  }

  private closeAll(): void {
    const name = this.stack[this.stack.length - 1];
    this.stack.length = 0;
    if (name) this.leave(name);
    this.layer.dataset.page = '';
    if (this.layer.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  // ── Called by the game ──────────────────────────────────────────────────────────────────────────

  /** Main menu over the live 3D garage. */
  showMenu(): void {
    this.closeAll();
    this.overlays.clear();
    this.loading.hide();
    this.setHud(false);
    this.open('main');
    const { next } = this;
    this.next = null;
    if (next) this.open(next);
  }

  /** Somebody has come through the link of a friend. Whoever is somewhere else already finds it at the next menu. */
  challenge(duel: Duel): void {
    this.shell.duel = duel;
    if (this.stack[this.stack.length - 1] === 'main') this.open('duel');
    else this.next = 'duel';
  }

  showLoading(track: TrackCard, config?: RaceConfig): void {
    this.closeAll();
    this.overlays.clear();
    this.setHud(false);
    this.loading.show(track, config);
    this.navigator.wake();
  }

  setLoading(fraction: number, label: string): void {
    this.loading.set(fraction, label);
  }

  hideLoading(): void {
    this.loading.hide();
  }

  /** Lower third during the opening flight. */
  showRaceIntro(track: TrackCard, config: RaceConfig): void {
    this.closeAll();
    this.setHud(false);
    this.overlays.intro(track, config);
  }

  /** `mirror`: this graphics level draws a rear-view mirror in the snow mode. */
  showHUD(mirror = false): void {
    this.closeAll();
    this.overlays.clear();
    this.setHud(true);
    // The cards of the real catalogue are whole vehicle specifications.
    const car = this.catalog.vehicles.find((v) => v.id === this.selection.vehicleId) as Partial<VehicleSpec> | undefined;
    this.hud.start(car?.tuning?.boost.need, mirror, new Set(Object.keys(this.shell.finds)), [...this.shell.hats], [...this.shell.scales]);
    this.drift.restart();
    this.snow.restart();
    this.races++;
    this.onTurn();
  }

  hideHUD(): void {
    this.setHud(false);
  }

  setMinimap(road: MapRoad): void {
    this.hud.map.setRoad(road);
    this.drift.setRoad(road);
  }

  /** Every frame. `dash`: pedals, wheel and forces, for the display that some players want. */
  updateHUD(snapshot: RaceSnapshot, dt: number, dash?: Dash): void {
    this.snapshot = snapshot;
    if (!this.hudOn) return;
    this.hud.update(snapshot, dt);
    if (dash) this.hud.telemetry?.update(dash, dt);
    const racing = snapshot.phase === 'racing';
    if (racing && snapshot.speedKmh > 14) this.rolled = Math.max(this.rolled, snapshot.speedKmh > UNDER_WAY ? 2 : 1);
    const still = racing && snapshot.time > 4 && snapshot.speedKmh < 14;
    if (!still) this.standing = 0;
    else if (!this.stack.length) this.standing += dt;
    const stuck = this.standing > 1.8;
    // Who has not started yet needs the gas, not a reset.
    this.offerRescue((stuck && this.rolled > 0) || snapshot.wrongWay);
    const driving = !this.stack.length && (racing || snapshot.phase === 'countdown');
    this.showCoach(driving && !this.touchOn() && ((this.races <= 2 && this.rolled < 2) || (stuck && this.rolled === 0)));
    if (!this.stack.length) this.showLesson(this.settings.lessons ? toTeach(snapshot, dt, this.snow, this.drift) : null);
    if (this.touchInput.active && (this.padLook -= dt) <= 0) {
      this.padLook = 0.3;
      if (this.navigator.padInUse()) this.setDevice('pad');
    }
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name === 'countdown') {
      const { value } = payload as GameEventMap['countdown'];
      this.overlays.countdown(value);
    } else if (name === 'drift:end') {
      const e = payload as GameEventMap['drift:end'];
      // A slide that brought next to nothing was a slip of the finger.
      if (e.energy >= 2 && this.snapshot?.racers.some((r) => r.isPlayer && r.id === e.vehicle)) this.drift.learnt();
    } else if (name === 'finish') {
      const e = payload as GameEventMap['finish'];
      const s = this.snapshot;
      if (s?.racers.some((r) => r.isPlayer && r.id === e.vehicle)) {
        // The car rolls out by itself, so the thumbs are free.
        this.touch.setActive(false);
        this.overlays.finish(e.position, s.racers.length, e.time, MODES[s.mode].solo);
      }
    }
    if (this.hudOn) this.hud.onEvent(name, payload);
  }

  showPause(): void {
    this.closeAll();
    this.touch.setActive(false);
    this.screens.pause.describe(this.snapshot);
    this.open('pause');
  }

  hidePause(): void {
    this.closeAll();
    this.touch.setActive(this.hudOn && this.touchOn());
  }

  showResults(results: RaceResults): void {
    this.closeAll();
    this.overlays.clear();
    this.setHud(false);
    this.screens.results.show(results);
    this.open('results');
  }

  /** The key for the line on the road: off, only where to brake, all of it. Returns what it is now. */
  nextLine(): RacingLineHelp {
    const next = LINE_HELPS[(LINE_HELPS.indexOf(this.settings.racingLine) + 1) % LINE_HELPS.length];
    this.settings.racingLine = next;
    // An offer with a button comes only once: it stays. The road shows the change anyway.
    if (!this.toast.dataset.on || !this.toast.querySelector('button')) this.say(t.race.line(next === 'off' ? t.common.off : t.lineHelp[next]), undefined, 2000);
    return next;
  }

  /** The key for pedals and forces on the race display. Returns whether they are there now. */
  toggleTelemetry(): boolean {
    this.settings.telemetry = !this.settings.telemetry;
    this.hud.telemetry?.setWanted(this.settings.telemetry);
    return this.settings.telemetry;
  }

  /** The car was put back on the road. */
  carReset(): void {
    this.standing = 0;
    this.offerRescue(false);
  }

  /** Nothing answers any more: the game has stopped for good. */
  halt(): void {
    this.navigator.dispose();
  }

  private offerRescue(on: boolean): void {
    const now = on ? '1' : '';
    if (this.rescue.dataset.on !== now) this.rescue.dataset.on = now;
  }

  /** Shows one sentence for a while, with a button where something can be done about it. */
  say(text: string, action?: { label: string; go(): void }, milliseconds = action ? 15_000 : 7000): void {
    this.toast.replaceChildren(text, ...(action ? [h('button', { type: 'button', click: () => this.answer(action) }, action.label)] : []));
    this.toast.dataset.on = '1';
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast.dataset.on = ''), milliseconds);
  }

  private answer(action: { go(): void }): void {
    this.toast.dataset.on = '';
    // The keys belong to the car again, not to a button that nobody sees.
    (document.activeElement as HTMLElement | null)?.blur();
    action.go();
  }

  /** While driving: the picture stutters, and `level` would help. */
  offerQuality(level: QualityLevel): void {
    this.say(t.race.slow, {
      label: t.race.slowSwitch(t.quality[level]),
      go: () => {
        this.settings.quality = level;
        this.shell.applySettings();
      },
    });
  }

  /** From the race straight into photo mode, with the pause page underneath. */
  private photo(): boolean {
    if (!this.hudOn || this.narrow.matches) return false;
    // The game answers with showPause(), unless this is no moment to pause.
    this.actions.pause();
    if (this.top() !== this.screens.pause) return false;
    this.open('photo');
    return true;
  }

  // ── Devices and settings ────────────────────────────────────────────────────────────────────────

  private setHud(on: boolean): void {
    this.hudOn = on;
    this.layer.dataset.hud = on ? '1' : '';
    this.touch.setActive(on && this.touchOn());
    this.standing = this.rolled = 0;
    this.offerRescue(false);
    if (on) return;
    this.showCoach(false);
    this.showLesson(null);
  }

  private touchOn(): boolean {
    return this.settings.controls.touch ?? this.touchDevice;
  }

  /** The last device used decides: buttons on the glass appear with the first touch and leave with the first key. */
  private setDevice(kind: Device): void {
    if (kind === this.device) return;
    this.device = kind;
    this.layer.dataset.device = kind;
    const touch = kind === 'touch';
    if (touch === this.touchDevice) return;
    this.touchDevice = touch;
    this.adopt();
  }

  private autoAccelerates(): boolean {
    return this.settings.controls.autoAccelerate || (this.touchOn() && !this.touchChosen);
  }

  private keepTouchChoice(): void {
    this.touchChosen = true;
    try {
      storage()?.setItem(TOUCH_KEY, '1');
    } catch {
      // Private browsing: the choice lasts as long as the page.
    }
  }

  /** Applies the settings that concern the interface itself. */
  private readonly adopt = (): void => {
    const { settings } = this;
    motion.reduced = settings.reducedMotion ?? this.calm.matches;
    if (settings.lessons && !this.teaches) {
      this.drift.again();
      this.snow.again();
    }
    this.teaches = settings.lessons;
    this.layer.dataset.calm = motion.reduced ? '1' : '';
    const touch = this.touchOn();
    this.layer.dataset.touch = touch ? '1' : '';
    this.touch.configure(this.autoAccelerates(), settings.controls.touchOpacity);
    this.hud.telemetry?.setWanted(settings.telemetry);
    if (this.touchInput.active !== (this.hudOn && touch && this.stack.length === 0)) this.touch.setActive(this.hudOn && touch && this.stack.length === 0);
    if (this.hudOn) this.hud.map.resize();
  };

  private showLesson(what: 'drift' | SnowThing | null): void {
    // The old words stay while the line fades.
    if (what && what !== this.taught) {
      this.taught = what;
      this.lesson.dataset.kind = what === 'drift' ? 'drift' : 'snow';
      if (what === 'drift') {
        const [before, after] = t.race.howToDrift.split('{key}');
        this.lesson.replaceChildren(before, h('kbd', 'only-keys', 'Space'), h('kbd', 'only-pad', 'A'), h('kbd', 'only-touch', t.touch.drift), after);
      } else this.lesson.replaceChildren(t.snow.lessons[what]);
    }
    const now = what ? '1' : '';
    if (this.lesson.dataset.on !== now) this.lesson.dataset.on = now;
  }

  /** The keys, from the countdown until the car is under way. */
  private showCoach(on: boolean): void {
    if ((this.coach.dataset.on === '1') === on) return;
    this.coach.dataset.on = on ? '1' : '';
    if (!on) return;
    const pad = this.device === 'pad';
    this.coach.replaceChildren(...bindings().slice(0, 5).map((b) =>
      h('p', null, ...(pad ? [b.pad] : shortKeys(b.keys)).map((k) => h('kbd', null, k)), h('span', null, b.action))));
  }

  private readonly onFocus = (): void => {
    if (!this.quiet) this.actions.uiSound('move');
  };

  private readonly onClick = (event: Event): void => {
    // The finger that was steering a moment ago.
    if (event.isTrusted && this.navigator.resting) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const target = (event.target as Element).closest<HTMLElement>('button');
    // Safari gives a clicked or tapped button no focus. The light would stay elsewhere, and "Really give up?" waits for the focus to leave.
    if (target && target !== document.activeElement && this.pages.contains(target)) {
      this.quiet = true;
      target.focus({ preventScroll: true });
      this.quiet = false;
    }
    const sound = target?.dataset.sound;
    if (sound === 'select' || sound === 'back' || sound === 'start') this.actions.uiSound(sound);
  };

  /** The light follows the pointer: with a mouse, hovering is the same as moving the focus. */
  private readonly onHover = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || (event.movementX === 0 && event.movementY === 0)) return;
    const target = (event.target as Element).closest<HTMLElement>('[data-hover]');
    if (target === this.hovered) return;
    this.hovered = target;
    if (target && target !== document.activeElement) target.focus({ preventScroll: true });
  };

  private readonly onPointer = (event: PointerEvent): void => {
    this.setDevice(event.pointerType === 'mouse' ? 'keys' : 'touch');
  };

  private readonly onResize = (): void => {
    if (this.hudOn) this.hud.resize();
    if (this.touchInput.active) this.touch.measure();
  };

  /** The notice covers the road, so the race must not run on, and nothing below it can be chosen. */
  private readonly onTurn = (): void => {
    const narrow = this.narrow.matches;
    this.layer.dataset.turn = narrow ? '1' : '';
    this.writeTurn();
    if (narrow && this.hudOn && this.stack.length === 0) this.actions.pause();
    if (narrow === this.pages.inert) return;
    if (narrow) {
      this.covered = document.activeElement;
      this.top()?.covered?.();
    }
    this.pages.inert = narrow;
    const screen = this.top();
    if (narrow || !screen) return;
    this.quiet = true;
    (this.covered instanceof HTMLElement && screen.el.contains(this.covered) ? this.covered : screen.first())?.focus({ preventScroll: true });
    this.quiet = false;
    this.navigator.wake();
  };

  private readonly prevent = (event: Event): void => event.preventDefault();

  dispose(): void {
    this.navigator.dispose();
    this.touch.dispose();
    window.removeEventListener('pointerdown', this.onPointer, true);
    window.removeEventListener('resize', this.onResize);
    this.narrow.removeEventListener('change', this.onTurn);
    this.calm.removeEventListener('change', this.adopt);
    this.layer.remove();
    this.root.style.pointerEvents = '';
  }
}

/** The line along the bottom edge that says which keys work on a page. */
function hints(): HTMLElement[] {
  const hint = (keys: readonly string[], pad: readonly string[], text: string, cls = ''): HTMLElement =>
    h('span', cls || null, ...keys.map((k) => h('kbd', 'only-keys', k)), ...pad.map((k) => h('kbd', 'only-pad', k)), text);
  return [
    hint(['Enter'], ['A'], t.hints.select),
    hint(['Esc'], ['B'], t.hints.back, 'hint-back'),
    hint([keyName('Q'), keyName('E')], ['LB', 'RB'], t.hints.tabs, 'hint-tabs'),
    hint([keyName('Q'), keyName('E')], ['LB', 'RB'], t.hints.cars, 'hint-cars'),
  ];
}
