import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { BoostLevel, RawInput, VehicleTelemetry } from '../../src/core/types';
import { LiveDelta } from '../../src/features/ghost/LiveDelta';
import { MARK, pack, unpack } from '../../src/features/ghost/pack';
import { RunRecorder } from '../../src/features/ghost/RunRecorder';
import { GhostRecorder, GhostRun } from '../../src/racing/Ghost';
import { RaceManager } from '../../src/racing/RaceManager';
import { RoadPath } from '../../src/world/RoadPath';
import { createRandom } from '../../src/world/road/noise';

const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
const plain = [1, 1, 0, 0];

describe('packed rows', () => {
  it('come back as they were, whatever is in them', () => {
    const random = createRandom(4);
    for (const size of [1, 9, 4000, 8_000_000]) {
      const rows = Int32Array.from({ length: 400 * 4 }, () => Math.round((random() - 0.5) * size));
      for (const count of [1, 2, 3, 400]) {
        const back = unpack(pack(rows, count, plain), plain, 400)!;
        expect(back.count).toBe(count);
        expect(back.rows).toEqual(rows.slice(0, count * 4));
      }
    }
  });

  it('are refused when damaged, cut off, too long or foreign', () => {
    const random = createRandom(7);
    const rows = Int32Array.from({ length: 300 * 4 }, (_, i) => Math.round(400 * Math.sin(i / 40) + 9 * random()));
    const text = pack(rows, 300, plain);
    expect(unpack(text, plain, 299)).toBeNull();
    for (const bad of ['', MARK, 'AAAA', `${MARK}%%%`, text.slice(MARK.length), text.slice(0, text.length >> 1)]) expect(unpack(bad, plain, 400), bad.slice(0, 20)).toBeNull();
    for (let k = 0; k < 200; k++) {
      const at = MARK.length + Math.floor(random() * (text.length - MARK.length - 8));
      const other = text[at] === 'A' ? 'B' : 'A';
      const back = unpack(text.slice(0, at) + other + text.slice(at + 1), plain, 400);
      // The very last bits only fill the text up. Nothing else gets through.
      if (back) expect(back.rows).toEqual(rows);
    }
  });
});

/** The computer drives alone, and both recorders write it down. */
function drive(id: string) {
  const def = TRACKS.find((t) => t.id === id)!;
  const path = new RoadPath(def);
  const race = new RaceManager(path, new EventBus(), { ...DEFAULT_SELECTION, trackId: id, mode: 'timeTrial', opponents: 0 }, DEFAULT_SETTINGS, null);
  race.autoDrive = true;
  race.startCountdown();
  const small = new RunRecorder();
  small.start();
  const large = new GhostRecorder();
  const seen: { time: number; s: number; place: Vector3; steer: number; brake: number; boost: BoostLevel; turn: Quaternion }[] = [];
  while (race.finishTime === null) {
    race.fixed(1 / 120, idle);
    if (race.time < 0) continue;
    const { telemetry: t } = race.player;
    small.sample(race.time, t.position, t.quaternion, t);
    large.sample(race.time, t.position, t.quaternion);
    seen.push({ time: race.time, s: t.s, place: t.position.clone(), turn: t.quaternion.clone(), steer: t.steerAngle, brake: t.brake, boost: t.boostLevel });
  }
  return { path, race, seen, small, large };
}

describe.each(['haivan', 'oquyho'])('a run over %s', (id) => {
  const { path, race, seen, small, large } = drive(id);
  const text = small.encode();
  const run = GhostRun.decode(text)!;

  it('takes a fifth of the room, and is as true as before', () => {
    expect(text.length).toBeLessThan(large.encode().length / 5);
    expect(run.duration).toBeCloseTo(race.finishTime!, 0);
    const p = new Vector3();
    const q = new Quaternion();
    const old = GhostRun.decode(large.encode())!;
    const p0 = new Vector3();
    const q0 = new Quaternion();
    for (let t = 0; t < run.duration; t += 0.173) {
      const speed = run.at(t, p, q);
      expect(Math.abs(speed - old.at(t, p0, q0))).toBeLessThan(0.5);
      expect(p.distanceTo(p0)).toBeLessThan(0.02);
      expect(q.angleTo(q0)).toBeLessThan(0.002);
    }
  });

  it('knows how the car was steered, when it braked and when it boosted', () => {
    const out = { steerAngle: 0, brake: false, boostLevel: 0, drifting: false };
    let brakes = 0;
    let boosts = 0;
    for (let i = 12; i < seen.length - 12; i += 12) {
      const { time, steer, brake, boost } = seen[i - 1];
      if (Math.abs(time / 0.1 - Math.round(time / 0.1)) > 1e-3) continue;
      expect(run.doings(time, out)).toBe(true);
      expect(out.steerAngle).toBeCloseTo(steer, 1);
      expect(out.brake).toBe(brake > 0.1);
      expect(out.boostLevel).toBe(boost);
      brakes += Number(out.brake);
      boosts += Number(out.boostLevel > 0);
    }
    expect(brakes).toBeGreaterThan(0);
    expect(boosts).toBeGreaterThan(0);
    // A recording of an older version drives as well, only without them.
    expect(GhostRun.decode(large.encode())!.doings(10, out)).toBe(false);
  });

  it('the gap to itself is nothing, all the way', () => {
    const delta = new LiveDelta();
    delta.start(run, path);
    let told = 0;
    for (const { s, time } of seen) {
      const gap = delta.at(s, time);
      if (gap === null) continue;
      told++;
      expect(Math.abs(gap)).toBeLessThan(0.03);
    }
    expect(told / seen.length).toBeGreaterThan(0.97);
    // Another run begins at the start again.
    delta.start(run, path);
    const later = seen[Math.floor(seen.length / 2)];
    expect(delta.at(later.s, later.time + 1.5)).toBeCloseTo(1.5, 1);
    // Whoever is put back loses time, and does not win any by driving the same road again.
    expect(delta.at(later.s - 40, later.time + 3)).toBeCloseTo(3, 1);
    expect(delta.at(path.sMax + 50, 999)).toBeNull();
  });
});

describe('the recorder', () => {
  const car = { steerAngle: 0, brake: 0, boostLevel: 0, drifting: false } as VehicleTelemetry;
  it('can be used again, and stops after ten minutes', () => {
    const recorder = new RunRecorder();
    const q = new Quaternion();
    for (let t = 0; t < 700; t += 0.1) recorder.sample(t, new Vector3(t, 0, 0), q, car);
    expect(GhostRun.decode(recorder.encode())!.duration).toBeCloseTo(600, 0);
    recorder.start();
    for (let t = 0; t < 5; t += 1 / 120) recorder.sample(t, new Vector3(0, t, 0), q, car);
    const run = GhostRun.decode(recorder.encode())!;
    expect(run.duration).toBeCloseTo(5, 0);
    expect(run.place(20, new Vector3()).y).toBeCloseTo(2, 1);
  });

  it('writes a turn all the way round without a jump', () => {
    const recorder = new RunRecorder();
    const up = new Vector3(0, 1, 0);
    const attitude = (t: number): Quaternion => {
      const q = new Quaternion().setFromAxisAngle(up, t);
      // As a matrix would give it: always the half with a positive w.
      return q.w < 0 ? q.set(-q.x, -q.y, -q.z, -q.w) : q;
    };
    for (let t = 0; t < 20; t += 1 / 120) recorder.sample(t, new Vector3(), attitude(t), car);
    const run = GhostRun.decode(recorder.encode())!;
    const q = new Quaternion();
    for (let t = 0; t < 19; t += 0.031) {
      run.at(t, new Vector3(), q);
      expect(q.angleTo(attitude(t))).toBeLessThan(0.01);
    }
  });
});
