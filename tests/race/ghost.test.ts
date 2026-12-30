import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SaveData } from '../../src/core/SaveData';
import { GhostRecorder, GhostRun } from '../../src/racing/Ghost';

const UP = new Vector3(0, 1, 0);
/** A car on a circle of 120 m radius at 60 m/s, a little downhill. */
const place = (t: number): Vector3 => new Vector3(1500 + 120 * Math.cos(t / 2), 300 - 2 * t, -2600 + 120 * Math.sin(t / 2));
const attitude = (t: number): Quaternion => new Quaternion().setFromAxisAngle(UP, -t / 2);

function record(seconds: number): string {
  const recorder = new GhostRecorder();
  for (let i = 0; i <= seconds * 120; i++) recorder.sample(i / 120, place(i / 120), attitude(i / 120));
  return recorder.encode();
}

describe('ghost', () => {
  it('drives the recorded run again, to a few centimetres', () => {
    const run = GhostRun.decode(record(20))!;
    const p = new Vector3();
    const q = new Quaternion();
    expect(run.duration).toBeCloseTo(20, 1);
    let worst = 0;
    let turned = 0;
    for (let t = 0.2; t < 19.7; t += 0.037) {
      const speed = run.at(t, p, q);
      worst = Math.max(worst, p.distanceTo(place(t)));
      turned = Math.max(turned, q.angleTo(attitude(t)));
      expect(speed).toBeGreaterThan(57);
      expect(speed).toBeLessThan(63);
    }
    expect(worst).toBeLessThan(0.05);
    expect(turned).toBeLessThan(0.002);
  });

  it('waits at the start and stops at the end', () => {
    const run = GhostRun.decode(record(5))!;
    const p = new Vector3();
    const q = new Quaternion();
    expect(run.at(-3, p, q)).toBe(0);
    expect(p.distanceTo(place(0))).toBeLessThan(0.01);
    expect(run.at(99, p, q)).toBe(0);
    expect(p.distanceTo(place(5))).toBeLessThan(0.3);
  });

  it('refuses damaged recordings', () => {
    for (const bad of [undefined, '', '%%%', 'AAAA', btoa('x'.repeat(99)), btoa('\x7f\xc0\0\0'.repeat(25))]) expect(GhostRun.decode(bad)).toBeNull();
  });

  it('fits into the save and survives it', () => {
    const cells = new Map<string, string>();
    const storage = { getItem: (k: string) => cells.get(k) ?? null, setItem: (k: string, v: string) => void cells.set(k, v) };
    const ghost = record(110);
    expect(ghost.length).toBeLessThan(35_000);
    new SaveData(storage).submit('haivan', 'timeTrial', { time: 110, splits: [], vehicleId: 'saola', date: '', ghost });
    expect(GhostRun.decode(new SaveData(storage).record('haivan', 'timeTrial')?.ghost)?.duration).toBeCloseTo(110, 1);
  });
});
