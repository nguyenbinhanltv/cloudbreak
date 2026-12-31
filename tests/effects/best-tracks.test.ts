import { Quaternion, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { createFxUniforms } from '../../src/effects/fx-common';
import { BestTracks } from '../../src/effects/snow/BestTracks';
import { GhostRecorder, GhostRun } from '../../src/racing/Ghost';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);
const lane = (s: number): number => 3 * Math.sin(s / 60);
const SPEED = 30;

/** A run over the first `metres` of the pass; `lift` is how high the car is above the road. */
function drive(metres: number, lift: (s: number) => number = () => 0.4): GhostRun {
  const recorder = new GhostRecorder();
  const at = { x: 0, y: 0, z: 0 };
  for (let t = 0; t * SPEED < metres; t += 1 / 60) {
    const s = 20 + t * SPEED;
    path.toWorld(s, lane(s), at);
    recorder.sample(t, { x: at.x, y: path.surfaceY(s, lane(s)) + lift(s), z: at.z } as never, new Quaternion());
  }
  return GhostRun.decode(recorder.encode())!;
}

describe('the tracks of the best run of the day', () => {
  const tracks = new BestTracks(path, createFxUniforms(new Texture(), new Texture()));
  const drawn = (): number => (tracks.mesh.visible ? tracks.mesh.geometry.drawRange.count / 3 : 0);

  it('lie where its wheels went, on the road and not in it', () => {
    tracks.start(drive(900));
    const { position } = tracks.mesh.geometry.attributes;
    let [far, low, high] = [0, Infinity, -Infinity];
    for (let i = 0; i < position.count; i += 4) {
      const x = (position.getX(i) + position.getX(i + 3)) / 2;
      const z = (position.getZ(i) + position.getZ(i + 3)) / 2;
      const spot = path.nearest(x, z, 14, position.getY(i))!;
      far = Math.max(far, Math.abs(spot.d - lane(spot.s)));
      const above = position.getY(i) - path.surfaceY(spot.s, spot.d - 0.97);
      [low, high] = [Math.min(low, above), Math.max(high, above)];
    }
    expect(position.count / 4).toBeGreaterThan(400);
    expect(far).toBeLessThan(0.15);
    expect(low).toBeGreaterThan(-0.02);
    expect(high).toBeLessThan(0.12);
  });

  it('show only the piece in front of the car, all the way to the end of the run', () => {
    tracks.start(drive(900));
    for (const s of [30, 300, 700]) {
      tracks.update(s);
      expect(drawn()).toBeGreaterThan(200);
      expect(drawn()).toBeLessThan(320);
    }
    tracks.update(1200);
    expect(drawn()).toBe(0);
    // Put back on the road, or driven again.
    tracks.update(300);
    expect(drawn()).toBeGreaterThan(200);
  });

  it('are not there on the first run of a day, nor when that one follows a run with tracks', () => {
    tracks.start(null);
    tracks.update(300);
    expect(drawn()).toBe(0);
    tracks.start(drive(900));
    tracks.update(300);
    tracks.start(null);
    tracks.update(300);
    expect(drawn()).toBe(0);
  });

  it('stop where the car was in the air', () => {
    tracks.start(drive(900, (s) => (s > 400 && s < 440 ? 2.5 : 0.4)));
    const { aMark } = tracks.mesh.geometry.attributes;
    for (let i = 0; i < aMark.count; i++) {
      const s = aMark.getY(i);
      if (s > 406 && s < 434) expect(aMark.getZ(i)).toBe(0);
      if (s < 394 || s > 446) expect(aMark.getZ(i)).toBe(1);
    }
  });
});
