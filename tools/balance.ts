/**
 * Compares the cars: `npx tsx tools/balance.ts [--laps] [--rain] [track ids...]`, without a track on all of them.
 * Every car drives every road alone, with keyboard players and computer drivers of several kinds; the best of these laps
 * counts. Prints the numbers a card in the garage claims, the laps, and how far each car is from the mean of all.
 */
import { TRACKS } from '../src/config/GameConfig';
import { VEHICLES, type VehicleSpec } from '../src/config/VehicleConfig';
import { soakOf, weatherOf } from '../src/config/WeatherPresets';
import type { TrackDefinition } from '../src/tracks/types';
import type { WeatherPlan } from '../src/world/plans/weather';
import { RoadPath } from '../src/world/RoadPath';
import { bench, bestLap, HUMANS, KMH, pad, soloLap, testTrack } from './sim-kit';

const args = process.argv.slice(2);
const wanted = args.filter((a) => !a.startsWith('--'));
const tracks = TRACKS.filter((t) => !wanted.length || wanted.includes(t.id));

/** Every road in its own weather, or in the rain, which leaves its own amount of water on each. */
const weatherFor = (def: TrackDefinition): string => (args.includes('--rain') ? 'rainy-road' : def.weather);
const plans = new Map<string, WeatherPlan>();
for (const { id } of tracks) plans.set(id, ((await import(`../src/tracks/${id}/weather`)) as { weather: WeatherPlan }).weather);
const soak = (def: TrackDefinition): number => soakOf(weatherFor(def), plans.get(def.id));
const roadOf = (def: TrackDefinition): RoadPath => {
  const path = new RoadPath(def);
  path.setWetness(weatherOf(weatherFor(def), plans.get(def.id)).along?.wetness);
  return path;
};

/** Seconds to a speed, top speeds plain and with full boost, metres to stop. */
function sheet(spec: VehicleSpec): string {
  const b = bench(testTrack({ length: 9000 }), { spec });
  let hundred = 0;
  let two = 0;
  b.run(45, () => ({ throttle: 1 }), (t) => {
    const v = b.car.physics.speed * KMH;
    if (!hundred && v >= 100) hundred = t;
    if (!two && v >= 200) two = t;
  });
  const plain = b.car.physics.speed * KMH;
  let boosted = 0;
  b.run(15, () => ({ throttle: 1, nitro: true }), () => {
    b.car.setEnergy(100);
    boosted = b.car.physics.speed * KMH;
  });
  const stop = bench(testTrack({ length: 9000 }), { spec, speed: 200 / KMH });
  stop.run(12, () => ({ brake: 1 }), () => stop.car.physics.speed > 0.1);
  return `${pad(hundred, 6, 2)} ${pad(two, 6, 2)} ${pad(plain, 7)} ${pad(boosted, 7)} ${pad(stop.car.physics.s, 7)}`;
}

console.log('car        0-100  0-200     top   boost  200-0 m');
for (const spec of VEHICLES) console.log(spec.name.padEnd(8), sheet(spec));

const laps = tracks.map((def: TrackDefinition) => {
  const path = roadOf(def);
  return VEHICLES.map((spec) => bestLap(path, spec, { soak: soak(def) }));
});
const mean = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
const table = (title: string, of: (l: ReturnType<typeof bestLap>) => number): void => {
  console.log(`\n${title}`.padEnd(20), VEHICLES.map((v) => v.name.padStart(16)).join(''));
  const off = VEHICLES.map((): number[] => []);
  tracks.forEach((def, i) => {
    const times = laps[i].map(of);
    const middle = mean(times);
    const best = Math.min(...times);
    console.log(def.id.padEnd(18), times.map((t, k) => {
      off[k].push((t / middle - 1) * 100);
      return `${t.toFixed(2)}${t === best ? '*' : ' '} ${`${t < middle ? '' : '+'}${((t / middle - 1) * 100).toFixed(1)}`.padStart(5)}%`.padStart(16);
    }).join(''));
  });
  console.log('mean'.padEnd(18), off.map((l) => `${mean(l).toFixed(2)}%`.padStart(16)).join(''));
};
table('best lap', (l) => l.best);
table('twelve quickest', (l) => l.typical);
table('keyboard', (l) => l.human);
table('computer', (l) => l.computer);
// Less gifted players, and people who never drift, have to be served as well.
for (const skill of ['average', 'beginner'] as const) {
  const lap = (i: number, k: number): number => mean([-0.01, 0, 0.01].map((o) => soloLap(roadOf(tracks[i]), VEHICLES[k], { ...HUMANS[skill], reaction: 0.18 + o }, soak(tracks[i]))));
  const times = tracks.map((_, i) => VEHICLES.map((__, k) => lap(i, k)));
  table(skill, (l) => times[laps.findIndex((row) => row.includes(l))][laps.find((row) => row.includes(l))!.indexOf(l)]);
}
if (args.includes('--laps')) {
  tracks.forEach((def, i) => VEHICLES.forEach((spec, k) => console.log(def.id.padEnd(9), spec.name.padEnd(8), laps[i][k].all.map((l) => `${l.who} ${l.time.toFixed(1)}`).join('  '))));
}
