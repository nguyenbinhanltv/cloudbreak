import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import type { GameEventMap } from '../../src/core/types';
import { ALBUM, SAOLA_PAGE } from '../../src/racing/finds';
import {
  GIFT_LASTS, GIFT_PLACES, GIFT_POINTS, GIFT_THANKS, giftsFor, hearOf, joinGiftLogs, layGifts, MOST_GIFTS, newsOf, readGift, readGiftLog, shortName, withDug, type Gift,
} from '../../src/racing/gifts';
import { dayOf, drawOfDay, layOut, SLIDE_HALF, SnowHunt } from '../../src/racing/SnowHunt';
import { kindOfDay, SNOW_KINDS } from '../../src/racing/snowKinds';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { DT, Recorder } from '../../tools/sim-kit';

const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);
const DAY = '2027-01-05';
const at = (day: string, hour = 12): number => Date.parse(day) + hour * 36e5;
const gift = (id: string, more: Partial<Gift> = {}): Gift => ({ id, thing: 'khen', place: 0, by: 'kestrel', author: `a-${id}`, at: at(DAY), dug: 0, ...more });

/** A run on which the car is moved along the road, through every gift or past all of them. `line`: those it steers by, also where they are not there. */
function run(gifts: readonly Gift[], { through = true, draw = 7, line = gifts }: { through?: boolean; draw?: number; line?: readonly Gift[] } = {}) {
  const events = new Recorder();
  const car = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events, wetnessAt: () => 0 });
  car.reset(0, 0, 0);
  const hunt = new SnowHunt(path, events, car, draw, () => 30, () => 0.4);
  hunt.plant(gifts);
  const marks = layGifts(path, line, layOut(path, draw));
  let time = 0;
  for (let s = 0; s < 3950; s += 35 * DT) {
    time += DT;
    const near = marks.find(({ pile }) => Math.abs(pile.s - s) < 12);
    car.reset(s, near ? (through ? near.pile.d : near.pile.d > 0 ? near.pile.d - 3.4 : near.pile.d + 3.4) : 0, 35);
    hunt.update(DT, time);
  }
  return { hunt, events, time };
}
const told = (events: Recorder): GameEventMap['snow:gift'][] => events.of('snow:gift').map(({ data }) => data);

describe('which gifts lie in the snow', () => {
  const some = (all: readonly Gift[], dug: readonly string[] = [], random = (): number => 0.5): string[] => giftsFor(all, DAY, dug, random).map(({ id }) => id);

  it('are those of the last three days', () => {
    const all = [0, 1, 2, 3, 9].map((n) => gift(`d${n}`, { at: at(DAY) - n * 864e5 }));
    expect(some(all).sort()).toEqual(['d0', 'd1', 'd2']);
    expect(GIFT_LASTS).toBe(3);
  });

  it('are still there when the clock of the player is a little behind', () => {
    expect(some([gift('soon', { at: at('2027-01-06', 0.1) })])).toEqual(['soon']);
    expect(some([gift('later', { at: at('2027-01-08') })])).toEqual([]);
  });

  it('are none that the player has dug out before', () => {
    expect(some([gift('a'), gift('b')], ['a'])).toEqual(['b']);
  });

  it('are three at most, and those first that nobody has found', () => {
    const all = [gift('often', { dug: 40 }), gift('a'), gift('b', { dug: 1 }), gift('some', { dug: 9 }), gift('c')];
    for (const random of [() => 0, () => 0.999, Math.random]) expect(some(all, [], random).sort()).toEqual(['a', 'b', 'c']);
    expect(MOST_GIFTS).toBe(3);
  });

  it('come from as many people as possible', () => {
    const all = [gift('a1', { author: 'a' }), gift('a2', { author: 'a' }), gift('a3', { author: 'a' }), gift('b', { dug: 5 })];
    expect(some(all)).toHaveLength(3);
    expect(some(all)).toContain('b');
  });

  it('are none where nobody has buried one: nobody is made up', () => {
    expect(some([])).toEqual([]);
    const { hunt, events, time } = run([]);
    expect(hunt.gifts).toEqual([]);
    expect(told(events)).toEqual([]);
    expect(hunt.results(time)).toMatchObject({ gifts: [], giftBonus: 0 });
  });
});

describe('what comes from others', () => {
  const raw = { id: 'x', data: { thing: 'khen', place: 2 }, by: 'kestrel', author: 'p', at: at(DAY), dug: 3 };

  it('is taken as it is when it makes sense', () => {
    expect(readGift(raw)).toEqual({ id: 'x', thing: 'khen', place: 2, by: 'kestrel', author: 'p', at: at(DAY), dug: 3 });
    expect(readGift({ id: 'x', data: raw.data, at: 5 })).toMatchObject({ by: '', author: '', dug: 0 });
  });

  it('is left out when it does not', () => {
    for (const data of [null, 'text', {}, { thing: 'gold bar', place: 0 }, { thing: SAOLA_PAGE, place: 0 }, { thing: 'khen', place: 3 }, { thing: 'khen', place: -1 }, { thing: 'khen', place: 'length' }, { thing: 'khen' }, { thing: '__proto__', place: 0 }]) {
      expect(readGift({ ...raw, data }), JSON.stringify(data)).toBeNull();
    }
    expect(readGift({ ...raw, id: '' })).toBeNull();
    expect(readGift({ ...raw, at: 'today' })).toBeNull();
    expect(readGift({ ...raw, dug: -4 })!.dug).toBe(0);
  });

  it('has a name that stays in its line', () => {
    expect(readGift({ ...raw, by: ' \u202eevil\n\u200bname ' })!.by).toBe('evilname');
    expect(shortName('kestrel')).toBe('kestrel');
    expect([...shortName('averyveryverylongname')]).toHaveLength(16);
  });

  it('can be everything but the saola', () => {
    for (const id of ALBUM) expect(!!readGift({ ...raw, data: { thing: id, place: 0 } }), id).toBe(id !== SAOLA_PAGE);
  });
});

describe('where they lie', () => {
  const days = Array.from({ length: 40 }, (_, i) => dayOf(new Date(at(DAY) + i * 864e5)));

  it('is in their stretch, on the road, and clear of everything else', () => {
    let missing = 0;
    for (const day of days) {
      const snow = layOut(path, drawOfDay(day), kindOfDay(day));
      for (const place of [0, 1, 2]) {
        const gifts = [0, 1, 2].map((n) => gift(`${day}-${n}`, { place }));
        const heaps = layGifts(path, gifts, snow);
        missing += gifts.length - heaps.length;
        for (const { pile, gift: { place: p } } of heaps) {
          expect(pile.s).toBeGreaterThanOrEqual(GIFT_PLACES[p].from);
          expect(pile.s).toBeLessThanOrEqual(GIFT_PLACES[p].to);
          expect(Math.abs(pile.d)).toBeLessThan(path.lookup(pile.d < 0 ? path.halfLeft : path.halfRight, pile.s) - 0.9);
          // No other heap so near that the car has to take both.
          for (const other of snow.piles) expect(Math.abs(other.s - pile.s) > 3 || Math.abs(other.d - pile.d) > 1.6, `${day} ${pile.s}`).toBe(true);
          for (const slide of snow.slides) expect(Math.abs(slide.s - pile.s)).toBeGreaterThan(SLIDE_HALF + 2);
          for (const trail of snow.trails) expect(pile.s > trail.to || pile.s < trail.from).toBe(true);
        }
      }
    }
    // Three in one short stretch of a crowded day may be one too many.
    expect(missing / (days.length * 9)).toBeLessThan(0.12);
  });

  it('has room for one in every stretch on every kind of snow', () => {
    for (const kind of SNOW_KINDS) {
      for (let draw = 0; draw < 12; draw++) {
        const gifts = [0, 1, 2].map((place) => gift(`${kind}-${draw}-${place}`, { place }));
        expect(layGifts(path, gifts, layOut(path, draw * 977, kind)), `${kind} ${draw}`).toHaveLength(3);
      }
    }
  });

  it('is the same for everybody, and leaves the snow of the day as it is', () => {
    const snow = layOut(path, drawOfDay(DAY));
    const gifts = [gift('a'), gift('b', { place: 1 })];
    expect(layGifts(path, gifts, snow)).toEqual(layGifts(path, gifts, snow));
    expect(snow).toEqual(layOut(path, drawOfDay(DAY)));
  });
});

describe('a run with gifts', () => {
  const three = [gift('a', { place: 0 }), gift('b', { place: 1, by: '', thing: 'pao' }), gift('c', { place: 2 })];

  it('tells whose each is, and brings it', () => {
    const { hunt, events, time } = run(three);
    expect(told(events).map(({ phase, id }) => `${phase} ${id}`)).toEqual(['near a', 'dug a', 'near b', 'dug b', 'near c', 'dug c']);
    const results = hunt.results(time);
    expect(results.gifts.map(({ thing, by }) => [thing, by])).toEqual([['khen', 'kestrel'], ['pao', ''], ['khen', 'kestrel']]);
    expect(results.giftBonus).toBe(3 * GIFT_POINTS);
  });

  it('can pass all of them', () => {
    const { hunt, events, time } = run(three, { through: false });
    expect(told(events).map(({ phase }) => phase)).toEqual(['near', 'near', 'near']);
    expect(hunt.results(time)).toMatchObject({ gifts: [], giftBonus: 0 });
  });

  it('counts them only at the finish, apart from everything that the list and the tasks are about', () => {
    const plain = run([], { line: three });
    const { hunt, time } = run(three);
    hunt.thanks = 2 * GIFT_THANKS;
    expect(hunt.snapshot.points).toBe(plain.hunt.snapshot.points);
    expect(hunt.marks).toEqual(plain.hunt.marks);
    // On the road and in the pause nothing is added that the display does not show.
    expect(hunt.results(Infinity).points).toBe(hunt.snapshot.points);
    const [a, b] = [hunt.results(time), plain.hunt.results(time)];
    expect(a.points - a.giftBonus).toBe(b.points);
    expect([a.opened, a.heaps, a.finds]).toEqual([b.opened, b.heaps, b.finds]);
    expect(a.giftBonus).toBe(3 * GIFT_POINTS + 2 * GIFT_THANKS);
  });
});

describe('what the save remembers of them', () => {
  const none = readGiftLog(undefined);
  const next = '2027-01-06';

  it('is empty in a save from before, and makes sense in a broken one', () => {
    expect(none).toEqual({ buried: null, told: {}, news: null, dug: [] });
    expect(readGiftLog({ buried: 'yesterday', told: { a: 2, b: 'x', c: -1 }, news: { day: DAY, of: { a: 1.5, b: 2 } }, dug: ['a', 4, null] }))
      .toEqual({ buried: null, told: { a: 2 }, news: { day: DAY, of: { b: 2 } }, dug: ['a'] });
    expect(readGiftLog({ news: 'none', dug: 'a' })).toEqual(none);
  });

  it('tells what is new once, on the day on which it was heard', () => {
    const own = gift('mine', { dug: 3 });
    const heard = hearOf({ ...none, buried: DAY }, [own], next);
    expect(newsOf(heard, next)).toEqual({ times: 3, one: true, points: 3 * GIFT_THANKS });
    expect(newsOf(heard, '2027-01-07')).toBeNull();
    // The same answer again is no news.
    expect(hearOf(heard, [own], next)).toEqual(heard);
    expect(newsOf(hearOf(heard, [own], '2027-01-07'), '2027-01-07')).toBeNull();
    // More on the same day are added.
    expect(newsOf(hearOf(heard, [{ ...own, dug: 5 }], next), next)).toMatchObject({ times: 5, one: true });
    // And two gifts may have been found by the same people.
    expect(newsOf(hearOf(heard, [own, gift('older', { dug: 1 })], next), next)).toMatchObject({ times: 4, one: false });
  });

  it('thanks with a few points, however many it were', () => {
    expect(newsOf(hearOf(none, [gift('mine', { dug: 400 })], next), next)!.points).toBe(250);
  });

  it('says nothing when nobody came', () => {
    expect(newsOf(hearOf(none, [gift('mine')], next), next)).toBeNull();
    expect(newsOf(none, next)).toBeNull();
  });

  it('knows of one that was buried on another device', () => {
    expect(hearOf(none, [gift('mine')], DAY).buried).toBe(DAY);
    expect(hearOf({ ...none, buried: next }, [gift('mine')], next).buried).toBe(next);
  });

  it('joins what two tabs know', () => {
    const a = { ...withDug(none, 'x'), buried: DAY, told: { m: 2 }, news: { day: next, of: { m: 2 } } };
    const b = { ...withDug(none, 'y'), told: { m: 1, n: 4 }, news: { day: DAY, of: { m: 1 } } };
    const both = { buried: DAY, told: { m: 2, n: 4 }, news: { day: next, of: { m: 2 } } };
    expect(joinGiftLogs(a, b)).toMatchObject(both);
    expect(joinGiftLogs(b, a)).toMatchObject(both);
    expect(joinGiftLogs(a, b).dug.sort()).toEqual(['x', 'y']);
    expect(joinGiftLogs(a, a)).toEqual(a);
  });

  it('forgets what is long gone', () => {
    let log = none;
    for (let i = 0; i < 90; i++) log = withDug(log, `g${i}`);
    expect(log.dug).toHaveLength(60);
    expect(log.dug.at(-1)).toBe('g89');
  });
});
