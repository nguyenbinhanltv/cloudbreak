import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { within } from '../core/patience';
import { insets } from './insets';
import { readGift, type Gift } from '../racing/gifts';
import type { Board, BoardRow, Gifts, Host } from './Host';

/**
 * The game in the frame of RUN (https://run.world). The frame has no storage, no full screen and no files of its own: RUN
 * keeps the save with the player's account, brings the files below public/ from its own servers under names that change
 * with every upload, and has the list of the day.
 */

/** Seconds the game waits for an answer of the frame before it goes on without it. */
const PATIENCE = 8;
/** Milliseconds between a change and its way to the account, and before another try. */
const SOON = 1500;
const AGAIN = 20000;
/** The most that fits under one name, in bytes, with some room left. */
const ROOM = 950_000;
/** List and period in run/rundot/leaderboard.config.json. */
const LIST = { mode: 'snow', period: 'daily' } as const;

const quietly = (work: () => Promise<unknown>): void => {
  try {
    void work().catch(() => undefined);
  } catch {
    // A frame that does not know this call.
  }
};

/** The game reads and writes at once, the account takes its time: everything is held here and sent on from here. */
class CloudStore {
  private readonly held = new Map<string, string>();
  private readonly due = new Set<string>();
  /** False while nobody knows what the account holds: writing then could wipe out an older save. */
  private open = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sending = false;
  /** Rises when somebody else is the player: what was asked for before belongs to the one before. */
  private players = 0;

  async load(): Promise<void> {
    for (const [key, value] of await this.read()) this.held.set(key, value);
    this.open = true;
  }

  /**
   * RUN starts the game before it is sure who plays, and refuses a question that was on its way when it found out. One
   * more try then, and only then: after any other refusal nobody knows what is in the account.
   */
  private async read(again = true): Promise<[string, string][]> {
    const { players } = this;
    try {
      const data = await within(PATIENCE, RundotGameAPI.appStorage.getAllData());
      if (players === this.players) return Object.entries(data).filter(([, value]) => typeof value === 'string');
    } catch (error) {
      if (players === this.players && !/identity changed/i.test(String(error))) throw error;
    }
    if (!again) throw new Error('the player changed twice');
    return this.read(false);
  }

  /**
   * Somebody signs in while the game runs. An account with a save keeps it, and this visit is not kept any more: the game
   * reads the save when it is opened again. Into an empty account goes what a guest has found so far.
   */
  async change(guest: boolean): Promise<void> {
    this.players++;
    // The game has not started yet: load() is under way and asks again by itself.
    if (!this.open) return;
    this.open = false;
    this.due.clear();
    clearTimeout(this.timer);
    if (!guest || (await this.read()).length) return;
    this.open = true;
    for (const name of this.held.keys()) this.due.add(name);
    this.later(SOON);
  }

  getItem(key: string): string | null {
    return this.held.get(named(key)) ?? null;
  }

  setItem(key: string, value: string): void {
    const name = named(key);
    if (this.held.get(name) === value) return;
    // Too long for the account: SaveData leaves the ghosts out then and tries again.
    if (new Blob([value]).size > ROOM) throw new Error('no room');
    this.held.set(name, value);
    // It lasts as long as the page, and the player is told so.
    if (!this.open) throw new Error('nothing is kept');
    this.due.add(name);
    this.later(SOON);
  }

  private later(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  /** Sends what is new. What does not arrive stays due. */
  async flush(): Promise<void> {
    if (this.sending || !this.due.size) return;
    this.sending = true;
    clearTimeout(this.timer);
    let lost = false;
    for (const name of [...this.due]) {
      // Somebody else is the player since then.
      if (!this.due.delete(name)) continue;
      const { players } = this;
      try {
        await RundotGameAPI.appStorage.setItem(name, this.held.get(name)!);
      } catch {
        if (players !== this.players) continue;
        this.due.add(name);
        lost = true;
      }
    }
    this.sending = false;
    if (this.due.size) this.later(lost ? AGAIN : SOON);
  }
}

/** RUN calls a visitor without an account by a long number. The list has its own word for an empty name. */
const nameOf = (username: string): string => (/^(anonymous|guest)_\w{12,}$/i.test(username) ? '' : username);

/** Names there must not have dots. */
const named = (key: string): string => key.replaceAll('.', '-');

/** Asks for all addresses that are wanted in the same moment at once. */
class Addresses {
  private readonly known = new Map<string, Promise<string>>();
  private waiting: { path: string; done: (url: string) => void; failed: (error: Error) => void }[] = [];

  readonly locate = (path: string): Promise<string> => {
    let entry = this.known.get(path);
    if (!entry) {
      entry = new Promise<string>((done, failed) => {
        if (this.waiting.push({ path, done, failed }) === 1) setTimeout(() => void this.ask());
      });
      entry.catch(() => this.known.delete(path));
      this.known.set(path, entry);
    }
    return entry;
  };

  private async ask(): Promise<void> {
    const { waiting } = this;
    this.waiting = [];
    try {
      const found = new Map((await within(PATIENCE * 2, RundotGameAPI.cdn.resolveAssetUrls(waiting.map((w) => w.path)))).map((a) => [a.path, a.url]));
      for (const { path, done, failed } of waiting) {
        const url = found.get(path);
        if (url) done(url);
        else failed(new Error(`no address for ${path}`));
      }
    } catch (error) {
      for (const { failed } of waiting) failed(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

const board: Board = {
  async submit(points, seconds, facts) {
    await within(PATIENCE, RundotGameAPI.leaderboard.submitScore({ score: points, duration: Math.round(seconds), mode: LIST.mode, metadata: { ...facts } })).catch(() => undefined);
  },
  async top(limit) {
    try {
      const { id, username } = RundotGameAPI.getProfile();
      const [page, own] = await within(PATIENCE, Promise.all([RundotGameAPI.leaderboard.getPagedScores({ ...LIST, limit }), RundotGameAPI.leaderboard.getMyRank(LIST)]));
      const rows = page.entries.map((e, i): BoardRow => ({ rank: e.rank ?? i + 1, name: nameOf(e.username), points: e.score, me: e.profileId === id }));
      const mine = rows.find((r) => r.me) ?? (own.rank !== null && typeof own.score === 'number' ? { rank: own.rank, name: username, points: own.score, me: true } : null);
      return { rows, total: Math.max(page.totalEntries, own.totalPlayers, rows.length), mine };
    } catch {
      return null;
    }
  },
};

/** What players bury for each other lies with what players make there. A hundred of them from everybody, and one a day is more than three months. */
const GIFTS = { contentType: 'snow-gift' } as const;
/** The latest ones: each lies in the snow for three days. */
const LATEST = 60;

const gifts: Gifts = {
  asks() {
    try {
      return RundotGameAPI.accessGate.requiresSignIn('ugc.create');
    } catch {
      return true;
    }
  },
  async bury(thing, place) {
    try {
      const create = RundotGameAPI.ugc.create({ ...GIFTS, data: { version: 1, thing, place }, isPublic: true });
      // Somebody who signs in first takes their time.
      await (gifts.asks() ? create : within(PATIENCE, create));
      return true;
    } catch {
      return false;
    }
  },
  async others() {
    try {
      const { id } = RundotGameAPI.getProfile();
      return (await entries(RundotGameAPI.ugc.browse({ ...GIFTS, sortBy: 'recent', limit: LATEST }))).filter(({ author }) => author !== id);
    } catch {
      return null;
    }
  },
  async own() {
    try {
      return gifts.asks() ? null : await entries(RundotGameAPI.ugc.listMine({ ...GIFTS, limit: LATEST }));
    } catch {
      return null;
    }
  },
  dig: (id) => quietly(() => RundotGameAPI.ugc.recordUse(id)),
};

async function entries(answer: ReturnType<typeof RundotGameAPI.ugc.browse>): Promise<Gift[]> {
  const page = await within(PATIENCE, answer);
  return page.entries
    .map((e) => readGift({ id: e.id, data: e.data, by: nameOf(e.authorName ?? ''), author: e.authorId, at: e.createdAt, dug: e.useCount }))
    .filter((gift) => gift !== null);
}

const store = new CloudStore();
const addresses = new Addresses();
const opened = performance.now();

const host: Host = {
  async open() {
    try {
      await within(PATIENCE, RundotGameAPI.initializeAsync());
      insets.set(RundotGameAPI.system.getSafeArea());
      RundotGameAPI.lifecycles.onSafeAreaChanged((now) => {
        insets.set(now);
        // The mirror is placed when the size of the window changes.
        window.dispatchEvent(new Event('resize'));
      });
      RundotGameAPI.lifecycles.onIdentityChanged(({ idChanged, previousProfile }) => {
        if (idChanged) quietly(() => store.change(previousProfile?.isAnonymous === true));
      });
      await store.load();
    } catch (error) {
      // The game can be played all the same; nothing of this visit is kept.
      console.warn('RUN does not answer', error);
    }
  },
  home: null,
  store,
  locate: addresses.locate,
  board,
  gifts,
  async remind(title, body, delaySeconds) {
    const { notifications } = RundotGameAPI;
    try {
      if (['askable', 'quiet'].includes(await within(PATIENCE, notifications.getPermissionStatusAsync()))) await notifications.requestPermissionAsync();
      const { results } = await within(PATIENCE, notifications.submitMessageAsync({ channels: ['local'], title, body, delaySeconds, notificationId: 'new-snow' }));
      return results.some((r) => r.channel === 'local' && r.status === 'scheduled');
    } catch {
      return false;
    }
  },
  async share(picture, title, text) {
    const { social } = RundotGameAPI;
    try {
      if (!(await within(PATIENCE, social.canShareFileAsync())).supported) return false;
      // Open until the player closes it, so there is no hurry here.
      await social.shareFileAsync({ data: picture, filename: picture.name, mimeType: 'image/jpeg', title, text });
      return true;
    } catch {
      return false;
    }
  },
  async invitation() {
    const ask = (maxWaitMs: number) => within(maxWaitMs + PATIENCE, RundotGameAPI.app.resolveLaunchIntent({ maxWaitMs }));
    try {
      let intent = await ask(800);
      // On a phone that has just installed the app it can take longer to find out where it came from.
      if (intent.kind === 'timed_out') intent = await ask(5000);
      return (intent.kind === 'share' && intent.params?.duel) || null;
    } catch {
      return null;
    }
  },
  async invite(code, title, text) {
    try {
      await RundotGameAPI.social.shareLinkAsync({ shareParams: { duel: code }, metadata: { title, description: text }, slug: 'snow' });
      // A phone shows its sheet. On a computer RUN puts the link on the clipboard and says nothing about it.
      const { system } = RundotGameAPI;
      return system.isWeb() && !system.isMobile() ? 'copied' : 'sent';
    } catch {
      return 'failed';
    }
  },
  first: 'snow',
  framed: true,
  watch({ away, back, where }) {
    const { lifecycles } = RundotGameAPI;
    // Nobody waits for a page that leaves: the save is on its way before the first sound is off.
    lifecycles.onPause(() => {
      void store.flush();
      away(true);
    });
    lifecycles.onResume(() => away(false));
    lifecycles.onQuit(() => void store.flush());
    lifecycles.onBackButton(() => {
      if (!back()) quietly(() => RundotGameAPI.requestPopOrQuit());
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      void store.flush();
      host.note('session_end', { screen: where(), trigger: 'hidden', duration_seconds: Math.round((performance.now() - opened) / 1000) });
    });
  },
  buzz: (touch) => quietly(() => RundotGameAPI.triggerHapticAsync(touch)),
  // These are single knocks, which end by themselves.
  hush: () => undefined,
  note: (what, facts) => quietly(() => RundotGameAPI.analytics.recordCustomEvent(what, facts && { ...facts })),
  step: (number, name) => quietly(() => RundotGameAPI.analytics.trackFunnelStep(number, name, 'first_run', 1)),
  like: () => quietly(async () => {
    const { popups } = RundotGameAPI;
    if (!(await popups.canShowLikeDialog()).available || (await popups.getLikeState()).isLiked) return;
    await popups.showLikeDialog();
  }),
};

export default host;
