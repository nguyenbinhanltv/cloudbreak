import { describe, expect, it } from 'vitest';
import { SaveData } from '../../src/core/SaveData';
import type { TrackRecord } from '../../src/core/types';

/** The storage of a browser. Texts longer than `room` are refused, and the old one stays, as when it is full. */
const memory = (value: string | null = null) => ({
  room: Infinity,
  getItem: () => value,
  setItem(_: string, text: string) {
    if (text.length > this.room) throw new Error('QuotaExceededError');
    value = text;
  },
});
const run = (vehicleId: string, time: number, more: Partial<TrackRecord> = {}): TrackRecord => ({ time, splits: [time / 2], vehicleId, date: '', ...more });

describe('records of four cars', () => {
  it('every car has its own on every road, and the best of them is the record of the road', () => {
    const save = new SaveData(memory());
    expect(save.submit('haivan', 'timeTrial', run('saola', 80))).toEqual({ previous: null, isRecord: true });
    // Slower than the SAO LA, but the first run in this car.
    expect(save.submit('haivan', 'timeTrial', run('trisao', 82))).toEqual({ previous: null, isRecord: true });
    expect(save.submit('haivan', 'timeTrial', run('trisao', 83)).isRecord).toBe(false);
    expect(save.record('haivan', 'timeTrial', 'saola')?.time).toBe(80);
    expect(save.record('haivan', 'timeTrial', 'trisao')?.time).toBe(82);
    expect(save.record('haivan', 'timeTrial', 'botot')).toBeNull();
    expect(save.record('haivan', 'timeTrial')?.vehicleId).toBe('saola');
    expect(save.submit('haivan', 'timeTrial', run('trisao', 79))).toMatchObject({ previous: { time: 82 }, isRecord: true });
    expect(save.record('haivan', 'timeTrial')?.vehicleId).toBe('trisao');
    expect(save.record('haivan', 'quick')).toBeNull();
    expect(save.record('khaupha', 'timeTrial')).toBeNull();
  });

  it('a car without a record drives against the best of the others', () => {
    const save = new SaveData(memory());
    expect(save.reference('haivan', 'timeTrial', 'botot')).toBeNull();
    save.submit('haivan', 'timeTrial', run('saola', 80, { ghost: 'S' }));
    save.submit('haivan', 'timeTrial', run('baogam', 78, { ghost: 'B' }));
    expect(save.reference('haivan', 'timeTrial', 'botot')?.ghost).toBe('B');
    expect(save.reference('haivan', 'timeTrial', 'saola')?.ghost).toBe('S');
  });

  it('a run that reads the same on the screen is no new record', () => {
    const save = new SaveData(memory());
    save.submit('haivan', 'timeTrial', run('saola', 84.0631));
    expect(save.submit('haivan', 'timeTrial', run('saola', 84.0628)).isRecord).toBe(false);
    expect(save.submit('haivan', 'timeTrial', run('saola', 84.0621)).isRecord).toBe(true);
    save.submit('haivan', 'drift', run('saola', 80, { driftScore: 1862.1 }));
    expect(save.submit('haivan', 'drift', run('saola', 80, { driftScore: 1862.4 })).isRecord).toBe(false);
  });

  it('counts points in the drift challenge', () => {
    const save = new SaveData(memory());
    save.submit('haivan', 'drift', run('saola', 80, { driftScore: 3000 }));
    save.submit('haivan', 'drift', run('baogam', 95, { driftScore: 6000 }));
    expect(save.record('haivan', 'drift')?.vehicleId).toBe('baogam');
    expect(save.record('haivan', 'drift', 'saola')?.driftScore).toBe(3000);
  });

  it('come over from a save of the time with one car, and from another tab', () => {
    const { vehicleId: _, ...nameless } = run('', 91);
    const store = memory(JSON.stringify({
      records: { 'haivan:quick': run('saola', 85), 'haivan:timeTrial': run('botot', 77), 'haivan:drift': run('saola', 90, { driftScore: 5000 }), 'khaupha:quick': nameless },
    }));
    const a = new SaveData(store);
    expect(a.record('haivan', 'quick', 'saola')?.time).toBe(85);
    expect(a.record('haivan', 'timeTrial', 'botot')?.time).toBe(77);
    expect(a.record('haivan', 'timeTrial', 'saola')).toBeNull();
    expect(a.record('haivan', 'drift', 'saola')?.driftScore).toBe(5000);
    expect(a.record('khaupha', 'quick', 'saola')?.time).toBe(91);

    const b = new SaveData(store);
    b.submit('haivan', 'quick', run('trisao', 84));
    b.submit('haivan', 'quick', run('saola', 83));
    a.submit('haivan', 'quick', run('botot', 86));
    const after = new SaveData(store);
    expect(['saola', 'trisao', 'botot', 'baogam'].map((id) => after.record('haivan', 'quick', id)?.time)).toEqual([83, 84, 86, undefined]);
    expect(after.record('haivan', 'quick')?.time).toBe(83);
  });
});

describe('a browser that stores nothing more', () => {
  it('takes nothing away that was done since, and says so', () => {
    const store = memory();
    const save = new SaveData(store);
    let refused = 0;
    save.onRefused = () => refused++;
    save.settings.volume.engine = 0.4;
    save.championship.season = { difficulty: 'normal', started: '2026-01-01', route: ['haivan', 'khaupha', 'vinhhy'], cars: {}, races: [], open: false };
    save.save();
    expect(refused).toBe(0);

    store.room = 10;
    save.settings.volume.engine = 0.9;
    save.championship.season = { ...save.championship.season, difficulty: 'hard' };
    save.paints.saola = 'lagoon';
    for (let i = 1; i < 4; i++) {
      save.save();
      expect(refused).toBe(i);
      expect(save.championship.season!.difficulty).toBe('hard');
    }
    // Room again: everything done meanwhile is written, not what another tab might have had.
    store.room = Infinity;
    save.save();
    expect(refused).toBe(3);
    const after = new SaveData(store);
    expect(after.championship.season!.difficulty).toBe('hard');
    expect(after.settings.volume.engine).toBe(0.9);
    expect(after.paints.saola).toBe('lagoon');
  });

  it('keeps the times when only the ghosts do not fit', () => {
    const store = memory();
    const save = new SaveData(store);
    let refused = 0;
    save.onRefused = () => refused++;
    store.room = 5000;
    save.submit('haivan', 'timeTrial', run('saola', 80, { ghost: 'A'.repeat(20_000) }));
    expect(refused).toBe(0);
    expect(save.record('haivan', 'timeTrial')?.ghost).toHaveLength(20_000);
    expect(new SaveData(store).record('haivan', 'timeTrial')).toMatchObject({ time: 80, splits: [40] });
    store.room = Infinity;
    save.save();
    expect(new SaveData(store).record('haivan', 'timeTrial')?.ghost).toHaveLength(20_000);
  });

  it('has room for a ghost of every car on every road, also in a slow run', () => {
    // Browsers give a page about five million characters.
    const store = memory();
    store.room = 5_000_000;
    const save = new SaveData(store);
    let refused = 0;
    save.onRefused = () => refused++;
    // Two and a half minutes, ten poses a second, 20 bytes each, four characters for three bytes.
    const ghost = 'A'.repeat(150 * 10 * 20 * 4 / 3);
    for (const track of ['haivan', 'khaupha', 'vinhhy', 'oquyho', 'ngoanmuc', 'mapileng']) {
      for (const car of ['saola', 'baogam', 'trisao', 'botot']) {
        save.submit(track, 'quick', run(car, 150));
        save.submit(track, 'timeTrial', run(car, 150, { ghost }));
        save.submit(track, 'drift', run(car, 150, { driftScore: 1000 }));
      }
    }
    expect(refused).toBe(0);
    expect(new SaveData(store).record('mapileng', 'timeTrial', 'botot')?.ghost).toBe(ghost);
    expect(store.getItem()!.length).toBeLessThan(1_100_000);
  });

  it('says so too when it allows no storage at all', () => {
    const save = new SaveData(null);
    let refused = 0;
    save.onRefused = () => refused++;
    save.submit('haivan', 'quick', run('saola', 80));
    expect(refused).toBe(1);
    expect(save.record('haivan', 'quick')?.time).toBe(80);
  });
});

describe('two tabs', () => {
  it('leave each other the paints, the weathers and the last choice', () => {
    const store = memory();
    new SaveData(store).save();
    const [a, b] = [new SaveData(store), new SaveData(store)];
    b.paints.saola = 'lagoon';
    b.weathers.haivan = 'rainy-road';
    Object.assign(b.selection, { trackId: 'khaupha', paintId: 'lagoon' });
    b.save();
    a.paints.botot = 'ember';
    a.save();
    const after = new SaveData(store);
    expect(after.paints).toEqual({ saola: 'lagoon', botot: 'ember' });
    expect(after.weathers).toEqual({ haivan: 'rainy-road' });
    expect(after.selection).toMatchObject({ trackId: 'khaupha', paintId: 'lagoon' });
    // This tab knows them now, but goes on with its own choice of track.
    expect(a.paints.saola).toBe('lagoon');
    expect(a.selection.trackId).toBe('');
    // Whoever changes the same thing last is right.
    a.paints.saola = 'jade';
    a.save();
    b.save();
    expect(new SaveData(store).paints.saola).toBe('jade');
  });
});

describe('what the snow has given back', () => {
  it('stays in the album, and says what is new', () => {
    const store = memory();
    const save = new SaveData(store);
    expect(save.collect(['khen', 'li-xi'])).toEqual(['khen', 'li-xi']);
    expect(save.collect(['khen', 'canh-dao'])).toEqual(['canh-dao']);
    expect(new SaveData(store).finds).toEqual({ khen: 2, 'li-xi': 1, 'canh-dao': 1 });
  });

  it('keeps the best run of a day, for that day only', () => {
    const store = memory();
    const save = new SaveData(store);
    expect(save.bestOf('2027-01-05')).toBeNull();
    expect(save.submitDay('2027-01-05', 4000)).toBeNull();
    expect(save.submitDay('2027-01-05', 3000)).toBe(4000);
    expect(save.submitDay('2027-01-05', 6000)).toBe(4000);
    expect(new SaveData(store).bestOf('2027-01-05')).toBe(6000);
    expect(save.submitDay('2027-01-06', 1000)).toBeNull();
    expect(save.bestOf('2027-01-05')).toBeNull();
  });

  it('counts the days with a run, and a day without takes one away', () => {
    const store = memory();
    const save = new SaveData(store);
    expect(save.logOf('2027-01-05')).toEqual({ day: '2027-01-05', done: [], streak: 0 });
    expect(save.playDay('2027-01-05', []).streak).toBe(1);
    expect(save.playDay('2027-01-05', ['heaps15'])).toEqual({ day: '2027-01-05', done: ['heaps15'], streak: 1 });
    expect(save.playDay('2027-01-05', ['heaps15', 'saola1']).done).toEqual(['heaps15', 'saola1']);
    // The next morning the row of days stands, and the tasks are new.
    expect(save.logOf('2027-01-06')).toEqual({ day: '2027-01-06', done: [], streak: 1 });
    for (const [day, streak] of [['2027-01-06', 2], ['2027-01-07', 3], ['2027-01-08', 4], ['2027-01-10', 4], ['2027-01-14', 2], ['2027-02-20', 1]] as const) expect(save.playDay(day, []).streak, day).toBe(streak);
    // A clock that was put back takes nothing, and gives nothing.
    save.playDay('2027-02-01', ['saola1']);
    expect(new SaveData(store).logOf('2027-02-20')).toEqual({ day: '2027-02-20', done: [], streak: 1 });
    // Two tabs on the same day, an old save, a broken one.
    const other = new SaveData(store);
    save.playDay('2027-02-20', ['heaps15']);
    other.playDay('2027-02-20', ['saola1']);
    expect(new SaveData(store).logOf('2027-02-20').done).toEqual(['heaps15', 'saola1']);
    expect(new SaveData(memory('{"records":{}}')).logOf('2027-02-20').streak).toBe(0);
    expect(new SaveData(memory('{"log":{"day":"x","done":3}}')).logOf('2027-02-20').done).toEqual([]);
  });

  it('keeps the run itself to drive against, and gives it up before anything else', () => {
    const run = { vehicleId: 'saola', ghost: 'G'.repeat(3000), marks: [0, 100, 250] };
    const store = memory();
    const save = new SaveData(store);
    save.submitDay('2027-01-05', 6000, run);
    save.submitDay('2027-01-05', 5000, { ...run, marks: [1] });
    expect(new SaveData(store).runOf('2027-01-05')).toEqual(run);
    expect(save.runOf('2027-01-06')).toBeNull();
    // Saves from before there was one, and broken ones.
    expect(new SaveData(memory('{"today":{"day":"2027-01-05","points":7000}}')).bestOf('2027-01-05')).toBe(7000);
    const odd = new SaveData(memory('{"today":{"day":"2027-01-05","points":7000,"run":{"ghost":"G","vehicleId":"saola","marks":["x"]}}}'));
    expect([odd.bestOf('2027-01-05'), odd.runOf('2027-01-05')]).toEqual([7000, null]);
    // A full storage: the points stay.
    let room = 2500;
    const small = memory();
    const tight = new SaveData({ getItem: () => small.getItem(), setItem: (key, value) => { if (value.length > room) throw new Error('full'); small.setItem(key, value); } });
    tight.submitDay('2027-01-05', 6000, run);
    expect(new SaveData(small).bestOf('2027-01-05')).toBe(6000);
    expect(new SaveData(small).runOf('2027-01-05')).toBeNull();
    room = 1e6;
    tight.save();
    expect(new SaveData(small).runOf('2027-01-05')).toEqual(run);
  });

  it('keeps every hat once, and the one on the roof', () => {
    const store = memory();
    const save = new SaveData(store);
    save.wear('cone');
    expect(save.hat).toBeNull();
    save.keepHat('cone');
    // Nothing is stored in the middle of a run.
    expect(new SaveData(store).hats).toEqual([]);
    save.store();
    save.keepHat('beanie');
    save.keepHat('cone');
    save.wear('cone');
    expect([new SaveData(store).hats, new SaveData(store).hat]).toEqual([['cone', 'beanie'], 'cone']);
    // Two tabs: both hats stay, and the last choice counts.
    const other = new SaveData(store);
    other.keepHat('pot');
    other.wear('pot');
    save.keepHat('party');
    save.save();
    expect([save.hats, save.hat]).toEqual([['cone', 'beanie', 'party', 'pot'], 'pot']);
    save.wear(null);
    other.save();
    expect([new SaveData(store).hats.length, new SaveData(store).hat]).toEqual([4, null]);
    // Saves from before there were hats, and broken ones.
    expect([new SaveData(memory('{"finds":{"khen":1}}')).hats, new SaveData(memory('{"finds":{"khen":1}}')).hat]).toEqual([[], null]);
    const odd = new SaveData(memory('{"hats":["cone","crown",3,"cone"],"hat":"party"}'));
    expect([odd.hats, odd.hat]).toEqual([['cone'], null]);
  });

  it('keeps one scale of the dragon a day, seven at most, and whether its cloud follows the car', () => {
    const store = memory();
    const save = new SaveData(store);
    expect([save.scales, save.wake]).toEqual([[], true]);
    expect(save.keepScale('2027-01-03')).toBe(true);
    expect(save.keepScale('2027-01-03')).toBe(false);
    save.store();
    expect(new SaveData(store).scales).toEqual(['2027-01-03']);
    // Two tabs, each with a day of its own.
    const other = new SaveData(store);
    other.keepScale('2027-01-04');
    other.store();
    save.keepScale('2027-01-05');
    save.trail(false);
    expect([[...save.scales].sort(), save.wake]).toEqual([['2027-01-03', '2027-01-04', '2027-01-05'], false]);
    expect([new SaveData(store).scales.length, new SaveData(store).wake]).toEqual([3, false]);
    for (let day = 10; day < 20; day++) save.keepScale(`2027-01-${day}`);
    save.store();
    expect(new SaveData(store).scales).toHaveLength(7);
    expect(save.keepScale('2027-02-01')).toBe(false);
    // Saves from before there were scales, and broken ones.
    const old = new SaveData(memory('{"hats":["cone"],"hat":"cone"}'));
    expect([old.scales, old.wake, old.hat]).toEqual([[], true, 'cone']);
    const odd = new SaveData(memory('{"scales":["2027-01-03",5,"never","2027-01-03"],"wake":"yes"}'));
    expect([odd.scales, odd.wake]).toEqual([['2027-01-03'], true]);
  });

  it('is not lost to a second tab, an old save or a broken one', () => {
    const store = memory();
    const one = new SaveData(store);
    const two = new SaveData(store);
    one.collect(['khen']);
    one.submitDay('2027-01-05', 6000);
    two.collect(['li-xi']);
    two.submitDay('2027-01-05', 5000);
    const after = new SaveData(store);
    expect(after.finds).toEqual({ khen: 1, 'li-xi': 1 });
    expect(after.bestOf('2027-01-05')).toBe(6000);
    expect(new SaveData(memory('{"records":{}}')).finds).toEqual({});
    const broken = new SaveData(memory('{"finds":{"khen":"x","li-xi":-2,"canh-dao":3},"today":{"day":5}}'));
    expect(broken.finds).toEqual({ 'canh-dao': 3 });
    expect(broken.bestOf('5')).toBeNull();
  });
});
