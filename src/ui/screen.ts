import type { DayLog, GameCatalog, GameMode, HuntResults, Postcard, RaceConfig, Settings, TrackRecord } from '../core/types';
import type { SetupStore } from '../features/setup/SetupStore';
import type { GiftPost } from '../core/GiftPost';
import type { Board, Host } from '../host/Host';
import type { Language } from '../i18n';
import type { Championship } from '../racing/Championship';
import type { Duel } from '../racing/duel';
import type { HatId } from '../racing/hats';
import type { UIActions } from './UIManager';

export type ScreenName = 'main' | 'tracks' | 'setup' | 'vehicles' | 'garage' | 'tune' | 'challenges' | 'settings' | 'pause' | 'results' | 'photo' | 'replay' | 'season' | 'podium' | 'album' | 'bury' | 'postcard' | 'duel';

/** One full page of the interface. Only the top one is shown and receives input. */
export interface Screen {
  readonly el: HTMLElement;
  /** Element that takes the focus when the screen opens and nothing was focused before. */
  first(): HTMLElement | null;
  /** Escape, the B button and the back arrow. */
  back(): void;
  /** Q and E, or the shoulder buttons. */
  tab?(step: 1 | -1): void;
  /** Start button of a gamepad. */
  start?(): void;
  opened?(): void;
  closed?(): void;
  /** The notice to turn the phone lies over everything: nothing may run on behind it. */
  covered?(): void;
  /** Photo mode: every key except Escape, Enter and F belongs to the camera. */
  readonly sharesKeys?: boolean;
}

/** What the screens may use of the manager. */
export interface Shell {
  readonly catalog: GameCatalog;
  readonly actions: UIActions;
  /** Edited in place; `startRace` hands out copies. */
  readonly selection: RaceConfig;
  /** The weather the player has chosen for a track, by track id. Edited in place. */
  readonly weathers: Record<string, string>;
  /** The paint the player has given to a car, by vehicle id. Edited in place. */
  readonly paints: Record<string, string>;
  readonly settings: Settings;
  readonly championship: Championship;
  /** On touch screens the car accelerates by itself until the player decides otherwise. */
  autoAccelerates(): boolean;
  setAutoAccelerate(on: boolean): void;
  record(trackId: string, mode: GameMode, vehicleId?: string): TrackRecord | null;
  /** The album of the snow mode: how often each thing was found, by id. */
  readonly finds: Readonly<Record<string, number>>;
  /** Hats that snowmen have lost, and the one on the roof of the car. */
  readonly hats: readonly HatId[];
  hat(): HatId | null;
  /** The days that brought a scale of the dragon, and whether its cloud follows the car. */
  readonly scales: readonly string[];
  wake(): boolean;
  /** How each car is set up. */
  readonly setups: SetupStore;
  /** The best run on the snow of a day. */
  bestOfDay(day: string): number | null;
  /** What was done on it. */
  logOfDay(day: string): DayLog;
  /** The snow run that is going on, as far as it has come, and the day whose snow it is. */
  huntNow(): { run: HuntResults; day: string | null } | null;
  /** Snow mode: the snow that everybody has today, or a new one each time. */
  snowToday: boolean;
  /** The best of everybody today, where somebody keeps such a list. */
  board: Board | null;
  /** Leaves a message for later, where the place can. */
  readonly remind: Host['remind'];
  /** One is on its way. */
  reminded: boolean;
  /** What players bury in the snow for each other, where somebody keeps it. */
  readonly gifts: Pick<GiftPost, 'open' | 'asks' | 'bury' | 'news'> | null;
  /** What the last run on the snow has brought. */
  found: readonly string[];
  /** Sends a picture to somebody, where the place can. */
  readonly share: Host['share'];
  /** The address people open the game with. Null where it stands in the frame of somebody else. */
  readonly home: Host['home'];
  /** Files can be saved from the page. */
  readonly saves: boolean;
  /** Of the run just driven. */
  card: { card: Postcard; hunt: HuntResults; /** What a link carries, for somebody who wants to try the same snow. */ code: string | null } | null;
  /** What a friend has sent. */
  duel: Duel | null;
  /** Sends one to a friend. */
  readonly invite: Host['invite'];
  open(name: ScreenName): void;
  back(): void;
  startRace(): void;
  applySettings(): void;
  /** Builds every page again in the other language and stays where the player is. */
  setLanguage(language: Language): void;
}
