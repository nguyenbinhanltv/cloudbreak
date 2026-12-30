import { expect, it } from 'vitest';
import { HaiVan } from '../../src/tracks/HaiVan';
import { createRandom } from '../../src/world/road/noise';
import { bench, DEG, DT, overshoot } from '../../tools/sim-kit';

/** Somebody who does anything at any time, for five simulated minutes on the real track. */
it.each([1, 2, 3])('survives five minutes of random input, no. %i', (seed) => {
  const random = createRandom(seed);
  const { car, path, run } = bench(HaiVan, {}, 0.4);
  const p = car.physics;
  const input = { throttle: 1, brake: 0, steer: 0, drift: false, nitro: false };
  let next = 0;
  let out = -Infinity;
  let leap = 0;
  let below = 0;
  let rate = 0;
  let slip = 0;
  let calm = 0;
  let waiting = 0;
  let longest = 0;
  let travel = 0;
  let s = p.s;
  let v = 0;
  run(300, () => input, (t) => {
    if (t > next) {
      next = t + 0.05 + random() * random() * 2.2;
      input.throttle = random() < 0.75 ? 1 : random();
      input.brake = random() < 0.15 ? 1 : 0;
      input.steer = random() < 0.25 ? 0 : random() < 0.6 ? Math.sign(random() - 0.5) : random() * 2 - 1;
      input.drift = random() < 0.35;
      input.nitro = random() < 0.3;
      if (random() < 0.05) car.setEnergy(100);
    }
    const all = p.x + p.y + p.z + p.yaw + p.speed + p.slopeF + p.slopeR + p.s + p.d + car.suspension.heave + car.nitro.energy + p.gearbox.rpm;
    if (!Number.isFinite(all)) throw new Error(`not a number after ${t} s`);
    out = Math.max(out, overshoot(path, car));
    // The step went at the speed from before it: a wall may have taken most of that at its end.
    leap = Math.max(leap, Math.abs(p.s - s) - Math.max(v, p.speed) * DT * 1.35);
    s = p.s;
    v = p.speed;
    travel += p.speed * DT;
    below = Math.min(below, ...p.wheelGap);
    rate = Math.max(rate, Math.abs(p.yawRate));
    calm = p.scraping > 0 ? 0 : calm + DT;
    if (calm > 1.2 && p.speed > 8) slip = Math.max(slip, Math.abs(p.slip) * DEG);
    waiting = p.speed < 1.5 && input.throttle > 0.5 && !input.brake ? waiting + DT : 0;
    longest = Math.max(longest, waiting);
    // Back to the start from the finish line, or when it has turned round and arrived there.
    if (p.s > HaiVan.length || p.s < -60) {
      car.reset(0, 0);
      s = p.s;
    }
  });
  expect(out).toBeLessThan(0.02);
  expect(leap).toBeLessThan(0.12);
  expect(below).toBeGreaterThan(-0.02);
  // A wall that nearly stops a sliding car leaves it turning on the spot for a moment.
  expect(rate).toBeLessThan(3.6);
  expect(slip).toBeLessThan(32);
  expect(longest).toBeLessThan(4);
  expect(travel).toBeGreaterThan(2000);
});
