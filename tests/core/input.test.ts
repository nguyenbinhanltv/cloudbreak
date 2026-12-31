import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputManager, createRawInput, type InputAction } from '../../src/core/InputManager';

/** A page without a browser: listeners in a list, gamepads in an array. */
class Page extends EventTarget {
  key(type: 'keydown' | 'keyup', code: string, key = ''): void {
    this.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key, repeat: false }));
  }
}
interface Pad { index: number; mapping: string; axes: number[]; buttons: { value: number; pressed: boolean }[] }
const pad = (x = 0): Pad => ({ index: 0, mapping: 'standard', axes: [x, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) });
const press = (p: Pad, i: number, on: boolean): void => { p.buttons[i] = { value: on ? 1 : 0, pressed: on }; };

let page: Page;
let input: InputManager;
let pads: Pad[];
let actions: InputAction[];
beforeEach(() => {
  pads = [];
  actions = [];
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('navigator', { getGamepads: () => pads });
  page = new Page();
  input = new InputManager(page as unknown as Window);
  input.onAction((a) => actions.push(a));
  input.enabled = true;
});
afterEach(() => vi.unstubAllGlobals());
const read = () => input.read(createRawInput());

describe('keys, gamepad and touch together', () => {
  it('a worn stick that never rests leaves the keys alone', () => {
    pads = [pad(-0.2)];
    page.key('keydown', 'KeyD');
    expect(read()).toMatchObject({ steer: 1, analogSteer: false });
    page.key('keyup', 'KeyD');
    expect(read().steer).toBeLessThan(0);
    pads = [pad(-1)];
    expect(read()).toMatchObject({ steer: -1, analogSteer: true });
  });

  it('the cross of the gamepad steers like keys', () => {
    pads = [pad(0.14)];
    press(pads[0], 14, true);
    expect(read()).toMatchObject({ steer: -1, analogSteer: false });
  });

  it('up on the cross asks for the racing line, but not a thumb that rolls over it while steering', () => {
    pads = [pad()];
    const cross = (...down: number[]): void => {
      for (const i of [12, 14, 15]) press(pads[0], i, down.includes(i));
      read();
    };
    for (const down of [[14], [14, 12], [12], [12, 15], [15], [15, 12], [15], [12], []]) cross(...down);
    expect(actions).toEqual([]);
    cross(12);
    cross();
    expect(actions).toEqual(['line']);
  });

  it('the button that closed a menu does nothing in the race', () => {
    pads = [pad()];
    input.enabled = false;
    read();
    press(pads[0], 9, true);
    press(pads[0], 0, true);
    input.enabled = true;
    read();
    expect(actions).toEqual([]);
    press(pads[0], 9, false);
    read();
    press(pads[0], 9, true);
    read();
    expect(actions).toEqual(['pause']);
  });

  it('every brake beats the automatic gas of the touch controls', () => {
    input.touch = { ...createRawInput(), active: true, throttle: 1 };
    expect(read()).toMatchObject({ throttle: 1, brake: 0 });
    page.key('keydown', 'KeyS');
    expect(read()).toMatchObject({ throttle: 0, brake: 1 });
  });

  it('lets go of everything after Cmd, when a Mac hides the release of the other keys', () => {
    page.key('keydown', 'KeyA', 'a');
    page.key('keyup', 'MetaLeft', 'Meta');
    expect(read().steer).toBe(0);
  });

  it('tells when the gamepad in use is gone, and only then', () => {
    let lost = 0;
    input.onPadLost = () => lost++;
    const gone = (index: number): void => void page.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: { index } }));
    pads = [pad(0.05)];
    read();
    // Plugged in, but nobody has touched it.
    gone(0);
    expect(lost).toBe(0);
    press(pads[0], 7, true);
    read();
    gone(1);
    expect(lost).toBe(0);
    gone(0);
    expect(lost).toBe(1);
    press(pads[0], 7, false);
    page.key('keydown', 'KeyW');
    read();
    gone(0);
    expect(lost).toBe(1);
  });

  it('works where gamepads are forbidden', () => {
    vi.stubGlobal('navigator', { getGamepads: () => { throw new Error('SecurityError'); } });
    page.key('keydown', 'KeyW');
    expect(read().throttle).toBe(1);
  });
});
