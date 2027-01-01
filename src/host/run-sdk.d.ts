/**
 * The few parts of RUN's SDK that run.ts uses, written down from its public documentation
 * (https://series-1.gitbook.io/rundot-docs). The SDK itself is not part of this project: its licence allows it in the RUN
 * version only, and only to people with an account there. It is installed inside run/ (see run/README.md).
 */
declare module '@series-inc/rundot-game-sdk/api' {
  interface Subscription {
    unsubscribe(): void;
  }
  type Hook = (callback: () => void) => Subscription;
  interface Insets {
    top: number;
    right: number;
    bottom: number;
    left: number;
  }
  interface Entry {
    profileId: string;
    username: string;
    score: number;
    rank: number | null;
  }
  /** One thing a player has left for the others. What `data` holds came from a browser: it can be anything. */
  interface UgcEntry {
    id: string;
    authorId: string;
    /** Blank when the account is gone. */
    authorName: string;
    data: Record<string, unknown>;
    createdAt: number;
    useCount?: number;
  }
  interface Period {
    mode?: string;
    period?: string;
  }
  const RundotGameAPI: {
    initializeAsync(): Promise<unknown>;
    getProfile(): { id: string; username: string; isAnonymous?: boolean };
    appStorage: {
      getAllData(): Promise<Record<string, string>>;
      setItem(key: string, value: string): Promise<unknown>;
    };
    cdn: {
      resolveAssetUrls(paths: string[]): Promise<{ path: string; status: 'ok' | 'error'; url?: string }[]>;
    };
    leaderboard: {
      submitScore(run: { score: number; duration: number; mode?: string; metadata?: Record<string, unknown> }): Promise<{ accepted: boolean; rank: number | null }>;
      getPagedScores(options: Period & { limit?: number }): Promise<{ entries: Entry[]; totalEntries: number; playerRank: number | null }>;
      /** Without an own entry `score` is missing. */
      getMyRank(options: Period): Promise<{ rank: number | null; score?: number | null; totalPlayers: number }>;
    };
    /** `browse` and `recordUse` are open to guests. `create` opens the sign-in for them and goes on after it. */
    ugc: {
      create(entry: { contentType: string; data: Record<string, unknown>; isPublic?: boolean }): Promise<UgcEntry>;
      browse(query: { contentType: string; sortBy?: 'recent' | 'mostUsed'; limit?: number }): Promise<{ entries: UgcEntry[]; nextCursor?: string }>;
      listMine(query: { contentType: string; limit?: number }): Promise<{ entries: UgcEntry[]; nextCursor?: string }>;
      /** Once a day for each player and entry. */
      recordUse(id: string): Promise<{ useCount: number }>;
    };
    accessGate: {
      /** True when the player is a guest and the call is closed to guests. Opens nothing. */
      requiresSignIn(call: 'ugc.create'): boolean;
    };
    notifications: {
      getPermissionStatusAsync(): Promise<'granted' | 'quiet' | 'askable' | 'blocked' | 'unsupported' | 'unknown'>;
      /** Opens the dialog of the phone: only from something the player has pressed. */
      requestPermissionAsync(): Promise<{ outcome: string; status: string }>;
      /** At most seven days ahead. One with the same `notificationId` takes the place of the one before. */
      submitMessageAsync(message: { channels: ('local' | 'inbox' | 'rcs')[]; title: string; body: string; delaySeconds: number; notificationId?: string }): Promise<{ results: { channel: string; status: 'scheduled' | 'skipped'; reason?: string }[] }>;
    };
    app: {
      resolveLaunchIntent(options: { maxWaitMs: number }): Promise<{ kind: string; params?: Record<string, string> }>;
    };
    social: {
      shareLinkAsync(link: { shareParams: Record<string, string>; metadata?: { title?: string; description?: string }; slug?: string }): Promise<{ shareUrl: string; shareLinkId: string }>;
      canShareFileAsync(): Promise<{ supported: boolean }>;
      /** At most 10 MB, and one every three seconds. */
      shareFileAsync(file: { data: Blob; filename: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; title?: string; text?: string }): Promise<{ cancelled: boolean }>;
    };
    lifecycles: {
      /** `idChanged`: what is kept under the old id no longer belongs to the player. */
      onIdentityChanged(callback: (event: { idChanged: boolean; previousProfile: { id: string; isAnonymous?: boolean } | null }) => void): Subscription;
      onPause: Hook;
      onResume: Hook;
      onQuit: Hook;
      onBackButton: Hook;
      onSafeAreaChanged(callback: (insets: Insets) => void): Subscription;
    };
    system: {
      getSafeArea(): Insets;
      isWeb(): boolean;
      /** Also true in the browser of a phone. */
      isMobile(): boolean;
    };
    analytics: {
      recordCustomEvent(name: string, facts?: Record<string, unknown>): Promise<void>;
      trackFunnelStep(step: number, name: string, funnel?: string, order?: number): Promise<void>;
    };
    popups: {
      canShowLikeDialog(): Promise<{ available: boolean }>;
      getLikeState(): Promise<{ isLiked: boolean; likesCount: number }>;
      /** RUN draws it, and only the player can press it. Not again on a visit on which it was closed. */
      showLikeDialog(): Promise<{ shown: boolean; liked?: boolean }>;
    };
    triggerHapticAsync(style: 'light' | 'medium' | 'heavy' | 'success'): Promise<unknown>;
    requestPopOrQuit(): Promise<boolean>;
  };
  export default RundotGameAPI;
}
