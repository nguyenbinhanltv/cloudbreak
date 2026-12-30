/**
 * Races without a screen: `npx tsx tools/sim-race.ts [difficulty] [opponents] [seeds] [human] [--track id] [--cars id]`,
 * for example `npx tsx tools/sim-race.ts hard 3 2 good --track ngoanmuc`. Prints times, contacts, passes and standstills
 * per driver. Without a track Hải Vân; `--track all` drives all of them. The computer drivers sit in the cars they have
 * in the game and the human in the SAO LA; `--cars` puts everybody into one, `--me id` the human alone.
 */
import { TRACKS } from '../src/config/GameConfig';
import { soakOf } from '../src/config/WeatherPresets';
import type { Difficulty } from '../src/core/types';
import { carFor } from '../src/racing/field';
import { PERSONALITIES } from '../src/racing/OpponentAI';
import { VEHICLES, type VehicleSpec } from '../src/config/VehicleConfig';
import { RoadPath } from '../src/world/RoadPath';
import { HeadlessRace, HUMANS, KMH, pad } from './sim-kit';

const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const flag = args.indexOf(name);
  return flag < 0 ? undefined : args.splice(flag, 2)[1];
};
const carOf = (id?: string): VehicleSpec | undefined => {
  const car = VEHICLES.find((v) => v.id === id);
  if (id && !car) throw new Error(`Unknown car ${id}. There are: ${VEHICLES.map((v) => v.id).join(', ')}`);
  return car;
};
const wanted = option('--track') ?? 'haivan';
const everybody = carOf(option('--cars'));
const mine = carOf(option('--me')) ?? everybody;
const [level, count, seeds, human] = args;
const tracks = TRACKS.filter((t) => wanted === 'all' || t.id === wanted);
if (!tracks.length) throw new Error(`Unknown track ${wanted}. There are: ${TRACKS.map((t) => t.id).join(', ')}`);
const difficulties = (level ? [level] : ['easy', 'normal', 'hard', 'expert']) as Difficulty[];

for (const def of tracks) {
  const path = new RoadPath(def);
  for (const difficulty of difficulties) {
    for (let seed = 0; seed < Number(seeds ?? 1); seed++) {
      const drivers = Array.from({ length: Number(count ?? 7) }, (_, i) => (i * 3 + seed) % PERSONALITIES.length);
      const race = new HeadlessRace({
        difficulty, drivers, seed, path, soak: soakOf(def.weather), human: HUMANS[human as keyof typeof HUMANS], humanCar: mine,
        cars: everybody ? drivers.map(() => everybody) : drivers.map((d) => carFor(PERSONALITIES[d].id)),
      }).run(def.length / 20);
      const order = [...race.entries].sort((a, b) => a.time - b.time);
      console.log(`\n${def.id}, ${difficulty}, ${race.entries.length} cars, seed ${seed}`);
      console.log('grid driver       car        time place  top  drifts boosts  car hits (worst)  wall hits (worst)  passes  jumps  still');
      race.entries.forEach((e, i) => {
        const mine = <T extends { vehicle: number }>(l: { data: T }[]): T[] => l.map((x) => x.data).filter((x) => x.vehicle === e.car.id);
        const all = race.events.of('collision').map((c) => c.data);
        const cars = all.filter((c) => c.kind === 'vehicle' && (c.vehicle === e.car.id || c.other === e.car.id));
        const walls = all.filter((c) => c.kind === 'barrier' && c.vehicle === e.car.id);
        const worst = (l: { impact: number }[]): string => `${l.length} (${Math.max(0, ...l.map((c) => c.impact)).toFixed(1)})`;
        const passes = mine(race.events.of('reward')).filter((r) => r.kind === 'overtake').length;
        console.log(
          pad(i + 1, 3, 0), e.name.padEnd(12), e.car.spec.name.padEnd(8), pad(e.time, 6, 2), pad(order.indexOf(e) + 1, 4, 0), pad(e.top * KMH, 5, 0),
          pad(mine(race.events.of('drift:end')).length, 6, 0), pad(mine(race.events.of('boost:start')).length, 6, 0),
          worst(cars).padStart(15), worst(walls).padStart(18), pad(passes, 9, 0), pad(mine(race.events.of('jump')).length, 6, 0), pad(e.still, 6),
        );
      });
    }
  }
}
