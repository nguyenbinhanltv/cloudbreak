/**
 * Checks a circuit and drives it without a screen.
 *   npx tsx tools/check-track.ts <Name of the file in src/tracks, e.g. MaPiLeng> [plan.svg] [--car trisao]
 * Prints broken rules, the road every 100 m, all bends with the speed a good driver carries through them, races of the
 * computer drivers and of a keyboard player, and writes a plan and a profile of the road when a file name is given.
 */
import { writeFileSync } from 'node:fs';
import { VEHICLES } from '../src/config/VehicleConfig';
import type { Difficulty } from '../src/core/types';
import { PERSONALITIES } from '../src/racing/OpponentAI';
import { RacingLine } from '../src/racing/RacingLine';
import type { TrackDefinition } from '../src/tracks/types';
import { RoadPath } from '../src/world/RoadPath';
import { HeadlessRace, HUMANS, KMH, pad } from './sim-kit';
import { trackProblems } from './track-rules';

const args = process.argv.slice(2);
const at = args.indexOf('--car');
const carId = at < 0 ? VEHICLES[0].id : args.splice(at, 2)[1];
const car = VEHICLES.find((v) => v.id === carId);
if (!car) throw new Error(`No car "${carId}". There are: ${VEHICLES.map((v) => v.id).join(', ')}`);
const [name, picture] = args;
const def = Object.values(await import(`../src/tracks/${name}.ts`)).find((v) => (v as TrackDefinition)?.bends) as TrackDefinition;
const path = new RoadPath(def);
const problems = trackProblems(def, path);
console.log(problems.length ? `BROKEN RULES\n  ${problems.join('\n  ')}` : 'all rules kept');

const deg = 180 / Math.PI;
console.log('\n    s      x      y      z  heading  radius  grade  width  zone');
for (let s = Math.ceil(path.sMin / 100) * 100; s <= path.sMax; s += 100) {
  const q = path.sampleAt(s);
  const r = Math.abs(q.curvature) > 1e-4 ? `${(1 / Math.abs(q.curvature)).toFixed(0)}${q.curvature > 0 ? 'L' : 'R'}` : '-';
  console.log(pad(s, 5, 0), pad(q.x, 6, 0), pad(q.y, 6, 1), pad(q.z, 6, 0), pad(q.heading * deg, 8, 0), pad(r, 7), pad(q.grade * 100, 6, 1), pad(q.halfLeft + q.halfRight, 6, 1), ` ${path.zoneAt(s).id}`);
}
const line = new RacingLine(path, car);
const limits = line.limits({ corner: 0.9, brake: 0.8 });
console.log('\nbends: from-to, radius, turn, slowest speed on the line');
for (const b of def.bends) {
  let slow = Infinity;
  for (let s = b.from; s <= b.to; s += 2) slow = Math.min(slow, line.read(limits, s));
  const turn = Math.abs(path.lookup(path.heading, b.to) - path.lookup(path.heading, b.from)) * deg;
  console.log(`${pad(b.from, 5, 0)}-${pad(b.to, 4, 0)} ${b.dir} R${b.radius}${b.radiusEnd ? `>${b.radiusEnd}` : ''}`.padEnd(24), `${turn.toFixed(0)} deg`.padStart(8), `${(slow * KMH).toFixed(0)} km/h`.padStart(9));
}
console.log(`\nraces, all in the ${car.name}: seven computer drivers, then a keyboard player of each kind alone (seconds)`);
for (const difficulty of ['easy', 'normal', 'hard', 'expert'] as Difficulty[]) {
  const race = new HeadlessRace({ difficulty, drivers: [0, 1, 2, 3, 4, 5, 6].map((i) => i % PERSONALITIES.length), cars: Array.from({ length: 7 }, () => car), path, lines: [[car, line]] }).run(260);
  const times = race.entries.map((e) => e.time);
  const hits = race.events.of('collision').map((c) => c.data);
  console.log(`${difficulty.padEnd(7)} ${Math.min(...times).toFixed(1)} to ${Math.max(...times).toFixed(1)}   car hits ${hits.filter((h) => h.kind === 'vehicle').length}, wall hits ${hits.filter((h) => h.kind === 'barrier').length} (worst ${Math.max(0, ...hits.map((h) => h.impact)).toFixed(1)}), passes ${race.events.of('reward').filter((r) => r.data.kind === 'overtake').length}, longest standstill ${Math.max(...race.entries.map((e) => e.still)).toFixed(1)}, top ${(Math.max(...race.entries.map((e) => e.top)) * KMH).toFixed(0)} km/h`);
}
for (const [skill, human] of Object.entries(HUMANS)) {
  const race = new HeadlessRace({ difficulty: 'normal', drivers: [], humanCar: car, path, lines: [[car, line]], human }).run(260);
  const walls = race.events.of('collision').length;
  const drift = race.events.of('drift:end').length;
  console.log(`${skill.padEnd(9)} ${race.entries[0].time.toFixed(1)}   wall hits ${walls}, drifts ${drift}, average ${((def.length / race.entries[0].time) * KMH).toFixed(0)} km/h`);
}

if (picture) {
  const xs = Array.from(path.x);
  const zs = Array.from(path.z);
  const x0 = Math.min(...xs) - 60;
  const z0 = Math.min(...zs) - 60;
  const w = Math.max(...xs) + 60 - x0;
  const h = Math.max(...zs) + 60 - z0;
  const y0 = Math.min(...path.y);
  const y1 = Math.max(...path.y);
  const unit = Math.max(w, h) / 1000;
  const colours = ['#1b7f4b', '#c0392b', '#2467b3', '#d68910', '#7d3c98', '#117a8b', '#a04000', '#5d6d7e', '#b7950b'];
  const parts: string[] = [];
  const text = (x: number, y: number, t: string, size = 11): string => `<text x="${x}" y="${y}" font-size="${size * unit}" font-family="sans-serif" fill="#222">${t}</text>`;
  const strip = h + 40 * unit;
  const tall = 220 * unit;
  def.zones.forEach((z, k) => {
    const c = colours[k % colours.length];
    const plan: string[] = [];
    const profile: string[] = [];
    for (let s = z.from; s <= z.to; s += 4) {
      const i = Math.min(path.count - 1, Math.round(s - path.sMin));
      plan.push(`${(path.x[i] - x0).toFixed(1)},${(path.z[i] - z0).toFixed(1)}`);
      profile.push(`${(((s - path.sMin) / (path.sMax - path.sMin)) * w).toFixed(1)},${(strip + tall - ((path.y[i] - y0) / Math.max(1, y1 - y0)) * tall * 0.85).toFixed(1)}`);
    }
    parts.push(`<polyline points="${plan.join(' ')}" fill="none" stroke="${c}" stroke-width="${Math.max(13, 5 * unit)}"/>`, `<polyline points="${profile.join(' ')}" fill="none" stroke="${c}" stroke-width="${4 * unit}"/>`, text(6 * unit, (16 + k * 15) * unit, `${z.from}-${z.to} ${z.name.en}`, 12).replace('#222', c));
  });
  for (let s = 0; s <= path.sMax; s += 100) {
    const i = Math.round(s - path.sMin);
    const side = path.heading[i];
    parts.push(text(path.x[i] - x0 + Math.cos(side) * 16, path.z[i] - z0 - Math.sin(side) * 16, `${s} (${path.y[i].toFixed(0)})`, 9));
  }
  parts.push(text(0, strip + tall + 16 * unit, `height ${y0.toFixed(0)} to ${y1.toFixed(0)} m; plan ${w.toFixed(0)} x ${h.toFixed(0)} m, north up`, 12));
  writeFileSync(picture, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(0)} ${(strip + tall + 30 * unit).toFixed(0)}" width="1100"><rect width="100%" height="100%" fill="#fff"/>${parts.join('')}</svg>`);
}
