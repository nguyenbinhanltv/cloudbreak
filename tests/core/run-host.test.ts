import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveData } from '../../src/core/SaveData';
import type { Host } from '../../src/host/Host';
import config, { hostOf } from '../../vite.config';

/** The account and the servers of RUN, as far as the game talks to them. */
const run = vi.hoisted(() => ({
  account: {} as Record<string, string>,
  offline: false,
  device: 'app' as 'app' | 'phone' | 'computer',
  /** Refusals in a row that say that the player changed. */
  unsure: 0,
  sent: [] as [string, string][],
  asked: [] as string[][],
  scores: [] as object[],
  shares: true,
  intents: [] as { kind: string; params?: Record<string, string> }[],
  links: [] as object[],
  notes: [] as unknown[][],
  liked: false,
  likes: 0,
  shared: [] as { filename: string; mimeType: string; title: string; text: string }[],
  guest: false,
  /** What the players have buried, and what RUN was asked to do with it. */
  gifts: [] as object[],
  ugc: [] as unknown[][],
  mine: { rank: null as number | null, score: null as number | null | undefined, totalPlayers: 6 },
  hooks: {} as Record<string, (value?: unknown) => void>,
}));

vi.mock('@series-inc/rundot-game-sdk/api', () => {
  const answer = <T>(value: () => T): Promise<T> => (run.offline ? Promise.reject(new Error('offline')) : Promise.resolve().then(value));
  const hook = (name: string) => (callback: (value?: unknown) => void) => ((run.hooks[name] = callback), { unsubscribe: () => undefined });
  return {
    default: {
      initializeAsync: () => Promise.resolve(),
      getProfile: () => ({ id: 'me', username: 'visitor' }),
      system: { getSafeArea: () => ({ top: 30, right: 0, bottom: 12, left: 44 }), isWeb: () => run.device !== 'app', isMobile: () => run.device !== 'computer' },
      appStorage: {
        getAllData: () => (run.unsure-- > 0 ? Promise.reject(new Error('[H5Storage] request aborted: identity changed before send')) : answer(() => ({ ...run.account }))),
        setItem: (key: string, value: string) => answer(() => { run.sent.push([key, value]); run.account[key] = value; }),
      },
      cdn: {
        resolveAssetUrls: (paths: string[]) => answer(() => { run.asked.push(paths); return paths.map((path) => (path.startsWith('no') ? { path, status: 'error', error: 'ASSET_NOT_FOUND' } : { path, status: 'ok', url: `https://cdn/${path}?1` })); }),
      },
      leaderboard: {
        submitScore: (score: object) => answer(() => { run.scores.push(score); return { accepted: true, rank: 6 }; }),
        getPagedScores: ({ limit }: { limit: number }) => answer(() => ({ entries: ['a', 'b', 'c', 'd', 'e'].slice(0, limit).map((id, i) => ({ profileId: id, username: id === 'e' ? 'anonymous_vz4Rgek4cwSaL6dCUF58kFGFEyy1' : id, score: 9000 - i, rank: i + 1 })), totalEntries: 6, playerRank: null })),
        getMyRank: () => answer(() => run.mine),
      },
      ugc: {
        create: (entry: object) => answer(() => { run.ugc.push(['create', entry]); return entry; }),
        browse: (query: object) => answer(() => { run.ugc.push(['browse', query]); return { entries: run.gifts }; }),
        listMine: (query: object) => answer(() => { run.ugc.push(['mine', query]); return { entries: run.gifts.filter((g) => (g as { authorId: string }).authorId === 'me') }; }),
        recordUse: (id: string) => answer(() => { run.ugc.push(['use', id]); return { useCount: 1 }; }),
      },
      accessGate: { requiresSignIn: () => run.guest },
      lifecycles: { onPause: hook('pause'), onResume: hook('resume'), onQuit: hook('quit'), onBackButton: hook('back'), onSafeAreaChanged: hook('edges'), onIdentityChanged: hook('player') },
      app: { resolveLaunchIntent: () => answer(() => run.intents.shift() ?? { kind: 'organic' }) },
      social: {
        shareLinkAsync: (link: object) => answer(() => { run.links.push(link); return { shareUrl: 'https://w.run/s/1', shareLinkId: '1' }; }),
        canShareFileAsync: () => answer(() => ({ supported: run.shares })),
        shareFileAsync: (file: (typeof run.shared)[number]) => answer(() => { run.shared.push(file); return { cancelled: false }; }),
      },
      analytics: {
        recordCustomEvent: (...event: unknown[]) => answer(() => void run.notes.push(event)),
        trackFunnelStep: (...step: unknown[]) => answer(() => void run.notes.push(step)),
      },
      popups: {
        canShowLikeDialog: () => answer(() => ({ available: run.device !== 'computer' })),
        getLikeState: () => answer(() => ({ isLiked: run.liked, likesCount: 3 })),
        showLikeDialog: () => answer(() => { run.likes++; return { shown: true, liked: false }; }),
      },
      triggerHapticAsync: () => answer(() => undefined),
      requestPopOrQuit: () => answer(() => { run.sent.push(['quit', '']); return true; }),
    },
  };
});

const style = new Map<string, string>();
const start = async (): Promise<Host> => {
  vi.resetModules();
  const { default: host } = await import('../../src/host/run');
  await host.open();
  return host;
};

beforeEach(() => {
  Object.assign(run, { guest: false, gifts: [], ugc: [], account: {}, offline: false, device: 'app', unsure: 0, sent: [], asked: [], scores: [], shares: true, shared: [], intents: [], links: [], notes: [], liked: false, likes: 0, hooks: {}, mine: { rank: null, score: null, totalPlayers: 6 } });
  vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined, documentElement: { dataset: {}, style: { setProperty: (name: string, value: string) => style.set(name, value) } } });
  vi.stubGlobal('window', { dispatchEvent: () => true });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the save in the account of the player', () => {
  it('is there before the game asks, under a name without dots', async () => {
    run.account['vetnang-save-v1'] = '{"finds":{}}';
    const { store } = await start();
    expect(store!.getItem('vetnang.save.v1')).toBe('{"finds":{}}');
    expect(store!.getItem('vetnang.touch.v1')).toBeNull();
  });

  it('is sent once for many changes in a row, and not at all when nothing changed', async () => {
    const { store } = await start();
    for (const text of ['1', '2', '3']) store!.setItem('vetnang.save.v1', text);
    expect(store!.getItem('vetnang.save.v1')).toBe('3');
    expect(run.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.sent).toEqual([['vetnang-save-v1', '3']]);
    store!.setItem('vetnang.save.v1', '3');
    await vi.advanceTimersByTimeAsync(5000);
    expect(run.sent).toHaveLength(1);
  });

  it('goes at once when the frame covers the game or closes it', async () => {
    const host = await start();
    const covered: boolean[] = [];
    host.watch({ away: (now) => covered.push(now), back: () => false, where: () => 'menu' });
    host.store!.setItem('a', '1');
    run.hooks.pause();
    await vi.advanceTimersByTimeAsync(0);
    expect(run.sent).toEqual([['a', '1']]);
    run.hooks.resume();
    expect(covered).toEqual([true, false]);
    host.store!.setItem('a', '2');
    run.hooks.quit();
    await vi.advanceTimersByTimeAsync(0);
    expect(run.sent).toHaveLength(2);
  });

  it('is tried again when it did not arrive', async () => {
    const { store } = await start();
    run.offline = true;
    store!.setItem('a', '1');
    await vi.advanceTimersByTimeAsync(3000);
    run.offline = false;
    await vi.advanceTimersByTimeAsync(21_000);
    expect(run.sent).toEqual([['a', '1']]);
  });

  it('never replaces a save that could not be read, and says that nothing is kept', async () => {
    run.account['vetnang-save-v1'] = 'an album of a year';
    run.offline = true;
    const { store } = await start();
    run.offline = false;
    expect(store!.getItem('vetnang.save.v1')).toBeNull();
    expect(() => store!.setItem('vetnang.save.v1', 'empty')).toThrow();
    expect(store!.getItem('vetnang.save.v1')).toBe('empty');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run.account['vetnang-save-v1']).toBe('an album of a year');
  });

  it('is asked for once more when RUN finds out late who plays', async () => {
    run.account['vetnang-save-v1'] = 'an album of a year';
    run.unsure = 1;
    const { store } = await start();
    expect(store!.getItem('vetnang.save.v1')).toBe('an album of a year');
    store!.setItem('vetnang.save.v1', 'and a day');
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.sent).toEqual([['vetnang-save-v1', 'and a day']]);
  });

  it('stays closed when that happens twice', async () => {
    run.account['vetnang-save-v1'] = 'an album of a year';
    run.unsure = 2;
    const { store } = await start();
    expect(() => store!.setItem('vetnang.save.v1', 'empty')).toThrow();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run.sent).toEqual([]);
  });

  it('of an account is not replaced by what a guest found before signing in', async () => {
    const { store } = await start();
    store!.setItem('vetnang.save.v1', 'of the guest');
    run.account = { 'vetnang-save-v1': 'an album of a year' };
    run.hooks.player({ idChanged: true, previousProfile: { id: 'guest', isAnonymous: true } });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(() => store!.setItem('vetnang.save.v1', 'more of the guest')).toThrow();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run.sent).toEqual([]);
    expect(run.account['vetnang-save-v1']).toBe('an album of a year');
  });

  it('of a guest goes into the new, empty account', async () => {
    const { store } = await start();
    store!.setItem('vetnang.save.v1', 'of the guest');
    await vi.advanceTimersByTimeAsync(2000);
    run.account = {};
    run.hooks.player({ idChanged: true, previousProfile: { id: 'guest', isAnonymous: true } });
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.account).toEqual({ 'vetnang-save-v1': 'of the guest' });
  });

  it('of somebody who signs out stays with them', async () => {
    run.account['vetnang-save-v1'] = 'an album of a year';
    const { store } = await start();
    run.account = {};
    run.hooks.player({ idChanged: true, previousProfile: { id: 'me', isAnonymous: false } });
    expect(() => store!.setItem('vetnang.save.v1', 'more')).toThrow();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run.account).toEqual({});
  });

  it('refuses what is too long for the account, so that the ghosts can be left out', async () => {
    const { store } = await start();
    expect(() => store!.setItem('a', 'ế'.repeat(400_000))).toThrow('no room');
    expect(() => store!.setItem('a', 'e'.repeat(900_000))).not.toThrow();
  });
});

describe('files, the list of the day and the frame', () => {
  it('asks for all addresses of a moment at once, and again for one that was missing', async () => {
    const { locate } = await start();
    const all = Promise.allSettled([locate!('models/a.glb'), locate!('ktx2/b.ktx2'), locate!('no.webp'), locate!('models/a.glb')]);
    await vi.advanceTimersByTimeAsync(10);
    expect((await all).map((r) => (r.status === 'fulfilled' ? r.value : 'missing'))).toEqual(['https://cdn/models/a.glb?1', 'https://cdn/ktx2/b.ktx2?1', 'missing', 'https://cdn/models/a.glb?1']);
    expect(run.asked).toEqual([['models/a.glb', 'ktx2/b.ktx2', 'no.webp']]);
    void locate!('no.webp').catch(() => undefined);
    void locate!('models/a.glb');
    await vi.advanceTimersByTimeAsync(10);
    expect(run.asked[1]).toEqual(['no.webp']);
  });

  it('gives the first of the day, and the own place below them', async () => {
    const { board } = await start();
    expect(await board!.top(5)).toMatchObject({ rows: { length: 5 }, total: 6, mine: null });
    // A visitor without an account has no name, instead of a long number.
    expect((await board!.top(5))!.rows.map((r) => r.name)).toEqual(['a', 'b', 'c', 'd', '']);
    // The SDK says that the score can be missing.
    run.mine = { rank: 6, score: undefined, totalPlayers: 6 };
    expect((await board!.top(5))!.mine).toBeNull();
    run.mine = { rank: 6, score: 5000, totalPlayers: 6 };
    await board!.submit(5000, 101.6, { heaps: 20 });
    expect(run.scores).toEqual([{ score: 5000, duration: 102, mode: 'snow', metadata: { heaps: 20 } }]);
    expect((await board!.top(5))!.mine).toEqual({ rank: 6, name: 'visitor', points: 5000, me: true });
    run.offline = true;
    await expect(board!.submit(1, 100, {})).resolves.toBeUndefined();
    expect(await board!.top(5)).toBeNull();
  });

  it('leaves the edges to the frame, and the game when there is nothing to go back to', async () => {
    const host = await start();
    expect([style.get('--frame-top'), style.get('--frame-left')]).toEqual(['30px', '44px']);
    let pages = 1;
    host.watch({ away: () => undefined, back: () => pages-- > 0, where: () => 'menu' });
    run.hooks.back();
    expect(run.sent).toEqual([]);
    run.hooks.back();
    await vi.advanceTimersByTimeAsync(0);
    expect(run.sent).toEqual([['quit', '']]);
  });
});

describe('the statistics of RUN', () => {
  it('say on which screen somebody has left', async () => {
    const host = await start();
    let gone = (): void => undefined;
    Object.assign(document, { addEventListener: (_: string, listener: () => void) => (gone = listener) });
    let screen = 'main_menu';
    host.watch({ away: () => undefined, back: () => false, where: () => screen });
    gone();
    expect(run.notes).toEqual([]);
    screen = 'gameplay';
    Object.assign(document, { hidden: true });
    await vi.advanceTimersByTimeAsync(3000);
    gone();
    await vi.advanceTimersByTimeAsync(0);
    expect(run.notes).toEqual([['session_end', { screen: 'gameplay', trigger: 'hidden', duration_seconds: 3 }]]);
  });

  it('get the steps of a newcomer as one funnel', async () => {
    (await start()).step(2, 'race_pressed');
    await vi.advanceTimersByTimeAsync(0);
    expect(run.notes).toEqual([[2, 'race_pressed', 'first_run', 1]]);
  });
});

describe('the question whether somebody likes the game', () => {
  const ask = async (): Promise<number> => {
    (await start()).like!();
    await vi.advanceTimersByTimeAsync(0);
    return run.likes;
  };

  it('is for whoever has not said so yet, where RUN can show it', async () => {
    expect(await ask()).toBe(1);
    run.liked = true;
    expect(await ask()).toBe(1);
    Object.assign(run, { liked: false, device: 'computer' });
    expect(await ask()).toBe(1);
    Object.assign(run, { device: 'app', offline: true });
    expect(await ask()).toBe(1);
  });

  it('is not asked on the open web', async () => {
    vi.resetModules();
    vi.stubGlobal('navigator', {});
    expect((await import('../../src/host/web')).default.like).toBeNull();
  });
});

describe('somebody who opens the game for the first time', () => {
  it('is one press away from the snow on RUN, where people come for it, and from a race everywhere else', async () => {
    expect(new SaveData(null, (await start()).first).selection.mode).toBe('snow');
    vi.resetModules();
    vi.stubGlobal('navigator', {});
    expect(new SaveData(null, (await import('../../src/host/web')).default.first).selection.mode).toBe('quick');
  });

  it('gets back what was chosen last from then on', async () => {
    const { first } = await start();
    const stored = (selection: object): SaveData => new SaveData({ getItem: () => JSON.stringify({ selection }), setItem: () => undefined }, first);
    expect(stored({ mode: 'quick' }).selection.mode).toBe('quick');
    expect(stored({ mode: 'drift', trackId: 'haivan' }).selection).toMatchObject({ mode: 'drift', trackId: 'haivan' });
  });
});

describe('the version of the open web', () => {
  it('has nothing of RUN in it', () => {
    const place = ((config as { plugins: unknown }).plugins as { name: string; resolveId?: (source: string) => string | null }[]).find((plugin) => plugin.name === 'host')!;
    expect(place.resolveId!('virtual:host')).toMatch(/src\/host\/web\.ts$/);
    expect((hostOf('run') as unknown as typeof place).resolveId!('virtual:host')).toMatch(/src\/host\/run\.ts$/);
    expect((hostOf('itch') as unknown as typeof place).resolveId!('virtual:host')).toMatch(/src\/host\/itch\.ts$/);
  });
});

describe('sending a picture', () => {
  const card = new File(['picture'], 'card.jpg', { type: 'image/jpeg' });

  it('goes through the sheet of the app', async () => {
    const { share } = await start();
    await expect(share!(card, 'CLOUDBREAK', '4,821 points', '1-d5-9ix-abcd')).resolves.toBe(true);
    expect(run.shared).toEqual([{ data: card, filename: 'card.jpg', mimeType: 'image/jpeg', title: 'CLOUDBREAK', text: '4,821 points' }]);
  });

  it('says so where there is no such sheet, and when it does not open', async () => {
    const { share } = await start();
    run.shares = false;
    await expect(share!(card, '', '', null)).resolves.toBe(false);
    run.offline = true;
    await expect(share!(card, '', '', null)).resolves.toBe(false);
    expect(run.shared).toEqual([]);
  });
});

const web = async (browser: object): Promise<Host> => {
  vi.resetModules();
  vi.stubGlobal('navigator', browser);
  return (await import('../../src/host/web')).default;
};

describe('sending a picture from the open web', () => {
  const card = new File(['picture'], 'card.jpg', { type: 'image/jpeg' });
  it('is not offered where the browser cannot do it', async () => {
    expect((await web({})).share).toBeNull();
    expect((await web({ canShare: () => false })).share).toBeNull();
  });

  it('takes the link to the same snow along, inside of the text', async () => {
    const sent: { files: File[]; text: string }[] = [];
    vi.stubGlobal('location', { href: 'https://game.test/', origin: 'https://game.test', pathname: '/' });
    const { share } = await web({ canShare: () => true, share: (what: { files: File[]; text: string }) => (sent.push(what), Promise.resolve()) });
    await share!(card, 'CLOUDBREAK', 'Can you find more?', '1-d5-9ix-abcd');
    await share!(card, 'CLOUDBREAK', 'Can you find more?', null);
    expect(sent.map(({ text }) => text)).toEqual(['Can you find more? https://game.test/?duel=1-d5-9ix-abcd', 'Can you find more?']);
    expect(sent[0].files).toEqual([card]);
  });

  it('counts a sheet that was closed again as opened, and one that was refused not', async () => {
    const refuse = (name: string) => ({ canShare: () => true, share: () => Promise.reject(Object.assign(new Error(name), { name })) });
    await expect((await web({ canShare: () => true, share: () => Promise.resolve() })).share!(card, '', '', null)).resolves.toBe(true);
    await expect((await web(refuse('AbortError'))).share!(card, '', '', null)).resolves.toBe(true);
    await expect((await web(refuse('NotAllowedError'))).share!(card, '', '', null)).resolves.toBe(false);
  });
});

describe('the link of a friend', () => {
  it('goes through the frame and comes back out of it', async () => {
    const { invite, invitation } = await start();
    await expect(invite('1-d5-9ix-abcd', 'Snow Secrets', '12,345 points')).resolves.toBe('sent');
    expect(run.links).toEqual([{ shareParams: { duel: '1-d5-9ix-abcd' }, metadata: { title: 'Snow Secrets', description: '12,345 points' }, slug: 'snow' }]);
    await expect(invitation()).resolves.toBeNull();
    run.intents = [{ kind: 'share', params: { duel: '1-d5-9ix-abcd' } }, { kind: 'share', params: { other: 'x' } }, { kind: 'share' }];
    await expect(invitation()).resolves.toBe('1-d5-9ix-abcd');
    await expect(invitation()).resolves.toBeNull();
    await expect(invitation()).resolves.toBeNull();
  });

  it('says that it was copied on a computer, where RUN does so without a word', async () => {
    const { invite } = await start();
    run.device = 'phone';
    await expect(invite('x', '', '')).resolves.toBe('sent');
    run.device = 'computer';
    await expect(invite('x', '', '')).resolves.toBe('copied');
  });

  it('asks once more when the phone did not know yet, and goes on without', async () => {
    const { invite, invitation } = await start();
    run.intents = [{ kind: 'timed_out' }, { kind: 'share', params: { duel: 'late' } }];
    await expect(invitation()).resolves.toBe('late');
    run.offline = true;
    await expect(invitation()).resolves.toBeNull();
    await expect(invite('x', '', '')).resolves.toBe('failed');
  });

  it('is taken out of the address of the web version, and nothing else is', async () => {
    const seen: string[] = [];
    vi.stubGlobal('location', { href: 'https://game.test/?debug&duel=1-d5-9ix-abcd', origin: 'https://game.test', pathname: '/' });
    vi.stubGlobal('history', { state: null, replaceState: (_: unknown, __: string, to: URL) => seen.push(to.href) });
    await expect((await web({})).invitation()).resolves.toBe('1-d5-9ix-abcd');
    expect(seen).toEqual(['https://game.test/?debug=']);
    vi.stubGlobal('location', { href: 'https://game.test/', origin: 'https://game.test', pathname: '/' });
    await expect((await web({})).invitation()).resolves.toBeNull();
    expect(seen).toHaveLength(1);
  });

  it('is copied on a computer and sent on a phone', async () => {
    const copied: string[] = [];
    const sent: object[] = [];
    vi.stubGlobal('location', { href: 'https://game.test/?debug', origin: 'https://game.test', pathname: '/' });
    const browser = { canShare: () => true, share: (what: object) => (sent.push(what), Promise.resolve()), clipboard: { writeText: (text: string) => (copied.push(text), Promise.resolve()) } };
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    await expect((await web(browser)).invite('code', 'Snow Secrets', 'Your turn:')).resolves.toBe('copied');
    expect(copied).toEqual(['Your turn: https://game.test/?duel=code']);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await expect((await web(browser)).invite('code', 'Snow Secrets', 'Your turn:')).resolves.toBe('sent');
    expect(sent).toEqual([{ title: 'Snow Secrets', text: 'Your turn:', url: 'https://game.test/?duel=code' }]);
  });
});

describe('the gifts that players bury for each other', () => {
  const entry = (id: string, more: object = {}): object => ({ id, authorId: 'p7', authorName: 'kestrel', data: { version: 1, thing: 'khen', place: 2 }, createdAt: 1_800_000_000_000, useCount: 4, ...more });

  it('come with the name, and only those the game can show', async () => {
    run.gifts = [entry('a'), entry('mine', { authorId: 'me' }), entry('guest', { authorName: 'anonymous_vz4Rgek4abcdefgh' }), entry('gone', { authorName: undefined, useCount: undefined }), entry('odd', { data: { thing: 'bomb', place: 0 } }), entry('none', { data: undefined })];
    const host = await start();
    expect(await host.gifts!.others()).toEqual([
      { id: 'a', thing: 'khen', place: 2, by: 'kestrel', author: 'p7', at: 1_800_000_000_000, dug: 4 },
      { id: 'guest', thing: 'khen', place: 2, by: '', author: 'p7', at: 1_800_000_000_000, dug: 4 },
      { id: 'gone', thing: 'khen', place: 2, by: '', author: 'p7', at: 1_800_000_000_000, dug: 0 },
    ]);
    expect((await host.gifts!.own())!.map(({ id }) => id)).toEqual(['mine']);
    expect(run.ugc[0]).toEqual(['browse', { contentType: 'snow-gift', sortBy: 'recent', limit: 60 }]);
  });

  it('are buried for everybody to see, and counted when they are dug out', async () => {
    const host = await start();
    expect(await host.gifts!.bury('pao', 1)).toBe(true);
    host.gifts!.dig('a');
    await vi.advanceTimersByTimeAsync(0);
    expect(run.ugc).toEqual([['create', { contentType: 'snow-gift', data: { version: 1, thing: 'pao', place: 1 }, isPublic: true }], ['use', 'a']]);
  });

  it('ask a guest for an account only when one is to be buried', async () => {
    run.guest = true;
    run.gifts = [entry('a')];
    const host = await start();
    expect(host.gifts!.asks()).toBe(true);
    expect(await host.gifts!.others()).toHaveLength(1);
    expect(await host.gifts!.own()).toBeNull();
    host.gifts!.dig('a');
    await vi.advanceTimersByTimeAsync(0);
    expect(run.ugc.map(([call]) => call)).toEqual(['browse', 'use']);
  });

  it('are left out when RUN does not answer', async () => {
    const host = await start();
    run.offline = true;
    expect(await host.gifts!.others()).toBeNull();
    expect(await host.gifts!.own()).toBeNull();
    expect(await host.gifts!.bury('pao', 1)).toBe(false);
    expect(() => host.gifts!.dig('a')).not.toThrow();
  });
});
