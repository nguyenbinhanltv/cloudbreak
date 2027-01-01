import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { en } from '../../src/i18n/en';
import { vi } from '../../src/i18n/vi';
import { ALBUM, DAY_FINDS, daysUntil, findOfDay, FINDS } from '../../src/racing/finds';
import { readDuel, writeDuel } from '../../src/racing/duel';
import { HATS, hatOfDay } from '../../src/racing/hats';
import { BIRD, flightOf } from '../../src/racing/pheasant';
import { SNOW_KINDS, type SnowKind } from '../../src/racing/snowKinds';
import { AVALANCHE, DIG, dayOf, drawOfDay, HUNT_MEDALS, layOut, MEDALS, medalsFor, MOST, NARROW, OMEN, POINTS, SAOLA, SECOND, SLIDE_HALF, slideEdge, slideReach, SLIDE_TIME, SNOWMAN, SnowHunt, TRAILS_NEEDED } from '../../src/racing/SnowHunt';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { DT, NEUTRAL, Recorder } from '../../tools/sim-kit';

const def = TRACKS.find((t) => t.id === 'oquyho')!;
const path = new RoadPath(def);

/** A run in which the car is simply moved along the road. */
function run(seed = 7, start = 0, kind: SnowKind = 'first') {
  const events = new Recorder();
  const car = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events, wetnessAt: () => 0 });
  car.reset(start, 0, 0);
  const hunt = new SnowHunt(path, events, car, seed, () => 30, () => 0.4, kind);
  let time = 0;
  /** Drives on at `speed` to `to`; `lane` says where on the road. */
  const drive = (to: number, lane: (s: number) => number, speed = 35): void => {
    for (let s = car.physics.s; s < to; s += speed * DT) {
      time += DT;
      car.reset(s, lane(s), speed);
      hunt.update(DT, time);
    }
  };
  /** Stands still for `seconds`. */
  const wait = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) {
      time += DT;
      car.step(DT, NEUTRAL);
      hunt.update(DT, time);
    }
  };
  return { hunt, car, events, drive, wait, time: () => time };
}

/** As far from every heap as the road allows. */
const around = (hunt: SnowHunt) => (s: number): number => {
  const near = hunt.piles.filter((p) => Math.abs(p.s - s) < 14).map((p) => p.d);
  let best = 0;
  let room = -1;
  for (let d = -4.4; d <= 4.4; d += 0.4) {
    const free = Math.min(9, ...near.map((n) => Math.abs(n - d)));
    if (free > room + 0.01) [best, room] = [d, free];
  }
  return best;
};

describe('the snow of a run', () => {
  it('is the same for the same number and another one for another', () => {
    expect(layOut(path, 5)).toEqual(layOut(path, 5));
    expect(layOut(path, 5).piles).not.toEqual(layOut(path, 6).piles);
  });

  it('fits into what the list of the day of RUN takes', () => {
    const { maxScore } = JSON.parse(readFileSync('run/rundot/leaderboard.config.json', 'utf8'));
    let best = 0;
    for (let day = 0; day < 60; day++) {
      const { piles, trails, slides } = layOut(path, drawOfDay(dayOf(new Date(Date.UTC(2027, 0, 1 + day)))));
      const heaps = piles.reduce((sum, { kind }) => sum + (kind in POINTS ? POINTS[kind as 'gift' | 'boost' | 'gold'] : 0), 0);
      // Everything on the road at the highest multiplier, at a speed no car reaches.
      best = Math.max(best, MOST * (heaps + trails.length * POINTS.trail + slides.length * POINTS.dodge + POINTS.escape + POINTS.close) + 16 * POINTS.feather + POINTS.bird + POINTS.gate + POINTS.scale + POINTS.saola + 6000);
    }
    expect(maxScore).toBeGreaterThan(best);
    expect(maxScore).toBeLessThan(best * 1.6);
  });

  it('changes at midnight UTC, for everybody at once', () => {
    expect(dayOf(new Date('2027-01-05T23:59:59Z'))).toBe('2027-01-05');
    expect(dayOf(new Date('2027-01-06T06:59:59+07:00'))).toBe('2027-01-05');
    expect(dayOf(new Date('2027-01-06T07:00:00+07:00'))).toBe('2027-01-06');
    const month = Array.from({ length: 31 }, (_, i) => drawOfDay(`2027-01-${String(i + 1).padStart(2, '0')}`));
    expect(new Set(month).size).toBe(31);
    expect(drawOfDay('2027-01-05')).toBe(drawOfDay('2027-01-05'));
  });

  it('is fair on every day: on the road, with a way past every stone and something good in every row', () => {
    for (let day = 0; day < 60; day++) {
      const { piles, trails, slides } = layOut(path, drawOfDay(`d${day}`));
      expect(piles.length).toBeGreaterThan(60);
      const good = piles.filter((p) => p.kind !== 'rock' && p.kind !== 'ice');
      expect(good.length).toBeGreaterThan(piles.length * 0.6);
      expect(piles.filter((p) => p.kind === 'gold').length).toBeLessThan(12);
      for (const p of piles) {
        expect(p.d).toBeGreaterThan(-path.lookup(path.halfLeft, p.s) + 0.4);
        expect(p.d).toBeLessThan(path.lookup(path.halfRight, p.s) - 0.4);
        // The avalanche is enough to think about.
        expect(p.s < AVALANCHE.wakes || p.s > AVALANCHE.ends).toBe(true);
        // Never two stones side by side.
        if (p.kind === 'rock') expect(piles.filter((q) => q !== p && q.kind === 'rock' && Math.abs(q.s - p.s) < 12)).toHaveLength(0);
        // A stone always shows.
        if (p.kind === 'rock') expect(p.plain).toBe(false);
      }
      expect(trails.length).toBeGreaterThan(TRAILS_NEEDED);
      for (const t of trails) for (const p of piles) expect(p.s < t.from - 4 || p.s > t.to + 4).toBe(true);
      for (const slide of slides) {
        expect(slide.early ? AVALANCHE.wakes - slide.s : slide.s - SLIDE_HALF - AVALANCHE.wakes).toBeGreaterThan(0);
        // Nothing lies below a slide, and no trail leads through it.
        for (const p of piles) expect(Math.abs(p.s - slide.s)).toBeGreaterThan(SLIDE_HALF + 1);
        for (const t of trails) if (slide.early) expect(slide.s + SLIDE_HALF < t.from || slide.s - SLIDE_HALF > t.to).toBe(true);
        // Room for the car on the left of a slide that has come to rest.
        const edge = slideEdge(path, { ...slide, age: SLIDE_TIME });
        expect(edge + path.lookup(path.halfLeft, slide.s)).toBeGreaterThan(slide.early ? 5 : 2.6);
      }
    }
  });
});

describe('the rules', () => {
  it('pay for presents, and more for several good things in a row', () => {
    const { hunt, events, drive } = run();
    // One in each row: two at once are for another lane.
    const goods = hunt.piles.filter((p, i, all) => p.kind === 'gift' && !all.slice(0, i).some((q) => q.kind === 'gift' && p.s - q.s < 28)).slice(0, 5);
    const clear = around(hunt);
    drive(goods[4].s + 6, (s) => goods.find((g) => Math.abs(g.s - s) < 14)?.d ?? clear(s));
    const opened = events.of('snow:pile').map((e) => e.data);
    expect(opened.filter((e) => e.kind === 'gift').length).toBeGreaterThanOrEqual(5);
    expect(opened[0]).toMatchObject({ points: POINTS.gift, multiplier: 1 });
    const earned = [...events.of('snow:pile'), ...events.of('snow:trail'), ...events.of('snow:slide')];
    expect(hunt.snapshot.points).toBe(earned.reduce((n, e) => n + e.data.points, 0));
    if (!opened.some((e) => e.kind === 'rock' || e.kind === 'ice')) expect(hunt.snapshot.multiplier).toBeGreaterThan(1);
    expect(hunt.finds.length).toBeGreaterThanOrEqual(5);
  });

  it('a stone, ice and a hard wall cost one step of the multiplier, not all of them', () => {
    for (const kind of ['rock', 'ice'] as const) {
      const { hunt, car, drive } = run();
      hunt.snapshot.chain = 9;
      hunt.snapshot.multiplier = 3;
      const pile = hunt.piles.find((p) => p.kind === kind)!;
      const clear = around(hunt);
      drive(pile.s - 14, clear);
      hunt.snapshot.chain = 9;
      hunt.snapshot.multiplier = 3;
      const { points } = hunt.snapshot;
      drive(pile.s + 1, () => pile.d);
      expect(pile.burst).toBeGreaterThan(0);
      expect(hunt.snapshot).toMatchObject({ chain: 4, multiplier: 2, points });
      if (kind === 'ice') expect(car.physics.slick).toBeGreaterThan(0.3);
    }
    const { hunt } = run();
    hunt.snapshot.multiplier = 3;
    hunt.bumped(2);
    expect(hunt.snapshot.multiplier).toBe(3);
    hunt.bumped(9);
    expect(hunt.snapshot).toMatchObject({ chain: 4, multiplier: 2 });
    hunt.bumped(9);
    hunt.bumped(9);
    expect(hunt.snapshot).toMatchObject({ chain: 0, multiplier: 1 });
  });

  it('a long row does not make up for a mistake at the top', () => {
    const { hunt, drive } = run();
    hunt.snapshot.chain = 16;
    hunt.snapshot.multiplier = MOST;
    const good = hunt.piles.find((p) => p.kind === 'gift')!;
    drive(good.s + 1, () => good.d);
    expect(good.burst).toBeGreaterThan(0);
    expect(hunt.snapshot).toMatchObject({ chain: 16, multiplier: MOST });
    hunt.bumped(9);
    expect(hunt.snapshot).toMatchObject({ chain: 12, multiplier: MOST - 1 });
  });

  it('show the saola to those who followed the prints, once, and to nobody else', () => {
    const follow = run();
    const clear = around(follow.hunt);
    follow.drive(4150, (s) => {
      const t = follow.hunt.trails.find((q) => s >= q.from - 3 && s <= q.to + 2);
      return t ? t.prints.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a)).d : clear(s);
    });
    expect(follow.hunt.snapshot.trails).toBe(follow.hunt.trails.length);
    const met = follow.events.of('snow:saola').filter((e) => e.data.phase === 'met');
    expect(met).toHaveLength(1);
    expect(met[0].data.points).toBe(POINTS.saola);
    expect(follow.hunt.results(100)).toMatchObject({ saola: true, trails: follow.hunt.trails.length });

    const past = run();
    past.drive(4150, (s) => {
      const t = past.hunt.trails.find((q) => s >= q.from - 3 && s <= q.to + 2);
      return t ? (t.prints[0].d > 0 ? -4.6 : 4.6) : clear(s);
    });
    expect(past.hunt.snapshot.trails).toBeLessThan(TRAILS_NEEDED);
    expect(past.hunt.results(100).saola).toBe(false);
    // It showed itself from afar all the same: a reason to come back.
    expect(past.events.of('snow:saola').map((e) => e.data.phase)).toEqual(['glimpse']);
  });

  it('has a pheasant that flies over good heaps, along the prints and never into a stone', () => {
    let rows = 0;
    let led = 0;
    let calm = 0;
    for (let seed = 0; seed < 80; seed++) {
      for (const kind of SNOW_KINDS) {
        const { piles, trails } = layOut(path, seed * 7919, kind);
        const flight = flightOf(piles, trails);
        expect(flight.feathers.length).toBeGreaterThanOrEqual(8);
        expect(flight.feathers.length).toBeLessThanOrEqual(16);
        const inside = piles.filter((p) => p.s > BIRD.from + 6 && p.s < BIRD.to);
        for (const p of inside.filter(({ kind }) => kind === 'rock')) expect(Math.abs(flight.at(p.s) - p.d), `stone at ${p.s}, seed ${seed} ${kind}`).toBeGreaterThan(1.7);
        for (const p of inside.filter(({ kind }) => kind === 'gift' || kind === 'gold' || kind === 'boost')) if (Math.abs(flight.at(p.s) - p.d) < 0.6) led++;
        rows += new Set(inside.map((p) => Math.round(p.s / 40))).size;
        // Whoever flies along has followed the prints as well.
        for (const t of trails) if (t.from > BIRD.from && t.to < BIRD.to) expect(t.prints.filter((p) => Math.abs(flight.at(p.s) - p.d) < 1.7).length / t.prints.length).toBeGreaterThan(0.6);
        // On most days a car can follow every one of its turns, and there is no leap on any.
        let steep = 0;
        for (let s = BIRD.from; s < BIRD.to; s += 2) steep = Math.max(steep, Math.abs(flight.at(s + 2) - flight.at(s)) / 2);
        expect(steep).toBeLessThan(0.75);
        if (steep < 0.36) calm++;
      }
    }
    expect(led / rows).toBeGreaterThan(0.6);
    expect(calm / (80 * SNOW_KINDS.length)).toBeGreaterThan(0.75);
  });

  it('gives feathers to those who fly along, without touching the multiplier, and nothing to those who do not', () => {
    const along = run(7, 1700);
    along.drive(BIRD.to + 5, (s) => along.hunt.flight.at(Math.max(BIRD.from, s + 1.6)));
    const told = along.events.of('snow:bird').map((e) => e.data);
    const { length } = along.hunt.flight.feathers;
    expect(told.map((e) => e.phase)).toEqual(['rises', ...Array(length).fill('feather'), 'followed']);
    expect(told.every((e) => e.phase === 'rises' || e.points === (e.phase === 'feather' ? POINTS.feather : POINTS.bird))).toBe(true);
    // Whatever went into the chain came from the heaps and the prints.
    const good = [...along.events.of('snow:pile'), ...along.events.of('snow:trail'), ...along.events.of('snow:man')].reduce((sum, e) => sum + e.data.points, 0);
    expect(along.hunt.snapshot.points).toBe(good + length * POINTS.feather + POINTS.bird + POINTS.gate);

    const aside = run(7, 1700);
    aside.drive(BIRD.to + 5, (s) => (aside.hunt.flight.at(s + 1.6) > 0 ? -4.6 : 4.6));
    expect(aside.events.of('snow:bird').map((e) => e.data.phase).filter((p) => p !== 'feather')).toEqual(['rises', 'left']);
    expect(aside.events.of('snow:bird').at(-1)!.data.points).toBe(0);
    // Whoever is put on the road behind it never hears of it.
    const late = run(7, BIRD.to + 40);
    late.drive(BIRD.to + 80, () => 0);
    expect(late.events.of('snow:bird').filter((e) => e.data.phase !== 'rises' && e.data.phase !== 'left')).toHaveLength(0);
  });

  it('let a fair driver escape from the avalanche, and bury whoever stands still, who then can go on', () => {
    const fast = run(7, 2400);
    fast.drive(3436, () => -4.2, 36);
    expect(fast.hunt.results(100).avalanche).toBe('escaped');
    expect(fast.hunt.results(100).closest).toBeGreaterThan(5);
    expect(fast.hunt.snapshot).toMatchObject({ gap: null, danger: 0, buried: false });
    // It is still seen for a moment: slower and slower, further and further away. Then it lies still.
    let away = fast.hunt.snapshot.fled!;
    expect(away).toBeGreaterThan(5);
    for (const s of [3446, 3458, 3470, 3482]) {
      fast.drive(s, () => -4.2, 36);
      expect(fast.hunt.snapshot.fled).toBeGreaterThan(away + 1);
      away = fast.hunt.snapshot.fled!;
    }
    fast.drive(3620, () => -4.2, 36);
    expect(fast.hunt.snapshot.fled).toBeNull();
    expect(fast.events.of('snow:avalanche').map((e) => e.data.phase)).toHaveLength(2);

    const slow = run(7, 2480);
    slow.drive(2560, () => 0, 30);
    expect(slow.hunt.avalanche.phase).toBe('chasing');
    expect(slow.hunt.snapshot.gap).toBeGreaterThan(20);
    slow.car.reset(2560, 0, 0);
    slow.hunt.snapshot.chain = 13;
    slow.hunt.snapshot.multiplier = 4;
    let deepest = 0;
    for (let i = 0; i < 60 && slow.hunt.avalanche.phase === 'chasing'; i++) slow.wait(0.25);
    expect(slow.hunt.snapshot).toMatchObject({ buried: true, chain: 0, multiplier: 1, fled: null });
    deepest = slow.car.physics.mire;
    expect(deepest).toBe(1);
    slow.wait(40);
    expect(slow.hunt.snapshot).toMatchObject({ buried: false, fled: null });
    expect(slow.hunt.avalanche.phase).toBe('over');
    expect(slow.hunt.results(200)).toMatchObject({ avalanche: 'buried', timeBonus: 0 });
  });

  it('stand one snowman at the edge of the road, free of everything else, and not in the same place every day', () => {
    const places = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      for (const kind of SNOW_KINDS) {
        const { man, piles, trails, slides } = layOut(path, seed, kind);
        const where = `seed ${seed}, ${kind}, at ${man.s.toFixed(0)}`;
        expect(man.hit).toBe(-1);
        expect(man.s, where).toBeGreaterThanOrEqual(SNOWMAN.from);
        expect(man.s, where).toBeLessThanOrEqual(SNOWMAN.to);
        // On the road, and with room for whoever goes round him.
        const edge = path.lookup(man.d < 0 ? path.halfLeft : path.halfRight, man.s);
        expect(edge - Math.abs(man.d), where).toBeCloseTo(SNOWMAN.edge, 1);
        for (const p of piles) expect(Math.hypot(p.s - man.s, p.d - man.d), where).toBeGreaterThan(2);
        for (const t of trails) expect(man.s < t.from || man.s > t.to, where).toBe(true);
        for (const l of slides) expect(Math.abs(l.s - man.s), where).toBeGreaterThan(SLIDE_HALF);
        if (kind === 'first') places.add(Math.round(man.s / 50));
      }
    }
    expect(places.size).toBeGreaterThan(8);
  });

  it('give points and a hat to whoever knocks the snowman over, once, and take nothing from the others', () => {
    const at = layOut(path, 7).man.s;
    const hit = run(7, at - 20);
    hit.hunt.hat = 'pot';
    hit.hunt.piles.forEach((p) => (p.burst = 0));
    Object.assign(hit.hunt.snapshot, { chain: 5, multiplier: 2 });
    hit.drive(at + 40, () => hit.hunt.man.d * 0.85, 30);
    expect(hit.events.of('snow:man').map((e) => e.data)).toEqual([
      { phase: 'hit', hat: 'pot', points: POINTS.man * 2, multiplier: 2 },
      { phase: 'worn', hat: 'pot', points: 0, multiplier: 1 },
    ]);
    expect(hit.hunt.snapshot).toMatchObject({ chain: 6, multiplier: 2 });

    const past = run(7, at - 20);
    past.hunt.piles.forEach((p) => (p.burst = 0));
    past.drive(at + 40, () => -past.hunt.man.d * 0.6, 30);
    expect(past.events.of('snow:man')).toEqual([]);
  });

  it('put another hat on him every day of the week, the same for everybody', () => {
    const week = Array.from({ length: 7 }, (_, i) => hatOfDay(`2027-01-${String(4 + i).padStart(2, '0')}`));
    expect(new Set(week).size).toBe(HATS.length);
    expect(hatOfDay('2027-01-11')).toBe(week[0]);
    expect(Object.keys(en.snow.hats).sort()).toEqual([...HATS].sort());
    expect(Object.keys(vi.snow.hats).sort()).toEqual([...HATS].sort());
  });

  it('dig the car out for whoever turns the wheel from side to side, and for the others after a while', () => {
    /** Under the snow with ×5; `every`: seconds between two turns of the wheel, 0 for none, `hold`: only ever to one side. */
    const bury = (every: number, hold = false) => {
      const { hunt, car, events } = run(7, 2560);
      hunt.update(DT, 0);
      hunt.avalanche.s = 2560;
      Object.assign(hunt.snapshot, { multiplier: 5, chain: 17 });
      hunt.update(DT, 0);
      expect(hunt.snapshot).toMatchObject({ buried: true, dug: 0, multiplier: 1 });
      let t = 0;
      for (let dug = 0; hunt.snapshot.buried && t < 5; t += DT) {
        car.step(DT, { ...NEUTRAL, steer: every === 0 ? 0 : hold || Math.floor(t / every) % 2 ? 1 : -1 });
        hunt.update(DT, t);
        expect(hunt.snapshot.dug).toBeGreaterThanOrEqual(dug);
        dug = hunt.snapshot.dug;
      }
      return { t, ...hunt.snapshot, end: hunt.results(100).avalanche, said: events.of('snow:dig').map((e) => e.data) };
    };
    const [still, held, slow, quick, frantic] = [bury(0), bury(0.2, true), bury(0.5), bury(0.18), bury(0.06)];
    for (const same of [still, held]) {
      expect(same.t).toBeCloseTo(DIG.stuck, 1);
      expect(same).toMatchObject({ multiplier: 1, chain: 0, said: [{ phase: 'free', kept: 1 }] });
    }
    expect(slow.t).toBeLessThan(still.t - 0.3);
    expect(quick.t).toBeLessThan(still.t - 0.7);
    expect(quick).toMatchObject({ multiplier: 3, chain: 8, dug: 1 });
    expect(quick.said.map((e) => e.phase)).toEqual([...quick.said.slice(1).map(() => 'swing'), 'free']);
    expect(quick.said.slice(0, 3).map((e) => e.side)).toEqual([1, -1, 1]);
    // Nobody gets out at once, and it stays an avalanche that was not escaped.
    expect(frantic.t).toBeGreaterThan(DIG.least - 0.02);
    expect(frantic.end).toBe('buried');
  });

  it('let the avalanche gain on every mistake: one is a fright, several are the end', () => {
    const chase = (mistakes: number) => {
      const { hunt, drive, events } = run(7, 2400);
      drive(3170, () => -4.2, 31);
      for (let i = 0; i < mistakes; i++) hunt.bumped(9);
      drive(3500, () => -4.2, 31);
      return { ...hunt.results(100), said: events.of('snow:avalanche').map((e) => e.data.phase) };
    };
    const [clean, one, many] = [0, 1, 5].map(chase);
    expect(clean).toMatchObject({ avalanche: 'escaped', said: ['start', 'escaped'] });
    expect(clean.closest).toBeGreaterThan(NARROW);
    expect(one.avalanche).toBe('escaped');
    expect(one.closest!).toBeLessThan(clean.closest! - 2.5);
    expect(many.avalanche).toBe('buried');
  });

  it('send a second avalanche on a restless day, short and worth less, and nowhere else', () => {
    const drive = (kind: SnowKind, mistakes: number) => {
      const { hunt, drive: on, events } = run(7, 2400, kind);
      on(3800, () => -4.2, 31);
      for (let i = 0; i < mistakes; i++) hunt.bumped(9);
      on(4000, () => -4.2, 31);
      const said = events.of('snow:avalanche').map((e) => e.data);
      return { ...hunt.results(100), after: hunt.snapshot, said };
    };
    const [plain, twice, caught] = [drive('first', 0), drive('restless', 0), drive('restless', 7)];
    expect([plain.escapes, plain.said.length]).toEqual([1, 2]);
    expect(twice.said.map((e) => [e.phase, e.again ?? false])).toEqual([['start', false], ['escaped', false], ['start', true], ['escaped', false]]);
    expect(twice).toMatchObject({ escapes: 2, avalanche: 'escaped' });
    // Each is measured by itself, and the second one is worth less than half.
    expect(twice.closest).toBeCloseTo(Math.min(twice.said[1].gap, twice.said[3].gap));
    expect(POINTS.again + POINTS.closeAgain).toBeLessThan((POINTS.escape + POINTS.close) / 2);
    // Got away from the first, not from the second: that is no escape.
    expect(caught).toMatchObject({ escapes: 1, avalanche: 'buried' });
    // There is time between the two, and before the saola.
    expect(SECOND.wakes - AVALANCHE.ends).toBeGreaterThan(130);
    expect(SAOLA.meets - SECOND.ends).toBeGreaterThan(100);
  });

  it('tell of a task of the day once, when it is done', () => {
    const { hunt, drive, events } = run();
    hunt.tasks = [{ id: 'heaps', need: 2 }, { id: 'heaps', need: 60 }, { id: 'points', need: 1e6 }];
    drive(1200, () => 0);
    const told = events.log.filter((e) => (e.name as string) === 'snow:task');
    expect(told).toHaveLength(1);
    expect(hunt.tasks).toHaveLength(2);
  });

  it('compare the points with those of another run at the same places', () => {
    const first = run();
    first.drive(700, () => 0);
    expect(first.hunt.snapshot.lead).toBeNull();
    expect(first.hunt.marks).toHaveLength(13);
    const same = run();
    same.hunt.rival = first.hunt.marks;
    same.drive(700, () => 0);
    expect(same.hunt.marks).toEqual(first.hunt.marks);
    expect(same.hunt.snapshot.lead).toBe(0);
    const other = run();
    other.hunt.rival = first.hunt.marks.map((points) => points + 150);
    other.drive(700, () => 0);
    expect(other.hunt.snapshot.lead).toBe(-150);
  });

  it('let the avalanche announce itself: birds, then a crack, each once and worth nothing', () => {
    const { hunt, events, drive } = run();
    drive(OMEN.birds - 1, around(hunt));
    expect(events.of('snow:omen')).toEqual([]);
    const before = hunt.snapshot.points;
    drive(AVALANCHE.wakes - 1, around(hunt), 20);
    expect(events.of('snow:omen').map((e) => e.data.phase)).toEqual(['birds', 'crack']);
    expect(hunt.snapshot.points).toBe(before);
    expect(hunt.avalanche.phase).toBe('asleep');
    drive(def.length, around(hunt));
    expect(events.of('snow:omen')).toHaveLength(2);
    // From the last heaps to the avalanche something happens every few seconds, also for the fastest and the slowest.
    const last = Math.max(...hunt.piles.filter((p) => p.s < AVALANCHE.wakes).map((p) => p.s));
    for (const [from, to] of [[last, OMEN.birds], [OMEN.birds, OMEN.crack], [OMEN.crack, AVALANCHE.wakes]]) expect(to - from).toBeLessThan(105);
  });

  it('count in steps of fifty, which is what the link to a friend can hold', () => {
    const { hunt, drive } = run(3);
    drive(def.length, (s) => hunt.piles.find((p) => p.s > s && (p.kind === 'gift' || p.kind === 'gold' || p.kind === 'boost'))?.d ?? 0);
    const { marks, points, timeBonus } = hunt.results(100);
    expect(marks.length).toBe(Math.floor((def.length - 1) / 50));
    expect(marks.at(-1)).toBe(points - timeBonus);
    expect(points).toBeGreaterThan(5000);
    for (const mark of marks) expect(mark % 50).toBe(0);
    expect(readDuel(writeDuel({ draw: 3, kind: 'first' }, points, marks))).toEqual({ points, marks, snow: { draw: 3, kind: 'first' } });
  });

  it('give notice early: a small slide in the first seconds of every run, which costs nobody the avalanche', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 12; seed++) {
      const { hunt, drive, events } = run(seed);
      const [first] = hunt.slides;
      seen.add(Math.round(first.s * 10));
      drive(first.s - 66, () => -3, 25);
      expect(events.of('snow:slide').map((e) => e.data)).toMatchObject([{ phase: 'loose', early: true }]);
      expect(hunt.tremor).toBeGreaterThan(0);
      drive(first.s + 12, () => -3, 25);
      expect(events.of('snow:slide').at(-1)!.data).toMatchObject({ phase: 'dodged', points: expect.any(Number) });
      expect(hunt.avalanche.phase).toBe('asleep');
      expect(hunt.slides.filter((s) => s.early).length).toBeGreaterThan(1);
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  it('make slides that come from the mountain side and lie still in the end', () => {
    const { slides } = layOut(path, 3);
    const [slide] = slides;
    expect(slideReach(0)).toBe(0);
    expect(slideReach(SLIDE_TIME)).toBeCloseTo(1, 5);
    let edge = Infinity;
    for (let age = 0; age <= SLIDE_TIME + 1; age += 0.1) {
      const now = slideEdge(path, { ...slide, age });
      expect(now).toBeLessThanOrEqual(edge + 1e-9);
      edge = now;
    }
  });

  it('hand out medals that are worth it, and the last points for speed', () => {
    const { hunt } = run();
    expect(hunt.results(100).timeBonus).toBeGreaterThan(hunt.results(110).timeBonus);
    expect(hunt.results(200)).toMatchObject({ points: 0, medal: null });
    for (const [medal, points] of Object.entries(HUNT_MEDALS)) {
      hunt.snapshot.points = points;
      expect(hunt.results(200).medal).toBe(medal);
      hunt.snapshot.points = points - 1;
      expect(hunt.results(200).medal).not.toBe(medal);
    }
  });
});

it('the medal that comes next is known at every moment of the run', () => {
  expect(MEDALS.map((medal) => HUNT_MEDALS[medal])).toEqual([...MEDALS.map((medal) => HUNT_MEDALS[medal])].sort((a, b) => a - b));
  expect([0, 4999, 5000, 9999, 10000, 15999, 16000, 90000].map(medalsFor)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  // On a low screen they are written as thousands.
  for (const medal of MEDALS) expect(HUNT_MEDALS[medal] % 1000).toBe(0);
});

describe('the album', () => {
  it('has a page and words in both languages for everything', () => {
    expect(new Set(ALBUM).size).toBe(FINDS.length + 1 + DAY_FINDS.length);
    for (const id of ALBUM) {
      for (const pack of [en, vi]) {
        expect(pack.finds[id].name, id).toBeTruthy();
        expect(pack.finds[id].about, id).toBeTruthy();
      }
    }
  });

  it('gives every day one thing of its own, the same for everybody, and each of them in two weeks', () => {
    const days = Array.from({ length: 28 }, (_, i) => dayOf(new Date(Date.UTC(2026, 11, 31 + i))));
    expect(days.slice(0, 14).map(findOfDay)).toEqual(DAY_FINDS);
    expect(days.slice(14).map(findOfDay)).toEqual(DAY_FINDS);
    expect(daysUntil('pao', '2026-12-31')).toBe(0);
    expect(daysUntil('pao', '2027-01-01')).toBe(13);
    expect(daysUntil('cau-doi', '2026-12-31')).toBe(13);
    expect(daysUntil('li-xi', '2027-01-01')).toBeNull();
  });

  it('holds the thing of the day in the first treasure, and in no other heap', () => {
    const { hunt, events, drive } = run(7);
    hunt.special = 'pao';
    const presents = hunt.piles.filter((p) => p.kind === 'gift' || p.kind === 'gold');
    drive(def.length - 20, (s) => presents.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a)).d);
    const found = events.log.filter((e) => e.name === 'snow:pile').map((e) => e.data as { kind: string; find: string | null }).filter((e) => e.find);
    const treasures = found.filter((e) => e.kind === 'gold');
    expect(treasures.length).toBeGreaterThan(1);
    expect(found.filter((e) => e.find === 'pao')).toEqual([treasures[0]]);
    for (const { find } of treasures.slice(1)) expect(FINDS.find((f) => f.id === find)?.rare).toBe(true);
  });
});

it('the saola stands where nobody can drive into it', () => {
  const left = -path.lookup(path.halfLeft, SAOLA.meets);
  expect(SAOLA.side).toBeLessThan(0);
  expect(left).toBeLessThan(-4);
});
