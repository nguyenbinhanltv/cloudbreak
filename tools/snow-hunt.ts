/**
 * Plays the snow mode with keyboard humans of different skill and prints what they reach, to set points, medals and the
 * avalanche: npx tsx tools/snow-hunt.ts [seeds]
 */
import { TRACKS } from '../src/config/GameConfig';
import { VEHICLES } from '../src/config/VehicleConfig';
import { soakOf, weatherOf } from '../src/config/WeatherPresets';
import { RacingLine } from '../src/racing/RacingLine';
import { FAIR } from '../src/racing/RaceManager';
import { SnowHunt, slideEdge, SLIDE_HALF } from '../src/racing/SnowHunt';
import { weather } from '../src/tracks/oquyho/weather';
import { Vehicle } from '../src/vehicle/Vehicle';
import { RoadPath } from '../src/world/RoadPath';
import { createRandom } from '../src/world/road/noise';
import { DT, HUMANS, KeyboardHuman, Recorder } from './sim-kit';

/** `eyes`: share of the heaps read rightly. `greed`: how far a driver goes out of the way, metres. */
const PLAYERS = {
  'just drives': { human: HUMANS.average, eyes: 0, greed: 0 },
  beginner: { human: HUMANS.beginner, eyes: 0.3, greed: 5 },
  average: { human: HUMANS.average, eyes: 0.7, greed: 7 },
  good: { human: HUMANS.good, eyes: 0.9, greed: 9 },
  excellent: { human: HUMANS.excellent, eyes: 1, greed: 11 },
};

const def = TRACKS.find((t) => t.id === 'oquyho')!;
const path = new RoadPath(def);
const preset = weatherOf('first-snow', weather);
path.setWetness(preset.along?.wetness);
path.setSnow(preset.snow && preset.along?.snow);
const soak = soakOf('first-snow', weather);
const line = new RacingLine(path, VEHICLES[0], soak);

function play(who: keyof typeof PLAYERS, seed: number) {
  const { human, eyes, greed } = PLAYERS[who];
  const events = new Recorder();
  const car = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events, wetnessAt: (s) => Math.min(1, path.lookup(path.wetness, s) * soak) });
  car.reset(-5.5, -2.9);
  car.setEnergy(30);
  const hunt = new SnowHunt(path, events, car, seed, (s) => line.speedAt(s) * FAIR, createRandom(seed));
  const random = createRandom(seed + 99);
  const seen = hunt.piles.map(() => random() < eyes);
  // The eyes: the line of the road bends towards what is worth it and away from what is not.
  let goal = 0;
  const eye = Object.create(line) as RacingLine;
  eye.offsetAt = (s) => line.clampOffset(s, goal, 0.2);
  const bot = new KeyboardHuman(car, path, eye, human);
  const choose = (): void => {
    const { s, d, speed } = car.physics;
    const far = Math.max(20, speed * 2);
    const ahead = hunt.piles.flatMap((p, i) => {
      if (p.burst >= 0 || p.s < s + 2 || p.s > s + far) return [];
      const good = !greed ? 0 : seen[i] ? (p.kind === 'gold' ? 4 : p.kind === 'gift' ? 1 : p.kind === 'boost' ? 0.7 : -1.6) : 0.5;
      return good ? [{ s: p.s, d: p.d, good }] : [];
    });
    const usual = line.offsetAt(s + Math.max(9, speed * 0.62));
    let best = usual;
    let most = -Infinity;
    // Where the car would be on its way to each offset, and what it would meet there.
    for (let to = -5; to <= 5; to += 0.5) {
      if (Math.abs(to - usual) > greed) continue;
      let worth = -0.07 * Math.abs(to - usual) - 0.12 * Math.abs(to - goal);
      for (const p of ahead) {
        const there = to + (d - to) * Math.exp(-((p.s - s) / speed) / 0.55);
        const off = Math.abs(there - p.d);
        worth += (p.good > 0 ? p.good * Math.max(0, 1 - (off / 1.5) ** 2) : p.good * Math.max(0, 1 - (off / 2.3) ** 4)) * (1 - 0.4 * ((p.s - s) / far));
      }
      if (worth > most) [best, most] = [to, worth];
    }
    for (const t of hunt.trails) {
      if (s < t.from - far || s > t.to || !greed) continue;
      const at = s + Math.max(9, speed * 0.62);
      const print = t.prints.find((p) => p.s >= at) ?? t.prints[t.prints.length - 1];
      if (eyes >= 0.3) best = print.d;
    }
    for (const l of hunt.slides) if (l.s + SLIDE_HALF > s && l.s - s < far * 1.3 && hunt.avalanche.phase === 'chasing') best = Math.min(best, slideEdge(path, { ...l, age: 9 }) - 1.7);
    goal = best;
  };
  let t = 0;
  let ideal = 0;
  let chased = 0;
  while (car.physics.s < path.def.length && t < 260) {
    t += DT;
    choose();
    car.step(DT, bot.update(DT));
    hunt.update(DT, t);
    if (car.physics.s > 2500 && car.physics.s < 3425) {
      chased += DT;
      ideal += (car.physics.roadSpeed * DT) / line.speedAt(car.physics.s);
    }
  }
  return { ...hunt.results(t), time: t, pace: ideal / chased, hits: events.of('snow:slide').filter((e) => e.data.phase === 'hit').length, walls: events.of('collision').length };
}

const seeds = Number(process.argv[2] ?? 6);
for (const who of Object.keys(PLAYERS) as (keyof typeof PLAYERS)[]) {
  const runs = Array.from({ length: seeds }, (_, i) => play(who, 1000 + i * 37));
  const mid = (f: (r: (typeof runs)[number]) => number): number => runs.map(f).sort((a, b) => a - b)[Math.floor(seeds / 2)];
  const share = (f: (r: (typeof runs)[number]) => boolean): string => `${runs.filter(f).length}/${seeds}`;
  console.log(
    who.padEnd(12), `points ${mid((r) => r.points)} (${Math.min(...runs.map((r) => r.points))}-${Math.max(...runs.map((r) => r.points))})`, `time ${mid((r) => r.time).toFixed(1)}`,
    `opened ${mid((r) => r.opened)}/${runs[0].heaps}`, `stones ${mid((r) => r.stones)}`, `trails ${mid((r) => r.trails)}`, `saola ${share((r) => r.saola)}`,
    `escaped ${share((r) => r.avalanche === 'escaped')}`, `closest ${mid((r) => r.closest ?? 99).toFixed(0)}`, `dodged ${mid((r) => r.dodged)}/${runs[0].slides}`, `hits ${mid((r) => r.hits)}`,
    `pace ${runs.map((r) => r.pace).sort().map((p) => p.toFixed(2)).join(' ')}`,
    `x${mid((r) => r.multiplier)}`, `walls ${mid((r) => r.walls)}`,
  );
}
