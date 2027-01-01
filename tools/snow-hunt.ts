/**
 * Plays the snow mode with keyboard humans of different skill and prints what they reach, to set points, medals and the
 * avalanche: npx tsx tools/snow-hunt.ts [seeds] [first seed]. About a quarter of a second for each seed.
 * With a kind of day behind it (restless, storm, ...): the same on such days. With `kinds`: the points of all of them next to those of a plain one.
 */
import { TRACKS } from '../src/config/GameConfig';
import { VEHICLES } from '../src/config/VehicleConfig';
import { soakOf, weatherOf } from '../src/config/WeatherPresets';
import { hardIdeas, taskDone, taskKey, tasksOfDay, type DayTask, type TaskId } from '../src/racing/dayTasks';
import { ALBUM, findOfDay, SAOLA_PAGE, type FindId } from '../src/racing/finds';
import { RacingLine } from '../src/racing/RacingLine';
import { FAIR } from '../src/racing/RaceManager';
import { dayOf, drawOfDay, SnowHunt, slideEdge, SLIDE_HALF } from '../src/racing/SnowHunt';
import { kindOfDay, SNOW_KINDS, type SnowKind } from '../src/racing/snowKinds';
import { weather } from '../src/tracks/oquyho/weather';
import { Vehicle } from '../src/vehicle/Vehicle';
import { RoadPath } from '../src/world/RoadPath';
import { createRandom } from '../src/world/road/noise';
import { DT, KeyboardHuman, Recorder } from './sim-kit';

/**
 * `eyes`: share of the heaps read rightly. `ahead`: seconds a driver plans ahead. `greed`: metres out of the way for a
 * present. `calm`: share of the grip left by the bend that goes into a change of lane; more than all of it ends in the wall.
 * `room`: metres kept from the wall. `lifts`: takes the foot off when the car is far from where it should be.
 */
const PLAYERS = {
  'just drives': { human: { corner: 0.74, brake: 0.6, drift: false }, eyes: 0, ahead: 2, greed: 0, calm: 0.5, room: 0.4, lifts: false },
  beginner: { human: { corner: 0.62, brake: 0.5, drift: false, reaction: 0.26 }, eyes: 0.35, ahead: 1.5, greed: 5, calm: 1.1, room: 0, lifts: false },
  average: { human: { corner: 0.72, brake: 0.6, drift: false, reaction: 0.21 }, eyes: 0.7, ahead: 1.9, greed: 6, calm: 0.85, room: 0.3, lifts: false },
  good: { human: { corner: 0.8, brake: 0.65, drift: false }, eyes: 0.92, ahead: 2.3, greed: 8, calm: 0.7, room: 0.6, lifts: true },
  excellent: { human: { corner: 0.85, brake: 0.7, drift: false, reaction: 0.15 }, eyes: 1, ahead: 2.8, greed: 10, calm: 0.65, room: 0.8, lifts: true },
};
type Who = keyof typeof PLAYERS;
type Run = ReturnType<typeof play>;
/** Metres a heap can be told from the road in a storm. */
const STORM_SIGHT = 75;
/** What a kind of heap is worth to somebody who has read it. */
const WISH = { gold: 4, gift: 1, boost: 0.7, rock: -6, ice: -4 } as const;

const def = TRACKS.find((t) => t.id === 'oquyho')!;
const path = new RoadPath(def);
const preset = weatherOf('first-snow', weather);
path.setWetness(preset.along?.wetness);
path.setSnow(preset.snow && preset.along?.snow);
const soak = soakOf('first-snow', weather);
const line = new RacingLine(path, VEHICLES[0], soak);

/** `hand`: another driver of the same skill on the same snow. */
function play(who: Who, seed: number, kind?: SnowKind, hand = seed, special: FindId | null = null) {
  const { human, eyes, ahead: sight, greed, calm, room, lifts } = PLAYERS[who];
  const events = new Recorder();
  const car = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events, wetnessAt: (s) => Math.min(1, path.lookup(path.wetness, s) * soak) });
  car.reset(-5.5, -2.9);
  car.setEnergy(30);
  const hunt = new SnowHunt(path, events, car, seed, (s) => line.speedAt(s) * FAIR, createRandom(hand), kind);
  hunt.special = special;
  const random = createRandom(hand + 99);
  const seen = hunt.piles.map(() => random() < eyes);
  // The eyes: the line of the road bends towards what is worth it and away from what is not.
  let goal = -2.9;
  const eye = Object.create(line) as RacingLine;
  eye.offsetAt = (s) => line.clampOffset(s, goal, -room);
  const bot = new KeyboardHuman(car, path, eye, human);
  const choose = (): void => {
    const { s, d, speed, grip } = car.physics;
    const far = Math.min(kind === 'storm' ? STORM_SIGHT : Infinity, Math.max(20, speed * sight));
    const near = Math.max(9, speed * 0.62);
    // Metres to the side within `t` seconds, with what the bend leaves of the grip.
    const bend = speed * speed * Math.abs(path.curvatureAt(s + near));
    const spare = Math.sqrt(Math.max(0.6, grip * grip - bend * bend)) * calm;
    const usual = line.offsetAt(s + near);
    let best = usual;
    const ahead = !greed ? [] : hunt.piles.flatMap((p, i) => (p.burst >= 0 || p.s < s + 2 || p.s > s + far ? [] : [{ s: p.s, d: p.d, good: seen[i] ? WISH[p.kind] : 0.5 }]));
    // Nobody misses the snowman.
    const { man } = hunt;
    if (greed && man.hit < 0 && man.s > s + 2 && man.s < s + far) ahead.push({ s: man.s, d: man.d, good: 2 });
    // The feathers of the pheasant lie on the way it flies, and are seen once it has lost them.
    if (greed && hunt.bird === 'flies') for (const f of hunt.flight.feathers) if (!f.passed && f.s > s + 2 && f.s < s + Math.min(far, 45)) ahead.push({ s: f.s, d: f.d, good: 0.8 });
    // Prints lead the eye as well, but nobody follows them through a stone.
    const trail = greed && eyes >= 0.3 && hunt.trails.find((t) => s > t.from - far && s < t.to);
    const print = trail ? (trail.prints.find((p) => p.s >= s + near) ?? trail.prints[trail.prints.length - 1]).d : null;
    let most = -Infinity;
    for (let to = -5; to <= 5; to += 0.5) {
      if (Math.abs(to - usual) > greed && print === null) continue;
      let worth = (print === null ? -0.05 * Math.abs(to - usual) : -0.9 * Math.abs(to - print)) - 0.1 * Math.abs(to - goal);
      for (const p of ahead) {
        const t = Math.max(0, (p.s - s) / Math.max(8, speed) - 0.4);
        const there = d + Math.sign(to - d) * Math.min(Math.abs(to - d), (spare * t * t) / 4);
        const off = Math.abs(there - p.d);
        worth += p.good > 0 ? p.good * (off < 1.4 ? 1 - 0.3 * (off / 1.4) : 0) : p.good * Math.max(0, 1 - (off / 2.4) ** 4);
      }
      if (worth > most) [best, most] = [to, worth];
    }
    for (const l of hunt.slides) if (l.s + SLIDE_HALF > s && l.s - s < far * 1.3 && (l.early ? l.age > 0.4 : hunt.avalanche.phase === 'chasing')) best = Math.min(best, slideEdge(path, { ...l, age: 9 }) - 1.7);
    // Hands do not throw the car over: the point they aim at moves as fast as the grip allows.
    const pace = Math.min(7, 1.2 + spare * 1.1) * DT;
    goal += Math.max(-pace, Math.min(pace, best - goal));
  };
  const cut = { stone: 0, ice: 0, wall: 0, slide: 0, early: 0 };
  let early = Infinity;
  let [t, ideal, chased, read, high, woke, before] = [0, 0, 0, 0, 0, 0, 0];
  while (car.physics.s < path.def.length && t < 260) {
    t += DT;
    choose();
    const input = bot.update(DT);
    if (lifts && car.physics.speed > 24 && Math.abs(goal - car.physics.d) > 2.2) input.throttle = 0;
    car.step(DT, input);
    hunt.update(DT, t);
    for (; read < events.log.length; read++) {
      const { name, data } = events.log[read] as unknown as { name: string; data: { impact: number; kind: string; phase: string; early: boolean } };
      if (name === 'collision') {
        hunt.bumped(data.impact);
        if (data.impact > 4) cut.wall++;
      } else if (name === 'snow:pile' && data.kind === 'rock') cut.stone++;
      else if (name === 'snow:pile' && data.kind === 'ice') cut.ice++;
      else if (name === 'snow:slide' && data.phase === 'hit') cut[data.early ? 'early' : 'slide']++;
      else if (name === 'snow:slide' && data.phase === 'loose') early = Math.min(early, t);
    }
    if (hunt.snapshot.multiplier >= 4) high += DT;
    if (!woke && hunt.avalanche.phase !== 'asleep') [woke, before] = [t, hunt.snapshot.points];
    if (car.physics.s > 2500 && car.physics.s < 3425) {
      chased += DT;
      ideal += (car.physics.roadSpeed * DT) / line.speedAt(car.physics.s);
    }
  }
  return { ...hunt.results(t), man: hunt.man.hit >= 0, time: t, pace: ideal / chased, cut, high: high / t, woke, before, early, stirs: hunt.slides.filter((l) => l.early).length };
}

if (process.argv[2] === 'days') {
  // npx tsx tools/snow-hunt.ts days <first day> <days> <drivers>: the three tasks of each day and how many in a hundred do them in one run.
  const [from, days, drivers] = [Date.parse(process.argv[3]), Number(process.argv[4]), Number(process.argv[5])];
  for (let i = 0; i < days; i++) {
    const day = dayOf(new Date(from + i * 864e5));
    const runs = (['beginner', 'average', 'good'] as const).map((who) => Array.from({ length: drivers }, (_, k) => play(who, drawOfDay(day), kindOfDay(day), 5000 + k * 131)));
    const cells = tasksOfDay(day).map((task) => `${taskKey(task)} ${runs.map((list) => Math.round((100 * list.filter((r) => taskDone(task, r)).length) / drivers)).join('/')}`);
    console.log(day, kindOfDay(day).padEnd(9), cells.join('  |  '));
  }
  process.exit();
}
if (process.argv[2] === 'hard') {
  // npx tsx tools/snow-hunt.ts hard <first day> <days> <drivers>: the third task of each day, as src/racing/hardTasks.ts keeps it. With the
  // number that about two in three good drivers reach on the snow of that very day. Behind it how many did, and how many of 32 others.
  const [from, days, drivers] = [Date.parse(process.argv[3]), Number(process.argv[4]), Number(process.argv[5])];
  const steps: Partial<Record<TaskId, readonly number[]>> = {
    chain: [4, 5], saola: [1], treasures: [3, 4, 5, 6, 7, 8], trails: [4, 5, 6, 7, 8], dodge: [9, 10, 11, 12, 13, 14, 15, 16], things: [10, 11, 12, 13],
    // Never as much as a gold medal takes.
    points: Array.from({ length: 9 }, (_, i) => 7000 + i * 1000),
  };
  let last = '';
  for (let i = 0; i < days; i++) {
    const day = dayOf(new Date(from + i * 864e5));
    const kind = kindOfDay(day);
    const drive = (n: number, first: number): Run[] => Array.from({ length: n }, (_, k) => play('good', drawOfDay(day), kind, first + k * 131));
    const share = (task: DayTask, runs: Run[]): number => runs.filter((r) => taskDone(task, r)).length / runs.length;
    const runs = drive(drivers, 5000);
    const off = (task: DayTask): number => Math.abs(share(task, runs) - 0.66);
    // The first idea that comes near enough, or else whatever comes nearest.
    const best = hardIdeas(day).map((id) => steps[id]!.map((need) => ({ id, need })).filter((task) => taskKey(task) !== last).sort((a, b) => off(a) - off(b))[0]).filter(Boolean);
    const task = best.find((idea) => off(idea) <= 0.16) ?? best.sort((a, b) => off(a) - off(b))[0];
    last = taskKey(task);
    console.log(day, last, kind, Math.round(100 * share(task, runs)), Math.round(100 * share(task, drive(32, 90000))));
  }
  process.exit();
}
if (process.argv[2] === 'album') {
  // npx tsx tools/snow-hunt.ts album <first day> <days> <runs a day> <players>: how the album fills when somebody comes back every day.
  const [from, days, runs, players] = [Date.parse(process.argv[3]), ...process.argv.slice(4, 7).map(Number)];
  for (const who of ['beginner', 'average', 'good'] as const) {
    const albums = Array.from({ length: players }, () => new Set<string>());
    const cells: string[] = [];
    for (let i = 0; i < days; i++) {
      const day = dayOf(new Date(from + i * 864e5));
      let news = 0;
      albums.forEach((have, p) => {
        const before = have.size;
        for (let k = 0; k < runs; k++) {
          const run = play(who, drawOfDay(day), kindOfDay(day), 7000 + p * 131 + i * 17 + k * 7, findOfDay(day));
          for (const id of run.finds) have.add(id);
          if (run.saola) have.add(SAOLA_PAGE);
        }
        if (have.size > before) news++;
      });
      const pages = albums.map((have) => have.size).sort((a, b) => a - b);
      cells.push(`${pages[Math.floor(players / 2)]} (${Math.round((100 * news) / players)}%)`);
    }
    console.log(`${who.padEnd(9)} pages of ${ALBUM.length} after each day (who found something new that day): ${cells.join('  ')}`);
  }
  process.exit();
}
const seeds = Number(process.argv[2] ?? 12);
const first = Number(process.argv[3] ?? 1000);
if (process.argv[4] === 'kinds') {
  const median = (list: number[]): number => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const plain = new Map<Who, number>();
  for (const kind of SNOW_KINDS) {
    const cells = (['beginner', 'average', 'good'] as const).map((who) => {
      const runs = Array.from({ length: seeds }, (_, i) => play(who, first + i * 37, kind));
      const points = median(runs.map((r) => r.points));
      if (kind === 'first') plain.set(who, points);
      return `${who} ${points} (${(points / plain.get(who)!).toFixed(2)}) treasures ${median(runs.map((r) => r.treasures))} saola ${Math.round((100 * runs.filter((r) => r.saola).length) / seeds)}% hit ${(runs.reduce((n, r) => n + r.cut.stone + r.cut.slide + r.cut.early, 0) / seeds).toFixed(1)}`;
    });
    console.log(kind.padEnd(9), cells.join(' | '));
  }
  process.exit();
}
for (const who of Object.keys(PLAYERS) as Who[]) {
  const runs = Array.from({ length: seeds }, (_, i) => play(who, first + i * 37, SNOW_KINDS.find((kind) => kind === process.argv[4])));
  type Run = (typeof runs)[number];
  const at = (f: (r: Run) => number, q = 0.5): number => runs.map(f).sort((a, b) => a - b)[Math.min(seeds - 1, Math.floor(q * seeds))];
  const mean = (f: (r: Run) => number): number => runs.reduce((n, r) => n + f(r), 0) / seeds;
  const share = (f: (r: Run) => boolean): string => `${Math.round((100 * runs.filter(f).length) / seeds)}%`;
  // Runs in a row until the album has `n` pages.
  const album = (n: number): number => at((r) => {
    const from = runs.indexOf(r);
    const have = new Set<string>();
    for (let k = 0; k < seeds; k++) {
      const run = runs[(from + k) % seeds];
      for (const f of run.finds) have.add(f);
      if (run.saola) have.add('saola');
      if (have.size >= n) return k + 1;
    }
    return Infinity;
  });
  console.log(who.toUpperCase());
  console.log(
    `  points ${at((r) => r.points, 0.1)} - ${at((r) => r.points)} - ${at((r) => r.points, 0.9)} (10, 50, 90 of 100)`, `medals: gold ${share((r) => r.medal === 'gold')}, silver ${share((r) => r.medal === 'silver')}, bronze ${share((r) => r.medal === 'bronze')}`,
    `| time ${at((r) => r.time).toFixed(1)} s | pace ${at((r) => r.pace).toFixed(2)}`,
  );
  console.log(
    `  opened ${at((r) => r.opened)}/${runs[0].heaps}, trails ${mean((r) => r.trails).toFixed(1)}/6, saola ${share((r) => r.saola)}, snowman ${share((r) => r.man)}, gate ${share((r) => r.gate)}, scale ${share((r) => r.scale)}, best x${at((r) => r.multiplier)}, x4 or more ${Math.round(100 * mean((r) => r.high))}% of the time`,
    `| chain cut by ${(['stone', 'ice', 'wall', 'slide'] as const).map((k) => `${k} ${mean((r) => r.cut[k]).toFixed(1)}`).join(', ')}`,
  );
  console.log(`  first slide after ${at((r) => r.early).toFixed(1)} s, early ones hit ${Math.round((100 * mean((r) => r.cut.early)) / mean((r) => r.stirs))}%`);
  console.log(
    `  avalanche after ${at((r) => r.woke).toFixed(0)} s, ${Math.round(100 * at((r) => r.before / r.points))}% of the points before it, buried ${share((r) => r.avalanche === 'buried')}, away ${mean((r) => r.escapes).toFixed(2)} times, closest ${at((r) => r.closest ?? 99).toFixed(0)} m, dodged ${at((r) => r.dodged)}/${runs[0].slides}`,
    `| album: ${at((r) => new Set(r.finds).size + (r.saola ? 1 : 0))} pages at once, 12 after ${album(12)} runs`,
  );
}
