/**
 * The Back button of a phone or a browser goes one page back in the game instead of leaving it. The game is a single page
 * for the browser, so every step that leads back somewhere needs an entry of its own in the browser's history.
 */
export class BackButton {
  /** Entries of the game before the present one. A reload keeps those of the visit before. */
  private depth = depthOf(history.state);

  /** `back` does what Escape does and returns false where nothing is left to go back to. */
  constructor(private readonly back: () => boolean) {
    window.addEventListener('popstate', this.onPop);
  }

  private readonly onPop = (event: PopStateEvent): void => {
    const before = this.depth;
    this.depth = depthOf(event.state);
    // The Forward button leads nowhere.
    if (this.depth >= before || this.back()) return;
    // Steps that were gone back inside the game have left entries behind: the player wants to leave, so skip them all.
    history.go(-this.depth - 1);
  };

  /** Call when the game stands `depth` steps deep. Browsers count only entries made while the player presses or taps something. */
  reach(depth: number): void {
    while (this.depth < depth) {
      try {
        history.pushState({ depth: this.depth + 1 }, '');
      } catch {
        // Some browsers stop a page that adds too many in a short time.
        return;
      }
      this.depth++;
    }
  }
}

function depthOf(state: unknown): number {
  const depth = (state as { depth?: unknown } | null)?.depth;
  return typeof depth === 'number' ? depth : 0;
}
