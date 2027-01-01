import { expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { soakOf } from '../../src/config/WeatherPresets';
import { RacingLine } from '../../src/racing/RacingLine';
import { VehicleController } from '../../src/vehicle/VehicleController';
import { RoadPath } from '../../src/world/RoadPath';
import { bench, circleTrack, DT, HUMANS, KMH, launch, soloLap } from '../../tools/sim-kit';

/** Nobody may be quicker by letting the barriers do what brakes and tyres are for. */
it.each(VEHICLES.map((spec) => [spec.name, spec] as const))('%s is quicker with brakes than along the walls, on every road', (_, spec) => {
  let won = 0;
  for (const def of TRACKS) {
    const path = new RoadPath(def);
    const soak = soakOf(def.weather);
    const line = new RacingLine(path, spec, soak);
    // The mean of three pairs of hands: one lap alone holds too much luck.
    const lap = (human: (typeof HUMANS)['good'], flat = false, hands = [0.15, 0.18, 0.21]): number =>
      hands.reduce((sum, reaction) => sum + soloLap(path, spec, { ...human, assist: 0.35, flat, reaction }, soak, line) / hands.length, 0);
    let flat = lap(HUMANS.good, true);
    let driven = lap(HUMANS.excellent);
    // Laps along the walls differ by a second and more, and every processor rounds in its own way: where it is close, 64 pairs decide.
    if (flat < driven + 3) {
      const many = Array.from({ length: 64 }, (_, i) => 0.14 + i * 0.00125);
      [flat, driven] = [lap(HUMANS.good, true, many), lap(HUMANS.excellent, false, many)];
    }
    expect(flat, `${def.id}: ${driven.toFixed(1)} s with brakes`).toBeGreaterThan(driven + 0.5);
    won += flat - lap(HUMANS.good);

    // The throttle and nothing else, with the steering help as it is set at first.
    const { car, run } = bench(def, { spec, s: -5.5, d: -2.9, energy: 30 });
    const controls = { autoAccelerate: false, steerAssist: 0.35, touchOpacity: 1, touch: null };
    const hands = new VehicleController(car, path);
    const raw = { throttle: 1, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
    const lazy = run(240, () => hands.update(DT, raw, controls), () => car.physics.s < def.length);
    expect(lazy, `${def.id}, throttle only`).toBeGreaterThan(def.medals.silver);
    // It gets there all the same.
    expect(lazy, `${def.id}, throttle only`).toBeLessThan(2 * def.medals.bronze);
  }
  // Seen over the six roads, brakes pay for a driver who is merely good as well.
  expect(won / TRACKS.length).toBeGreaterThan(2);
});

it('a wall on the outside of a bend slows a car to less than its tyres could do, and lets it go', () => {
  for (const spec of VEHICLES) for (const dir of ['L', 'R'] as const) {
    const out = dir === 'L' ? 1 : -1;
    const { car, run } = bench(circleTrack(40, dir), { spec, s: 300, d: 4 * out, speed: 50 });
    launch(car, 0, 50);
    run(2.5, () => ({ throttle: 1 }));
    // About 95 km/h is what the tyres hold round 45 m.
    expect(car.physics.speed * KMH, spec.name).toBeLessThan(85);
    expect(car.physics.speed * KMH, spec.name).toBeGreaterThan(40);
    // Steering away is enough: off the wall, and faster than it was along it.
    const leaning = car.physics.speed;
    run(1.5, () => ({ throttle: 1, steer: -out }));
    expect(car.physics.scraping, spec.name).toBe(0);
    expect(car.physics.speed, spec.name).toBeGreaterThan(leaning + 3);
  }
});
