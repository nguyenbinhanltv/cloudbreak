import type { GameMode } from '../core/types';
import type { Gift } from '../racing/gifts';

/**
 * What the game asks of the place it runs in, beyond what every browser gives. `virtual:host` is the one of the build
 * (vite.config.ts): the open web (web.ts), the page on itch.io (itch.ts), or the frame of RUN (run.ts), which keeps
 * saves, files and lists by itself.
 */
export interface Host {
  /** Before anything of the game exists. Never rejects, and never takes long. */
  open(): Promise<void>;
  /** The address people open the game with, for links and on the postcard. Null where only the place itself can make one. */
  readonly home: string | null;
  /** Where the save lives. Null: in the browser. */
  readonly store: Store | null;
  /** Address of a file below public/. Null: the files lie beside the page. */
  readonly locate: ((path: string) => Promise<string>) | null;
  /** The best of everybody on the snow of the day. Null where nobody keeps one. */
  readonly board: Board | null;
  /** What players bury in the snow for each other. Null where nobody keeps it. */
  readonly gifts: Gifts | null;
  /**
   * Leaves one message for later, in place of the one that was left before. Asks for the permission first, so only from
   * something the player has pressed. False when nothing will come. Null where there are no messages.
   */
  readonly remind: ((title: string, body: string, seconds: number) => Promise<boolean>) | null;
  /**
   * Opens what the place has for sending a picture to somebody. Only from something the player has pressed. False when it
   * did not open. Null where there is nothing of the kind. Where the game has an address of its own, a link that brings
   * `code` goes with the picture.
   */
  readonly share: ((picture: File, title: string, text: string, code: string | null) => Promise<boolean>) | null;
  /** What the link carried through which the player has come, the first time it is asked for; null without one. */
  invitation(): Promise<string | null>;
  /**
   * Makes a link that brings `code` to whoever opens it, and hands it to the player. Only from something the player has
   * pressed. 'sent': the place has shown what it has for sending. 'copied': it is on the clipboard now.
   */
  invite(code: string, title: string, text: string): Promise<'sent' | 'copied' | 'failed'>;
  /** What "Race now" starts for somebody who has not chosen anything yet: what people come to this place for. */
  readonly first: GameMode;
  /** The frame turns the phone and fills the screen, the game need not ask for it. */
  readonly framed: boolean;
  /**
   * `away(true)`: something lies over the game, or it is out of sight. `back`: one step back, false when there is none.
   * `where`: what is on the screen, in one word.
   */
  watch(on: { away: (covered: boolean) => void; back: () => boolean; where: () => string }): void;
  /** Lets the phone in the player's hand feel it. */
  buzz(touch: Touch): void;
  /** Ends that at once. */
  hush(): void;
  /** For the statistics of the place, where there are any. Nothing about the player. */
  note(what: string, facts?: Readonly<Record<string, string | number>>): void;
  /** One of the steps every newcomer takes, for the same statistics: these count how many get how far. */
  step(number: number, name: string): void;
  /** Opens what the place has for saying that one likes the game, unless the player has done so. Null where there is nothing of the kind. */
  readonly like: (() => void) | null;
}

export type Store = Pick<Storage, 'getItem' | 'setItem'>;
export type Touch = 'light' | 'medium' | 'heavy' | 'success';

export interface BoardRow {
  rank: number;
  /** Empty for a visitor without a name. */
  name: string;
  points: number;
  me: boolean;
}

export interface BoardPage {
  rows: BoardRow[];
  /** How many have driven on this snow. */
  total: number;
  /** Null before the first run of the day. */
  mine: BoardRow | null;
}

export interface Board {
  /** Resolves when the run is counted or refused. */
  submit(points: number, seconds: number, facts: Readonly<Record<string, string | number>>): Promise<void>;
  /** The first `limit` of the day. Null when they cannot be had now. */
  top(limit: number): Promise<BoardPage | null>;
}

export interface Gifts {
  /** Nobody is signed in: `bury` asks for that first, so only from something the player has pressed. Everything else works without. */
  asks(): boolean;
  /** Leaves a thing at one of the places for three days, under the name of the player. False when it did not come to that. */
  bury(thing: string, place: number): Promise<boolean>;
  /** The latest ones of others. Null when they cannot be had now. */
  others(): Promise<Gift[] | null>;
  /** The latest ones of the player. Null when they cannot be had now, and without an account. */
  own(): Promise<Gift[] | null>;
  /** Counts that the player has dug this one out. */
  dig(id: string): void;
}
