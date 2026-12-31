import { gamepads } from './gamepads';
import type { RawInput } from './types';

export type InputAction = 'pause' | 'camera' | 'respawn' | 'skip' | 'photo' | 'line' | 'telemetry';

const KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'drift' | 'nitro'> = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'drift',
  ShiftLeft: 'nitro', ShiftRight: 'nitro',
};
const ACTIONS: Record<string, InputAction> = { Escape: 'pause', KeyP: 'pause', KeyC: 'camera', KeyR: 'respawn', Enter: 'skip', KeyF: 'photo', KeyL: 'line', KeyT: 'telemetry' };

export function createRawInput(): RawInput {
  return { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
}

/** Merges keyboard, gamepad and touch into one RawInput. Menus read the devices themselves. */
export class InputManager {
  /** Written by the touch controls. */
  touch: (RawInput & { active: boolean }) | null = null;

  private readonly held = new Set<string>();
  private readonly listeners = new Set<(action: InputAction) => void>();
  private readonly pads = new Map<number, boolean[]>();
  /** The gamepad that was used last, -1 after a key. */
  private playedOn = -1;
  /** Called when the gamepad the player drives with is gone: switched off, unplugged, battery empty. */
  onPadLost: (() => void) | null = null;

  private on = false;

  constructor(private readonly target: Window = window) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.release);
    target.addEventListener('gamepaddisconnected', this.onPadGone);
    document.addEventListener('visibilitychange', this.release);
  }

  /** While false, keys pass through to the page and the input reads as released. */
  get enabled(): boolean {
    return this.on;
  }

  set enabled(on: boolean) {
    // The button that closed a menu is still down: it must not count as pressed again in the race.
    if (on && !this.on) for (const pad of gamepads()) if (pad) this.pads.set(pad.index, pad.buttons.map((b) => b.pressed));
    this.on = on;
  }

  /** The gamepad in the player's hands, null for those who play with keys or on a screen. */
  get pad(): Gamepad | null {
    return this.playedOn < 0 || this.touch?.active ? null : gamepads()[this.playedOn] ?? null;
  }

  onAction(listener: (action: InputAction) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled || event.metaKey || event.ctrlKey || event.altKey) return;
    const key = KEYS[event.code];
    if (key) {
      this.playedOn = -1;
      this.held.add(event.code);
      event.preventDefault();
    }
    const action = ACTIONS[event.code];
    if (action && !event.repeat) {
      event.preventDefault();
      this.fire(action);
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    // A Mac never reports the release of a key that was let go while Cmd was down.
    if (event.key === 'Meta') this.release();
    this.held.delete(event.code);
  };

  private readonly release = (): void => {
    this.held.clear();
  };

  private readonly onPadGone = (event: GamepadEvent): void => {
    if (event.gamepad.index === this.playedOn) this.onPadLost?.();
  };

  private fire(action: InputAction): void {
    for (const listener of [...this.listeners]) listener(action);
  }

  private down(name: string): boolean {
    for (const code of this.held) if (KEYS[code] === name) return true;
    return false;
  }

  read(out: RawInput): RawInput {
    out.throttle = 0;
    out.brake = 0;
    out.steer = 0;
    out.analogSteer = false;
    out.drift = false;
    out.nitro = false;
    if (!this.enabled) return out;
    if (this.down('up')) out.throttle = 1;
    if (this.down('down')) out.brake = 1;
    out.steer = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    out.drift = this.down('drift');
    out.nitro = this.down('nitro');
    this.readPads(out);
    const t = this.touch;
    if (t?.active) {
      out.brake = Math.max(out.brake, t.brake);
      // The automatic gas of the touch controls gives way to every brake, not only to its own.
      if (out.brake <= 0.05) out.throttle = Math.max(out.throttle, t.throttle);
      if (t.steer !== 0) {
        out.steer = t.steer;
        out.analogSteer = t.analogSteer;
      }
      out.drift ||= t.drift;
      out.nitro ||= t.nitro;
    }
    return out;
  }

  private readPads(out: RawInput): void {
    for (const pad of gamepads()) {
      if (!pad || pad.mapping !== 'standard') continue;
      const x = pad.axes[0] ?? 0;
      const stick = Math.sign(x) * Math.pow(Math.max(0, (Math.abs(x) - 0.12) / 0.88), 1.35);
      // The stronger device wins, so that a worn stick that never quite rests leaves the keys alone.
      if (Math.abs(stick) > Math.abs(out.steer)) {
        out.steer = stick;
        out.analogSteer = true;
      }
      const button = (i: number): number => pad.buttons[i]?.value ?? 0;
      if (button(14) || button(15)) {
        out.steer = button(15) ? 1 : -1;
        out.analogSteer = false;
      }
      out.throttle = Math.max(out.throttle, button(7));
      out.brake = Math.max(out.brake, button(6));
      out.drift ||= button(0) > 0.5 || button(1) > 0.5;
      out.nitro ||= button(2) > 0.5 || button(5) > 0.5;
      const before = this.pads.get(pad.index) ?? [];
      const now = pad.buttons.map((b) => b.pressed);
      if (Math.abs(stick) > 0.2 || now.includes(true)) this.playedOn = pad.index;
      const pressed = (i: number): boolean => now[i] && !before[i];
      if (pressed(9)) this.fire('pause');
      if (pressed(3)) this.fire('camera');
      if (pressed(8)) this.fire('respawn');
      // Not while the cross steers: a thumb that rolls from left to right comes over the top.
      if (pressed(12) && !now[14] && !now[15] && !before[14] && !before[15]) this.fire('line');
      if (pressed(0)) this.fire('skip');
      this.pads.set(pad.index, now);
    }
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.release);
    this.target.removeEventListener('gamepaddisconnected', this.onPadGone);
    document.removeEventListener('visibilitychange', this.release);
    this.listeners.clear();
  }
}
