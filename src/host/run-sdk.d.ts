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
      getMyRank(options: Period): Promise<{ rank: number | null; score: number | null; totalPlayers: number }>;
    };
    lifecycles: {
      onPause: Hook;
      onResume: Hook;
      onQuit: Hook;
      onBackButton: Hook;
      onSafeAreaChanged(callback: (insets: Insets) => void): Subscription;
    };
    system: { getSafeArea(): Insets };
    analytics: { recordCustomEvent(name: string, facts?: Record<string, unknown>): Promise<void> };
    triggerHapticAsync(style: 'light' | 'medium' | 'heavy' | 'success'): Promise<unknown>;
    requestPopOrQuit(): Promise<boolean>;
  };
  export default RundotGameAPI;
}
