import { describe, expect, it, vi } from 'vitest';
import { GiftPost } from '../../src/core/GiftPost';
import { SaveData } from '../../src/core/SaveData';
import type { Gifts } from '../../src/host/Host';
import type { Gift } from '../../src/racing/gifts';

const DAY = '2027-01-05';
const NOW = Date.parse(DAY) + 9 * 36e5;
const MINUTE = 60_000;
const gift = (id: string, dug = 0): Gift => ({ id, thing: 'khen', place: 0, by: 'kestrel', author: id, at: NOW - MINUTE, dug });

function memory(): Pick<Storage, 'getItem' | 'setItem'> {
  const held = new Map<string, string>();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => void held.set(key, value) };
}
function setUp(place: Partial<Gifts> = {}, storage = memory()) {
  const calls = { asks: () => false, bury: vi.fn(async () => true), others: vi.fn(async (): Promise<Gift[] | null> => [gift('a'), gift('b')]), own: vi.fn(async (): Promise<Gift[] | null> => []), dig: vi.fn(), ...place };
  const save = new SaveData(storage);
  const post = new GiftPost(calls, save);
  const news = vi.fn();
  post.onNews = news;
  return { calls, save, post, news, storage };
}

describe('the post for gifts', () => {
  it('has nothing in the snow before the place has answered, and after it did not', async () => {
    const { post } = setUp({ others: async () => null, own: async () => null });
    expect(post.lying(DAY)).toEqual([]);
    await post.look(NOW);
    expect(post.lying(DAY)).toEqual([]);
    expect(post.news(new Date(NOW))).toBeNull();
  });

  it('keeps what it had when the network goes away', async () => {
    const answers: (Gift[] | null)[] = [[gift('a')], null];
    const { post } = setUp({ others: async () => answers.shift()! });
    await post.look(NOW);
    await post.look(NOW + 10 * MINUTE);
    expect(post.lying(DAY).map(({ id }) => id)).toEqual(['a']);
  });

  it('asks again after a while, sooner when there was no answer', async () => {
    const answers: (Gift[] | null)[] = [[], [], null, []];
    const { post, calls } = setUp({ others: vi.fn(async () => answers.shift()!) });
    await post.look(NOW);
    await post.look(NOW + MINUTE);
    expect(calls.others).toHaveBeenCalledTimes(1);
    await post.look(NOW + 5 * MINUTE);
    expect(calls.others).toHaveBeenCalledTimes(2);
    // No answer this time.
    await post.look(NOW + 10 * MINUTE);
    await post.look(NOW + 11 * MINUTE);
    expect(calls.others).toHaveBeenCalledTimes(4);
  });

  it('counts each gift once and never shows it again, also on the next visit', async () => {
    const { post, calls, save, storage } = setUp();
    await post.look(NOW);
    post.dig('a');
    expect(calls.dig).toHaveBeenCalledWith('a');
    expect(post.lying(DAY).map(({ id }) => id)).toEqual(['b']);
    save.store();
    const later = setUp({}, storage);
    await later.post.look(NOW);
    expect(later.post.lying(DAY).map(({ id }) => id)).toEqual(['b']);
  });

  it('takes one a day, and not one that was refused', async () => {
    const refused = setUp({ bury: async () => false });
    expect(await refused.post.bury('khen', 1, new Date(NOW))).toBe(false);
    expect(refused.post.open(new Date(NOW))).toBe(true);
    const { post, calls, storage } = setUp();
    expect(post.open(new Date(NOW))).toBe(true);
    expect(await post.bury('khen', 1, new Date(NOW))).toBe(true);
    expect(calls.bury).toHaveBeenCalledWith('khen', 1);
    expect(post.open(new Date(NOW))).toBe(false);
    expect(post.open(new Date(NOW + 864e5))).toBe(true);
    expect(setUp({}, storage).post.open(new Date(NOW))).toBe(false);
  });

  it('tells once how often the own ones were found', async () => {
    const { post, calls, news, storage } = setUp({ own: vi.fn(async () => [gift('mine', 3)]) });
    await post.look(NOW);
    expect(news).toHaveBeenCalledTimes(1);
    expect(post.news(new Date(NOW))).toEqual({ times: 3, one: true, points: 150 });
    await post.look(NOW + 5 * MINUTE);
    expect(calls.own).toHaveBeenCalledTimes(2);
    expect(news).toHaveBeenCalledTimes(1);
    // The page is opened again, and then on the day after.
    const again = setUp({ own: async () => [gift('mine', 3)] }, storage);
    expect(again.post.news(new Date(NOW))!.times).toBe(3);
    await again.post.look(NOW + 864e5);
    expect(again.post.news(new Date(NOW + 864e5))).toBeNull();
  });
});
