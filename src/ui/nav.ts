import { gamepads } from '../core/gamepads';
import type { Screen } from './screen';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type Device = 'keys' | 'pad' | 'touch';

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Host {
  /** The page that has the input, or null while the game itself is played. */
  screen(): Screen | null;
  device(kind: Device): void;
  /** F while driving. True when photo mode opened, so the key is used up. */
  photo(): boolean;
  /** A gamepad whose buttons the browser cannot name. The game cannot be played with it. */
  unknownPad(): void;
}

type Command = Direction | 'select' | 'back' | 'prev' | 'next' | 'start';

const KEYS: Record<string, Command> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'select', NumpadEnter: 'select', Space: 'select', Escape: 'back', Backspace: 'back', KeyQ: 'prev', KeyE: 'next',
  PageUp: 'prev', PageDown: 'next',
};
/** The keys a page still reads when the rest belongs to the camera. */
const SHARED: Record<string, Command> = { Escape: 'back', KeyF: 'back', Enter: 'select', NumpadEnter: 'select' };

/** Order gives the bit in the gamepad mask; the first four repeat while held. */
const COMMANDS: readonly Command[] = ['up', 'down', 'left', 'right', 'select', 'back', 'prev', 'next', 'start'];
const REPEAT_DELAY = 380;
const REPEAT_EVERY = 110;
export const FOCUSABLE = 'button, input, a[href], [tabindex]';

/**
 * Nearest box in a direction, or -1. Distance along the direction counts once, sideways offset two and a half times,
 * so rows win over things that merely are close.
 */
export function pickNext(from: Box, boxes: readonly Box[], dir: Direction): number {
  let best = -1;
  let score = Infinity;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const across = dir === 'up' || dir === 'down';
    const main = dir === 'down' ? b.top - from.bottom : dir === 'up' ? from.top - b.bottom : dir === 'right' ? b.left - from.right : from.left - b.right;
    // Neighbours may overlap a little; anything whose centre is not ahead is behind.
    const ahead =
      dir === 'down' ? b.top + b.bottom > from.top + from.bottom + 4
      : dir === 'up' ? b.top + b.bottom < from.top + from.bottom - 4
      : dir === 'right' ? b.left + b.right > from.left + from.right + 4
      : b.left + b.right < from.left + from.right - 4;
    const size = across ? b.bottom - b.top : b.right - b.left;
    if (!ahead || main < -size * 0.6) continue;
    const side = across ? Math.max(0, b.left - from.right, from.left - b.right) : Math.max(0, b.top - from.bottom, from.top - b.bottom);
    const value = Math.max(0, main) + side * 2.5;
    if (value < score) {
      score = value;
      best = i;
    }
  }
  return best;
}

/**
 * The space an element stands for. Up and down go from row to row, so there a control counts as wide as its row. Left and
 * right leave a menu, so there each line counts as wide as the longest.
 * `clip`: what is scrolled out of a column lies at the edge of that column, not behind the buttons below it.
 */
function boxOf(el: HTMLElement, vertical: boolean, clip: boolean): Box {
  const own = el.getBoundingClientRect();
  const wide = el.closest(vertical ? '.row, [role="radiogroup"], [role="tablist"]' : '.menu')?.getBoundingClientRect() ?? own;
  const view = clip ? el.closest('.column')?.getBoundingClientRect() : null;
  const seen = (y: number): number => (view ? Math.min(view.bottom, Math.max(view.top, y)) : y);
  return { left: wide.left, right: wide.right, top: seen(own.top), bottom: seen(own.bottom) };
}

/** Moves the focus with arrow keys, WASD or a gamepad. Native Tab order keeps working. */
export class Navigator {
  private readonly pressed = new Set<string>();
  private pads = 0;
  private raf = 0;
  /** Buttons seen down at the last look. */
  private held = 0;
  private repeatAt = 0;
  /** Until then nothing on the page can be chosen. */
  private restUntil = 0;
  private restEnd = 0;

  constructor(private readonly host: Host) {
    // Capture phase: a key the menu uses must not reach the game's own listener in the same event.
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('gamepadconnected', this.onPad);
    window.addEventListener('gamepaddisconnected', this.onPad);
    this.onPad();
  }

  /**
   * Call when a page opens. What is still held from driving does nothing on it until it was let go. `rest`: milliseconds
   * for which nobody can answer the page, because it appears while the player may still be tapping the drift button.
   */
  wake(rest = 0): void {
    const now = performance.now();
    this.restUntil = rest ? now + rest : 0;
    this.restEnd = now + 2 * rest;
    this.held = this.pads > 0 ? this.padMask() : 0;
    this.repeatAt = Infinity;
    if (this.pads > 0 && this.raf === 0) this.raf = requestAnimationFrame(this.poll);
  }

  /** While driving: whether a gamepad is being used right now. */
  padInUse(): boolean {
    if (this.pads === 0) return false;
    for (const pad of gamepads()) {
      if (pad?.mapping === 'standard' && (Math.abs(pad.axes[0]) > 0.4 || pad.buttons.some((b) => b.pressed))) return true;
    }
    return false;
  }

  private readonly onPad = (event?: Event): void => {
    if (event?.type === 'gamepadconnected' && (event as GamepadEvent).gamepad.mapping !== 'standard') this.host.unknownPad();
    this.pads = gamepads().filter((p) => p !== null).length;
    if (this.host.screen()) this.wake();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const screen = this.host.screen();
    if (!screen) {
      // Driving: the game reads the keys itself. They only tell which device is in use.
      if (event.repeat) return;
      if (KEYS[event.code]) this.host.device('keys');
      else if (event.code === 'KeyF' && this.host.photo()) event.stopImmediatePropagation();
      return;
    }
    // The key that paused the race also ends the pause, like the start button of a gamepad.
    const command = (screen.sharesKeys ? SHARED : KEYS)[event.code] ?? (event.code === 'KeyP' && screen.start ? 'start' : undefined);
    if (!command) {
      if (event.code === 'Tab') this.host.device('keys');
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    // Still held from driving when the page opened: not a menu command.
    if (event.repeat && !this.pressed.has(event.code)) return;
    this.pressed.add(event.code);
    if (event.repeat && COMMANDS.indexOf(command) > 3) return;
    this.host.device('keys');
    this.run(command, screen);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    // A button would answer to Space on release a second time.
    if (this.pressed.delete(event.code) && event.code === 'Space') event.preventDefault();
  };

  private readonly poll = (now: number): void => {
    const screen = this.host.screen();
    if (!screen || this.pads === 0) {
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame(this.poll);
    const mask = this.padMask();
    const fresh = mask & ~this.held;
    this.held = mask;
    const repeat = fresh === 0 && (mask & 15) !== 0 && now >= this.repeatAt;
    if (fresh) this.repeatAt = now + REPEAT_DELAY;
    else if (repeat) this.repeatAt = now + REPEAT_EVERY;
    const fire = repeat ? mask & 15 : fresh;
    if (!fire) return;
    this.host.device('pad');
    for (let bit = 0; bit < COMMANDS.length; bit++) {
      if (!(fire & (1 << bit))) continue;
      if (screen.sharesKeys && bit < 4) continue;
      this.run(COMMANDS[bit], screen);
      return;
    }
  };

  private padMask(): number {
    let mask = 0;
    for (const pad of gamepads()) {
      if (!pad || pad.mapping !== 'standard') continue;
      const on = (i: number): boolean => pad.buttons[i]?.pressed ?? false;
      const x = pad.axes[0] ?? 0;
      const y = pad.axes[1] ?? 0;
      const flat = Math.abs(x) > Math.abs(y);
      if (on(12) || (!flat && y < -0.55)) mask |= 1;
      if (on(13) || (!flat && y > 0.55)) mask |= 2;
      if (on(14) || (flat && x < -0.55)) mask |= 4;
      if (on(15) || (flat && x > 0.55)) mask |= 8;
      if (on(0)) mask |= 16;
      if (on(1)) mask |= 32;
      if (on(4)) mask |= 64;
      if (on(5)) mask |= 128;
      if (on(9)) mask |= 256;
    }
    return mask;
  }

  private run(command: Command, screen: Screen): void {
    if (this.resting) {
      // Who keeps tapping has not seen the page yet, but nobody is shut out for longer than twice the rest.
      this.restUntil = Math.min(this.restEnd, Math.max(this.restUntil, performance.now() + 250));
      return;
    }
    switch (command) {
      case 'back': screen.back(); break;
      case 'prev': screen.tab?.(-1); break;
      case 'next': screen.tab?.(1); break;
      case 'start':
        if (screen.start) screen.start();
        else this.select(screen);
        break;
      case 'select': this.select(screen); break;
      default: this.move(command, screen);
    }
  }

  private select(screen: Screen): void {
    const active = this.active(screen);
    if (active) active.click();
    // Dragging the photo camera takes the focus off the button, but the page has only this one thing to select.
    else if (screen.sharesKeys) screen.first()?.click();
    else screen.first()?.focus({ preventScroll: true });
  }

  private active(screen: Screen): HTMLElement | null {
    const el = document.activeElement;
    return el instanceof HTMLElement && screen.el.contains(el) ? el : null;
  }

  private move(dir: Direction, screen: Screen): void {
    const from = this.active(screen);
    if (!from) {
      screen.first()?.focus({ preventScroll: true });
      return;
    }
    // Sliders and option rows take the directions they need.
    if (!from.dispatchEvent(new CustomEvent<Direction>('navmove', { detail: dir, bubbles: true, cancelable: true }))) return;
    const vertical = dir === 'up' || dir === 'down';
    const all = [...screen.el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el !== from && el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0,
    );
    // Rows hidden at the same edge of a column: from below, the last one comes first.
    if (dir === 'up') all.reverse();
    const pick = (list: readonly HTMLElement[], clip: boolean, start = boxOf(from, vertical, clip)): HTMLElement | undefined =>
      list[pickNext(start, list.map((el) => boxOf(el, vertical, clip)), dir)];
    // The rest of a long column comes before anything outside it.
    const column = vertical ? from.closest('.column') : null;
    let to = (column && pick(all.filter((el) => column.contains(el)), false)) ?? pick(all, true);
    if (!to && vertical) {
      // Past the last row: carry on from the other end.
      const edge = dir === 'down' ? -1e5 : 1e5;
      to = pick(all, true, { ...boxOf(from, true, true), top: edge, bottom: edge });
    }
    to?.focus({ preventScroll: true });
    to?.scrollIntoView({ block: 'nearest' });
  }

  /** Whether the open page does not take answers yet. */
  get resting(): boolean {
    return performance.now() < this.restUntil;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('gamepadconnected', this.onPad);
    window.removeEventListener('gamepaddisconnected', this.onPad);
    cancelAnimationFrame(this.raf);
  }
}
