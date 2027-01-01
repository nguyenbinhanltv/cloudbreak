import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TRACKS } from '../../src/config/GameConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { GameEventName, RawInput, VehicleTelemetry } from '../../src/core/types';
import { findPost, type Post } from '../../src/features/replay/posts';
import { APART, Recording } from '../../src/features/replay/Recording';
import { Replay } from '../../src/features/replay/Replay';
import { ReplayDirector } from '../../src/features/replay/ReplayDirector';
import { VIEWS } from '../../src/features/replay/views';
import { Sectors } from '../../src/features/telemetry/Sectors';
import { across } from '../../src/features/telemetry/TelemetryPanel';
import { RaceManager } from '../../src/racing/RaceManager';
import { restingTelemetry } from '../../src/vehicle/restingTelemetry';

const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
const STEP = 1 / 120;
const road = (id: string) => pathOf(TRACKS.find((t) => t.id === id)!);

interface Look { time: number; place: Vector3; turn: Quaternion; speed: number; rpm: number; gear: number; boost: number; spin: number; wheel: Vector3; slip: number }

const looks = (time: number, t: VehicleTelemetry): Look => ({
  time, place: t.position.clone(), turn: t.quaternion.clone(), speed: t.speed, rpm: t.rpm, gear: t.gear, boost: t.boostLevel, spin: t.wheels[2].spin,
  wheel: t.wheels[1].position.clone(), slip: t.wheels[3].slip,
});

/** Drives `seconds` with three rivals, records it, and keeps every step of two cars to compare. */
function drive(id: string, seconds: number, respawnAt = Infinity) {
  const bus = new EventBus();
  const race = new RaceManager(road(id), bus, { ...DEFAULT_SELECTION, trackId: id, mode: 'quick', opponents: 3, draw: 3 }, DEFAULT_SETTINGS, null);
  const recording = new Recording();
  const cars = race.entries.map((e) => e.vehicle.telemetry);
  const heard: GameEventName[] = [];
  bus.tap((name, payload) => {
    recording.note(race.time, name, payload);
    heard.push(name);
  });
  recording.start(cars.length);
  race.autoDrive = true;
  race.startCountdown();
  const seen: [Look, Look][] = [];
  let put = false;
  while (race.time < seconds) {
    race.fixed(STEP, idle);
    if (!put && race.time > respawnAt) {
      race.respawnPlayer();
      put = true;
    }
    recording.sample(race.time, cars);
    if (race.time >= 0) seen.push([looks(race.time, race.player.telemetry), looks(race.time, cars[0])]);
  }
  recording.close();
  return { race, bus, recording, cars, seen, heard };
}

describe('the recording of a race', () => {
  let run: ReturnType<typeof drive>;
  beforeAll(() => {
    run = drive('khaupha', 40);
  });

  it('shows every car where it was, also between two pictures', () => {
    const { recording, race, cars, seen } = run;
    let way = 0, turned = 0, speed = 0, rolled = 0, wheel = 0;
    for (const both of seen) {
      if (both[0].time > recording.to) break;
      recording.show(both[0].time, cars);
      for (const [then, now] of [[both[0], race.player.telemetry], [both[1], cars[0]]] as const) {
        way = Math.max(way, then.place.distanceTo(now.position));
        turned = Math.max(turned, then.turn.angleTo(now.quaternion));
        speed = Math.max(speed, Math.abs(then.speed - now.speed));
        rolled = Math.max(rolled, Math.abs(then.spin - now.wheels[2].spin));
        wheel = Math.max(wheel, then.wheel.distanceTo(now.wheels[1].position));
      }
    }
    expect(way).toBeLessThan(0.03);
    expect(turned).toBeLessThan(0.02);
    expect(speed).toBeLessThan(1.5);
    expect(rolled).toBeLessThan(0.8);
    expect(wheel).toBeLessThan(0.05);
  });

  it('keeps gears, boost and contact as they were at the pictures themselves', () => {
    const { recording, race, cars, seen } = run;
    for (let i = 0; i < seen.length && seen[i][0].time <= recording.to; i += 4) {
      const [then] = seen[i];
      recording.show(then.time, cars);
      const now = race.player.telemetry;
      expect([now.gear, now.boostLevel]).toEqual([then.gear, then.boost]);
      expect(now.rpm).toBeCloseTo(then.rpm, 3);
      expect(now.wheels[3].slip).toBeCloseTo(then.slip, 3);
    }
  });

  it('gives the cars back to the race untouched', () => {
    const { recording, race, cars } = run;
    race.frame(1);
    const before = looks(0, race.player.telemetry);
    recording.show(7.3, cars);
    expect(race.player.telemetry.position.distanceTo(before.place)).toBeGreaterThan(50);
    race.frame(1);
    expect(looks(0, race.player.telemetry)).toEqual(before);
  });

  it('is written over by the next race in the same memory', () => {
    const recording = new Recording();
    const car = restingTelemetry(run.race.player.spec);
    recording.start(1);
    const { floats, shorts } = recording as unknown as { floats: Float32Array; shorts: Int16Array };
    for (let k = 0; k < 3; k++) {
      recording.start(1);
      expect(recording.ready).toBe(false);
      for (let i = 0; i < 120 * 10; i++) {
        car.position.x = k * 1000 + i;
        recording.sample(i * STEP, [car]);
      }
      expect(recording.ready).toBe(true);
      recording.show(0, [car]);
      expect(car.position.x).toBe(k * 1000);
    }
    const after = recording as unknown as { floats: Float32Array; shorts: Int16Array };
    expect(after.floats === floats && after.shorts === shorts).toBe(true);
  });

  it('forgets the beginning of a race that never ends, not its end', () => {
    const recording = new Recording();
    const car = restingTelemetry(run.race.player.spec);
    recording.start(1);
    const steps = 120 * 300;
    for (let i = 0; i < steps; i++) {
      car.position.x = i * STEP;
      car.velocity.x = 1;
      recording.sample(i * STEP, [car]);
    }
    expect(recording.to - recording.from).toBeCloseTo(240 - APART, 1);
    expect(recording.to).toBeCloseTo(300, 1);
    for (const time of [recording.from, 100, 200.01, recording.to]) {
      recording.show(time, [car]);
      expect(car.position.x).toBeCloseTo(time, 2);
    }
    recording.start(0);
    recording.sample(0, []);
    expect(recording.ready).toBe(false);
  });

  it('cuts where a car was put back on the road', () => {
    const { recording, race, cars, seen } = drive('khaupha', 20, 14);
    const steps = seen.map(([me]) => me);
    let slid = 0;
    let leaps = 0;
    let before = new Vector3();
    recording.show(13, cars);
    before = race.player.telemetry.position.clone();
    for (let time = 13; time < 15; time += 1 / 240) {
      recording.show(time, cars);
      const moved = race.player.telemetry.position.distanceTo(before);
      before.copy(race.player.telemetry.position);
      if (moved > 2) leaps++;
      else slid = Math.max(slid, moved);
    }
    // Between two pictures it either drives or has leapt, once; it never flies from one place to the other.
    expect(slid).toBeLessThan(0.6);
    expect(leaps).toBe(1);
    expect(steps.length).toBeGreaterThan(0);
    expect(recording.moments.some((m) => m.name === 'respawn')).toBe(true);
  });

  it('says so only when the car is seen in its new place, whichever step it was', () => {
    for (let step = 0; step < 4; step++) {
      const { recording, race, cars } = drive('khaupha', 9, 7 + step * STEP);
      const { time } = recording.moments.find((m) => m.name === 'respawn')!;
      const { position } = race.player.telemetry;
      recording.show(time, cars);
      const there = position.clone();
      recording.show(time + APART, cars);
      expect(position.distanceTo(there)).toBeLessThan(1);
      recording.show(time - APART, cars);
      expect(position.distanceTo(there)).toBeGreaterThan(1);
    }
  });
});

describe('a replay', () => {
  it('lets everything happen once, at its time, and nothing on the bus of the game', () => {
    const { recording, race, cars, heard } = drive('ngoanmuc', 30);
    const happened: { name: GameEventName; at: number }[] = [];
    let leaps = 0;
    const director = new ReplayDirector(new PerspectiveCamera(), road('ngoanmuc'), { snap() {}, update() {} } as never);
    const replay = new Replay(recording, cars, race.player.telemetry, director, { happen: (name) => happened.push({ name, at: replay.time }), leap: () => leaps++ });
    const count = heard.length;
    let moves = 0;
    replay.onMove = () => moves++;
    for (let i = 0; i < 60 * 40 && replay.playing; i++) replay.update(1 / 60);
    expect(replay.playing).toBe(false);
    expect(replay.time).toBe(recording.to);
    const expected = recording.moments.filter((m) => m.time <= recording.to);
    expect(happened.map((e) => e.name)).toEqual(expected.map((m) => m.name));
    for (const [i, { at }] of happened.entries()) expect(at - expected[i].time).toBeLessThan(1 / 60 + 1e-6);
    expect(heard.length).toBe(count);
    expect(moves).toBeGreaterThan(1000);

    // Back to the middle: only what comes after it happens again.
    happened.length = 0;
    replay.seek(12);
    expect(leaps).toBe(1);
    replay.toggle();
    for (let i = 0; i < 60 * 3; i++) replay.update(1 / 60);
    expect(happened.length).toBe(recording.moments.filter((m) => m.time > 12 && m.time <= replay.time).length);
    // From the end it begins anew.
    replay.seek(replay.to);
    replay.playing = false;
    replay.toggle();
    expect(replay.time).toBe(replay.from);
    expect(replay.playing).toBe(true);
  });

  it('stands still when it is stopped', () => {
    const { recording, race, cars } = drive('vinhhy', 12);
    const director = new ReplayDirector(new PerspectiveCamera(), road('vinhhy'), { snap() {}, update() {} } as never);
    const replay = new Replay(recording, cars, race.player.telemetry, director, { happen() {}, leap() {} });
    for (let i = 0; i < 300; i++) replay.update(1 / 60);
    replay.toggle();
    const { time } = replay;
    replay.update(1 / 60);
    const place = race.player.telemetry.position.clone();
    for (let i = 0; i < 100; i++) replay.update(1 / 60);
    expect(replay.time).toBe(time);
    expect(race.player.telemetry.position.equals(place)).toBe(true);
  });
});

describe('the cameras beside the road', () => {
  const post: Post = { s: 0, d: 0, up: 0, until: 0 };

  it.each(['haivan', 'khaupha', 'vinhhy', 'oquyho', 'ngoanmuc', 'mapileng'])('%s: stand between the walls, ahead of the car, and see it over the road', (id) => {
    const path = road(id);
    let found = 0;
    let tried = 0;
    for (let s = 0; s < path.def.length; s += 60) {
      tried++;
      if (!findPost(path, s, tried, 45, post)) continue;
      found++;
      const side = post.d > 0 ? path.halfRight : path.halfLeft;
      expect(Math.abs(post.d)).toBeLessThan(path.lookup(side, post.s) + path.def.shoulder);
      expect(post.s).toBeGreaterThan(s + 20);
      expect(post.until - s).toBeGreaterThanOrEqual(45);
      expect(post.up).toBeGreaterThan(1);
    }
    // Even the road with the most hairpins has them for most of its length.
    expect(found / tried).toBeGreaterThan(0.6);
  });

  it('always have the car in the picture, whatever is asked for', () => {
    const { recording, race, cars } = drive('ngoanmuc', 45);
    const camera = new PerspectiveCamera(50, 16 / 9, 0.35, 4000);
    const path = road('ngoanmuc');
    const chase = { snap() {}, update() {} };
    const director = new ReplayDirector(camera, path, chase as never);
    const replay = new Replay(recording, cars, race.player.telemetry, director, { happen() {}, leap() {} });
    const shots = new Set<string>();
    const point = new Vector3();
    for (const view of VIEWS) {
      replay.seek(replay.from);
      replay.view = view;
      if (!replay.playing) replay.toggle();
      for (let i = 0; i < 60 * 44; i++) {
        replay.update(1 / 60);
        shots.add(director.shot);
        if (director.shot !== 'road') continue;
        point.copy(race.player.telemetry.position).project(camera);
        expect(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && point.z < 1, `${view} ${replay.time.toFixed(2)}`).toBe(true);
        expect(camera.fov).toBeGreaterThan(12);
        expect(camera.fov).toBeLessThan(59);
      }
      if (view !== 'auto' && view !== 'road') expect(director.shot).toBe(view);
    }
    expect([...shots].sort()).toEqual(['chase', 'nose', 'road']);
  });
});

describe('driving data', () => {
  it('tells what each stretch of the road has cost, not the sum', () => {
    const sectors = new Sectors();
    expect(sectors.pass({ time: 15, delta: 0.5 })).toEqual({ time: 15, delta: 0.5 });
    const second = sectors.pass({ time: 31, delta: 0.2 });
    expect(second.time).toBe(16);
    expect(second.delta).toBeCloseTo(-0.3);
    expect(sectors.pass({ time: 40, delta: null })).toEqual({ time: 9, delta: null });
    sectors.restart();
    expect(sectors.pass({ time: 14, delta: null })).toEqual({ time: 14, delta: null });
  });

  it('shows the force of a bend and of the brakes inside its circle', () => {
    expect(across(0)).toBe(0.5);
    expect(across(9.81)).toBeCloseTo(0.7);
    expect(across(-500)).toBe(0);
    expect(across(500)).toBe(1);
  });
});
