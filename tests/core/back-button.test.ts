import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackButton } from '../../src/core/BackButton';

/** A tab: one page before the game, then the entries of the game. `at` counts from the page before. */
class Tab extends EventTarget {
  entries: unknown[] = ['before', null];
  at = 1;
  /** Entries pushed so far without the browser complaining. */
  room = Infinity;
  push(state: unknown): void {
    if (this.room-- <= 0) throw new Error('SecurityError');
    this.entries = [...this.entries.slice(0, ++this.at), state];
  }
  move(n: number): void {
    this.at = Math.max(0, this.at + n);
    if (this.at > 0) this.dispatchEvent(Object.assign(new Event('popstate'), { state: this.entries[this.at] }));
  }
  get left(): boolean {
    return this.at === 0;
  }
}

let tab: Tab;
/** Depth of the page the game shows. */
let page: number;
const start = (): BackButton => new BackButton(() => page > 0 && page-- > 0);
const open = (button: BackButton): void => button.reach(++page);

beforeEach(() => {
  tab = new Tab();
  page = 0;
  vi.stubGlobal('window', tab);
  vi.stubGlobal('history', { get state() { return tab.entries[tab.at]; }, pushState: (state: unknown) => tab.push(state), go: (n: number) => tab.move(n) });
});
afterEach(() => vi.unstubAllGlobals());

describe('the Back button', () => {
  it('goes back page by page and leaves the game from the main menu', () => {
    const button = start();
    open(button);
    open(button);
    tab.move(-1);
    expect([page, tab.left]).toEqual([1, false]);
    tab.move(-1);
    expect([page, tab.left]).toEqual([0, false]);
    tab.move(-1);
    expect(tab.left).toBe(true);
  });

  it('leaves at once, however many pages were closed inside the game', () => {
    const button = start();
    open(button);
    open(button);
    page = 0;
    tab.move(-1);
    expect(tab.left).toBe(true);
  });

  it('uses the entries that are there before it makes new ones', () => {
    const button = start();
    for (let i = 0; i < 5; i++) {
      open(button);
      page--;
    }
    expect(tab.entries).toHaveLength(3);
  });

  it('does nothing on the way forward', () => {
    const button = start();
    open(button);
    tab.move(-1);
    tab.move(1);
    expect([page, tab.left]).toEqual([0, false]);
  });

  it('knows its entries again after a reload', () => {
    open(start());
    const { entries, at } = tab;
    tab = Object.assign(new Tab(), { entries, at });
    vi.stubGlobal('window', tab);
    page = 0;
    start().reach(1);
    expect(tab.entries).toHaveLength(3);
    tab.move(-1);
    expect(tab.left).toBe(true);
  });

  it('works on when the browser takes no more entries', () => {
    tab.room = 1;
    const button = start();
    open(button);
    open(button);
    tab.move(-1);
    expect([page, tab.left]).toEqual([1, false]);
  });
});
