import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { within } from '../../src/core/patience';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const never = new Promise<string>(() => undefined);

it('waits for what comes in time and passes on why it failed', async () => {
  const soon = new Promise<string>((resolve) => setTimeout(() => resolve('here'), 4900));
  const got = expect(within(5, soon)).resolves.toBe('here');
  await vi.advanceTimersByTimeAsync(6000);
  await got;
  await expect(within(5, Promise.reject(new Error('404')))).rejects.toThrow('404');
  expect(vi.getTimerCount()).toBe(0);
});

it('does not wait for ever', async () => {
  const given = expect(within(5, never)).rejects.toThrow('no answer');
  await vi.advanceTimersByTimeAsync(5000);
  await given;
  expect(vi.getTimerCount()).toBe(0);
});

it('stops soon after nobody waits any more', async () => {
  let left = false;
  const given = expect(within(30, never, () => left)).rejects.toThrow('no answer');
  await vi.advanceTimersByTimeAsync(3000);
  left = true;
  await vi.advanceTimersByTimeAsync(1000);
  await given;
});
