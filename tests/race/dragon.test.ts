import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { en } from '../../src/i18n/en';
import { vi } from '../../src/i18n/vi';
import { DRAGON, DragonRun, SCALES, type Spot } from '../../src/racing/dragon';
import { AVALANCHE, layOut, POINTS, SnowHunt } from '../../src/racing/SnowHunt';
import { SNOW_KINDS } from '../../src/racing/snowKinds';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { RoadPath, type RoadCoord } from '../../src/world/RoadPath';
import { DT, Recorder } from '../../tools/sim-kit';

const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);
/** Half a body, as thick as it is anywhere. */
const THICK = 1.3;
/** The highest car, with a hat on. */
const CAR = 2;

/** Drives the car at one speed and looks at the dragon in every picture. */
function pass(from: number, to: number, speed: number, look: (dragon: DragonRun, s: number, news: string | null) => void): DragonRun {
  const dragon = new DragonRun(path, AVALANCHE.ends);
  for (let s = from; s < to; s += speed * DT) look(dragon, s, dragon.update(DT, s, s + 2.3, speed, false));
  return dragon;
}

/** Its body as the picture shows it: points every metre behind the head. */
function body(dragon: DragonRun): Spot[] {
  return Array.from({ length: DRAGON.length + 1 }, (_, back) => {
    const at = { x: 0, y: 0, z: 0 };
    dragon.course.spot(dragon.head - back, at);
    return at;
  });
}

describe('the dragon under the snow', () => {
  it('can be driven through at every speed between a walk and the fastest car', () => {
    for (const kmh of [30, 50, 80, 110, 140, 180, 220, 260]) {
      const news: string[] = [];
      pass(DRAGON.gate - 420, DRAGON.gate + 60, kmh / 3.6, (_, __, what) => what && news.push(what));
      expect(news, `${kmh} km/h`).toEqual(['leaps', 'gate']);
    }
  });

  it('stands over the road like a gate: high enough for a car, and low enough to be seen', () => {
    for (const kmh of [60, 110, 140, 200]) {
      let top = 0;
      let seen = 0;
      pass(DRAGON.gate - 420, DRAGON.gate + 30, kmh / 3.6, (dragon, s) => {
        if (dragon.act !== 'leaps') return;
        const road = { x: 0, y: 0, z: 0 };
        for (const p of body(dragon)) {
          // Where it is above the road, the car fits below it.
          for (let d = -4.5; d <= 4.5; d += 1.5) {
            path.toWorld(DRAGON.gate, d, road);
            if (Math.hypot(p.x - road.x, p.z - road.z) < 1.2) {
              expect(p.y - road.y - THICK).toBeGreaterThan(CAR);
              top = Math.max(top, p.y - road.y);
            }
          }
        }
        // For a second and more its head is in the air in front of the driver.
        if (s < DRAGON.gate - 12 && dragon.head > dragon.course.to(4)) seen += DT;
      });
      expect(top).toBeLessThan(11);
      expect(seen, `${kmh} km/h`).toBeGreaterThan(1);
    }
  });

  it('swims beside the road and never on it, before the eyes of the driver', () => {
    for (const [from, side] of [[DRAGON.first, -1], [DRAGON.again, 1]] as const) {
      for (const kmh of [90, 140, 200]) {
        let before = 0;
        pass(from - 5, from + 190, kmh / 3.6, (dragon, s) => {
          if (dragon.act !== 'swims') return;
          const edge = { x: 0, y: 0, z: 0 };
          const at = { s: 0, d: 0 };
          for (const p of body(dragon)) {
            path.project(p.x, p.z, s, at as RoadCoord);
            const half = path.lookup(side < 0 ? path.halfLeft : path.halfRight, at.s);
            path.toWorld(at.s, side * half, edge);
            if (p.y > edge.y - THICK) expect(side * at.d).toBeGreaterThan(half + 0.5);
            if (p.y > edge.y + 1 && at.s > s + 8 && at.s < s + 60) before++;
          }
        });
        expect(before, `${from} at ${kmh} km/h`).toBeGreaterThan(200);
      }
    }
  });

  it('is not there for somebody who is put back on the road behind it', () => {
    const dragon = new DragonRun(path, AVALANCHE.ends);
    dragon.update(DT, 100, 102, 30, false);
    expect(dragon.update(DT, DRAGON.gate + 300, DRAGON.gate + 302, 30, false)).toBeNull();
    expect(dragon.act).toBe('sleeps');
  });

  it('leaves nothing of itself over the road when it has gone', () => {
    const dragon = pass(300, AVALANCHE.wakes - 20, 36, () => undefined);
    expect(dragon.act).toBe('sleeps');
  });
});

describe('the dragon in a run', () => {
  function run(seed: number, kind: (typeof SNOW_KINDS)[number], start = 0) {
    const events = new Recorder();
    const car = new Vehicle({ id: 0, isPlayer: true, spec: VEHICLES[0], path, events, wetnessAt: () => 0 });
    car.reset(start, 0, 0);
    const hunt = new SnowHunt(path, events, car, seed, () => 30, () => 0.4, kind);
    let time = 0;
    /** On the left, where no slide comes down. `each`: after every step. */
    const drive = (to: number, speed = 36, each: () => void = () => undefined): void => {
      for (let s = car.physics.s; s < to; s += speed * DT) {
        time += DT;
        car.reset(s, -4.2, speed);
        hunt.update(DT, time);
        each();
      }
    };
    const phases = (): string[] => events.of('snow:dragon').map((e) => e.data.phase);
    return { hunt, car, drive, phases };
  }

  it('brings the same points to everybody, whatever the chain is', () => {
    const { hunt, drive, phases } = run(7, 'first', DRAGON.gate - 300);
    hunt.snapshot.multiplier = 4;
    const points: number[] = [];
    drive(DRAGON.gate + 5, 36, () => points.push(hunt.snapshot.points));
    expect(phases()).toEqual(['leaps', 'gate']);
    const steps = points.map((p, i) => p - (points[i - 1] ?? 0));
    expect(steps.filter((step) => step === POINTS.gate)).toHaveLength(1);
    expect(Math.max(...steps)).toBe(POINTS.gate);
    expect(hunt.results(100).gate).toBe(true);
    expect(hunt.results(100).scale).toBe(false);
  });

  it('leaves a scale for whoever has got away, and the car cannot miss it', () => {
    for (const kind of SNOW_KINDS) {
      const { hunt, car, drive, phases } = run(11, kind, AVALANCHE.wakes - 10);
      drive(AVALANCHE.ends + 5);
      expect(phases(), kind).toEqual(['leaves']);
      // On the very edge of the road.
      const { scale } = hunt.dragon;
      for (let s = car.physics.s; s < scale.s + 5; s += 36 * DT) {
        car.reset(s, 4.2, 36);
        hunt.update(DT, 90);
      }
      expect(phases(), kind).toEqual(['leaves', 'scale']);
      expect(Math.abs(scale.d - 4.2)).toBeLessThan(0.5);
      expect(hunt.results(100).scale).toBe(true);
    }
  });

  it('keeps nothing for somebody it has buried', () => {
    const { hunt, drive, phases } = run(11, 'first', AVALANCHE.wakes - 10);
    drive(AVALANCHE.wakes + 300, 36);
    drive(AVALANCHE.wakes + 420, 7);
    drive(AVALANCHE.ends + 300, 36);
    expect(hunt.results(100).avalanche).toBe('buried');
    expect(phases()).toEqual([]);
    expect(hunt.results(100).scale).toBe(false);
  });

  it('does not change what lies on the road', () => {
    const { hunt, drive } = run(5, 'first');
    drive(DRAGON.gate + 50);
    expect(hunt.piles.map(({ s, d, kind }) => [s, d, kind])).toEqual(layOut(path, 5, 'first').piles.map(({ s, d, kind }) => [s, d, kind]));
  });

  it('has its words in both languages', () => {
    for (const { snow } of [en, vi]) {
      expect(snow.dragon.scale(3, SCALES)).toContain('3/7');
      for (const words of Object.values(snow.dragon)) expect(typeof words === 'string' ? words : words(1, SCALES)).not.toBe('');
    }
  });
});
