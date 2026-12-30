interface Edges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Pixels at the edges that a frame around the game keeps for its own buttons. The browser says nothing about them inside a
 * frame, so the host does; the style sheet reads them as --frame-*.
 */
export const insets = {
  top: 0,
  set(now: Edges): void {
    document.documentElement.dataset.framed = '1';
    insets.top = Math.max(0, Math.round(now.top));
    for (const edge of ['top', 'right', 'bottom', 'left'] as const) {
      document.documentElement.style.setProperty(`--frame-${edge}`, `${Math.max(0, Math.round(now[edge]))}px`);
    }
  },
};
