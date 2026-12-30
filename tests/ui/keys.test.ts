import { afterEach, describe, expect, it, vi } from 'vitest';

const load = async (keyboard?: object) => {
  vi.resetModules();
  vi.stubGlobal('navigator', { keyboard });
  const keys = await import('../../src/ui/keys');
  await keys.readKeyboard();
  return keys;
};
afterEach(() => vi.unstubAllGlobals());

describe('names of the keys', () => {
  it('follow a French keyboard', async () => {
    const map = new Map([['KeyW', 'z'], ['KeyA', 'q'], ['KeyS', 's'], ['Digit1', '&']]);
    const { keyName, shortKeys } = await load({ getLayoutMap: async () => map });
    expect(keyName('W')).toBe('Z');
    expect(keyName('S')).toBe('S');
    expect(shortKeys([keyName('W'), '↑'])).toEqual(['Z']);
    expect(shortKeys(['Space'])).toEqual(['Space']);
  });

  it('are arrows in the hints where the browser does not tell', async () => {
    for (const keyboard of [undefined, { getLayoutMap: async () => { throw new Error('SecurityError'); } }]) {
      const { keyName, shortKeys } = await load(keyboard);
      expect(keyName('W')).toBe('W');
      expect(shortKeys(['A', 'D', '←', '→'])).toEqual(['←', '→']);
      expect(shortKeys(['Shift'])).toEqual(['Shift']);
    }
  });
});
