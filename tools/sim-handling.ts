/** Prints the handling numbers of a car: `npx tsx tools/sim-handling.ts [car id]`, the SAO LA without one. */
import { VEHICLES } from '../src/config/VehicleConfig';
import { bench, circleTrack, DEG, keepSpeed, KMH, launch, pad, testTrack } from './sim-kit';

const spec = VEHICLES.find((v) => v.id === (process.argv[2] ?? VEHICLES[0].id));
if (!spec) throw new Error(`There are: ${VEHICLES.map((v) => v.id).join(', ')}`);
const line = (name: string, ...values: (string | number)[]): void => console.log(name.padEnd(34), values.map((v) => pad(v, 8)).join(' '));

// --- Straight line ---
{
  const b = bench(testTrack({ length: 9000 }), { spec });
  const marks = [50, 100, 150, 200, 225];
  const times: number[] = [];
  let quarter = 0;
  b.run(60, () => ({ throttle: 1 }), (t) => {
    const v = b.car.physics.speed * KMH;
    if (times.length < marks.length && v >= marks[times.length]) times.push(t);
    if (!quarter && b.car.physics.s >= 400) quarter = t;
  });
  line('0-50/100/150/200/225 km/h, s', ...times.map((t) => t.toFixed(2)));
  line('400 m, s / top speed, km/h', quarter.toFixed(2), b.car.physics.speed * KMH);
  const full = bench(testTrack({ length: 9000 }), { spec, speed: 60, energy: 100 });
  const levels: string[] = [];
  let level = 0;
  let top = 0;
  const lasted = full.run(8, () => ({ throttle: 1, nitro: true }), (t) => {
    const l = full.car.nitro.level;
    if (l > level) { levels.push(`${l}@${t.toFixed(2)}s`); level = l; }
    top = Math.max(top, full.car.physics.speed);
    return l > 0;
  });
  line('boost from 216 km/h, full tank', ...levels, `${lasted.toFixed(2)}s`, top * KMH);
  const endless = [1, 2, 3].map((l) => {
    const e = bench(testTrack({ length: 9000 }), { spec, speed: 60 });
    e.car.setEnergy([20, 60, 100][l - 1]);
    let v = 0;
    e.run(20, () => ({ throttle: 1, nitro: true }), () => {
      e.car.setEnergy([20, 60, 100][l - 1]);
      v = e.car.physics.speed * KMH;
    });
    return v;
  });
  line('boost top speeds, km/h', ...endless);
  for (const from of [100, 200]) {
    const s = bench(testTrack({ length: 9000 }), { spec, speed: from / KMH });
    const t = s.run(12, () => ({ brake: 1 }), () => s.car.physics.speed > 0.1);
    line(`brake ${from}-0 km/h, s / m`, t.toFixed(2), s.car.physics.s);
  }
}

// --- Steady cornering: hold full lock at constant speed, measure the radius, slip and yaw ripple ---
console.log('\nspeed        plain: g    radius  slip   | drift: g  radius  slip deg  ripple | speed lost per s');
for (const kmh of [60, 100, 130, 160, 200, 230]) {
  const v = kmh / KMH;
  const cells: string[] = [];
  for (const drift of [false, true]) {
    if (drift && kmh < 80) continue;
    const b = bench(testTrack({ length: 3000, half: 900 }), { spec, s: 400, speed: v });
    const car = b.car.physics;
    let yaw = 0, slip = 0, n = 0, lo = Infinity, hi = -Infinity, lost = 0;
    b.run(3.2, () => ({ throttle: 0.6, steer: -1, drift }), (t) => {
      // Constant speed: put back what the corner costs and count it.
      if (t > 1.7) {
        yaw += (car.use * car.grip) / 9.81; slip += car.slip * DEG; n++;
        lo = Math.min(lo, car.slip * DEG); hi = Math.max(hi, car.slip * DEG);
      }
      lost += v - car.speed;
      keepSpeed(b.car, v);
    });
    const g = yaw / n;
    cells.push(pad(g, 9, 2), pad((v * v) / (g * 9.81), 8, 0), pad(slip / n, 7), drift ? pad(hi - lo, 7, 2) : '', pad(lost / 3.2, 7));
  }
  console.log(pad(kmh, 5, 0), 'km/h', cells.join(' '));
}

// --- A drift from entry to recovery ---
console.log('\ndrift entry/exit: km/h, time to 10 deg, max deg, speed after 2 s, recovery to 4 deg after release, path turned after release');
for (const kmh of [90, 120, 150, 180, 210, 230]) {
  const b = bench(testTrack({ length: 3000, half: 900 }), { spec, s: 400, speed: kmh / KMH });
  const car = b.car.physics;
  let ten = 0, peak = 0;
  b.run(2, () => ({ throttle: 1, steer: -1, drift: true }), (t) => {
    const a = Math.abs(car.slip) * DEG;
    if (!ten && a >= 10) ten = t;
    peak = Math.max(peak, a);
  });
  const after = car.speed * KMH;
  const course = car.yaw - car.slip;
  let back = 0, over = 0;
  b.run(1.5, () => ({ throttle: 1 }), (t) => {
    const a = car.slip * DEG;
    if (!back && Math.abs(a) < 4) back = t;
    if (back) over = Math.min(over, a);
  });
  line(`${kmh}`, ten.toFixed(2), peak, after, back.toFixed(2), (car.yaw - car.slip - course) * DEG, `under ${over.toFixed(1)}`);
}

// --- Walls ---
console.log('\nwall ride and glancing hits');
for (const angle of [5, 10, 20, 35, 60, 90]) {
  const b = bench(testTrack({ length: 3000 }), { spec, s: 300, d: 0, speed: 45 });
  const car = b.car.physics;
  launch(b.car, -angle, 45);
  let hit = 0;
  b.run(1.6, () => ({ throttle: 1 }), () => { hit = Math.max(hit, car.impact); });
  line(`hit at 162 km/h, ${angle} deg`, `${(car.speed * KMH).toFixed(0)} km/h`, `impact ${hit.toFixed(1)}`, `yaw ${(car.roadAngle * DEG).toFixed(1)}`, `d ${car.d.toFixed(2)}`);
}
{
  const b = bench(circleTrack(120, 'R'), { spec, s: 0, d: -6, speed: 60 });
  const car = b.car.physics;
  const v: string[] = [];
  b.run(6, () => ({ throttle: 1 }), (t) => { if (Math.abs(t % 1) < 0.005) v.push((car.speed * KMH).toFixed(0)); });
  line('riding the outer wall, R 120', ...v);
}
