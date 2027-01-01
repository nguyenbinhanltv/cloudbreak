/**
 * Stands in for the SDK of RUN when the RUN version is tried here (tools/run-frame.mjs). Written from the public
 * documentation; it answers late, like a server, and keeps everything in the page around the frame.
 */
interface Reply {
  id: number;
  ok: boolean;
  value: unknown;
}

const waiting = new Map<number, (reply: Reply) => void>();
const hooks = new Map<string, Set<(value?: unknown) => void>>();
let last = 0;

addEventListener('message', ({ data }: MessageEvent<{ reply?: Reply; hook?: string; value?: unknown }>) => {
  if (data.reply) waiting.get(data.reply.id)?.(data.reply);
  if (data.hook) for (const call of hooks.get(data.hook) ?? []) call(data.value);
});

const ask = <T>(call: string, ...args: unknown[]): Promise<T> =>
  new Promise((resolve, reject) => {
    const id = ++last;
    waiting.set(id, ({ ok, value }) => {
      waiting.delete(id);
      if (ok) resolve(value as T);
      else reject(new Error(String(value)));
    });
    parent.postMessage({ id, call, args }, '*');
  });

const hook = (name: string) => (callback: (value?: never) => void) => {
  const calls = hooks.get(name) ?? new Set();
  hooks.set(name, calls);
  calls.add(callback as (value?: unknown) => void);
  return { unsubscribe: () => void calls.delete(callback as (value?: unknown) => void) };
};

let profile = { id: '', username: '' };
let guest = false;
let edges = { top: 0, right: 0, bottom: 0, left: 0 };

export default {
  initializeAsync: async () => ({ profile, edges, guest } = await ask<{ profile: typeof profile; edges: typeof edges; guest: boolean }>('hello')),
  getProfile: () => profile,
  appStorage: { getAllData: () => ask('getAllData'), setItem: (key: string, value: string) => ask('setItem', key, value) },
  cdn: { resolveAssetUrls: (paths: string[]) => ask('resolveAssetUrls', paths) },
  leaderboard: { submitScore: (run: object) => ask('submitScore', run), getPagedScores: (o: object) => ask('getPagedScores', o), getMyRank: (o: object) => ask('getMyRank', o) },
  ugc: {
    browse: (query: object) => ask('ugcBrowse', query),
    listMine: (query: object) => ask('ugcMine', query),
    create: (entry: object) => ask('ugcCreate', entry),
    recordUse: (id: string) => ask('ugcUse', id),
  },
  accessGate: { requiresSignIn: () => guest },
  notifications: { getPermissionStatusAsync: () => ask('getPermissionStatus'), requestPermissionAsync: () => ask('requestPermission'), submitMessageAsync: (message: object) => ask('submitMessage', message) },
  app: { resolveLaunchIntent: () => ask('launchIntent') },
  social: { shareLinkAsync: (link: object) => ask('shareLink', link), canShareFileAsync: () => ask('canShareFile'), shareFileAsync: async ({ data, ...file }: { data: Blob }) => ask('shareFile', { ...file, bytes: data.size, type: data.type }) },
  lifecycles: { onPause: hook('pause'), onResume: hook('resume'), onQuit: hook('quit'), onBackButton: hook('back'), onSafeAreaChanged: hook('edges'), onIdentityChanged: hook('player') },
  system: { getSafeArea: () => edges, isWeb: () => true, isMobile: () => matchMedia('(pointer: coarse)').matches },
  analytics: {
    recordCustomEvent: (name: string, facts?: object) => ask('note', name, facts),
    trackFunnelStep: (step: number, name: string, funnel?: string, order?: number) => ask('funnel', step, name, funnel, order),
  },
  popups: { canShowLikeDialog: () => ask('canLike'), getLikeState: () => ask('likeState'), showLikeDialog: () => ask('like') },
  triggerHapticAsync: (style: string) => ask('haptic', style),
  requestPopOrQuit: () => ask('leave'),
};
