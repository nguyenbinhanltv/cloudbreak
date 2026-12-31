import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('the pictures of the effects', () => {
  beforeEach(() => void vi.resetModules());
  afterEach(() => void vi.useRealTimers());
  /** As in a page that has just been opened. */
  const fresh = (): Promise<typeof import('../../src/effects/fx-atlas')> => import('../../src/effects/fx-atlas');
  const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => a.length === b.length && Array.prototype.every.call(a, (v: number, i: number) => v === b[i]);

  it('are the same made piece by piece in the menu as made at once by a race', async () => {
    const whole = (await fresh()).createFxTextures();
    vi.resetModules();
    const { bakeFx, createFxTextures } = await fresh();
    let pieces = 1;
    while (!bakeFx(0)) pieces++;
    // Short enough to fit between two pictures of the menu.
    expect(pieces).toBeGreaterThan(300);
    const made = createFxTextures();
    expect(same(made.atlas.image.data!, whole.atlas.image.data!)).toBe(true);
    expect(same(made.noise.image.data!, whole.noise.image.data!)).toBe(true);
  });

  it('are made once for all races, though each race has textures of its own', async () => {
    const { createFxTextures } = await fresh();
    const [first, second] = [createFxTextures(), createFxTextures()];
    expect(second.atlas).not.toBe(first.atlas);
    expect(second.atlas.image.data).toBe(first.atlas.image.data);
    expect(second.noise.image.data).toBe(first.noise.image.data);
  });

  it('are finished by a race that starts before the menu is through', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { bakeFx, bakeFxAhead, createFxTextures } = await fresh();
    let through = false;
    const ahead = bakeFxAhead().then(() => (through = true));
    await vi.advanceTimersByTimeAsync(60);
    expect(through).toBe(false);
    const { atlas } = createFxTextures();
    await vi.advanceTimersByTimeAsync(60);
    await ahead;
    expect(bakeFx(0)!.atlas).toBe(atlas.image.data);
  });
});
